import { ROOT_CONTEXT, SpanKind, TraceFlags, trace, type Attributes, type Span } from "@opentelemetry/api";
import {
  BasicTracerProvider,
  InMemorySpanExporter,
  SamplingDecision,
  SimpleSpanProcessor,
  type ReadableSpan,
  type Sampler,
  type SpanProcessor,
} from "@opentelemetry/sdk-trace-base";
import {
  RedactingSpanProcessor,
  createSampler,
  redactUrl,
  sampleRatioFrom,
  telemetryEnabled,
} from "@/lib/telemetry";

type Env = Record<string, string | undefined>;

const TRACE_ID = "0af7651916cd43dd8448eb211c80319c";

// Pede a decisao do sampler para uma raiz com o http.target dado.
function decide(sampler: Sampler, target: string, traceId = TRACE_ID) {
  return sampler.shouldSample(ROOT_CONTEXT, traceId, "GET", SpanKind.SERVER, { "http.target": target }, []).decision;
}

// Provider real, com o sampler do plano, o redator e um exportador em memoria.
function makeTracer(env: Env, redact = true) {
  const exporter = new InMemorySpanExporter();
  const provider = new BasicTracerProvider({
    sampler: createSampler(env),
    spanProcessors: [...(redact ? [new RedactingSpanProcessor()] : []), new SimpleSpanProcessor(exporter)],
  });
  return { tracer: provider.getTracer("teste"), exporter };
}

function exported(exporter: InMemorySpanExporter): ReadableSpan[] {
  return exporter.getFinishedSpans();
}

describe("telemetryEnabled", () => {
  it("sem endpoint a telemetria fica desligada", () => {
    expect(telemetryEnabled({})).toBe(false);
  });

  it("endpoint vazio ou só espaços continua desligado", () => {
    expect(telemetryEnabled({ OTEL_EXPORTER_OTLP_ENDPOINT: "" })).toBe(false);
    expect(telemetryEnabled({ OTEL_EXPORTER_OTLP_ENDPOINT: "   " })).toBe(false);
    expect(telemetryEnabled({ OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: "  " })).toBe(false);
  });

  it("endpoint geral ou endpoint de traces liga a telemetria", () => {
    expect(telemetryEnabled({ OTEL_EXPORTER_OTLP_ENDPOINT: "http://localhost:4318" })).toBe(true);
    expect(telemetryEnabled({ OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: "http://localhost:4318/v1/traces" })).toBe(true);
  });

  it("endpoint geral vazio com o de traces preenchido liga a telemetria", () => {
    expect(
      telemetryEnabled({ OTEL_EXPORTER_OTLP_ENDPOINT: "", OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: "http://localhost:4318/v1/traces" }),
    ).toBe(true);
  });

  it("OTEL_SDK_DISABLED=true desliga mesmo com endpoint; 'false' não desliga", () => {
    const base = { OTEL_EXPORTER_OTLP_ENDPOINT: "http://localhost:4318" };
    expect(telemetryEnabled({ ...base, OTEL_SDK_DISABLED: "true" })).toBe(false);
    expect(telemetryEnabled({ ...base, OTEL_SDK_DISABLED: " TRUE " })).toBe(false);
    expect(telemetryEnabled({ ...base, OTEL_SDK_DISABLED: "false" })).toBe(true);
  });
});

describe("sampleRatioFrom", () => {
  it("taxa 0 e taxa 1 são aceitas; 1,0001, -0,1, 'abc' e vazio viram 1", () => {
    const ratio = (v: string | undefined) => sampleRatioFrom({ OTEL_TRACES_SAMPLER_ARG: v });
    expect(ratio("0")).toBe(0);
    expect(ratio("1")).toBe(1);
    expect(ratio("0.25")).toBe(0.25);
    expect(ratio("1.0001")).toBe(1);
    expect(ratio("-0.1")).toBe(1);
    expect(ratio("abc")).toBe(1);
    expect(ratio("")).toBe(1);
    expect(ratio(undefined)).toBe(1);
  });
});

describe("createSampler", () => {
  const ids = ["0af7651916cd43dd8448eb211c80319c", "ffffffffffffffffffffffffffffffff", "00000000000000000000000000000001"];

  it("taxa 0 não amostra nenhum trace e taxa 1 amostra todos", () => {
    const zero = createSampler({ OTEL_TRACES_SAMPLER_ARG: "0" });
    const one = createSampler({ OTEL_TRACES_SAMPLER_ARG: "1" });
    for (const id of ids) {
      expect(decide(zero, "/pelada", id)).toBe(SamplingDecision.NOT_RECORD);
      expect(decide(one, "/pelada", id)).toBe(SamplingDecision.RECORD_AND_SAMPLED);
    }
  });

  it("valor inválido na taxa (2, -1, abc) amostra tudo; taxa 0,5 corta pelo id do trace", () => {
    for (const arg of ["2", "-1", "abc"]) {
      const sampler = createSampler({ OTEL_TRACES_SAMPLER_ARG: arg });
      for (const id of ids) expect(decide(sampler, "/pelada", id)).toBe(SamplingDecision.RECORD_AND_SAMPLED);
    }
    const half = createSampler({ OTEL_TRACES_SAMPLER_ARG: "0.5" });
    // O sorteio da OTel faz XOR dos quatro blocos de 8 hex do id e compara com ratio * 0xffffffff:
    // o primeiro id acumula 1 (abaixo do corte), o segundo 0xffffffff (acima).
    expect(decide(half, "/pelada", "00000000000000000000000000000001")).toBe(SamplingDecision.RECORD_AND_SAMPLED);
    expect(decide(half, "/pelada", "ffffffff000000000000000000000000")).toBe(SamplingDecision.NOT_RECORD);
  });

  it("a decisão do pai vale mesmo contra a taxa: pai amostrado com taxa 0 amostra, pai descartado com taxa 1 descarta", () => {
    const ctx = (flags: TraceFlags) =>
      trace.setSpanContext(ROOT_CONTEXT, { traceId: TRACE_ID, spanId: "00f067aa0ba902b7", traceFlags: flags });
    const ask = (sampler: Sampler, flags: TraceFlags) =>
      sampler.shouldSample(ctx(flags), TRACE_ID, "db_query", SpanKind.CLIENT, {}, []).decision;
    expect(ask(createSampler({ OTEL_TRACES_SAMPLER_ARG: "0" }), TraceFlags.SAMPLED)).toBe(SamplingDecision.RECORD_AND_SAMPLED);
    expect(ask(createSampler({ OTEL_TRACES_SAMPLER_ARG: "1" }), TraceFlags.NONE)).toBe(SamplingDecision.NOT_RECORD);
  });

  it("filho de span amostrado é amostrado e filho de descartado é descartado", () => {
    // taxa 1: so a raiz da SSE e descartada; as consultas filhas herdam a decisao.
    const { tracer, exporter } = makeTracer({ OTEL_TRACES_SAMPLER_ARG: "1" });

    const sse = tracer.startSpan("GET", { kind: SpanKind.SERVER, attributes: { "http.target": "/api/game-days/g1/stream" } });
    const sseChild = tracer.startSpan("db_query", { kind: SpanKind.CLIENT }, trace.setSpan(ROOT_CONTEXT, sse));
    expect(sse.isRecording()).toBe(false);
    expect(sseChild.isRecording()).toBe(false);
    sseChild.end();
    sse.end();

    const page = tracer.startSpan("GET", { kind: SpanKind.SERVER, attributes: { "http.target": "/pelada" } });
    const pageChild = tracer.startSpan("db_query", { kind: SpanKind.CLIENT }, trace.setSpan(ROOT_CONTEXT, page));
    expect(page.isRecording()).toBe(true);
    expect(pageChild.isRecording()).toBe(true);
    pageChild.end();
    page.end();

    expect(exported(exporter).map((s) => s.name).sort()).toEqual(["GET", "db_query"]);
  });

  it("descarta GET /api/game-days/<id>/stream, com ou sem query", () => {
    const sampler = createSampler({});
    expect(decide(sampler, "/api/game-days/abc-123/stream")).toBe(SamplingDecision.NOT_RECORD);
    expect(decide(sampler, "/api/game-days/abc-123/stream?x=1")).toBe(SamplingDecision.NOT_RECORD);
  });

  it("não descarta /api/game-days/<id>/live, /api/game-days/<id>/stream/x nem /api/game-days//stream", () => {
    const sampler = createSampler({});
    expect(decide(sampler, "/api/game-days/abc-123/live")).toBe(SamplingDecision.RECORD_AND_SAMPLED);
    expect(decide(sampler, "/api/game-days/abc-123/stream/x")).toBe(SamplingDecision.RECORD_AND_SAMPLED);
    expect(decide(sampler, "/api/game-days//stream")).toBe(SamplingDecision.RECORD_AND_SAMPLED);
  });

  it("OTEL_TRACE_SSE=true volta a amostrar a rota SSE; 'false' e ausente mantêm o descarte", () => {
    const stream = "/api/game-days/abc-123/stream";
    expect(decide(createSampler({ OTEL_TRACE_SSE: "true" }), stream)).toBe(SamplingDecision.RECORD_AND_SAMPLED);
    expect(decide(createSampler({ OTEL_TRACE_SSE: " TRUE " }), stream)).toBe(SamplingDecision.RECORD_AND_SAMPLED);
    expect(decide(createSampler({ OTEL_TRACE_SSE: "false" }), stream)).toBe(SamplingDecision.NOT_RECORD);
    expect(decide(createSampler({}), stream)).toBe(SamplingDecision.NOT_RECORD);
  });
});

describe("redactUrl", () => {
  it("redactUrl tira query e fragmento de caminho e de URL completa", () => {
    expect(redactUrl("/reset-password?token=SEGREDO123")).toBe("/reset-password");
    expect(redactUrl("/api/auth/callback/google?code=ABC&state=XYZ")).toBe("/api/auth/callback/google");
    expect(redactUrl("/a#frag")).toBe("/a");
    expect(redactUrl("/a?b=1#frag")).toBe("/a");
    expect(redactUrl("https://voacraque.example/reset-password?token=SEGREDO123#x")).toBe(
      "https://voacraque.example/reset-password",
    );
  });

  it("redactUrl não mexe em caminho sem query nem em string vazia", () => {
    expect(redactUrl("/pelada/abc")).toBe("/pelada/abc");
    expect(redactUrl("https://voacraque.example/login")).toBe("https://voacraque.example/login");
    expect(redactUrl("")).toBe("");
  });
});

describe("RedactingSpanProcessor", () => {
  it("o processador reescreve http.target, http.url e url.full e apaga url.query num span real exportado", () => {
    const { tracer, exporter } = makeTracer({});
    const span = tracer.startSpan("GET", {
      kind: SpanKind.SERVER,
      attributes: {
        "http.target": "/reset-password?token=SEGREDO123",
        "http.url": "https://voacraque.example/api/auth/callback/google?code=ABC&state=XYZ",
        "url.full": "https://voacraque.example/api/auth/callback/google?code=ABC&state=XYZ#f",
        "url.query": "code=ABC&state=XYZ",
      },
    });
    span.end();

    const [done] = exported(exporter);
    expect(done.attributes["http.target"]).toBe("/reset-password");
    expect(done.attributes["http.url"]).toBe("https://voacraque.example/api/auth/callback/google");
    expect(done.attributes["url.full"]).toBe("https://voacraque.example/api/auth/callback/google");
    expect("url.query" in done.attributes).toBe(false);
    const dump = JSON.stringify(done.attributes);
    for (const segredo of ["SEGREDO123", "ABC", "XYZ", "code=", "state="]) {
      expect(dump).not.toContain(segredo);
    }
  });

  it("no onStart o redator já limpa os atributos de criação, antes de qualquer processador seguinte", () => {
    // Espiao depois do redator: copia os atributos no proprio onStart, antes de o span terminar.
    const seen: Attributes[] = [];
    const spy: SpanProcessor = {
      onStart: (span) => void seen.push({ ...span.attributes }),
      onEnd: () => {},
      forceFlush: async () => {},
      shutdown: async () => {},
    };
    const provider = new BasicTracerProvider({ spanProcessors: [new RedactingSpanProcessor(), spy] });
    provider
      .getTracer("teste")
      .startSpan("GET", {
        attributes: {
          "http.target": "/reset-password?token=SEGREDO123",
          "http.url": "https://voacraque.example/x?code=ABC",
          "url.full": "https://voacraque.example/x?state=XYZ",
          "url.query": "code=ABC",
        },
      })
      .end();

    expect(seen).toEqual([
      { "http.target": "/reset-password", "http.url": "https://voacraque.example/x", "url.full": "https://voacraque.example/x" },
    ]);
  });

  it("atributo de URL gravado depois do início do span também sai sem segredo", () => {
    const { tracer, exporter } = makeTracer({});
    const span: Span = tracer.startSpan("GET", { kind: SpanKind.SERVER });
    span.setAttribute("http.target", "/reset-password?token=SEGREDO123");
    span.setAttribute("http.url", "https://voacraque.example/y?state=XYZ");
    span.setAttribute("url.full", "https://voacraque.example/x?code=ABC");
    span.setAttribute("url.query", "code=ABC&state=XYZ");
    span.end();

    const [done] = exported(exporter);
    expect(done.attributes).toEqual({
      "http.target": "/reset-password",
      "http.url": "https://voacraque.example/y",
      "url.full": "https://voacraque.example/x",
    });
  });

  it("o processador mantém os demais atributos e não cria atributo ausente", () => {
    const { tracer, exporter } = makeTracer({});
    const attrs: Attributes = { "http.method": "GET", "http.status_code": 200, "http.target": "/pelada" };
    tracer.startSpan("GET", { attributes: attrs }).end();
    tracer.startSpan("db_query", { attributes: { "db.system.name": "postgresql" } }).end();

    const [first, second] = exported(exporter);
    expect(first.attributes).toEqual({ "http.method": "GET", "http.status_code": 200, "http.target": "/pelada" });
    expect(second.attributes).toEqual({ "db.system.name": "postgresql" });
  });

  it("atributo que não é de URL fica intacto mesmo com ? ou #", () => {
    const { tracer, exporter } = makeTracer({});
    const sql = "SELECT * FROM \"User\" WHERE id = ? -- #nota";
    tracer.startSpan("db_query", { attributes: { "db.query.text": sql, "app.nota": "a?b#c" } }).end();

    const [done] = exported(exporter);
    expect(done.attributes).toEqual({ "db.query.text": sql, "app.nota": "a?b#c" });
  });
});
