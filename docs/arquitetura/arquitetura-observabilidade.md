# Observabilidade: tempo das ações do site e das consultas ao banco

O servidor emite **traces OpenTelemetry**: um por requisição (rota de API, Server Action ou render de
página), com as consultas Prisma como filhas, enviados ao **Grafana Cloud (plano free)**. Só servidor: nada
roda no navegador. A especificação e a pesquisa de mercado estão em
[../planos/plano-observabilidade-grafana.md](../planos/plano-observabilidade-grafana.md); as evidências, em
[../verificacoes/observabilidade/relatorio.md](../verificacoes/observabilidade/relatorio.md).

## Como funciona

| Peça | Onde | O que faz |
| --- | --- | --- |
| `register()` | `src/instrumentation.ts` | Convenção do Next, roda uma vez ao subir. Só no runtime `nodejs` e só se houver endpoint OTLP; senão não carrega nem o SDK |
| Regras puras | `src/lib/telemetry.ts` | Liga/desliga, taxa de amostragem, descarte da rota SSE, remoção de segredos da URL |
| `@vercel/otel` | dependência | Configura provider, exportador OTLP/HTTP (lê as variáveis `OTEL_EXPORTER_OTLP_*`) e a instrumentação de `fetch` |
| `@prisma/instrumentation` | dependência | Emite os spans de consulta; o runtime do Prisma 7 os lê de `globalThis.V7_PRISMA_INSTRUMENTATION` |

O que aparece num trace:

- Raiz do Next: `GET /rota`, `POST /rota` ou `RSC GET /rota` (atributos `http.route`, `http.status_code`).
- Filhos `prisma:client:operation`, com o atributo `name` = `Modelo.ação` (`User.findUnique`), e dentro
  deles `prisma:client:db_query` (kind CLIENT, `db.query.text` com a SQL **parametrizada**, `$1`, sem valores).
- `prisma:client:transaction` quando há `$transaction`, com as operações dentro.
- As consultas feitas dentro de `withLock` continuam filhas da requisição (o contexto é o de quem chamou).

## O que **não** é medido

- **Server Actions** não têm span próprio no Next: aparecem como `POST /<página que chamou>`, com as
  consultas dentro. Span manual por action ficou fora do escopo.
- **Rota SSE** (`/api/game-days/<id>/stream`): descartada de propósito, junto dos spans filhos. Cada conexão
  consulta o banco a cada segundo e um trace por conexão estouraria a cota. Para investigar, suba com
  `OTEL_TRACE_SSE=true` por alguns minutos. Consequência: o custo do tique de 1 s (`syncMatchClock`) não
  aparece no Grafana.
- **Proxy** (`src/proxy.ts`): no Next 16.3.5 roda em contexto desanexado; seus spans (`middleware GET`) saem
  em **trace separado** do request, e as consultas da renovação de sessão são traces próprios.
- Spans `serialize` e `compile` do Prisma são ignorados (volume sem uso no painel).
- Logs e métricas de runtime do host (CloudWatch), medição no navegador, alertas e SLOs.

## Privacidade

O Next copia a URL inteira para `http.target`, e o token de redefinição de senha (`/reset-password?token=`)
e o `code`/`state` do Google (`/api/auth/callback/google?...`) viajam na query. O `RedactingSpanProcessor`
remove query e fragmento de `http.target`, `http.url` e `url.full` e apaga `url.query`, no início e no fim
de cada span, antes do exportador. Os UUIDs de pelada e jogador no caminho ficam (são identificadores
internos, sem nome nem e-mail; o `http.route` agrupa o painel). **Qualquer atributo de URL novo** que o
Next ou o `fetch` instrumentado passar a emitir precisa entrar em `URL_ATTRIBUTES` em
`src/lib/telemetry.ts`. Atributos de URL vistos nos traces reais: `http.target` (e `http.route`,
`next.route`); nenhum `url.full`/`http.url` apareceu.

## Como ligar

Desligada por padrão: sem `OTEL_EXPORTER_OTLP_ENDPOINT` (ou `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`) nada é
registrado. Dev, Jest e E2E ficam sem overhead e sem tentativa de rede.

| Variável | Para que serve |
| --- | --- |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Endpoint OTLP (Grafana Cloud: `https://otlp-gateway-<região>.grafana.net/otlp`). Vazio = desligado |
| `OTEL_EXPORTER_OTLP_HEADERS` | `Authorization=Basic <base64 de instanceId:token>`; é segredo, fica só no `.env` do host |
| `OTEL_EXPORTER_OTLP_PROTOCOL` | Fixo em `http/protobuf` no compose |
| `OTEL_SDK_DISABLED` | `true` desliga mesmo com endpoint (interruptor de emergência) |
| `OTEL_TRACES_SAMPLER_ARG` | Taxa de amostragem de 0 a 1 (padrão 1); valor inválido vale 1 |
| `OTEL_TRACE_SSE` | `true` volta a traçar a rota SSE, só para investigação |
| `OTEL_ENVIRONMENT` | Vira `deployment.environment` (padrão `development`; em produção, `production`) |

Passo a passo no Grafana Cloud (feito pelo desenvolvedor, fora do repositório):

1. Criar o stack, plano Free, na região mais próxima (a do Brasil, `sa-east-1`, se o free permitir).
2. Administration → Cloud Access Policies: política com escopo `traces:write` e um token.
3. No card "OpenTelemetry" do stack, anotar o endpoint e o **instance ID**.
4. Gerar o cabeçalho sem imprimir o token no terminal compartilhado:
   `printf '%s' "<instance_id>:<token>" | base64 | tr -d '\n'`.
5. No `.env` do host (`/opt/voacraque/.env`, por SSM) acrescentar `OTEL_EXPORTER_OTLP_ENDPOINT`,
   `OTEL_EXPORTER_OTLP_HEADERS="Authorization=Basic <base64>"` e `OTEL_ENVIRONMENT=production`; rodar o deploy.

## Ambiente local de validação

`docker-compose.observabilidade.yml` sobe `grafana/otel-lgtm` (Grafana + Tempo + coletor OTLP), só para
desenvolvimento: Grafana em `http://localhost:3001`, OTLP em `:4318`.

```bash
docker compose -f docker-compose.observabilidade.yml up -d
```

Suba o app com `OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318 OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf`,
use o site e abra Explore → Tempo. Para derrubar: `docker compose -f docker-compose.observabilidade.yml down`.

## Consultas do Explore (TraceQL metrics, sem dashboard versionado)

Não há dashboard em JSON no repositório (decisão D6: só o Explore). As consultas abaixo foram validadas no
Tempo local; use o tipo de consulta "TraceQL" e a visualização de métricas.

| O que mostra | Consulta |
| --- | --- |
| p50/p95 por rota | `{ kind = server && span.http.route != nil } \| quantile_over_time(duration, .5, .95) by (span.http.route)` |
| p50/p95 por consulta | `{ name = "prisma:client:operation" } \| quantile_over_time(duration, .5, .95) by (span.name)` (aqui `span.name` é o **atributo** `Modelo.ação`) |
| Requisições por segundo por rota | `{ kind = server } \| rate() by (span.http.route)` |
| Erros 5xx por rota | `{ kind = server && span.http.status_code >= 500 } \| rate() by (span.http.route)` |
| Requisições mais lentas | busca TraceQL `{ kind = server } \| select(span.http.route, span.http.status_code)`, ordenada por duração |

No Grafana Cloud free a janela e a precisão do quantil não são documentadas: confira ao importar.

## Limites e cuidados

- **Free do Grafana Cloud:** 50 GB de traces, 14 dias de retenção, 3 usuários. O comportamento ao passar da
  cota é incerto (relatos dizem que o excedente é descartado até o reset). Acompanhe a página de billing e
  baixe `OTEL_TRACES_SAMPLER_ARG` se preciso.
- **Gateway fora do ar ou token errado:** o exportador descarta em silêncio e o app segue respondendo; spans
  desse período se perdem (não há coletor com fila).
- **Memória** (`t4g.small`, 2 GiB): medido +~22 MB de RSS depois de 200 requisições com telemetria ligada
  (relatório de verificação). Meça de novo em produção ao ligar.
- **Prisma 8** não terá tracing nativo: não suba a major do Prisma (hoje fixada em `7.10.0`) sem rever este
  documento.
- **OpenTelemetry JS 2.x** tem suporte até ~20/10/2027; revisitar quando `@vercel/otel` e
  `@prisma/instrumentation` aceitarem a 3.x. O `@opentelemetry/api` está em `~1.9.1` porque o
  `sdk-trace-base` 2.12 exige `<1.10`.
