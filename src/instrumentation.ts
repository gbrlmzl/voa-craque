// Convencao do Next: register() roda uma vez ao subir o servidor. Desligado por padrao (ver
// telemetryEnabled): sem endpoint nao carrega nem o SDK, entao dev, Jest e E2E nao pagam nada.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { telemetryEnabled, createSampler, RedactingSpanProcessor, PRISMA_IGNORED_SPAN_TYPES } = await import("@/lib/telemetry");
  if (!telemetryEnabled()) return;
  const { registerOTel } = await import("@vercel/otel");
  const { PrismaInstrumentation } = await import("@prisma/instrumentation");
  registerOTel({
    serviceName: "voacraque",
    traceSampler: createSampler(process.env),
    // O redator vem antes do exportador padrao ("auto"): o segredo da URL nunca chega a ele.
    spanProcessors: [new RedactingSpanProcessor(), "auto"],
    // "auto" mantem a instrumentacao de fetch do @vercel/otel; serialize e compile ficam de fora (volume).
    instrumentations: ["auto", new PrismaInstrumentation({ ignoreSpanTypes: PRISMA_IGNORED_SPAN_TYPES })],
  });
}
