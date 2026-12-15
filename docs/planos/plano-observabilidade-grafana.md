# Plano: observabilidade com Grafana (tempo das ações do site e das consultas ao banco)

> **Para o desenvolvedor:** leia a seção [Decisões](#5-decisões). As opções recomendadas já vêm marcadas com `[x]`. Para escolher outra, mova o `x`. Se quiser algo diferente de todas, escreva embaixo da decisão. Os cenários BDD mostram como a funcionalidade vai se comportar na prática; se algum não bater com o que você imaginou, corrija o cenário, porque ele vira o critério de aceite.
>
> **Para quem executa:** este documento é a especificação. Siga as opções marcadas com `[x]` na seção 5. Os cenários BDD e o plano de testes são critérios de aceite: cada um precisa ser verdadeiro ao final. Se o código contradisser alguma premissa daqui, pare e pergunte antes de seguir por outro caminho. Detalhes de implementação que o documento não cobre, decida, siga e registre no relatório final.

---

## Sumário

1. [Contexto, problema e como o sistema funciona hoje](#1-contexto-problema-e-como-o-sistema-funciona-hoje)
2. [Pesquisa: como o mercado resolve](#2-pesquisa-como-o-mercado-resolve)
3. [Bibliotecas e documentação consultada](#3-bibliotecas-e-documentação-consultada)
4. [Dependências novas](#4-dependências-novas)
5. [Decisões](#5-decisões)
6. [O fluxo](#6-o-fluxo)
7. [Modelo de dados e migration](#7-modelo-de-dados-e-migration)
8. [Implementação](#8-implementação)
9. [Cenários BDD](#9-cenários-bdd)
10. [Plano de testes](#10-plano-de-testes)
11. [Ordem de execução e commits](#11-ordem-de-execução-e-commits)
12. [Verificação](#12-verificação)
13. [Riscos e conversa com outros planos](#13-riscos-e-conversa-com-outros-planos)
14. [Fora do escopo](#14-fora-do-escopo)
15. [Relatório final](#15-relatório-final)
16. [Fontes](#16-fontes)

---

## 1. Contexto, problema e como o sistema funciona hoje

**Problema.** Hoje ninguém sabe quanto tempo leva cada ação do site (abrir a pelada, inscrever, registrar um
gol, entrar) nem quais consultas ao banco são lentas. O único sinal é o `console.error` de erro não tratado
e o `security-log`. Sem medida, não dá para decidir o que otimizar numa `t4g.small` de 2 GiB que divide
memória entre Next, Postgres e Caddy.

**Objetivo.** O servidor passa a emitir **traces OpenTelemetry**: um por requisição (rota de API, Server
Action ou render de página), com as consultas Prisma como filhas, enviados ao **Grafana Cloud (plano free)**.
No Grafana, o desenvolvedor vê (a) a linha do tempo de uma requisição lenta e (b) um painel com p50/p95 por
rota e por consulta. Só servidor: nada roda no navegador.

| Tema | Onde | O que acontece |
| --- | --- | --- |
| Sem telemetria | `package.json`, `src/` | Nenhum pacote `@opentelemetry/*`, nenhum `instrumentation.ts`; `grep -ri 'otel\|opentelemetry\|grafana'` em `src` e `docs` só acha comentários sobre CloudWatch em `security-log.ts` e `avaliacao-mcp.md` |
| Next | `package.json` | `next@16.3.5`; a convenção `src/instrumentation.ts` (`register()` roda uma vez ao subir o servidor) e os spans do Next vêm prontos, ligados quando há um tracer provider global (`node_modules/next/dist/docs/01-app/02-guides/open-telemetry.md`) |
| Spans do Next | `node_modules/next/dist/server/base-server.js:487-528` | Raiz `GET` com `http.method` e `http.target = req.url` **no início**; no fim vira `GET /rota` com `http.route`, `next.route`, `http.status_code`. 5xx marca erro |
| Server Actions | `src/actions/*.ts` (7 actions) | **Não têm span próprio** no Next: aparecem como `POST /<página que chamou>`. Conferido nas listas `NextVanillaSpanAllowlist` de `lib/trace/constants.js` |
| Proxy | `src/proxy.ts` | Roda antes de tudo e toca o banco na renovação de sessão (`rotateRefreshToken`). No Next 16.3.5 o proxy Node roda em contexto desanexado (`runWithDetachedContext`, `lib/trace/tracer.js:146`): os spans dele saem em **trace separado** do request |
| Prisma | `src/lib/prisma.ts`, `prisma/schema.prisma` | `@prisma/client` 7.10.0 + `@prisma/adapter-pg` 7.10.0 (driver `pg` 8.23), gerador `prisma-client`, sem engine Rust. O runtime (`node_modules/@prisma/client/runtime/client.js`) lê `globalThis.V7_PRISMA_INSTRUMENTATION` a cada consulta e, se houver, emite spans `operation`, `compile`, `db_query` (kind CLIENT, atributos `db.query.text` com a SQL **parametrizada** e `db.system.name`), `transaction`, `start/commit/rollback_transaction`, `connect`. Não precisa de `previewFeatures` |
| Concorrência | `src/lib/realtime.ts` (`withLock`) | `previous.then(fn, fn)`: o contexto do OpenTelemetry (AsyncLocalStorage) é o de quem chamou, então as consultas dentro do lock continuam filhas da requisição. O plano testa isso |
| SSE | `src/app/api/game-days/[id]/stream/route.ts` | Conexão de minutos; **a cada 1 s** cada conexão aberta chama `syncMatchClock`, que faz uma consulta ao banco. Um trace por conexão ficaria com milhares de spans e dominaria a cota |
| Segredo na URL | `src/app/reset-password/page.tsx:20-26` | O token de redefinição vai em `?token=`. O Next copia `req.url` inteira para `http.target`; sem tratamento, **o token iria para o Grafana**. O callback do Google (`/api/auth/callback/google?code=&state=`) tem o mesmo problema |
| Configuração | `docker-compose.yml`, `docker-compose.prod.yml`, `docker-compose.e2e.yml` | O `app` recebe variáveis por `environment:` (com `${VAR:-padrão}`); o E2E zera as externas (S3, SMTP, Google) explicitamente. Produção lê o `.env` do host (`/opt/voacraque`), fora do git |
| Deploy | `.github/workflows/deploy.yml`, `scripts/remote-deploy.sh` | Imagem arm64 no ECR, `docker compose up -d` na instância. O que roda em produção é decisão do desenvolvedor: este plano não toca na instância |
| Testes | `jest.config.ts`, `tests/` | Três projetos Jest (unit, component, integration com Postgres real). Cobertura por pasta; `src/**` entra no denominador |

---

## 2. Pesquisa: como o mercado resolve

Pesquisa feita em 15/12/2026 (fontes na [seção 16](#16-fontes)). Filtro de uso real: o Voa Craque é um app
pequeno, de um desenvolvedor, numa instância de 2 GiB e ~US$ 20–25/mês; o que importa é custo zero e pouca RAM.

| Abordagem | Como funciona | Prós | Contras | Entrada / quem usa |
| --- | --- | --- | --- | --- |
| **OpenTelemetry + Grafana Cloud (Tempo)** | O app envia traces OTLP/HTTP ao gateway; o Grafana consulta com TraceQL (`quantile_over_time` dá p50/p95 sem gerar métricas) ou gera métricas RED pelo metrics-generator | Padrão aberto (troca de destino sem mudar código), free com 50 GB de traces/14 dias, endpoint no Brasil | Montar o painel; free não tem self-serve do metrics-generator; retenção de 14 dias | Free; Pro US$ 19/mês + uso |
| Sentry Tracing (`@sentry/nextjs`) | SDK próprio sobre OTel, com `prismaIntegration()` | Pronto para Next e Prisma | 1 usuário no free, 5M spans/30 dias, o dado fica no Sentry (não no Grafana que o desenvolvedor pediu); a doc diz que o Prisma 8 não terá tracing nativo | Free; Team ~US$ 26–29/mês |
| Datadog APM | Agente no host + `dd-trace` | Muito completo | Sem free de APM; exige agente (RAM) | ~US$ 31/host/mês |
| New Relic APM | Agente ou OTLP | Free de 100 GB/mês | 1 usuário full; o dado fica no vendor | Free |
| SigNoz / Jaeger self-hosted | Coletor + ClickHouse (SigNoz) ou Collector + Prometheus (Jaeger SPM) | Sem licença | SigNoz pede ≥ 4 GiB de RAM: **não cabe** na `t4g.small`; Jaeger tem mais peças para operar | Infra própria |
| Prisma Optimize / Query Insights | Painel de consultas da Prisma | — | Optimize **descontinuado** em 23/03/2026; Query Insights só no Prisma Postgres (o app usa Postgres 17 em container) | — |
| `pg_stat_statements` | Extensão do Postgres; normaliza para `$1` | Grátis, dentro do banco | Só média/desvio/min/máx (**sem p95**), exige `shared_preload_libraries` + reinício, não liga a consulta à rota | — |

**Escolha: OpenTelemetry → Grafana Cloud free**, exportando direto do app (sem Alloy), porque é o destino que o
desenvolvedor pediu, custa zero, não gasta RAM da instância com Grafana/Tempo e os spans do Prisma já ligam
a consulta à rota que a causou, o que o `pg_stat_statements` não faz. O que a pesquisa mudou no desenho:

- **Versão do SDK.** O OpenTelemetry JS 3.0 saiu em 20/10/2026, mas o `@vercel/otel` 2.3.0 e o
  `@prisma/instrumentation` 7.10.1 ainda são da linha 2.x (peers `>=2 <3` e `^0.207`). Usar os três na
  mesma linha 2.x evita duas cópias do pacote `instrumentation` (decisão D2).
- **Prisma 8.** O dist-tag `latest` do CLI `prisma` já aponta para `8.0.0-rc.43`, e a Sentry documenta que o
  Prisma 8 não tem tracing nativo. O `package.json` fixa `7.10.0` exato: **não suba a major do Prisma** sem
  rever este plano.
- **Cota.** A página de preços diz "No charges ever", mas não diz o que acontece ao estourar; relatos da
  comunidade dizem que o excedente é descartado até o reset mensal. É incerto: o plano limita o volume
  (D4) e o executor mede spans por requisição.
- **Span metrics do Grafana.** Por padrão só geram métricas de spans `SERVER`; o `db_query` é `CLIENT` e o
  `operation` é `INTERNAL`, então o p95 **por consulta** não sai delas. Por isso o painel usa TraceQL
  metrics (D6).
- **Segredo na URL** (seção 1): nenhum dos produtos acima resolve sozinho; é regra nossa (D5).

---

## 3. Bibliotecas e documentação consultada

Ordem do CLAUDE.md: versão instalada → `node_modules` → web.

| Pacote | Versão | O que foi lido | Link |
| --- | --- | --- | --- |
| `next` | 16.3.5 (instalada) | `node_modules/next/dist/docs/01-app/02-guides/open-telemetry.md` e `instrumentation.md`; código de `server/base-server.js` (atributos do span raiz), `server/lib/trace/tracer.js` e `constants.js` | [nextjs.org/docs/app/guides/open-telemetry](https://nextjs.org/docs/app/guides/open-telemetry) |
| `@prisma/client` | 7.10.0 (instalada) | `node_modules/@prisma/client/runtime/client.js`: nomes e atributos dos spans, leitura de `V7_PRISMA_INSTRUMENTATION` | [prisma.io/docs/orm/prisma-client/observability-and-logging/opentelemetry-tracing](https://www.prisma.io/docs/orm/prisma-client/observability-and-logging/opentelemetry-tracing) (a página ainda lista spans `prisma:engine:*` da engine antiga; vale o código instalado) |
| `@prisma/instrumentation` | 7.10.1 (tarball baixado, **não instalado**) | `package.json` (deps, peers, licença); a classe aceita `ignoreSpanTypes` | [npm](https://www.npmjs.com/package/@prisma/instrumentation) |
| `@vercel/otel` | 2.3.0 (tarball baixado, **não instalado**) | `dist/types/types.d.ts` (opções `serviceName`, `instrumentations`, `traceSampler`, `spanProcessors`); lê `OTEL_EXPORTER_OTLP_*` e usa `http/protobuf` | [npm](https://www.npmjs.com/package/@vercel/otel) |
| OpenTelemetry JS | API 1.10, SDK 2.x/3.x | Blog do 3.0; `sdk-trace-node` está **deprecated** (a doc do Next ainda cita) | [opentelemetry.io/blog/2026/otel-js-sdk-3-0](https://opentelemetry.io/blog/2026/otel-js-sdk-3-0/) |
| Grafana Cloud | — | Envio OTLP, limites, regiões, TraceQL metrics | seção 16 |

O executor **relê** o `.d.ts` do `@vercel/otel` e o código do Prisma depois de instalar; se algo divergir
daqui (nome de opção, atributo), a versão instalada vale, e o relatório registra a diferença.

---

## 4. Dependências novas

Todas só no servidor (nada no bundle do navegador). Compatibilidade: Node 24 (as linhas 2.x pedem Node ≥ 18.19/20.6), Next 16.3.5 (o guia do Next recomenda o `@vercel/otel` e diz que funciona fora da Vercel), React 19 (não se aplica: sem código de cliente).

| Pacote | O que resolve | Alternativa sem dependência e por que não serve | Versão | Licença | Último release | Manutenção |
| --- | --- | --- | --- | --- | --- | --- |
| `@vercel/otel` | `registerOTel`: configura provider, exportador OTLP (lê `OTEL_EXPORTER_OTLP_*`), sampler e processadores com poucas linhas, e compatível com o Next | Escrever o `NodeSDK` à mão: mais código, avisos de "critical dependency" no build do Next e exige a linha 3.x, que conflita com o Prisma (D2) | `2.3.0` exata | MIT | 05/11/2026 | Mantido pela Vercel; o Next 16 o documenta |
| `@prisma/instrumentation` | Emite os spans de consulta (`operation`, `db_query`...) | Medir à mão com `$extends` ou o evento `onQuery`: reinventa os spans e perde a ligação com a requisição | `^7.10.1` (mesma major do client) | Apache-2.0 | 15/10/2026 | Mantido pela Prisma, versionado junto do client |
| `@opentelemetry/api` | API global (`trace`, `context`); peer dos dois acima | — (peer obrigatório) | `^1.10.0` (faixa pedida `>=1.9 <2`) | Apache-2.0 | 20/10/2026 | Projeto CNCF |
| `@opentelemetry/sdk-trace-base`, `@opentelemetry/resources` | Peers do `@vercel/otel` (faixa `>=2 <3`); o sampler e o processador do plano usam `sdk-trace-base` em tempo de execução | — (peers obrigatórios) | a mais recente **2.x** | Apache-2.0 | executor registra com `npm view <pkg> time` | CNCF |
| `@opentelemetry/instrumentation` | Peer do `@vercel/otel` (`>=0.200 <0.300`) e dependência do `@prisma/instrumentation` | — | **`~0.207.0`**, igual ao que o Prisma pede, para existir uma cópia só | Apache-2.0 | executor registra | CNCF |
| `@opentelemetry/api-logs`, `@opentelemetry/sdk-logs`, `@opentelemetry/sdk-metrics` | Peers do `@vercel/otel` que o guia do Next manda instalar (`api-logs`/`sdk-logs`); `sdk-metrics` aparece nos peers de 2.3.0 | — | a mais recente em `>=0.200 <0.300` (logs) e `>=2 <3` (metrics) | Apache-2.0 | executor registra | CNCF |
| `@opentelemetry/context-async-hooks` (**devDependency**) | Gerenciador de contexto que os testes de integração registram para os spans do Prisma herdarem o pai | — (sem ele o contexto não propaga no Jest) | a mais recente **2.x** | Apache-2.0 | executor registra | CNCF |

Regras para o executor: instalar com `npm install` (os caminhos do lock mudam), conferir com `npm ls` que
`@opentelemetry/instrumentation` aparece **uma vez**, e colocar no relatório a versão resolvida e a data do
último release de cada pacote (`npm view <pacote> version time.modified`). Se um peer não resolver na faixa
acima, pare e pergunte. A decisão está em D2.

---

## 5. Decisões

### D1. Para onde vão os traces e por qual caminho?

- [x] **A (recomendado, e a escolha do desenvolvedor):** Grafana Cloud free, **direto do app** por OTLP/HTTP (`http/protobuf`), configurado só por variáveis de ambiente. Zero RAM extra na instância; três variáveis; o token fica no `.env` do host (já fora do git).
- [ ] B: A + Grafana Alloy como coletor na instância. A Grafana o recomenda em produção (retry, fila, redação), mas não há número confiável de memória para traces e a `t4g.small` tem 2 GiB divididos. Reabra se o app perder spans por queda do gateway.
- [ ] C: Grafana + Tempo na própria EC2. Disputa RAM com o Postgres; provavelmente exige subir de instância (custo).

Sem o gateway (queda, token errado), o exportador falha em silêncio e o app segue respondendo; isso é cenário 10.

### D2. Qual SDK OpenTelemetry?

- [x] **A (recomendado):** `@vercel/otel` 2.3.0 + `@prisma/instrumentation`, tudo na linha **2.x** do OpenTelemetry. Uma chamada a `registerOTel` em `src/instrumentation.ts`; uma só cópia de `@opentelemetry/instrumentation`. A doc do Next recomenda. Custo: fica preso na 2.x, que tem suporte por 1 ano a partir de 20/10/2026; revisitar então.
- [ ] B: `@opentelemetry/sdk-node` 0.302 + `sdk-trace` 3.x, configuração manual. É a linha nova, mas o `@prisma/instrumentation` 7.10.1 puxa a 0.207 (duas cópias do pacote `instrumentation`, não testado), o `NodeSDK` gera avisos de build no Next e a doc do Next ainda manda `sdk-trace-node`, que está deprecated.
- [ ] C: Sem OpenTelemetry, só `onQuery` do Prisma + `performance.now()` em log. Sem trace nem Grafana de traces.

### D3. Como medir o tempo de cada consulta ao banco?

- [x] **A (recomendado):** `PrismaInstrumentation` (spans `operation` com `Model.action` e `db_query` com a SQL parametrizada). Funciona com o driver adapter e o query compiler do Prisma 7 (conferido no runtime instalado). Para reduzir volume, ignorar os spans `serialize` e `compile` (`ignoreSpanTypes`); ficam `operation`, `db_query`, `transaction` e `connect`.
- [ ] B: `@opentelemetry/instrumentation-pg` (spans do `pg`). Redundante para o tempo da consulta; só acrescentaria a espera por conexão do pool, e não está confirmado que ele "pega" o `pg` importado pelo adapter. Fica como melhoria futura.
- [ ] C: Manter também `serialize` e `compile`. Mais detalhe, ~2 spans a mais por consulta, sem uso no painel.

### D4. Quanto amostrar e o que descartar?

- [x] **A (recomendado):** `ParentBased(TraceIdRatio(r))` com `r` lido de `OTEL_TRACES_SAMPLER_ARG` (padrão **1** = tudo, porque o tráfego é pequeno e o interesse é achar a requisição lenta), e um sampler próprio que **descarta a rota SSE** `/api/game-days/<id>/stream` (e todos os spans filhos, por herdarem a decisão do pai). Variável `OTEL_TRACE_SSE=true` liga a rota SSE só para investigação. `r` inválido (não numérico, < 0 ou > 1) vira 1.
  - O sampler decide pelo atributo `http.target`, que existe desde o início do span raiz; `http.route` só aparece no fim (seção 1).
  - Consequência aceita: o custo do tique de 1 s da SSE (`syncMatchClock`) não aparece no Grafana. Isso é uma melhoria separada (seção 14).
- [ ] B: Só `OTEL_TRACES_SAMPLER` padrão, sem tratar a SSE. Um trace por conexão aberta com um span de consulta por segundo; estoura a cota sem informação útil e distorce o p95 da rota.
- [ ] C: Amostrar 10% sempre. Esconde a requisição lenta isolada, justamente o que se quer achar.

### D5. Como impedir que token e código de OAuth vão para o Grafana?

- [x] **A (recomendado):** um `SpanProcessor` próprio (`onStart`) que **remove a query string e o fragmento** de `http.target`, `http.url` e `url.full`, e apaga `url.query`. Fica `/reset-password`, `/api/auth/callback/google`. Os UUIDs de pelada/jogador nos caminhos (`/api/players/<uuid>`) ficam: são identificadores internos, sem nome nem e-mail, e a rota normalizada (`http.route`) agrupa o painel.
- [ ] B: Também trocar os UUIDs do caminho por `:id`. Mais privado, mas perde a ligação "essa requisição foi da pelada tal" na hora de depurar; o `http.route` já agrupa. Reabra se quiser anonimizar.
- [ ] C: Não tratar. **Não escolha**: o token de redefinição de senha e o `code` do Google ficariam em serviço de terceiro por 14 dias.

### D6. Como o painel calcula p50/p95?

- [ ] **A (recomendado):** **TraceQL metrics** (`quantile_over_time`) direto sobre os traces, sem gerar métricas: não consome as 10k séries do free nem depende do metrics-generator (que não é self-serve no free e não cobre `CLIENT`/`INTERNAL`). Dashboard em JSON no repositório, importado pelo desenvolvedor. Janela e precisão do quantil no free são incertas; o executor valida localmente (D7) e registra.
- [ ] B: Ligar o metrics-generator / Application Observability do Grafana. Dá telas RED prontas por rota, mas consome séries do free, exige ação em console e não dá p95 por consulta.
- [x] C: Sem dashboard versionado; só o Explore do Grafana.

### D7. Como validar sem enviar dados à nuvem durante o desenvolvimento?

- [x] **A (recomendado):** um `docker-compose.observabilidade.yml` (commitado) com a imagem `grafana/otel-lgtm` (Grafana + Tempo + coletor OTLP em uma imagem) em portas livres (Grafana em `3001`, OTLP em `4318`; a `3000` é do container de dev). O executor confere a tag e as portas atuais da imagem na documentação dela. Só para uso local; sobe e desce sob demanda.
- [ ] B: Validar direto no Grafana Cloud do desenvolvedor. Exige a conta e envia dados de teste à nuvem; a conta só existe depois deste plano.

### D8. Como a telemetria liga e desliga?

- [x] **A (recomendado):** desligada por padrão. `register()` só chama `registerOTel` se `OTEL_EXPORTER_OTLP_ENDPOINT` (ou `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`) estiver preenchida e `OTEL_SDK_DISABLED` não for `true`, e só no runtime `nodejs`. Dev, Jest e E2E ficam sem nenhum overhead nem tentativa de rede; o E2E recebe o endpoint vazio explícito no compose.
- [ ] B: Sempre ligada, controlada só por `OTEL_SDK_DISABLED`. Dev e CI passariam a tentar exportar para `localhost:4318` e registrar erro.

---

## 6. O fluxo

Do ponto de vista do desenvolvedor (não há tela nova para jogador ou organizador).

**Uma vez (manual, fora deste plano de execução):**

1. Criar o stack no Grafana Cloud, plano Free, na região do Brasil se o free permitir (`sa-east-1` da AWS); se não, a mais próxima disponível.
2. Em Administration → Cloud Access Policies, criar uma política com o escopo `traces:write` e um token.
3. No card "OpenTelemetry" do stack, anotar o endpoint (`https://otlp-gateway-<região>.grafana.net/otlp`) e o **instance ID**.
4. Gerar o cabeçalho sem imprimir o token no terminal compartilhado:
   `printf '%s' "<instance_id>:<token>" | base64 | tr -d '\n'`.
5. No `.env` do host (`/opt/voacraque/.env`, por SSM), acrescentar `OTEL_EXPORTER_OTLP_ENDPOINT`,
   `OTEL_EXPORTER_OTLP_HEADERS="Authorization=Basic <base64>"` e `OTEL_ENVIRONMENT=production`; rodar o deploy.
6. Importar `observabilidade/dashboard-latencia.json` (Dashboards → Import), apontando a fonte de dados Tempo.

**No dia a dia:**

1. O jogador usa o site normalmente; cada requisição vira um trace (`GET /rota`, `POST /rota`, `RSC GET /rota`).
2. No Grafana, abrir o painel "Voa Craque — latência": p50/p95 por rota, p50/p95 por consulta (`User.findUnique`,
   `Match.findFirst`...), volume e taxa de erro.
3. Clicar numa rota lenta, abrir um trace de exemplo e ver quais consultas Prisma consumiram o tempo.

---

## 7. Modelo de dados e migration

Não se aplica: nenhuma tabela, coluna ou migration. A telemetria não grava nada no Postgres.

---

## 8. Implementação

Comentários em português **sem acentos**; textos de documentação **com** acentos.

### 8.1 Dependências

`npm install` das dependências da [seção 4](#4-dependências-novas) (as de teste com `-D`). Commit só de
`package.json` e `package-lock.json`.

### 8.2 `src/lib/telemetry.ts` (módulo puro, testado em `tests/unit/`)

Sem banco, sem relógio, sem rede. Exporta:

- `telemetryEnabled(env = process.env): boolean` (D8).
- `sampleRatioFrom(env): number` — lê `OTEL_TRACES_SAMPLER_ARG`; inválido → 1 (D4).
- `isStreamPath(target: string): boolean` — casa `^/api/game-days/[^/]+/stream(\?|$)`, e só ele.
- `redactUrl(value: string): string` — remove `?...` e `#...` (D5); aceita caminho (`/a?b`) e URL completa.
- `createSampler(env): Sampler` — `ParentBasedSampler({ root: <sampler próprio> })`, em que o sampler próprio
  devolve `NOT_RECORD` quando `isStreamPath(attributes["http.target"])` e `OTEL_TRACE_SSE` não é `true`, e
  senão delega a `TraceIdRatioBasedSampler(sampleRatioFrom(env))`.
- `class RedactingSpanProcessor implements SpanProcessor` — em `onStart`, reescreve `http.target`, `http.url`,
  `url.full` com `redactUrl` e apaga `url.query`; `onEnd`, `shutdown` e `forceFlush` são no-ops.

Tipos e classes vêm de `@opentelemetry/sdk-trace-base` e `@opentelemetry/api`.

### 8.3 `src/instrumentation.ts`

Convenção do Next (na raiz de `src/`, ao lado de `app/`). Mantenha curto (entra na cobertura):

```ts
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { telemetryEnabled, createSampler, RedactingSpanProcessor } = await import("@/lib/telemetry");
  if (!telemetryEnabled()) return;
  const { registerOTel } = await import("@vercel/otel");
  const { PrismaInstrumentation } = await import("@prisma/instrumentation");
  registerOTel({
    serviceName: "voacraque",
    traceSampler: createSampler(process.env),
    spanProcessors: ["auto", new RedactingSpanProcessor()],
    instrumentations: [new PrismaInstrumentation({ ignoreSpanTypes: [/serialize/, /compile/] })],
  });
}
```

O esqueleto acima é a intenção, não código final: o executor confere no `.d.ts` instalado o formato exato de
`spanProcessors` (o `"auto"` mantém o exportador OTLP padrão do `@vercel/otel`), de `instrumentations` e de
`ignoreSpanTypes`, e **confirma que o `RedactingSpanProcessor` roda antes do exportador** (a ordem do array
vale; se `"auto"` precisar vir depois, inverta). Se `@prisma/instrumentation` ou `@vercel/otel` gerarem aviso no
`next build`, avalie `serverExternalPackages` em `next.config.ts` e registre.

### 8.4 Variáveis e compose

- `docker-compose.yml` (serviço `app`): `OTEL_EXPORTER_OTLP_ENDPOINT: ${OTEL_EXPORTER_OTLP_ENDPOINT:-}`,
  `OTEL_EXPORTER_OTLP_HEADERS: ${OTEL_EXPORTER_OTLP_HEADERS:-}`, `OTEL_EXPORTER_OTLP_PROTOCOL: http/protobuf`,
  `OTEL_TRACES_SAMPLER_ARG: ${OTEL_TRACES_SAMPLER_ARG:-1}`, `OTEL_TRACE_SSE: ${OTEL_TRACE_SSE:-false}`,
  `OTEL_RESOURCE_ATTRIBUTES: deployment.environment=${OTEL_ENVIRONMENT:-development}`. `OTEL_SERVICE_NAME` não é
  necessário (o nome vai no `registerOTel`).
- `docker-compose.e2e.yml`: `OTEL_EXPORTER_OTLP_ENDPOINT: ""` e `OTEL_EXPORTER_OTLP_HEADERS: ""`, ao lado das outras
  chaves externas zeradas.
- `docker-compose.prod.yml`: nada a mudar (herda do base; o `.env` do host preenche).
- `README.md`, tabela "Variáveis de ambiente": uma linha por variável acima.

### 8.5 Ambiente local de validação (D7)

`docker-compose.observabilidade.yml` com o serviço `lgtm` (`grafana/otel-lgtm`, tag fixa conferida na
documentação da imagem; Grafana em `3001:3000`, OTLP HTTP em `4318:4318`, volume nomeado opcional). Cabeçalho
com o comando de uso e o aviso "só desenvolvimento".

### 8.6 Dashboard

`observabilidade/dashboard-latencia.json` (pasta nova na raiz, para configuração do Grafana que não é
documentação nem script). Fonte de dados por variável (`${DS_TEMPO}`). Painéis, todos TraceQL metrics:

| Painel | Consulta (ponto de partida; o executor valida e ajusta localmente) |
| --- | --- |
| p50/p95 por rota | `{ kind = server && span.http.route != nil } \| quantile_over_time(span:duration, .5, .95) by (span.http.route)` |
| p50/p95 por consulta | `{ name = "prisma:client:operation" } \| quantile_over_time(span:duration, .5, .95) by (span.name)` — aqui `span.name` é o **atributo** `Model.action`; se não resolver, `by (span.model, span.method)` |
| Requisições por segundo por rota | `{ kind = server } \| rate() by (span.http.route)` |
| Erros 5xx por rota | `{ kind = server && span.http.status_code >= 500 } \| rate() by (span.http.route)` |
| Requisições mais lentas (tabela) | busca TraceQL `{ kind = server } \| select(span.http.route, span.http.status_code)` ordenada por duração |

### 8.7 Documentação

`docs/arquitetura/arquitetura-observabilidade.md`: o que é medido, o que **não** é (Server Actions aparecem como
`POST /<página>`; SSE descartada; proxy em trace separado no Next 16.3.5), como ligar, quais variáveis, como
importar o painel, limites do free (50 GB de traces, 14 dias, 3 usuários), a regra de privacidade (D5) e como
investigar com `OTEL_TRACE_SSE=true`. Sem segredos e sem o endpoint real.

---

## 9. Cenários BDD

**Cenário 1: telemetria desligada por padrão**
Dado que `OTEL_EXPORTER_OTLP_ENDPOINT` está vazia
Quando o servidor sobe
Então o SDK não é iniciado, nenhuma conexão de rede de telemetria é aberta e nenhuma consulta emite span.

**Cenário 2: telemetria ligada**
Dado que o endpoint está preenchido e `OTEL_SDK_DISABLED` não é `true`
Quando o servidor sobe no runtime Node
Então o SDK é registrado uma vez com o serviço `voacraque`, o sampler do plano, o redator de URL e a instrumentação do Prisma.

**Cenário 3: uma requisição vira um trace com as consultas dentro**
Dado a telemetria ligada
Quando o jogador abre a página de uma pelada
Então o Grafana mostra um trace com a raiz `GET /<rota>` e, dentro dele, spans `prisma:client:operation`
(`User.findUnique`, `GameDay.findUnique`...) cada um com seu `db_query`; inclusive as consultas feitas dentro de `withLock`.

**Cenário 4: a consulta aparece sem valores**
Dado um jogador com usuário `jogador-secreto`
Quando o app busca esse usuário
Então o span `db_query` traz a SQL com `$1` e nenhum atributo de nenhum span contém `jogador-secreto`.

**Cenário 5: o token de redefinição de senha não sai do servidor**
Dado um link `/reset-password?token=SEGREDO123`
Quando o jogador abre o link
Então o span raiz tem `http.target = /reset-password` e nenhum atributo contém `SEGREDO123`.

**Cenário 6: o código do Google não sai do servidor**
Dado o retorno do Google em `/api/auth/callback/google?code=ABC&state=XYZ`
Quando o app processa o login
Então os atributos `http.target`, `http.url` e `url.full` dos spans não contêm `code`, `state`, `ABC` nem `XYZ`.

**Cenário 7: a conexão ao vivo não gera trace**
Dado a telemetria ligada
Quando um celular abre `/api/game-days/<id>/stream` e o servidor consulta o banco a cada segundo
Então nenhum span dessa conexão (nem as consultas filhas) é exportado, a menos que `OTEL_TRACE_SSE=true`.

**Cenário 8: a taxa de amostragem é respeitada**
Dado `OTEL_TRACES_SAMPLER_ARG=0`
Quando chegam requisições comuns
Então nenhum trace novo é exportado; com `1`, todos são; com valor inválido (`abc`, `-1`, `2`), vale `1`;
e um span filho segue a decisão do pai.

**Cenário 9: o painel mostra p50 e p95**
Dado tráfego de teste contra o ambiente local de validação
Quando o painel "Voa Craque — latência" é aberto
Então ele mostra p50 e p95 por rota e por consulta Prisma, volume por rota e erros 5xx.

**Cenário 10: o Grafana fora do ar não derruba o site**
Dado um endpoint que recusa conexão (porta fechada)
Quando o jogador usa o site
Então as páginas e a API respondem normalmente (200/302) e o servidor não encerra.

---

## 10. Plano de testes

Camadas conforme o `docs/guias/guia-de-testes.md`: módulo puro no unitário; a regra "o Prisma emite spans sem
valores e herdando a requisição" na integração (Postgres real). Não há tela nem rota nova: componente e E2E de
jornada **não se aplicam**; o E2E existente prova que o app sobe, com a telemetria desligada, na imagem do deploy.
"Permissão dos quatro papéis" não se aplica (nenhuma rota nova). Limites 0, 1, máximo e máximo + 1 aplicam-se à
taxa de amostragem (0, 1, 1,0001 e −0,1).

| Camada | Arquivo | Caso (`it`) | Cenário / decisão | Regra que protege |
| --- | --- | --- | --- | --- |
| Unitário | `tests/unit/telemetry.test.ts` | "sem endpoint a telemetria fica desligada" | 1 / D8 | padrão seguro: dev, Jest e E2E não exportam |
| Unitário | `tests/unit/telemetry.test.ts` | "endpoint vazio ou só espaços continua desligado" | 1 / D8 | a variável zerada no compose do E2E não liga nada |
| Unitário | `tests/unit/telemetry.test.ts` | "endpoint geral ou endpoint de traces liga a telemetria" | 2 / D8 | as duas variáveis padrão do OTel valem |
| Unitário | `tests/unit/telemetry.test.ts` | "OTEL_SDK_DISABLED=true desliga mesmo com endpoint; 'false' não desliga" | 1 / D8 | interruptor de emergência sem tirar o endpoint |
| Unitário | `tests/unit/telemetry.test.ts` | "taxa 0 e taxa 1 são aceitas; 1,0001, -0,1, 'abc' e vazio viram 1" | 8 / D4 | limites da taxa; valor inválido nunca zera a coleta em silêncio |
| Unitário | `tests/unit/telemetry.test.ts` | "taxa 0 não amostra nenhum trace e taxa 1 amostra todos" | 8 / D4 | a amostragem respeita a taxa |
| Unitário | `tests/unit/telemetry.test.ts` | "filho de span amostrado é amostrado e filho de descartado é descartado" | 7, 8 / D4 | decisão herdada: descartar a raiz da SSE descarta as consultas filhas |
| Unitário | `tests/unit/telemetry.test.ts` | "descarta GET /api/game-days/<id>/stream, com ou sem query" | 7 / D4 | SSE fora do trace |
| Unitário | `tests/unit/telemetry.test.ts` | "não descarta /api/game-days/<id>/live, /api/game-days/<id>/stream/x nem /api/game-days//stream" | 7 / D4 | o filtro pega só a rota certa (negativo) |
| Unitário | `tests/unit/telemetry.test.ts` | "OTEL_TRACE_SSE=true volta a amostrar a rota SSE" | 7 / D4 | investigação liga a SSE de propósito |
| Unitário | `tests/unit/telemetry.test.ts` | "redactUrl tira query e fragmento de caminho e de URL completa" | 5, 6 / D5 | segredo na URL não sai |
| Unitário | `tests/unit/telemetry.test.ts` | "redactUrl não mexe em caminho sem query nem em string vazia" | 5 / D5 | sem efeito colateral (negativo) |
| Unitário | `tests/unit/telemetry.test.ts` | "o processador reescreve http.target, http.url e url.full e apaga url.query num span real exportado" | 5, 6 / D5 | nenhum atributo exportado contém `SEGREDO123`, `ABC`, `XYZ` |
| Unitário | `tests/unit/telemetry.test.ts` | "o processador mantém os demais atributos e não cria atributo ausente" | 5 / D5 | só toca o que é URL |
| Unitário | `tests/unit/instrumentation.test.ts` | "no runtime nodejs com endpoint, registra o OTel uma vez com serviço voacraque, sampler, redator e Prisma" | 2 / D2, D3, D8 | a ligação certa de tudo |
| Unitário | `tests/unit/instrumentation.test.ts` | "sem endpoint ou no runtime edge, não registra nada" | 1 / D8 | desligado por padrão; edge fora |
| Integração | `tests/integration/services/telemetry-prisma.test.ts` | "sem instrumentação registrada, consultas não emitem spans do Prisma" | 1 | desligado = zero overhead (negativo) |
| Integração | `tests/integration/services/telemetry-prisma.test.ts` | "findUnique gera operation 'User.findUnique' com db_query filho (kind CLIENT, db.system.name postgresql)" | 3 / D3 | cada consulta é medida e nomeada por modelo e ação |
| Integração | `tests/integration/services/telemetry-prisma.test.ts` | "a SQL do db_query tem $1 e nenhum atributo de nenhum span contém o valor consultado" | 4 / D3 | valores nunca saem |
| Integração | `tests/integration/services/telemetry-prisma.test.ts` | "serialize e compile não são exportados" | 3 / D3 | volume reduzido como decidido |
| Integração | `tests/integration/services/telemetry-prisma.test.ts` | "consulta dentro de callRoute e dentro de withLock continua filha do span ativo" | 3 | o contexto não se perde no lock nem no handler |
| Integração | `tests/integration/services/telemetry-prisma.test.ts` | "uma transação gera o span transaction com as consultas dentro" | 3 / D3 | operações com `$transaction` aparecem inteiras |
| E2E | specs existentes (`npm run test:e2e -- --headed --spec cypress/e2e/<um spec de jornada>.cy.ts --config video=false`) | sem caso novo: a imagem do deploy sobe e o spec passa com o endpoint vazio | 1 / D8 | `instrumentation.ts` não quebra o build nem o boot |
| Verificação (relatório, manual) | seção 12, itens 3–7 | traces no Grafana local; painel; token ausente nos spans reais do Next; gateway fora do ar | 3, 5, 6, 9, 10 | o que só o Next real e o Grafana provam |

Exceções declaradas: os cenários **9 e 10** não têm teste automático porque dependem do Grafana e do
comportamento do exportador de terceiros; a prova é a verificação da seção 12, com comando e saída no
relatório. O cenário **6** é provado no unitário pela reescrita dos três atributos e, com o Next real, na verificação.

---

## 11. Ordem de execução e commits

Branch nova: `git fetch origin && git switch -c feat/observabilidade-grafana origin/main`, depois
`git branch --unset-upstream`. **Stage por caminho explícito**; confira `git status --short | grep -v '^??'` antes de
cada commit. O `docs/arquitetura/avaliacao-mcp.md` não rastreado é do desenvolvedor: não entra. Cada commit termina
com a linha `Co-Authored-By` do sistema.

1. `docs(observabilidade): plano de observabilidade com Grafana` — só este arquivo.
2. `chore(deps): adiciona opentelemetry, vercel/otel e prisma/instrumentation` — `package.json` e `package-lock.json`.
3. `test(unit): telemetria` — `tests/unit/telemetry.test.ts` **falhando** (o módulo ainda não existe; rode e guarde a saída no relatório).
4. `feat(telemetria): sampler, redacao de url e gate do opentelemetry` — `src/lib/telemetry.ts`, testes verdes.
5. `feat(telemetria): registra o opentelemetry no instrumentation.ts` — `src/instrumentation.ts`, `tests/unit/instrumentation.test.ts`, `docker-compose.yml`, `docker-compose.e2e.yml`.
6. `test(integration): spans do prisma sem valores e herdando a requisicao` — `tests/integration/services/telemetry-prisma.test.ts`.
7. `feat(observabilidade): ambiente local e dashboard de latencia` — `docker-compose.observabilidade.yml`, `observabilidade/dashboard-latencia.json`.
8. `docs(observabilidade): arquitetura, variaveis e verificacao` — `docs/arquitetura/arquitetura-observabilidade.md`, `README.md`, `docs/verificacoes/observabilidade/`.

Push e PR só com pedido explícito.

---

## 12. Verificação

Sem tela nova, não há screenshot a 375px do app. As evidências vão para `docs/verificacoes/observabilidade/`
(`relatorio.md` e screenshots do Grafana local).

1. `npm run lint`, `npm run typecheck`, `npm test` inteiro (mexeu em `src/lib/`), e um spec E2E de jornada na imagem Docker (comando da seção 10). Cole o resumo da saída de cada um.
2. `npm ls @opentelemetry/instrumentation` mostrando **uma** cópia.
3. Subir o Grafana local: `docker compose -f docker-compose.observabilidade.yml up -d`. Subir o app no host na porta 3100, como diz o CLAUDE.md, com o `DATABASE_URL` do `.env` carregado sem ecoar, mais
   `STORAGE_DRIVER=local UPLOAD_DIR=./uploads MAIL_DRIVER=console OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318 OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf`.
   Fazer backup do banco de dev (`pg_dump`) antes de ações que gravam.
4. Percorrer: login (`adminteste`), abrir a pelada, inscrever um jogador, registrar um lance, abrir a tela ao vivo. No Grafana local (Explore → Tempo), conferir: raiz `GET /rota`/`POST /rota`, filhos `prisma:client:operation` e `db_query`, **contagem de spans por requisição** (para projetar o volume contra os 50 GB do free), e que a rota SSE não gera trace.
5. Privacidade: gerar um link de redefinição (`password-reset` do seed de teste), abrir `/reset-password?token=<token>` e buscar no Tempo por `{ span.http.target =~ ".*token.*" }` — deve voltar vazio; confira também que um trace do callback do Google (`/api/auth/callback/google?code=x&state=y`, mesmo com falha de estado) não traz `code=`/`state=`.
6. Painel: importar `observabilidade/dashboard-latencia.json`, gerar tráfego (um laço de `curl` em rotas públicas e as telas acima) e tirar screenshot dos cinco painéis. Registrar qualquer consulta TraceQL que precisou ajuste e a janela mínima que funcionou.
7. Gateway fora do ar: subir o app com `OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4999` (porta fechada), fazer `curl -s -o /dev/null -w '%{http_code}' http://localhost:3100/login` repetidas vezes e mostrar que responde e que o processo segue vivo.
8. Memória: comparar o RSS do processo `next start` (com `docker stats` ou `ps -o rss`) com e sem telemetria, ocioso e depois de ~200 requisições. **Se o aumento passar de 100 MB, pare e pergunte** (a instância tem 2 GiB; a medição pública de overhead é de outra configuração e não vale como garantia).
9. Derrubar o ambiente local (`docker compose -f docker-compose.observabilidade.yml down`) e parar o servidor que **você** subiu, pelo PID.

---

## 13. Riscos e conversa com outros planos

| Risco | O que fazer |
| --- | --- |
| **Vazamento de segredo em span** (token de redefinição, `code`/`state` do Google) | D5 + testes unitários + verificação 5. Qualquer novo atributo de URL que o Next ou o `fetch` instrumentado emita precisa entrar na lista do redator; o relatório lista os atributos de URL realmente vistos nos traces |
| **Memória** na `t4g.small` (2 GiB) | Verificação 8 com limite de 100 MB; telemetria desligada por padrão; Alloy descartado |
| **Estouro da cota do free** (50 GB, comportamento ao passar é incerto) | Amostragem por variável (D4), SSE descartada, `serialize`/`compile` ignorados; o executor reporta spans por requisição; o desenvolvedor acompanha o uso na página de billing do Grafana e baixa `OTEL_TRACES_SAMPLER_ARG` se preciso |
| **Gateway fora do ar ou token errado** | O exportador descarta em silêncio; o app segue (cenário 10). Perda de spans é aceita (sem Alloy) |
| **Proxy em trace separado** (Next 16.3.5, contexto desanexado; corrigido em backport #100542 da linha 16.4) | Informado na doc de arquitetura. O plano não sobe o Next; as consultas da renovação de sessão aparecem como traces próprios |
| **Server Actions sem span próprio** | Aparecem como `POST /<página>`, com as consultas dentro; suficiente para "tempo das ações". Span manual por action fica fora do escopo |
| **Prisma 8** sem tracing nativo | Manter o Prisma na major 7 (pinada); reavaliar este plano antes de migrar |
| **Linha 2.x do OTel** com suporte de 1 ano (até ~20/10/2027) | Anotar na doc de arquitetura; revisitar quando o `@vercel/otel` e o `@prisma/instrumentation` aceitarem a 3.x |
| **TraceQL metrics no free**: janela e precisão do quantil não documentadas | Verificação 6 registra o que funcionou; plano B é o metrics-generator (D6, opção B) |
| **`withLock` e propagação de contexto** | Teste de integração dedicado (seção 10) |
| **Cobertura**: `src/instrumentation.ts` entra no denominador | Mantê-lo curto e coberto por `tests/unit/instrumentation.test.ts`; rodar `npm run test:coverage` e conferir os limites por pasta do `jest.config.ts` |
| Cruza com `docs/arquitetura/avaliacao-mcp.md` | Este plano não substitui o CloudWatch/AWS MCP daquela avaliação (logs e memória do host); são complementares |

---

## 14. Fora do escopo

- Logs e métricas de runtime (CPU/memória do host): ficam com o CloudWatch da avaliação de MCP.
- Medição no navegador (Web Vitals, tempo do toque até a tela atualizar): o escopo é só servidor.
- Alertas e SLOs no Grafana; Grafana Alloy; Grafana na própria EC2.
- Application Observability do Grafana e metrics-generator.
- Reduzir o tique de 1 s por conexão SSE (`syncMatchClock` consulta o banco a cada segundo por conexão). É o maior gerador de consultas hoje e a telemetria o esconde de propósito; vale um plano próprio, ligando `OTEL_TRACE_SSE=true` por alguns minutos para medir.
- Span manual por Server Action; atualizar o Next para a linha 16.4+ (backport do proxy); `pg_stat_statements`.
- Qualquer ação na conta Grafana Cloud, na instância ou no `.env` de produção: os passos estão na seção 6 para o desenvolvedor executar.

---

## 15. Relatório final

Formato da skill `/executar-plano`. Além do padrão, o relatório traz:

- o comando e o resumo da saída de lint, typecheck, `npm test`, cobertura e do spec E2E, mais a saída **falhando** do passo 3 da ordem de commits;
- versão resolvida e data do último release de cada dependência nova, e a saída do `npm ls @opentelemetry/instrumentation`;
- diferenças entre o que o plano afirma e o `.d.ts`/runtime instalados (opções de `registerOTel`, nomes de atributos, `ignoreSpanTypes`);
- spans por requisição medidos e a projeção de volume mensal contra os 50 GB;
- as medições de memória (verificação 8) e a lista dos atributos de URL vistos nos traces reais;
- as consultas TraceQL finais do painel e o que precisou de ajuste;
- os "Comandos para o desenvolvedor": os passos da seção 6 (Grafana Cloud, `.env` do host, deploy, importar o painel), sem nenhum segredo;
- nenhum teste existente alterado (se algum precisar, antes, depois e a regra).

---

## 16. Fontes

- Next.js 16.3.5: `node_modules/next/dist/docs/01-app/02-guides/open-telemetry.md` e `instrumentation.md`; [guia OpenTelemetry](https://nextjs.org/docs/app/guides/open-telemetry); PR do backport do contexto do proxy: [vercel/next.js#100542](https://github.com/vercel/next.js/pull/100542)
- Prisma: [OpenTelemetry tracing](https://www.prisma.io/docs/orm/prisma-client/observability-and-logging/opentelemetry-tracing); [fim do Prisma Optimize](https://www.prisma.io/blog/sunsetting-prisma-optimize); [Query Insights](https://www.prisma.io/docs/query-insights); [`@prisma/instrumentation`](https://www.npmjs.com/package/@prisma/instrumentation)
- OpenTelemetry: [JS SDK 3.0](https://opentelemetry.io/blog/2026/otel-js-sdk-3-0/); [`@vercel/otel`](https://www.npmjs.com/package/@vercel/otel); [`sdk-trace-node` (deprecated)](https://www.npmjs.com/package/@opentelemetry/sdk-trace-node)
- Grafana: [preços](https://grafana.com/pricing/); [enviar dados com OpenTelemetry](https://grafana.com/docs/grafana-cloud/send-data/otlp/send-data-otlp/); [formato OTLP](https://grafana.com/docs/grafana-cloud/observe-and-act/send-data/otlp/otlp-format-considerations.md); [limites de uso](https://grafana.com/docs/grafana-cloud/platform/pricing-and-usage/usage-limits.md); [regiões](https://grafana.com/docs/grafana-cloud/platform/security-and-account-management/account-management/regional-availability.md); [coletor ou exportação direta](https://grafana.com/docs/learning-hub/intro-to-agent-observability/07-add-traces-and-metrics/32-direct-export-or-a-collector.md); [metrics-generator](https://grafana.com/docs/grafana-cloud/send-data/traces/configure/metrics-generator/); [custo da geração de métricas no free](https://grafana.com/docs/grafana-cloud/platform/knowledge-graph/configure/traces-metrics-generation/); [TraceQL metrics](https://grafana.com/docs/tempo/latest/metrics-from-traces/metrics-queries/functions/); [uso de memória do Alloy](https://grafana.com/docs/alloy/latest/set-up/estimate-resource-usage/)
- Mercado: [Sentry + Prisma](https://docs.sentry.io/platforms/javascript/guides/nextjs/configuration/integrations/prisma/); [Sentry preços](https://sentry.io/pricing/); [Datadog preços](https://www.datadoghq.com/pricing/); [New Relic preços](https://newrelic.com/pricing); [SigNoz (requisitos)](https://signoz.io/docs/deployment/docker/); [Jaeger SPM](https://www.jaegertracing.io/docs/latest/spm/); [`pg_stat_statements` (PG 17)](https://www.postgresql.org/docs/17/pgstatstatements.html)
- Overhead: [Coroot, Node.js](https://docs.coroot.com/tracing/opentelemetry-overhead/nodejs/) (outra configuração, com auto-instrumentations; só referência)
- Dashboards genéricos de span metrics (não específicos de Next/Prisma; o plano monta o próprio): [18264](https://grafana.com/grafana/dashboards/18264), [19419](https://grafana.com/grafana/dashboards/19419-opentelemetry-apm/)
