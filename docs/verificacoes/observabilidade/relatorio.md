# Verificação: observabilidade com Grafana

Plano: [../../planos/plano-observabilidade-grafana.md](../../planos/plano-observabilidade-grafana.md).
Arquitetura e variáveis: [../../arquitetura/arquitetura-observabilidade.md](../../arquitetura/arquitetura-observabilidade.md).
Feita em 15/12/2026 contra o Grafana local (`grafana/otel-lgtm:0.43.0`), sem enviar nada ao Grafana Cloud.

## Ambiente

- App: `next build` + `next start` no host, com `STORAGE_DRIVER=local MAIL_DRIVER=console`, banco de dev
  (backup com `pg_dump` antes) e `OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318`.
- **Porta 3101, não 3100:** a 3100 estava ocupada por um `next dev` do desenvolvedor, que não foi tocado.
- Grafana local em `:3001`, consultas pela API do Tempo e pelo Explore.

## Resultado por item da seção 12

| Item | Resultado |
| --- | --- |
| 1. lint, typecheck, `npm test`, E2E | Passaram; ver "Saídas dos comandos" |
| 2. `npm ls @opentelemetry/instrumentation` | Uma cópia só (`0.207.0`), compartilhada por `@prisma/instrumentation` e `@vercel/otel` |
| 3. Grafana local e app | Sobem e exportam; traces de `voacraque` aparecem no Tempo ~5 s depois |
| 4. Jornada | Login (`adminteste`), início, pelada, tela ao vivo, painel, jogadores, ranking, perfil, 404 e SSE aberta por 4 s. **Não** foram feitas as ações que gravam (inscrever jogador, registrar lance): a pelada de dev está ao vivo e o login (Server Action `POST /login`) já exercita o caminho de Server Action. Ver "Limitações" |
| 5. Privacidade | `/reset-password?token=SEGREDO123TOKEN` e `/api/auth/callback/google?code=CODIGOABC&state=ESTADOXYZ`: o trace tem `http.target = /reset-password` e `/api/auth/callback/google`; busca `{ span.http.target =~ ".*token.*" }` volta vazia; varredura de todos os traces exportados (56) sem `token=`, `code=` nem `state=` |
| 6. Painel | Decisão D6 = C: sem dashboard versionado. As consultas TraceQL metrics foram validadas no Explore (screenshots abaixo) |
| 7. Gateway fora do ar | App com endpoint `http://localhost:4999` (fechado): 30 requisições a `/login`, todas 200, processo vivo, sem erro no log |
| 8. Memória | Servidor novo, mesma carga (200 `GET /login`): **sem** telemetria 136 → 235 MB; **com** 140 → 257 MB (RSS do `next-server`). Aumento ~22 MB, bem abaixo do limite de 100 MB. Uma segunda rodada sem telemetria deu 213 MB: há ruído de ±20 MB entre rodadas |
| 9. Limpeza | Grafana local e stack E2E derrubados; servidores de teste encerrados pelo PID. O `next dev` do desenvolvedor segue de pé |

## Cenários BDD

| # | Resultado | Como foi provado |
| --- | --- | --- |
| 1 | Verdadeiro | `tests/unit/telemetry.test.ts`, `instrumentation.test.ts` (sem endpoint não registra); integração: sem instrumentação não há spans do Prisma; E2E na imagem com endpoint vazio |
| 2 | Verdadeiro | `instrumentation.test.ts`: serviço `voacraque`, sampler, redator, Prisma, uma chamada |
| 3 | Verdadeiro | Integração (filhos de `callRoute`/`withLock`/transação) e trace real `GET /game-days/[id]` com 28 spans (`User.findUnique`, `GameDay.findUnique`, `db_query`...) |
| 4 | Verdadeiro | Integração: `$1` na SQL e nenhum atributo com `jogador-secreto` |
| 5 | Verdadeiro | Unitário e trace real (`http.target = /reset-password`) |
| 6 | Verdadeiro | Unitário (`http.target`, `http.url`, `url.full`, `url.query`) e trace real do callback (307, `http.target = /api/auth/callback/google`) |
| 7 | Verdadeiro | Unitário (sampler + herança) e real: a rota `/stream` respondeu 200 `text/event-stream` por 4 s e nenhum trace com `stream` foi exportado |
| 8 | Verdadeiro | Unitário (0, 1, 1,0001, -0,1, `abc`, vazio; filho segue o pai) |
| 9 | **Verdadeiro via Explore** (D6 = C, sem dashboard) | As cinco consultas rodam no Tempo local; ver abaixo |
| 10 | Verdadeiro | Verificação 7 |

### Consultas TraceQL validadas (Tempo local)

Todas as consultas do plano (seção 8.6) funcionaram **sem ajuste**:

- p50/p95 por rota: 32 séries.
- p50/p95 por consulta, com `by (span.name)`: 30 séries (`GameDay.findFirst`, `GameDay.findUnique`,
  `Match.findFirst`...). A variante `by (span.model, span.method)` também funciona.
- `rate()` por rota: 17 séries. 5xx: 0 séries (não houve 5xx); o filtro numérico foi conferido com
  `>= 400` (achou `/_not-found`), porque `http.status_code` é inteiro.
- Janela: no Tempo local `/api/metrics/query_range` sem `start`/`end` explícitos devolveu série vazia; com
  janela de 1 h funcionou. O comportamento no Grafana Cloud free não foi medido.

Screenshots: [p50/p95 por rota](grafana-p50-p95-por-rota.jpg),
[p50/p95 por consulta Prisma](grafana-p50-p95-por-consulta.jpg),
[trace de uma pelada](grafana-trace-pelada.jpg). O navegador do app tinha ~800 px de largura; não há tela
nova do app, então não há screenshot a 375 px.

## Volume de spans por requisição

Contagem pelo `serviceStats` do Tempo, nos traces da jornada: `GET /login` 8, `GET /profile` 17,
`GET /game-days/[id]` 28, `GET /ranking` 28, `GET /game-days/[id]/live` 49, `RSC GET` 3 a 21,
`middleware GET` 1. Projeção (estimativa, tamanho por span não medido): com 20 a 50 spans por requisição
de página e ~0,5 a 1 KB por span, 50 GB/mês comportam da ordem de 1 milhão de requisições de página por
mês, folgado para um app de peladas. Confira o consumo real na página de billing do Grafana.

## Atributos de URL vistos nos traces reais

`http.target` (e `http.route`, `next.route`, `http.method`, `http.status_code`). Nenhum `url.full`,
`http.url` ou `url.query` apareceu, mas o redator os cobre caso o `fetch` instrumentado passe a emiti-los.

## Divergências entre o plano e o que está instalado

- `@opentelemetry/api`: o plano pede `^1.10.0`, mas o `sdk-trace-base` 2.12.1 declara peer
  `>=1.3.0 <1.10.0` e o `npm install` falha com ERESOLVE. Ficou `~1.9.1` (dentro da faixa `>=1.9 <2` do
  `@vercel/otel`).
- `registerOTel`: `instrumentations` e `spanProcessors` aceitam `"auto"`. Em `instrumentations`, `"auto"` é a
  instrumentação de `fetch` (se omitida, passar só o Prisma a **trocaria**); por isso o código usa
  `["auto", new PrismaInstrumentation(...)]`. Em `spanProcessors`, `"auto"` é o exportador OTLP; o redator vai
  **antes** dele no array, e o plano sugeria `["auto", redator]`.
- `TraceIdRatioBasedSampler.shouldSample` aceita só `(context, traceId)` nesta versão.
- O processador também implementa `onEnding` (hook experimental do SDK 2.x), além de `onStart`, para
  pegar atributo de URL gravado depois do início do span. Com caso de teste próprio.
- Atributo do span `operation`: `name` = `Modelo.ação`, mais `model` e `method` (como o plano previa).
- `next build` não emitiu aviso nenhum dos pacotes de OpenTelemetry; `serverExternalPackages` não foi preciso.
- O E2E não pôde rodar na porta 3100 (ocupada pelo `next dev` do desenvolvedor): a stack subiu com um
  override de porta (3105), fora do repositório, e o spec rodou com `baseUrl` e `AUTH_URL` correspondentes.

## Saídas dos comandos

- Teste unitário antes do módulo existir (commit `test(unit): telemetria`):
  `npx jest tests/unit/telemetry.test.ts --selectProjects unit` →
  `Test suite failed to run: Cannot find module '../../src/lib/telemetry'`, `Tests: 0 total`.
- `npm run lint` → sem erro nem aviso. `npm run typecheck` → sem erro.
- `npm run test:coverage` → `Test Suites: 80 passed, 80 total`, `Tests: 1240 passed, 1240 total`;
  cobertura: statements 96,11%, branches 89,09%, functions 97,06%, lines 98,04% (limites por pasta do
  `jest.config.ts` atendidos, `check-coverage.mjs` sem erro).
- Novos (depois da revisão): `telemetry.test.ts` 20, `instrumentation.test.ts` 7, `telemetry-prisma.test.ts` 8.
- E2E, imagem do deploy com endpoint vazio: `cypress run --spec cypress/e2e/autenticacao.cy.ts` →
  `6 passing`, `All specs passed!`.

## Limitações

- Não foram exercitadas as ações que gravam (inscrever jogador, registrar lance) para não alterar a pelada de
  dev ao vivo. Server Actions foram cobertas pelo `POST /login`; `POST /<página>` com consultas dentro
  aparece nos traces (`POST /login`, 8 spans).
- Comportamento do free do Grafana Cloud (janela do quantil, cota) não verificado: só o Tempo local.
- A taxa de amostragem diferente de 1 e `OTEL_TRACE_SSE=true` foram provadas só em teste unitário, não no app real.
