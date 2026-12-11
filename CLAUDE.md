# Voa Craque — guia para agentes de IA

App web de gestão de peladas de futsal: inscrição com pagamento, sorteio de times equilibrados,
painel ao vivo operado pelo organizador no celular e ranking (MMR). O [README.md](README.md) tem o
resumo do produto, seeds e variáveis de ambiente; o [docs/guias/guia-de-testes.md](docs/guias/guia-de-testes.md),
como rodar e escrever testes. Este arquivo guarda o que **não** dá para ler no código: padrões
de trabalho e armadilhas que já custaram retrabalho.

## Stack

Next.js 16 (App Router, `src/proxy.ts`), React 19, TypeScript, Prisma 7 (client gerado em
`src/generated/prisma`, fora do git), PostgreSQL 17, Tailwind 4, zod, lucide-react, Jest + Cypress.
Node 24. **Não adicione dependências** sem pedir.

## Comandos

| Comando | Para quê |
| --- | --- |
| `npm run lint` | ESLint com `--max-warnings 0` |
| `npm run typecheck` | `next typegen` + `tsc` do app e do Cypress |
| `npm run test:unit` | Jest unit + component, sem banco (o dia a dia) |
| `npm run test:db:up` e `npm test` | Postgres de teste e os três projetos do Jest |
| `npm run test:e2e` | Cypress E2E contra a imagem Docker do deploy (exige Docker) |
| `npm run db:generate` | Regenera o client do Prisma (depois de `npm install` e de mudar o schema) |

O CI (`.github/workflows/ci.yml`) roda lint, typecheck, Jest, Cypress component e E2E nas PRs
para a `main`. Rode ao menos `lint`, `typecheck` e os testes afetados antes de dar uma tarefa
por concluída.

## Padrões de código

- **Componente + hook:** a lógica de estado de um componente fica num hook em
  `src/hooks/useNomeDoComponente.ts`; o componente só renderiza.
- **Módulo puro + teste:** regra sem banco e sem relógio fica em `src/lib/*.ts`, testada em
  `tests/unit/` (ex.: `match-engine.ts`, `mmr.ts`, `site-access.ts`).
- **Serviços:** acesso a banco e regras com efeito em `src/services/*.ts`. Operações
  concorrentes da partida usam `withLock` (`src/lib/realtime.ts`) e `$transaction`.
- **Guardas:** a autoridade é sempre a guarda da página (`pageUser`, `pageUserWithProfile`,
  `pageAdmin`, `pageSuperadmin`) ou da API (`requireUser`, `requireAdmin`, `requireSuperadmin`)
  em `src/lib/session.ts`. O proxy só decide roteamento; não mova autorização para ele.
- **Route handlers:** envolva em `route(async () => { ... })` de `src/lib/http.ts` e lance
  `unauthorized`, `forbidden`, `notFound`, `badRequest`, `conflict`. Entradas validadas com zod
  em `src/lib/validation.ts`.
- **Migrations:** `prisma migrate dev --name nome_em_snake_case`; a pasta segue o padrão das
  existentes em `prisma/migrations/`. Migration escrita à mão leva comentário explicando o porquê.
- **Interface:** pensada para celular (teste em 375px), usada com o polegar: alvos de toque de
  pelo menos 44px (`touch-target` ou `size="lg"`). Paleta: `pitch` para ação, `amber` para
  alerta, `rose` para erro. Componentes base em `src/components/ui/`.
- **Idioma:** textos de interface em português **com** acentos. Comentários de código em
  português **sem** acentos, no tom dos existentes, e só onde o código não é óbvio.

## Organização do `docs/`

| Pasta | O que vai nela |
| --- | --- |
| `docs/arquitetura/` | como o sistema funciona: arquitetura, jornadas e decisões de desenho |
| `docs/planos/` | `plano-*.md`, a especificação de cada funcionalidade |
| `docs/prompts/` | `prompt-*.md`, pedidos curtos que não chegaram a virar plano |
| `docs/guias/` | guias de padrões e de como trabalhar (ex.: `guia-de-testes.md`) |
| `docs/verificacoes/<assunto>/` | screenshots e relatório da verificação de cada funcionalidade |

Arquivo novo vai na pasta do seu tipo; links entre documentos são relativos (`../planos/...`).

## Como trabalhar com os planos (`docs/planos/plano-*.md`)

As funcionalidades nascem de um plano em `docs/planos/plano-*.md` (e às vezes de um prompt em
`docs/prompts/prompt-*.md`). O plano é a especificação:

1. **As decisões escolhidas são as marcadas com `[x]`**, não as que dizem "(recomendado)": o
   Gabriel move o `x` para contrariar a recomendação e às vezes escreve uma opção nova embaixo da
   decisão. Antes da primeira edição, liste cada decisão (D1, D2, ...) com a opção `[x]`
   (`grep -n '\[x\]' docs/planos/plano-....md`), construa a partir dessa lista e confira de novo antes do
   relatório final. Já houve retrabalho por seguir o "recomendado" com o `x` em outra opção.
2. Os **cenários BDD são critério de aceite**: todos precisam ser verdadeiros no fim.
3. Se o código contradisser uma premissa do plano, **pare e pergunte** antes de seguir outro caminho.
4. Detalhes que o plano não cobre: decida, siga e registre no relatório final.
5. Siga a ordem de etapas e os commits sugeridos pelo plano.
6. Verificação no navegador: percorra os cenários, tire screenshots dos estados principais e
   salve em `docs/verificacoes/<assunto>/`.
7. **Relatório final:** decisões seguidas (e as que não puderam ser), lista de commits, cenários
   verificados com screenshots (e os que falharam, com motivo), decisões tomadas por conta
   própria, limitações conhecidas e sugestões de próximas tarefas.

Os planos **vão para o git**: commite o `docs/planos/plano-*.md` da funcionalidade na mesma branch que a
implementa, num commit `docs(...)` próprio.

## Git

- Branch nova a partir da `origin/main` atualizada (a `main` local fica velha, porque as PRs são
  mergeadas no GitHub): `git fetch origin && git switch -c feat/nome origin/main`, e logo depois
  `git branch --unset-upstream`. Prefixos de branch: `feat/`, `fix/`, `test/`.
- Commits pequenos, separados por assunto, no estilo do histórico: Conventional Commits em
  **português sem acentos**, com escopo (`feat(live): substitui varios jogadores de um time de uma vez`,
  `test(integration): ao vivo`, `ci(e2e): ...`, `docs(auth): ...`).
- **Stage por caminho explícito.** Nunca `git add -A`/`git add .` nem `git add docs/`: lá vivem os
  arquivos não rastreados do Gabriel. Antes de cada commit confira `git status --short | grep -v '^??'`.
- A árvore pode ter trabalho em andamento do Gabriel, não commitado, em arquivos que o plano também
  edita. Não commite esses arquivos inteiros: commite só os seus trechos (por exemplo,
  `git add -p`, ou aplicando seu diff sobre `git show HEAD:arquivo`). Se o seu trecho encosta nas
  linhas dele, pergunte.
- **Não faça push nem abra PR** sem pedido explícito; o Gabriel revisa antes.

## Testes: armadilhas

- Jest com um padrão só: `npx jest <padrão> --selectProjects integration`. O padrão vem **antes**
  de `--selectProjects`, que consome os argumentos seguintes.
- O Postgres dos testes é o serviço `db-test` do `docker-compose.dev.yml` (porta 55433, bancos
  `voacraque_test*`). O globalSetup aborta se o banco não terminar em `_test`: nunca rode os
  testes com outro `DATABASE_URL`. `tests/setup/env.ts` zera S3, SMTP e Google.
- Jest: o Prisma 7 precisa do `moduleNameMapper` `.mjs` -> `.js`; o jsdom não tem
  `fetch`/`Response`; `next/headers` e `after()` são mockados em `tests/setup/next-mocks.ts`.
- No Jest, `startLiveGameDay({ players })` (`tests/helpers/factories.ts`) monta times de 4, com 12
  jogadores por padrão e no máximo 5 times: 12 -> 3 times (1 na fila), 13 -> 3 times e 1 reserva,
  15 -> 3 times e 3 reservas, 16 -> 4 times (2 na fila), 18 -> 4 times (2 na fila) e 2 reservas.
- O E2E não usa esse helper: a pelada ao vivo vem de `aoVivo()` em `cypress/tasks/cenarios.ts`,
  com 12 jogadores em 3 times de 4.
- E2E: stack em `docker-compose.e2e.yml` (app em :3100, Postgres em 55434). Localmente rode com
  `--headed`: sem janela pintando, o Electron não dispara `requestAnimationFrame` e o streaming do
  Next nunca revela as páginas. Chromium via snap não funciona; Electron sim. Um spec só:
  `npm run test:e2e -- --headed --spec cypress/e2e/ao-vivo.cy.ts --config video=false`.
- Os rate limiters ficam na memória do container: rodar o mesmo spec muitas vezes dá "Muitas
  tentativas". Recrie a stack (`npm run e2e:down && npm run e2e:up`); `npm run test:e2e` já faz isso.
- `cy.screenshot` em component test headless dá timeout: use `--headed` (spec temporário em
  `cypress/component/`, apagado depois).
- Bugs conhecidos que os testes encontraram e ainda não foram corrigidos estão em
  `docs/verificacoes/testes/relatorio.md`.

## Ambiente local: armadilhas

Valem para a máquina de desenvolvimento atual (Linux); confira se ainda se aplicam em outra.

- **Banco de dev:** `docker compose -f docker-compose.dev.yml up -d db` (porta 5432). O
  `.env.local` aponta para a porta 5433, onde nada escuta: rode o servidor com o `DATABASE_URL` do `.env`.
- **Nunca suba arquivos para o S3 em teste:** o `.env` tem `STORAGE_DRIVER=s3` com bucket real.
  Suba o servidor com `STORAGE_DRIVER=local UPLOAD_DIR=./uploads MAIL_DRIVER=console`.
- O container `voacraque-app-dev` (porta 3000) monta o repositório com `.next` e `src/generated`
  próprios, então o Prisma dele fica velho depois de uma migration. Para testar mudanças, rode seu
  próprio servidor no host na porta 3100. Não use `pkill` amplo.
- Depois de mudar o schema, rode `prisma generate` com o `DATABASE_URL` do `.env`, ou o typecheck
  falha no campo novo. `prisma migrate dev` acrescenta duas linhas de comentário ao
  `migration_lock.toml`: desfaça com `git checkout`.
- Line endings: o projeto usa LF (`core.autocrlf=input`). Edições de várias linhas falham em
  arquivo com CRLF: se aparecer algum (`git ls-files --eol | grep w/crlf`), converta com
  `sed -i 's/\r$//' arquivo`.
- Um `.next` gerado no Windows quebra o Turbopack no Linux ("failed to create symlink"): apague e
  deixe gerar de novo.
- Antes de testes no navegador que gravam dados, faça backup do banco de dev (`pg_dump`).
- **Logins de teste** (só local, dos seeds): organizador `adminteste` / `adminteste`; jogadores
  `jogadorteste1..19` (inscritos na pelada de teste) e `rankingteste01..30` (sem inscrição em
  pelada aberta), senha `Senhapadraoteste`. Superadmin `super`, senha em `SUPERADMIN_PASSWORD` no `.env`.
  A pelada de dev pode estar encerrada ("Fim de papo"): para ver modais do ao vivo sem mexer em
  dados, use um screenshot de component test do Cypress.

## Next.js 16

O bloco abaixo é mantido pelo `next dev`, que o reescreve se faltar. Deixe-o como está.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
