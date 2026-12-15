# Plano: inscrição de jogadores pelo organizador

> **Para o Gabriel:** leia a seção [Decisões](#2-decisões-para-o-gabriel). As opções recomendadas já vêm marcadas com `[x]`. Para escolher outra, mova o `x`. Se quiser algo diferente de todas, escreva embaixo da decisão. Os cenários BDD mostram como a funcionalidade vai se comportar na prática; se algum não bater com o que você imaginou, corrija o cenário, porque ele vira o critério de aceite.
>
> **Para o Sonnet (executor):** este documento é a especificação. Siga as opções marcadas com `[x]` na seção 2. Os cenários BDD são critérios de aceite: cada um precisa ser verdadeiro ao final. Se o código contradisser alguma premissa daqui, pare e pergunte antes de seguir por outro caminho. Detalhes de implementação que o documento não cobre, decida, siga e registre no relatório final.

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

Na última pelada, um imprevisto impediu alguns jogadores de se inscreverem. Como o sorteio só considera quem está inscrito, esses jogadores ficaram de fora e não foi possível sortear os times direito. Hoje o organizador não tem como colocar ninguém na pelada: só o próprio jogador se inscreve.

### A solução

O organizador (ADMIN ou SUPERADMIN) ganha, na página da pelada, um botão **"Inscrever jogadores"**. Ele abre um modal com a lista de jogadores cadastrados que ainda não estão na pelada; o organizador marca um ou mais, diz como fica o pagamento e confirma. Os escolhidos passam a ser inscritos de verdade (`Registration`), entram no sorteio e aparecem na lista de pagamentos, como se tivessem se inscrito sozinhos.

### Como funciona hoje (premissas confirmadas no código)

| Tema | Onde | O que acontece |
| --- | --- | --- |
| Inscrição do jogador | `POST /api/game-days/[id]/registrations` (`src/app/api/game-days/[id]/registrations/route.ts`) | Só o próprio usuário (`requireUser`). Bloqueia se a chave global `SystemSetting.registrationOpen` estiver desligada, se a pelada não estiver `OPEN`, se já estiver inscrito, se lotou (`maxPlayers`, contando todas as inscrições, inclusive recusadas) e se escolheu PIX sem comprovante. Grava auditoria `REGISTRATION_CREATED` e chama `publishGameDay(id, "registration-created")`. |
| Cancelar inscrição | `DELETE` na mesma rota | Só o próprio jogador e só com a pelada `OPEN`. Depois disso a mensagem é "Fale com o organizador", mas hoje o organizador não tem como removê-lo. |
| Pagamento | `PATCH /api/game-days/[id]/registrations/[registrationId]` + `PaymentList` (modal "Pagamentos") | O organizador confirma, recusa ou volta para pendente. |
| Quem entra no sorteio | `loadPool` em `src/services/teams.ts` | Toda inscrição com pagamento diferente de `REJECTED`. |
| Times travados | `assertTeamsEditable` em `src/services/teams.ts` | Dá para sortear de novo até a primeira partida sair de `SCHEDULED`. Refazer apaga times, reservas e partidas e recria a partir do `loadPool`. |
| Montagem manual | `useTeamBuilder` | Inscrito que não está em nenhum time aparece como **Reserva** no seletor (`initialAssignment` começa todo mundo em `RESERVE`). |
| Reservas na pelada ao vivo | `GameDayReserve` + `src/lib/substitution.ts` + `SubstitutionModal` | Reserva pode entrar por substituição (só nesta partida ou até o fim da pelada). O snapshot ao vivo (`src/services/live.ts`) lê as reservas da pelada. |
| Status da pelada | `GameDayStatus` | `OPEN` → `TEAMS_SET` (times montados) → `LIVE` → `FINISHED`. |
| Restaurar pelada | Configurações da pelada | ADMIN e SUPERADMIN podem restaurar uma pelada em `TEAMS_SET` para `OPEN`. A ação remove times, reservas e partidas agendadas, preserva as inscrições e registra auditoria. |
| Limite de vagas | `GameDay.maxPlayers` | Editável em "Editar pelada" até a pelada ser encerrada (`src/app/api/game-days/[id]/route.ts`). |
| Concorrência | `withLock("clock:" + gameDayId)` em `src/services/match.ts` | Serializa as operações da pelada ao vivo, inclusive a substituição permanente, que reescreve `GameDayReserve`. |

Qualquer ADMIN/SUPERADMIN pode inscrever, igual às outras ações de organizador (`requireAdmin`); não há regra de "só o criador da pelada".

### Stack e padrões do projeto

Next.js 16 (App Router), React 19, TypeScript, Prisma 7, PostgreSQL, Tailwind 4, lucide-react, zod, vitest. **Não adicione dependências.**

- **Componente + hook:** a lógica de estado de um componente fica num hook em `src/hooks/useNomeDoComponente.ts` (ex.: `PaymentList` + `usePaymentList`).
- **Módulo puro + teste:** regra de negócio sem banco fica em `src/lib/*.ts`, testada em `tests/*.test.ts` com vitest (ex.: `substitution.ts`, `team-record.ts`). Módulos puros não importam Prisma; usam tipos literais próprios.
- **Serviços:** acesso a banco com regra de negócio fica em `src/services/*.ts` (ex.: `teams.ts`, `gameday.ts`); o route handler só valida a entrada, chama o serviço e devolve.
- **Route handlers:** `route(async () => { await requireAdmin(); ... })` de `src/lib/http.ts` e `src/lib/session.ts`. Erros com `badRequest`, `conflict`, `notFound` de `src/lib/http.ts`.
- **Modais:** use `Modal` de `src/components/ui` (folha que sobe no celular, centralizada no desktop, Esc, clique no fundo, X). Modais secundários são **irmãos** do modal principal, não filhos (veja o comentário em `PaymentList.tsx`: o modal anima com `transform` e um `fixed` dentro ficaria preso ao cartão).
- **Toast:** `useToast().show({ message, tone, actionLabel, onAction })`. O "Desfazer" usa `actionLabel` + `onAction`.
- **Busca em lista:** siga `usePlayerEvaluation` (filtra por nome e apelido, minúsculas, `trim`).
- **Paleta:** `pitch` para ação/sucesso, `amber` para alerta, `rose` para erro.
- **Toque:** todo alvo de toque com pelo menos 44px (`touch-target` ou `size="lg"`).
- **Idioma:** textos de interface em português com acentos. Comentários de código em português **sem** acentos, no tom dos existentes. Comente só o que não é óbvio.

---

## 2. Decisões para o Gabriel

As recomendadas já estão marcadas. Cada decisão diz o que muda no código para o Sonnet saber o que fazer com cada escolha.

### D1. Quem pode ser inscrito pelo organizador?

- [ ] **A (recomendado):** só quem já tem conta ativa **e perfil de jogador completo** (nome, posição, altura, peso). É exatamente quem poderia ter se inscrito sozinho, e o sorteio recebe todos os dados para equilibrar.
- [x] B: qualquer conta ativa, mesmo com perfil incompleto. Na lista aparece "Perfil incompleto"; no sorteio ele entra sem estrelas e sem posição (o `team-balancer` já trata como "sem avaliação").
- [ ] C: também convidados **sem conta** (o organizador digita só o nome). Exige mudar o modelo de dados (hoje time, gol e reserva apontam para `User`), mexe em ranking e estatísticas. **Não cabe neste plano:** se marcar C, o Sonnet para e eu escrevo um plano separado.

### D2. Em quais fases da pelada o organizador pode inscrever?

- [x] **A (recomendado):** inscrições abertas (`OPEN`), times montados (`TEAMS_SET`) e ao vivo (`LIVE`). Com os times já montados ou a pelada rolando, o jogador entra **como reserva**: aparece em "Reservas", pode ser colocado num time em "Refazer times" (enquanto nenhuma partida começou) ou entrar por substituição no painel ao vivo. Cobre o caso do jogador que chega atrasado.
- [ ] B: só `OPEN` e `TEAMS_SET` antes da primeira partida começar (enquanto os times ainda podem ser refeitos).
- [ ] C: só `OPEN`.

Em todas as opções, pelada encerrada (`FINISHED`) não aceita inscrição.

### D3. Como fica o pagamento de quem o organizador inscreve?

- [x] **A (recomendado):** o organizador escolhe no modal a forma ("No local" ou "PIX", padrão "No local") e marca, se for o caso, "Já recebi o pagamento". Marcado: a inscrição já nasce **Confirmada** (com `confirmedById` = organizador). Desmarcado: nasce **Pendente** e é conferida depois no modal "Pagamentos", como as outras. Vale para todos os jogadores marcados naquela vez.
- [ ] B: sempre "No local" e pendente. O organizador confirma depois em "Pagamentos".

Em ambas, o organizador não anexa comprovante.

### D4. E se a pelada estiver lotada (`maxPlayers`)?

- [x] **A (recomendado):** respeita o limite. O modal mostra as vagas que sobram ("14/20 inscritos · 6 vagas") e não deixa marcar mais gente que isso. Se precisar passar, o organizador aumenta o limite em "Editar pelada" (já funciona até a pelada ser encerrada). Mantém uma regra só para todo mundo.
- [ ] B: o organizador pode passar do limite. O modal mostra o aviso em amarelo "A pelada vai ficar com 22/20 inscritos." e deixa confirmar.

### D5. E se a chave global "Inscrições abertas" (`/admin/system`) estiver desligada?

- [x] **A (recomendado):** não vale para o organizador. A chave existe para fechar a inscrição dos jogadores; a inscrição feita pelo organizador é justamente a exceção.
- [ ] B: vale também para o organizador: com a chave desligada, o botão fica desabilitado.

### D6. Um jogador por vez ou vários de uma vez?

- [x] **A (recomendado):** vários de uma vez. O organizador marca quantos quiser na lista e confirma uma vez só ("Inscrever 3 jogadores"). O imprevisto atinge vários jogadores ao mesmo tempo.
- [ ] B: um por vez. Tocar no jogador já abre a confirmação dele.

### D7. Onde fica o botão "Inscrever jogadores"?

- [x] **A (recomendado):** logo abaixo do botão "Pagamentos", com o mesmo visual (largo, `secondary`). Fica à vista, perto da lista de inscritos.
- [ ] B: dentro do modal "Pagamentos", no topo da lista. A página fica mais limpa, mas a função fica escondida.

### D8. O organizador pode desfazer ou remover uma inscrição?

- [x] **A (recomendado):** sim, de dois jeitos:
  - "Desfazer" no toast que aparece logo depois de inscrever (corrige o toque errado na hora);
  - um botão "Remover" (lixeira) em cada linha do modal "Pagamentos", com confirmação. Também resolve o "Fale com o organizador" que o jogador vê quando quer sair depois que as inscrições fecham.

  A remoção é bloqueada quando o jogador **já está num time** (ele precisa sair do time antes, em "Refazer times") ou **já jogou alguma partida** desta pelada.
- [ ] B: só o "Desfazer" do toast. Para tirar alguém depois, continua valendo "Recusar" o pagamento (tira do sorteio, mas a linha fica como "Recusado").
- [ ] C: nenhum dos dois.

### D9. Mostrar que foi o organizador quem inscreveu?

- [x] **A (recomendado):** só na auditoria (`/admin/audit`), com uma ação nova "Inscrição feita pelo organizador". Sem migration.
- [ ] B: também na tela: coluna nova `Registration.registeredById` (migration) e um selo "pelo organizador" na linha do jogador no modal "Pagamentos".

### D10. Avisar o jogador por e-mail?

- [x] **A (recomendado):** não. O jogador vê a inscrição na página da pelada como se tivesse feito sozinho. Em geral o organizador já combinou com ele pelo grupo.
- [ ] B: sim, um e-mail curto "Fulano te inscreveu na pelada X, dia tal". Se o envio falhar, a inscrição continua valendo (só registra no log).

---

## 3. O fluxo, passo a passo

### Visão geral

```
Página da pelada (organizador)
  └─ botão "Inscrever jogadores"                      (D7)
       └─ modal "Inscrever jogadores"
            1. carrega a lista de candidatos           GET  /api/game-days/{id}/registrations/candidates
            2. busca por nome / apelido e marca um ou mais (D6)
            3. escolhe a forma de pagamento e "Já recebi" (D3)
            4. toca em "Inscrever 3 jogadores"         POST /api/game-days/{id}/registrations/admin
                 ├─ OPEN       → vira inscrito, entra no próximo sorteio
                 └─ TEAMS_SET / LIVE → vira inscrito + reserva          (D2)
            5. modal fecha, toast "3 jogadores inscritos." [Desfazer]   (D8)
                 └─ Desfazer → DELETE /api/game-days/{id}/registrations/{registrationId} (uma por inscrição)
            6. a página atualiza: "Pagamentos" mostra os novos inscritos;
               no ao vivo, o modal de substituição já lista o novo reserva (SSE)
```

### O que o organizador vê em cada fase (D2 = A)

| Fase da pelada | Botão | Aviso no topo do modal | Onde o jogador aparece depois |
| --- | --- | --- | --- |
| `OPEN` | habilitado | nenhum | lista "Quem vai" e "Pagamentos"; entra no sorteio |
| `TEAMS_SET` (nenhuma partida começou) | habilitado | "Os times já foram montados. Quem você inscrever entra como reserva; para colocá-lo num time, use Refazer times." | "Reservas" na página da pelada; seletor de "Refazer times" já o mostra como Reserva |
| `TEAMS_SET`/`LIVE` com partida já iniciada | habilitado | "A pelada já começou. Quem você inscrever entra como reserva e pode entrar por substituição no painel ao vivo." | "Reservas" e lista de reservas do modal de substituição |
| `FINISHED` | não aparece | — | — |

Com D2 = B, o botão só aparece em `OPEN` e em `TEAMS_SET` sem partida iniciada. Com D2 = C, só em `OPEN`.

### O que o jogador inscrito vê

Nada muda para ele: na página da pelada, o `RegistrationPanel` mostra a inscrição dele com a forma de pagamento e o status, como se ele mesmo tivesse se inscrito. Se a pelada ainda estiver `OPEN`, ele pode cancelar normalmente.

---

## 4. Implementação

### Configurações da pelada

Na página principal, o status continua visível como selo e, para ADMIN/SUPERADMIN, aparece ao lado
o ícone de engrenagem que leva para `/game-days/[id]/settings`. As ações de organizador deixam de
ocupar a página principal e ficam nessa rota:

- **Refazer times**, levando para o montador existente;
- **Editar pelada**, levando para o formulário existente;
- **Restaurar**, visível quando o status é `TEAMS_SET`, retornando a pelada para `OPEN`.

Restaurar é permitido para ADMIN e SUPERADMIN. A operação mantém as inscrições, remove times,
reservas e partidas agendadas, registra auditoria e publica a atualização em tempo real. Se alguma
partida já tiver começado, a operação é recusada.

### Arquivos

| Arquivo | Novo? | O quê |
| --- | --- | --- |
| `src/lib/admin-registration.ts` | novo | regras puras: pode inscrever? entra como reserva? pode remover? |
| `tests/admin-registration.test.ts` | novo | testes das regras |
| `src/lib/validation.ts` | altera | `adminRegistrationSchema` |
| `src/lib/audit-actions.ts` | altera | ações `REGISTRATION_ADDED_BY_ADMIN` e `REGISTRATION_REMOVED_BY_ADMIN` + rótulos |
| `src/services/registrations.ts` | novo | `listRegistrationCandidates`, `registerPlayersByAdmin`, `removeRegistrationByAdmin` |
| `src/app/api/game-days/[id]/registrations/candidates/route.ts` | novo | `GET` candidatos |
| `src/app/api/game-days/[id]/registrations/admin/route.ts` | novo | `POST` inscrição pelo organizador |
| `src/app/api/game-days/[id]/registrations/[registrationId]/route.ts` | altera | `DELETE` (D8 = A ou B) |
| `src/components/gameday/AdminRegistrationModal.tsx` + `src/hooks/useAdminRegistration.ts` | novos | botão + modal |
| `src/components/gameday/PaymentList.tsx` + `src/hooks/usePaymentList.ts` | altera | botão "Remover" (D8 = A) |
| `src/components/gameday/RemoveRegistrationModal.tsx` | novo | confirmação da remoção (D8 = A) |
| `src/app/(app)/game-days/[id]/page.tsx` | altera | renderiza o botão |
| `src/app/(app)/game-days/[id]/settings/page.tsx` | novo | ações de configuração da pelada |
| `src/app/api/game-days/[id]/restore/route.ts` | novo | restaura `TEAMS_SET` para `OPEN` |
| `src/services/gameday.ts` | altera | regra de restauração, auditoria e publicação |

> Os segmentos estáticos `registrations/candidates` e `registrations/admin` têm prioridade sobre `registrations/[registrationId]` no App Router; não há conflito de rota. Ninguém deve conseguir criar uma inscrição com id "candidates" ou "admin", porque os ids são `cuid()`.

### Passo 1. Regras puras (`src/lib/admin-registration.ts`)

```ts
export type GameDayPhase = "OPEN" | "TEAMS_SET" | "LIVE" | "FINISHED";

export type AdminRegistrationCheck =
  | { ok: true; asReserve: boolean }
  | { ok: false; error: string };

/** Pode inscrever `selectedCount` jogadores agora? Entram como reserva? */
export function checkAdminRegistration(input: {
  status: GameDayPhase;
  matchStarted: boolean; // existe partida com status diferente de SCHEDULED
  registeredCount: number; // todas as inscricoes, inclusive recusadas, como na rota do jogador
  maxPlayers: number;
  selectedCount: number;
}): AdminRegistrationCheck;

/** Vagas que sobram; nunca negativo. */
export function remainingSlots(registeredCount: number, maxPlayers: number): number;

export type RemovalCheck = { ok: true } | { ok: false; error: string };

export function checkAdminRemoval(input: {
  status: GameDayPhase;
  playerName: string;
  inTeam: boolean; // tem TeamPlayer em algum time desta pelada
  hasPlayed: boolean; // tem MatchPlayer em alguma partida desta pelada
}): RemovalCheck;
```

Regras de `checkAdminRegistration`, nesta ordem:

1. `selectedCount < 1` → "Escolha pelo menos um jogador."
2. `status === "FINISHED"` → "Esta pelada já foi encerrada."
3. Fase fora do permitido por D2 (só se D2 = B ou C): B → `LIVE` ou `matchStarted` dá "A pelada já começou. Não dá mais para inscrever."; C → qualquer coisa fora de `OPEN` dá "As inscrições desta pelada já foram encerradas."
4. Limite (D4 = A): se `registeredCount + selectedCount > maxPlayers`:
   - sem vagas: `A pelada está lotada (${registeredCount}/${maxPlayers}). Aumente o limite em "Editar pelada" para inscrever mais gente.`
   - com vagas: `Só cabem mais ${n} jogador(es). Aumente o limite em "Editar pelada" ou escolha menos gente.` (singular/plural certo: "Só cabe mais 1 jogador.").
   Com D4 = B, este passo não existe.
5. `ok: true`, com `asReserve = status !== "OPEN"`.

Regras de `checkAdminRemoval`, nesta ordem:

1. `FINISHED` → "Esta pelada já foi encerrada."
2. `hasPlayed` → `${playerName} já jogou nesta pelada. A inscrição não pode mais ser removida.`
3. `inTeam` → `${playerName} está num time. Tire ele do time em "Refazer times" antes de remover.`
4. `ok: true`.

Testes (`tests/admin-registration.test.ts`), no estilo de `tests/substitution.test.ts`:

- `OPEN` com vaga → `ok`, `asReserve: false`;
- `TEAMS_SET` e `LIVE` → `ok`, `asReserve: true` (D2 = A);
- `FINISHED` → erro;
- nenhum selecionado → erro;
- lotada (20/20) → mensagem "lotada"; 18/20 com 3 selecionados → "Só cabem mais 2 jogadores"; 19/20 com 2 → "Só cabe mais 1 jogador";
- exatamente até o limite (18/20 com 2) → `ok`;
- `remainingSlots(22, 20) === 0`;
- remoção: livre → `ok`; em time → erro com "Refazer times"; já jogou → erro (mesmo que também esteja em time, a mensagem de "já jogou" vence); encerrada → erro.
- Ajuste os testes às opções marcadas em D2 e D4.

### Passo 2. Validação e auditoria

Em `src/lib/validation.ts`:

```ts
export const adminRegistrationSchema = z.object({
  userIds: z.array(z.string().min(1)).min(1, "Escolha pelo menos um jogador.").max(50),
  paymentMethod: z.enum(["PIX", "ON_SITE"], { message: "Escolha a forma de pagamento." }),
  alreadyPaid: z.boolean().default(false), // D3 = A; com D3 = B, remova e force ON_SITE no servico
});
```

Em `src/lib/audit-actions.ts`, acrescente (e os rótulos em `AUDIT_ACTION_LABEL`):

- `REGISTRATION_ADDED_BY_ADMIN`: "Inscrição feita pelo organizador"
- `REGISTRATION_REMOVED_BY_ADMIN`: "Inscrição removida pelo organizador" (D8 = A ou B)

Confira se a tabela de auditoria (`AuditTable`) e o filtro de ação aceitam as ações novas sem mais mudanças.

### Passo 3. Serviço (`src/services/registrations.ts`)

Todas as funções que gravam rodam dentro de `withLock(\`clock:${gameDayId}\`, ...)` (de `src/lib/realtime.ts`), a mesma chave da partida e da substituição: assim a inscrição como reserva nunca se cruza com uma substituição permanente que reescreve `GameDayReserve`.

#### `listRegistrationCandidates(gameDayId)`

- 404 "Pelada não encontrada." se a pelada não existir.
- Usuários `active: true`, com `profile.completed: true` (D1 = A; com D1 = B, qualquer `active: true`), **sem** `Registration` nesta pelada.
- Devolve `{ userId, name, nickname, photoUrl, positionLabel, stars, profileCompleted }[]`, ordenado por nome. Nome: `profile.name`, senão `username`. `positionLabel` com `POSITION_LABEL` de `src/lib/labels.ts`, ou "Sem posição".
- Quem tem inscrição **recusada** não aparece como candidato (ele já está inscrito). Para trazê-lo de volta, o organizador usa "Confirmar" no modal "Pagamentos", que já funciona para linhas recusadas.

#### `registerPlayersByAdmin(gameDayId, actor, input)`

1. Tire ids repetidos de `input.userIds`.
2. Carregue a pelada com `_count.registrations` e se existe partida com status diferente de `SCHEDULED` (`matchStarted`). 404 se não existir.
3. Carregue os usuários pedidos com o mesmo filtro dos candidatos (ativo, perfil completo conforme D1). Se faltar algum: `badRequest("Há jogador que não pode ser inscrito: conta desativada ou perfil incompleto.")`.
4. Se algum já tiver inscrição nesta pelada: `conflict(\`${nome} já está inscrito nesta pelada.\`)` (se forem vários, cite o primeiro e "e mais N").
5. `checkAdminRegistration(...)`; se `ok: false`, `conflict(error)`.
6. Numa `prisma.$transaction`:
   - recontar as inscrições dentro da transação e repetir a checagem de limite (D4 = A), para dois organizadores ao mesmo tempo não estourarem o limite;
   - criar uma `Registration` por jogador: `paymentMethod: input.paymentMethod`, `amountCents: gameDay.pricePerPlayerCents`, `receiptUrl: null`; com `alreadyPaid` (D3 = A): `paymentStatus: "CONFIRMED"`, `confirmedById: actor.id`, `confirmedAt: new Date()`;
   - se `asReserve`: `gameDayReserve.createMany({ data, skipDuplicates: true })`.
   - Com D9 = B, gravar `registeredById: actor.id`.
7. Fora da transação: uma auditoria por inscrição (`REGISTRATION_ADDED_BY_ADMIN`, entidade `Registration`, `summary: \`${actor.name ?? actor.username} inscreveu ${nome} em ${gameDay.title}\``, `after: { ...registration, asReserve }`).
8. `publishGameDay(gameDayId, "registration-created")`, que atualiza o painel e a tela ao vivo pelo SSE.
9. Com D10 = B: enviar o e-mail depois de tudo gravado, com `try/catch` e `console.error` em caso de falha (veja `src/lib/mail/`). Template novo em `src/lib/mail/templates.ts`.
10. Devolve `{ asReserve, created: { registrationId, userId, name }[] }`.

#### `removeRegistrationByAdmin(gameDayId, registrationId, actor)` (D8 = A ou B)

1. Inscrição com o usuário; 404 "Inscrição não encontrada." se não existir ou não for desta pelada.
2. `inTeam`: existe `TeamPlayer` com `userId` em algum `Team` desta pelada. `hasPlayed`: existe `MatchPlayer` com `userId` em alguma `Match` desta pelada.
3. `checkAdminRemoval(...)`; se `ok: false`, `conflict(error)`.
4. Numa transação: apagar a `Registration` e a linha de `GameDayReserve` do jogador nesta pelada, se houver.
5. Auditoria `REGISTRATION_REMOVED_BY_ADMIN` com `before: registration`. `publishGameDay(gameDayId, "registration-removed")`.

> Por que "já jogou" bloqueia: a substituição permanente guarda as reservas anteriores em `rosterBefore` para o desfazer. Quem nunca jogou não aparece em nenhuma substituição, então removê-lo não quebra um desfazer futuro.

### Passo 4. Rotas

- `GET /api/game-days/[id]/registrations/candidates`: `requireAdmin()`; devolve `{ candidates }`.
- `POST /api/game-days/[id]/registrations/admin`: `requireAdmin()`; `adminRegistrationSchema.parse(await req.json())`; chama o serviço. **Não** chama `getSystemSettings().registrationOpen` (D5 = A). Com D5 = B, `conflict("As inscrições estão fechadas no momento.")` quando a chave estiver desligada.
- `DELETE /api/game-days/[id]/registrations/[registrationId]`: `requireAdmin()`; chama `removeRegistrationByAdmin`. Fica no mesmo arquivo do `PATCH` de pagamento.

Todas com `export const dynamic = "force-dynamic";`, como as vizinhas.

### Passo 5. Hook `useAdminRegistration(gameDayId)`

Estado e ações:

- `open`, `openModal`, `closeModal`.
- Candidatos: busca **quando o modal abre** (não na carga da página), com estados `loading` / `error` / `ready`, como `useTeamSummary`. Busca de novo a cada abertura (a lista muda quando alguém se inscreve).
- `query` + `filtered` (nome e apelido, como `usePlayerEvaluation`).
- `selected: Set<string>` + `toggle(userId)`. Com D4 = A, não deixa marcar além de `remainingSlots`; ao tentar, mostra a linha "Não há mais vagas. Aumente o limite em Editar pelada." no rodapé do modal.
- `paymentMethod` (padrão `"ON_SITE"`) e `alreadyPaid` (padrão `false`) (D3 = A).
- `submit()`: `POST`; em caso de sucesso fecha o modal, limpa seleção e busca, `router.refresh()` e mostra o toast:
  - um jogador: "Léo inscrito." / como reserva: "Léo inscrito como reserva.";
  - vários: "3 jogadores inscritos." / "3 jogadores inscritos como reserva.";
  - `tone: "success"`, `actionLabel: "Desfazer"`, `onAction`: `DELETE` de cada `registrationId` criado (em sequência), depois `router.refresh()` e toast "Inscrição desfeita." (ou o erro devolvido, ex.: se nesse meio-tempo o jogador foi colocado num time). Sem D8 = A/B, sem `actionLabel`.
  - Em caso de erro: mostra a mensagem dentro do modal (em `rose`), sem fechar.
- `busy` enquanto envia; o botão de confirmar fica desabilitado.

### Passo 6. Componente `AdminRegistrationModal`

Props: `gameDayId`, `status`, `matchStarted`, `registeredCount`, `maxPlayers`. A página já tem esses dados.

Renderiza o botão e, como irmão, o modal:

- **Botão (D7 = A):** `Button variant="secondary" size="lg" className="w-full"` com ícone `UserPlus` e o texto "Inscrever jogadores".
- **Modal** `title="Inscrever jogadores"`, `className="flex max-h-[85dvh] max-w-md flex-col"` (igual ao de Pagamentos):
  1. Aviso da fase (tabela da seção 3), em `rounded-xl bg-amber-500/10 px-3 py-2 text-sm text-amber-300`, só fora de `OPEN`.
  2. Linha de vagas (D4 = A): "14/20 inscritos · 6 vagas" (`text-xs text-slate-400`). Com seleção: "14/20 inscritos · 2 de 6 vagas escolhidas".
  3. `Input` de busca, `placeholder="Buscar por nome ou apelido"`, `type="search"`.
  4. Lista com rolagem interna (`min-h-0 flex-1 overflow-y-auto`). Cada linha é um `<button type="button" role="checkbox" aria-checked={...}>` com `touch-target`: avatar + nome (apelido entre parênteses, se houver) + posição + `Stars`, e um indicador de marcado à direita (círculo vazio / `Check` em `bg-pitch-500`). Linha marcada com `bg-pitch-500/10`. **Não** use `PlayerChip` aqui, porque ele abre o modal do jogador ao tocar; monte a linha com `Avatar` e `Stars` de `src/components/Player.tsx`.
  5. Estados vazios: carregando → `SkeletonChipList rows={4}` (`src/components/Skeleton.tsx`); erro → mensagem + botão "Tentar de novo"; sem candidatos → "Todo mundo já está inscrito nesta pelada."; busca sem resultado → "Ninguém com esse nome.".
  6. **Pagamento (D3 = A):** controle segmentado de duas opções (dois botões com `aria-pressed`, no estilo do `PreferencesForm`): "No local" e "PIX". Abaixo, um checkbox grande "Já recebi o pagamento". Texto de apoio: "Sem marcar, o pagamento fica pendente em Pagamentos."
  7. Rodapé fixo do modal: mensagem de erro (se houver) e `Button size="lg" className="w-full"`: "Inscrever jogador" (0 ou 1 marcado) / "Inscrever 3 jogadores"; desabilitado sem seleção ou com `busy`.
- Esc e clique no fundo fecham e descartam a seleção.

### Passo 7. Remoção no modal "Pagamentos" (D8 = A)

- Em `usePaymentList`: estado `removing: PaymentRow | null` e ação `remove(row)` que chama o `DELETE`, mostra o toast "Inscrição de Léo removida." (`tone: "neutral"`), fecha a confirmação e faz `router.refresh()`. Em caso de erro (ex.: "Léo está num time..."), toast `tone: "error"` com a mensagem do servidor.
- Em `PaymentList`: em cada linha, depois dos botões de pagamento, um `Button variant="ghost" size="sm"` com `Trash2` e `aria-label={\`Remover inscrição de ${row.name}\`}`. O `onClose` do modal de Pagamentos também ignora o Esc enquanto `removing` estiver aberto (como já faz com `viewing` e `rejecting`).
- `RemoveRegistrationModal` (irmão, como `RejectReasonModal`): título "Remover inscrição", texto "Remover Léo da pelada? A inscrição e o pagamento dele saem da lista.", botões "Cancelar" (`secondary`) e "Remover" (`variant="danger"`, que já existe em `src/components/ui/Button.tsx`).
- O botão aparece em todas as linhas; quem decide se pode é o servidor (as regras dependem de time e partidas, que a lista não conhece).

### Passo 8. Página da pelada

Em `src/app/(app)/game-days/[id]/page.tsx`:

- A consulta já traz `matches` com `status != SCHEDULED` (`take: 1`): use `gameDay.matches.length > 0` como `matchStarted` (é o mesmo `teamsLocked`, menos o caso `FINISHED`).
- No bloco do admin, troque `<PaymentList ... />` por um `<div className="grid gap-2">` com `PaymentList` e, logo abaixo (D7 = A), `AdminRegistrationModal` quando a fase permitir (D2). Com D7 = B, o botão vai para dentro do modal de Pagamentos, no topo, como um `Button variant="outline" size="sm"` "Inscrever jogadores"; nesse caso o modal de inscrição é irmão do de Pagamentos, e Pagamentos fecha ao abrir o de inscrição.
- `registeredCount = gameDay.registrations.length`.

---

## 5. Cenários BDD

Escritos para as opções recomendadas. Se o Gabriel marcar outra opção, ajuste os cenários afetados e registre no relatório.

```gherkin
# language: pt
Funcionalidade: Organizador inscreve jogadores na pelada
  Como organizador da pelada
  Quero inscrever jogadores que não conseguiram se inscrever sozinhos
  Para que eles entrem no sorteio e a pelada aconteça com os times certos

  Contexto:
    Dado que sou organizador (ADMIN)
    E a pelada "Pelada de quinta" tem 14 inscritos e limite de 20 jogadores
    E "Léo", "Rafa" e "Duda" têm conta com perfil completo e não estão inscritos

  Cenário: Inscrever vários jogadores com as inscrições abertas
    Dado que a pelada está com as inscrições abertas
    Quando abro "/game-days/{id}"
    E toco em "Inscrever jogadores"
    Então vejo "14/20 inscritos · 6 vagas"
    E vejo "Léo", "Rafa" e "Duda" na lista, mas não vejo quem já está inscrito
    Quando marco "Léo" e "Rafa"
    Então o botão mostra "Inscrever 2 jogadores"
    Quando toco em "Inscrever 2 jogadores"
    Então o modal fecha
    E aparece o toast "2 jogadores inscritos." com "Desfazer"
    E o botão "Pagamentos" passa a contar "Léo" e "Rafa" como aguardando, pagamento "No local"

  Cenário: Inscrito pelo organizador entra no sorteio
    Dado que inscrevi "Léo" pelo modal
    Quando toco em "Montar times" e sorteio
    Então "Léo" está em algum time ou nas reservas

  Cenário: Buscar pelo apelido
    Dado que o modal "Inscrever jogadores" está aberto
    Quando digito "dud" na busca
    Então vejo só "Duda" na lista

  Cenário: Já recebi o pagamento (D3 = A)
    Dado que o modal "Inscrever jogadores" está aberto
    Quando marco "Léo", escolho "PIX" e marco "Já recebi o pagamento"
    E toco em "Inscrever jogador"
    Então no modal "Pagamentos" "Léo" aparece como "Confirmado", forma "PIX"

  Cenário: Desfazer pelo toast (D8 = A)
    Dado que acabei de inscrever "Léo" e "Rafa"
    Quando toco em "Desfazer" no toast
    Então "Léo" e "Rafa" não estão mais inscritos
    E aparece o toast "Inscrição desfeita."

  Cenário: Limite de vagas (D4 = A)
    Dado que a pelada tem 19 inscritos e limite de 20
    Quando abro "Inscrever jogadores"
    Então vejo "19/20 inscritos · 1 vaga"
    Quando marco "Léo"
    E tento marcar "Rafa"
    Então "Rafa" não fica marcado
    E vejo "Não há mais vagas. Aumente o limite em Editar pelada."

  Cenário: Pelada lotada
    Dado que a pelada tem 20 inscritos e limite de 20
    Quando abro "Inscrever jogadores"
    Então vejo "20/20 inscritos · 0 vagas"
    E nenhum jogador pode ser marcado

  Cenário: Times já montados viram reserva (D2 = A)
    Dado que os times já foram sorteados e nenhuma partida começou
    Quando abro "Inscrever jogadores"
    Então vejo o aviso "Os times já foram montados. Quem você inscrever entra como reserva; para colocá-lo num time, use Refazer times."
    Quando inscrevo "Léo"
    Então aparece o toast "Léo inscrito como reserva."
    E "Léo" aparece em "Reservas" na página da pelada
    Quando abro "Refazer times"
    Então "Léo" aparece com "Reserva" no seletor e posso colocá-lo num time

  Cenário: Jogador atrasado com a pelada rolando (D2 = A)
    Dado que a pelada está ao vivo e a partida 3 está em andamento
    E o painel ao vivo está aberto em outra aba
    Quando inscrevo "Léo" pela página da pelada
    Então aparece o toast "Léo inscrito como reserva."
    E, sem recarregar o painel, "Léo" aparece entre as reservas no modal de substituição
    Quando faço a substituição de um jogador do Time A por "Léo" "até o fim da pelada"
    Então "Léo" passa a jogar pelo Time A

  Cenário: Chave global de inscrições desligada (D5 = A)
    Dado que o superadmin desligou "Inscrições abertas" em "/admin/system"
    Quando inscrevo "Léo" pelo modal
    Então a inscrição funciona normalmente

  Cenário: Pelada encerrada
    Dado que a pelada foi encerrada
    Quando abro "/game-days/{id}"
    Então não vejo o botão "Inscrever jogadores"

  Cenário: O jogador vê a inscrição feita pelo organizador
    Dado que o organizador me inscreveu com pagamento "No local" pendente
    Quando abro "/game-days/{id}" com a minha conta
    Então vejo minha inscrição com "No local" e "Aguardando"
    E apareço na lista "Quem vai"

  Cenário: Remover uma inscrição (D8 = A)
    Dado que "Léo" está inscrito e ainda não está em nenhum time
    Quando abro "Pagamentos" e toco em remover a inscrição de "Léo"
    E confirmo em "Remover"
    Então "Léo" sai da lista de Pagamentos
    E aparece o toast "Inscrição de Léo removida."

  Cenário: Não remove quem já está num time
    Dado que "Léo" está no Time A
    Quando tento remover a inscrição de "Léo"
    Então vejo o erro "Léo está num time. Tire ele do time em \"Refazer times\" antes de remover."
    E "Léo" continua inscrito

  Cenário: Não remove quem já jogou
    Dado que "Léo" entrou por substituição na partida 2
    Quando tento remover a inscrição de "Léo"
    Então vejo o erro "Léo já jogou nesta pelada. A inscrição não pode mais ser removida."

  Cenário: Jogador comum não inscreve ninguém
    Dado que estou logado como jogador (USER)
    Quando abro "/game-days/{id}"
    Então não vejo o botão "Inscrever jogadores"
    Quando chamo "POST /api/game-days/{id}/registrations/admin"
    Então recebo 403
    Quando chamo "GET /api/game-days/{id}/registrations/candidates"
    Então recebo 403

  Cenário: Jogador já inscrito, pela API
    Dado que "Léo" já está inscrito
    Quando o organizador chama "POST /api/game-days/{id}/registrations/admin" com "Léo"
    Então recebe 409 com "Léo já está inscrito nesta pelada."
    E nenhuma inscrição nova é criada

  Cenário: Auditoria
    Dado que inscrevi "Léo"
    Quando abro "/admin/audit"
    Então vejo "Inscrição feita pelo organizador" com "inscreveu Léo em Pelada de quinta"
```

---

## 6. Ordem de execução e commits

Trabalhe numa branch nova a partir do `main` atualizado: `feat/inscricao-pelo-organizador`.

| # | Etapa | Commit sugerido |
| --- | --- | --- |
| 1 | Passo 1 (regras puras) | `feat(gameday): regras da inscricao pelo organizador` e `test(gameday): regras da inscricao pelo organizador` |
| 2 | Passos 2 a 4 (validação, auditoria, serviço, rotas) | `feat(gameday): api de inscricao pelo organizador` |
| 3 | Passos 5, 6 e 8 (modal e página) | `feat(gameday): modal para inscrever jogadores` |
| 4 | Passo 7 (remoção, D8 = A) | `feat(gameday): remover inscricao pelo organizador` |
| 5 | Só se D9 = B: migration + selo | `feat(gameday): selo de inscrito pelo organizador` |

Commits pequenos, mensagens em português sem acentos no estilo do histórico. **Não faça push nem abra PR**; o Gabriel revisa antes. **Não commite este plano** nem nada fora do escopo; use `git add` com caminhos explícitos.

---

## 7. Verificação

Ao final de cada etapa:

1. `npm run typecheck` sem erros.
2. `npm test` passando (incluindo `tests/admin-registration.test.ts`).
3. No navegador, percorra os cenários BDD. Teste em largura de celular (375px). Tire screenshots dos estados principais e salve em `docs/verificacoes/inscricao-organizador/` (ex.: `modal-aberto.png`, `modal-selecionados.png`, `toast-desfazer.png`, `aviso-reserva.png`, `remover-confirmacao.png`).

Ambiente local (Windows), coisas que já custaram tempo:

- O container `voacraque-app-dev` costuma já estar servindo o projeto em `localhost:3000` com hot-reload e o banco `voacraque-db-dev` na porta 5433. Nesse caso **não** rode `npm run dev` nem `preview_start` com nome (colide na 3000): abra o navegador com `preview_start` passando a `url` `http://localhost:3000`.
- O Postgres nativo do Windows ocupa a 5432. O `.env.local` (fora do git) já aponta `DATABASE_URL` para a 5433 e `MAIL_DRIVER=console`. Scripts `tsx` só leem o `.env`: rode com `(set -a; source .env.local; set +a; npx tsx ...)`. Se o Docker Desktop estiver fechado (`docker ps` falha), avise o Gabriel em vez de mexer no Postgres nativo.
- Login de organizador de teste: `adminteste` / `adminteste` (do `prisma/seed-pelada-teste.ts`). Os jogadores de teste do mesmo seed servem como candidatos; para ter candidatos não inscritos, crie uma pelada nova pelo app.
- O painel do navegador embutido pode ficar oculto e a página não hidrata até um `screenshot`. Cliques por coordenada no viewport de 375px podem cair no lugar errado: para testar lógica, clique pelo DOM e confira com `document.elementFromPoint`.
- Antes de testes que gravam dados, faça um backup: `docker exec voacraque-db-dev pg_dump -U voacraque -d voacraque --clean --if-exists` para um arquivo temporário. Não restaure o dump inteiro (reverteria os tokens de sessão do navegador); restaure só o que mudou.
- Para o cenário do jogador atrasado, use duas abas: o painel ao vivo numa e a página da pelada na outra.
- Para os cenários de 403, use uma sessão de jogador comum (`jogadorteste1`, senha `PLAYER_PASSWORD` do seed).

---

## 8. Fora do escopo

Anote no relatório se achar que algum destes merece uma tarefa própria, mas não implemente:

- Convidados sem conta (D1 = C).
- Inscrever pelo painel ao vivo (o botão fica só na página da pelada).
- O organizador anexar comprovante PIX em nome do jogador.
- Editar a forma de pagamento de uma inscrição existente.
- Mexer na inscrição do próprio jogador (`POST`/`DELETE` em `/registrations`), que continua igual.
- Refatorar `PaymentList` além do botão de remover.

---

## 9. Relatório final

Ao terminar, entregue ao Gabriel:

1. Quais decisões da seção 2 foram seguidas (e, se alguma não pôde ser, por quê).
2. Lista de commits.
3. Cenários BDD verificados no navegador, com os screenshots, e qualquer cenário que não passou, com o motivo.
4. Decisões de implementação tomadas por conta própria.
5. Limitações conhecidas.
6. Sugestões de próximas tarefas.
