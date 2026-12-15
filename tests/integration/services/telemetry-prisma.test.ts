import { context, trace, SpanKind, type Span } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import {
  BasicTracerProvider,
  InMemorySpanExporter,
  SimpleSpanProcessor,
  type ReadableSpan,
} from "@opentelemetry/sdk-trace-base";
import { PrismaInstrumentation } from "@prisma/instrumentation";
import { prisma } from "@/lib/prisma";
import { route } from "@/lib/http";
import { withLock } from "@/lib/realtime";
import { callRoute } from "../../helpers/route";
import { createUser } from "../../helpers/factories";

const SEGREDO = "jogador-secreto";

const exporter = new InMemorySpanExporter();
const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] });
const contextManager = new AsyncLocalStorageContextManager();
const tracer = provider.getTracer("teste");

let instrumentation: PrismaInstrumentation | undefined;

// Liga a instrumentacao como o instrumentation.ts faz (ignorando serialize e compile).
function enable(ignoreSpanTypes: (string | RegExp)[] = [/serialize/, /compile/]) {
  instrumentation?.disable();
  instrumentation = new PrismaInstrumentation({ ignoreSpanTypes });
  instrumentation.setTracerProvider(provider);
  instrumentation.enable();
}

// Executa fn dentro de uma raiz "GET /teste" e devolve a raiz mais todos os spans exportados.
async function underRoot(fn: () => Promise<unknown>): Promise<{ root: ReadableSpan; spans: ReadableSpan[] }> {
  exporter.reset();
  await tracer.startActiveSpan("GET /teste", { kind: SpanKind.SERVER }, async (span: Span) => {
    try {
      await fn();
    } finally {
      span.end();
    }
  });
  const spans = exporter.getFinishedSpans();
  const root = spans.find((s) => s.name === "GET /teste");
  if (!root) throw new Error("raiz nao exportada");
  return { root, spans };
}

const byName = (spans: ReadableSpan[], name: string) => spans.filter((s) => s.name === name);
const parentOf = (s: ReadableSpan) => s.parentSpanContext?.spanId;

beforeAll(() => {
  context.setGlobalContextManager(contextManager.enable());
  trace.setGlobalTracerProvider(provider);
});

afterAll(async () => {
  instrumentation?.disable();
  contextManager.disable();
  context.disable();
  trace.disable();
  await provider.shutdown();
});

describe("spans do Prisma", () => {
  // Precisa rodar antes de qualquer enable(): e o estado de dev, Jest e E2E.
  it("sem instrumentação registrada, consultas não emitem spans do Prisma", async () => {
    const { spans } = await underRoot(() => prisma.user.findUnique({ where: { username: SEGREDO } }));
    expect(spans.map((s) => s.name)).toEqual(["GET /teste"]);
  });

  it("findUnique gera operation 'User.findUnique' com db_query filho (kind CLIENT, db.system.name postgresql)", async () => {
    enable();
    const { root, spans } = await underRoot(() => prisma.user.findUnique({ where: { username: SEGREDO } }));

    const [operation] = byName(spans, "prisma:client:operation");
    expect(operation.attributes).toMatchObject({ model: "User", method: "findUnique", name: "User.findUnique" });
    expect(parentOf(operation)).toBe(root.spanContext().spanId);

    const [query] = byName(spans, "prisma:client:db_query");
    expect(query.kind).toBe(SpanKind.CLIENT);
    expect(query.attributes["db.system.name"]).toBe("postgresql");
    expect(parentOf(query)).toBe(operation.spanContext().spanId);
  });

  it("a SQL do db_query tem $1 e nenhum atributo de nenhum span contém o valor consultado", async () => {
    enable();
    await createUser({ username: SEGREDO });
    const { spans } = await underRoot(async () => {
      await prisma.user.findUnique({ where: { username: SEGREDO } });
      await prisma.user.findMany({ where: { username: { contains: "secreto" } } });
    });

    const queries = byName(spans, "prisma:client:db_query");
    expect(queries).toHaveLength(2);
    for (const q of queries) expect(String(q.attributes["db.query.text"])).toContain("$1");
    for (const s of spans) {
      const dump = JSON.stringify([s.name, s.attributes, s.events]);
      expect(dump).not.toContain(SEGREDO);
      expect(dump).not.toContain("secreto");
    }
  });

  it("serialize e compile não são exportados", async () => {
    // O compile so acontece na primeira vez de cada formato de consulta (depois vem do cache),
    // entao cada rodada usa um formato novo. O controle (sem lista de ignorados) prova que os dois
    // tipos existem; sem ele o caso abaixo passaria vazio.
    enable([]);
    const sem = await underRoot(() => prisma.user.findMany({ where: { email: { startsWith: "a" } }, take: 1 }));
    const names = sem.spans.map((s) => s.name);
    expect(names).toContain("prisma:client:serialize");
    expect(names).toContain("prisma:client:compile");

    enable();
    const com = await underRoot(() => prisma.user.findMany({ where: { username: { endsWith: "z" } }, take: 1 }));
    expect(com.spans.map((s) => s.name).filter((n) => /serialize|compile/.test(n))).toEqual([]);
    expect(byName(com.spans, "prisma:client:operation")).toHaveLength(1);
    expect(byName(com.spans, "prisma:client:db_query")).toHaveLength(1);
  });

  it("consulta dentro de callRoute e dentro de withLock continua filha do span ativo", async () => {
    enable();
    const handler = () =>
      route(async () => {
        const dentroDoLock = await withLock("telemetria-teste", () => prisma.user.count());
        await withLock("telemetria-teste", () => prisma.user.findUnique({ where: { username: SEGREDO } }));
        return Response.json({ dentroDoLock });
      });

    let status = 0;
    const { root, spans } = await underRoot(async () => {
      status = (await callRoute(handler)).status;
    });

    expect(status).toBe(200);
    const operations = byName(spans, "prisma:client:operation");
    expect(operations.map((o) => o.attributes.name).sort()).toEqual(["User.count", "User.findUnique"]);
    for (const op of operations) {
      expect(op.spanContext().traceId).toBe(root.spanContext().traceId);
      expect(parentOf(op)).toBe(root.spanContext().spanId);
    }
  });

  it("uma transação gera o span transaction com as consultas dentro", async () => {
    enable();
    const { root, spans } = await underRoot(() => prisma.$transaction([prisma.user.findMany({ take: 1 }), prisma.user.count()]));

    const [transaction] = byName(spans, "prisma:client:transaction");
    expect(transaction.attributes.method).toBe("$transaction");
    expect(parentOf(transaction)).toBe(root.spanContext().spanId);

    const operations = byName(spans, "prisma:client:operation");
    expect(operations.map((o) => o.attributes.name).sort()).toEqual(["User.count", "User.findMany"]);
    for (const op of operations) expect(parentOf(op)).toBe(transaction.spanContext().spanId);
    for (const s of spans) expect(s.spanContext().traceId).toBe(root.spanContext().traceId);
  });
});
