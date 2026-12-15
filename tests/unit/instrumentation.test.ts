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

const ENV_KEYS = ["NEXT_RUNTIME", "OTEL_EXPORTER_OTLP_ENDPOINT", "OTEL_EXPORTER_OTLP_TRACES_ENDPOINT", "OTEL_SDK_DISABLED"];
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
    expect(String(config.traceSampler)).toMatch(/^ParentBased\{root=StreamDroppingSampler/);
    expect(config.spanProcessors).toHaveLength(2);
    expect(config.spanProcessors[0]).toBeInstanceOf(RedactingSpanProcessor);
    expect(config.spanProcessors[1]).toBe("auto");
    expect(config.instrumentations).toHaveLength(2);
    expect(config.instrumentations[0]).toBe("auto");
    expect(prismaConfigs).toHaveLength(1);
    const ignore = (prismaConfigs[0] as { ignoreSpanTypes: RegExp[] }).ignoreSpanTypes;
    expect(ignore.map(String)).toEqual(["/serialize/", "/compile/"]);
  });

  it("sem endpoint ou no runtime edge, não registra nada", async () => {
    process.env.NEXT_RUNTIME = "nodejs";
    await runRegister();

    process.env.NEXT_RUNTIME = "edge";
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT = "http://localhost:4318";
    await runRegister();

    process.env.NEXT_RUNTIME = "nodejs";
    process.env.OTEL_SDK_DISABLED = "true";
    await runRegister();

    expect(registerOTel).not.toHaveBeenCalled();
    expect(prismaConfigs).toHaveLength(0);
  });
});
