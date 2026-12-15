# Plano: goleiro fixo na trave (e troca de goleiro no modal de substituição)

> **Para o Gabriel:** leia a seção [Decisões](#2-decisões-para-o-gabriel). As opções recomendadas já vêm marcadas com `[x]`. Para escolher outra, mova o `x`. Se quiser algo diferente de todas, escreva embaixo da decisão. Os cenários BDD mostram como a funcionalidade vai se comportar na prática; se algum não bater com o que você imaginou, corrija o cenário, porque ele vira o critério de aceite.
>
> **Para o Sonnet (executor):** este documento é a especificação. Siga as opções marcadas com `[x]` na seção 2. Os cenários BDD são critérios de aceite: cada um precisa ser verdadeiro ao final. Se o código contradisser alguma premissa daqui, pare e pergunte antes de seguir por outro caminho. Detalhes de implementação que o documento não cobre, decida, siga e registre no relatório final.

---

## Sumário

1. [Contexto, problema e como o sistema funciona hoje](#1-contexto-problema-e-como-o-sistema-funciona-hoje)
2. [Decisões para o Gabriel](#2-decisões-para-o-gabriel)
3. [O fluxo, passo a passo](#3-o-fluxo-passo-a-passo)
4. [Modelo de dados](#4-modelo-de-dados)
5. [Implementação](#5-implementação)
6. [Cenários BDD](#6-cenários-bdd)
7. [Ordem de execução e commits](#7-ordem-de-execução-e-commits)
8. [Verificação](#8-verificação)
9. [Riscos, pontos de atenção e conversa com outros planos](#9-riscos-pontos-de-atenção-e-conversa-com-outros-planos)
10. [Fora do escopo](#10-fora-do-escopo)
11. [Relatório final](#11-relatório-final)

---

## 1. Contexto, problema e como o sistema funciona hoje

### Como a pelada funciona de verdade

A quadra tem duas traves: a **esquerda** e a **direita**. O Time A entra na trave esquerda, o Time B na direita. Um goleiro fica na trave esquerda a noite inteira e outro na trave direita. **Os times rodam, os goleiros não.** Quem vence continua na trave dele, quem perde sai e entra o próximo da fila — na trave que vagou. O goleiro joga todas as partidas, cada uma com um time diferente na frente dele.

### O problema

O sistema modela o goleiro como um jogador do time (`TeamPlayer.isKeeper`). Disso vem tudo que está errado:

- o sorteio tenta **espalhar um goleiro por time** (`balanceTeams`), então uma pelada com 2 goleiros e 4 times deixa 2 times sem goleiro;
- o goleiro **entra na fila com o time dele**: ele joga uma partida, perde e fica duas partidas de fora, o contrário do que acontece na quadra;
- as estatísticas dele saem só das partidas do time dele, quando na verdade ele jogou todas;
- não existe lugar nenhum para dizer "este goleiro é da trave esquerda";
- na troca de time em quadra o goleiro aparece na lista como um jogador qualquer, e a troca "até o fim da pelada" (que mexe no elenco) não tem o que fazer com ele.

### A solução

O goleiro fixo passa a ser da **pelada e da trave**, não de um time: duas vagas por pelada, `Trave esquerda` e `Trave direita`. Quem ocupa a vaga sai do sorteio, não entra em nenhum time, não entra na fila e é escalado em **toda** partida pelo time que estiver na trave dele. No painel ao vivo ele aparece no cartão do time que está jogando na frente dele, e pode ser substituído pelo mesmo modal de substituição de hoje — só nesta partida ou virando o goleiro fixo da trave até o fim da pelada.

Pelada sem goleiro fixo continua funcionando exatamente como hoje: as duas vagas ficam vazias e o goleiro volta a sair no sorteio.

### Como funciona hoje (premissas confirmadas no código)

| Tema | Onde | O que acontece |
| --- | --- | --- |
| Goleiro no elenco | `TeamPlayer.isKeeper` (`prisma/schema.prisma`) | Marca quem é goleiro **dentro de um time** da pelada. Vem de `PlayerProfile.position == GOALKEEPER` no sorteio. |
| Sorteio | `balanceTeams` (`src/lib/team-balancer.ts`) | Passo 1: embaralha os goleiros e põe **um por time**; sobrando goleiro, ele vira jogador de linha. Passo 2: distribui o resto por faixas de força. Passo 3: refina por trocas de pares, e **goleiro só troca com goleiro**. `drawTeams` (`src/services/teams.ts`) grava times de `gameDay.teamSize` jogadores, o resto vira `GameDayReserve`, e chama `ensureOpeningMatch`. |
| Montagem manual | `setTeamsManually` (`src/services/teams.ts`) + `useTeamBuilder` | Recusa time com mais de `teamSize` jogadores. Quem não está em time nenhum vira reserva. |
| Times travados | `assertTeamsEditable` | Dá para sortear de novo até a primeira partida sair de `SCHEDULED`. `clearTeams` apaga partidas, reservas e times. |
| Fila e lados | `rotateQueue` (`src/lib/match-engine.ts`) | Quem vence fica, quem perde vai para o fim da fila, e **o vencedor vira sempre o mandante (`nextHomeTeamId`)**. No empate os dois saem e entram os dois próximos. Os campos `staying`/`leaving` só são usados nos testes. |
| Primeira partida | `ensureOpeningMatch` (`src/services/match.ts`) | Times em ordem alfabética: o A é mandante, o B é visitante, o resto vai para a fila. |
| Escalação da partida | `createMatch` (`src/services/match.ts`) | Copia o elenco fixo dos dois times para `MatchPlayer` (com `isKeeper`, `starter: true`, `onCourt: true`). O mandante entra primeiro na lista, para o índice único `(partida, jogador)` não derrubar a criação se um dado antigo repetir alguém. |
| Quem está em quadra | `MatchPlayer` | É daqui que saem a lista do painel, a validação de gol, as estatísticas e o ranking. Quem sai continua na tabela com `onCourt: false`. |
| Substituição | `src/lib/substitution.ts` (puro) + `recordSubstitution` (`src/services/match.ts`) | `buildBench` monta o banco (quem saiu desta partida, times da fila na ordem e reservas); `evaluateSubstitution` valida; `planLineupChange` desativa quem sai e **quem entra herda o `isKeeper` da vaga**; com `permanent`, `swapRoster` troca os dois de lugar no elenco fixo e `rosterBefore` guarda o estado anterior para o desfazer. |
| Desfazer troca | `planUndo` + `restoreRoster` | Só a troca mais recente, e só se quem entrou não tem gol nem assistência depois dela. |
| Trava de concorrência | `withLock(\`clock:${gameDayId}\`)` (`src/lib/realtime.ts`) | Serializa partida, substituição e inscrição pelo organizador. |
| Painel e tela ao vivo | `buildLiveSnapshot` (`src/services/live.ts`) | `LiveTeam.players` vem da **escalação da partida** (não do elenco), já ordenado com o goleiro primeiro; `LiveTeam.roster` são os ids do `TeamPlayer`. O snapshot vai pelo SSE a cada lance. |
| Estatística e ranking | `buildGameDayStats`, `buildRanking` | Partidas jogadas, vitórias e derrotas saem de `MatchPlayer` cruzado com `Match.result` e `homeTeamId`. **Quem tem linha na escalação pontua**, tenha começado ou entrado depois. |
| Encerrar / restaurar pelada | `finishGameDay`, `restoreGameDay` (`src/services/gameday.ts`) | Encerrar fecha a partida aberta, apaga as agendadas e zera a fila. Restaurar (só em `TEAMS_SET`, sem partida iniciada) apaga partidas, reservas e times, e volta para `OPEN`. |

### Stack e padrões do projeto

Next.js 16 (App Router), React 19, TypeScript, Prisma 7, PostgreSQL, Tailwind 4, lucide-react, zod, vitest. **Não adicione dependências.**

- **Módulo puro + teste:** regra de negócio sem banco fica em `src/lib/*.ts`, testada em `tests/*.test.ts` com vitest (ex.: `substitution.ts`, `match-engine.ts`, `team-balancer.ts`). Módulos puros **não importam Prisma**; usam tipos literais próprios (`"LEFT" | "RIGHT"`) em vez dos enums gerados.
- **Serviços:** acesso a banco com regra de negócio em `src/services/*.ts`; o route handler valida a entrada, chama o serviço e devolve.
- **Route handlers:** `route(async () => { await requireAdmin(); ... })` de `src/lib/http.ts` e `src/lib/session.ts`. Erros com `badRequest`, `conflict`, `notFound`.
- **Componente + hook:** o estado de um componente fica num hook em `src/hooks/useNomeDoComponente.ts`.
- **Modais:** `Modal` de `src/components/ui`, exceto o de substituição, que é uma placa própria (`fixed`) de propósito.
- **Toast:** `useToast().show({ message, tone, actionLabel, onAction })`.
- **Paleta:** `pitch` para ação/sucesso, `amber` para alerta, `rose` para erro.
- **Toque:** todo alvo com pelo menos 44px (`touch-target` ou `size="lg"`).
- **Idioma:** textos de interface em português com acentos. Comentários de código em português **sem** acentos, no tom dos existentes. Comente só o que não é óbvio.
- **Migrations:** escritas à mão em `prisma/migrations/<timestamp>_<nome>/migration.sql`, com comentário explicando o porquê e `CHECK` para as regras que couberem no banco (veja `20261002000000_match_lineups`).

---

## 2. Decisões para o Gabriel

### D1. Onde o goleiro fixo mora no modelo?

- [x] **A (recomendado):** tabela nova `GameDayKeeper { gameDayId, userId, side }`, uma linha por trave. O goleiro **não entra em nenhum `Team`** e é escalado em `MatchPlayer` de toda partida, pelo time que estiver na trave dele.
- [ ] B: continua em `TeamPlayer` e a pelada ganha dois campos apontando os goleiros; na criação da partida o sistema força quem vai para o gol. Mais remendo: o goleiro continuaria no elenco de um time que roda, apareceria na fila, contaria no `teamSize` e apareceria no cartão de um time só.

### D2. `HOME`/`AWAY` passam a significar trave esquerda e trave direita?

- [x] **A (recomendado):** sim. `rotateQueue` passa a **manter o lado de quem fica**: o vencedor continua no lado dele (mandante segue mandante, visitante segue visitante) e o desafiante assume o lado do perdedor. Assim `HOME` ≡ trave esquerda e `AWAY` ≡ trave direita, sem coluna nova, e o goleiro da trave sai do próprio lado da partida. De graça, corrige um detalhe que hoje incomoda: quando o visitante vence, ele troca de lado no placar sem motivo nenhum.
- [ ] B: coluna nova na partida dizendo qual time está na esquerda, mantendo `rotateQueue` como está. Mais estado para manter em sincronia, e o placar continua trocando os times de lado.

### D3. Quantos goleiros fixos por pelada?

- [x] **A (recomendado):** zero ou dois. Com dois, a pelada roda em modo goleiro fixo; com nenhum, tudo funciona como hoje. Salvar só um lado é recusado ("Escolha os dois goleiros ou nenhum."). Se um dos goleiros de sempre não aparecer, o organizador põe outro na vaga.
- [ ] B: pode fixar um lado só e deixar o outro rodando com os times. O sorteio precisa distribuir um goleiro só para o lado livre e a escalação mistura as duas regras; bem mais código para um caso raro.

### D4. O que o `teamSize` da pelada passa a significar?

- [x] **A (recomendado):** continua sendo **jogadores em quadra por time, contando o goleiro**. Com goleiros fixos, o sorteio monta times de `teamSize - 1` jogadores de linha e o goleiro da trave completa os `teamSize` em quadra. O montador passa a mostrar "4 times de 4 + goleiro fixo".
- [ ] B: `teamSize` passa a contar só a linha e o organizador reduz na mão. Muda o sentido de um campo já usado em pelada antiga e, se ele esquecer, a partida sai com um jogador a mais em quadra.

### D5. Onde o organizador escolhe os goleiros fixos?

- [x] **A (recomendado):** na página **Times** (`/game-days/[id]/teams`), num cartão "Goleiros fixos" acima do sorteio, com duas vagas ("Trave esquerda" e "Trave direita"). A lista mostra os inscritos, com quem tem posição Goleiro no perfil em cima. Escolher ali já tira o jogador do sorteio e do seletor de times.
- [ ] B: em Configurações da pelada (`/game-days/[id]/settings`). Fica longe do sorteio, que é justamente onde a escolha importa.

### D6. Mudar a dupla depois dos times montados?

- [x] **A (recomendado):** pode, e **desmonta os times**: mesma regra de "Refazer times" (apaga times, reservas e partidas agendadas), com confirmação no modal ("Isso desfaz os times; você vai precisar sortear de novo."). O tamanho dos times depende de quem é goleiro, então sortear de novo é o certo. Depois que a primeira partida começa, o cartão trava e a dupla só muda por substituição no painel ao vivo.
- [ ] B: mudar a dupla mantém os times; se o goleiro escolhido estiver num time, ele só sai do time e o time fica com uma vaga a menos até o organizador sortear de novo.

Nas duas opções: **sortear de novo não apaga a dupla** e **restaurar a pelada para "Inscrições abertas" também não** — os goleiros são da pelada, não dos times.

### D7. Como a troca de goleiro aparece no modal de substituição?

- [x] **A (recomendado):** no mesmo modal de hoje, com o gol separado. A seção "Sai" ganha dois grupos, **"Gol"** (o goleiro em quadra por aquele time) e **"Linha"**. Escolhido o goleiro, o rótulo de "Entra" passa a "Quem entra vai para o gol", os candidatos com posição Goleiro aparecem primeiro em cada grupo e as duas opções de duração passam a ler "Só nesta partida" e "Goleiro fixo até o fim da pelada".
- [ ] B: um botão "Trocar goleiro" no cartão do time, abrindo um modal próprio. Duas telas para uma coisa que é a mesma.
- [ ] C: deixa como está (o goleiro aparece na lista "Sai" sem destaque e a troca permanente não mexe no goleiro fixo). Não atende o pedido.

### D8. Na troca "goleiro fixo até o fim da pelada", para onde vai quem sai?

- [x] **A (recomendado):** troca de lugar, igual à troca permanente de linha de hoje. Quem entra vira o goleiro fixo da trave; quem sai do gol vai para a **vaga de onde o outro veio** — o time dele, como jogador de linha, ou as reservas, se o outro era reserva.
- [ ] B: quem sai do gol vai sempre para as reservas, mesmo quando quem entrou veio de um time (o time fica com um jogador a menos a noite inteira).

### D9. Quem pode ir para o gol numa substituição?

- [x] **A (recomendado):** qualquer um do banco (reserva, jogador de time da fila ou quem já saiu desta partida). É o que acontece na quadra quando o goleiro se machuca ou cansa. Quem tem posição Goleiro no perfil aparece primeiro na lista, com o selo "Goleiro".
- [ ] B: só quem tem posição Goleiro no perfil. Trava o organizador numa noite com dois goleiros e nenhum terceiro.

### D10. O goleiro fixo entra na escalação de toda partida?

- [x] **A (recomendado):** sim. Ele ganha linha em `MatchPlayer` em cada partida, pelo time que estava na trave dele. Com isso ele passa a contar em partidas jogadas, vitórias, derrotas, estatística da pelada e ranking **sem mudar nada** no `gameday-stats` nem no `ranking`, que já leem a escalação. É o coração de "incluir melhor os goleiros no sistema".
- [ ] B: o goleiro fica só como enfeite na tela, sem linha na escalação. Não apareceria no ranking nem nas estatísticas e o gol dele não poderia ser registrado.

### D11. Mostrar a trave na interface?

- [x] **A (recomendado):** no cartão do time (painel e tela ao vivo) o goleiro aparece em cima com "Gol · esquerda" / "Gol · direita", e a página da pelada ganha um cartão "Goleiros" com as duas vagas. O placar fica como está.
- [ ] B: também no placar, com `⬅`/`➡` ao lado do nome de cada time.
- [ ] C: nada de trave na tela; o goleiro continua aparecendo só como "Goleiro".

---

## 3. O fluxo, passo a passo

### Visão geral

```
Antes da pelada — página Times (/game-days/{id}/teams)
  └─ cartão "Goleiros fixos"                                   (D5)
       ├─ vaga "Trave esquerda"  → escolhe entre os inscritos
       ├─ vaga "Trave direita"   → escolhe entre os inscritos
       └─ "Salvar goleiros"      PUT /api/game-days/{id}/keepers
            ├─ sem time montado  → só grava
            └─ com time montado  → confirma, apaga times/reservas/partidas  (D6)
  └─ "Sortear times"
       └─ os dois goleiros ficam de fora do sorteio;
          cada time sai com teamSize - 1 jogadores de linha            (D4)
       └─ ensureOpeningMatch: A na trave esquerda, B na direita
            └─ createMatch escala os dois goleiros fixos               (D10)

Durante a pelada — painel ao vivo (/game-days/{id}/panel)
  ├─ cartão do Time A (esquerda): goleiro da esquerda no topo          (D11)
  ├─ cartão do Time B (direita):  goleiro da direita no topo
  ├─ "Substituição" no cartão do time
  │    └─ modal: "Sai" com os grupos Gol e Linha                       (D7)
  │         ├─ sai jogador de linha  → igual a hoje
  │         └─ sai o goleiro
  │              ├─ "Só nesta partida"             → vale até o fim desta partida
  │              │    └─ na próxima, o goleiro fixo volta ao gol       (D10)
  │              └─ "Goleiro fixo até o fim da pelada"
  │                   └─ muda GameDayKeeper e troca os dois de lugar   (D8)
  └─ fim da partida: rotateQueue mantém o lado de quem ficou           (D2)
       └─ a próxima partida já nasce com os dois goleiros escalados
```

### A rotação, com as traves fixas (D2 = A)

Quatro times (A, B, C, D), goleiro **G1** na esquerda e **G2** na direita:

| Partida | Trave esquerda (`HOME`) | Trave direita (`AWAY`) | Fila | Resultado |
| --- | --- | --- | --- | --- |
| 1 | A + G1 | B + G2 | C, D | A vence |
| 2 | A + G1 | C + G2 | D, B | C vence |
| 3 | D + G1 | C + G2 | B, A | empate |
| 4 | B + G1 | A + G2 | C, D | — |

Na partida 3, hoje o sistema traria `C` para a esquerda só porque ele venceu; com D2 = A, o C continua na trave dele e o D entra na que vagou — como acontece na quadra. G1 e G2 nunca mudam de lado, e cada um joga as quatro partidas (com times diferentes).

### O que acontece em cada fase

| Fase da pelada | Cartão "Goleiros fixos" | Observação |
| --- | --- | --- |
| `OPEN` | editável | escolha natural: definir a dupla antes de sortear |
| `TEAMS_SET`, nenhuma partida iniciada | editável, com aviso de que desmonta os times (D6) | depois é só sortear de novo |
| `TEAMS_SET`/`LIVE` com partida iniciada | travado, com a dupla visível e o texto "A pelada começou. Troque o goleiro pelo modal de substituição." | a troca passa a ser um lance da partida |
| `FINISHED` | só leitura | histórico |

### O que o goleiro vê

Na página da pelada ele aparece no cartão "Goleiros" (não em nenhum time) com a trave dele. No fim da pelada, as estatísticas dele mostram todas as partidas jogadas, com vitórias e derrotas dos times pelos quais ele defendeu — e o ranking passa a contar essas partidas (D10).

---

## 4. Modelo de dados

### `prisma/schema.prisma`

```prisma
enum GoalSide {
  LEFT
  RIGHT
}

// Goleiro fixo de uma trave. Ele nao entra em nenhum Team: e escalado em toda
// partida (MatchPlayer) pelo time que estiver na trave dele. Pelada sem linha
// aqui roda como antes, com o goleiro saindo no sorteio.
model GameDayKeeper {
  id        String   @id @default(cuid())
  gameDayId String
  userId    String
  side      GoalSide
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  gameDay GameDay @relation(fields: [gameDayId], references: [id], onDelete: Cascade)
  user    User    @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([gameDayId, side])
  @@unique([gameDayId, userId])
}
```

Relações novas: `GameDay.keepers GameDayKeeper[]` e `User.keeperSides GameDayKeeper[]`.

Em `MatchSubstitution`, uma coluna nova:

```prisma
  // Trave cujo goleiro mudou, quando a troca foi no gol. Nulo na troca de linha.
  keeperSide GoalSide?
```

### Migration

`prisma/migrations/20261016000000_gameday_keepers/migration.sql`:

- `CREATE TYPE "GoalSide" AS ENUM ('LEFT', 'RIGHT');`
- `CREATE TABLE "GameDayKeeper"` com os dois índices únicos e as FKs (`gameDayId` e `userId` com `ON DELETE CASCADE`);
- `ALTER TABLE "MatchSubstitution" ADD COLUMN "keeperSide" "GoalSide";`
- **Nada de backfill:** pelada que já existe nasce sem goleiro fixo e continua se comportando como hoje. Deixe isso escrito no comentário do arquivo.

### O que **não** muda no banco

`TeamPlayer.isKeeper` e `MatchPlayer.isKeeper` ficam como estão: o primeiro continua servindo à pelada sem goleiro fixo, o segundo continua dizendo quem estava no gol naquela partida (e é ele que o painel lê).

---

## 5. Implementação

### Arquivos

| Arquivo | Novo? | O quê |
| --- | --- | --- |
| `prisma/schema.prisma` | altera | `GoalSide`, `GameDayKeeper`, `MatchSubstitution.keeperSide`, relações |
| `prisma/migrations/20261016000000_gameday_keepers/migration.sql` | novo | SQL da seção 4 |
| `src/lib/keepers.ts` | novo | regras puras das traves |
| `tests/keepers.test.ts` | novo | testes do módulo |
| `src/lib/match-engine.ts` | altera | `rotateQueue` mantém o lado de quem fica (D2) |
| `tests/match-engine.test.ts` | altera | cenários de rotação por lado |
| `src/lib/team-balancer.ts` | altera | opção `spreadKeepers` |
| `tests/team-balancer.test.ts` | altera | sorteio sem vaga de goleiro |
| `src/lib/substitution.ts` | altera | troca de goleiro: tipo, plano, `swapKeeper`, bloqueios |
| `tests/substitution.test.ts` | altera | cenários de troca no gol |
| `src/lib/validation.ts` | altera | `gameDayKeepersSchema` |
| `src/lib/labels.ts` | altera | `GOAL_SIDE_LABEL` e `GOAL_SIDE_SHORT` |
| `src/lib/audit-actions.ts` | altera | `GAMEDAY_KEEPERS_SET`, `MATCH_KEEPER_CHANGED`, entidade `GameDayKeeper` |
| `src/services/keepers.ts` | novo | `loadKeepers`, `setGameDayKeepers` |
| `src/app/api/game-days/[id]/keepers/route.ts` | novo | `PUT` |
| `src/services/teams.ts` | altera | pool sem os goleiros, times de `teamSize - 1`, `clearTeams` preserva a dupla |
| `src/services/match.ts` | altera | `createMatch` escala os goleiros; troca de goleiro; desfazer |
| `src/services/live.ts` | altera | `keepers` no snapshot, `isKeeper` em quadra, posição no banco |
| `src/components/gameday/KeeperPicker.tsx` + `src/hooks/useKeeperPicker.ts` | novos | cartão "Goleiros fixos" |
| `src/app/(app)/game-days/[id]/teams/page.tsx` | altera | renderiza o cartão e passa o tamanho da linha |
| `src/components/gameday/TeamBuilder.tsx` + `src/hooks/useTeamBuilder.ts` | altera | contas com `teamSize - 1` |
| `src/components/live/SubstitutionModal.tsx` | altera | grupos "Gol" e "Linha", textos do modo (D7) |
| `src/components/live/LivePanel.tsx` | altera | selo da trave no cartão do time, passa `keepers` ao modal |
| `src/components/live/LiveBoard.tsx` | altera | selo da trave |
| `src/components/live/MatchFeed.tsx` | altera | lance de troca de goleiro |
| `src/app/(app)/game-days/[id]/page.tsx` | altera | cartão "Goleiros" |
| `prisma/seed-pelada-teste.ts` | altera | dois inscritos com posição Goleiro, para testar |

### Passo 1. Regras puras (`src/lib/keepers.ts`)

```ts
export type GoalSide = "LEFT" | "RIGHT";

export type FixedKeeper = { side: GoalSide; userId: string };

/** HOME e a trave esquerda, AWAY a direita (ver a decisao D2 do plano). */
export function sideOfMatch(side: "HOME" | "AWAY"): GoalSide;

/** Lado da partida em que este time esta jogando. */
export function sideOfTeam(match: { homeTeamId: string; awayTeamId: string }, teamId: string): GoalSide | null;

export function keeperOfSide(keepers: FixedKeeper[], side: GoalSide): string | null;

/** Goleiro fixo que joga por este time nesta partida, ou null. */
export function keeperOfTeam(
  match: { homeTeamId: string; awayTeamId: string },
  keepers: FixedKeeper[],
  teamId: string,
): string | null;

/** Linhas de goleiro que entram na escalacao de uma partida nova. */
export function keeperLineupRows(params: {
  homeTeamId: string;
  awayTeamId: string;
  keepers: FixedKeeper[];
}): { teamId: string; userId: string }[];

/** Jogadores de linha por time: o goleiro fixo completa os teamSize em quadra. */
export function outfieldSize(teamSize: number, keeperCount: number): number;

export type KeeperPairCheck = { ok: true; keepers: FixedKeeper[] } | { ok: false; error: string };

/** Valida a dupla escolhida no cartao "Goleiros fixos". */
export function checkKeeperPair(input: {
  leftUserId: string | null;
  rightUserId: string | null;
  /** userIds inscritos na pelada (pagamento diferente de recusado). */
  poolIds: string[];
}): KeeperPairCheck;
```

Regras:

- `outfieldSize(teamSize, 0) === teamSize` e `outfieldSize(teamSize, 2) === teamSize - 1`, nunca menor que 1.
- `checkKeeperPair`, nesta ordem (D3 = A):
  1. os dois nulos → `ok` com lista vazia (pelada sem goleiro fixo);
  2. só um preenchido → `"Escolha os dois goleiros ou nenhum."`;
  3. o mesmo jogador nas duas traves → `"O mesmo jogador não pode estar nas duas traves."`;
  4. alguém fora do `poolIds` → `"Só quem está inscrito na pelada pode ser goleiro fixo."`;
  5. `ok` com `[{ side: "LEFT", userId }, { side: "RIGHT", userId }]`.
- `keeperLineupRows` devolve o goleiro da esquerda pelo `homeTeamId` e o da direita pelo `awayTeamId`, e pula a trave vazia.

Testes (`tests/keepers.test.ts`): tamanho da linha com e sem goleiro; `sideOfTeam` para mandante, visitante e time de fora; `keeperOfTeam` nas duas traves e na pelada sem goleiro; cada regra do `checkKeeperPair`.

### Passo 2. `rotateQueue` mantém o lado (`src/lib/match-engine.ts`) — D2 = A

A função já devolve `nextHomeTeamId`/`nextAwayTeamId`; muda só quem vai para cada um:

- `result === "HOME"`: `nextHome = homeTeamId` (quem venceu e já estava na esquerda), `nextAway = ` primeiro da fila;
- `result === "AWAY"`: `nextHome = ` primeiro da fila, `nextAway = awayTeamId`;
- `DRAW`: como hoje, os dois saem e os dois próximos entram (o primeiro da fila na esquerda).

`queue`, `staying` e `leaving` não mudam. Atualize o comentário da função dizendo que o lado é a trave e que quem fica não troca de trave.

Em `tests/match-engine.test.ts`, os três casos afetados:

- vitória do visitante: `nextAwayTeamId === "B"` e `nextHomeTeamId === "C"` (antes era o contrário);
- "com só dois times o vencedor reencontra o perdedor": com vitória do mandante continua `A` x `B`; acrescente o caso com vitória do visitante, que também devolve `A` x `B` (o perdedor volta para a trave dele);
- a sequência de três rodadas: refaça as asserções pelo lado.

Acrescente um teste novo: **"o vencedor nunca troca de trave"**, rodando quatro resultados em sequência e conferindo que o time que ficou continua no mesmo campo (`nextHomeTeamId` ou `nextAwayTeamId`) em que estava.

### Passo 3. Sorteio sem vaga de goleiro (`src/lib/team-balancer.ts`)

`BalanceOptions` ganha `spreadKeepers?: boolean` (padrão `true`, que é o comportamento de hoje). Com `false`:

- o passo 1 (um goleiro por time) não roda: todos os titulares entram em `draftByTiers`;
- `refineBySwaps` passa a trocar qualquer par (a trava "goleiro só troca com goleiro" fica valendo só quando `spreadKeepers` é `true`);
- `RatedPlayer.isKeeper` continua sendo calculado (a interface usa o selo), mas não influencia o sorteio.

Em `tests/team-balancer.test.ts`, acrescente: com `spreadKeepers: false` e 4 jogadores de posição Goleiro no pool, **não** se exige um por time, e os times continuam com `teamSize` jogadores e `spread` dentro da tolerância.

### Passo 4. Validação, rótulos e auditoria

`src/lib/validation.ts`:

```ts
export const gameDayKeepersSchema = z.object({
  leftUserId: z.string().min(1).nullable(),
  rightUserId: z.string().min(1).nullable(),
});
```

`substitutionSchema` **não muda**: o servidor descobre sozinho se a troca é no gol, pela escalação. Isso mantém a API da substituição intacta.

`src/lib/labels.ts`:

```ts
export const GOAL_SIDE_LABEL: Record<GoalSide, string> = {
  LEFT: "Trave esquerda",
  RIGHT: "Trave direita",
};
export const GOAL_SIDE_SHORT: Record<GoalSide, string> = { LEFT: "esquerda", RIGHT: "direita" };
```

`src/lib/audit-actions.ts`: ações `GAMEDAY_KEEPERS_SET` ("Goleiros fixos definidos") e `MATCH_KEEPER_CHANGED` ("Goleiro fixo trocado"), e `"GameDayKeeper"` em `AUDIT_ENTITIES`.

### Passo 5. Serviço dos goleiros (`src/services/keepers.ts`)

```ts
export type GameDayKeeperRow = FixedKeeper & {
  name: string;
  nickname: string | null;
  photoUrl: string | null;
};

export async function loadKeepers(gameDayId: string): Promise<GameDayKeeperRow[]>;

export async function setGameDayKeepers(
  gameDayId: string,
  actor: CurrentUser,
  input: { leftUserId: string | null; rightUserId: string | null },
): Promise<{ keepers: GameDayKeeperRow[]; teamsCleared: boolean }>;
```

`setGameDayKeepers`, dentro de `withLock(\`clock:${gameDayId}\`, ...)`:

1. carrega a pelada; 404 se não existir; `conflict("A pelada já foi encerrada.")` se `FINISHED`;
2. `conflict("A pelada já começou. Troque o goleiro pelo modal de substituição.")` se existir partida com status diferente de `SCHEDULED`;
3. `checkKeeperPair` com os ids do `loadPool`; `badRequest(error)` se não passar;
4. numa transação:
   - se a dupla mudou e já existem times (D6 = A), apaga partidas, reservas e times (a mesma sequência de `clearTeams`) e volta o status para `OPEN`;
   - grava as duas traves (`upsert` por `gameDayId_side`) ou apaga as linhas, quando a dupla veio vazia;
   - tira os goleiros do `GameDayReserve`, se estiverem lá;
5. auditoria `GAMEDAY_KEEPERS_SET` (`entity: "GameDayKeeper"`, `entityId: gameDayId`, `before`/`after` com as duas traves) e `publishGameDay(gameDayId, "keepers-set")`;
6. devolve a dupla e `teamsCleared`, para a interface avisar que é preciso sortear de novo.

Rota `src/app/api/game-days/[id]/keepers/route.ts`: `PUT` com `requireAdmin` e `gameDayKeepersSchema`.

### Passo 6. Sorteio e montagem manual (`src/services/teams.ts`)

- `loadPool` continua igual (é usado também para a força). Quem filtra é o sorteio.
- Nas duas funções que montam times, carregue a dupla (`prisma.gameDayKeeper.findMany`) e:
  - **`drawTeams`:** `pool` menos os goleiros; `balanceTeams(outfield, { teamSize: outfieldSize(gameDay.teamSize, keepers.length), spreadKeepers: keepers.length === 0, seed })`. Os goleiros **não** entram em `TeamPlayer` nem em `GameDayReserve`. O `DrawSummary` ganha `keepers: string[]` (os nomes) para o toast.
  - **`setTeamsManually`:** recusa com `badRequest` se algum id enviado for de um goleiro fixo (`"Fulano é goleiro fixo da trave esquerda e não entra em time."`) e usa `outfieldSize(...)` no lugar de `gameDay.teamSize` na checagem de lotação do time.
  - **`clearTeams`:** continua apagando partidas, reservas e times — e **não** toca em `GameDayKeeper` (D6).
- `assertTeamsEditable` não muda.
- Mensagem de pool insuficiente: o `BalanceError` do módulo puro fala dos jogadores de linha; na interface (passo 9) mostre a conta completa, com os goleiros.

`restoreGameDay` (`src/services/gameday.ts`) também não toca em `GameDayKeeper` — só confirme isso e deixe um comentário curto.

### Passo 7. Escalação da partida (`src/services/match.ts`)

Em `createMatch`, depois de ler o elenco dos dois times:

```ts
const keepers = await tx.gameDayKeeper.findMany({ where: { gameDayId: gameDay.id } });
```

Monte as linhas de `MatchPlayer` com os **goleiros primeiro** (`isKeeper: true`, `starter: true`, `onCourt: true`) e depois o elenco de linha, mantendo o `skipDuplicates`: assim, se um dado antigo tiver o goleiro também num time, a linha do gol é a que vale. Estenda o comentário que já existe ali explicando isso.

Nada muda em `finalizeMatch` além do que o passo 2 já fez em `rotateQueue`, nem em `ensureOpeningMatch` (o time A continua nascendo na esquerda).

### Passo 8. Troca de goleiro

#### 8.1 Módulo puro (`src/lib/substitution.ts`)

`SubstitutionView` ganha o gol:

```ts
export type SubstitutionView = {
  homeTeamId: string;
  awayTeamId: string;
  /** Quem esta em quadra agora, com o time e se esta no gol. */
  court: { userId: string; teamId: string; isKeeper: boolean }[];
  bench: BenchPlayer[];
  rosters: Record<string, string[]>;
  /** Goleiros fixos da pelada; vazio na pelada sem goleiro fixo. */
  keepers: FixedKeeper[];
};
```

Funções novas e mudadas:

```ts
export type SubstitutionKind = "OUTFIELD" | "KEEPER";

/** "KEEPER" quando quem sai esta no gol numa pelada com goleiro fixo. */
export function substitutionKind(
  view: SubstitutionView,
  input: { teamId: string; outUserId: string },
): SubstitutionKind;

/**
 * Motivo pelo qual a troca nao pode valer ate o fim da pelada, ou null quando
 * pode. Serve para a linha e para o gol: passe a mesma view que o servidor usa.
 */
export function permanentBlocker(params: {
  view: SubstitutionView;
  teamId: string;
  outUserId: string;
  inPlayer: BenchPlayer;
}): string | null;
```

> `permanentBlocker` troca de assinatura (hoje recebe `teamRoster`). O modal já monta a `view`, então o ajuste é de uma linha no `SubstitutionModal`.

Bloqueios:

- comum aos dois tipos: quem entra é goleiro fixo de alguma trave → `"Este jogador é goleiro fixo de uma trave."` (guarda; na prática ele está em quadra e nunca aparece no banco);
- `OUTFIELD`: as duas regras de hoje (`PERMANENT_BLOCKED_IN_ROSTER`, `PERMANENT_BLOCKED_NOT_ROSTER`);
- `KEEPER`: quem sai do gol não é o goleiro fixo daquela trave → `KEEPER_PERMANENT_NOT_FIXED = "Quem está no gol entrou só nesta partida. Desfaça a troca anterior para mudar o goleiro fixo."`; fora disso, `null`.

`SubstitutionPlan` ganha `keeperSide: GoalSide | null`, preenchido sempre que o tipo é `KEEPER` (também na troca só desta partida, para o lance do feed e a auditoria). `evaluateSubstitution` passa a usar o `permanentBlocker` novo e a preencher o campo; o resto das validações não muda.

`planLineupChange` **não muda**: quem entra já herda o `isKeeper` da vaga, então quem assume o gol nasce com `isKeeper: true`.

Troca permanente no gol:

```ts
export type KeeperSwap = {
  /** Dupla ja com quem entrou na trave. */
  keepers: FixedKeeper[];
  /** Time de onde veio quem entra, ja com o goleiro que saiu na vaga dele. null quando veio das reservas. */
  origin: TeamRoster | null;
  reserveIds: string[];
};

export function swapKeeper(params: {
  side: GoalSide;
  keepers: FixedKeeper[];
  origin: TeamRoster | null;
  reserveIds: string[];
  outUserId: string;
  inUserId: string;
  /** Forca de quem sai do gol, para ocupar a vaga no time de origem. */
  outStrength: number | null;
}): KeeperSwap;
```

Regras (D8 = A), no espírito do `swapRoster` que já existe:

- o goleiro da trave precisa ser `outUserId`, senão `SubstitutionError`;
- com `origin`: `inUserId` precisa estar no elenco dele; a vaga dele passa a ser de quem saiu do gol, herdando o `isKeeper` da vaga (falso na pelada com goleiro fixo) e exigindo `outStrength`;
- sem `origin`: `inUserId` precisa estar nas reservas; ele sai das reservas e quem saiu do gol entra nelas.

Testes em `tests/substitution.test.ts`:

- `substitutionKind` devolve `KEEPER` para o goleiro fixo e `OUTFIELD` para o resto, e sempre `OUTFIELD` na pelada sem goleiro fixo;
- sai o goleiro, entra um reserva, só nesta partida → quem entra nasce com `isKeeper: true` e `onCourt: true`;
- `swapKeeper` com origem num time: a dupla muda, o goleiro antigo fica na vaga do outro no time, com a força dele;
- `swapKeeper` a partir das reservas: a dupla muda e o goleiro antigo vai para as reservas;
- `permanentBlocker` barra a troca permanente quando quem está no gol não é o goleiro fixo;
- a troca de linha continua passando em todos os testes de hoje (regressão).

#### 8.2 Serviço (`src/services/match.ts`)

- `loadSubstitutionState` passa a carregar a dupla e a montar a `view` com `court[].isKeeper` e `keepers`.
- `RosterBefore` ganha `keepers?: { side: GoalSide; userId: string }[]` — a dupla **antes** da troca.
- Função nova `applyPermanentKeeperSwap(tx, gameDayId, plan, teams, reserves, outStrengthFromPool)`, espelhando `applyPermanentSwap`: chama `swapKeeper`, atualiza o `GameDayKeeper` da trave, apaga/cria as linhas de `TeamPlayer`/`GameDayReserve` afetadas, recalcula o `averageStrength` do time de origem e devolve o `RosterBefore`.
- Em `recordSubstitution`: a força do pool já é carregada quando `permanent`; passe a usá-la também para quem **sai** do gol (`poolStrength.get(plan.outUserId)`). Se `plan.keeperSide && plan.permanent`, chame a função nova; senão, siga com `applyPermanentSwap`. Grave `keeperSide: plan.keeperSide` na `MatchSubstitution`.
- Auditoria: `MATCH_KEEPER_CHANGED` quando `plan.keeperSide && plan.permanent` (summary no estilo `Partida 3: ${entra} assume a trave esquerda, sai ${sai}`), `MATCH_SUBSTITUTION` nos outros casos.
- Em `undoSubstitution` → `restoreRoster`: se `before.keepers` existir, devolva cada trave ao `userId` anterior (`gameDayKeeper.update` por `gameDayId_side`). O resto do `restoreRoster` já serve: o `deleteMany` da linha que não existe é inofensivo, e a volta do goleiro para o gol é o próprio `MatchPlayer.onCourt` que a função já reativa.
- `deleteScheduledMatch` chama `restoreRoster` para as trocas permanentes da partida apagada, então a dupla volta sozinha quando a pelada é encerrada com uma partida agendada no meio. Confira num teste manual.

### Passo 9. Snapshot ao vivo (`src/services/live.ts`)

- `LiveSnapshot` ganha:

```ts
export type LiveKeeper = {
  side: GoalSide;
  userId: string;
  name: string;
  photoUrl: string | null;
  /** Time que esta na trave dele agora; null entre partidas. */
  teamId: string | null;
};
```

- `LiveBenchPlayer` ganha `isGoalkeeper: boolean` (de `PlayerProfile.position === "GOALKEEPER"`), para o modal mostrar o selo e ordenar (D9). Inclua `position` no `select` do perfil.
- `LiveTeam.players` já vem da escalação com o goleiro primeiro: nada a fazer além de garantir que `isKeeper` continue chegando.
- Os goleiros fixos não aparecem no banco (`buildBench`) enquanto estão em quadra, porque não têm linha de `TeamPlayer` nem de `GameDayReserve`. Quem foi substituído nesta partida aparece como "Saíram desta partida" e pode voltar — comportamento desejado. Deixe isso num comentário.

### Passo 10. Cartão "Goleiros fixos" (D5, D6)

`src/components/gameday/KeeperPicker.tsx` + `src/hooks/useKeeperPicker.ts`, dentro da página Times, acima do bloco do sorteio:

- título "Goleiros fixos", com o texto curto "Quem fica no gol a noite inteira. Eles não entram no sorteio.";
- duas vagas, "Trave esquerda" e "Trave direita", cada uma com `Avatar` + nome e um `Select` (padrão do projeto) listando os inscritos — **primeiro quem tem posição Goleiro**, depois o resto, e a opção "— vazio —";
- botão "Salvar goleiros" (`size="lg"`), habilitado só quando a escolha mudou;
- com times já montados, pedir confirmação antes do `PUT` ("Isso desfaz os times; você vai precisar sortear de novo."), usando `Modal`;
- depois do `PUT`: toast "Goleiros salvos." (ou "Goleiros salvos. Sorteie os times de novo." quando `teamsCleared`) e `router.refresh()`;
- com partida iniciada, o cartão mostra a dupla em texto e o aviso "A pelada começou. Troque o goleiro pelo modal de substituição.".

Na página Times, o texto de apoio passa a dizer que o sorteio só distribui os jogadores de linha quando há goleiro fixo.

`TeamBuilder`/`useTeamBuilder` recebem `outfieldSize` em vez de `teamSize` e um `keeperCount`:

- "19 jogadores inscritos" vira "17 jogadores de linha + 2 goleiros fixos";
- "Dá 4 times de 4" e a conta do mínimo ("São necessários 10 inscritos: 8 de linha e 2 goleiros");
- os selos `A: 4/4` usam o tamanho da linha;
- os goleiros fixos **não aparecem** na lista de atribuição (eles não têm vaga de time).

### Passo 11. Painel e tela ao vivo (D7, D11)

- `LivePanel`/`LiveBoard`: no cartão do time, o goleiro continua em cima e o subtítulo dele passa a ser `Gol · esquerda` / `Gol · direita` quando ele é o goleiro fixo da trave (`Goleiro` quando não é, como hoje). `LivePanel` passa `keepers={snapshot.keepers}` para o `SubstitutionModal`.
- `SubstitutionModal`:
  - a `view` passa a levar `court[].isKeeper` e `keepers`;
  - "Sai" ganha os grupos **Gol** e **Linha** (só quando a pelada tem goleiro fixo; sem ela, a lista fica como hoje);
  - com o goleiro selecionado para sair, o rótulo de "Entra" passa a "Quem entra vai para o gol", os candidatos de posição Goleiro vão para o topo de cada grupo com o selo "Goleiro", e os dois modos passam a ler "Só nesta partida" (dica: "Na próxima, o goleiro fixo volta ao gol") e "Goleiro fixo até o fim da pelada" (dica: "Troca a dupla da pelada");
  - o cartão verde "Entra" mostra "vai para o gol" embaixo do nome;
  - o `blocker` e o `check` continuam vindo do módulo puro: o modal nunca oferece o que o servidor recusaria.
- `MatchFeed`: quando `keeperSide` não é nulo, o lance mostra 🧤 no lugar do 🔁 e o texto "Entra X no gol, sai Y"; `LiveSubstitution` ganha `keeperSide`.
- O toast de confirmação passa a dizer "X assumiu o gol" quando a troca foi no gol.

### Passo 12. Página da pelada e seed

- `src/app/(app)/game-days/[id]/page.tsx`: cartão "Goleiros" acima de "Times" (quando há dupla), com as duas traves, `PlayerChip` e o rótulo da trave. Os goleiros não aparecem em nenhum cartão de time, que é o certo.
- `prisma/seed-pelada-teste.ts`: dois dos 19 inscritos nascem com `position: "GOALKEEPER"` (troque o comentário "Sem goleiro: ..." pela nova regra). Sem isso não há como testar a funcionalidade no ambiente local.

---

## 6. Cenários BDD

Escritos para as opções recomendadas. Se o Gabriel marcar outra, ajuste os cenários afetados e registre no relatório.

```gherkin
# language: pt
Funcionalidade: Goleiro fixo na trave
  Como organizador da pelada
  Quero fixar um goleiro em cada trave
  Para que a pelada no sistema funcione como na quadra, com os times rodando e os goleiros não

  Contexto:
    Dado que sou organizador (ADMIN)
    E a pelada "Pelada de quinta" tem 20 inscritos e times de 5
    E "Tutu" e "Bruninho" têm posição Goleiro no perfil

  Cenário: Definir a dupla antes do sorteio
    Quando abro "/game-days/{id}/teams"
    Então vejo o cartão "Goleiros fixos" com as vagas "Trave esquerda" e "Trave direita"
    E "Tutu" e "Bruninho" aparecem no topo das duas listas
    Quando escolho "Tutu" na esquerda e "Bruninho" na direita
    E toco em "Salvar goleiros"
    Então aparece o toast "Goleiros salvos."
    E o cartão mostra "Tutu" na trave esquerda e "Bruninho" na trave direita

  Cenário: Sorteio não põe os goleiros em time nenhum
    Dado que a dupla está salva
    Quando toco em "Sortear times"
    Então saem 4 times de 4 jogadores de linha
    E "Tutu" e "Bruninho" não estão em nenhum time nem nas reservas
    E o montador mostra "A: 4/4"

  Cenário: Só um goleiro é recusado
    Quando escolho só "Tutu" na esquerda e toco em "Salvar goleiros"
    Então vejo o erro "Escolha os dois goleiros ou nenhum."
    E a dupla continua como estava

  Cenário: Pelada sem goleiro fixo continua como antes
    Dado que as duas vagas estão vazias
    Quando sorteio os times
    Então saem 4 times de 5 jogadores
    E cada time tem um goleiro, como hoje

  Cenário: Mudar a dupla depois dos times montados
    Dado que os times já foram sorteados e nenhuma partida começou
    Quando troco a trave direita para "Caião"
    Então vejo a confirmação "Isso desfaz os times; você vai precisar sortear de novo."
    Quando confirmo
    Então os times desaparecem da página
    E aparece o toast "Goleiros salvos. Sorteie os times de novo."

  Cenário: Os dois goleiros entram em quadra na primeira partida
    Dado que os times estão sorteados
    Quando abro "/game-days/{id}/panel"
    Então o Time A está à esquerda e o Time B à direita
    E no cartão do Time A vejo "Tutu" no topo com "Gol · esquerda"
    E no cartão do Time B vejo "Bruninho" no topo com "Gol · direita"
    E cada cartão lista 5 jogadores

  Cenário: O goleiro não sai da trave quando o time dele perde
    Dado que a partida 1 é Time A x Time B e a fila é C, D
    Quando o Time B vence
    Então a partida 2 é Time D x Time B
    E "Tutu" está no cartão do Time D, com "Gol · esquerda"
    E "Bruninho" continua no cartão do Time B, com "Gol · direita"

  Cenário: Empate troca os dois times e mantém os goleiros
    Dado que a partida 1 é Time A x Time B e a fila é C, D
    Quando a partida acaba empatada no tempo
    Então a partida 2 é Time C x Time D
    E "Tutu" joga pelo Time C e "Bruninho" pelo Time D

  Cenário: Trocar o goleiro só nesta partida
    Dado que a partida 2 está em andamento
    Quando toco em "Substituição" no cartão do Time A
    Então na seção "Sai" vejo o grupo "Gol" com "Tutu" e o grupo "Linha" com os outros
    Quando escolho "Tutu" para sair
    Então o rótulo de quem entra passa a ser "Quem entra vai para o gol"
    E os jogadores com posição Goleiro aparecem primeiro, com o selo "Goleiro"
    Quando escolho "Caião" nas reservas, mantenho "Só nesta partida" e confirmo
    Então o modal fecha
    E aparece o toast "Caião assumiu o gol" com "Desfazer"
    E "Caião" aparece no cartão do Time A com "Goleiro"
    E o lance "Entra Caião no gol, sai Tutu" aparece em "Lances"

  Cenário: Na próxima partida o goleiro fixo volta ao gol
    Dado que "Caião" entrou no gol só nesta partida
    Quando a partida acaba
    Então na partida seguinte "Tutu" está de volta na trave esquerda
    E "Caião" está de novo nas reservas

  Cenário: Trocar o goleiro fixo até o fim da pelada, vindo das reservas
    Dado que a partida 3 está em andamento
    Quando abro a substituição do time que está na trave esquerda
    E escolho "Tutu" para sair e "Caião" (reserva) para entrar
    E escolho "Goleiro fixo até o fim da pelada" e confirmo
    Então "Caião" passa a ser o goleiro da trave esquerda
    E "Tutu" passa a aparecer em "Reservas"
    E na partida seguinte "Caião" é escalado na trave esquerda

  Cenário: Trocar o goleiro fixo por alguém de um time da fila
    Dado que "Zaga" é jogador de linha do Time D, que está na fila
    Quando troco o goleiro da trave direita por "Zaga" "até o fim da pelada"
    Então "Zaga" é o goleiro da trave direita
    E "Bruninho" passa a ser jogador de linha do Time D
    E a força média do Time D é recalculada

  Cenário: Desfazer a troca de goleiro fixo
    Dado que acabei de trocar o goleiro da trave esquerda
    Quando toco em "Desfazer" no toast
    Então "Tutu" volta a ser o goleiro da trave esquerda e volta para o gol
    E quem havia entrado volta de onde veio

  Cenário: Não dá para mudar o goleiro fixo em cima de uma troca temporária
    Dado que "Caião" entrou no gol só nesta partida
    Quando abro a substituição do mesmo time e escolho "Caião" para sair
    Então a opção "Goleiro fixo até o fim da pelada" aparece desabilitada
    E vejo o texto "Quem está no gol entrou só nesta partida. Desfaça a troca anterior para mudar o goleiro fixo."

  Cenário: O goleiro conta em todas as partidas que jogou
    Dado que a pelada teve 6 partidas e "Tutu" jogou todas na trave esquerda
    Quando a pelada é encerrada
    Então nas estatísticas da pelada "Tutu" aparece com 6 partidas jogadas
    E as vitórias e derrotas dele são as dos times que jogaram na trave dele
    E no ranking as 6 partidas entram para ele

  Cenário: Gol do goleiro
    Dado que "Tutu" está no gol do Time A
    Quando toco na bola na linha do "Tutu" e confirmo sem assistência
    Então o gol é do Time A e aparece em "Lances" com o nome dele

  Cenário: Goleiro fixo não aparece como candidato a entrar
    Dado que a partida está em andamento
    Quando abro a substituição de qualquer time
    Então "Tutu" e "Bruninho" não aparecem na lista de quem pode entrar

  Cenário: A dupla sobrevive ao "Sortear de novo" e ao "Restaurar"
    Dado que a dupla está salva e os times sorteados
    Quando toco em "Sortear de novo"
    Então a dupla continua a mesma e os times mudam
    Quando restauro a pelada para "Inscrições abertas"
    Então a dupla continua a mesma

  Cenário: A tela de quem espera mostra a trave
    Dado que a pelada está ao vivo
    Quando abro "/game-days/{id}/live" com uma conta de jogador
    Então vejo os goleiros no topo dos cartões dos times, com a trave de cada um

  Cenário: Jogador comum não mexe nos goleiros
    Dado que estou logado como jogador comum
    Quando chamo PUT "/api/game-days/{id}/keepers"
    Então recebo 403
```

---

## 7. Ordem de execução e commits

Trabalhe numa branch nova a partir do `main` atualizado: `feat/goleiro-fixo-na-trave`.

| # | Etapa | Commit sugerido |
| --- | --- | --- |
| 1 | Passo 1 (módulo puro) | `feat(gameday): regras do goleiro fixo na trave` + `test(gameday): regras do goleiro fixo` |
| 2 | Passo 2 (rotação por lado) | `feat(live): vencedor mantem a trave na rotacao` |
| 3 | Passo 3 (sorteio) | `feat(gameday): sorteio sem vaga de goleiro` |
| 4 | Passos 4 a 6 (schema, migration, validação, serviço, rota, sorteio) | `feat(gameday): goleiro fixo da pelada` |
| 5 | Passo 7 (escalação) | `feat(live): escalar o goleiro fixo em toda partida` |
| 6 | Passo 8 (troca de goleiro, puro + serviço) | `feat(live): troca de goleiro na substituicao` + `test(live): troca de goleiro` |
| 7 | Passo 9 (snapshot) | junto com a etapa 6, se ficar pequeno |
| 8 | Passo 10 (cartão e montador) | `feat(gameday): cartao de goleiros fixos` |
| 9 | Passo 11 (painel, modal, feed) | `feat(live): gol separado no modal de substituicao` |
| 10 | Passo 12 (página da pelada e seed) | `feat(gameday): goleiros na pagina da pelada` |

Commits pequenos, mensagens em português sem acentos no estilo do histórico. **Não faça push nem abra PR**; o Gabriel revisa antes. **Não commite este plano** nem nada fora do escopo; use `git add` com caminhos explícitos.

A migration precisa rodar no banco de desenvolvimento antes da etapa 5 (`npm run db:deploy` com o `.env.local` carregado) e `npx prisma generate` depois de mexer no schema.

---

## 8. Verificação

Ao final de cada etapa:

1. `npm run typecheck` sem erros.
2. `npm test` passando (incluindo `tests/keepers.test.ts`, `tests/substitution.test.ts`, `tests/match-engine.test.ts` e `tests/team-balancer.test.ts`).
3. No navegador, percorra os cenários BDD. Teste em largura de celular (375px). Screenshots dos estados principais em `docs/verificacoes/goleiro-fixo/` (ex.: `cartao-goleiros.png`, `sorteio-sem-goleiros.png`, `painel-com-trave.png`, `modal-gol-linha.png`, `modal-goleiro-fixo.png`, `feed-troca-de-goleiro.png`, `estatisticas-do-goleiro.png`).

Ambiente local (Windows), coisas que já custaram tempo:

- O container `voacraque-app-dev` costuma já estar servindo o projeto em `localhost:3000` com hot-reload e o banco `voacraque-db-dev` na porta 5433. Nesse caso **não** rode `npm run dev` nem `preview_start` com nome (colide na 3000): abra o navegador com `preview_start` passando a `url` `http://localhost:3000`.
- O Postgres nativo do Windows ocupa a 5432. O `.env.local` (fora do git) já aponta `DATABASE_URL` para a 5433. Scripts `tsx` e o Prisma CLI só leem o `.env`: rode com `(set -a; source .env.local; set +a; npx ...)`. Se o Docker Desktop estiver fechado (`docker ps` falha), avise o Gabriel em vez de mexer no Postgres nativo.
- Login de organizador de teste: `adminteste` / `adminteste` (de `prisma/seed-pelada-teste.ts`); jogadores de teste com a senha `PLAYER_PASSWORD` do mesmo seed. Rode o seed de novo depois do passo 12, para ter dois goleiros no pool.
- Antes de testes que gravam dados, faça um backup: `docker exec voacraque-db-dev pg_dump -U voacraque -d voacraque --clean --if-exists` para um arquivo temporário. Não restaure o dump inteiro (reverteria os tokens de sessão do navegador); restaure só o que mudou.
- O painel do navegador embutido pode ficar oculto e a página não hidrata até um `screenshot`. Cliques por coordenada no viewport de 375px podem cair no lugar errado: para testar lógica, clique pelo DOM e confira com `document.elementFromPoint`.
- Para a rotação da fila, uma pelada de 20 inscritos com `goalsToWin: 1` e partidas de 1 minuto fecha quatro partidas rápido e mostra as traves se mantendo.

---

## 9. Riscos, pontos de atenção e conversa com outros planos

1. **`rotateQueue` é usado em pelada que já está rolando.** A mudança do passo 2 só muda qual time vira mandante na partida seguinte; placar, resultado e fila continuam iguais. Pelada em andamento no momento do deploy não quebra, só passa a manter os lados a partir da próxima rotação.
2. **Pelada antiga não tem goleiro fixo.** Sem linha em `GameDayKeeper`, `createMatch`, sorteio e modal se comportam exatamente como hoje. Os testes de regressão da substituição de linha são a rede de segurança disso.
3. **Índice único `(partida, jogador)` em `MatchPlayer`.** Se um dado antigo tiver o goleiro fixo também num time, as linhas de gol entram primeiro e o `skipDuplicates` cuida do resto. Não remova essa ordem.
4. **Força do goleiro.** O goleiro fixo não tem linha de `TeamPlayer`, então não entra na média de força de time nenhum, e o `spread` do sorteio compara só a linha. Isso é de propósito: a trave difícil é a mesma para todos os times que passam por ali. A força dele só é calculada (pelo `ratePlayers` do pool) no momento em que ele deixa o gol numa troca permanente e ocupa uma vaga de time.
5. **`teamSize` ímpar de gente.** Com 20 inscritos, 2 goleiros e `teamSize` 5, sobram 18 de linha: 4 times de 4 e 2 reservas. O montador precisa mostrar essa conta certa, senão o organizador acha que perdeu gente.
6. **Conversa com `docs/planos/plano-mmr-e-ranking.md` (ainda não executado).** Aquele plano dá ao goleiro um bloco de defesa com peso 1,0 em cima dos **gols sofridos por partida** e uma cota de ataque quase zero. Isso só fecha se o goleiro tiver linha de escalação em toda partida, que é exatamente o que este plano entrega (D10) — e o "gol sofrido" dele passa a ser o do time que estava na trave dele, o que é o correto. Depois deste plano, a nota 7 de lá ("o peso do goleiro depende de `PlayerProfile.position`") ganha um reforço: quem ocupa a vaga de goleiro fixo é goleiro naquela pelada independentemente do perfil, então vale avaliar se o MMR deve usar a vaga em vez do perfil. **Não** implemente nada de MMR aqui; só registre a observação no relatório.
7. **`docs/planos/plano-inscricao-pelo-organizador.md` (ainda não executado nas partes novas).** Um goleiro que chega atrasado é inscrito pelo organizador e depois posto na vaga: com partida já iniciada, a entrada dele é pelo modal de substituição ("goleiro fixo até o fim da pelada"). Os dois planos não se cruzam no código.
8. **Troca de trave entre os dois goleiros** (G1 vai para a direita e G2 para a esquerda) não está prevista. Se o Gabriel quiser, é um botão "Trocar as traves" no cartão — anote como próxima tarefa.

---

## 10. Fora do escopo

Anote no relatório se achar que algum destes merece uma tarefa própria, mas não implemente:

- Estatística de goleiro de verdade (gols sofridos, partidas sem sofrer gol, defesas) em tela — depende do plano de MMR.
- Trocar os dois goleiros de trave num toque.
- Mais de dois goleiros fixos (quadra com três traves não existe) ou goleiro fixo por time.
- Fila só de goleiros ("goleiro que sofre gol sai").
- Pagamento diferenciado para goleiro (isento, meia).
- Mexer no cálculo de força, no `spread` ou no refino do sorteio além da opção `spreadKeepers`.
- Mostrar a trave no placar (D11 = B), se o Gabriel ficar com A.
- Refatorar o `SubstitutionModal` além dos grupos e dos textos.

---

## 11. Relatório final

Ao terminar, entregue ao Gabriel:

1. Quais decisões da seção 2 foram seguidas (e, se alguma não pôde ser, por quê).
2. Lista de commits.
3. Cenários BDD verificados no navegador, com os screenshots, e qualquer cenário que não passou, com o motivo.
4. Decisões de implementação tomadas por conta própria.
5. Limitações conhecidas.
6. Sugestões de próximas tarefas, incluindo o que ficou anotado na seção 9.
