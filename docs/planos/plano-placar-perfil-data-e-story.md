# Plano: placar estável, foto do perfil, seletor de data, padrões e ciclo da pelada, comprovante e story

> **Para o Gabriel:** leia a seção [Decisões](#2-decisões-para-o-gabriel). As opções recomendadas já vêm marcadas com `[x]`. Para escolher outra, mova o `x`. Se quiser algo diferente de todas, escreva embaixo da decisão. Os cenários BDD de cada funcionalidade mostram como ela vai se comportar na prática; se algum não bater com o que você imaginou, corrija o cenário, porque ele vira o critério de aceite.
>
> **Para o Sonnet (executor):** este documento é a especificação. Siga as opções marcadas com `[x]` na seção 2. Os cenários BDD são critérios de aceite: cada um precisa ser verdadeiro ao final. Se o código contradisser alguma premissa daqui, pare e pergunte antes de seguir por outro caminho. Detalhes de implementação que o documento não cobre, decida, siga e registre no relatório final.

> **Revisão de 25/10/2026 (estado da `main` em `ff672d2`):** o plano do MMR (`docs/planos/plano-mmr-e-ranking.md`) foi executado e mergeado na `main` pelo PR #14. O que isso mudou aqui:
>
> - **D12 resolvida:** a branch sai da `main`. O selo MVP (`GameDayPlayerStats.mvp`) já está lá.
> - **`buildGameDayStats(gameDayId, { canSeeMmr })`** agora recebe opções e devolve `mvp` e `mmrDelta` (F6).
> - **`finishGameDay` aplica o MMR** na mesma transação (`applyGameDayRatings`) e só encerra com `updateMany` condicional ao status. Encerrar uma pelada que nem começou hoje também a marca como "MMR não aplicado" (`ratedAt` + `ratingSkippedReason`) e grava essa auditoria. F10 passa a recusar isso de vez (passos 4, 5 e 10).
> - **Não há mais mudanças do Gabriel em andamento:** a migration `20261020000000_drop_stars_voters` nunca entrou. A `20261016000000_player_rating` foi editada no lugar e é a última da `main`. A migration de F10 vem depois dela (seção 13 e F10).
> - **Dados de teste:** `prisma/seed-ranking-mmr.ts` (`npm run db:seed:ranking-mmr`) cria 10 peladas encerradas, com MMR e MVP. Serve para conferir F6 (seção 14).
>
> As demais premissas (arquivos, rotas, ciclo de vida, `START` promovendo a pelada para `LIVE`, trava dos times, `NEW_GAMEDAY` com 10 min e 5 por time, chave PIX opcional, envio imediato da foto e do comprovante) foram conferidas na `main` e continuam valendo.

A numeração F1–F6 segue a primeira lista de ideias do Gabriel. O item 2 (organizador inscrever e remover jogadores) já existe e fica fora deste plano; veja [F2](#f2-inscrever-e-remover-jogadores-já-existe). F7–F10 vêm da segunda lista (23/10), na mesma ordem: F7 = item 1 (iniciar pelada), F8 = item 2 (chave PIX obrigatória), F9 = item 3 (comprovante só na confirmação), F10 = item 4 (cancelar pelada).

---

## Sumário

1. [Contexto e padrões do projeto](#1-contexto-e-padrões-do-projeto)
2. [Decisões para o Gabriel](#2-decisões-para-o-gabriel)
3. [F1. Placar sem números pulando](#f1-placar-sem-números-pulando)
4. [F2. Inscrever e remover jogadores (já existe)](#f2-inscrever-e-remover-jogadores-já-existe)
5. [F3. Foto do perfil: zoom, troca só ao salvar e aviso ao sair](#f3-foto-do-perfil-zoom-troca-só-ao-salvar-e-aviso-ao-sair)
6. [F4. Seletor de data e hora](#f4-seletor-de-data-e-hora)
7. [F5. Padrão de 8 minutos e 4 por time](#f5-padrão-de-8-minutos-e-4-por-time)
8. [F6. Novo design do story de desempenho](#f6-novo-design-do-story-de-desempenho)
9. [F7. Botão "Iniciar pelada"](#f7-botão-iniciar-pelada)
10. [F8. Chave PIX obrigatória](#f8-chave-pix-obrigatória)
11. [F9. Comprovante enviado só ao confirmar a inscrição](#f9-comprovante-enviado-só-ao-confirmar-a-inscrição)
12. [F10. Cancelar pelada no lugar de encerrar antes de começar](#f10-cancelar-pelada-no-lugar-de-encerrar-antes-de-começar)
13. [Ordem de execução e commits](#13-ordem-de-execução-e-commits)
14. [Verificação](#14-verificação)
15. [Fora do escopo](#15-fora-do-escopo)
16. [Relatório final](#16-relatório-final)

---

## 1. Contexto e padrões do projeto

O Voa Craque organiza peladas de futsal: inscrição com pagamento, sorteio de times, painel ao vivo operado pelo organizador na beira da quadra, ranking e MMR (o MMR já está na `main`: encerrar a pelada aplica o MMR, e o `/ranking` tem a aba Geral). Este plano junta ajustes que saíram do uso real: F1–F6 são pequenos e independentes, e F7–F10 mexem no ciclo de vida da pelada e no pagamento.

Stack: Next.js 16 (App Router), React 19, TypeScript, Prisma 7, PostgreSQL, Tailwind 4, lucide-react, zod, vitest. **Não adicione dependências no `package.json`.** (O `next/font` da D11 já vem com o Next; não é dependência nova.) A única migration obrigatória do plano é a de F10 (status `CANCELED`); veja a seção 14 antes de criá-la.

### Rotas e arquivos envolvidos

| Funcionalidade | Rota | Arquivos principais |
| --- | --- | --- |
| F1 | `/game-days/[id]/panel` e `/game-days/[id]/live` | `src/components/live/Scoreboard.tsx`, `src/components/live/LivePanel.tsx` (`TeamCard`), `src/components/live/MatchResultCard.tsx`, `src/components/Skeleton.tsx` |
| F3 | `/profile` (e `/onboarding`, que usa o mesmo formulário) | `src/components/forms/ProfileForm.tsx`, `src/hooks/useProfileForm.ts`, `src/components/Player.tsx` (`Avatar`) |
| F4 | `/game-days/new` e `/game-days/[id]/edit` | `src/components/forms/GameDayForm.tsx`, `src/hooks/useGameDayForm.ts` |
| F5 | `/game-days/new` | `src/hooks/useGameDayForm.ts` (`NEW_GAMEDAY`) |
| F6 | `/game-days/[id]` (botão "Compartilhar meu desempenho") | `src/lib/story-card.ts`, `src/hooks/useStoryShare.ts`, `src/components/gameday/ShareStoryButton.tsx`, `src/services/gameday-stats.ts` (`buildGameDayStats(id, { canSeeMmr })`, com `mvp`) |
| F7 | `/game-days/[id]`, `/game-days/[id]/panel`, `/game-days/[id]/live`, `/` | `src/app/(app)/game-days/[id]/page.tsx`, `src/services/gameday.ts`, `src/services/match.ts` (`START`), `src/services/teams.ts` (`assertTeamsEditable`), `src/app/(app)/game-days/[id]/settings/page.tsx` |
| F8 | `/game-days/new` e `/game-days/[id]/edit` | `src/lib/validation.ts` (`gameDaySchema`), `src/components/forms/GameDayForm.tsx`, `src/app/(app)/game-days/new/page.tsx` |
| F9 | `/game-days/[id]` (cartão "Entrar na pelada") | `src/components/gameday/RegistrationPanel.tsx`, `src/hooks/useRegistrationPanel.ts`, `src/components/gameday/ReceiptModal.tsx` |
| F10 | `/game-days/[id]` e `/game-days/[id]/settings` | `prisma/schema.prisma` (`GameDayStatus`), `src/services/gameday.ts` (`finishGameDay`, que chama `applyGameDayRatings` de `src/services/rating.ts`), `src/components/gameday/FinishGameDayButton.tsx`, `src/components/live/LivePanel.tsx`, `src/lib/labels.ts`, `src/lib/admin-registration.ts`, `src/app/(app)/page.tsx` |

### Ciclo de vida da pelada hoje (premissas confirmadas no código)

| Status | Rótulo | Como entra | O que muda com este plano |
| --- | --- | --- | --- |
| `OPEN` | "Inscrições abertas" | ao criar; ou "Restaurar" a partir de `TEAMS_SET` | "Encerrar pelada" some (F10) |
| `TEAMS_SET` | "Times definidos" | sorteio ou montagem manual (`src/services/teams.ts`), que também cria a primeira partida (`ensureOpeningMatch`) | o botão do painel vira "Iniciar pelada" (F7); "Encerrar pelada" some (F10) |
| `LIVE` | "Rolando agora" | hoje: automaticamente, quando o organizador dá `START` na primeira partida (`src/services/match.ts`) | passa a entrar só pelo "Iniciar pelada" (F7) |
| `FINISHED` | "Encerrada" | "Encerrar pelada" (`finishGameDay`), que na mesma transação aplica o MMR (`applyGameDayRatings`) | só entra depois do primeiro apito (F10, D19) |
| `CANCELED` (novo) | "Cancelada" | "Cancelar pelada" nas configurações (F10) | novo |

Hoje "Refazer times" e "Restaurar" travam quando alguma partida sai de `SCHEDULED` (`assertTeamsEditable` e `teamsLocked` na página de configurações). Não há status de pelada cancelada: o único jeito de tirar uma pelada do ar é "Encerrar", mesmo antes de qualquer partida. Com o MMR na `main`, encerrar uma pelada sem partida também roda `applyGameDayRatings`: sem partida encerrada com escalação, a pelada é marcada como não contabilizada (`ratedAt` + `ratingSkippedReason` "A pelada não teve partidas encerradas com escalação para contabilizar.") e a auditoria ganha um "MMR da pelada não aplicado".

### Padrões que a implementação deve seguir

- **Componente + hook:** a lógica de estado de um componente fica num hook em `src/hooks/useNomeDoComponente.ts` (ex.: `ProfileForm` + `useProfileForm`, `ShareStoryButton` + `useStoryShare`). Siga isso nos componentes novos.
- **Módulo puro + teste:** regra sem banco e sem DOM fica em `src/lib/*.ts`, testada em `tests/*.test.ts` com vitest (ex.: `team-label.ts`, `live-now.ts`). Módulos puros não importam Prisma nem React.
- **Modais:** use `Modal` de `src/components/ui` (folha que sobe no celular, centralizada no desktop, Esc, clique no fundo, X). Modais secundários são **irmãos** do principal, não filhos (o `Modal` anima com `transform`, e um `fixed` dentro dele ficaria preso ao cartão; veja o comentário em `PaymentList.tsx`). Confirmação destrutiva: siga `src/components/gameday/RemoveRegistrationModal.tsx`.
- **Botões:** `Button` com `variant` `primary` | `secondary` | `ghost` | `danger` | `outline` e `size` `sm` | `md` | `lg`. Campos com o visual de `src/components/ui/controlStyles.ts`.
- **Toast:** `useToast().show({ message, tone })`.
- **Camadas (z-index):** header e tab bar `z-40`; barra fixa do placar no painel `z-30` (`z-46` durante o destaque do Retomar); atalho ao vivo `z-35`; modais `z-50`; toast `z-60`.
- **Paleta:** `pitch` (verde) para ação/sucesso, `night` para fundos, `rose` para erro, `amber` para alerta, `teamColor(nome)` de `src/lib/labels.ts` para times.
- **Toque:** todo alvo de toque com pelo menos 44px (`touch-target` ou `size="lg"`). O uso real é no celular, em 375px.
- **Nomes de time:** sempre por `useTeamName()` / `<TeamName>` (preferência letras/números).
- **Idioma:** textos de interface em português com acentos. Comentários de código em português **sem** acentos, no tom dos existentes. Comente só o que não é óbvio.

---

## 2. Decisões para o Gabriel

As recomendadas já estão marcadas. Cada decisão diz o que muda no código para o Sonnet saber o que fazer com cada escolha.

### D1 (F1). Onde fica o status da partida ("Em andamento", "Pausada")?

- [x] **A (recomendado):** continua embaixo do relógio, numa caixa de largura fixa. Muda só o necessário para nada se mexer.
- [ ] B: sobe para a linha de cima, ao lado do número da partida ("Partida 3 · Pausada"). O meio do placar fica só com o relógio, que pode crescer um pouco. Muda o lugar onde o organizador está acostumado a olhar.

### D2 (F3). No modo de visualização, o que acontece ao tocar no avatar **sem foto** (só as iniciais)?

- [x] **A (recomendado):** nada. Sem foto, o avatar não é botão; para adicionar, o caminho é o lápis "Editar". Fica uma regra só: fora da edição, a foto nunca muda.
- [ ] B: entra no modo de edição e já abre o seletor de arquivo.

### D3 (F3). Em quais saídas aparece o "Descartar alterações?"

- [x] **A (recomendado):** ao tocar em "Cancelar", em qualquer link do app (header, tab bar, menu, atalho ao vivo) e em "Sair" (logout). Ao fechar ou recarregar a aba, aparece o aviso **nativo** do navegador (o navegador não deixa usar um modal próprio nesse caso, e o texto é dele). O botão/gesto **voltar** do navegador não é interceptado.
- [ ] B: tudo da A **e** o voltar do navegador. Exige empilhar uma entrada falsa no histórico enquanto há alteração pendente; funciona, mas convive mal com o roteador do Next e pode deixar o "voltar" com um passo a mais.

### D4 (F3). Quais botões tem o modal "Descartar alterações?"

- [x] **A (recomendado):** "Descartar" (vermelho) e "Continuar editando".
- [ ] B: também "Salvar e sair". Mais um caminho para testar (o salvar pode falhar no meio da saída).

### D5 (F4). Como o seletor de data e hora abre?

- [x] **A (recomendado):** o campo vira um botão ("Qui, 23 de out. · 19:00"); tocar abre uma folha (`Modal`) com calendário do mês, horas e minutos em botões grandes e um "Confirmar". Cabe bem no celular e não empurra o resto do formulário.
- [ ] B: o calendário e os horários abrem embutidos logo abaixo do campo, empurrando os outros campos para baixo.

### D6 (F4). Pode escolher dia que já passou?

- [x] **A (recomendado):** não. Dias anteriores a hoje aparecem apagados e sem clique. Ao editar uma pelada cuja data já passou, a data gravada continua aparecendo e selecionada; só não dá para escolher outro dia passado.
- [ ] B: pode, com o aviso em amarelo "Essa data já passou." abaixo do campo.

### D7 (F5). Onde mudar o padrão de 8 minutos e 4 por time?

- [x] **A (recomendado):** só nos valores iniciais do formulário de nova pelada (`NEW_GAMEDAY`). Sem migration: o formulário sempre manda os dois valores, então o `@default` do banco nunca é usado pelo app.
- [ ] B: também nos `@default` do `schema.prisma` (`matchDurationSec 480`, `teamSize 4`), com migration. Só muda algo para quem criar pelada fora do app (seeds, scripts).

### D8 (F6). Quais formatos de imagem?

- [x] **A (recomendado):** só o story vertical (1080×1920), redesenhado.
- [ ] B: story e quadrado (1080×1080, para feed e WhatsApp), com um seletor "Story | Quadrado" no modal. Dobra o trabalho de layout.

### D9 (F6). Qual número ganha o destaque grande do cartão?

- [x] **A (recomendado):** o melhor número de cada um: **gols** se fez pelo menos 1; senão **vitórias** se venceu pelo menos 1; senão **partidas jogadas**. O aproveitamento continua no cartão, menor. Hoje quem não venceu nenhuma recebe "0%" gigante em verde, o que ninguém quer postar.
- [ ] B: aproveitamento sempre, como hoje.

### D10 (F6). Mostrar a campanha partida a partida ("V 2x1 · D 0x2 · E 1x1")?

- [ ] **A (recomendado):** sim, uma faixa de bolinhas coloridas (V verde, E cinza, D vermelho) com o placar embaixo. Exige que `buildGameDayStats` devolva as partidas de cada jogador (só leitura, sem migration).
- [x] B: não; só os totais.

### D11 (F6). Fonte do cartão

- [x] **A (recomendado):** uma fonte esportiva condensada (Barlow Condensed, licença OFL) carregada com `next/font/google` **só** no componente do story, e usada no canvas depois de `document.fonts.load`. Se a fonte não carregar em 1,5s, o cartão sai com `system-ui`. O `next build` baixa a fonte uma vez (o build já precisa de internet para o `npm ci`) e a serve do próprio domínio.
- [ ] B: continua `system-ui`, só com pesos e tamanhos melhores. A letra muda conforme o celular de quem gera.

### D12. De onde sai a branch?

**Resolvida (25/10):** da `main`. O MMR entrou na `main` pelo PR #14, então o selo **MVP** (`GameDayPlayerStats.mvp`) que o cartão de F6 usa já está lá, e não há PR anterior para esperar. As opções antigas (sair de `feat/mmr-e-ranking` ou da `main` sem o MVP) deixaram de fazer sentido.

### D13 (F7). E se alguém abrir o painel (ou a tela ao vivo) pelo endereço antes de a pelada ser iniciada?

- [x] **A (recomendado):** volta para a página da pelada (`/game-days/[id]`), onde está o "Iniciar pelada". Vale para o painel do organizador e para a tela do espectador, com a pelada em `OPEN`, `TEAMS_SET` ou `CANCELED`. Um caminho só para iniciar.
- [ ] B: o painel mostra um cartão "A pelada ainda não começou" com o mesmo botão "Iniciar pelada"; o espectador vê "A pelada ainda não começou" na tela ao vivo.

### D14 (F7). O jogador vê o motivo de "Acompanhar ao vivo" estar desabilitado?

- [x] **A (recomendado):** sim, uma linha curta abaixo do botão: "Libera quando o organizador iniciar a pelada."
- [ ] B: não, só o botão desabilitado (como ficou o "Refazer times" na D12 do plano de melhorias do painel).

### D15 (F7). Iniciar a pelada trava os times?

- [x] **A (recomendado):** sim. Depois de "Iniciar pelada", "Refazer times" e "Restaurar" ficam travados mesmo antes do primeiro apito (regra nova: travado se a pelada está `LIVE`, `FINISHED` ou `CANCELED`, ou se alguma partida saiu de `SCHEDULED`). "Iniciar" passa a ser o marco de "começou". Sem isso, refazer os times com a pelada `LIVE` devolveria a pelada para `TEAMS_SET` (o sorteio grava esse status), desfazendo o "Iniciar".
- [ ] B: não. Os times continuam editáveis até a primeira partida começar, como hoje; o sorteio e a montagem manual passam a preservar o status `LIVE`.

### D16 (F8). Conferir o formato da chave PIX?

- [x] **A (recomendado):** não. A chave só precisa estar preenchida (como hoje, até 120 caracteres). Chave PIX tem cinco formatos e o organizador copia a dele do banco; o risco de recusar uma chave boa não compensa.
- [ ] B: sim. Aceita só CPF, CNPJ (com dígito verificador), e-mail, celular com DDD (com ou sem +55) ou chave aleatória (UUID). Erro: "Chave PIX inválida. Use CPF, CNPJ, e-mail, celular com DDD ou chave aleatória."

### D17 (F8). E as peladas antigas sem chave PIX?

- [x] **A (recomendado):** a chave passa a ser obrigatória também em "Editar pelada": quem editar uma pelada antiga sem chave precisa preencher antes de salvar, e ninguém consegue apagar a chave de uma pelada criada. A regra fica uma só (o schema é o mesmo para criar e editar).
- [ ] B: obrigatória só ao criar. Em "Editar pelada" pode continuar vazia.

### D18 (F8). A pelada nova já vem com a chave preenchida?

- [x] **A (recomendado):** sim, com a chave PIX da última pelada que **o mesmo organizador** criou (ele pode trocar). Como a chave passa a ser obrigatória, isso evita digitar a mesma chave toda semana. Sem pelada anterior com chave, o campo vem vazio.
- [ ] B: não, sempre vazio.

### D19 (F10). Quando aparece "Cancelar pelada" e quando aparece "Encerrar pelada"?

- [ ] A: exatamente pelo status, como no pedido: "Cancelar" em `OPEN` e `TEAMS_SET`; "Encerrar" em `LIVE`.
- [x] **B (recomendado):** pelo apito da primeira partida. "Cancelar" enquanto **nenhuma partida começou** (`OPEN`, `TEAMS_SET` e também `LIVE` logo depois do "Iniciar pelada"); "Encerrar" só depois que alguma partida saiu de `SCHEDULED`. Com F7, existe um momento novo, a pelada `LIVE` sem nenhuma partida jogada: na opção A, o organizador que tocou em "Iniciar" sem querer só teria "Encerrar", que é justamente o "encerrar uma pelada que nem começou" que o pedido quer acabar. A regra B fecha esse buraco e vale também para o "Fim de papo" do painel.

### D20 (F10). Pedir o motivo do cancelamento?

- [x] **A (recomendado):** não. Só a confirmação.
- [ ] B: campo opcional "Motivo (aparece para os inscritos)", até 200 caracteres, gravado numa coluna nova `GameDay.cancelReason` e mostrado na página da pelada cancelada ("Cancelada: choveu e a quadra alagou.").

---

## F1. Placar sem números pulando

### Objetivo

No painel, os números do placar mudam de lugar enquanto a partida corre e quando o status muda. Cada caixa do placar (time da casa, relógio, visitante) passa a ter tamanho fixo, e os números passam a ter largura fixa por dígito.

### Diagnóstico (confira antes de mexer)

O `Scoreboard` usa `grid-cols-[1fr_auto_1fr]`. A coluna do meio é `auto`: a largura dela é a do maior entre o relógio e o texto do status. Quando o status troca de "Pronta para começar" (comprido) para "Em andamento" ou "Pausada" (curtos), a coluna do meio encolhe e as duas laterais andam junto. Além disso, `tabular-nums` só funciona se a fonte do aparelho tiver algarismos de largura fixa; o app usa `system-ui`, e em celulares com fonte trocada pelo usuário (comum em Samsung) o "1" é mais estreito que o "0", e o relógio treme a cada segundo.

Antes de corrigir, meça no navegador (375px) o `getBoundingClientRect()` das três caixas nos estados "Pronta para começar", "Em andamento", "Pausada" e com menos de 1 minuto. Se as laterais não mudarem de `x` entre esses estados, o diagnóstico está errado: pare e conte o que viu.

### Arquivos

- `src/components/live/FixedDigits.tsx` (novo).
- `src/components/live/Scoreboard.tsx`.
- `src/components/live/LivePanel.tsx` (placar no `TeamCard`).
- `src/components/live/MatchResultCard.tsx`.
- `src/components/Skeleton.tsx` (`SkeletonScoreboard`).

### Passos

1. **`FixedDigits`.** Componente que recebe `value: string` (ex.: `"07:42"`, `"10"`) e desenha cada caractere numa célula de largura fixa: dígitos em `inline-block w-[0.62em] text-center`, o `:` em `w-[0.32em]`. O texto completo vai num `aria-label` no contêiner e as células ficam `aria-hidden`, para o leitor de tela ler "07:42" e não "0, 7, dois pontos...". Mantenha `tabular-nums` no contêiner. Ajuste os `em` olhando o resultado com o `font-black` do placar; o importante é que o maior dígito caiba sem encostar.
2. **Caixas de tamanho fixo no `Scoreboard`.**
   - Grade: `grid-cols-[minmax(0,1fr)_7.5rem_minmax(0,1fr)]` (com D1 = B, o meio pode ir para `6.5rem`). Em 375px sobra ~87px para cada lateral, o bastante para dois dígitos `text-5xl`.
   - Nome do time: uma linha só (`truncate`), para um nome comprido não quebrar e empurrar o placar para baixo.
   - Placar dos times: `FixedDigits` com altura fixa (`h-12 leading-none`, ou o equivalente que caiba o `text-5xl`).
   - Relógio: `FixedDigits` com `formatClock(remainingMs)`. A cor vermelha do último minuto continua.
   - Status (D1 = A): `whitespace-nowrap truncate` e altura fixa de uma linha. Com D1 = B, remova o status do meio e escreva "Partida {n} · {status}" no `<span>` da esquerda da linha de cima.
3. **`TeamCard` do painel.** O placar ao lado do botão "Substituição" (`min-w-8 text-right text-2xl`) passa a usar `FixedDigits` com largura fixa para dois dígitos (ex.: `w-10`), para o botão não andar quando o placar vai de 9 para 10.
4. **`MatchResultCard`.** Mesma grade de colunas fixas e `FixedDigits` nos dois placares, para o cartão do resultado não piscar de tamanho quando ocupa o lugar do placar.
5. **Skeleton.** `SkeletonScoreboard` com a mesma grade fixa, para a página não pular quando o placar de verdade aparece.

### Cenários BDD

```gherkin
# language: pt
Funcionalidade: Placar estável no painel ao vivo
  Como organizador olhando o placar de relance na beira da quadra
  Quero que os números fiquem sempre no mesmo lugar
  Para ler o placar sem caçar onde ele foi parar

  Contexto:
    Dado que estou no painel da pelada pelo celular (375px)
    E a partida 2 entre Time A e Time B está "Pronta para começar"

  Cenário: Iniciar a partida não mexe nas laterais
    Quando eu toco em "Iniciar partida"
    Então o status muda para "Em andamento"
    E o placar do Time A e o do Time B continuam exatamente na mesma posição e com a mesma largura

  Cenário: O relógio não treme
    Dado que a partida está em andamento
    Quando o relógio passa de "07:11" para "07:10" e de "01:00" para "00:59"
    Então nenhum dígito do relógio muda de posição na tela

  Cenário: Pausar e retomar
    Quando eu pauso e depois retomo a partida
    Então as três caixas do placar mantêm posição e tamanho

  Cenário: Placar de dois dígitos
    Dado que a pelada encerra com 15 gols e o Time A tem 9
    Quando o Time A marca o 10º gol
    Então o placar mostra "10" sem empurrar o relógio nem o placar do Time B
    E no cartão do Time A o botão "Substituição" não muda de lugar

  Cenário: Fonte do celular sem algarismos de largura fixa
    Dado que a fonte do aparelho tem o "1" mais estreito que o "0"
    Quando o relógio corre de "01:11" para "01:10"
    Então os dígitos continuam alinhados nas mesmas posições

  Cenário: Nome de time comprido
    Dado que a preferência é números e os times aparecem como "Time 1" e "Time 2"
    Então cada nome ocupa uma linha só e a altura do placar não muda

  Cenário: Tela do espectador
    Dado que sou jogador e estou em "/game-days/{id}/live"
    Quando a partida começa, pausa e retoma
    Então o placar também não se mexe

  Cenário: Leitor de tela
    Quando o leitor de tela lê o relógio
    Então ele lê "07:42", e não cada dígito separado
```

---

## F2. Inscrever e remover jogadores (já existe)

O organizador já inscreve jogadores com conta (botão "Inscrever jogadores", modal com busca e seleção múltipla) e já remove inscrições (lixeira no modal "Pagamentos", bloqueada se o jogador está num time ou já jogou). Isso entrou na `main` pelo PR #13, a partir de `docs/planos/plano-inscricao-pelo-organizador.md`. O Gabriel confirmou que o item está resolvido. **Nada a fazer aqui.**

---

## F3. Foto do perfil: zoom, troca só ao salvar e aviso ao sair

### Objetivo

Hoje, em `/profile`, tocar na foto abre o seletor de arquivo e a foto nova é enviada e gravada na hora, mesmo fora do modo de edição. Passa a ser assim:

- **Fora da edição:** tocar na foto abre um modal com a foto ampliada. Nada muda.
- **Na edição (lápis):** tocar na foto abre o seletor de arquivo. A foto escolhida aparece no lugar da antiga, mas **só vai para o bucket ao tocar em "Salvar alterações"**.
- **Sair com alterações não salvas** (foto ou qualquer campo): aparece o modal "Descartar alterações?".

### Arquivos

- `src/components/forms/ProfileForm.tsx` e `src/hooks/useProfileForm.ts`.
- `src/components/PhotoLightbox.tsx` (novo).
- `src/lib/leave-guard.ts` + `tests/leave-guard.test.ts` (novos, módulo puro).
- `src/hooks/useLeaveGuard.ts` (novo).
- `src/components/forms/DiscardChangesModal.tsx` (novo).
- `src/lib/profile-defaults.ts`: comparação de valores.
- `src/lib/upload-rules.ts` + `tests/upload-rules.test.ts` (novos, também usados em F9): `ACCEPTED_IMAGE_TYPES`, `PHOTO_MAX_MB = 20`, `RECEIPT_MAX_MB = 5` e `checkImageFile(file: { type: string; size: number }, maxMb: number): string | null`, que devolve a mesma mensagem do servidor (`"Formato inválido. Envie uma imagem JPEG, PNG ou WebP."`, `"Arquivo muito grande. O limite é 5 MB."`, `"Arquivo vazio."`). `src/lib/storage.ts` não pode ser importado no navegador (lê `process.env` e carrega o SDK do S3), por isso o módulo à parte. Os limites do servidor continuam configuráveis por ambiente e são a palavra final; o navegador só antecipa o aviso com os valores padrão. Testes: cada tipo aceito, PDF recusado, arquivo vazio, exatamente no limite e 1 byte acima.

### Passos

1. **Zoom (fora da edição).**
   - Com foto: o avatar é um `<button>` com `aria-label="Ver foto em tamanho maior"`, `cursor-zoom-in` e **sem** a camada com o ícone de câmera. Tocar abre o `PhotoLightbox`.
   - Sem foto (D2 = A): o avatar é só a imagem das iniciais, sem botão. Com D2 = B: tocar chama `setEditing(true)` e abre o seletor.
   - `PhotoLightbox`: `fixed inset-0 z-50`, fundo `bg-black/85`, a foto centralizada com `w-[min(88vw,512px)] aspect-square rounded-3xl object-cover` (a foto gravada tem 512px, `PHOTO_SIZE` em `src/lib/profile-photo.ts`; maior que isso fica borrada), o nome embaixo, botão X no canto. Fecha com Esc, X e toque fora da foto. `role="dialog"`, `aria-modal="true"`, `aria-label="Foto de {nome}"`. Entrada com `fade-in`. Não use o `Modal` (ele é um cartão com título; aqui a foto é o conteúdo inteiro).
2. **Escolher a foto (na edição) sem enviar.** Em `useProfileForm`:
   - Novo estado `pendingPhoto: { file: File; previewUrl: string } | null`.
   - `pickPhoto(file)`: confere o tipo (`image/jpeg`, `image/png`, `image/webp`) e o tamanho (até 20 MB, o padrão de `MAX_PHOTO_UPLOAD_MB`) com `checkImageFile` de `src/lib/upload-rules.ts` (novo, ver abaixo) e mostra o erro em `message` se não passar, para o usuário saber já e não só ao salvar. Passou: roda `shrinkBeforeUpload(file)` (o mesmo que o envio usa hoje), cria `URL.createObjectURL` do resultado e guarda em `pendingPhoto`. Se já havia uma pendente, revogue a URL antiga.
   - O avatar mostra `pendingPhoto?.previewUrl ?? values.photoUrl`. Abaixo dele, enquanto houver foto pendente, uma linha `text-xs text-amber-300`: "Foto nova. Ela só é enviada quando você salvar." e um botão `ghost` pequeno "Desfazer foto" que volta para a foto anterior.
   - Remova o envio imediato (`onPickPhoto` + `save` fora da edição) do `ProfileForm`.
3. **Salvar.** `save()` passa a fazer, em ordem:
   1. Se há `pendingPhoto` e ela ainda não foi enviada: envia por `POST /api/uploads` (como `uploadPhoto` faz hoje; o avatar mostra o spinner de `uploading`) e guarda a URL devolvida junto da foto pendente (`uploadedUrl`). Se falhar: mensagem de erro, nada é gravado, continua na edição.
   2. `PUT /api/profile` com `photoUrl` = `uploadedUrl` (ou a atual, sem foto nova).
   3. Deu certo: revoga a `previewUrl`, limpa `pendingPhoto`, atualiza o `saved`, chama `updateCurrentUser({ photoUrl })` (foto do header) e sai da edição, como hoje.
   4. Se o passo 1 deu certo e o 2 falhou: mantenha o `uploadedUrl` guardado, para tentar salvar de novo sem reenviar a foto.
   O botão continua "Salvar alterações" e mostra "Salvando..." do começo do envio da foto até o fim do `PUT`.
4. **Cancelar e trocar de modo.** `reset()` também descarta a `pendingPhoto` (revogando a URL). Revogue a URL também no desmonte do componente.
5. **Onboarding.** O formulário de `/onboarding` (`mode="onboarding"`) já nasce em edição: a foto também passa a ser enviada só no "Salvar e entrar", pelo mesmo `save()`. O aviso de saída **não** vale no onboarding (é um passo obrigatório; não há para onde sair).
6. **Saber se há alteração.** Em `src/lib/profile-defaults.ts`, `profileChanged(a: ProfileValues, b: ProfileValues): boolean`, comparando campo a campo (`stars` fica de fora: o jogador não edita). No hook: `const dirty = editing && (profileChanged(values, saved) || pendingPhoto !== null)`. O `editing` hoje mora no componente; mova-o para o hook, que passa a ser o dono do modo.
7. **Regras puras do aviso (`src/lib/leave-guard.ts`).**
   ```ts
   /** Clique num link que tira o usuario desta pagina dentro do app? */
   export function isInAppLeave(input: {
     href: string | null;          // atributo href do <a>
     currentUrl: string;           // location.href
     target: string | null;        // atributo target
     download: boolean;            // tem atributo download
     button: number;               // MouseEvent.button
     modifier: boolean;            // ctrl, meta, shift ou alt
   }): boolean;
   ```
   Devolve `false` (deixa o navegador agir) para: botão que não é o esquerdo, tecla modificadora (abre em outra aba), `target` diferente de `_self`, `download`, `href` vazio, `#...` na mesma página, `mailto:`/`tel:`, outra origem, e mesmo caminho + mesma busca (só muda o `#`). `true` para o resto. Testes para cada um desses casos.
8. **`useLeaveGuard({ active, container })`.** Enquanto `active`:
   - `beforeunload`: `event.preventDefault()` (o navegador mostra o aviso nativo).
   - Ouvinte de `click` em **captura no `window`** (roda antes do React e do `<Link>`): achando um `<a>` com `isInAppLeave(...) === true`, faz `preventDefault()` + `stopPropagation()` e guarda o `href` como saída pendente.
   - Ouvinte de `submit` em captura no `window`: um `<form>` **fora** do `container` (o cartão do perfil), como o "Sair" do header, também é segurado; guarde o próprio `form` como saída pendente.
   - Devolve `{ pending, confirmLeave, stayHere, requestLeave(action) }`. `confirmLeave()` desliga o guarda e executa a saída pendente: `router.push(href)` para link, `form.requestSubmit()` para formulário, ou a ação passada em `requestLeave` (usada pelo "Cancelar").
   - Com D3 = B: ao ativar, empilhe uma entrada (`history.pushState`) e trate `popstate` como saída pendente; ao desativar, desfaça a entrada extra. Registre no relatório como ficou a interação com o roteador.
9. **"Cancelar" com alteração.** Com `dirty`, o botão "Cancelar" chama `requestLeave(() => { reset(); setEditing(false); })` e abre o modal. Sem alteração, sai da edição direto, como hoje.
10. **`DiscardChangesModal`.** `Modal` com título "Descartar alterações?", texto "Você mudou seus dados e ainda não salvou. Se sair agora, as mudanças se perdem." e os botões (D4 = A) "Descartar" (`danger`, `size="lg"`) e "Continuar editando" (`ghost`). "Continuar editando", Esc, X e toque fora ficam na tela, em edição, com tudo como estava. Com D4 = B, um terceiro botão "Salvar e sair" chama `save()` e, se der certo, `confirmLeave()`; se falhar, o modal fecha e a mensagem de erro aparece no formulário. O modal é irmão do cartão, não filho.

### Cenários BDD

```gherkin
# language: pt
Funcionalidade: Foto do perfil com zoom e troca só ao salvar
  Como jogador
  Quero ver minha foto ampliada sem correr o risco de trocá-la sem querer
  E quero que uma troca de foto só valha quando eu salvar

  Contexto:
    Dado que estou em "/profile" com a foto "praia.webp"
    E o cartão "Seus dados" está no modo de visualização

  Cenário: Tocar na foto só amplia
    Quando eu toco na minha foto
    Então abre um modal com a foto em tamanho maior e o meu nome
    E o seletor de arquivo não abre
    Quando eu toco fora da foto, aperto Esc ou toco no X
    Então o modal fecha e a foto continua "praia.webp"

  Cenário: Sem foto, o avatar não faz nada (D2 = A)
    Dado que eu não tenho foto
    Quando eu toco nas minhas iniciais
    Então nada acontece

  Cenário: Trocar a foto na edição
    Quando eu toco no lápis "Editar"
    E toco na foto e escolho "festa.jpg"
    Então a "festa.jpg" aparece no lugar da "praia.webp"
    E vejo "Foto nova. Ela só é enviada quando você salvar."
    E nenhum arquivo foi enviado para o servidor
    Quando eu toco em "Salvar alterações"
    Então a foto é enviada e o perfil é salvo
    E aparece o toast "Perfil atualizado."
    E a foto do header também passa a ser a "festa.jpg"

  Cenário: Desfazer só a foto
    Dado que estou editando e escolhi "festa.jpg"
    Quando eu toco em "Desfazer foto"
    Então a "praia.webp" volta a aparecer
    E o resto do que eu mudei continua no formulário

  Cenário: Arquivo inválido avisa na hora
    Dado que estou editando
    Quando eu escolho "documento.pdf"
    Então vejo "Formato inválido. Envie uma imagem JPEG, PNG ou WebP." sem tocar em salvar

  Cenário: Falha no envio da foto não salva nada
    Dado que estou editando, mudei o vulgo para "Rafinha" e escolhi "festa.jpg"
    E o envio da foto vai falhar
    Quando eu toco em "Salvar alterações"
    Então vejo a mensagem de erro do envio
    E continuo no modo de edição com "Rafinha" e a "festa.jpg" na tela
    E meu perfil salvo continua com "praia.webp"

  Cenário: Cancelar com alteração pergunta antes
    Dado que estou editando e mudei o vulgo para "Rafinha"
    Quando eu toco em "Cancelar"
    Então abre o modal "Descartar alterações?"
    Quando eu toco em "Continuar editando"
    Então o modal fecha e "Rafinha" continua no campo
    Quando eu toco em "Cancelar" de novo e depois em "Descartar"
    Então o cartão volta para o modo de visualização com o vulgo antigo

  Cenário: Cancelar sem alteração não pergunta
    Dado que estou editando e não mudei nada
    Quando eu toco em "Cancelar"
    Então o cartão volta para o modo de visualização sem modal

  Cenário: Sair por um link do app (D3 = A)
    Dado que estou editando e escolhi "festa.jpg"
    Quando eu toco em "Ranking" na tab bar
    Então abre o modal "Descartar alterações?" e continuo em "/profile"
    Quando eu toco em "Descartar"
    Então vou para "/ranking"
    E minha foto continua "praia.webp"

  Cenário: Sair pelo logout
    Dado que estou editando e mudei o nome
    Quando eu toco em "Sair" no header
    Então abre o modal "Descartar alterações?"
    E só saio da conta se tocar em "Descartar"

  Cenário: Fechar ou recarregar a aba
    Dado que estou editando e mudei o nome
    Quando eu tento recarregar a página
    Então o navegador mostra o aviso dele de sair sem salvar

  Cenário: Link em outra aba não é segurado
    Dado que estou editando e mudei o nome
    Quando eu abro "Ranking" com Ctrl+clique
    Então o "Ranking" abre em outra aba e nenhum modal aparece

  Cenário: Depois de salvar, sair é livre
    Dado que editei e salvei
    Quando eu toco em "Ranking"
    Então vou para "/ranking" sem modal

  Cenário: Onboarding envia a foto só ao entrar
    Dado que sou um jogador novo em "/onboarding"
    Quando eu escolho uma foto
    Então ela aparece no avatar e não é enviada
    Quando eu preencho o resto e toco em "Salvar e entrar"
    Então a foto é enviada, o perfil é salvo e entro no app
```

---

## F4. Seletor de data e hora

### Objetivo

O campo "Data e hora" da pelada hoje é o `datetime-local` nativo, que no Android abre dois diálogos genéricos e no desktop é um campo apertado. Ele vira um seletor próprio, no visual do app, rápido de usar com o polegar.

### Premissa importante: o formato do valor não muda

O formulário guarda e envia `scheduledAt` como texto `"YYYY-MM-DDTHH:mm"` sem fuso, exatamente o que o `datetime-local` produz hoje. O servidor converte com `z.coerce.date` e a página de edição remonta o texto com `toLocalInput` (em `src/app/(app)/game-days/[id]/edit/page.tsx`), os dois no fuso do servidor. **O seletor novo produz e lê esse mesmo texto, sem `Date` no meio**, para nenhuma pelada mudar de horário. Não mexa no `scheduledAt` do `gameDaySchema`, nas rotas nem no `toLocalInput`. (Há uma questão de fuso antiga aqui; veja [Fora do escopo](#15-fora-do-escopo).)

### Arquivos

- `src/lib/calendar.ts` + `tests/calendar.test.ts` (novos, módulo puro).
- `src/components/forms/DateTimePicker.tsx` + `src/hooks/useDateTimePicker.ts` (novos).
- `src/components/forms/GameDayForm.tsx`: troca o `<Input type="datetime-local">` pelo seletor.

### Passos

1. **Módulo puro `src/lib/calendar.ts`.** Toda conta de calendário é feita com números e `Date.UTC` (nunca com o fuso do navegador), para o resultado ser o mesmo em qualquer aparelho e no servidor.
   ```ts
   export type LocalDateTime = { year: number; month: number; day: number; hour: number; minute: number }; // month 1-12
   export type DayCell = { year: number; month: number; day: number; inMonth: boolean };

   /** "2026-10-23T19:00" -> partes; texto invalido ou data inexistente (30/02) -> null. */
   export function parseLocalInput(value: string): LocalDateTime | null;
   /** Partes -> "2026-10-23T19:00". */
   export function formatLocalInput(value: LocalDateTime): string;
   /** 6 semanas de 7 dias, domingo primeiro, completando com dias dos meses vizinhos. */
   export function monthGrid(year: number, month: number): DayCell[][];
   export function addMonths(year: number, month: number, delta: number): { year: number; month: number };
   /** Negativo, zero ou positivo, so pelo dia. */
   export function compareDay(a: { year: number; month: number; day: number }, b: { year: number; month: number; day: number }): number;
   /** "Qui, 23 de out. · 19:00" */
   export function formatPickerLabel(value: LocalDateTime): string;
   /** "Quinta-feira, 23 de outubro de 2026" (aria-label do dia e resumo da folha). */
   export function formatLongDay(value: { year: number; month: number; day: number }): string;
   export const MINUTE_STEPS: number[]; // 0, 5, 10, ..., 55
   ```
   Para nomes de dia e mês, use `Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", ... })` sobre `new Date(Date.UTC(...))` e acerte a capitalização. Testes: outubro de 2026 começa numa quinta (primeira semana com 4 dias de setembro); fevereiro de 2027 (28 dias) e de 2028 (29); `addMonths` de dezembro para janeiro e de janeiro para dezembro; `parseLocalInput` de `"2026-02-30T10:00"`, `""` e `"abc"` → `null`; ida e volta `formatLocalInput(parseLocalInput(x)) === x`; rótulos `"Qui, 23 de out. · 19:00"` e `"Quinta-feira, 23 de outubro de 2026"`.
2. **O campo.** `DateTimePicker` recebe `value: string`, `onChange(value: string)`, `error?`, `id?`. Renderiza um `<button type="button">` com o visual de `controlStyles` (mesma altura e borda do `Input`), ícone `CalendarDays` e o texto `formatPickerLabel(...)`, ou "Escolha o dia e a hora" em `text-slate-500` quando vazio. O `<Field label="Data e hora">` continua igual por fora. Como o campo deixa de ser um `<input required>`, valide no `submit` do `useGameDayForm`: vazio → erro "Escolha o dia e a hora." em `errors.scheduledAt`, sem chamar a API.
3. **A folha (D5 = A).** `Modal` com o título "Data e hora", com três partes:
   - **Atalhos:** dois botões pequenos "Hoje" e "Amanhã", que só escolhem o dia (e levam o calendário para o mês dele).
   - **Calendário:** cabeçalho com `ChevronLeft`, "Outubro de 2026" e `ChevronRight` (botões de 44px, `aria-label` "Mês anterior" / "Próximo mês"); linha "D S T Q Q S S"; 6×7 botões de dia com pelo menos 44px de altura, `aria-label={formatLongDay(...)}` e `aria-pressed` no selecionado. Dias de outros meses em `text-slate-600` (tocar neles escolhe o dia e troca o mês). Hoje com anel `ring-1 ring-pitch-400/60`; o selecionado com fundo `bg-pitch-500 text-night-950`. Com D6 = A, dias antes de hoje ficam `disabled` e apagados, exceto o dia já gravado (que continua selecionado se ninguém mexer). "Hoje" é o dia do aparelho (`new Date()` no navegador, só dentro da folha, que só existe aberta; não há risco de diferença de hidratação).
   - **Horário:** "Hora" com 24 botões em grade de 6 colunas (00 a 23); "Minutos" com 12 botões (00, 05, ..., 55). Ao abrir a folha, role a grade de horas para a hora escolhida (ou 19h se vazio). Um minuto fora dos passos de 5 (ex.: pelada antiga às 16:07) aparece como um 13º botão selecionado, para não se perder ao editar.
   - **Rodapé:** resumo `formatLongDay(...) · 19:00` e o botão "Confirmar" (`size="lg"`, largura toda), desabilitado até ter dia e hora; minuto sem escolha vale 00. Confirmar chama `onChange(formatLocalInput(...))` e fecha. X, Esc e toque fora fecham **sem** mudar o valor.
   - Com D5 = B: as mesmas três partes num `Card` abaixo do botão, sem "Confirmar" (cada toque já muda o valor) e com um "Fechar".
4. **Estado no hook `useDateTimePicker(value, onChange)`.** `open`, mês em exibição, rascunho (dia, hora, minuto) iniciado a partir de `parseLocalInput(value)` a cada abertura, `confirm()`, `cancel()`.
5. **D6 = B:** sem dias desabilitados; quando o valor escolhido for anterior a agora, mostre abaixo do campo `text-amber-300` "Essa data já passou.".
6. **O que não muda:** os filtros de data da auditoria (`/admin/audit`) continuam com `type="date"`.

### Cenários BDD

```gherkin
# language: pt
Funcionalidade: Escolher data e hora da pelada
  Como organizador criando a pelada pelo celular
  Quero escolher o dia e a hora em poucos toques
  Para não brigar com o seletor nativo do navegador

  Contexto:
    Dado que sou organizador
    E hoje é terça-feira, 20 de outubro de 2026

  Cenário: Campo vazio numa pelada nova
    Quando abro "/game-days/new"
    Então o campo "Data e hora" mostra "Escolha o dia e a hora"

  Cenário: Escolher dia e hora
    Quando toco no campo "Data e hora"
    Então abre a folha "Data e hora" com o calendário de "Outubro de 2026"
    E o dia 20 aparece marcado como hoje
    Quando toco no dia 22, na hora "19" e no minuto "30"
    Então vejo o resumo "Quinta-feira, 22 de outubro de 2026 · 19:30"
    Quando toco em "Confirmar"
    Então a folha fecha
    E o campo mostra "Qui, 22 de out. · 19:30"

  Cenário: Mudar de mês
    Dado que a folha está aberta em "Outubro de 2026"
    Quando toco em "Próximo mês"
    Então vejo "Novembro de 2026" começando num domingo

  Cenário: Atalho Amanhã
    Quando abro a folha e toco em "Amanhã"
    Então o dia 21 de outubro fica selecionado

  Cenário: Dias passados bloqueados (D6 = A)
    Quando abro a folha
    Então os dias 1 a 19 de outubro aparecem apagados e não respondem ao toque

  Cenário: Fechar sem confirmar não muda nada
    Dado que o campo mostra "Qui, 22 de out. · 19:30"
    Quando abro a folha, toco no dia 29 e toco no X
    Então o campo continua "Qui, 22 de out. · 19:30"

  Cenário: Salvar sem data
    Dado que preenchi tudo menos a data
    Quando toco em "Criar pelada"
    Então vejo "Escolha o dia e a hora." no campo
    E nenhuma pelada é criada

  Cenário: A pelada é gravada no mesmo horário de antes
    Quando crio uma pelada para "Qui, 22 de out. · 19:30"
    Então a página da pelada mostra "22/10/2026, 19:30"
    E o corpo enviado para "/api/game-days" tem "scheduledAt": "2026-10-22T19:30"

  Cenário: Editar não mexe no horário
    Dado que a pelada "Pelada Sesi 23/09" está marcada para 23/09/2026 às 16:00
    Quando abro "Editar pelada" e salvo sem tocar na data
    Então a pelada continua marcada para 23/09/2026 às 16:00

  Cenário: Minuto fora dos passos de 5
    Dado que uma pelada está marcada para 16:07
    Quando abro a folha de data dela
    Então o minuto "07" aparece selecionado ao lado dos minutos de 5 em 5
```

---

## F5. Padrão de 8 minutos e 4 por time

### Objetivo

Ao criar uma pelada, o formulário já vem com **8 minutos** por partida e **4 jogadores por time**, que é como as peladas reais estão sendo jogadas (os seeds `seed-piloto.ts` e `seed-pelada-teste.ts` já usam esses valores).

### Arquivos

- `src/hooks/useGameDayForm.ts` (`NEW_GAMEDAY`).
- Só com D7 = B: `prisma/schema.prisma` e uma migration nova.

### Passos

1. Em `NEW_GAMEDAY`: `durationMin: "8"` e `teamSize: "4"`. O resto (preço, 2 gols, 20 jogadores) fica como está; 20 jogadores com 4 por time dá 5 times, que bate com a última pelada.
2. **Editar pelada não muda:** a página de edição monta os valores a partir da pelada gravada.
3. Com D7 = B: `matchDurationSec @default(480)` e `teamSize @default(4)` em `GameDay`, com uma migration criada por `prisma migrate dev --create-only` dentro do container (veja a seção 14). Não altera peladas existentes.

### Cenários BDD

```gherkin
# language: pt
Funcionalidade: Padrões da pelada nova
  Como organizador
  Quero que a pelada nova já venha no formato que a gente joga
  Para não ter que corrigir os mesmos campos toda semana

  Cenário: Pelada nova
    Quando abro "/game-days/new"
    Então "Duração da partida" vem com 8
    E "Por time" vem com 4
    E "Gols p/ vencer" continua 2 e "Máx. jogadores" continua 20

  Cenário: Os padrões chegam ao servidor
    Quando crio uma pelada sem mexer em duração e jogadores por time
    Então a pelada é gravada com 480 segundos por partida e 4 por time
    E a página dela mostra "8 min por partida" e "4 por time"

  Cenário: Editar uma pelada antiga
    Dado que a pelada "Pelada antiga" foi criada com 10 minutos e 5 por time
    Quando abro "Editar pelada"
    Então vejo 10 e 5, e não os padrões novos
```

---

## F6. Novo design do story de desempenho

### Objetivo

O botão "Compartilhar meu desempenho" (página de uma pelada encerrada em que o jogador jogou) gera uma imagem de story no canvas (`src/lib/story-card.ts`). O cartão atual funciona, mas tem problemas que aparecem quando ele é postado:

1. **Emojis no canvas** (⚽ 📍 📅 🏆 🤝 🔥) são desenhados pela fonte de emoji de cada sistema: mudam de cara entre iPhone, Android e Windows, e às vezes saem como quadradinhos.
2. **Zonas cobertas pelo Instagram:** o topo (perfil, barra de progresso) e o rodapé (caixa de resposta) do story cobrem uns 250px de cada ponta. Hoje o cabeçalho (y ≈ 84–150) e o endereço do site (y ≈ 1824) ficam exatamente embaixo dessas faixas.
3. **Destaque que desanima:** o número grande é sempre o aproveitamento; quem não venceu posta "0%" gigante.
4. **Pouca história:** só totais; nada do que aconteceu partida a partida.
5. **Letra genérica:** `system-ui` muda conforme o aparelho.

### Proposta de layout (story 1080×1920)

Todo o conteúdo importante fica entre **y = 250 e y = 1670**. Fora disso, só fundo.

```
┌───────────────────────────────┐  0
│      (fundo: gramado listrado │
│       escuro, só decoração)   │
├───────────────────────────────┤  250
│ [logo] VOA CRAQUE    23/09/26 │  marca (ícone do app) + data
│     PELADA SESI 23/09         │  título (ajusta o tamanho para caber)
│     ⌖ Sesi                    │  ícone de pino desenhado, não emoji
│                               │
│         ╭─────────╮           │
│         │  FOTO   │           │  foto 400×400, cantos arredondados,
│         │         │           │  borda em degradê verde
│         ╰─────────╯           │
│     [MVP] [ARTILHEIRO]        │  até 2 selos, sobrepondo a base da foto
│                               │
│      FERNANDO RODRIGUES       │  nome em caixa alta condensada
│          "Fernandinho"        │
│                               │
│            3                  │  destaque (D9): número gigante
│      GOLS NA PELADA           │  rótulo
│   60% de aproveitamento       │  linha secundária
│                               │
│  SUA CAMPANHA                 │  (D10)
│  (V) (V) (D) (E) (V)          │  bolinhas: verde / vermelho / cinza
│  2x1 1x0 0x2 1x1 2x0          │  placar do lado do jogador
│                               │
│ ┌────┐┌────┐┌────┐┌────┐      │  4 números menores com ícone
│ │ 5  ││ 3  ││ 3  ││ 1  │      │  desenhado: partidas, vitórias,
│ │JOG.││VIT.││GOLS││ASS.│      │  gols, assistências
│ └────┘└────┘└────┘└────┘      │
├───────────────────────────────┤  1670
│   voacraque.gabrielmizael.com │  fica na faixa coberta: é só assinatura
└───────────────────────────────┘  1920
```

Medidas exatas e espaçamentos ficam com o Sonnet, desde que a regra das faixas seja respeitada e o resultado seja conferido em imagem (seção 14).

### Arquivos

- `src/lib/story-card.ts`: redesenho.
- `src/lib/story-summary.ts` + `tests/story-summary.test.ts` (novos, módulo puro: o que o cartão mostra).
- `src/services/gameday-stats.ts` (D10 = A): partidas de cada jogador.
- `src/hooks/useStoryShare.ts` e `src/components/gameday/ShareStoryButton.tsx`.
- `src/app/(app)/game-days/[id]/page.tsx`: só se precisar passar dados novos.

### Passos

1. **O que o cartão mostra: `src/lib/story-summary.ts`.** Regras puras, testáveis sem canvas:
   ```ts
   export type StoryHeadline = { value: string; label: string; secondary: string | null };
   export type StoryBadge = "MVP" | "TOP_SCORER" | "UNBEATEN";

   export function pickHeadline(stats: { played: number; won: number; goals: number; winRate: number }): StoryHeadline;
   export function pickBadges(stats: { played: number; lost: number; mvp: boolean; topScorer: boolean }): StoryBadge[];
   export function campaignChips<T>(matches: T[], max: number): { shown: T[]; hidden: number };
   ```
   - `pickHeadline` (D9 = A): gols ≥ 1 → `{ value: "3", label: "GOLS NA PELADA" }` (1 gol: "GOL NA PELADA"); senão vitórias ≥ 1 → "VITÓRIAS" / "VITÓRIA"; senão → "PARTIDAS JOGADAS" / "PARTIDA JOGADA". `secondary`: "60% de aproveitamento" (`formatPercent`) quando o destaque não é o aproveitamento e houve pelo menos uma vitória; senão `null`. Com D9 = B: sempre o aproveitamento, como hoje.
   - `pickBadges`: na ordem MVP (se `mvp`; o campo vem de `buildGameDayStats`, calculado pelo extrato de MMR da pelada, então pelada que não contou para o MMR não tem MVP), Artilheiro (se `topScorer`), Invicto (jogou ≥ 2 e `lost === 0`). Devolve no máximo 2.
   - `campaignChips`: até `max` partidas (8 no story); passando disso, mostra as últimas `max - 1` e um "+N" no começo.
   - Testes: cada ramo do destaque, singular e plural, "Invicto" com 1 partida (não entra), corte em 2 selos, campanha com 3, 8 e 11 partidas.
2. **Campanha nos dados (D10 = A).** Em `buildGameDayStats(gameDayId, { canSeeMmr })` (a assinatura de hoje; a página da pelada chama com `canSeeMmr: false`, e a campanha não depende dessa opção), a consulta de escalações passa a trazer `match.orderIndex`, `match.homeScore` e `match.awayScore`. Cada `GameDayPlayerStats` ganha
   ```ts
   matches: { orderIndex: number; outcome: "WIN" | "DRAW" | "LOSS"; goalsFor: number; goalsAgainst: number }[];
   ```
   em ordem de `orderIndex`, do ponto de vista do time em que ele jogou aquela partida (mesma regra de `side` que o laço já usa; `result` nulo conta como empate, como em `team-record.ts`). Confira se a página `/game-days/[id]/stats` (que hoje também mostra `mvp` e `mmrDelta`) e o que mais usa `GameDayPlayerStats` continuam compilando; o campo novo é só acrescentado. Passe `matches`, `drawn`, `lost` e `mvp` para o `StoryCardData`.
3. **Fonte (D11 = A).** No `ShareStoryButton.tsx`, `const storyFont = Barlow_Condensed({ subsets: ["latin"], weight: ["600", "800"], display: "swap", preload: false })` de `next/font/google`. Passe `storyFont.style.fontFamily` para o desenho. Antes de desenhar, `await Promise.race([document.fonts.load(\`800 64px ${family}\`), timeout(1500)])`; se não carregou, desenhe com `system-ui, sans-serif`. Use a condensada nos números, no nome e nos rótulos em caixa alta; textos corridos (local, vulgo, "de aproveitamento") podem ficar em `system-ui`. Com D11 = B, tudo em `system-ui` e ajuste só pesos e tamanhos.
4. **Ícones desenhados, sem emoji.** Desenhe os ícones com `Path2D` a partir dos caminhos SVG do lucide (pino `MapPin`, `CalendarDays`, `Trophy`, `Goal` ou uma bola, `Handshake`, `Flame`, `Crown` para MVP, `Shield` para Invicto), copiados como constantes em `story-card.ts` com um comentário dizendo de onde vieram (lucide é ISC, já é dependência do projeto). Escale de 24px para o tamanho do cartão com `ctx.scale`. A marca é o próprio ícone do app: carregue `/icon.svg` com o `loadImageSafe` que já existe (mesma origem, não suja o canvas).
5. **Fundo.** Degradê `night900 → night950` como hoje, mais faixas verticais alternadas bem discretas (`rgba(22,184,115,0.035)`, ~120px de largura), lembrando gramado cortado, e o brilho verde atrás da foto. Tire o retângulo e o círculo de "marcação de campo" que cruzam o texto.
6. **Blocos, de cima para baixo** (seguindo o desenho acima):
   - **Marca + data** em y ≈ 290: ícone do app 56px, "VOA CRAQUE" em caixa alta com espaçamento, data à direita.
   - **Título e local:** título com `fitFontSize` (como hoje); local com o ícone de pino.
   - **Foto:** 400×400 com cantos de 48px e borda em degradê verde (`pitch300 → pitch600`); sem foto, as iniciais como hoje.
   - **Selos** (`pickBadges`): pílulas sobrepostas à base da foto, lado a lado e centralizadas. MVP em degradê verde com coroa; Artilheiro no degradê âmbar → vermelho de hoje, com chama; Invicto em `slate` com escudo. Sem a rotação de -7° de hoje (com dois selos, fica torto).
   - **Nome** em caixa alta condensada (`fitFontSize`, até ~110px), vulgo entre aspas em `pitch300`.
   - **Destaque** (`pickHeadline`): número ~220px em `pitch400`, rótulo em caixa alta com espaçamento, linha secundária em `slate300`.
   - **Campanha** (D10 = A, `campaignChips(matches, 8)`): título "SUA CAMPANHA" pequeno; bolinhas de 76px com "V", "E" ou "D" (verde `pitch500`, cinza `slate500`, vermelho `#f43f5e`) e o placar "2x1" embaixo; "+N" numa bolinha neutra se cortou. Sem partidas (não acontece, o botão só aparece para quem jogou) não desenhe a faixa.
   - **Números:** 4 blocos numa linha (partidas, vitórias, gols, assistências), ícone desenhado em cima, número ~68px, rótulo ~22px.
   - **Assinatura:** endereço do site em y ≈ 1760 (fica na faixa coberta de propósito: é só assinatura).
   - Com D10 = B, os blocos ganham o espaço da campanha (números maiores, em grade 2×2 como hoje).
7. **Formato quadrado (só D8 = B).** `drawStoryCard(canvas, data, format: "story" | "square")`. Quadrado 1080×1080: foto 300×300 à esquerda com nome e selos à direita; destaque e campanha numa faixa no meio; os 4 números embaixo. No modal, um controle segmentado "Story | Quadrado" (`aria-pressed`) acima da prévia; trocar redesenha. Nome do arquivo com o formato no fim (`-story.png`, `-quadrado.png`).
8. **Modal.** Troque o modal escrito à mão do `ShareStoryButton` pelo `Modal` de `src/components/ui` (título "Seu story da pelada"), mantendo a prévia, "Baixar" e "Compartilhar". O texto do `navigator.share` continua.
9. **Mesma API para a página.** `ShareStoryButton` mantém as props `gameDay` e `stats`; a página só muda se precisar passar algo que não vem em `stats`.

### Cenários BDD

```gherkin
# language: pt
Funcionalidade: Story de desempenho com cara de cartão de jogo
  Como jogador que acabou de jogar
  Quero uma imagem bonita e fiel ao que eu fiz
  Para postar no story sem vergonha do resultado

  Contexto:
    Dado que a pelada "Pelada Sesi 23/09" foi encerrada
    E eu, "Fernando Rodrigues" com vulgo "Fernandinho", joguei 5 partidas:
      | partida | resultado | placar |
      | 1       | V         | 2x1    |
      | 2       | V         | 1x0    |
      | 4       | D         | 0x2    |
      | 5       | E         | 1x1    |
      | 7       | V         | 2x0    |
    E fiz 3 gols e 1 assistência e fui o artilheiro

  Cenário: Abrir a prévia
    Quando abro a página da pelada e toco em "Compartilhar meu desempenho"
    Então abre o modal "Seu story da pelada" com a prévia da imagem
    E vejo os botões "Baixar" e, se o celular permitir, "Compartilhar"

  Cenário: Conteúdo do cartão (D9 = A, D10 = A)
    Então o cartão mostra "FERNANDO RODRIGUES" e "Fernandinho"
    E o destaque é "3" com "GOLS NA PELADA" e "60% de aproveitamento"
    E a campanha mostra V 2x1, V 1x0, D 0x2, E 1x1, V 2x0, nessa ordem
    E os números 5 partidas, 3 vitórias, 3 gols e 1 assistência
    E o selo "ARTILHEIRO"

  Cenário: Selo MVP
    Dado que eu também fui o MVP da pelada
    Então o cartão mostra os selos "MVP" e "ARTILHEIRO", nessa ordem

  Cenário: Quem não fez gol nem venceu
    Dado que outro jogador jogou 3 partidas, perdeu as 3 e não marcou
    Quando ele gera o story
    Então o destaque é "3" com "PARTIDAS JOGADAS"
    E não aparece "0%" em lugar nenhum do destaque

  Cenário: Invicto
    Dado que um jogador jogou 4 partidas sem perder
    Então o cartão dele mostra o selo "INVICTO"

  Cenário: Campanha longa
    Dado que um jogador jogou 11 partidas
    Então a campanha mostra "+4" e as 7 últimas partidas

  Cenário: Nada importante embaixo da interface do Instagram
    Quando eu baixo a imagem
    Então ela tem 1080×1920
    E marca, título, foto, nome, destaque, campanha e números ficam entre y = 250 e y = 1670

  Cenário: Mesma cara em qualquer celular
    Quando o story é gerado num Android, num iPhone e num Windows
    Então nenhum ícone do cartão é emoji: todos são desenhados
    E o nome e os números usam a fonte condensada (D11 = A)

  Cenário: Fonte não carregou
    Dado que a fonte condensada não carregou em 1,5 segundo
    Então o cartão é gerado mesmo assim, com a fonte do sistema

  Cenário: Jogador sem foto
    Dado que eu não tenho foto
    Então o cartão mostra minhas iniciais no lugar da foto

  Cenário: Nome comprido
    Dado que meu nome é "Maximiliano Albuquerque Figueiredo"
    Então o nome diminui até caber na largura do cartão, sem cortar
```

---

## F7. Botão "Iniciar pelada"

### Objetivo

Hoje a pelada vira "Rolando agora" (`LIVE`) sozinha, quando o organizador dá o apito da primeira partida no painel; antes disso, com os times definidos, o organizador já vê "Abrir painel ao vivo" e o jogador já vê "Acompanhar ao vivo", que leva a uma tela parada. Passa a ser assim:

- **Organizador:** com a pelada em "Times definidos", o "Abrir painel ao vivo" dá lugar a **"Iniciar pelada"**. Ele abre o modal de confirmação **Cancelar | Iniciar**. "Iniciar" muda a pelada para `LIVE` e leva o organizador ao painel, onde ele inicia a primeira partida como hoje.
- **Jogador:** com a pelada em "Times definidos", "Acompanhar ao vivo" aparece **desabilitado**. Libera quando a pelada estiver `LIVE`.

### Arquivos

- `src/lib/gameday-lifecycle.ts` + `tests/gameday-lifecycle.test.ts` (novos, módulo puro; F10 acrescenta regras).
- `src/services/gameday.ts`: `startGameDay`.
- `src/app/api/game-days/[id]/start/route.ts` (novo).
- `src/lib/audit-actions.ts`: ação nova.
- `src/services/match.ts`: `START` exige pelada `LIVE`.
- `src/services/teams.ts` e `src/app/(app)/game-days/[id]/settings/page.tsx`: trava dos times (D15).
- `src/components/gameday/StartGameDayButton.tsx` + `src/hooks/useStartGameDay.ts` (novos).
- `src/app/(app)/game-days/[id]/page.tsx`, `src/app/(app)/game-days/[id]/panel/page.tsx`, `src/app/(app)/game-days/[id]/live/page.tsx`, `src/app/(app)/page.tsx`.

### Passos

1. **Regras puras (`src/lib/gameday-lifecycle.ts`).** Uma fonte só para a tela e o servidor:
   ```ts
   export type GameDayStatusName = "OPEN" | "TEAMS_SET" | "LIVE" | "FINISHED" | "CANCELED";
   /** matchStarted: alguma partida da pelada saiu de SCHEDULED. */
   type Phase = { status: GameDayStatusName; matchStarted: boolean };

   export function canStart(status: GameDayStatusName): boolean;  // so TEAMS_SET
   export function teamsLocked(phase: Phase): boolean;            // D15
   export function isClosed(status: GameDayStatusName): boolean;  // FINISHED ou CANCELED
   ```
   `teamsLocked` com D15 = A: `LIVE`, `FINISHED`, `CANCELED` ou `matchStarted`; com D15 = B: `FINISHED`, `CANCELED` ou `matchStarted`. Testes para cada status, com e sem partida começada. (Até a migration de F10 existir, o tipo do Prisma não tem `CANCELED`; por isso o tipo literal próprio, como em `admin-registration.ts`.)
2. **Serviço `startGameDay(gameDayId, actor)`** em `src/services/gameday.ts`:
   - Pelada inexistente → 404 "Pelada não encontrada.".
   - Já `LIVE` → devolve `{ alreadyStarted: true }` sem erro e sem auditoria (dois organizadores tocando juntos: os dois vão para o painel).
   - `OPEN` → conflito "Monte os times antes de iniciar a pelada."; `FINISHED` → "Esta pelada já foi encerrada."; `CANCELED` → "Esta pelada foi cancelada.".
   - Sem times ou sem a partida de abertura (não deveria acontecer em `TEAMS_SET`) → conflito "Monte os times antes de iniciar a pelada.".
   - `prisma.gameDay.updateMany({ where: { id, status: "TEAMS_SET" }, data: { status: "LIVE" } })`. Se `count === 0`, releia: virou `LIVE` → `{ alreadyStarted: true }`; senão, conflito com a mensagem do status atual.
   - Auditoria com a ação nova `GAMEDAY_STARTED` ("Pelada iniciada", nos dois mapas de `audit-actions.ts`), resumo `"{título} iniciada"`, `before`/`after` com o status. Depois `publishGameDay(gameDayId, "gameday-started")`.
3. **Rota** `POST /api/game-days/[id]/start` com `requireAdmin()`, no molde de `restore/route.ts`. Devolve `{ ok: true, alreadyStarted }`.
4. **Apito da partida.** Em `changeMatchState` (`src/services/match.ts`), o `START` passa a exigir a pelada `LIVE`: senão, conflito "Inicie a pelada antes de começar a partida.". Remova o bloco que promove a pelada para `LIVE` no `START` (fica sem uso). `PAUSE`, `RESUME` e `END` não mudam.
5. **Trava dos times (D15).** Com D15 = A: `assertTeamsEditable` usa `teamsLocked` (`LIVE` → "A pelada já começou. Não dá para remontar os times agora."), e a página de configurações calcula `teamsLocked` pela mesma função. Confira a página `/game-days/[id]/teams`: o aviso "A pelada já começou. Os times ficam como estão até o fim do dia." precisa aparecer também com a pelada `LIVE` sem partida jogada. Com D15 = B: os dois `update({ data: { status: "TEAMS_SET" } })` de `src/services/teams.ts` só gravam `TEAMS_SET` se a pelada estiver `OPEN` ou `TEAMS_SET`.
6. **Página da pelada.** Troque o bloco do botão ao vivo (hoje `(hasTeams && status !== "FINISHED") || status === "LIVE"`) por:
   - organizador e `TEAMS_SET` → `<StartGameDayButton gameDayId={id} />`;
   - organizador e `LIVE` → o link "Abrir painel ao vivo" de hoje;
   - jogador e `TEAMS_SET` → `<Button size="lg" className="w-full" disabled aria-disabled="true">` com `Radio` e "Acompanhar ao vivo", **sem** `<Link>` em volta (um botão desabilitado dentro de `<Link>` continua navegando). Com D14 = A, abaixo: `<p className="text-xs text-slate-500">Libera quando o organizador iniciar a pelada.</p>`;
   - jogador e `LIVE` → o link "Acompanhar ao vivo" de hoje;
   - outros status → nada.
7. **`StartGameDayButton`.** `Button size="lg" className="w-full"` (primário) com `Play` e "Iniciar pelada". Abre um `Modal` com título "Iniciar pelada?" e o texto "A pelada passa para "Rolando agora" e você vai para o painel ao vivo, onde inicia a primeira partida." (com D15 = A, mais uma frase: "Depois disso, os times não podem mais ser refeitos."). Embaixo, `grid grid-cols-2 gap-2`: "Cancelar" (`secondary`) e "Iniciar" (primário, "Iniciando..." enquanto espera). Cancelar, X, Esc e toque fora fecham sem mudar nada. "Iniciar" chama a rota pelo hook `useStartGameDay`; deu certo (inclusive `alreadyStarted`) → `router.push(\`/game-days/${id}/panel\`)`; deu erro → a mensagem aparece dentro do modal, em `rose`, e o modal fica aberto.
8. **Painel e tela ao vivo pelo endereço (D13).** Com D13 = A: em `panel/page.tsx` e `live/page.tsx`, se a pelada estiver `OPEN`, `TEAMS_SET` ou `CANCELED`, `redirect(\`/game-days/${id}\`)` antes de montar o snapshot (`FINISHED` continua como hoje). Leia o status com uma consulta leve se o snapshot não o trouxer. Com D13 = B: no lugar do redirect, o painel mostra um `Card` "A pelada ainda não começou." com o `StartGameDayButton`, e a tela ao vivo mostra só "A pelada ainda não começou.".
9. **Início (`src/app/(app)/page.tsx`).** O botão "Abrir painel"/"Acompanhar" do cartão da próxima pelada passa a aparecer só com a pelada `LIVE`. Em `TEAMS_SET`, fica só "Ver a pelada" (iniciar é na página da pelada).
10. **Tempo real:** a página da pelada é renderizada no servidor e não escuta o SSE. O jogador que estiver com ela aberta vê o botão liberado quando recarregar ou navegar de volta. Fica assim neste plano (veja a seção 15).

### Cenários BDD

```gherkin
# language: pt
Funcionalidade: Iniciar a pelada antes de abrir o painel
  Como organizador
  Quero dizer quando a pelada começa
  Para os jogadores só acompanharem ao vivo quando houver o que acompanhar

  Contexto:
    Dado que a pelada "Pelada de quinta" está com status "Times definidos"

  Cenário: Organizador vê "Iniciar pelada" no lugar do painel
    Dado que sou organizador
    Quando abro "/game-days/{id}"
    Então vejo o botão "Iniciar pelada"
    E não vejo o botão "Abrir painel ao vivo"

  Cenário: Desistir na confirmação
    Dado que sou organizador
    Quando toco em "Iniciar pelada"
    Então abre o modal "Iniciar pelada?" com os botões "Cancelar" e "Iniciar"
    Quando toco em "Cancelar"
    Então o modal fecha
    E a pelada continua "Times definidos"

  Cenário: Iniciar leva ao painel
    Dado que sou organizador
    Quando toco em "Iniciar pelada" e depois em "Iniciar"
    Então a pelada passa para "Rolando agora"
    E vou para "/game-days/{id}/panel"
    E o painel mostra a partida 1 "Pronta para começar" com o botão "Iniciar partida"

  Cenário: Depois de iniciada, o painel volta a ser o botão da página
    Dado que a pelada já foi iniciada
    Quando abro "/game-days/{id}" como organizador
    Então vejo "Abrir painel ao vivo" e não vejo "Iniciar pelada"

  Cenário: Dois organizadores iniciam ao mesmo tempo
    Dado que dois organizadores tocam em "Iniciar" quase juntos
    Então os dois vão para o painel
    E a auditoria registra "Pelada iniciada" uma vez só

  Cenário: Jogador vê o acompanhamento desabilitado (D14 = A)
    Dado que sou jogador
    Quando abro "/game-days/{id}"
    Então o botão "Acompanhar ao vivo" aparece desabilitado
    E tocar nele não muda de página
    E vejo "Libera quando o organizador iniciar a pelada."

  Cenário: Jogador acompanha depois do início
    Dado que o organizador iniciou a pelada
    Quando eu, jogador, recarrego "/game-days/{id}"
    Então o botão "Acompanhar ao vivo" está habilitado e leva para "/game-days/{id}/live"

  Cenário: Painel pelo endereço antes do início (D13 = A)
    Dado que sou organizador
    Quando digito o endereço "/game-days/{id}/panel"
    Então volto para "/game-days/{id}", onde está o "Iniciar pelada"

  Cenário: Tela ao vivo pelo endereço antes do início (D13 = A)
    Dado que sou jogador
    Quando digito o endereço "/game-days/{id}/live"
    Então volto para "/game-days/{id}"

  Cenário: Partida não começa com a pelada parada
    Quando alguém chama o START da partida 1 pela API com a pelada em "Times definidos"
    Então recebe 409 com "Inicie a pelada antes de começar a partida."

  Cenário: Times travam ao iniciar (D15 = A)
    Dado que o organizador iniciou a pelada e nenhuma partida começou
    Quando ele abre as configurações da pelada
    Então "Refazer times" aparece desabilitado e "Restaurar" não aparece

  Cenário: Pelada sem times
    Dado que a pelada está com "Inscrições abertas"
    Então nem o organizador vê "Iniciar pelada" nem o jogador vê "Acompanhar ao vivo"

  Cenário: Endpoint protegido
    Dado que sou jogador
    Quando chamo "POST /api/game-days/{id}/start"
    Então recebo 403
```

---

## F8. Chave PIX obrigatória

### Objetivo

Hoje a chave PIX é opcional; sem ela, quem escolhe PIX na inscrição lê "O organizador não cadastrou chave PIX." e mesmo assim precisa anexar comprovante. O organizador passa a ser obrigado a informar a chave ao criar a pelada.

### Arquivos

- `src/lib/validation.ts` (`gameDaySchema`).
- `src/app/api/game-days/route.ts` e `src/app/api/game-days/[id]/route.ts`.
- `src/components/forms/GameDayForm.tsx`.
- `src/app/(app)/game-days/new/page.tsx` (D18 = A).
- Só com D16 = B: `src/lib/pix-key.ts` + `tests/pix-key.test.ts`.

### Passos

1. **Schema.** Com D17 = A, em `gameDaySchema`: `pixKey: z.string().trim().min(1, "Informe a chave PIX.").max(120)`. Vale para criar e editar. Com D17 = B: o `gameDaySchema` fica como está e a rota `POST` usa `gameDaySchema.extend({ pixKey: <a regra obrigatória> })`.
2. **Formato (só D16 = B).** `src/lib/pix-key.ts` com `isValidPixKey(value: string): boolean`: CPF (11 dígitos, com ou sem pontuação, dígitos verificadores), CNPJ (14 dígitos, verificadores), e-mail, celular (`+55` opcional, DDD e 8 ou 9 dígitos) ou UUID. Use com `.refine(isValidPixKey, "Chave PIX inválida. Use CPF, CNPJ, e-mail, celular com DDD ou chave aleatória.")`. Testes para cada formato, válido e inválido.
3. **Rotas.** `pixKey: input.pixKey || null` vira `pixKey: input.pixKey` onde a chave passou a ser obrigatória.
4. **Formulário.** O campo "Chave PIX" ganha `required` e o hint "Obrigatória. Aparece para quem escolher pagar por PIX.". O erro do servidor continua chegando por `errors.pixKey`.
5. **Chave da última pelada (D18 = A).** Em `new/page.tsx`, busque `prisma.gameDay.findFirst({ where: { createdById: user.id, pixKey: { not: null } }, orderBy: { createdAt: "desc" }, select: { pixKey: true } })` (use o usuário devolvido por `pageAdmin()`; se ele não devolver, ajuste para devolver) e passe `{ ...NEW_GAMEDAY, pixKey: ultima?.pixKey ?? "" }` como `initial`.
6. **O que não muda:** a mensagem "O organizador não cadastrou chave PIX." do `RegistrationPanel` continua para as peladas antigas que ainda estiverem sem chave.

### Cenários BDD

```gherkin
# language: pt
Funcionalidade: Chave PIX obrigatória na pelada
  Como jogador que paga por PIX
  Quero sempre ter a chave do organizador
  Para não ficar sem saber para onde mandar o dinheiro

  Cenário: Criar sem chave
    Dado que sou organizador em "/game-days/new"
    E apaguei a chave PIX
    Quando toco em "Criar pelada"
    Então a pelada não é criada
    E o campo "Chave PIX" pede para ser preenchido

  Cenário: Servidor também recusa
    Quando chamo "POST /api/game-days" sem "pixKey"
    Então recebo 400 com "Informe a chave PIX." no campo "pixKey"

  Cenário: Chave da última pelada (D18 = A)
    Dado que a última pelada que eu criei tem a chave "pix@voacraque.com"
    Quando abro "/game-days/new"
    Então o campo "Chave PIX" já vem com "pix@voacraque.com"

  Cenário: Primeiro organizador sem pelada anterior
    Dado que nunca criei uma pelada
    Quando abro "/game-days/new"
    Então o campo "Chave PIX" vem vazio

  Cenário: Pelada antiga sem chave (D17 = A)
    Dado que a pelada "Pelada antiga" não tem chave PIX
    Quando abro "Editar pelada" e salvo sem preencher a chave
    Então vejo "Informe a chave PIX."
    E nada é salvo

  Cenário: Não dá para apagar a chave (D17 = A)
    Dado que a pelada tem a chave "pix@voacraque.com"
    Quando abro "Editar pelada", apago a chave e salvo
    Então vejo "Informe a chave PIX."
```

---

## F9. Comprovante enviado só ao confirmar a inscrição

### Objetivo

Hoje, no cartão "Entrar na pelada", escolher a imagem em "Anexar comprovante" já envia o arquivo para o bucket (`uploadReceipt` no `onChange`), mesmo que o jogador desista da inscrição. Passa a ser assim:

1. "Anexar comprovante" abre o seletor de arquivo.
2. Escolhida uma imagem válida, abre o `ReceiptModal` com a **prévia** e os botões **Cancelar | Confirmar** (no lugar de "Recusar | Aprovar", que continuam existindo para o organizador).
3. "Cancelar" desiste do anexo. "Confirmar" só deixa o arquivo **preparado**; nada é enviado.
4. Com o arquivo preparado, no lugar do botão "Anexar comprovante" aparece: **nome do arquivo | olho | X**. O olho abre o comprovante num modal sem botões embaixo; o X tira o comprovante e o botão "Anexar comprovante" volta.
5. `uploadReceipt` roda **só** ao tocar em "Confirmar inscrição".

### Arquivos

- `src/hooks/useRegistrationPanel.ts`.
- `src/components/gameday/RegistrationPanel.tsx`.
- `src/components/gameday/ReceiptModal.tsx`: modo de prévia.
- `src/lib/upload-rules.ts` (de F3; se F9 for feito antes, crie aqui).

### Passos

1. **`ReceiptModal` com prévia.** Acrescente a prop `confirmation?: { onCancel: () => void; onConfirm: () => void }`. Com ela, embaixo da imagem, `grid grid-cols-2 gap-2`: "Cancelar" (`secondary`, `size="lg"`, ícone `X`) e "Confirmar" (primário, `size="lg"`, ícone `Check`). Com `confirmation`, fechar pelo X, Esc ou toque fora vale como "Cancelar". `decision` (organizador: "Recusar | Aprovar") não muda, e as duas props não são usadas juntas. Sem nenhuma das duas, o modal é só visualização (é o caso do olho). A tela cheia continua funcionando com URLs `blob:`.
2. **Estado no hook.** Troque o `receiptUrl` de hoje por:
   - `reviewing: { file: File; previewUrl: string } | null`: arquivo escolhido, aberto no modal de prévia;
   - `receipt: { file: File; previewUrl: string } | null`: arquivo confirmado, preparado para envio;
   - `uploaded: { file: File; url: string } | null`: cache do envio, para não reenviar se o `POST` da inscrição falhar depois de o arquivo subir;
   - `viewingPrepared: boolean`: modal do olho aberto.
3. **Escolher o arquivo.** `pickReceipt(file)`: `checkImageFile(file, RECEIPT_MAX_MB)`; com erro, mostra em `message` e não abre nada. Válido: `URL.createObjectURL(file)` e abre a prévia (`reviewing`). O `<input type="file">` zera o `value` no `onChange`, para escolher o mesmo arquivo de novo depois de um X. **Não** chama `uploadReceipt`.
4. **Prévia.** "Cancelar": revoga a URL e limpa `reviewing`; o botão "Anexar comprovante" continua lá. "Confirmar": `receipt = reviewing` (revogando a URL de um `receipt` anterior), `reviewing = null`. Nenhuma requisição.
5. **Linha do comprovante preparado.** Com `receipt`, no lugar do botão "Anexar comprovante": uma linha de 56px (`rounded-xl bg-night-800 px-3`) com ícone `Receipt`, o nome do arquivo (`min-w-0 flex-1 truncate`, com `title` mostrando o nome inteiro), botão `Eye` (`aria-label="Ver comprovante"`) e botão `X` (`aria-label="Remover comprovante"`), os dois com 44px. Olho → `ReceiptModal` com `url = receipt.previewUrl`, título "Seu comprovante", sem `decision` nem `confirmation`. X → revoga a URL, limpa `receipt` e `uploaded`.
6. **`uploadReceipt(file): Promise<string>`** passa a só enviar e devolver a URL (sem mexer em estado de tela), e é chamada **apenas** dentro de `subscribe()`.
7. **`subscribe()`.** Com PIX:
   - sem `receipt` → `message` "Anexe o comprovante do PIX." sem chamar a API (o servidor continua recusando também);
   - com `receipt`: se `uploaded?.file !== receipt.file`, chama `uploadReceipt(receipt.file)` e guarda em `uploaded`. Falhou → mensagem, nada de inscrição, o comprovante continua preparado;
   - `POST /registrations` com `receiptUrl: uploaded.url`. Falhou → mensagem; o `uploaded` fica guardado para a próxima tentativa.
   Com "No local": não envia nada, mesmo que exista um `receipt` preparado (ele só fica guardado se o jogador voltar para PIX). O botão mostra "Enviando comprovante..." durante o envio e "Inscrevendo..." durante o `POST`; "Anexar comprovante", olho e X ficam desabilitados nesse meio tempo. Deu certo: revoga as URLs e `router.refresh()`, como hoje.
8. **Limpeza.** Revogue as URLs `blob:` no desmonte e sempre que trocar ou tirar o arquivo.
9. **Modais irmãos.** Os dois `ReceiptModal` (prévia e olho) ficam fora do `Card`, como irmãos, seguindo o padrão do projeto.

### Cenários BDD

```gherkin
# language: pt
Funcionalidade: Comprovante PIX só enviado ao confirmar a inscrição
  Como jogador
  Quero conferir o comprovante antes de anexar e poder desistir
  Sem que a imagem vá para o servidor antes da hora

  Contexto:
    Dado que a pelada "Pelada de quinta" está com inscrições abertas
    E estou no cartão "Entrar na pelada" com "PIX" escolhido

  Cenário: Escolher o arquivo abre a prévia
    Quando toco em "Anexar comprovante" e escolho "pix-quinta.jpg"
    Então abre o modal com a prévia do comprovante
    E vejo os botões "Cancelar" e "Confirmar"
    E não vejo "Recusar" nem "Aprovar"
    E nenhum arquivo foi enviado para o servidor

  Cenário: Cancelar a prévia
    Dado que a prévia de "pix-quinta.jpg" está aberta
    Quando toco em "Cancelar"
    Então o modal fecha
    E o botão "Anexar comprovante" continua no cartão

  Cenário: Confirmar só prepara
    Dado que a prévia de "pix-quinta.jpg" está aberta
    Quando toco em "Confirmar"
    Então o modal fecha
    E no lugar de "Anexar comprovante" vejo "pix-quinta.jpg" com um ícone de olho e um X
    E nenhum arquivo foi enviado para o servidor

  Cenário: Ver o comprovante preparado
    Dado que "pix-quinta.jpg" está preparado
    Quando toco no ícone de olho
    Então abre um modal com o comprovante e sem botões embaixo

  Cenário: Tirar o comprovante
    Dado que "pix-quinta.jpg" está preparado
    Quando toco no X
    Então o botão "Anexar comprovante" volta
    E posso escolher "pix-quinta.jpg" de novo

  Cenário: Envio só ao confirmar a inscrição
    Dado que "pix-quinta.jpg" está preparado
    Quando toco em "Confirmar inscrição"
    Então o comprovante é enviado e, em seguida, a inscrição é feita
    E aparece o toast "Inscrição feita. Boa pelada!"
    E em "Sua inscrição" vejo "Ver meu comprovante"

  Cenário: PIX sem comprovante
    Quando toco em "Confirmar inscrição" sem anexar nada
    Então vejo "Anexe o comprovante do PIX."
    E nada é enviado

  Cenário: Arquivo inválido
    Quando escolho "comprovante.pdf"
    Então vejo "Formato inválido. Envie uma imagem JPEG, PNG ou WebP."
    E a prévia não abre

  Cenário: Arquivo grande demais
    Quando escolho uma imagem de 8 MB
    Então vejo "Arquivo muito grande. O limite é 5 MB."

  Cenário: Inscrição falha depois do envio
    Dado que "pix-quinta.jpg" está preparado
    E a pelada lota enquanto eu confirmo
    Quando toco em "Confirmar inscrição"
    Então o comprovante é enviado, a inscrição é recusada e vejo a mensagem do servidor
    Quando a vaga reabre e toco em "Confirmar inscrição" de novo
    Então a inscrição é feita sem enviar o comprovante uma segunda vez

  Cenário: Trocar para "No local"
    Dado que "pix-quinta.jpg" está preparado
    Quando troco para "No local" e toco em "Confirmar inscrição"
    Então a inscrição é feita como "No local"
    E nenhum comprovante é enviado
```

---

## F10. Cancelar pelada no lugar de encerrar antes de começar

### Objetivo

Hoje "Encerrar pelada" aparece desde "Inscrições abertas", e encerrar uma pelada que nem começou a deixa como "Encerrada", com ranking e estatísticas de uma pelada que não existiu (e, com o MMR, um "MMR da pelada não aplicado" na auditoria). Passa a ser assim:

- Antes de a pelada começar, **não existe "Encerrar pelada"** (nem no "Fim de papo" da página, nem no painel).
- Nas configurações (`/game-days/[id]/settings`) aparece **"Cancelar pelada"**: fecha as inscrições e muda a pelada para o status novo **`CANCELED`** ("Cancelada").
- O momento exato em que um botão dá lugar ao outro segue a D19.

### Arquivos

- `prisma/schema.prisma` + migration nova.
- `src/lib/gameday-lifecycle.ts` (de F7) e `tests/gameday-lifecycle.test.ts`.
- `src/services/gameday.ts`: `cancelGameDay` e a trava em `finishGameDay`.
- `src/app/api/game-days/[id]/cancel/route.ts` (novo).
- `src/components/gameday/CancelGameDayButton.tsx` + `src/hooks/useCancelGameDay.ts` (novos).
- `src/app/(app)/game-days/[id]/settings/page.tsx`, `src/app/(app)/game-days/[id]/page.tsx`, `src/components/live/LivePanel.tsx`.
- `src/lib/labels.ts`, `src/lib/audit-actions.ts`, `src/lib/admin-registration.ts` (+ `tests/admin-registration.test.ts`), `src/app/(app)/page.tsx`, `src/app/(app)/game-days/page.tsx`, `src/app/api/game-days/[id]/route.ts`.

### Passos

1. **Schema e migration.** `CANCELED` no fim do enum `GameDayStatus` e `canceledAt DateTime?` em `GameDay` (com D20 = B, também `cancelReason String?`). Crie a migration com `--create-only` dentro do container (seção 14), com o timestamp depois de `20261016000000_player_rating` (a última da `main`). O SQL esperado:
   ```sql
   ALTER TYPE "GameDayStatus" ADD VALUE 'CANCELED';
   ALTER TABLE "GameDay" ADD COLUMN "canceledAt" TIMESTAMP(3);
   ```
   Depois, `prisma generate` **dentro do container** e reinício dele (armadilha conhecida: o dev server guarda o cliente antigo).
2. **O compilador aponta o resto.** Todo `Record<GameDayStatus, ...>` passa a exigir `CANCELED`:
   - `GAMEDAY_STATUS_LABEL`: `CANCELED: "Cancelada"`;
   - tons da lista `/game-days` (`src/app/(app)/game-days/page.tsx`): `CANCELED: "bad"`;
   - selo da página da pelada: `LIVE` → `good`, `CANCELED` → `bad`, resto → `info`;
   - `GameDayPhase` em `admin-registration.ts` ganha `CANCELED`; `checkAdminRegistration` e `checkAdminRemoval` recusam com "Esta pelada foi cancelada." (com teste);
   - corrija o que mais o `npm run typecheck` apontar.
3. **Regras puras (D19).** Em `gameday-lifecycle.ts`:
   ```ts
   export function canCancel(phase: Phase): boolean;
   export function canFinish(phase: Phase): boolean;
   ```
   D19 = B: `canCancel` = status `OPEN`, `TEAMS_SET` ou `LIVE`, e `!matchStarted`; `canFinish` = status `LIVE` e `matchStarted`. D19 = A: `canCancel` = `OPEN` ou `TEAMS_SET`; `canFinish` = `LIVE`. Nunca os dois `true` ao mesmo tempo. Testes para todas as combinações.
4. **Serviço `cancelGameDay(gameDayId, actor)`** em `src/services/gameday.ts`:
   - 404 se não existe; `FINISHED` → conflito "Esta pelada já foi encerrada."; `CANCELED` → "Esta pelada já foi cancelada."; `!canCancel` → "A primeira partida já começou. Para terminar a pelada, use "Encerrar pelada".".
   - Numa transação: confira de novo que nenhuma partida começou; apague as partidas (todas `SCHEDULED`), as reservas e os times, como o `restoreGameDay` faz; `updateMany({ where: { id, status: { in: [os status permitidos] } }, data: { status: "CANCELED", canceledAt: new Date() } })`, e `count === 0` → conflito (dois cancelamentos ao mesmo tempo).
   - **Inscrições e pagamentos ficam** (o organizador ainda precisa saber quem pagou para devolver).
   - **Sem MMR:** `cancelGameDay` não chama `applyGameDayRatings` e não mexe em `ratedAt` nem em `ratingSkippedReason`. A pelada cancelada não tem partida encerrada e não é `FINISHED`, então nem a recomputação (`recomputeAllRatings`, que só lê peladas `FINISHED`) a enxerga.
   - Auditoria com a ação nova `GAMEDAY_CANCELED` ("Pelada cancelada"), resumo `"{título} cancelada"`, `before`/`after` com o status. Depois `publishGameDay(gameDayId, "gameday-canceled")`.
   - Rota `POST /api/game-days/[id]/cancel` com `requireAdmin()`. Com D20 = B, corpo `{ reason?: string }` validado com zod (até 200, `trim`) e gravado em `cancelReason`.
5. **Trava em `finishGameDay`.** Logo depois do `if (gameDay.status === "FINISHED")` de hoje, **antes** de fechar a partida aberta e antes da transação que aplica o MMR: recuse `CANCELED` ("Esta pelada foi cancelada.") e, quando `!canFinish` (com `matchStarted` tirado de `gameDay.matches`, que a consulta já traz), recuse com "Nenhuma partida começou. Para desistir da pelada, use "Cancelar pelada" nas configurações.". Dentro da transação, o `updateMany` condicional de hoje (`status: { not: "FINISHED" }`) passa a `status: { notIn: ["FINISHED", "CANCELED"] }`, para um cancelamento simultâneo não virar encerramento com MMR. O botão já não aparece nesses casos; a trava protege a API.
6. **"Fim de papo".** Na página da pelada, a seção "Fim de papo" com o `FinishGameDayButton` só aparece para o organizador quando `canFinish({ status, matchStarted: gameDay.matches.length > 0 })` (a consulta da página já traz a primeira partida fora de `SCHEDULED`). No `LivePanel`, a mesma regra, com `matchStarted` tirado do snapshot (alguma partida em andamento, pausada ou encerrada; confira os campos que o snapshot já tem).
7. **Configurações.** No cartão "Ações da pelada", por último, quando `canCancel`: `CancelGameDayButton`, `Button variant="danger" size="lg" className="w-full"` com ícone `Ban` e "Cancelar pelada". Confirmação na própria tela, no mesmo molde do `FinishGameDayButton` (caixa `rose`): "As inscrições fecham, os times e a partida agendada são apagados e a pelada fica como "Cancelada" para todo mundo. As inscrições e os pagamentos continuam registrados. Isso não volta atrás." e os botões "Voltar" (`secondary`) e "Cancelar mesmo" (`danger`, "Cancelando..."). Com D20 = B, um `Textarea` opcional "Motivo (aparece para os inscritos)" dentro da caixa. Deu certo: toast "Pelada cancelada.", `router.push(\`/game-days/${id}\`)` e `router.refresh()`.
   - Com a pelada `CANCELED` (ou `FINISHED`), a página de configurações mostra só um `Card` "Esta pelada foi cancelada." (ou "encerrada"), sem "Refazer times", "Editar pelada", "Inscrever jogadores" nem "Cancelar pelada". A engrenagem que leva às configurações some da página de uma pelada cancelada.
8. **Página da pelada cancelada.** Selo "Cancelada" em vermelho e, logo abaixo do cabeçalho, um `Card` `border-rose-500/30 bg-rose-500/10`: "Esta pelada foi cancelada pelo organizador." (com D20 = B, o motivo em seguida). Para o jogador inscrito que escolheu PIX, mais uma linha: "Se você já pagou, combine a devolução com o organizador.". Somem: `RegistrationPanel`, times, botões ao vivo, "Fim de papo" e "Quem vai". O organizador continua vendo o botão "Pagamentos" (para controlar devoluções; o `PATCH` de pagamento continua funcionando).
9. **Outras portas fechadas.** `PATCH /api/game-days/[id]` recusa com "Pelada cancelada não pode ser editada." (e a página de edição volta para a página da pelada). A inscrição do jogador já exige `OPEN`; a do organizador fica recusada pelo passo 2; os times, pelo `teamsLocked` de F7; "Restaurar" já exige `TEAMS_SET`; "Iniciar pelada", pelo `startGameDay`.
10. **Listas.** No início (`src/app/(app)/page.tsx`), a consulta da próxima pelada (`status: { not: "FINISHED" }`) passa a `status: { notIn: ["FINISHED", "CANCELED"] }`, para uma pelada cancelada não aparecer como "próxima". Em `/game-days`, a cancelada aparece com o selo vermelho (pela ordem do enum, depois das encerradas). Ranking, MMR, estatísticas e o atalho ao vivo só olham `FINISHED`/`LIVE`; confira e registre no relatório. Na `main` de hoje: o ranking de gols e vitórias (`src/services/ranking.ts`) conta escalações e eventos de partidas `FINISHED`; o MMR só é aplicado por `finishGameDay` e recomputado a partir de peladas `FINISHED`; a aba Geral do `/ranking` lê `PlayerRating`, que uma pelada cancelada nunca toca.

### Cenários BDD

```gherkin
# language: pt
Funcionalidade: Cancelar a pelada em vez de encerrar o que nem começou
  Como organizador
  Quero cancelar uma pelada que não vai acontecer
  Sem que ela vire uma pelada "encerrada" no histórico

  Contexto:
    Dado que sou organizador
    E a pelada "Pelada de quinta" tem 12 inscritos, 3 deles pagos por PIX

  Cenário: Sem "Encerrar" com inscrições abertas
    Dado que a pelada está com "Inscrições abertas"
    Quando abro "/game-days/{id}"
    Então não vejo a seção "Fim de papo" nem o botão "Encerrar pelada"

  Cenário: Sem "Encerrar" com times definidos
    Dado que a pelada está com "Times definidos"
    Quando abro "/game-days/{id}"
    Então não vejo o botão "Encerrar pelada"

  Cenário: Cancelar pelas configurações
    Dado que a pelada está com "Times definidos"
    Quando abro "/game-days/{id}/settings"
    Então vejo o botão "Cancelar pelada"
    Quando toco em "Cancelar pelada"
    Então aparece o aviso de que os times somem e isso não volta atrás
    Quando toco em "Cancelar mesmo"
    Então aparece o toast "Pelada cancelada."
    E volto para "/game-days/{id}" com o selo "Cancelada"
    E vejo "Esta pelada foi cancelada pelo organizador."
    E os times não aparecem mais

  Cenário: Voltar na confirmação
    Quando toco em "Cancelar pelada" e depois em "Voltar"
    Então nada muda

  Cenário: Inscrições ficam registradas
    Dado que a pelada foi cancelada
    Quando abro "Pagamentos"
    Então os 12 inscritos continuam lá, com a situação de pagamento de cada um

  Cenário: Jogador vê a pelada cancelada
    Dado que a pelada foi cancelada
    E eu, jogador, estava inscrito com PIX
    Quando abro "/game-days/{id}"
    Então vejo "Esta pelada foi cancelada pelo organizador."
    E vejo "Se você já pagou, combine a devolução com o organizador."
    E não vejo o cartão de inscrição nem "Acompanhar ao vivo"

  Cenário: Ninguém mais se inscreve
    Dado que a pelada foi cancelada
    Quando um jogador chama "POST /api/game-days/{id}/registrations"
    Então recebe a recusa de inscrições encerradas

  Cenário: Cancelada some do início
    Dado que a pelada cancelada era a próxima pelada
    Quando abro o início
    Então ela não aparece como próxima pelada

  Cenário: Iniciada sem querer pode ser cancelada (D19 = B)
    Dado que toquei em "Iniciar pelada" e nenhuma partida começou
    Então não vejo "Encerrar pelada" na página nem no painel
    E nas configurações vejo "Cancelar pelada"

  Cenário: Depois do primeiro apito, só encerrar (D19 = B)
    Dado que a partida 1 já começou
    Então vejo "Encerrar pelada" em "Fim de papo"
    E nas configurações não vejo "Cancelar pelada"
    Quando chamo "POST /api/game-days/{id}/cancel"
    Então recebo 409 com "A primeira partida já começou. Para terminar a pelada, use "Encerrar pelada"."

  Cenário: API de encerrar recusa pelada que não começou
    Dado que a pelada está com "Inscrições abertas"
    Quando chamo "POST /api/game-days/{id}/finish"
    Então recebo 409 com "Nenhuma partida começou. Para desistir da pelada, use "Cancelar pelada" nas configurações."
    E a pelada continua sem "ratedAt" e a auditoria não ganha "MMR da pelada não aplicado"

  Cenário: Cancelar não mexe no MMR
    Dado que a pelada foi cancelada
    Então a auditoria não tem "MMR da pelada aplicado" nem "MMR da pelada não aplicado" para ela
    E o MMR e a posição de todos no ranking geral continuam os mesmos
    Quando o organizador recomputa o MMR pelo painel do sistema
    Então a pelada cancelada não entra na recomputação

  Cenário: Pelada cancelada não se edita
    Dado que a pelada foi cancelada
    Quando abro "/game-days/{id}/settings"
    Então vejo só "Esta pelada foi cancelada."
    E "PATCH /api/game-days/{id}" responde 409 com "Pelada cancelada não pode ser editada."

  Cenário: Auditoria
    Quando cancelo a pelada
    Então a auditoria registra "Pelada cancelada" com o status anterior

  Cenário: Endpoint protegido
    Dado que sou jogador
    Quando chamo "POST /api/game-days/{id}/cancel"
    Então recebo 403
```

---

## 13. Ordem de execução e commits

**Antes de criar a branch:** rode `git status` na `main` atualizada (`git pull`). Em 25/10 a working tree só tinha arquivos não rastreados de `docs/` (os da lista "Não inclua" abaixo); as mudanças em andamento que este plano citava antes (`drop_stars_voters` e afins) foram absorvidas pelo PR #14 ou descartadas. Se aparecer qualquer outra mudança sem commit, sobretudo em `prisma/`, **pare e pergunte** ao Gabriel antes de seguir; F10 traz uma migration e ela não pode ser aplicada junto de outra que ninguém revisou.

Crie `feat/placar-perfil-data-e-story` a partir da `main` (D12 resolvida). A ordem vai do menor para o maior. F1–F6 são independentes entre si; F7 vem antes de F10 (F10 acrescenta regras ao `gameday-lifecycle.ts` de F7), e F3 vem antes de F9 (F9 reaproveita o `upload-rules.ts` de F3):

| # | Funcionalidade | Commits sugeridos |
| --- | --- | --- |
| 1 | F5 | `feat(gameday): pelada nova com 8 minutos e 4 por time` |
| 2 | F1 | `fix(live): placar com caixas e digitos de largura fixa` |
| 3 | F4 | `feat(gameday): seletor de data e hora` e `test(gameday): calendario do seletor` |
| 4 | F3 | `feat(profile): foto ampliada e troca so ao salvar`, `feat(profile): aviso ao sair sem salvar` e `test(profile): regras do aviso de saida` |
| 5 | F6 | `feat(stats): campanha do jogador na pelada`, `feat(story): novo cartao de desempenho` e `test(story): destaque, selos e campanha` |
| 6 | F8 | `feat(gameday): chave pix obrigatoria` (e, com D16 = B, `test(gameday): formato da chave pix`) |
| 7 | F7 | `feat(gameday): iniciar pelada antes do painel` e `test(gameday): ciclo de vida da pelada` |
| 8 | F10 | `feat(gameday): status cancelada` (schema + migration), `feat(gameday): cancelar pelada nas configuracoes` e `test(gameday): cancelar e encerrar` |
| 9 | F9 | `feat(registration): comprovante enviado so ao confirmar a inscricao` |

Commits pequenos, mensagens em português no estilo do histórico (`feat(live): ...`). **Não faça push nem abra PR**; o Gabriel revisa antes.

**Não inclua nos commits:** este plano, `docs/figma-export/`, `docs/planos/plano-goleiro-fixo-na-trave.md`, `docs/planos/plano-inscricao-pelo-organizador.md`, `docs/planos/plano-mmr-e-ranking.md` e qualquer mudança sem commit que não seja deste plano. Use `git add` com caminhos explícitos.

---

## 14. Verificação

Ao final de cada funcionalidade:

1. `npm run typecheck` sem erros.
2. `npm test` passando (incluindo os testes novos `calendar`, `leave-guard`, `upload-rules`, `story-summary`, `gameday-lifecycle` e, com D16 = B, `pix-key`).
3. No navegador, percorra os cenários BDD da funcionalidade em largura de celular (375px). Salve os screenshots em `docs/verificacoes/placar-perfil-story/` (ex.: `f1-placar-pausada.png`, `f3-zoom-foto.png`, `f3-descartar-alteracoes.png`, `f4-folha-data.png`, `f5-padroes.png`, `f6-story.png`, `f7-iniciar-pelada.png`, `f7-acompanhar-desabilitado.png`, `f8-pix-obrigatoria.png`, `f9-previa-comprovante.png`, `f9-comprovante-preparado.png`, `f10-cancelar-pelada.png`, `f10-pelada-cancelada.png`).
4. **F1:** registre no relatório as medidas (`getBoundingClientRect().x` e `width`) das três caixas do placar em cada estado, antes e depois da correção. Para simular a fonte sem algarismos fixos, injete no navegador `font-variant-numeric: normal` e uma fonte de algarismos proporcionais no placar e confira que os dígitos não andam.
5. **F3:** confira na aba de rede que nenhum `POST /api/uploads` acontece ao escolher a foto, só ao salvar.
6. **F6:** baixe o PNG gerado (ou leia o canvas com `toDataURL` pelo `javascript_tool`) e salve em `docs/verificacoes/placar-perfil-story/f6-story.png`. Gere pelo menos três: com foto e selos, sem foto e sem gols, e com 11 partidas. Confira as faixas de 250px numa imagem com as faixas pintadas por cima (só para conferir; não deixe isso no código).
7. **F7 e F10:** passe uma pelada de teste por todo o ciclo: `OPEN` → sorteio (`TEAMS_SET`) → "Iniciar pelada" (`LIVE`, sem partida) → cancelar (D19 = B); e outra até o primeiro apito, conferindo que "Cancelar" some e "Encerrar" aparece. Confira o status no banco a cada passo e as entradas da auditoria. Na cancelada, confira que `ratedAt` e `ratingSkippedReason` ficam nulos, que nenhum `RatingChange` foi criado e que a aba Geral do `/ranking` não mudou. Na que chegou ao primeiro apito, encerre e confira o "MMR da pelada aplicado" (ou "não aplicado", se nenhuma partida terminou com escalação). Teste a visão do jogador com a sessão de `jogadorteste1`.
8. **F9:** confira na aba de rede que nenhum `POST /api/uploads` acontece ao escolher, confirmar a prévia, abrir o olho ou tirar o comprovante; só ao tocar em "Confirmar inscrição", seguido do `POST /registrations`. Para entregar uma imagem ao `<input type="file">` no navegador embutido, use o caminho já conhecido (servidor local com CORS e `DataTransfer` montado por `javascript_tool`).

Ambiente local (Windows), com o que já se sabe:

- O container `voacraque-app-dev` costuma estar de pé em `localhost:3000` com hot-reload e serve a branch atual; use `preview_start` com `url: "http://localhost:3000"` em vez de subir outro servidor. Se ele estiver parado, avise o Gabriel.
- O banco de dev está no container `voacraque-db-dev`. Rode scripts e comandos do Prisma **dentro** do container do app (`docker exec voacraque-app-dev ...`). O `command` do container roda `migrate deploy` ao subir, então reiniciá-lo aplica toda migration que estiver no working tree; antes de reiniciar, confira com `git status` que não há migration de fora deste plano. Confira também com `docker exec voacraque-app-dev npx prisma migrate status` que a `20261016000000_player_rating` (do MMR) já está aplicada no banco de dev antes de criar a de F10. A migration de F10 (e a de D7 = B, se marcada) se cria com `docker exec voacraque-app-dev npx prisma migrate dev --create-only --name gameday_canceled`, confere-se o SQL e aplica-se com `docker exec voacraque-app-dev npx prisma migrate deploy`, seguido de `npx prisma generate` no container e `docker restart voacraque-app-dev`. Antes de aplicar, faça um `pg_dump` do banco de dev para o scratchpad.
- Login de teste: `adminteste` / `adminteste` (ADMIN). Para jogador comum, `jogadorteste1` com a senha `PLAYER_PASSWORD` de `prisma/seed-pelada-teste.ts`.
- Para F6, use o seed do ranking: `docker exec voacraque-app-dev npm run db:seed:ranking-mmr` cria 30 jogadores (`rankingteste01` a `rankingteste30`, senha `Senhapadraoteste`) e 10 peladas `FINISHED` "Teste MMR · ..." com partidas, escalações, gols e MMR aplicado (logo, com MVP); rodar de novo apaga e recria essas peladas, e o MMR de todos é recomputado. Entre num desses jogadores para gerar o story com selos. Os casos que o seed não cobrir (sem foto e sem gols, 11 partidas) simule à mão e apague pelo nome ao terminar.
- O navegador embutido fica oculto e só hidrata depois de um `screenshot`; cliques por coordenada podem errar em 375px. Para lógica, clique por DOM (`el.click()`); para provar o que recebe o toque, use `document.elementFromPoint`.
- O `.env` usa SMTP real; nada aqui manda e-mail.

---

## 15. Fora do escopo

Anote no relatório se achar que algum destes merece uma tarefa própria, mas não implemente:

- **Fuso horário de `scheduledAt`.** O texto `"YYYY-MM-DDTHH:mm"` é interpretado no fuso do servidor, que no container é UTC: uma pelada marcada às 19:00 é gravada como 19:00 UTC (16:00 em Brasília). As páginas renderizadas no servidor mostram 19:00, mas componentes renderizados no navegador mostrariam 16:00. Corrigir exige decidir um fuso fixo (`America/Sao_Paulo`) e converter as datas já gravadas; merece um plano próprio.
- Apagar do bucket a foto antiga quando o jogador troca de foto, e a foto enviada que ficou órfã se o `PUT` do perfil falhar.
- Botão "Remover foto" no perfil.
- Aviso de alterações não salvas em outros formulários (editar pelada, avaliar jogadores).
- Trocar o seletor nativo dos filtros de data da auditoria.
- Cartão de story para quem não jogou, ou para a pelada inteira (times e artilharia).
- Mexer no painel além do placar (o plano do goleiro fixo, `docs/planos/plano-goleiro-fixo-na-trave.md`, também mexe no painel; se ele for executado antes, ajuste F1 em cima dele).
- Página da pelada atualizando sozinha pelo SSE quando o organizador inicia ou cancela (hoje ela é renderizada no servidor; o jogador vê a mudança ao recarregar).
- Desfazer o "Iniciar pelada" (voltar de `LIVE` para `TEAMS_SET`). Com D19 = B, quem iniciou sem querer pode cancelar; com D19 = A, não há saída além de "Encerrar".
- Reabrir uma pelada cancelada.
- Converter em `CANCELED` as peladas que já foram encerradas sem nenhuma partida (hoje `FINISHED` com `ratingSkippedReason`). Exige um script próprio e decidir o que fazer com o `ratedAt` delas.
- Avisar os inscritos por e-mail quando a pelada é cancelada, e controlar devoluções de PIX no app.
- Apagar do bucket os comprovantes de inscrições que nunca se completaram (o envio só acontece no "Confirmar inscrição", mas a inscrição ainda pode falhar depois dele).

---

## 16. Relatório final

Ao terminar, entregue ao Gabriel:

1. Quais decisões da seção 2 foram seguidas (e, se alguma não pôde ser, por quê).
2. Lista de commits.
3. Para cada funcionalidade: cenários BDD verificados no navegador, com os screenshots, e qualquer cenário que não passou, com o motivo.
4. As medidas do placar antes e depois (F1), os PNGs do story (F6) e o SQL da migration de F10.
5. Decisões de implementação tomadas por conta própria.
6. Limitações conhecidas.
7. Sugestões de próximas tarefas.
