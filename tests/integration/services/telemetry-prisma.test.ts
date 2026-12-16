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
import { PRISMA_IGNORED_SPAN_TYPES } from "@/lib/telemetry";
import { callRoute } from "../../helpers/route";
import { createUser } from "../../helpers/factories";

const SEGREDO = "jogador-secreto";

const exporter = new InMemorySpanExporter();
const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] });
const contextManager = new AsyncLocalStorageContextManager();
const tracer = provider.getTracer("teste");

let instrumentation: PrismaInstrumentation | undefined;

// Liga a instrumentacao como o instrumentation.ts faz (mesma lista de tipos ignorados).
function enable(ignoreSpanTypes: (string | RegExp)[] = PRISMA_IGNORED_SPAN_TYPES) {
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
const nameOf = (s: ReadableSpan) => String(s.attributes.name);
const toMs = (t: [number, number]) => t[0] * 1e3 + t[1] / 1e6;

// Sobe a cadeia de pais ate achar (ou nao) o span de id dado.
function descendsFrom(span: ReadableSpan, ancestorId: string, all: ReadableSpan[]): boolean {
  let current: ReadableSpan | undefined = span;
  while (current) {
    const parent = parentOf(current);
    if (!parent) return false;
    if (parent === ancestorId) return true;
    current = all.find((s) => s.spanContext().spanId === parent);
  }
  return false;
}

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
  // Estado de dev, Jest e E2E: nada registrou a instrumentacao (o disable abaixo so deixa isso explicito).
  it("sem instrumentação registrada, consultas não emitem spans do Prisma", async () => {
    instrumentation?.disable();
    const { spans } = await underRoot(() => prisma.user.findUnique({ where: { username: SEGREDO } }));
    expect(spans.map((s) => s.name)).toEqual(["GET /teste"]);
  });

  it("findUnique gera operation 'User.findUnique' com db_query filho (kind CLIENT, db.system.name postgresql)", async () => {
    enable();
    const { root, spans } = await underRoot(() => prisma.user.findUnique({ where: { username: SEGREDO } }));

    const operations = byName(spans, "prisma:client:operation");
    expect(operations).toHaveLength(1);
    const [operation] = operations;
    expect(operation.attributes).toMatchObject({ model: "User", method: "findUnique", name: "User.findUnique" });
    expect(parentOf(operation)).toBe(root.spanContext().spanId);

    const queries = byName(spans, "prisma:client:db_query");
    expect(queries).toHaveLength(1);
    const [query] = queries;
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
    expect(String(queries[0].attributes["db.query.text"])).toMatch(/"username" = \$1/);
    for (const q of queries) expect(String(q.attributes["db.query.text"])).toMatch(/\$1/);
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
        return { dentroDoLock };
      });

    let result: Awaited<ReturnType<typeof callRoute>> | undefined;
    const { root, spans } = await underRoot(async () => {
      result = await callRoute(handler);
    });

    expect(result?.status).toBe(200);
    expect(result?.json).toEqual({ dentroDoLock: 0 });
    const operations = byName(spans, "prisma:client:operation");
    expect(operations.map(nameOf).sort()).toEqual(["User.count", "User.findUnique"]);
    for (const op of operations) {
      expect(op.spanContext().traceId).toBe(root.spanContext().traceId);
      expect(parentOf(op)).toBe(root.spanContext().spanId);
    }
  });

  it("duas requisições na mesma chave de lock, uma segurando a outra: cada consulta fica filha da sua raiz", async () => {
    enable();
    exporter.reset();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const roots: Record<string, ReadableSpan | Span> = {};
    const request = (label: string, fn: () => Promise<unknown>) =>
      tracer.startActiveSpan(`GET /${label}`, { kind: SpanKind.SERVER }, async (span: Span) => {
        roots[label] = span;
        try {
          await fn();
        } finally {
          span.end();
        }
      });

    // A pega o lock e fica parada no portao; B entra na fila do mesmo lock (o withLock registra a
    // fila de forma sincrona). So depois o portao abre: a consulta de B roda por dentro do
    // previous.then(fn, fn), que e onde o contexto poderia se perder.
    const a = request("a", () =>
      withLock("telemetria-disputa", async () => {
        await gate;
        await prisma.user.count();
      }),
    );
    const b = request("b", () => withLock("telemetria-disputa", () => prisma.user.findUnique({ where: { username: SEGREDO } })));
    // Janela de corrida: se o lock nao segurasse B, a consulta dele rodaria agora, antes da de A.
    await new Promise((resolve) => setTimeout(resolve, 25));
    release();
    await Promise.all([a, b]);

    const spans = exporter.getFinishedSpans();
    const count = byName(spans, "prisma:client:operation").find((s) => nameOf(s) === "User.count");
    const find = byName(spans, "prisma:client:operation").find((s) => nameOf(s) === "User.findUnique");
    if (!count || !find) throw new Error("operacoes nao exportadas");

    expect(parentOf(count)).toBe(roots.a.spanContext().spanId);
    expect(count.spanContext().traceId).toBe(roots.a.spanContext().traceId);
    expect(parentOf(find)).toBe(roots.b.spanContext().spanId);
    expect(find.spanContext().traceId).toBe(roots.b.spanContext().traceId);
    expect(roots.a.spanContext().traceId).not.toBe(roots.b.spanContext().traceId);
    // O lock serializou: a consulta de B so comecou depois que o SQL de A terminou.
    const countQuery = byName(spans, "prisma:client:db_query").find((q) => parentOf(q) === count.spanContext().spanId);
    if (!countQuery) throw new Error("db_query de A nao exportado");
    expect(toMs(find.startTime)).toBeGreaterThanOrEqual(toMs(countQuery.endTime));
  });

  it("uma transação gera o span transaction com as consultas dentro", async () => {
    enable();
    const { root, spans } = await underRoot(() => prisma.$transaction([prisma.user.findMany({ take: 1 }), prisma.user.count()]));

    const transactions = byName(spans, "prisma:client:transaction");
    expect(transactions).toHaveLength(1);
    const [transaction] = transactions;
    expect(transaction.attributes.method).toBe("$transaction");
    expect(parentOf(transaction)).toBe(root.spanContext().spanId);

    const operations = byName(spans, "prisma:client:operation");
    expect(operations.map(nameOf).sort()).toEqual(["User.count", "User.findMany"]);
    for (const op of operations) expect(parentOf(op)).toBe(transaction.spanContext().spanId);
    for (const s of spans) expect(s.spanContext().traceId).toBe(root.spanContext().traceId);
  });

  it("uma transação interativa também deixa as consultas dentro da requisição", async () => {
    enable();
    const { root, spans } = await underRoot(() =>
      prisma.$transaction(async (tx) => {
        await tx.user.count();
        await tx.user.findMany({ take: 1 });
      }),
    );

    expect(byName(spans, "prisma:client:transaction")).toHaveLength(1);
    const operations = byName(spans, "prisma:client:operation");
    expect(operations.map(nameOf).sort()).toEqual(["User.count", "User.findMany"]);
    for (const op of operations) expect(descendsFrom(op, root.spanContext().spanId, spans)).toBe(true);
    for (const s of spans) expect(s.spanContext().traceId).toBe(root.spanContext().traceId);
  });
});
