import type { Attributes, Context } from "@opentelemetry/api";
import {
  ParentBasedSampler,
  SamplingDecision,
  TraceIdRatioBasedSampler,
  type ReadableSpan,
  type Sampler,
  type SamplingResult,
  type Span,
  type SpanProcessor,
} from "@opentelemetry/sdk-trace-base";

// Modulo puro da telemetria (sem rede, sem relogio): liga/desliga, amostragem e
// remocao de segredos das URLs. A ligacao com o SDK fica em src/instrumentation.ts.

type Env = Record<string, string | undefined>;

// Liga so com endpoint preenchido e sem OTEL_SDK_DISABLED=true: dev, Jest e E2E nao exportam.
export function telemetryEnabled(env: Env = process.env): boolean {
  if (env.OTEL_SDK_DISABLED?.trim().toLowerCase() === "true") return false;
  const endpoint = env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim() || env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT?.trim();
  return Boolean(endpoint);
}

// Valor invalido (nao numerico, < 0 ou > 1) vira 1: um erro de digitacao nunca zera a coleta em silencio.
export function sampleRatioFrom(env: Env): number {
  const raw = env.OTEL_TRACES_SAMPLER_ARG?.trim();
  if (!raw) return 1;
  const ratio = Number(raw);
  if (!Number.isFinite(ratio) || ratio < 0 || ratio > 1) return 1;
  return ratio;
}

// Tipos de span do Prisma que so inflam o volume: serialize e compile (o painel usa operation e db_query).
export const PRISMA_IGNORED_SPAN_TYPES: RegExp[] = [/serialize/, /compile/];

// A conexao SSE dura minutos e consulta o banco a cada segundo: um trace por conexao estouraria a cota.
const STREAM_PATH = /^\/api\/game-days\/[^/]+\/stream(\?|$)/;

export function isStreamPath(target: string): boolean {
  return STREAM_PATH.test(target);
}

// Tira query e fragmento: o token de redefinicao de senha e o code/state do Google viajam na URL.
export function redactUrl(value: string): string {
  const cut = value.search(/[?#]/);
  return cut === -1 ? value : value.slice(0, cut);
}

// Decide pelo http.target, que o Next grava no inicio do span raiz (http.route so aparece no fim).
class StreamDroppingSampler implements Sampler {
  private readonly ratio: TraceIdRatioBasedSampler;

  constructor(
    ratio: number,
    private readonly traceStream: boolean,
  ) {
    this.ratio = new TraceIdRatioBasedSampler(ratio);
  }

  shouldSample(context: Context, traceId: string, _spanName: string, _spanKind: unknown, attributes: Attributes): SamplingResult {
    const target = attributes["http.target"];
    if (!this.traceStream && typeof target === "string" && isStreamPath(target)) {
      return { decision: SamplingDecision.NOT_RECORD };
    }
    return this.ratio.shouldSample(context, traceId);
  }

  toString(): string {
    return `StreamDroppingSampler{${this.ratio.toString()}}`;
  }
}

// ParentBased: o filho herda a decisao da raiz, entao descartar a raiz da SSE descarta as consultas dela.
export function createSampler(env: Env): Sampler {
  return new ParentBasedSampler({
    root: new StreamDroppingSampler(sampleRatioFrom(env), env.OTEL_TRACE_SSE?.trim().toLowerCase() === "true"),
  });
}

const URL_ATTRIBUTES = ["http.target", "http.url", "url.full"] as const;

function scrub(span: Span): void {
  for (const key of URL_ATTRIBUTES) {
    const value = span.attributes[key];
    if (typeof value === "string") {
      const clean = redactUrl(value);
      if (clean !== value) span.setAttribute(key, clean);
    }
  }
  // A API do span nao tem remocao de atributo; a query inteira sai apagando a chave do mapa.
  if ("url.query" in span.attributes) {
    delete (span.attributes as Record<string, unknown>)["url.query"];
  }
}

// Roda no inicio (atributos que o Next grava ao criar o span) e de novo no fim, para pegar
// o que foi gravado depois. Vem antes do exportador no array, entao o exportador ja ve limpo.
export class RedactingSpanProcessor implements SpanProcessor {
  onStart(span: Span): void {
    scrub(span);
  }

  onEnding(span: Span): void {
    scrub(span);
  }

  onEnd(_span: ReadableSpan): void {}

  async forceFlush(): Promise<void> {}

  async shutdown(): Promise<void> {}
}
