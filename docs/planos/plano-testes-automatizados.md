# Plano: testes automatizados com Jest e Cypress (componente, integração e E2E) no CI

> **Para o Gabriel:** leia a seção [Decisões](#3-decisões-para-o-gabriel). As opções recomendadas já vêm marcadas com `[x]`. Para escolher outra, mova o `x`. Se quiser algo diferente de todas, escreva embaixo da decisão. A seção 2 resume as boas práticas pesquisadas e o que foi aproveitado dos projetos `sistema-controle-despesas-*`; se alguma delas não combinar com o Voa Craque, risque aqui antes da execução. Os cenários BDD da seção 9 são o critério de aceite do plano inteiro.
>
> **Para o executor:** este documento é a especificação. Siga as opções marcadas com `[x]` na seção 3 (não a que diz "recomendado", se o `x` tiver mudado de lugar). Execute as fases da seção 10 na ordem, um commit por item. Os cenários BDD precisam ser verdadeiros ao final. Se o código contradisser alguma premissa daqui, pare e pergunte antes de seguir por outro caminho. Detalhes que o documento não cobre, decida, siga e registre no relatório final. **Nenhum teste pode falar com S3, SMTP ou Google de verdade, nem com o banco de desenvolvimento.**

---

## Sumário

1. [Contexto e ponto de partida](#1-contexto-e-ponto-de-partida)
2. [Boas práticas adotadas](#2-boas-práticas-adotadas)
3. [Decisões para o Gabriel](#3-decisões-para-o-gabriel)
4. [Arquitetura da suíte](#4-arquitetura-da-suíte)
5. [Meta de cobertura e como ela é medida](#5-meta-de-cobertura-e-como-ela-é-medida)
6. [Catálogo de testes Jest](#6-catálogo-de-testes-jest)
7. [Catálogo de testes Cypress](#7-catálogo-de-testes-cypress)
8. [Pipeline no GitHub Actions](#8-pipeline-no-github-actions)
9. [Cenários BDD (critério de aceite)](#9-cenários-bdd-critério-de-aceite)
10. [Ordem de execução e commits](#10-ordem-de-execução-e-commits)
11. [Verificação](#11-verificação)
12. [Fora do escopo](#12-fora-do-escopo)
13. [Relatório final](#13-relatório-final)

---

## 1. Contexto e ponto de partida

### O que existe hoje

| Tema | Onde | Estado |
| --- | --- | --- |
| Runner | `vitest.config.ts`, `npm test` = `vitest run` | Ambiente `node`, só `tests/**/*.test.ts`. |
| Testes | `tests/*.test.ts` (23 arquivos, ~3.500 linhas) | Só módulos puros de `src/lib` (MMR, motor da partida, substituição, sorteio, tokens, rotas de auth, etc.). Nenhum teste de componente, hook, route handler, service, Server Action ou proxy. Nenhum teste toca o banco. |
| Cobertura | — | Não é medida. Não há `@vitest/coverage-*` instalado. |
| E2E | — | Não existe. A verificação de cada plano é manual, com prints em `docs/verificacoes/*`. |
| CI | `.github/workflows/deploy.yml` | Só em push na `main`: job `test` (`npm ci`, `prisma generate`, `typecheck`, `npm test`) → `build` (imagem arm64 no ECR) → `deploy` (SSM). Não roda em pull request. |

### Tamanho de cada camada (o denominador da cobertura)

Linhas de código-fonte medidas em `src/` (aproximação do número de statements):

| Camada | Arquivos | Linhas | Como se testa |
| --- | --- | --- | --- |
| `src/lib/**` (inclui `lib/auth`, `lib/mail`) | 58 | ~5.450 | Unitário (puro) e integração (o que toca Prisma) |
| `src/services/**` | 9 | ~2.790 | Integração com Postgres real |
| `src/app/api/**/route.ts` | 32 | ~1.200 | Integração com Postgres real |
| `src/actions/**` | 3 | ~360 | Integração com Postgres real |
| `src/proxy.ts` | 1 | ~160 | Integração |
| `src/hooks/**` | 30 | ~2.220 | Componente (RTL) e `renderHook` |
| `src/components/**` (sem `.css`) | 67 | ~5.700 | Componente (Jest RTL; Cypress CT nos que precisam de navegador real) |
| **Total no denominador** | | **~17.900** | |
| `page.tsx`, `layout.tsx`, `loading.tsx` | ~40 | ~2.100 | **Fora do denominador**: são Server Components `async`, que nem Jest nem Cypress CT montam. Cobertos pelo E2E. |
| `src/generated/**` | — | — | Fora: código gerado pelo Prisma. |

### Stack e restrições

Next.js 16 (App Router, `src/proxy.ts`), React 19, TypeScript, Prisma 7 (`prisma-client` gerado em `src/generated/prisma`, ESM com `import.meta.url`), PostgreSQL 17, Tailwind 4, zod, jose, arctic. `package.json` com `"type": "module"`. Node 24 no CI.

Pontos que afetam os testes (confirmados no código):

- `getCurrentUser()` lê o cookie `ACCESS_COOKIE_NAME` via `cookies()` de `next/headers` e consulta o usuário no banco. Route handlers usam `requireUser`/`requireAdmin`; Server Actions usam `establishSession`, que grava cookies via `cookies().set`.
- `loginLimiter` permite **8 tentativas por IP a cada 15 min** e `registerLimiter` 10 por hora (`src/lib/rate-limit.ts`, em memória). Um E2E que loga pela tela em todo teste estoura o limite.
- Arquivos: `STORAGE_DRIVER=local|s3`. O `.env` desta máquina aponta para um bucket S3 real e o `.env.local` para um banco na porta 5433. **Os testes não podem herdar nenhum dos dois.**
- E-mail: `MAIL_DRIVER=console|smtp` (`src/lib/mail/mailer.ts`).
- Ao vivo: `useLive` abre `EventSource` em `/api/game-days/[id]/stream` (SSE) e cai para polling em `/api/game-days/[id]/live`.
- Story: `src/lib/story-card.ts` desenha em `<canvas>` (não existe no jsdom).

---

## 2. Boas práticas adotadas

### 2.1 Princípios gerais

1. **Troféu de testes, não pirâmide.** O maior retorno está nos testes de **integração** (route handler + service + Prisma + Postgres reais): é onde mora a regra de negócio do Voa Craque. Unitário fica para lógica pura e densa (MMR, motor da partida, sorteio); E2E para as jornadas principais, poucos e estáveis.
2. **Teste comportamento, não implementação.** Asserções sobre o que o usuário vê (texto, papel, URL) ou o que a API devolve (status, JSON, linhas no banco), nunca sobre estado interno de hook ou chamadas de função privada.
3. **Queries por papel e rótulo** (Testing Library: `getByRole`, `getByLabelText`). Funciona igual no Jest (RTL) e no Cypress (`@testing-library/cypress`), e de quebra acusa problema de acessibilidade. `data-cy` só onde não há nome acessível (ícone sem rótulo, linha de tabela).
4. **Arrange / Act / Assert** e um comportamento por `it`. Nome do teste em português, descrevendo a regra ("so com os times definidos"), no tom dos testes que já existem.
5. **Determinismo.** Datas fixas (`NOW` constante, como em `tests/auth-tokens.test.ts`), `jest.useFakeTimers()` só em módulos sem I/O, parâmetros `now` que os services já aceitam (`syncMatchClock(gameDayId, now)`). Nada de `Math.random` sem semente nos asserts. Nada de `sleep`.
6. **Isolamento.** Cada arquivo de integração começa com o banco vazio; cada spec E2E começa com o cenário semeado do zero. **Limpeza no `before`/`beforeEach`, nunca no `after`** (se o teste morrer no meio, o próximo ainda começa limpo).
7. **Fábricas de dados** (`tests/helpers/factories.ts`): `createUser({ role: "ADMIN" })`, `createGameDay({ status: "TEAMS_SET" })`, com padrões válidos e só o que importa sobrescrito no teste.
8. **Mockar só a fronteira.** Integração: Postgres real; mock só de Google (arctic + `fetch` do userinfo), e-mail (espião em `sendMail`) e relógio. Componente: mock de `fetch` e das Server Actions importadas. Nunca mockar o módulo que está sendo testado.
9. **Cobertura é termômetro, não objetivo.** Denominador honesto (todo `src/`, não só o que algum teste importa) e catraca: o limite do CI só sobe.
10. **Teste instável é bug.** Retentativa automática só no E2E em modo CI (`retries.runMode: 2`); teste que precisou de retentativa aparece no relatório do Cypress e vira issue. Proibido `cy.wait(ms)`.

### 2.2 Cypress

- E2E roda contra **build de produção** (`next build` + `next start`), não contra `next dev`: hidratação lenta do dev faz clique "não pegar" (problema já visto no `sistema-controle-despesas-front`, ver `cypress.config.ts` de lá).
- `baseUrl` configurado; `cy.visit("/login")` relativo.
- **Login programático + `cy.session()`**: a sessão é criada fora da tela (seção 4.5) e reaproveitada entre testes. Só a spec de autenticação usa o formulário.
- Esperar por **alias de rede** (`cy.intercept(...).as("inscricao")` → `cy.wait("@inscricao")`) ou por asserção, que já tem retentativa.
- Specs independentes: cada uma passa sozinha com `it.only`.
- Só testar o que é nosso: o login com Google não é exercitado no E2E (seção 12).
- Evidência de falha: screenshots sempre, vídeo só em falha, publicados como artefato do job.

### 2.3 CI

- Rodar em **todo pull request** e em push na `main`; o deploy só sai se a suíte inteira passou.
- Jobs em paralelo (estático, Jest, Cypress CT, Cypress E2E), `concurrency` cancelando execução anterior do mesmo ref.
- Postgres como **service container** do job (como no `sistema-controle-despesas-api`), migrations com `prisma migrate deploy`.
- Segredos efêmeros gerados no job (`openssl rand`), nunca o `AUTH_SECRET` de produção; nenhuma credencial AWS nos jobs de teste.
- Cache de `npm` e do binário do Cypress; resumo de cobertura no `$GITHUB_STEP_SUMMARY`; relatório lcov como artefato.

### 2.4 O que foi aproveitado dos projetos de referência

| Referência | Lição | Onde entra aqui |
| --- | --- | --- |
| `sistema-controle-despesas-front/jest.config.ts` | `next/jest` + `collectCoverageFrom` explícito sobre `src/**` (denominador honesto; sem ele o número "68%" era ilusão, o real era 18%). | Seção 5 |
| `sistema-controle-despesas-front/docs/plano-cobertura-testes.md` | Avançar por camada com tabela de progresso; Server Actions e hooks dão o maior salto. `jest.mock` com fábrica explícita para módulos que importam `next/cache`/`next/server`. | Seções 6 e 10 |
| `sistema-controle-despesas-front/cypress` | E2E em `next start -p 3100`; comandos customizados em `support/commands.ts`; redigitar campo controlado se a hidratação apagou. | Seção 7 |
| `sistema-controle-despesas-api/tests/setupEnv.ts` | Arquivo de setup que **zera** S3 antes de qualquer import, para a suíte nunca herdar o `.env` de quem roda. | `tests/setup/env.ts` (4.3) |
| `sistema-controle-despesas-api/.github/workflows/ci.yml` | Postgres como service, segredo JWT gerado no job, `migrate deploy` antes dos testes, unitário e integração no mesmo job. | Seção 8 |
| `sistema-controle-despesas-deploy/.github/workflows/ci.yml` | E2E contra a stack inteira, `docker compose logs` e upload de screenshots/vídeos só em falha, `down -v` com `if: always()`, promoção da imagem só depois do E2E. | Seção 8 (e D8-B como evolução) |

Fontes: [Next.js: Jest](https://nextjs.org/docs/app/guides/testing/jest), [Next.js: Cypress](https://nextjs.org/docs/app/guides/testing/cypress), [Cypress: Best Practices](https://docs.cypress.io/app/core-concepts/best-practices), [Prisma: Integration testing](https://www.prisma.io/docs/orm/prisma-client/testing/integration-testing), [cypress-io/github-action](https://github.com/cypress-io/github-action), [Testing Library: guiding principles](https://testing-library.com/docs/guiding-principles).

---

## 3. Decisões para o Gabriel

#### D1. O que fazer com o Vitest?

- [x] **A (recomendado):** migrar os 23 testes para Jest e remover `vitest` e `vitest.config.ts`. Um runner só, uma cobertura só. A migração é mecânica: `vi.fn` → `jest.fn`, `vi.resetModules` → `jest.resetModules`; `vi.stubEnv`/`vi.unstubAllEnvs` (que o Jest não tem) viram um helper `stubEnv` em `tests/helpers/env.ts` que guarda e restaura `process.env`.
- [ ] B: manter Vitest nos testes antigos e Jest nos novos. Dois runners, duas configs, duas coberturas para juntar com `nyc merge`. Só vale se houver motivo para não mexer nos testes atuais.

#### D2. Como o Jest lida com o ESM (Prisma 7, jose, arctic)?

O cliente gerado em `src/generated/prisma/client.ts` usa `import.meta.url`, e `jose`/`arctic` só publicam ESM. O transform do `next/jest` gera CommonJS por padrão.

- [x] **A (recomendado):** Jest em CommonJS (o padrão do `next/jest`), com `transformIgnorePatterns` liberando `jose|arctic|@oslojs` e um transform pequeno (`tests/setup/transform-import-meta.cjs`) só para `src/generated/**`, que troca `import.meta.url` por `require("node:url").pathToFileURL(__filename).href` e entrega o resto ao SWC do `next/jest`. Mantém `jest.mock` com hoisting, que é o que todo exemplo e o projeto de referência usam. **A Fase 0 começa por um spike** que prova isso com um teste que importa `@/lib/prisma` e faz `SELECT 1`.
- [ ] B: Jest em ESM nativo (`NODE_OPTIONS=--experimental-vm-modules`, `extensionsToTreatAsEsm`), como o `sistema-controle-despesas-api`. Nada de transform extra, mas `jest.mock` não funciona em ESM: todo mock vira `jest.unstable_mockModule` + `await import()` no corpo do teste. Fica como plano B se o spike de A falhar.
- [ ] C: mudar o generator para `moduleFormat = "cjs"`. Mexe no build de produção por causa dos testes. Não recomendo.

#### D3. Banco dos testes de integração

- [x] **A (recomendado):** Postgres real em container dedicado (`db-test`, porta 55433, dados em `tmpfs`), banco `voacraque_test`. O `globalSetup` aplica as migrations uma vez e cria **um banco por worker do Jest** a partir dele como template (`CREATE DATABASE voacraque_test_3 TEMPLATE voacraque_test`, leva milissegundos). Cada arquivo de teste faz `TRUNCATE ... RESTART IDENTITY CASCADE` de todas as tabelas no `beforeEach`. Paralelo e isolado.
- [ ] B: mesmo container, um banco só, integração com `--runInBand`. Mais simples, bem mais lento (centenas de testes em série).
- [ ] C: mock do Prisma (`jest-mock-extended`). Rápido, mas testa as chamadas ao ORM e não as queries: não pega `@@unique`, transação, `CASCADE`, nem erro de migration. Não recomendo para services e rotas.

#### D4. Meta de cobertura e trava do CI

- [x] **A (recomendado):** `coverageThreshold` global de **70% em statements e lines, 65% em functions e 60% em branches**, medido sobre o denominador honesto da seção 5, mais limites por pasta (5.3). 70% dá 4 pontos de folga sobre os 66% pedidos, para uma refatoração não derrubar o build por 0,1%. Durante as fases o limite sobe em catraca (5.4).
- [ ] B: exatamente 66% em tudo. Qualquer arquivo novo sem teste pode reprovar o PR.
- [ ] C: 80% global. Exige testar a fundo componentes de tela inteira (`LivePanel`, `ProfileForm`) com mock pesado; retorno baixo.

#### D5. O Cypress entra no número de cobertura?

- [x] **A (recomendado):** não. A meta (D4) é cumprida só pelo Jest (unitário + componente + integração), que é rápido, determinístico e roda em todo PR. Cypress é critério de aprovação (precisa passar), não fonte de cobertura.
- [ ] B: instrumentar o build do E2E e do CT com istanbul (`swc-plugin-coverage-instrumenter` + `@cypress/code-coverage`) e juntar com o Jest via `nyc merge`. Cobre `page.tsx`, mas exige um build instrumentado separado (o de produção não pode ser), o plugin SWC precisa bater com a versão do Next 16 e quebra a cada upgrade. Se quiser, vira um plano à parte depois.

#### D6. Quem testa os componentes: Jest ou Cypress Component Testing?

- [x] **A (recomendado):** Jest + React Testing Library para a grande maioria (formulários, modais, botões de ciclo de vida, tabelas, providers) e **Cypress CT para ~10 componentes que precisam de navegador de verdade**: canvas, foco, rolagem, CSS modules, viewport, ponteiro (lista em 7.1). Sem duplicar: um componente tem testes em um lugar só.
- [ ] B: todos os componentes em Cypress CT. Mais fiel, mas, com D5 = A, a cobertura dos componentes sairia do número e a meta ficaria inalcançável.
- [ ] C: só Jest, sem Cypress CT. Fica sem prova real do canvas do story, do foco dos modais e do layout mobile.

#### D7. Como o E2E faz login?

- [x] **A (recomendado):** `cy.task("sessao", "jogador01")` roda `cypress/tasks/sessao.ts` via `tsx`, que usa as funções reais `issueRefreshToken` + `buildSessionCookies` de `src/lib/auth` contra o banco do E2E e devolve os cookies; o comando `cy.entrarComo(usuario)` grava os cookies e envolve tudo em `cy.session()`. Nenhuma rota de "backdoor" no app, não esbarra no `loginLimiter`. A spec `autenticacao.cy.ts` continua testando o formulário de verdade.
- [ ] B: login pela tela dentro de `cy.session()`. Mais simples, mas um login por usuário por spec; com ~15 specs e vários papéis, estoura o limite de 8 por 15 minutos do `loginLimiter`.
- [ ] C: rota `/api/test/session` habilitada por variável de ambiente. Rápido, mas é código de backdoor no build de produção. Não recomendo.

#### D8. Onde roda o E2E no CI

- [ ] **A (recomendado):** no runner do GitHub, com Postgres como service, `next build` e `next start -p 3100` pela `cypress-io/github-action@v7` (build, start, wait-on). Roda em todo PR, ~6 a 10 min.
- [x] B: contra a imagem Docker do deploy (amd64) com `docker compose up --wait`, como o `sistema-controle-despesas-deploy`. Testa exatamente o artefato que vai para produção, mas soma o build da imagem (~5 min) a cada PR. Boa evolução para depois, no `deploy.yml`.

#### D9. Como os testes de componente e de hook falam com a API?

- [x] **A (recomendado):** `tests/helpers/fetch-mock.ts`, um `jest.spyOn(global, "fetch")` com tabela de rotas (`mockFetch({ "POST /api/game-days/g1/start": { status: 200, body: {} } })`) que falha o teste se o componente chamar uma rota não prevista. Server Actions importadas por formulário (`loginAction`, `registerAction`, ...) com `jest.mock("@/actions/auth", () => ({ ... }))` de fábrica explícita.
- [ ] B: MSW (`msw/node`). Intercepta na camada de rede e é o padrão de mercado, mas no `jest-environment-jsdom` exige `jest-fixed-jsdom` e polyfills (`TextEncoder`, `BroadcastChannel`, streams). Para ~30 hooks com `fetch` simples, o custo não se paga.

#### D10. Onde ficam os arquivos de teste

- [x] **A (recomendado):** tudo em `tests/` (como hoje), separado por tipo: `tests/unit`, `tests/component`, `tests/integration`, `tests/helpers`, `tests/setup`. O tipo do teste define o ambiente (node ou jsdom) e se precisa de banco, então a pasta é o critério natural dos `projects` do Jest.
- [ ] B: colocados ao lado do código (`src/hooks/useStartGameDay.test.ts`), como no front de referência. Mais perto do código, mas o ambiente teria que vir de docblock em cada arquivo e o `tsconfig`/build passariam a enxergar testes em `src/`.

---

## 4. Arquitetura da suíte

### 4.1 Mapa

```
Jest (npm test)  ─────────────────────────────── conta para a cobertura (D5)
├── unit         node   tests/unit/**/*.test.ts         sem banco, sem rede
├── component    jsdom  tests/component/**/*.test.tsx   RTL + user-event, fetch mockado (D9)
└── integration  node   tests/integration/**/*.test.ts  Postgres real (D3), route handlers,
                                                         services, Server Actions, proxy

Cypress ──────────────────────────────────────── critério de aprovação, não de cobertura
├── component    cypress/component/**/*.cy.tsx   navegador real, webpack do Next (D6)
└── e2e          cypress/e2e/**/*.cy.ts          next build + next start :3100, banco voacraque_e2e
```

### 4.2 Dependências novas (só `devDependencies`)

`jest`, `jest-environment-jsdom`, `@types/jest`, `@testing-library/react`, `@testing-library/dom`, `@testing-library/jest-dom`, `@testing-library/user-event`, `cypress`, `@testing-library/cypress`, `start-server-and-test`. Sai: `vitest` (D1-A). Se o Jest não carregar `jest.config.ts` sozinho no Node 24, entra `ts-node`. Nenhuma dependência de produção muda.

### 4.3 Configuração do Jest

`jest.config.ts` exporta uma função assíncrona com três `projects`, cada um passado pelo `createJestConfig` do `next/jest` (que carrega o `next.config.ts`, mocka CSS/imagens e aplica o SWC). Opções de cobertura ficam na raiz, porque o Jest só as lê ali quando há `projects`:

```ts
// esboco; o executor ajusta nomes
const createJestConfig = nextJest({ dir: "./" });
const shared = {
  moduleNameMapper: { "^@/(.*)$": "<rootDir>/src/$1" },
  transform: { "^.+/src/generated/.+\\.ts$": "<rootDir>/tests/setup/transform-import-meta.cjs" },
  transformIgnorePatterns: ["/node_modules/(?!(jose|arctic|@oslojs)/)"],
  setupFiles: ["<rootDir>/tests/setup/env.ts"],
};
export default async () => ({
  projects: [
    await createJestConfig({ ...shared, displayName: "unit", testEnvironment: "node",
      testMatch: ["<rootDir>/tests/unit/**/*.test.ts"] })(),
    await createJestConfig({ ...shared, displayName: "component", testEnvironment: "jsdom",
      testMatch: ["<rootDir>/tests/component/**/*.test.tsx"],
      setupFilesAfterEnv: ["<rootDir>/tests/setup/dom.ts"] })(),
    await createJestConfig({ ...shared, displayName: "integration", testEnvironment: "node",
      testMatch: ["<rootDir>/tests/integration/**/*.test.ts"],
      globalSetup: "<rootDir>/tests/setup/db-global.ts",
      setupFiles: [...shared.setupFiles, "<rootDir>/tests/setup/db-worker.ts"],
      setupFilesAfterEnv: ["<rootDir>/tests/setup/db-reset.ts"] })(),
  ],
  collectCoverageFrom: [/* secao 5.2 */],
  coverageThreshold: {/* secao 5.3 */},
  coverageReporters: ["text-summary", "lcov", "json-summary"],
});
```

Arquivos de setup:

| Arquivo | Papel |
| --- | --- |
| `.env.test` (versionado, sem segredo) | `DATABASE_URL` do `db-test`, `AUTH_SECRET` de teste com 32+ caracteres, `AUTH_URL=http://localhost:3100`, `STORAGE_DRIVER=local`, `MAIL_DRIVER=console`, `S3_*` e `AUTH_GOOGLE_*` vazios. O `next/jest` carrega `.env.test` antes do `.env`, e valor já definido não é sobrescrito; o `.env.local` não é lido em `NODE_ENV=test`. |
| `tests/setup/env.ts` | Roda antes de qualquer import (como o `setupEnv.ts` da API de referência). Força `STORAGE_DRIVER=local`, `UPLOAD_DIR` num `mkdtemp` próprio, `MAIL_DRIVER=console`, zera `S3_*`, `SMTP_*`, `AUTH_GOOGLE_*`. Strings vazias, não `delete` (o `dotenv` reinsere chave ausente). |
| `tests/setup/db-global.ts` | **Trava de segurança:** aborta se o nome do banco em `DATABASE_URL` não terminar em `_test`. Aplica `prisma migrate deploy` no banco template e cria `voacraque_test_<n>` para cada worker. |
| `tests/setup/db-worker.ts` | Troca `DATABASE_URL` para `voacraque_test_${JEST_WORKER_ID}` antes de `@/lib/prisma` ser importado. |
| `tests/setup/db-reset.ts` | `beforeEach`: `TRUNCATE` de todas as tabelas de `pg_tables` (menos `_prisma_migrations`) com `RESTART IDENTITY CASCADE`. `afterAll`: `prisma.$disconnect()`. |
| `tests/setup/dom.ts` | `@testing-library/jest-dom`, `cleanup`, mock de `next/navigation` (`useRouter`, `usePathname`, `useSearchParams`, `redirect`) com espiões reiniciados a cada teste, `matchMedia`, `IntersectionObserver`, `EventSource` falso controlável, `URL.createObjectURL`. |

### 4.4 Helpers de teste (`tests/helpers/`)

| Helper | O que faz |
| --- | --- |
| `factories.ts` | `createUser`, `createPlayer` (usuário + `PlayerProfile` completo, estrelas, posição), `createAdmin`, `createGameDay`, `registerPlayers(gameDay, n)`, `createTeams(gameDay)`, `startLiveGameDay(...)`, `finishGameDay(...)`. Dados únicos por contador, nunca `Date.now()` sozinho. |
| `session.ts` | `actAs(user)` / `asVisitor()`: assina o access token com `signAccessToken` e coloca no cookie jar falso de `next/headers` (`cookies()`, `headers()` com `x-forwarded-for` único por teste para não cruzar o rate limit). `cookieWrites()` devolve o que as actions gravaram. |
| `route.ts` | `callRoute(handler, { method, path, body, params, cookies })`: monta o `NextRequest`, passa `ctx.params` como promise (Next 16), devolve `{ status, json, headers }`. Também `readSse(response, n)` para ler os primeiros eventos do stream e abortar. |
| `actions.ts` | `formData({...})` e `expectRedirect(promise, "/destino")`, que reconhece o erro `NEXT_REDIRECT` lançado por `redirect()`. |
| `fetch-mock.ts` | D9-A. |
| `render.tsx` | `renderWithProviders(ui, { user, preferences })`: envolve em `UserProvider` (com promise resolvida), `PreferencesProvider`, `ToastProvider` e `PlayerModalProvider`. |
| `env.ts` | `stubEnv`/`restoreEnv` (substitui `vi.stubEnv`). |
| `mail.ts` | Espião em `sendMail` que guarda as mensagens; `lastResetLink()` extrai o link do e-mail de redefinição. |
| `google.ts` | `jest.mock("arctic")` com `validateAuthorizationCode` controlável e `fetch` do userinfo mockado. |
| `fixtures/` | `foto.jpg` (3000×2000, para o `sharp`), `comprovante.png`, `nao-imagem.txt`. Compartilhado com `cypress/fixtures` por link no `cypress.config.ts` (`fixturesFolder`). |

### 4.5 Configuração do Cypress

`cypress.config.ts`:

- `e2e.baseUrl = "http://localhost:3100"`, `specPattern: "cypress/e2e/**/*.cy.ts"`, `retries: { runMode: 2, openMode: 0 }`, `video: true` com `videoCompression` e descarte quando passa, `viewportWidth: 390, viewportHeight: 844` (o Voa Craque é usado no celular; a spec de desktop troca o viewport).
- `component.devServer = { framework: "next", bundler: "webpack" }`, `specPattern: "cypress/component/**/*.cy.tsx"`.
- `setupNodeEvents` registra as tasks, que chamam scripts via `tsx --env-file=.env.e2e` (o `tsx` resolve o alias `@/` do `tsconfig`):
  - `db:cenario(nome)`: trunca o banco `voacraque_e2e` e aplica um cenário de `cypress/tasks/cenarios.ts`.
  - `sessao(username)`: D7-A; devolve `[{ name, value, options }]` dos dois cookies.
  - `linkRedefinicao(email)`: cria o token de redefinição com as funções de `src/lib/auth/password-reset.ts` e devolve a URL (o E2E não lê e-mail).
  - `sql(query)`: só leitura, para asserções pontuais ("a inscrição ficou `PAID`").

`cypress/support/`:

- `e2e.ts`: `@testing-library/cypress/add-commands`, comandos `entrarComo(username)` (com `cy.session`, validado por `GET /api/profile` 200), `cenario(nome)`, `sair()`.
- `component.tsx`: `cy.mount` que importa `src/app/globals.css` e envolve o componente nos providers e num `AppRouterContext` falso (de `next/dist/shared/lib/app-router-context.shared-runtime`), com `cy.stub` para `push`/`replace`/`refresh`.

`.env.e2e` (versionado, sem segredo): `DATABASE_URL` do banco `voacraque_e2e`, `AUTH_SECRET` de teste, `AUTH_URL=http://localhost:3100`, `STORAGE_DRIVER=local`, `UPLOAD_DIR=./.e2e-uploads`, `MAIL_DRIVER=console`, `S3_*`/`AUTH_GOOGLE_*` vazios. O build e o servidor sobem com `node --env-file=.env.e2e node_modules/next/dist/bin/next build|start` (o Next não sobrescreve variável já definida, então o `.env` com S3 real é ignorado nessas chaves). `.e2e-uploads/` entra no `.gitignore`.

Cenários semeados (`cypress/tasks/cenarios.ts`, reaproveitando as fábricas de `tests/helpers/factories.ts`):

| Cenário | Conteúdo |
| --- | --- |
| `base` | superadmin `super`, organizador `organizador`, 14 jogadores `jogador01..14` com perfil completo e estrelas, um `novato` sem perfil; `SystemSetting` com site liberado, aberto a visitantes, inscrições abertas. |
| `pelada-aberta` | `base` + pelada `OPEN` amanhã, 10 vagas, 6 inscritos (2 PIX pendentes com comprovante, 4 no local). |
| `pelada-lotada` | `pelada-aberta` com as 10 vagas ocupadas. |
| `times-definidos` | `base` + pelada `TEAMS_SET` com 3 times de 4 já sorteados. |
| `ao-vivo` | `times-definidos` iniciada (`LIVE`), primeira partida `SCHEDULED`. |
| `encerrada` | pelada `FINISHED` com 4 partidas, gols, assistências e MMR aplicado. |
| `site-privado` / `manutencao` | `base` com as chaves de `/admin/system` trocadas. |

### 4.6 Scripts (`package.json`)

| Script | Comando |
| --- | --- |
| `test` | `jest` (os três projetos; precisa do `db-test` de pé) |
| `test:unit` | `jest --selectProjects unit component` (sem banco, para o dia a dia) |
| `test:integration` | `jest --selectProjects integration` |
| `test:coverage` | `jest --coverage` |
| `test:ci` | `jest --ci --coverage --maxWorkers=50%` |
| `test:db:up` / `test:db:down` | `docker compose -f docker-compose.dev.yml up -d --wait db-test` / `... rm -sf db-test` |
| `build:e2e` / `start:e2e` | `node --env-file=.env.e2e node_modules/next/dist/bin/next build` / `... start -p 3100` |
| `e2e:db` | `tsx --env-file=.env.e2e node_modules/prisma/build/index.js migrate deploy` (ou `prisma migrate deploy` com a env carregada) |
| `cy:open` / `cy:run` | `cypress open` / `cypress run --e2e` |
| `cy:component` | `cypress run --component` |
| `test:e2e` | `npm run e2e:db && npm run build:e2e && start-server-and-test start:e2e http://localhost:3100/login cy:run` |

`docker-compose.dev.yml` ganha o serviço `db-test` (Postgres 17, porta `55433`, `tmpfs: /var/lib/postgresql/data`, healthcheck) com os bancos `voacraque_test` e `voacraque_e2e` (criados por um `docker/db-test-init.sql`).

---

## 5. Meta de cobertura e como ela é medida

### 5.1 Regra

A meta é **cobertura de linhas e statements acima de 66%**, medida pelo Jest (`unit` + `component` + `integration` juntos, D5-A) sobre o denominador da seção 5.2. O CI reprova o PR abaixo do limite de D4.

### 5.2 Denominador (`collectCoverageFrom`)

```
src/**/*.{ts,tsx}
!src/generated/**
!src/**/page.tsx
!src/**/layout.tsx
!src/**/loading.tsx
!src/**/*.d.ts
```

Nada mais sai. Em especial **não** saem `src/proxy.ts`, `src/lib/story-card.ts`, `src/app/api/**` nem componentes grandes: se um arquivo é difícil de testar, isso aparece no número em vez de sumir dele. Exclusão nova só com justificativa escrita no relatório.

### 5.3 Limites por pasta (D4-A)

| Caminho | Lines | Branches | Por quê |
| --- | --- | --- | --- |
| global | 70% | 60% | Meta + folga |
| `./src/lib/` | 85% | 75% | Lógica pura e densa; já tem a maior parte dos testes |
| `./src/lib/auth/` | 90% | 80% | Segurança |
| `./src/services/` | 75% | 60% | Regra de negócio, via integração |
| `./src/app/api/` | 75% | 60% | Cada rota: caminho feliz + 401/403/404/409/422 |
| `./src/actions/` | 80% | 70% | Login, cadastro e senha |
| `./src/hooks/` | 70% | 55% | |
| `./src/components/` | 55% | 45% | Os de tela inteira (`LivePanel`, `ProfileForm`) têm parte coberta só pelo E2E |

### 5.4 Projeção e catraca

| Camada | Linhas | Alvo | Linhas cobertas |
| --- | --- | --- | --- |
| lib | 5.450 | 85% | 4.630 |
| services | 2.790 | 75% | 2.090 |
| rotas de API | 1.200 | 75% | 900 |
| actions + proxy | 520 | 80% | 415 |
| hooks | 2.220 | 72% | 1.600 |
| componentes | 5.700 | 58% | 3.300 |
| **Total** | **17.880** | | **12.935 ≈ 72%** |

A Fase 0 mede a linha de base (só os 23 testes atuais; estimativa: 15% a 20%) e grava na tabela 11.2. Depois de cada fase, o `coverageThreshold` global sobe para o valor atingido arredondado para baixo, até chegar em D4. Assim o CI fica ligado desde a Fase 1 sem nunca deixar a cobertura cair.

---

## 6. Catálogo de testes Jest

Cada linha é um arquivo de teste. "Casos" lista o mínimo; o executor acrescenta o que a leitura do código pedir.

### 6.1 Unitário (`tests/unit/`)

Os 23 arquivos atuais migram para cá (D1-A) sem mudar asserção. Novos:

| Arquivo | Alvo | Casos |
| --- | --- | --- |
| `validation.test.ts` | `src/lib/validation.ts` (todos os schemas) | válido mínimo; cada campo obrigatório; limites (vagas, preço, datas no passado); mensagens em português |
| `http.test.ts` | `src/lib/http.ts` | `toErrorResponse` para `HttpError`, `ZodError` (422 + `details` por campo), `BalanceError`/`MatchStateError`/`SubstitutionError` (409), erro desconhecido (500 sem vazar mensagem) |
| `rate-limit.test.ts` | `createRateLimiter` (amplia o existente) | janela, `retryAfter`, reset, chaves independentes |
| `realtime.test.ts` | `src/lib/realtime.ts` | `publish`/`subscribe`/cancelar inscrição; `withLock` serializa duas chamadas concorrentes na mesma chave e não bloqueia chaves diferentes |
| `storage.test.ts` | `src/lib/storage.ts` (driver local) | `saveUpload` grava no `UPLOAD_DIR` temporário; `readStoredFile` de chave inexistente → `null`; `localFilePath` rejeita `..`; `contentTypeFor`; `newPhotoKey` único |
| `labels.test.ts`, `calendar.test.ts` (amplia), `gameday-defaults.test.ts`, `password-rules.test.ts`, `admin-links.test.ts`, `audit-actions.test.ts`, `preferences.test.ts`, `form-state.test.ts`, `cn.test.ts` | módulos pequenos | tabela de entradas e saídas |
| `mail-templates.test.ts` | `src/lib/mail/templates.ts` | assunto, texto e HTML com o link; escapa nome com `<script>` |
| `story-card.test.ts` | partes puras de `src/lib/story-card.ts` | layout, quebra de texto, escolha de destaques; a parte de canvas fica no Cypress CT (7.1) |
| `team-balancer.test.ts`, `mmr.test.ts`, `match-engine.test.ts`, `substitution.test.ts` | ampliar | ramos que o relatório de cobertura da Fase 0 mostrar descobertos |

### 6.2 Integração (`tests/integration/`)

Postgres real (D3), sessão por `actAs`, chamada direta do handler exportado.

**Autenticação e sessão**

| Arquivo | Alvo | Casos |
| --- | --- | --- |
| `actions/login.test.ts` | `loginAction` | credenciais certas → cookies gravados + `redirect` para `proximo` seguro; `proximo` externo (`//evil.com`) → `/`; senha errada e usuário inexistente → mesma mensagem; 9ª tentativa do mesmo IP → bloqueio; usuário inativo; "manter login" → cookies com `maxAge` de 30 dias e refresh `persistent` |
| `actions/register.test.ts` | `registerAction` | cria usuário + sessão → `/onboarding?proximo=...`; username/e-mail repetidos; senha fraca; limite por IP |
| `actions/logout.test.ts` | `logoutAction` | revoga a família do refresh (`LOGOUT`) e expira os cookies |
| `actions/password.test.ts` | `changePasswordAction`, `forgotPasswordAction`, `resetPasswordAction` | troca com senha atual errada/certa (revoga outras sessões, mantém a escolha "manter login"); esqueci a senha com e-mail inexistente → mesma resposta e nenhum e-mail; e-mail existente → 1 e-mail com link (espião); link usado, vencido e válido; limite por e-mail |
| `api/auth-refresh.test.ts` | `POST /api/auth/refresh` | rotação, reuso dentro da graça (10 s), reuso fora da graça → família revogada (`REUSE`), refresh vencido |
| `api/google-callback.test.ts` | `GET /api/auth/callback/google` | state inválido/vencido; conta nova → onboarding; conta existente vinculada → `next`; e-mail já usado por conta com senha → vincula conforme a regra do `google.ts` (arctic e userinfo mockados) |
| `proxy.test.ts` | `src/proxy.ts` | rota `protected-page` sem sessão → `/login?proximo=`; access vencendo + refresh válido → cookies novos na resposta; refresh revogado → cookies apagados; `guest-only` logado → `/`; `protected-api` sem sessão → 401 JSON; páginas de consulta passam sem sessão |
| `session-guards.test.ts` | `src/lib/session.ts` | `requireUser`/`requireAdmin`/`requireSuperadmin`; manutenção (`assertSiteOpen`); site privado × visitante (`pageViewer`/`requireViewer`); `getSystemSettings` cria a linha `global` se faltar |

**Peladas, inscrições e times**

| Arquivo | Alvo | Casos |
| --- | --- | --- |
| `api/game-days.test.ts` | `GET/POST /api/game-days`, `GET/PATCH/DELETE /api/game-days/[id]` | jogador não cria (403); admin cria e edita; validação 422; auditoria gravada; visitante lista quando o site é aberto e recebe 401 quando é privado |
| `api/game-day-lifecycle.test.ts` | `start`, `finish`, `cancel`, `restore` + `src/services/gameday.ts` | transições válidas e inválidas (409) conforme `gameday-lifecycle.ts`; iniciar cria a partida de abertura; encerrar aplica MMR (`applyGameDayRatings`) uma vez só mesmo com duas chamadas concorrentes; cancelar e restaurar |
| `api/registrations.test.ts` | `POST/DELETE /api/game-days/[id]/registrations` | inscreve no local e PIX (sem comprovante → 400); inscrições fechadas, pelada não `OPEN`, lotada, duplicada (409); cancelar só em `OPEN`; `publishGameDay` chamado |
| `api/registrations-admin.test.ts` | `.../registrations/admin`, `.../candidates`, `.../[registrationId]` + `src/services/registrations.ts` | organizador inscreve vários, respeita vagas restantes; candidatos excluem quem já está inscrito; aprovar/rejeitar pagamento com motivo; remover inscrição |
| `api/teams.test.ts` | `.../teams`, `.../teams/draw`, `.../teams/[teamId]` + `src/services/teams.ts` | sorteio com 12, 13 e 8 jogadores; times equilibrados pela regra do `team-balancer`; refazer sorteio em `TEAMS_SET`; times travados depois de iniciar (409); ajuste manual; goleiro fixo |
| `services/team-summary.test.ts`, `services/gameday-stats.test.ts` | resumo do time e estatísticas | gols, assistências, vitórias por jogador numa pelada `encerrada` montada pelas fábricas |

**Ao vivo**

| Arquivo | Alvo | Casos |
| --- | --- | --- |
| `api/match-state.test.ts` | `POST /api/matches/[id]/state` + `changeMatchState`, `syncMatchClock` | START → PAUSE → RESUME → END; ação fora de ordem (409); relógio com `now` fixo; fim por tempo e por gols; próxima partida montada pela fila |
| `api/match-events.test.ts` | `POST /api/matches/[id]/events`, `DELETE .../events/[eventId]` | gol com e sem assistência; gol contra; desfazer evento recalcula placar; evento em partida não iniciada (409); só organizador |
| `api/substitutions.test.ts` | `.../substitutions`, `.../substitutions/[substitutionId]` | troca válida, jogador já em campo, desfazer; integra com `src/lib/substitution.ts` |
| `services/match.test.ts` | `src/services/match.ts` (965 linhas) | `finalizeMatch` (vencedor sai/fica, empate), `deleteScheduledMatch`, `ensureOpeningMatch` idempotente |
| `api/live.test.ts` | `GET .../live`, `GET /api/game-days/live-now`, `buildLiveSnapshot` | snapshot de pelada `ao-vivo`; visitante com site aberto; `live-now` só com pelada `LIVE` |
| `api/stream.test.ts` | `GET .../stream` (SSE) | primeiro evento `snapshot`; evento depois de `publishGameDay`; manutenção bloqueia (regra que hoje falta, ver `plano-site-publico`) |

**Jogadores, ranking, perfil e administração**

| Arquivo | Alvo | Casos |
| --- | --- | --- |
| `api/players.test.ts` | `GET /api/players/[id]`, `.../evaluation`, `.../mmr` + `src/services/rating.ts` | ficha pública não expõe e-mail nem papel; avaliação de estrelas só admin; ajuste manual de MMR auditado |
| `services/ranking.test.ts` | `buildRanking`, `mmrRanks`, `mmrRankOf` | ordem, empates, quem não tem perfil completo fica fora, `showMmrDelta` |
| `api/rating-recompute.test.ts` | `POST /api/admin/rating/recompute` | só superadmin; recomputar duas vezes dá o mesmo resultado |
| `api/profile.test.ts` | `GET/PATCH /api/profile` | onboarding completa o perfil; validação; `profileChanged` |
| `api/uploads.test.ts` | `POST /api/uploads` | foto 3000×2000 vira WebP 512×512; comprovante grava como veio; tipo inválido e tamanho acima do limite (422); sem sessão 401 |
| `api/files.test.ts` | `GET /api/files/[...path]` | serve o arquivo local com `Content-Type` e cache; `..` → 404; regra de sessão para fotos e comprovantes (comprovante só dono e admin) |
| `api/system.test.ts` | `GET/PATCH /api/system` | só superadmin; três chaves; resumo da auditoria (`settingsChangeSummary`) |
| `api/users-role.test.ts` | `PATCH /api/users/[id]/role` | promover/rebaixar; superadmin não se rebaixa; admin não promove a superadmin |
| `actions/preferences.test.ts` | `setTeamLabelModeAction` | valor válido grava cookie; inválido → `ok: false` |
| `audit.test.ts` | `recordAudit` | grava ator, entidade, antes/depois sem `passwordHash` |

### 6.3 Componente e hook (`tests/component/`)

`renderWithProviders` + `userEvent` + `mockFetch` (D9-A). Componentes que só repassam o estado de um hook são testados pelo componente, não pelo hook (o hook ganha arquivo próprio só quando tem lógica que a tela não exercita).

| Grupo | Arquivos | Casos principais |
| --- | --- | --- |
| Autenticação | `LoginForm`, `RegisterForm`, `ForgotPasswordForm`, `ResetPasswordForm`, `ChangePasswordForm`, `ChangePasswordModal`, `GoogleSignInButton` | erros de campo vindos do `FormState`; mensagem geral; botão desabilitado enquanto envia; requisitos de senha (`PasswordRequirement`) acendendo; `proximo` no campo oculto; botão do Google some sem as variáveis |
| Perfil | `ProfileForm` + `useProfileForm`, `PreferencesForm`, `UserAvatar`, `PhotoLightbox` (só lógica) | onboarding × edição; preview da foto; erro de upload; `DiscardChangesModal` ao sair com alteração (`useLeaveGuard`) |
| Pelada | `GameDayForm` + `useGameDayForm`, `RegistrationPanel` + `useRegistrationPanel`, `AdminRegistrationModal` + `useAdminRegistration`, `PaymentList` + `usePaymentList`, `ReceiptModal`, `RejectReasonModal`, `RemoveRegistrationModal`, `Start/Finish/Cancel/RestoreGameDayButton` | inscrever (PIX exige comprovante, "no local" não); visitante vê "Entrar para se inscrever" com `proximo`; lotada; aprovar/rejeitar pagamento; confirmação antes de iniciar/encerrar/cancelar; erro da API aparece no `role="alert"`; `router.push` para o painel |
| Times | `TeamBuilder` + `useTeamBuilder` | sortear, refazer, mover jogador (lógica; o arrastar real vai para o CT), times travados |
| Ao vivo | `LiveBoard`, `Scoreboard`, `FixedDigits`, `MatchFeed`, `MatchResultCard`, `QueueBadges`, `GoalAssistModal`, `TeamSummaryModal` + `useTeamSummary`, `LiveNowBanner` + `useLiveNowBanner` | placar e cronômetro a partir de um snapshot; gol com assistência; feed na ordem; banner some ao dispensar (chave em `localStorage`) |
| Hooks com lógica própria | `useLivePanel`, `useLive`, `useLeaveGuard`, `useDateTimePicker`, `useStoryShare`, `useLoginRedirect`, `usePlayerModalProvider`, `useRankingTable` | `useLive`: `EventSource` falso emite snapshot → estado; erro → cai para polling; desmontar fecha a conexão. `useLivePanel`: ações chamam as rotas certas e tratam 409. `useStoryShare`: sem `navigator.share` cai para download |
| Ranking e jogadores | `RankingTable`, `PlayerEvaluation` + hooks, `PlayerRatingCard`, `Player` | ordenação, MMR visível conforme a regra de D23 do plano de MMR, estrelas |
| Administração | `RoleManager`, `RatingRecompute`, `SystemSettingsForm` + `useSystemSettingsForm`, `AuditTable` | salvar chaves, confirmação, erro 403 |
| Casca e providers | `AppShell` + `useAppShell`, `UserProvider`, `ToastProvider`, `PreferencesProvider`, `PlayerModalProvider` | tab bar por papel; visitante vê "Entrar"; toast some sozinho (fake timers) |
| UI | `Button`, `Badge`, `Modal` (lógica), `Field`, `Checkbox`, `FloatingInput`, `EmptyState`, `Skeleton` | variantes, `aria-*`, `disabled` |

---

## 7. Catálogo de testes Cypress

### 7.1 Component Testing (`cypress/component/`) — só o que precisa de navegador real (D6-A)

| Spec | Por que no navegador | Casos |
| --- | --- | --- |
| `Modal.cy.tsx` | foco e teclado | foco vai para o diálogo, `Tab` não sai dele, `Esc` fecha, clique no fundo fecha, rolagem do `body` travada |
| `DateTimePicker.cy.tsx` | rolagem das colunas, teclado | escolher data e hora pelo teclado e pelo toque; valor no input oculto |
| `FloatingInput.cy.tsx` + `Checkbox.cy.tsx` | CSS modules (rótulo flutuante, estado marcado) | rótulo sobe ao focar/preencher; mostrar/ocultar senha; checkbox por teclado |
| `ShareStoryButton.cy.tsx` | `<canvas>` e `toBlob` reais | gera PNG 1080×1920 não vazio a partir de um resumo fixo; `navigator.share` stubado recebe o arquivo |
| `PhotoLightbox.cy.tsx` | imagem real, zoom, gesto | abre, fecha, foco devolvido |
| `TeamBuilder.cy.tsx` | ponteiro (mover jogador entre times) | mover e ver o rateio recalculado |
| `SubstitutionModal.cy.tsx` | fluxo de vários passos em tela pequena | escolher quem sai e quem entra, confirmar, cancelar |
| `Scoreboard.cy.tsx` | layout dos dígitos fixos | dígitos não "pulam" de largura (`FixedDigits`) em 390 px |
| `AppShell.cy.tsx` | viewport | 390 px: tab bar + gaveta do avatar; 1280 px: botão "Sair" visível |
| `ReceiptModal.cy.tsx` | anexar arquivo real (`selectFile`) | preview do comprovante; arquivo grande demais mostra erro |

### 7.2 E2E (`cypress/e2e/`) — jornadas principais

Uma spec por jornada; cada uma começa com `cy.cenario(...)`.

| Spec | Cenário | Jornada |
| --- | --- | --- |
| `autenticacao.cy.ts` | `base` | cadastro pela tela → onboarding → início; logout; login com senha errada (mensagem genérica); login certo; "manter login" (cookie persistente); página de visitante logado redireciona |
| `recuperar-senha.cy.ts` | `base` | "Esqueci a senha" mostra mensagem genérica; link de `cy.task("linkRedefinicao")` redefine; link usado de novo mostra erro; login com a senha nova |
| `site-publico.cy.ts` | `pelada-aberta` | visitante vê início, peladas, pelada, ranking; "Inscrever" leva a `/login?proximo=`; depois do login volta à pelada; novato cadastra, monta perfil e volta |
| `site-privado-manutencao.cy.ts` | `site-privado`, `manutencao` | privado: visitante vai ao login em qualquer página; manutenção: jogador vê `/maintenance`, superadmin entra |
| `inscricao-jogador.cy.ts` | `pelada-aberta`, `pelada-lotada` | inscrever no local; inscrever com PIX anexando `comprovante.png`; cancelar; lotada não deixa |
| `organizador-pelada.cy.ts` | `base` | criar pelada pelo formulário (data pelo `DateTimePicker`); editar; aviso de descartar alterações; cancelar e restaurar |
| `organizador-inscricoes.cy.ts` | `pelada-aberta` | inscrever jogadores pelo organizador; aprovar e rejeitar pagamento (com motivo); remover inscrição |
| `times.cy.ts` | `pelada-aberta` | sortear, refazer, mover jogador, iniciar pelada → painel |
| `ao-vivo.cy.ts` | `ao-vivo` | iniciar partida, gol com assistência, desfazer, substituição, pausar, encerrar partida, próxima partida da fila, encerrar pelada → estatísticas |
| `ao-vivo-espectador.cy.ts` | `ao-vivo` | espectador na página ao vivo; um gol registrado por `cy.request` como organizador aparece sem recarregar (SSE) |
| `ranking-e-stats.cy.ts` | `encerrada` | ranking ordenado; estatísticas da pelada; ficha do jogador pelo `PlayerChip`; compartilhar story (download) |
| `perfil.cy.ts` | `base` | editar perfil; trocar foto (`foto.jpg`); trocar senha; preferências de rótulo dos times |
| `admin.cy.ts` | `encerrada` | promover jogador a organizador; auditoria mostra a ação; avaliar estrelas; recomputar MMR (superadmin) |

O formulário de login aparece de verdade só em `autenticacao.cy.ts`, `recuperar-senha.cy.ts` e `site-publico.cy.ts`: as demais usam `cy.entrarComo` (D7-A).

---

## 8. Pipeline no GitHub Actions

### 8.1 Novo `.github/workflows/ci.yml`

```yaml
name: CI
on:
  pull_request:
  push:
    branches: [main]
  workflow_call:          # o deploy.yml reaproveita
concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true
permissions:
  contents: read

jobs:
  static:                 # typecheck
  jest:                   # unit + component + integration + cobertura
  cypress-component:      # cypress run --component
  cypress-e2e:            # build de producao + cypress run --e2e
```

| Job | Passos | Observações |
| --- | --- | --- |
| `static` | checkout, `setup-node@v4` (Node 24, cache npm), `npm ci`, `prisma generate`, `npm run typecheck` | `DATABASE_URL` placeholder, como hoje. |
| `jest` | service `postgres:17-alpine` (`voacraque_test`, healthcheck `pg_isready`); `AUTH_SECRET=$(openssl rand -base64 48)` em `$GITHUB_ENV`; `npm ci`; `prisma generate`; `npm run test:ci`; `json-summary` → `$GITHUB_STEP_SUMMARY`; upload de `coverage/` como artefato (`if: always()`) | O `coverageThreshold` reprova o job. `globalSetup` faz as migrations e os bancos por worker. |
| `cypress-component` | `cypress-io/github-action@v7` com `component: true`, `browser: chrome` | Sem banco. |
| `cypress-e2e` | service `postgres:17-alpine` (`voacraque_e2e`); env do `.env.e2e` + `AUTH_SECRET` efêmero; `npm ci`; `prisma generate`; `npm run e2e:db`; `cypress-io/github-action@v7` com `build: npm run build:e2e`, `start: npm run start:e2e`, `wait-on: http://localhost:3100/login`, `browser: chrome`; em falha: upload de `cypress/screenshots` e `cypress/videos` e do log do servidor | Se passar de ~12 min, dividir em 2 máquinas com `strategy.matrix` por pasta de spec (sem Cypress Cloud). |

Todos os jobs com `timeout-minutes` (10 para `static`/`jest`/CT, 20 para E2E) e sem nenhuma credencial AWS.

### 8.2 `deploy.yml`

- O job `test` atual é substituído por `ci: uses: ./.github/workflows/ci.yml` e `build` passa a `needs: ci`. O deploy só acontece com os quatro jobs verdes.
- Nada mais muda no build e no deploy.

### 8.3 Proteção da `main` (configuração manual no GitHub)

Em *Settings → Branches → main*: exigir PR e os checks `static`, `jest`, `cypress-component` e `cypress-e2e`. O plano não faz isso por API; o relatório final lembra o Gabriel.

---

## 9. Cenários BDD (critério de aceite)

```gherkin
Funcionalidade: Suíte de testes e trava no CI

  Cenário: Cobertura acima da meta
    Dado o projeto com todas as fases deste plano concluídas
    Quando eu rodo "npm run test:coverage" com o db-test de pé
    Então os três projetos do Jest passam
    E o resumo mostra pelo menos 70% de statements e de linhas sobre o denominador da seção 5.2

  Cenário: PR que derruba a cobertura é reprovado
    Dado um pull request que adiciona um módulo em src/lib sem teste e leva a cobertura global abaixo do limite
    Quando o workflow CI roda
    Então o job "jest" falha com a mensagem de coverageThreshold
    E o deploy não acontece

  Cenário: Os testes nunca usam recursos reais
    Dado um .env local com STORAGE_DRIVER=s3, um bucket configurado e DATABASE_URL de desenvolvimento
    Quando eu rodo "npm test"
    Então nenhum arquivo é enviado ao S3 e nenhum e-mail sai por SMTP
    E o globalSetup aborta antes de qualquer teste se o banco não terminar em "_test"

  Cenário: Integração isolada e paralela
    Dado dois arquivos de integração rodando em workers diferentes
    Quando os dois criam um usuário "jogador01"
    Então nenhum deles falha por chave duplicada

  Cenário: Unitário e componente rodam sem banco
    Dado o db-test desligado
    Quando eu rodo "npm run test:unit"
    Então todos os testes passam

  Cenário: E2E da jornada principal no CI
    Dado um pull request
    Quando o job "cypress-e2e" roda contra o build de produção na porta 3100
    Então as 13 specs da seção 7.2 passam
    E, se alguma falhar, screenshots e vídeo ficam disponíveis como artefato do job

  Cenário: E2E não esbarra no limite de login
    Dado as 13 specs rodando em sequência na mesma máquina
    Quando todas terminam
    Então nenhuma recebeu "Muitas tentativas de login"

  Cenário: Deploy depende da suíte inteira
    Dado um push na main
    Quando qualquer um dos jobs static, jest, cypress-component ou cypress-e2e falha
    Então os jobs build e deploy não rodam
```

---

## 10. Ordem de execução e commits

Branch `test/suite-jest-cypress` a partir da `main`. Um commit por linha, mensagens no padrão do repositório (`test(...)`, `ci(...)`, `chore(...)`).

| Fase | Commit | Entrega | Cobertura esperada ao fim |
| --- | --- | --- | --- |
| **0. Fundação** | `chore(test): jest com next/jest e projetos unit/component/integration` | deps (4.2), `jest.config.ts`, `tests/setup/*`, `.env.test`, spike do D2 (teste que importa `@/lib/prisma` e faz `SELECT 1`) | — |
| | `test: migra os testes do vitest para jest` | 23 arquivos para `tests/unit/`, `stubEnv`, remove `vitest` e `vitest.config.ts` | linha de base medida |
| | `chore(test): banco db-test no docker-compose.dev` | serviço `db-test`, `docker/db-test-init.sql`, scripts `test:db:*` | |
| **1. CI cedo** | `ci: workflow de CI com typecheck e jest` | `ci.yml` com `static` e `jest`; limite = linha de base; `deploy.yml` usa `workflow_call` | linha de base |
| **2. Integração** | `test(integration): harness de rota, sessão e fábricas` | `tests/helpers/*` | |
| | `test(integration): autenticação, sessão e proxy` | 6.2 bloco "Autenticação e sessão" | ~35% |
| | `test(integration): peladas, inscrições e times` | bloco "Peladas, inscrições e times" | ~45% |
| | `test(integration): ao vivo` | bloco "Ao vivo" | ~52% |
| | `test(integration): jogadores, ranking, perfil e admin` | último bloco | ~57% |
| **3. Unitário** | `test(unit): validação, http, storage, realtime e módulos pequenos` | 6.1 | ~60% |
| **4. Componente** | `test(component): formulários de auth e perfil` | 6.3 | ~64% |
| | `test(component): pelada, times e ao vivo` | | ~69% |
| | `test(component): ranking, admin, casca e ui` | | ≥ 70%, limite final de D4 |
| **5. Cypress CT** | `chore(test): cypress com component testing` | `cypress.config.ts`, `support/component.tsx`, 10 specs de 7.1 | |
| | `ci: job cypress-component` | | |
| **6. E2E** | `chore(e2e): env, cenários e tasks do cypress` | `.env.e2e`, `cypress/tasks/*`, `support/e2e.ts`, scripts | |
| | `test(e2e): autenticação, site público e inscrição` | 5 primeiras specs de 7.2 | |
| | `test(e2e): organizador, times e ao vivo` | 5 seguintes | |
| | `test(e2e): ranking, perfil e admin` | 3 últimas | |
| | `ci: job cypress-e2e e deploy depende da suíte` | | |
| **7. Documentação** | `docs: como rodar e escrever testes` | seção "Testes" no `README.md` e `docs/guias/guia-de-testes.md` (convenções da seção 2, helpers, como criar cenário E2E) | |

Depois de cada fase, atualizar a tabela 11.2 e subir o `coverageThreshold` (catraca, 5.4).

Se uma faixa de cobertura esperada não for atingida, não pule para a próxima fase achando que ela compensa: abra o relatório lcov (`coverage/lcov-report/index.html`), ataque os maiores blocos descobertos da fase atual e registre no relatório o que ficou de fora e por quê.

---

## 11. Verificação

### 11.1 Comandos

```bash
npm run test:db:up
```

```bash
npm run test:coverage
```

```bash
npm run cy:component
```

```bash
npm run test:e2e
```

E no GitHub: um PR de teste que reduz a cobertura (deve falhar) e o PR final (deve passar com os quatro jobs).

### 11.2 Tabela de progresso (preencher durante a execução)

| Momento | Statements | Branches | Functions | Lines | Suites | Testes |
| --- | --- | --- | --- | --- | --- | --- |
| Linha de base (23 testes migrados) | | | | | | |
| Fim da Fase 2 | | | | | | |
| Fim da Fase 3 | | | | | | |
| Fim da Fase 4 | | | | | | |

### 11.3 Checagens extras

- Rodar `npm test` com o `.env` real desta máquina (S3 configurado) e confirmar que nada foi para o bucket e que `uploads/` não ganhou arquivo.
- Rodar a integração duas vezes seguidas e com `--maxWorkers=1` e `--maxWorkers=4`: mesmo resultado.
- Rodar cada spec E2E sozinha (`cypress run --spec`): todas passam isoladas.
- Medir o tempo de cada job no CI e registrar no relatório.

---

## 12. Fora do escopo

- **Login com Google de ponta a ponta.** O provedor é externo; o callback é coberto na integração com `arctic` mockado. No E2E, o botão nem aparece (variáveis vazias).
- **S3 real e SMTP real.** O driver `s3` de `storage.ts` só tem os ramos puros testados; envio real de e-mail não é testado. O link de redefinição no E2E vem de task.
- **Cobertura do Cypress no número** (D5-B) e **E2E contra a imagem Docker** (D8-B): evoluções possíveis, cada uma com plano próprio.
- **Testes de carga, de acessibilidade automatizada (axe) e de regressão visual.** Valem um plano à parte; os testes por papel/rótulo já pegam parte dos problemas de acessibilidade.
- **Lint (ESLint/Biome).** O projeto não tem linter hoje; incluir só se o Gabriel pedir.
- **Scripts de `prisma/seed*.ts` e `scripts/`.** Fora do denominador (não estão em `src/`); as fábricas de teste não dependem deles.
- **Mudanças de comportamento no app.** Se um teste revelar bug (ex.: SSE sem a regra de manutenção), o executor registra no relatório e marca o teste com `it.todo`/`it.failing` com link para o bug, sem corrigir o app neste plano, a menos que o Gabriel autorize.

---

## 13. Relatório final

Ao terminar, o executor escreve em `docs/verificacoes/testes/relatorio.md`:

1. Cada decisão aplicada (D1 a D10) e qualquer desvio, com o motivo.
2. A tabela 11.2 preenchida e o relatório de cobertura por pasta (`text-summary` + tabela por diretório).
3. Arquivos que ficaram abaixo do limite da pasta e por quê.
4. Bugs encontrados pelos testes (com o teste que os prova) e o que foi feito com cada um.
5. Tempo de cada job do CI e o tamanho da suíte (número de testes por projeto e de specs).
6. Testes que precisaram de retentativa no E2E durante a execução.
7. Lembrete da configuração manual de proteção da `main` (8.3).
