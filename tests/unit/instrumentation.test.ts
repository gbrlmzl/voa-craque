import { ROOT_CONTEXT, SpanKind } from "@opentelemetry/api";
import { SamplingDecision } from "@opentelemetry/sdk-trace-base";
import { RedactingSpanProcessor } from "@/lib/telemetry";

const registerOTel = jest.fn();
const prismaConfigs: unknown[] = [];

// Fronteira: os dois pacotes de terceiros. O modulo testado (instrumentation.ts) e o telemetry.ts sao reais.
jest.mock("@vercel/otel", () => ({ registerOTel: (config: unknown) => registerOTel(config) }));
jest.mock("@prisma/instrumentation", () => ({
  PrismaInstrumentation: class {
    constructor(config: unknown) {
      prismaConfigs.push(config);
    }
  },
}));

const ENV_KEYS = [
  "NEXT_RUNTIME",
  "OTEL_EXPORTER_OTLP_ENDPOINT",
  "OTEL_EXPORTER_OTLP_TRACES_ENDPOINT",
  "OTEL_SDK_DISABLED",
  "OTEL_TRACES_SAMPLER_ARG",
  "OTEL_TRACE_SSE",
];
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const k of ENV_KEYS) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
  registerOTel.mockClear();
  prismaConfigs.length = 0;
});

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

async function runRegister() {
  const { register } = await import("@/instrumentation");
  await register();
}

describe("register (instrumentation.ts)", () => {
  it("no runtime nodejs com endpoint, registra o OTel uma vez com serviço voacraque, sampler, redator e Prisma", async () => {
    process.env.NEXT_RUNTIME = "nodejs";
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT = "http://localhost:4318";

    await runRegister();

    expect(registerOTel).toHaveBeenCalledTimes(1);
    const config = registerOTel.mock.calls[0][0];
    expect(config.serviceName).toBe("voacraque");
    expect(config.spanProcessors).toHaveLength(2);
    expect(config.spanProcessors[0]).toBeInstanceOf(RedactingSpanProcessor);
    expect(config.spanProcessors[1]).toBe("auto");
    expect(config.instrumentations).toHaveLength(2);
    expect(config.instrumentations[0]).toBe("auto");
    expect(prismaConfigs).toHaveLength(1);
    const ignore = (prismaConfigs[0] as { ignoreSpanTypes: RegExp[] }).ignoreSpanTypes;
    expect(ignore.map(String)).toEqual(["/serialize/", "/compile/"]);
  });

  it("o sampler registrado vem do ambiente: taxa 0 não amostra nada; sem taxa amostra tudo, menos a SSE", async () => {
    process.env.NEXT_RUNTIME = "nodejs";
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT = "http://localhost:4318";
    const decide = (target: string) =>
      registerOTel.mock.calls.at(-1)[0].traceSampler.shouldSample(
        ROOT_CONTEXT,
        "0af7651916cd43dd8448eb211c80319c",
        "GET",
        SpanKind.SERVER,
        { "http.target": target },
        [],
      ).decision;

    process.env.OTEL_TRACES_SAMPLER_ARG = "0";
    await runRegister();
    expect(decide("/pelada")).toBe(SamplingDecision.NOT_RECORD);
    expect(decide("/api/game-days/x/stream")).toBe(SamplingDecision.NOT_RECORD);

    delete process.env.OTEL_TRACES_SAMPLER_ARG;
    await runRegister();
    expect(decide("/pelada")).toBe(SamplingDecision.RECORD_AND_SAMPLED);
    expect(decide("/api/game-days/x/stream")).toBe(SamplingDecision.NOT_RECORD);

    process.env.OTEL_TRACE_SSE = "true";
    await runRegister();
    expect(decide("/api/game-days/x/stream")).toBe(SamplingDecision.RECORD_AND_SAMPLED);
  });

  it.each([
    ["sem endpoint, no runtime nodejs", { NEXT_RUNTIME: "nodejs" }],
    ["com endpoint, no runtime edge", { NEXT_RUNTIME: "edge", OTEL_EXPORTER_OTLP_ENDPOINT: "http://localhost:4318" }],
    ["com endpoint, sem NEXT_RUNTIME", { OTEL_EXPORTER_OTLP_ENDPOINT: "http://localhost:4318" }],
    ["com endpoint, mas OTEL_SDK_DISABLED=true", { NEXT_RUNTIME: "nodejs", OTEL_EXPORTER_OTLP_ENDPOINT: "http://localhost:4318", OTEL_SDK_DISABLED: "true" }],
    ["com endpoint só de espaços", { NEXT_RUNTIME: "nodejs", OTEL_EXPORTER_OTLP_ENDPOINT: "  " }],
  ])("não registra nada: %s", async (_caso, env) => {
    Object.assign(process.env, env);
    await runRegister();
    expect(registerOTel).not.toHaveBeenCalled();
    expect(prismaConfigs).toHaveLength(0);
  });
});
