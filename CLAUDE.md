# Voa Craque — guia para agentes de IA

App web de gestão de peladas de futsal: inscrição com pagamento, sorteio de times equilibrados,
painel ao vivo operado pelo organizador no celular e ranking (MMR). O [README.md](README.md) tem o
resumo do produto, seeds e variáveis de ambiente; o [docs/guias/guia-de-testes.md](docs/guias/guia-de-testes.md),
como rodar e escrever testes. Este arquivo guarda o que **não** dá para ler no código: padrões
de trabalho e armadilhas que já custaram retrabalho.

<!-- Manutencao (comentario removido antes de chegar ao agente): este arquivo e carregado em toda
sessao; a meta da documentacao oficial e ficar abaixo de 200 linhas. Antes de acrescentar uma
linha: o agente acharia isso lendo o codigo? E iria procurar? Se sim, nao entra. Procedimento vai
para .claude/skills/, regra de uma pasta para .claude/rules/, regra sem excecao para lint ou hook. -->

## Stack

Next.js 16 (App Router, `src/proxy.ts`), React 19, TypeScript, Prisma 7 (client gerado em
`src/generated/prisma`, fora do git), PostgreSQL 17, Tailwind 4, zod, lucide-react, Jest + Cypress.
Node 24. Dependência nova só com pedido (veja "Pesquisa e documentação").

## Comandos

| Comando | Para quê |
| --- | --- |
| `npm run lint` | ESLint com `--max-warnings 0` |
| `npm run typecheck` | `next typegen` + `tsc` do app e do Cypress |
| `npm run test:unit` | Jest unit + component, sem banco (o dia a dia) |
| `npm run test:db:up` e `npm test` | Postgres de teste e os três projetos do Jest |
| `npm run test:e2e` | Cypress E2E contra a imagem Docker do deploy (exige Docker) |
| `npm run db:generate` | Regenera o client do Prisma (depois de `npm install` e de mudar o schema) |

O CI (`.github/workflows/ci.yml`) roda lint, typecheck, Jest e Cypress nas PRs para a `main`.

## Fluxo de uma funcionalidade

1. **Entender** o código da área e confirmar as premissas.
2. **Planejar** com `/escrever-plano`: pesquisa, documentação, decisões, cenários BDD e plano de testes.
3. **Executar** numa sessão nova, só com o plano. O desenvolvedor digita `/executar-plano docs/planos/plano-....md`;
   só ele chama essa skill (se pedir em texto, lembre-o do comando).
4. **Verificar e relatar** pelo checklist "Antes de dar por concluído".

Correção de bug e ajuste pequeno pulam o plano, mas não a documentação nem o teste de regressão.

Cada etapa tem seu modelo e nível de raciocínio, nos campos `model` e `effort` do cabeçalho:
`escrever-plano` usa Opus; `executar-plano` e o agente `revisor-de-testes` usam Sonnet; os três
com `effort: high`. O agente `leitor-de-codigo` usa Haiku, sem `effort`, só para localizar código
(quem chama confere o trecho antes de concluir).

## Planos (`docs/planos/plano-*.md`)

- A opção escolhida de cada decisão é a marcada com `[x]`, não a que diz "(recomendado)": o
  desenvolvedor move o `x` e às vezes escreve uma opção nova embaixo. Já houve retrabalho por seguir o
  "recomendado" com o `x` em outra opção.
- Os cenários BDD e o plano de testes são critério de aceite: todos verdadeiros no fim.
- Se o código contradiz uma premissa do plano, pare e pergunte antes de seguir outro caminho.
- O plano vai para o git, na branch que o implementa, num commit `docs(...)` próprio.

## Pesquisa e documentação

- **Padrões de mercado:** todo plano de funcionalidade compara como produtos e bibliotecas
  consolidados resolvem o problema, com fontes. Bug e ajuste visual dispensam; diga por quê.
- **Documentação da versão instalada, não a memória do modelo.** Antes de usar uma API de
  biblioteca (Next, React, Prisma, Tailwind, zod, Cypress e Jest mudaram de API entre versões):
  `npm ls <pacote>`, depois `node_modules/<pacote>/` (README, `docs/`, `CHANGELOG`, `.d.ts`) e, se
  faltar, a documentação oficial dessa versão na web. Se ela contradiz sua memória, vale ela.
  Registre pacote, versão e link no plano ou no relatório.
- **Dependência nova** só com pedido, na seção "Dependências novas" do plano; vira uma decisão `D`.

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
Procedimentos para agentes ficam em `.claude/skills/` e regras de uma pasta em `.claude/rules/`.

## Testes honestos

O teste prova a regra de negócio; ele nunca fica mais frouxo para a implementação passar.

- A expectativa vem da especificação (cenário, plano de testes, regra), não do que o código devolveu.
- Teste falhou: o suspeito é o código. Mudar a expectativa exige uma regra do plano que mostre que
  ela estava errada, e vai para o relatório (antes, depois, regra). Teste que já existia antes da
  tarefa só muda quando o plano muda aquela regra; fora disso, pergunte.
- Correção de bug começa pelo teste de regressão, rodado falhando antes da correção.
- Bug fora do escopo: não corrija nem esconda; registre em `docs/verificacoes/testes/relatorio.md`
  e marque o teste com `it.failing` (Jest) ou `it.skip` (Cypress) apontando o registro.

O que é proibido num teste: `.claude/rules/testes.md` (carrega ao abrir `tests/` ou `cypress/`).

## Antes de dar por concluído

- [ ] `npm run lint` e `npm run typecheck` sem erro.
- [ ] Testes afetados passando; `npm test` inteiro se mexeu em schema, service ou `src/lib/`;
      E2E dos specs da área se mexeu em página ou jornada.
- [ ] Cada linha do plano de testes feita (ou o motivo de não ter sido) e nenhum teste afrouxado.
- [ ] Verificação no navegador em 375px, com screenshots em `docs/verificacoes/<assunto>/`, quando
      a mudança aparece na tela.
- [ ] Relatório com o comando e o resumo da saída de cada verificação ("passou" sem saída não vale),
      as fontes consultadas e os testes alterados.
- [ ] Nenhum segredo no diff nem no relatório.

## Git

- Branch nova a partir da `origin/main` atualizada (a `main` local fica velha, porque as PRs são
  mergeadas no GitHub): `git fetch origin && git switch -c feat/nome origin/main`, e logo depois
  `git branch --unset-upstream`. Prefixos de branch: `feat/`, `fix/`, `test/`, `docs/`.
- Commits pequenos, separados por assunto, no estilo do histórico: Conventional Commits em
  **português sem acentos**, com escopo (`feat(live): substitui varios jogadores de um time de uma vez`,
  `test(integration): ao vivo`, `ci(e2e): ...`, `docs(auth): ...`).
- **Stage por caminho explícito.** Nunca `git add -A`/`git add .` nem `git add docs/`: lá vivem os
  arquivos não rastreados do desenvolvedor. Antes de cada commit confira `git status --short | grep -v '^??'`.
- A árvore pode ter trabalho em andamento do desenvolvedor, não commitado, em arquivos que o plano também
  edita. Não commite esses arquivos inteiros: commite só os seus trechos (por exemplo,
  `git add -p`, ou aplicando seu diff sobre `git show HEAD:arquivo`). Se o seu trecho encosta nas
  linhas dele, pergunte.
- Push e PR só com pedido explícito; o desenvolvedor revisa antes.

## Segurança

- Não leia nem imprima valores do `.env` (em log, relatório ou commit); a leitura direta já é
  bloqueada em `.claude/settings.json`. Para usar uma variável, carregue-a no comando sem ecoar.
- Nada roda contra produção (bucket, instância, banco). Comando de produção vai no relatório para
  o desenvolvedor executar.

## Testes: como rodar

- Jest com um padrão só: `npx jest <padrão> --selectProjects integration`. O padrão vem **antes**
  de `--selectProjects`, que consome os argumentos seguintes.
- O Postgres dos testes é o serviço `db-test` do `docker-compose.dev.yml` (porta 55433, bancos
  `voacraque_test*`). O globalSetup aborta se o banco não terminar em `_test`: nunca rode os
  testes com outro `DATABASE_URL`.
- E2E: stack em `docker-compose.e2e.yml` (app em :3100, Postgres em 55434). Localmente rode com
  `--headed`: sem janela pintando, o Electron não dispara `requestAnimationFrame` e o streaming do
  Next nunca revela as páginas. Chromium via snap não funciona; Electron sim. Um spec só:
  `npm run test:e2e -- --headed --spec cypress/e2e/ao-vivo.cy.ts --config video=false`.
- Os rate limiters ficam na memória do container: rodar o mesmo spec muitas vezes dá "Muitas
  tentativas". Recrie a stack (`npm run e2e:down && npm run e2e:up`); `npm run test:e2e` já faz isso.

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
  pelada aberta), senha `Senhapadraoteste`. Superadmin `super`: a senha está no `.env`, peça ao desenvolvedor.
  A pelada de dev pode estar encerrada ("Fim de papo"): para ver modais do ao vivo sem mexer em
  dados, use um screenshot de component test do Cypress.

## Next.js 16

O bloco abaixo é mantido pelo `next dev`, que o reescreve se faltar. Deixe-o como está.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
