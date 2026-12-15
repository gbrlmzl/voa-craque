# Plano: site privado (ou aberto a visitantes) e login só quando a ação exige

> **Para o Gabriel:** leia a seção [Decisões](#2-decisões-para-o-gabriel). As opções recomendadas já vêm marcadas com `[x]`. Para escolher outra, mova o `x`. Se quiser algo diferente de todas, escreva embaixo da decisão. Os cenários BDD mostram como a funcionalidade vai se comportar na prática; se algum não bater com o que você imaginou, corrija o cenário, porque ele vira o critério de aceite.
>
> **Para o executor:** este documento é a especificação. Siga as opções marcadas com `[x]` na seção 2 (não a que diz "recomendado", se o `x` tiver mudado de lugar). Os cenários BDD são critérios de aceite: cada um precisa ser verdadeiro ao final. Se o código contradisser alguma premissa daqui, pare e pergunte antes de seguir por outro caminho. Detalhes de implementação que o documento não cobre, decida, siga e registre no relatório final.

---

## Sumário

1. [Contexto, problema e como o sistema funciona hoje](#1-contexto-problema-e-como-o-sistema-funciona-hoje)
2. [Decisões para o Gabriel](#2-decisões-para-o-gabriel)
3. [O fluxo, passo a passo](#3-o-fluxo-passo-a-passo)
4. [Implementação](#4-implementação)
5. [Cenários BDD](#5-cenários-bdd)
6. [Ordem de execução e commits](#6-ordem-de-execução-e-commits)
7. [Verificação](#7-verificação)
8. [Fora do escopo](#8-fora-do-escopo)
9. [Relatório final](#9-relatório-final)

---

## 1. Contexto, problema e como o sistema funciona hoje

### O problema

Hoje ninguém vê nada do Voa Craque sem conta: quem recebe o link de uma pelada no grupo cai direto em `/login`. Isso afasta quem só quer conferir a data, o local ou quem vai, e obriga a criar conta antes de saber se vale a pena.

### A solução

Duas partes:

1. **Login sob demanda.** Visitantes (sem sessão) navegam pelas páginas de consulta: início, peladas, página da pelada, ao vivo, ranking. Quando tentam algo que exige conta (o caso principal: **se inscrever numa pelada**), vão para `/login`. Depois de entrar, ou de criar a conta e montar o perfil, voltam para a página de onde saíram.
2. **Chave "Site privado" em `/admin/system`.** Ao lado de "Site liberado" e "Inscrições abertas". **Ligada**, só usuários autenticados acessam o site, como hoje: qualquer página manda o visitante para `/login` (e o retorno à página de origem continua valendo). **Desligada**, visitantes navegam como descrito acima.

### Como funciona hoje (premissas confirmadas no código)

| Tema | Onde | O que acontece |
| --- | --- | --- |
| Classificação de rotas | `classifyPath` em `src/lib/auth/routes.ts` | `auth-endpoint`, `guest-only` (`/login`, `/register`, `/forgot-password`), `public` (`/maintenance`, `/reset-password`, `/game-days/[id]/stats`), `protected-api` (todo `/api/*`) e `protected-page` (todo o resto). |
| Proxy | `src/proxy.ts` | Sem sessão em `protected-page` → redireciona para `/login?proximo=<caminho+query>` (omite quando é `/`). Sem sessão em `protected-api` → 401 JSON. Também é o **único** lugar que renova a sessão (rotação do refresh). Não lê `SystemSetting`. |
| Guardas de página | `pageUser`, `pageUserWithProfile`, `pageAdmin`, `pageSuperadmin` em `src/lib/session.ts` | `pageUser` sem usuário → `redirect("/login")` **sem** `proximo`; com o site em manutenção e não superadmin → `/maintenance`. `pageUserWithProfile` sem perfil → `/onboarding` (também sem `proximo`). |
| Guardas de API | `requireUser`, `requireAdmin`, `requireSuperadmin` | `requireUser` sem usuário → 401; aplica `assertSiteOpen` (manutenção). |
| Login | `loginAction` em `src/actions/auth.ts` + `LoginForm` | Já lê o campo oculto `proximo` e redireciona com `safeNextPath`. `/login` repassa `?proximo` ao `LoginForm` e ao `GoogleSignInButton`. |
| Google | `googleSignInAction` → `startGoogleSignIn(next)` → callback | O `next` viaja assinado no cookie de state e o callback redireciona para ele. |
| Cadastro | `registerAction` + `/register` | **Não** conhece `proximo`: sempre `redirect("/onboarding")`. O botão do Google em `/register` usa `next="/onboarding"`. Os links "Criar conta" (em `/login`) e "Entrar" (em `/register`) não carregam `proximo`. |
| Onboarding | `/onboarding` + `useProfileForm` (`mode="onboarding"`) | Ao salvar, `router.replace("/")`. Não conhece `proximo`. |
| Configuração global | `SystemSetting` (`id = "global"`), `getSystemSettings()` (com `cache` do React) | `publicAccessEnabled` ("Site liberado"; desligado = manutenção), `registrationOpen` ("Inscrições abertas"), `maintenanceMessage`. |
| Tela de sistema | `/admin/system` → `SystemSettingsForm` + `useSystemSettingsForm` → `PATCH /api/system` (`systemSettingsSchema`) | Toggles locais, um botão "Salvar" que grava tudo. A auditoria grava `summary` só com base em `publicAccessEnabled` ("Site liberado" / "Site em manutenção"). |
| Casca | `AppShell` (client) + `useCurrentUser()` (`UserProvider`, promise da sessão) | Tab bar fixa: Início, Peladas, Ranking, Perfil. No desktop, botão "Sair" (`logoutAction` → `/login`). No celular, o avatar abre a gaveta com dados do usuário e "Sair". `useCurrentUser()` já pode devolver `null`. |
| Página pública que já existe | `/game-days/[id]/stats` | Usa `getCurrentUser()` direto e funciona sem login, **mas** as fotos vêm de `/api/files/fotos/...`, que chama `requireUser`: para visitante a foto falha (401) e o `Avatar` cai nas iniciais. |
| Ficha do jogador | `PlayerChip` → `usePlayerModalProvider` → `GET /api/players/[id]` | `requireUser`. Devolve só dados públicos (sem e-mail e papel). |
| Ao vivo | `/game-days/[id]/live`, `GET /api/game-days/[id]/stream` (SSE, `getCurrentUser`) e `GET /api/game-days/[id]/live` (polling, `requireUser`) | Exige login. O SSE nem aplica a regra de manutenção. |
| Inscrição | `RegistrationPanel` + `useRegistrationPanel` → `POST /api/game-days/[id]/registrations` | O jogador escolhe PIX/no local, anexa comprovante (só sobe ao confirmar) e confirma. Exige perfil completo. |

### Regra entre as três chaves

"Site liberado" desligado (manutenção) **vence** "Site privado": em manutenção, visitante e jogador veem `/maintenance` e só o superadmin entra, como hoje, esteja o site privado ou não. "Inscrições abertas" continua valendo só para a inscrição; não interfere na navegação.

| Site liberado | Site privado | Visitante | Jogador logado |
| --- | --- | --- | --- |
| desligado | qualquer | `/maintenance` | `/maintenance` (superadmin entra) |
| ligado | ligado | `/login?proximo=...` em qualquer página (como hoje) | navega normalmente |
| ligado | desligado | navega pelas páginas de consulta (D2); ações levam ao login | navega normalmente |

No texto abaixo, "site aberto a visitantes" quer dizer: "Site liberado" ligado **e** "Site privado" desligado.

### Stack e padrões do projeto

Next.js 16 (App Router, `src/proxy.ts`), React 19, TypeScript, Prisma 7, PostgreSQL, Tailwind 4, lucide-react, zod, vitest. **Não adicione dependências.**

- **Componente + hook:** a lógica de estado de um componente fica num hook em `src/hooks/useNomeDoComponente.ts`.
- **Módulo puro + teste:** regra sem banco fica em `src/lib/*.ts`, testada em `tests/*.test.ts` (ex.: `classifyPath` e `safeNextPath` em `tests/auth-support.test.ts`).
- **Guardas:** a autoridade é sempre a guarda da página ou da rota (`src/lib/session.ts`); o proxy só decide roteamento. Não mude isso.
- **Route handlers:** `route(async () => { ... })` de `src/lib/http.ts`; erros com `unauthorized`, `forbidden`, `notFound`.
- **Migrations:** `prisma migrate dev --name ...` gera a pasta em `prisma/migrations/`; o nome segue o padrão das existentes.
- **Paleta:** `pitch` para ação, `amber` para alerta, `rose` para erro. Alvos de toque com pelo menos 44px (`touch-target` ou `size="lg"`).
- **Idioma:** textos de interface em português com acentos. Comentários de código em português **sem** acentos, no tom dos existentes. Comente só o que não é óbvio.

---

## 2. Decisões para o Gabriel

As recomendadas já estão marcadas. Cada decisão diz o que muda no código para o executor saber o que fazer com cada escolha.

### D1. Como o site começa depois do deploy?

- [ ] **A (recomendado):** com "Site privado" **ligado**. A coluna nova nasce `true` e nada muda até você desligar em `/admin/system`. O deploy é seguro e você decide quando abrir.
- [x] B: com "Site privado" **desligado** (`@default(false)`). O site abre para visitantes assim que a migration rodar.

### D2. Quais páginas o visitante pode ver?

- [x] **A (recomendado):** Início (`/`), Peladas (`/game-days`), página da pelada (`/game-days/[id]`), ao vivo (`/game-days/[id]/live`), Ranking (`/ranking`), estatísticas (`/game-days/[id]/stats`, já é pública) e a ficha do jogador (o modal que abre ao tocar num jogador). Tudo que é de consulta.
- [ ] B: só as peladas: `/game-days`, `/game-days/[id]`, ao vivo e estatísticas. Início, Ranking e ficha do jogador continuam pedindo login.

Em ambas, continuam exigindo login: `/profile`, `/onboarding`, `/players`, `/admin/*`, `/game-days/new`, e as páginas de organizador da pelada (`/panel`, `/teams`, `/edit`, `/settings`).

### D3. O que o visitante vê na página da pelada?

- [x] **A (recomendado):** o mesmo que um jogador que ainda não se inscreveu, **menos as estrelas** (avaliação do organizador) na lista "Quem vai" e nos times. Nome e foto aparecem, como já acontece na página pública de estatísticas. A chave PIX não aparece (ela só aparece no formulário de inscrição, que o visitante não abre, ver D4).
- [ ] B: exatamente o que um jogador vê, estrelas incluídas.
- [ ] C: sem nomes: o visitante vê data, local, preço e "14/20 inscritos", mas não a lista "Quem vai", os times nem as reservas.

Com A ou B, a foto de perfil (`/api/files/fotos/...`) passa a ser servida para visitantes quando o site está aberto a visitantes. Comprovantes (`/api/files/comprovantes/...`) continuam exigindo login sempre.

### D4. Como o visitante tenta se inscrever?

- [x] **A (recomendado):** no lugar do formulário de inscrição aparece um cartão "Sua inscrição" com o texto "Entre na sua conta para garantir sua vaga." e o botão **"Quero jogar"**. O botão leva a `/login?proximo=/game-days/{id}`. De volta à pelada, já logado, ele vê o formulário normal (forma de pagamento, comprovante) e confirma. Nada é enviado antes do login, então nenhum comprovante se perde.
- [ ] B: o visitante vê o formulário completo e só é mandado ao login ao tocar em "Confirmar inscrição". Parece mais direto, mas a forma de pagamento e o comprovante escolhidos se perdem no caminho (o arquivo não sobrevive à troca de página) e ele precisa refazer tudo.

Com a pelada lotada, com inscrições encerradas ou com "Inscrições abertas" desligada, o visitante vê o mesmo aviso que o jogador veria, sem o botão.

### D5. O que o visitante vê na tela inicial?

- [x] **A (recomendado):** "Salve, craque" no lugar do nome, o cartão "Próxima pelada" igual ao do jogador (sem o selo "Você está inscrito") e, no lugar de "Seus números", um cartão "Entre para acompanhar seus gols, assistências e peladas." com o botão "Entrar" (`/login`).
- [ ] B: `/` redireciona o visitante para `/game-days`.

### D6. Como fica a navegação para o visitante?

- [x] **A (recomendado):** a aba "Perfil" vira **"Entrar"** (ícone `LogIn`), apontando para `/login?proximo=<página atual>`. No desktop, o botão "Sair" vira "Entrar" com o mesmo destino. No celular, o avatar do topo vira um botão "Entrar" (sem gaveta). Os links extras de organizador não aparecem, como já acontece para jogador.
- [ ] B: a aba "Perfil" continua; tocar nela leva ao login (a guarda de `/profile` manda para `/login?proximo=/profile`). Só o "Sair" do desktop vira "Entrar".

### D7. Para onde vai quem sai da conta?

- [x] **A (recomendado):** com o site aberto a visitantes, "Sair" leva para `/` (a pessoa continua navegando como visitante). Com "Site privado" ligado, para `/login`, como hoje.
- [ ] B: sempre `/login`, como hoje.

### D8. Onde fica a regra "site privado = precisa de login"?

Decisão técnica; muda pouco para quem usa, mas define onde mora a regra.

- [x] **A (recomendado):** nas **guardas** (`src/lib/session.ts`). O proxy passa a tratar as páginas e APIs de consulta como "navegáveis" (deixa passar sem sessão, mas continua renovando a sessão de quem tem) e a guarda nova (`pageViewer`, `requireViewer`) lê `SystemSetting` e decide: "Site privado" desligado → segue como visitante; ligado → `/login?proximo=...` (ou 401). Sem consulta extra ao banco no proxy e sem cache para ficar velho: a chave vale na próxima requisição.
- [ ] B: no **proxy**, que leria `SystemSetting` com um cache em memória de 30s e redirecionaria antes da página. A guarda continua existindo. Mais rápido para o visitante no site privado, mas a chave demora até 30s para valer e o proxy passa a tocar no banco em toda navegação de visitante.

### D9. Buscadores (Google) podem indexar o site quando ele está aberto a visitantes?

- [ ] **A (recomendado):** não. O layout raiz ganha `robots: { index: false, follow: false }` e uma rota `src/app/robots.ts` com `Disallow: /`. O site fica aberto para quem tem o link (grupo do WhatsApp), mas nomes e fotos dos jogadores não aparecem em busca.
- [x] B: sim, sem nenhuma restrição.

---

## 3. O fluxo, passo a passo

### Visão geral (site liberado + site privado desligado)

```
Visitante abre o link da pelada (/game-days/abc)
  └─ proxy: rota "browsable", sem sessão → deixa passar               (D8)
       └─ pageViewer("/game-days/abc"): site aberto a visitantes → viewer = null  
            └─ página renderiza como visitante                          (D3)
                 └─ cartão "Sua inscrição" → botão "Quero jogar"         (D4)
                      └─ /login?proximo=/game-days/abc
                           ├─ entra com usuário/senha → loginAction → redirect(proximo)
                           ├─ entra com Google → state leva o proximo → callback → redirect(proximo)
                           │    └─ conta nova sem perfil → guarda manda para /onboarding?proximo=/game-days/abc
                           └─ "Criar conta" → /register?proximo=/game-days/abc
                                └─ registerAction → /onboarding?proximo=/game-days/abc
                                     └─ salvou o perfil → router.replace("/game-days/abc")
                                          └─ formulário de inscrição normal, já logado
```

### O retorno, em cada porta de entrada

| Entrada | Hoje | Depois |
| --- | --- | --- |
| Proxy barra página protegida | `/login?proximo=<caminho>` | igual |
| Guarda de página sem usuário (`pageUser` e derivadas) | `/login` (perde a origem) | `/login?proximo=<caminho>` |
| Guarda de página sem perfil | `/onboarding` | `/onboarding?proximo=<caminho>` |
| `/login` → link "Criar conta" | `/register` | `/register?proximo=...` |
| `/register` → link "Entrar" | `/login` | `/login?proximo=...` |
| `registerAction` | `/onboarding` | `/onboarding?proximo=...` (sem `proximo`: `/onboarding`) |
| Google em `/register` | `next="/onboarding"` | `next="/onboarding?proximo=..."` |
| Onboarding salvo | `/` | `safeNextPath(proximo)` |
| `/onboarding` aberto por quem já tem perfil | `/` | `safeNextPath(proximo)` |
| Já logado abre `/login?proximo=X` | proxy manda para `/` | proxy manda para `safeNextPath(X)` |
| API responde 401 numa ação do cliente | toast com "Faça login para continuar." | vai para `/login?proximo=<página atual>` |

`safeNextPath` continua sendo o único filtro: só caminho interno (`/...`, sem `//` nem `/\`). O `proximo` de `/onboarding` é sempre o destino final, nunca outro `/onboarding` nem uma rota `guest-only` (essas viram `/`).

### O que o visitante vê, página a página (D2 = A, D3 = A)

| Página | Visitante vê | Não vê |
| --- | --- | --- |
| `/` | "Salve, craque", próxima pelada, cartão "Entre para acompanhar..." (D5) | "Seus números", selo "Você está inscrito" |
| `/game-days` | lista de peladas | selo "Inscrito", botão "Nova" |
| `/game-days/[id]` | dados da pelada, cartão "Quero jogar" (D4), "Quem vai" e times sem estrelas, "Acompanhar ao vivo" quando `LIVE`, "Ver estatísticas" quando encerrada | estrelas, botões de organizador, "Compartilhar story" |
| `/game-days/[id]/live` | placar ao vivo (SSE) | — |
| `/ranking` | ranking (sem o movimento de MMR, como o jogador) | — |
| Ficha do jogador (modal) | a mesma ficha que o jogador vê | avaliação do organizador (já é só para organizador) |

---

## 4. Implementação

### Arquivos

| Arquivo | Novo? | O quê |
| --- | --- | --- |
| `prisma/schema.prisma` + `prisma/migrations/<data>_private_site/` | altera / novo | `SystemSetting.privateSiteEnabled Boolean @default(true)` (D1 = B: `false`) |
| `src/lib/auth/routes.ts` | altera | tipo de rota `browsable-page` / `browsable-api`; `loginHref`, `onboardingHref` |
| `tests/auth-support.test.ts` | altera | casos novos de `classifyPath`, `loginHref`, `onboardingHref` |
| `src/lib/site-access.ts` + `tests/site-access.test.ts` | novos | regra pura: `decideAccess(...)` (tabela da seção 1) |
| `src/lib/session.ts` | altera | `pageViewer`, `requireViewer`; `pageUser*` recebem o caminho de origem |
| `src/proxy.ts` | altera | deixa passar `browsable-*` sem sessão; `guest-only` logado respeita `proximo` |
| páginas de `src/app/(app)/` | altera | trocam a guarda e passam o caminho (ver Passo 4) |
| `src/app/api/players/[id]`, `game-days/[id]/live`, `game-days/[id]/stream`, `files/[...path]` | altera | `requireViewer` nas leituras de consulta |
| `src/actions/auth.ts` | altera | `registerAction` e `logoutAction` (D7) |
| `src/app/login/page.tsx`, `src/app/register/page.tsx`, `src/components/forms/RegisterForm.tsx` | altera | `proximo` nos links e no cadastro |
| `src/app/onboarding/page.tsx`, `src/components/forms/ProfileForm.tsx`, `src/hooks/useProfileForm.ts` | altera | volta para `proximo` |
| `src/hooks/useLoginRedirect.ts` | novo | `goToLogin()` no cliente (401 e botões) |
| `src/components/gameday/RegistrationPanel.tsx` + `src/hooks/useRegistrationPanel.ts` | altera | estado de visitante (D4) e 401 |
| `src/components/AppShell.tsx` + `src/hooks/useAppShell.ts` | altera | navegação de visitante (D6) |
| `src/components/admin/SystemSettingsForm.tsx`, `src/hooks/useSystemSettingsForm.ts`, `src/lib/validation.ts`, `src/app/api/system/route.ts`, `src/app/(app)/admin/system/page.tsx` | altera | chave "Site privado" |
| `src/app/layout.tsx` + `src/app/robots.ts` | altera / novo | só se D9 = A |
| `docs/arquitetura/jornada-autenticacao-ate-inscricao.md`, `docs/arquitetura/arquitetura-autenticacao-e-autorizacao.md` | altera | atualizar a descrição das rotas e do retorno |

### Passo 1. Coluna nova e regra pura

**Schema** (D1 = A):

```prisma
model SystemSetting {
  // ...
  // Ligado, so quem tem sessao acessa o site; desligado, visitante navega
  // pelas paginas de consulta. Manutencao (publicAccessEnabled) vence.
  privateSiteEnabled  Boolean  @default(true)
}
```

Gere a migration com `prisma migrate dev --name private_site`. Confira que o SQL é só um `ALTER TABLE ... ADD COLUMN ... DEFAULT true NOT NULL` (D1 = B: `DEFAULT false`).

**`src/lib/site-access.ts`** (puro, sem Prisma):

```ts
export type AccessSettings = { publicAccessEnabled: boolean; privateSiteEnabled: boolean };
export type Viewer = { role: "USER" | "ADMIN" | "SUPERADMIN" } | null;

export type AccessDecision = "allow" | "login" | "maintenance";

/** Tabela "Regra entre as tres chaves". Manutencao vence; superadmin sempre entra. */
export function decideAccess(viewer: Viewer, settings: AccessSettings): AccessDecision;
```

Regras, nesta ordem:

1. `viewer?.role === "SUPERADMIN"` → `allow`.
2. `!settings.publicAccessEnabled` → `maintenance`.
3. `viewer` → `allow`.
4. `!settings.privateSiteEnabled` → `allow`.
5. `login`.

Teste as 4 combinações das chaves × (visitante, USER, SUPERADMIN).

### Passo 2. Rotas e destinos (`src/lib/auth/routes.ts`)

Dois tipos novos:

```ts
// - browsable-page: abre sem sessao; a guarda (pageViewer) decide se o site e publico
// - browsable-api:  idem para leitura em /api (requireViewer)
export type RouteKind = "auth-endpoint" | "guest-only" | "public" | "browsable-page" | "browsable-api" | "protected-api" | "protected-page";
```

Com D2 = A:

```ts
const BROWSABLE_PAGES = [/^\/$/, /^\/game-days$/, /^\/game-days\/[^/]+$/, /^\/game-days\/[^/]+\/live$/, /^\/ranking$/];
const BROWSABLE_API = [/^\/api\/players\/[^/]+$/, /^\/api\/game-days\/[^/]+\/(live|stream)$/, /^\/api\/files\/fotos\/.+$/];
```

Com D2 = B, tire `/`, `/ranking` e `/api/players/[id]`.

Atenção:
- `/game-days/new` casa com `/^\/game-days\/[^/]+$/`. Teste antes desse padrão: `new` continua `protected-page`.
- As APIs navegáveis são classificadas pelo **caminho**, mas só o `GET` é de visitante. O `PATCH`/`DELETE` de `/api/players/[id]` (se houver) continuam com `requireAdmin` no handler; o proxy não precisa olhar o método, porque a guarda manda.
- `browsable-*` vem depois de `auth-endpoint`, `guest-only` e `public` e antes de `protected-*`.

Destinos:

```ts
/** /login com o retorno; "/" nao precisa de proximo. Sempre passa por safeNextPath. */
export function loginHref(next: string): string;
/** /onboarding com o retorno; ignora destino que seja o proprio /onboarding ou rota guest-only. */
export function onboardingHref(next: string): string;
/** Para o proximo do onboarding e do login: guest-only e /onboarding viram "/". */
export function safeFinalPath(value: unknown): string;
```

Use `URLSearchParams` para montar a query (o `proximo` pode ter `?` e `&`). Testes: `loginHref("/")` → `/login`; `loginHref("/game-days/abc")` → `/login?proximo=%2Fgame-days%2Fabc`; `loginHref("//evil.com")` → `/login`; `onboardingHref("/onboarding")` → `/onboarding`; `safeFinalPath("/login")` → `/`.

### Passo 3. Guardas (`src/lib/session.ts`)

```ts
/** Pagina de consulta: devolve o usuario, ou null se o visitante pode ver. */
export async function pageViewer(from: string): Promise<CurrentUser | null>;

/** API de consulta: idem, com 401/403 no lugar dos redirects. */
export async function requireViewer(): Promise<CurrentUser | null>;
```

`pageViewer(from)`:
1. `user = await getCurrentUser()`; `settings = await getSystemSettings()`.
2. `decideAccess(user, settings)`: `maintenance` → `redirect("/maintenance")`; `login` → `redirect(loginHref(from))`.
3. Usuário logado sem perfil → `redirect(onboardingHref(from))` (mesma regra de hoje: ninguém circula sem perfil).
4. Devolve `user` (ou `null`).

`requireViewer()`: mesma decisão; `login` → `unauthorized()`, `maintenance` → `forbidden("O site está em manutenção.")`. **Não** exige perfil (como `requireUser` hoje).

As guardas existentes ganham o caminho de origem, para o retorno funcionar em todas as páginas:

```ts
export async function pageUser(from = "/"): Promise<CurrentUser>;          // redirect(loginHref(from))
export async function pageUserWithProfile(from = "/"): Promise<CurrentUser>; // redirect(onboardingHref(from))
export async function pageAdmin(from = "/"): Promise<CurrentUser>;
export async function pageSuperadmin(from = "/"): Promise<CurrentUser>;
```

Use `decideAccess` dentro de `pageUser` também, para a regra ficar num lugar só. O comportamento de `pageAdmin`/`pageSuperadmin` para papel insuficiente (`redirect("/")`) não muda.

> Por que o caminho vai como argumento: um Server Component não sabe a própria URL. Cada página já tem os `params` e monta o caminho dela (`/game-days/${id}`). Querystring não é preservada pelas guardas (nenhuma página de consulta depende dela); o proxy continua preservando quando é ele quem barra.

### Passo 4. Páginas

| Página | Guarda nova | Ajustes para visitante (`user === null`) |
| --- | --- | --- |
| `(app)/page.tsx` | `pageViewer("/")` | D5. `myEvents`/`myGameDays` só rodam com usuário; o `include` de `registrations` só entra com usuário. |
| `(app)/game-days/page.tsx` | `pageViewer("/game-days")` | sem selo "Inscrito"; `registrations` só com usuário. |
| `(app)/game-days/[id]/page.tsx` | `pageViewer(\`/game-days/${id}\`)` (leia `params` antes) | `myStats`/`myRegistration` só com usuário; D3 (estrelas: `subtitle` sem `Stars`; nos times o `PlayerChip` já não mostra estrela); `RegistrationPanel` com `guest` (D4). |
| `(app)/game-days/[id]/live/page.tsx` | `pageViewer(\`/game-days/${id}/live\`)` | nada. |
| `(app)/ranking/page.tsx` | `pageViewer("/ranking")` | `showMmrDelta: isAdmin(user)` já trata `null`. |
| `(app)/profile/page.tsx` | `pageUserWithProfile("/profile")` | — |
| demais páginas com guarda | passam o próprio caminho | — |

Com D2 = B, `/` e `/ranking` ficam com `pageUserWithProfile(...)`.

`stats/page.tsx` não muda: continua pública mesmo com o site privado e em manutenção, como hoje. Se achar que deveria seguir a manutenção, registre no relatório.

### Passo 5. Proxy (`src/proxy.ts`)

- `browsable-page` e `browsable-api` se comportam como `public`: sem sessão, seguem; com refresh, renovam como em qualquer rota (o `canRenew` atual já cobre).
- `guest-only` com sessão em `GET`: redireciona para `safeFinalPath(req.nextUrl.searchParams.get("proximo"))` em vez de `/`.
- Atualize o comentário do topo (o proxy continua sem ler `SystemSetting` com D8 = A).

Com D8 = B: além disso, `browsable-page` sem sessão lê `privateSiteEnabled`/`publicAccessEnabled` por um cache em memória de 30s (`src/lib/site-access-cache.ts`, invalidado no `PATCH /api/system` do mesmo processo) e redireciona para `/login?proximo=...` quando o site é privado. A guarda do Passo 3 continua existindo.

### Passo 6. APIs de consulta

Troque `requireUser()` por `requireViewer()` em:

- `GET /api/players/[id]` (só com D2 = A);
- `GET /api/game-days/[id]/live`;
- `GET /api/game-days/[id]/stream`: hoje usa `getCurrentUser()` direto; com `requireViewer()` passa também a respeitar a manutenção. Como não está dentro de `route()`, trate o `HttpError` com `toErrorResponse`.
- `GET /api/files/[...path]`: o ramo `fotos` usa `requireViewer()` (com D3 = A ou B); todo o resto (comprovantes) continua com `requireUser()`. Para foto vista por visitante, `Cache-Control` continua `private` (a Cloudflare não deve guardar).

Com D3 = C, `/api/files/fotos` continua com `requireUser`.

Nenhuma API que grava muda: todas seguem com `requireUser`/`requireAdmin`.

### Passo 7. Login, cadastro e onboarding com retorno

- `/login`: o link "Criar conta" vira `` `/register${proximo ? `?proximo=${encodeURIComponent(proximo)}` : ""}` `` (ou um helper `withNext("/register", proximo)` em `routes.ts`).
- `/register`: lê `searchParams.proximo`; passa para `RegisterForm` (campo oculto `proximo`, igual ao `LoginForm`), para o `GoogleSignInButton` (`next={onboardingHref(proximo)}`) e para o link "Entrar".
- `registerAction`: `redirect(onboardingHref(safeFinalPath(formData.get("proximo"))))`.
- `/onboarding`: lê `searchParams.proximo`; quem já tem perfil vai para `safeFinalPath(proximo)`; passa `next` ao `ProfileForm`, que repassa a `useProfileForm`; ao salvar no modo onboarding, `router.replace(next)` e `router.refresh()`.
- `pageUser("/onboarding")` na própria página de onboarding: sem usuário, `loginHref` com o `/onboarding?proximo=...` completo.
- `logoutAction` (D7 = A): lê `getSystemSettings()`; `publicAccessEnabled && !privateSiteEnabled` → `redirect("/")`, senão `redirect("/login")`.

### Passo 8. Ações do visitante no cliente

**`src/hooks/useLoginRedirect.ts`:**

```ts
/** Leva ao login e volta para a pagina atual depois. */
export function useLoginRedirect(): { loginHref: string; goToLogin: () => void };
```

Usa `usePathname()` + `useSearchParams()` e `loginHref` do Passo 2. `useSearchParams` exige `<Suspense>` acima: confira onde o hook é usado.

**`RegistrationPanel` (D4 = A):** prop nova `guest: boolean`. Com `guest`, renderiza o cartão:

```
Sua inscrição
Entre na sua conta para garantir sua vaga.
[ Quero jogar ]        ← <Link href={loginHref}> com Button size="lg"
```

Respeite as mesmas condições que já escondem o formulário (`!open`, `full`, inscrições fechadas): nesses casos mostra só o aviso, sem botão.

**401 em qualquer ação:** em `useRegistrationPanel` (inscrever, cancelar, enviar comprovante), `response.status === 401` → `goToLogin()` em vez do toast. Aplique o mesmo nos hooks que um visitante consegue acionar (hoje, só esse); os de organizador não precisam.

### Passo 9. Navegação (`AppShell`, D6 = A)

`AppShell` já lê o usuário em pedaços com `<Suspense>`. Crie um componente `GuestAwareTab` (dentro de `AppShell.tsx`) para o último item da tab bar: com usuário, "Perfil" (`/profile`); sem, "Entrar" (`LogIn`, `loginHref` do `useLoginRedirect`). Fallback do `<Suspense>`: o item "Perfil" (mesmo tamanho, sem pular layout).

- Desktop: o `form` de logout vira um componente que suspende; sem usuário, `Link` "Entrar".
- Celular: sem usuário, o botão do avatar vira `Link` "Entrar" e a gaveta não abre.
- `MAIN_NAV` do desktop: "Perfil" segue a mesma regra.

Com D6 = B: só o botão do desktop muda; a tab "Perfil" fica, e a guarda de `/profile` cuida do resto.

### Passo 10. Chave "Site privado" em `/admin/system`

- `systemSettingsSchema`: `privateSiteEnabled: z.boolean()`.
- `SystemSettingsValues` e o `initial` da página: o campo novo.
- `SystemSettingsForm`, logo depois de "Site liberado":

  ```tsx
  <Toggle
    label="Site privado"
    description="Ligado, só quem tem conta e está logado acessa o site. Desligado, qualquer pessoa vê as peladas, o ranking e o ao vivo; para se inscrever, precisa entrar."
    checked={values.privateSiteEnabled}
    onChange={(checked) => set("privateSiteEnabled", checked)}
  />
  ```

  Com "Site liberado" desligado, mostre abaixo do toggle, em `amber`, "O site está em manutenção: ninguém navega até você liberar." (o toggle continua editável).
- `PATCH /api/system`: o `summary` da auditoria passa a listar o que mudou comparando `before` e `input`, ex.: "Site privado desligado", "Site em manutenção · Inscrições fechadas". Sem mudança: "Configuração salva sem alterações". Extraia a montagem para uma função pura em `src/lib/site-access.ts` (`settingsChangeSummary(before, after)`) e teste.
- Atualize o comentário do handler ("Liga e desliga o acesso publico..." já não descreve tudo).

### Passo 11. Buscadores (D9 = A)

- `src/app/layout.tsx`: `metadata.robots = { index: false, follow: false }`.
- `src/app/robots.ts`: `MetadataRoute.Robots` com `rules: { userAgent: "*", disallow: "/" }`.
- Confira que `/robots.txt` não cai no proxy como página protegida (o matcher atual pega tudo fora de `_next/`): adicione `robots.txt` à exclusão do matcher.

### Passo 12. Documentação

Atualize, sem reescrever: `docs/arquitetura/jornada-autenticacao-ate-inscricao.md` (o visitante e o retorno) e `docs/arquitetura/arquitetura-autenticacao-e-autorizacao.md` (os tipos de rota e as guardas novas).

---

## 5. Cenários BDD

```gherkin
Funcionalidade: Site privado e login sob demanda

  Contexto:
    Dado que "Site liberado" está ligado
    E existe a pelada "Pelada de quinta" com inscrições abertas e vagas

  Cenário: Site privado ligado continua como hoje
    Dado que "Site privado" está ligado
    E não estou logado
    Quando abro "/game-days/{id}"
    Então sou levado para "/login?proximo=/game-days/{id}"

  Cenário: Visitante abre a pelada pelo link
    Dado que "Site privado" está desligado
    E não estou logado
    Quando abro "/game-days/{id}"
    Então vejo "Pelada de quinta", a data, o local e o preço
    E vejo a lista "Quem vai" com nomes e fotos, sem estrelas
    E vejo o botão "Quero jogar"
    E não vejo os botões de organizador

  Cenário: Visitante tenta se inscrever e entra com a conta que já tem
    Dado que "Site privado" está desligado
    E não estou logado
    E estou em "/game-days/{id}"
    Quando toco em "Quero jogar"
    Então estou em "/login?proximo=/game-days/{id}"
    Quando entro com "jogadorteste1"
    Então volto para "/game-days/{id}"
    E vejo o formulário de inscrição com "PIX" e "No local"

  Cenário: Visitante cria a conta e volta para a pelada
    Dado que "Site privado" está desligado
    E estou em "/login?proximo=/game-days/{id}"
    Quando toco em "Criar conta"
    Então estou em "/register?proximo=/game-days/{id}"
    Quando crio a conta "novato"
    Então estou em "/onboarding" com o retorno para "/game-days/{id}"
    Quando salvo o meu perfil de jogador
    Então volto para "/game-days/{id}" já logado
    E vejo o formulário de inscrição

  Cenário: Conta nova pelo Google volta para a pelada
    Dado que "Site privado" está desligado
    E estou em "/login?proximo=/game-days/{id}"
    Quando entro com uma conta do Google que nunca usou o Voa Craque
    Então sou levado para "/onboarding" com o retorno para "/game-days/{id}"
    E depois de salvar o perfil volto para "/game-days/{id}"

  Cenário: Retorno também funciona com o site privado ligado
    Dado que "Site privado" está ligado
    E não estou logado
    Quando abro "/ranking"
    E entro com "jogadorteste1"
    Então estou em "/ranking"

  Cenário: Página que exige conta, com o site aberto a visitantes
    Dado que "Site privado" está desligado
    E não estou logado
    Quando abro "/profile"
    Então sou levado para "/login?proximo=/profile"

  Cenário: Página de organizador, com o site aberto a visitantes
    Dado que "Site privado" está desligado
    E não estou logado
    Quando abro "/game-days/{id}/panel"
    Então sou levado para "/login?proximo=/game-days/{id}/panel"

  Cenário: Manutenção vence o site aberto a visitantes
    Dado que "Site privado" está desligado
    E "Site liberado" está desligado
    E não estou logado
    Quando abro "/game-days/{id}"
    Então vejo a página de manutenção

  Cenário: Visitante acompanha o ao vivo
    Dado que "Site privado" está desligado
    E a pelada está ao vivo
    E não estou logado
    Quando abro "/game-days/{id}/live"
    Então vejo o placar
    E quando o organizador marca um gol no painel, o placar atualiza sozinho

  Cenário: Visitante vê a ficha de um jogador (D2 = A)
    Dado que "Site privado" está desligado
    E não estou logado
    Quando toco num jogador da lista "Quem vai"
    Então vejo a ficha dele com gols e assistências

  Cenário: Visitante não lê comprovantes
    Dado que "Site privado" está desligado
    E não estou logado
    Quando chamo "GET /api/files/comprovantes/{arquivo}"
    Então recebo 401

  Cenário: Visitante não grava nada pela API
    Dado que "Site privado" está desligado
    E não estou logado
    Quando chamo "POST /api/game-days/{id}/registrations"
    Então recebo 401

  Cenário: Navegação do visitante (D6 = A)
    Dado que "Site privado" está desligado
    E não estou logado
    E estou em "/ranking"
    Então a última aba da barra inferior é "Entrar"
    Quando toco em "Entrar"
    Então estou em "/login?proximo=/ranking"

  Cenário: Tela inicial do visitante (D5 = A)
    Dado que "Site privado" está desligado
    E não estou logado
    Quando abro "/"
    Então vejo "Salve, craque" e o cartão da próxima pelada
    E vejo "Entre para acompanhar seus gols, assistências e peladas."

  Cenário: Sair com o site aberto a visitantes (D7 = A)
    Dado que "Site privado" está desligado
    E estou logado
    Quando toco em "Sair"
    Então estou em "/" como visitante

  Cenário: Já logado abre o link de login com retorno
    Dado que estou logado
    Quando abro "/login?proximo=/game-days/{id}"
    Então sou levado para "/game-days/{id}"

  Cenário: Retorno para fora do site é ignorado
    Quando abro "/login?proximo=//exemplo.com"
    E entro com "jogadorteste1"
    Então estou em "/"

  Cenário: Desligar o site privado em /admin/system
    Dado que estou logado como superadmin
    E "Site privado" está ligado
    Quando abro "/admin/system"
    E desligo "Site privado" e toco em "Salvar"
    Então vejo o toast "Configuração salva."
    E numa janela anônima "/game-days/{id}" abre sem login
    E em "/admin/audit" aparece "Configuração do sistema alterada" com "Site privado desligado"

  Cenário: Jogador comum não muda a chave
    Dado que estou logado como "jogadorteste1"
    Quando chamo "PATCH /api/system" com "privateSiteEnabled" falso
    Então recebo 403

  Cenário: Buscadores (D9 = A)
    Quando abro "/robots.txt"
    Então vejo "Disallow: /"
```

---

## 6. Ordem de execução e commits

Trabalhe numa branch nova a partir do `main` atualizado: `feat/site-publico`.

| # | Etapa | Commit sugerido |
| --- | --- | --- |
| 1 | Passo 1 (schema, migration, `site-access`) | `feat(system): chave de site publico` e `test(system): regra de acesso do site` |
| 2 | Passos 2, 3 e 5 (rotas, guardas, proxy) + testes | `feat(auth): rotas navegaveis por visitante` |
| 3 | Passo 7 (retorno no cadastro e no onboarding) | `feat(auth): voltar a pagina de origem depois do cadastro` |
| 4 | Passos 4 e 6 (páginas e APIs de consulta) | `feat(gameday): paginas de consulta para visitante` |
| 5 | Passos 8 e 9 (inscrição e navegação do visitante) | `feat(gameday): inscricao leva ao login` |
| 6 | Passo 10 (`/admin/system`) | `feat(system): alternar site publico no painel` |
| 7 | Passo 11, só se D9 = A | `feat(seo): bloquear indexacao` |
| 8 | Passo 12 | `docs(auth): visitante e retorno depois do login` |

Commits pequenos, mensagens em português sem acentos no estilo do histórico. **Não faça push nem abra PR**; o Gabriel revisa antes. **Não commite este plano** nem nada fora do escopo; use `git add` com caminhos explícitos. A árvore está com muitos arquivos modificados que não são desta tarefa (ver "Ambiente local" abaixo): confira `git diff --ignore-cr-at-eol` antes de concluir que um arquivo mudou de verdade.

---

## 7. Verificação

Ao final de cada etapa:

1. `npm run typecheck` sem erros.
2. `npm test` passando (incluindo `tests/site-access.test.ts` e os casos novos de `tests/auth-support.test.ts`).
3. No navegador, percorra os cenários BDD. Teste em largura de celular (375px). Para os cenários de visitante, use uma aba sem cookies (apague `voacraque_*` ou use outra aba do navegador embutido depois de sair). Tire screenshots dos estados principais e salve em `docs/verificacoes/site-publico/` (ex.: `visitante-pelada.png`, `visitante-quero-jogar.png`, `login-com-retorno.png`, `onboarding-retorno.png`, `visitante-tab-entrar.png`, `admin-site-publico.png`, `manutencao-vence.png`).

Ambiente local (Linux), coisas que já custaram tempo:

- A árvore está com CRLF e o repositório guarda LF: ~270 arquivos aparecem modificados sem mudança real. Normalize só os arquivos que você editar e commitar (`sed -i 's/\r$//' arquivo`); não converta em massa.
- Não há identidade git configurada: commite com `GIT_AUTHOR_NAME`/`GIT_AUTHOR_EMAIL` e `GIT_COMMITTER_*` do autor do histórico, sem gravar `git config`.
- O `.env.local` aponta `DATABASE_URL` para a porta 5433, onde nada escuta. Suba o banco com `docker compose -f docker-compose.dev.yml up -d db` (porta 5432) e rode o servidor com o `DATABASE_URL` do `.env`.
- O `.env` tem `STORAGE_DRIVER=s3` com bucket real. Rode o servidor com `STORAGE_DRIVER=local UPLOAD_DIR=./uploads MAIL_DRIVER=console`.
- A migration nova: `npx prisma migrate dev --name private_site` com o `DATABASE_URL` do banco de dev.
- Logins de teste: `adminteste` / `adminteste` (organizador), `jogadorteste1..19` / `Senhapadraoteste`. O superadmin vem de `SUPERADMIN_USERNAME` no seed.
- Para o cenário de conta nova, crie um usuário descartável (ex.: `novato1`) e anote no relatório. O cenário do Google só dá para testar se `GOOGLE_CLIENT_ID` estiver configurado no `.env`; se não estiver, diga isso no relatório e cubra a lógica pelo teste de `onboardingHref`.
- Antes de testes que gravam dados, faça um backup: `docker exec <container do banco> pg_dump -U voacraque -d voacraque --clean --if-exists` para um arquivo temporário. Restaure só o que mudou.

---

## 8. Fora do escopo

Anote no relatório se achar que algum destes merece uma tarefa própria, mas não implemente:

- Inscrever automaticamente depois do login (o jogador ainda escolhe a forma de pagamento).
- Guardar a forma de pagamento ou o comprovante escolhidos antes do login (D4 = B não guarda).
- Preview de link (Open Graph com imagem da pelada) para o WhatsApp.
- Página pública por jogador (`/players/[id]`) fora do modal.
- Deixar `/game-days/[id]/stats` sujeita à manutenção ou à chave nova (continua como está).
- Limitar visitantes por taxa (rate limit nas APIs de consulta).
- Mudar o que o jogador logado vê.

---

## 9. Relatório final

Ao terminar, entregue ao Gabriel:

1. Quais decisões da seção 2 foram seguidas (e, se alguma não pôde ser, por quê).
2. Lista de commits.
3. Cenários BDD verificados no navegador, com os screenshots, e qualquer cenário que não passou, com o motivo.
4. Decisões de implementação tomadas por conta própria.
5. Limitações conhecidas.
6. Sugestões de próximas tarefas.
