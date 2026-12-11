# Plano: MMR, ranking geral e sorteio equilibrado

> **Revisão de 23/10/2026 — comece por aqui.** Este plano foi executado em 16/10 na branch `feat/mmr-e-ranking` (11 commits, de `d803ae6` a `5660bfa`, sem push nem PR). Em 23/10 o Gabriel mudou o modelo: **o MMR deixa de ser a mesma régua das estrelas**. A [seção 0](#0-revisão-de-2310-mmr-desvinculado-das-estrelas) descreve a mudança, traz as decisões novas (D17 a D26) e o passo a passo para alterar o que já foi implementado. **Onde a seção 0 e o resto do documento discordarem, vale a seção 0.** Os trechos substituídos levam a nota "Revisão de 23/10".
>
> **Para o Gabriel:** leia a seção [2. Como o MMR funciona](#2-como-o-mmr-funciona) para entender o modelo e depois a seção [3. Decisões](#3-decisões-para-o-gabriel). As opções recomendadas já vêm marcadas com `[x]`. Para escolher outra, mova o `x`. Se quiser algo diferente de todas, escreva embaixo da decisão. Os números das tabelas são de verdade: saem das fórmulas com as constantes propostas, então se algum valor te parecer errado é a constante que precisa mudar, e todas estão juntas em [2.9](#29-todas-as-constantes-num-só-lugar). Os cenários BDD são o critério de aceite.
>
> **Para o Sonnet (executor):** este documento é a especificação. Siga as opções marcadas com `[x]` na seção 3. A fórmula da seção 2 é normativa: implemente-a como está, inclusive as constantes, e **não invente ajustes**. Os cenários BDD precisam ser verdadeiros ao final. Se o código contradisser alguma premissa daqui, pare e pergunte. Detalhes que o documento não cobre, decida, siga e registre no relatório final.

---

## Sumário

0. [Revisão de 23/10: MMR desvinculado das estrelas](#0-revisão-de-2310-mmr-desvinculado-das-estrelas)
   - [0.1 O que muda](#01-o-que-muda)
   - [0.2 O que isso significa na prática](#02-o-que-isso-significa-na-prática)
   - [0.3 A fórmula: o que muda e o que fica](#03-a-fórmula-o-que-muda-e-o-que-fica)
   - [0.4 Decisões novas (D17 a D26)](#04-decisões-novas-d17-a-d26)
   - [0.5 O que fazer com cada peça já implementada](#05-o-que-fazer-com-cada-peça-já-implementada)
   - [0.6 Modelo de dados](#06-modelo-de-dados)
   - [0.7 Etapas e commits](#07-etapas-e-commits)
   - [0.8 Cenários BDD](#08-cenários-bdd)
   - [0.9 Verificação](#09-verificação)
   - [0.10 Riscos novos](#010-riscos-novos)
   - [0.11 Relatório final](#011-relatório-final)
1. [Contexto: o que existe hoje e o que muda](#1-contexto-o-que-existe-hoje-e-o-que-muda)
2. [Como o MMR funciona](#2-como-o-mmr-funciona)
   - [2.1 Escala, semente e o que o número significa](#21-escala-semente-e-o-que-o-número-significa)
   - [2.2 Os três blocos de cada partida](#22-os-três-blocos-de-cada-partida)
   - [2.3 Fator de aposta: quem tem mais estrelas arrisca mais](#23-fator-de-aposta-quem-tem-mais-estrelas-arrisca-mais)
   - [2.4 Normalização, calibração e travas](#24-normalização-calibração-e-travas)
   - [2.5 Tabela de pesos por evento](#25-tabela-de-pesos-por-evento)
   - [2.6 Exemplos de pelada inteira](#26-exemplos-de-pelada-inteira)
   - [2.7 As estrelas: primeira atribuição e revisão de 30 dias](#27-as-estrelas-primeira-atribuição-e-revisão-de-30-dias)
   - [2.8 Como o MMR entra no sorteio](#28-como-o-mmr-entra-no-sorteio)
   - [2.9 Todas as constantes num só lugar](#29-todas-as-constantes-num-só-lugar)
   - [2.10 De onde veio cada ideia](#210-de-onde-veio-cada-ideia)
3. [Decisões para o Gabriel](#3-decisões-para-o-gabriel)
4. [Modelo de dados](#4-modelo-de-dados)
5. [Implementação](#5-implementação)
6. [Cenários BDD](#6-cenários-bdd)
7. [Ordem de execução e commits](#7-ordem-de-execução-e-commits)
8. [Verificação](#8-verificação)
9. [Riscos e limitações conhecidas](#9-riscos-e-limitações-conhecidas)
10. [Fora do escopo](#10-fora-do-escopo)
11. [Relatório final](#11-relatório-final)

---

## 0. Revisão de 23/10: MMR desvinculado das estrelas

> **Para o Gabriel:** leia 0.1 e 0.2 para entender o efeito da mudança e marque as decisões de 0.4 (as recomendadas já vêm com `[x]`). O resto da seção é para o executor.
>
> **Para o Sonnet (executor):** trabalhe na branch `feat/mmr-e-ranking`, **por cima** do que já está commitado (D26). Siga as opções `[x]` de 0.4 e as etapas de 0.7, nesta ordem. A fórmula de 0.3 é normativa, como a seção 2 era. Os cenários de 0.8 são o critério de aceite junto com os da seção 6 que continuam valendo (a lista está em 0.8). Se o código contradisser alguma premissa daqui, pare e pergunte.

### 0.1 O que muda

| # | Regra pedida pelo Gabriel | Como está implementado hoje | Como fica |
| --- | --- | --- | --- |
| 1.1 | MMR não equivale a estrelas | `estrelasEquivalentes(MMR) = 1 + (MMR − 800) / 100` alimenta a semente, a cota de ataque, o fator de aposta, a revisão de estrelas e o sorteio | não existe conversão entre MMR e estrela em lugar nenhum |
| 1.2 | Estrela só na mão do organizador | a aba "Revisão" de `/players` propõe estrelas novas a partir do MMR | só a aba "Avaliar"; nada muda estrela sozinho |
| 1.3 | Sorteio pelas estrelas | `ratePlayers` usa o MMR de quem tem ≥ 1 pelada contada, com pesos 0,9 / 0,07 / 0,03 | estrela do perfil, como na `main` |
| 1.4 | MMR só cosmético | entra no ranking, na ficha, no sorteio e na revisão | só ordena o ranking (e os enfeites dele, ver D24) |
| 1.5 | A estrela muda o quanto se ganha e se perde | fator de aposta pelo **MMR** (0,70 em 800 … 1,30 em 1200) | fator de aposta pela **estrela do perfil** (0,70 em 1★ … 1,30 em 5★) |

Em uma frase: **a estrela vira a única avaliação do jogador e o que equilibra os times; o MMR vira só o placar do ranking, e a estrela decide quanto esse placar balança a cada pelada.**

### 0.2 O que isso significa na prática

**A estrela muda a velocidade, não o destino.** Com D18 = A, o MMR continua sendo um Elo: no bloco de resultado e no de ataque, o que se espera do jogador sobe junto com o próprio MMR dele. O fator de aposta multiplica o movimento inteiro da noite, nos dois sentidos, e por isso funciona como um "K" individual: o 5★ anda 30% a mais por pelada, para cima e para baixo, e o 1★ anda 30% a menos. Com o tempo, o MMR de cada um oscila em torno do ponto em que o desempenho empata com o esperado, e esse ponto **não depende da estrela**. A estrela muda o tamanho da oscilação e a rapidez com que o jogador chega lá.

Mesma noite, mesmo MMR (1000), só a estrela muda. "Noite boa" é a do exemplo 1 da seção 2.6 (pivô, 4V 1D, 4 gols e 2 assistências: **+25,49** antes do fator); "noite ruim" é a do exemplo 4 com o pivô em 1000 em vez de 1200 (1V 4D, 1 gol: resultado −15,00, ataque −0,52, defesa −2,50, ajuste −2,40 = **−20,42** antes do fator).

| estrela do perfil | fator | noite boa | noite ruim |
| --- | --- | --- | --- |
| 1★ | 0,70 | +17,8 | −14,3 |
| 2★ | 0,85 | +21,7 | −17,4 |
| 3★ | 1,00 | +25,5 | −20,4 |
| 4★ | 1,15 | +29,3 | −23,5 |
| 5★ | 1,30 | +33,1 | −26,5 |

Três consequências para você aceitar de olhos abertos:

1. **No curto prazo, quem tem mais estrelas chega antes ao lugar dele.** Um 1★ que joga como o melhor da pelada leva cerca de 1,9 vez mais peladas para chegar ao topo do ranking do que um 5★ que joga igual (1,30 ÷ 0,70). É exatamente a regra 1.5; só não é neutro.
2. **A estrela passa a pesar no ranking.** Mudar a estrela de alguém não mexe no MMR dele na hora, mas muda quanto ele vai andar dali em diante. A troca já é auditada (`PLAYER_STARS_SET`).
3. **O número absoluto do MMR deixa de importar; só a ordem importa.** Como o MMR não vira mais estrela, 1.000 não quer dizer "3 estrelas". Isso resolve de graça uma ponta solta da execução: o fator de aposta faz a soma de uma pelada derivar um pouco (de −11 a +14 pontos no total de 20 jogadores, na simulação de 16/10), o que antes ameaçava as faixas de estrela e agora é inofensivo. A normalização da seção 2.4 continua (é ela que impede todo mundo de subir 2 a 3 pontos por noite), e o piso e o teto (600 e 1.600) continuam como travas de segurança.

### 0.3 A fórmula: o que muda e o que fica

**Fica igual:** os três blocos de cada partida (2.2), a normalização (2.4), os tetos por partida e por pelada, a ordem do cálculo (2.4), D4 = B (sem calibração), D6 = A (fator entre 0,70 e 1,30), D7 = A (normalizar), D13 = B (toda pelada com partida encerrada conta). **Todas as tabelas da seção 2.5 continuam valendo**, porque são calculadas com todo mundo em 1000 e antes do fator de aposta.

**Muda:**

**1. Fator de aposta** (substitui a seção 2.3):

```
fator = 0,70 + 0,15 × (estrela do perfil − 1)        travado entre 0,70 e 1,30
jogador sem estrela → D17 (recomendado: 1,00)
```

| estrela | 1★ | 1,5★ | 2★ | 2,5★ | 3★ | 3,5★ | 4★ | 4,5★ | 5★ |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fator | 0,70 | 0,775 | 0,85 | 0,925 | 1,00 | 1,075 | 1,15 | 1,225 | 1,30 |

São os mesmos números de antes (em 2.3, um MMR 1.200 tinha o fator de 5★); muda de onde vem a estrela. Qual estrela entra (a do encerramento, congelada no extrato) é D17.

**2. Cota de ataque** (bloco 2 da seção 2.2), com D18 = A, reescrita sem a palavra "estrela":

```
peso do jogador   w = pesoDeAtaque(posição) × nívelDeCota(MMR)
nívelDeCota(MMR)  = 1 + (MMR − 1000) / 300        travado entre 1/3 (MMR ≤ 800) e 5/3 (MMR ≥ 1200)
```

É algebricamente igual ao `estrelasEquivalentes(MMR) / 3` de hoje, inclusive nas travas: `(1 + (MMR − 800)/100) / 3 = 1 + (MMR − 1000)/300`. Nenhum número das seções 2.5 e 2.6 muda por causa disso; só some a conversão para estrelas de dentro da conta.

**3. MMR inicial** (substitui a "Semente" da seção 2.1): D19 (recomendado: 1.000 para todo mundo).

**4. O extrato** (`RatingChange`) grava a estrela usada no fator de aposta (`starsUsed`, nula se o jogador não tinha estrela) no lugar de `starsEquivalent`.

**5. MVP da pelada:** D25 (recomendado: pelo desempenho antes do fator de aposta).

**Os exemplos da seção 2.6 continuam valendo** desde que o jogador tenha a estrela que o exemplo supunha: exemplo 1 com 3★, exemplo 3 com 4★, exemplo 4 com 5★ (e a comparação com um pivô de MMR 900 **com 2★**), exemplo 5 com 3★. O exemplo 2 passa a ser "fixo, MMR 930, com 2,5★": fator 0,925 e delta **−5,4** (era −5,2 com o fator 0,895 do MMR 930); MMR 930 → 924,6. O parágrafo sobre histerese desse exemplo deixa de valer.

**Constantes** (substitui a seção 2.9). Em `src/lib/mmr.ts`, cada uma com o comentário do porquê:

```ts
export const MMR = {
  BASE: 1000,              // centro da escala e MMR de quem nunca jogou (D19)
  MIN: 600,
  MAX: 1600,

  ELO_SCALE: 200,
  K_RESULT: 10,
  K_ATTACK: 4,
  K_DEFENSE: 5,

  GOAL_POINTS: 1.0,
  ASSIST_POINTS: 0.6,
  ATTACK_EXPECTED_SHARE: 0.75,
  QUOTA_MMR_SCALE: 300,    // 300 pontos acima do centro dobrariam a cota
  QUOTA_MMR_RANGE: 200,    // a cota para de crescer (e de cair) 200 pontos longe do centro

  ATTACK_WEIGHT:  { PIVO: 1.2, ALA: 1.0, FIXO: 0.8, GOALKEEPER: 0.15 },
  DEFENSE_WEIGHT: { GOALKEEPER: 1.0, FIXO: 0.6, ALA: 0.35, PIVO: 0.2 },

  MATCH_ATTACK_CAP: 10,
  MATCH_DEFENSE_CAP: 7.5,

  STAKE_MIN: 0.7,
  STAKE_MAX: 1.3,
  STAKE_PER_STAR: 0.15,    // 0,70 em 1 estrela e 1,30 em 5
  STAKE_UNRATED: 1.0,      // jogador sem estrela anda no ritmo neutro (D17)

  CALIBRATION: [{ upToGameDays: Infinity, factor: 1.0 }],  // D4 = B, como hoje
  GAMEDAY_CAP: 60,
  GAMEDAY_CAP_CALIBRATING: 120,

  MIN_MATCHES_TO_RATE: 1,  // D13 = B, como hoje
  MIN_TEAMS_TO_RATE: 2,
} as const;
```

Saem: `POINTS_PER_STAR`, `STAR_ANCHOR`, `SEED_SHRINK`, `STAKE_PER_POINT`, `STARS_HYSTERESIS`, `STARS_MAX_STEP`, `STARS_REVIEW_DAYS`, `STARS_REVIEW_MIN_GAMEDAYS` e `STARS_REVIEW_MIN_TOTAL_GAMEDAYS`.

**Assinaturas** (substituem as de E1, seção 5):

```ts
export type MmrPlayer = {
  userId: string;
  mmr: number;               // MMR de ANTES da pelada
  /** Estrela do perfil que entra no fator de aposta (D17); null = sem estrela. */
  stars: number | null;
  position: MmrPosition | null;
  gameDaysRated: number;
};

// MmrPlayerResult: `starsEquivalent: number` vira `starsUsed: number | null`.

export function stakeFactor(stars: number | null): number;   // 0,70..1,30; null → STAKE_UNRATED
export function quotaLevel(mmr: number): number;             // 1/3..5/3
export function calibrationFactor(gameDaysRated: number): number;
```

Saem `starsEquivalent`, `mmrToStars`, `starsToSeedMmr`, `proposeStars` e o tipo `StarsProposal`.

### 0.4 Decisões novas (D17 a D26)

As recomendadas já estão marcadas. Cada uma diz o que muda no código. As decisões antigas que estas substituem (D2, D3, D9, D10, D11, D12 e parte de D15) levam uma nota na seção 3.

#### D17. Qual estrela entra no fator de aposta?

- [x] **A (recomendado):** a estrela do perfil **no momento do encerramento da pelada**, gravada no extrato (`RatingChange.starsUsed`). A recomputação reaproveita a estrela gravada de cada jogador em cada pelada (como hoje faz com `seededFromStars`), então mudar a estrela de alguém hoje **não reescreve o passado**. Na primeira recomputação depois desta mudança ainda não há estrela gravada: vale a estrela atual de cada um.
- [ ] B: sempre a estrela atual do perfil. Mais simples (nada a reaproveitar), mas cada recomputação recalcula a história inteira com as estrelas de hoje: subir alguém de 3★ para 5★ mudaria o que ele ganhou meses atrás.
- [ ] C: a estrela no momento do sorteio, gravada em `TeamPlayer`. É "a estrela com que os times foram montados", mas quem entrou de substituto sem estar em time não teria estrela gravada, e o ajuste manual de times (`setTeamsManually`) precisaria do mesmo cuidado.

E o jogador **sem estrela** no perfil?

- [x] **fator 1,00**, neutro, igual a 3★; o extrato mostra "sem estrela" (recomendado)
- [ ] a mediana das estrelas de quem jogou aquela pelada (a mesma regra que o sorteio usa para quem não tem nota)
- [ ] 0,70, o mínimo: quem ainda não foi avaliado arrisca pouco

#### D18. O que define o "esperado" de cada jogador?

O bloco de resultado precisa de uma chance de vitória esperada e o bloco de ataque precisa de uma cota esperada. Hoje as duas saem do MMR.

- [ ] **A (recomendado):** continua o próprio MMR. Chance de vitória pela média de MMR de cada time; cota de ataque por `nívelDeCota(MMR)` (0.3). A estrela só entra no fator de aposta. É o que dá a propriedade de 0.2 ("a estrela muda a velocidade, não o destino") e é a menor mudança: a fórmula e os testes da seção 2 ficam iguais.
- [ ] B: as estrelas. Chance de vitória pela média de estrelas dos times (1 estrela = 100 pontos na fórmula do Elo) e cota pela estrela ÷ 3 (sem estrela = 3). O MMR passa a medir "quanto o jogador rendeu acima da estrela que tem", e não "quem joga mais": um 2★ que joga como 3★ ficaria acima de um 5★ que joga como 5★. E o 5★ pagaria duas vezes, pela cota maior e pelo fator maior. Contraria a regra 1.4 ("ordenar os jogadores com melhor desempenho").
- [ ] C: ninguém. Chance de vitória sempre 50% e cota só pela posição (`nívelDeCota` = 1 para todos). O MMR vira um placar acumulado, tipo Cartola: mais fácil de explicar, mas não estabiliza nunca, e quem joga mais peladas vai mais longe, para cima ou para baixo. Mede presença tanto quanto desempenho, e ganhar de time forte deixa de valer mais.
- [x] D: As estrelas devem corresponder a 75% do peso enquanto o MMR corresponde a 25% do peso para o calculo do que será esperado por cada jogador. Remova os pesos de métricas diferentes por posição. Indepedente da posição (Ala, fixo, pivô), todos devem ser pontuados de forma igualiatária por seu desempenho. 

#### D19. MMR inicial de quem nunca jogou

- [x] **A (recomendado):** **1.000 para todo mundo.** A estrela não toca no número, que é a regra 1.5 ao pé da letra. Sai `starsToSeedMmr` e a coluna `PlayerRating.seededFromStars`. Custo: nas 3 ou 4 primeiras peladas o ranking diz pouco, porque todos partem do mesmo lugar, e quem tem mais estrelas se descola primeiro (0.2).
- [ ] B: semente pela estrela, encolhida 25% (de 850 a 1.150), como hoje. O ranking nasce parecido com as estrelas e converge mais rápido, mas a estrela passa a definir o número inicial, o que a regra 1.5 pede para não acontecer. Se marcar B, `starsToSeedMmr`, `SEED_SHRINK` e `seededFromStars` ficam como estão hoje.

#### D20. O sorteio

- [x] **A (recomendado):** volta a ser **exatamente o da `main`**: estrela do perfil, mediana do grupo para quem não tem, pesos 0,8 / 0,12 / 0,08. Sai o MMR de `ratePlayers`, o "MMR médio" do resumo e do `TeamBuilder`, e a coluna `Team.averageMmr`. Os arquivos do sorteio voltam ao conteúdo da `main` (ver 0.5).
- [ ] B: estrela do perfil, mas com os pesos 0,9 / 0,07 / 0,03 da execução. O motivo de ter baixado altura e peso (a nota ter virado um dado medido) deixou de existir.
- [ ] C: igual a A, mas o `TeamBuilder` continua mostrando o MMR médio de cada time, só como informação. Risco: o organizador vê "Time A · MMR 1.080, Time B · MMR 940" e acha que o sorteio errou, quando o sorteio nem olha para isso.

#### D21. A aba "Revisão" de estrelas

- [x] **A (recomendado):** sai inteira: a aba, a tela (`StarsReview`), a rota `/api/players/stars-review`, `buildStarsReview` e `applyStarsReview`, `proposeStars`, a tabela `StarsRevision` e a ação de auditoria `STARS_REVISED`. `/players` volta a ser uma tela só, sem abas.
- [ ] B: vira um relatório só de leitura ("desde a última avaliação: Léo ↑42, Rafa ↓30"), sem propor estrela nenhuma, para ajudar o organizador a decidir quem reavaliar. Não muda estrela sozinho, mas é o MMR orientando a estrela: avalie se isso fere a regra 1.2.

#### D22. O que a aba "Avaliar" mostra além da estrela

- [x] **A (recomendado):** a estrela, a data da última avaliação ("avaliado em 12/10", de `PlayerProfile.starsUpdatedAt`, que já existe) e, em cinza, a posição e o MMR no ranking geral como referência ("3º no ranking · MMR 1.084"). Sai o aviso "O desempenho indica 3,5★. Veja a aba Revisão.", porque essa conversão deixa de existir. A página é só do organizador, então o número não vaza (D11 = C continua). A posição usa o mesmo universo do ranking (usuário ativo com perfil completo).
- [ ] B: só a estrela e a data. Avaliação "às cegas", sem o MMR influenciando a opinião do organizador.
- [ ] C: só a estrela, como na `main`.

#### D23. A linha do ranking "Geral"

Hoje o jogador comum vê, no lugar do número, a "estrela pelo desempenho" (`mmrToStars`), que deixa de existir. Precisa entrar outra coisa no lugar.

- [ ] **A (recomendado):** todo mundo vê, abaixo do nome, a **estrela do perfil** (a do organizador, que já é pública na ficha) e as peladas contadas ("★★★★ · 8 peladas"; sem estrela, "sem avaliação · 8 peladas"), e a seta do último movimento. **Só o organizador vê o número do MMR** à direita e o movimento em pontos; para o jogador comum a direita fica vazia. D11 = C continua.
- [x] B: o número do MMR passa a aparecer para todos no ranking (D11 vira A ali), já que agora é só um placar e não decide nada. A ficha e as estatísticas da pelada continuam com D11 = C, a menos que você escreva o contrário aqui.
- [ ] C: igual a A, mas sem a estrela na linha (a estrela fica só na ficha).
- [x] D: O MMR deve aparecer para todos no ranking geral; A linha abaixo do nome deve ser: "★★★★ · 8 vitórias" vitórias deve ser a soma de partidas vencidas em todasas peladas. 

#### D24. Onde mais o MMR aparece

- [x] **A (recomendado):** onde já aparece, como enfeite do ranking. Na ficha, a posição no ranking geral para todos e, para o organizador, o número, o pico e o extrato das últimas 5 peladas com a decomposição, que passa a mostrar a estrela usada ("× fator de aposta 1,30 (5★)"). Na página de estatísticas da pelada, o selo de MVP para todos e o movimento para o organizador. Sai da ficha a "estrela pelo desempenho".
- [ ] B: só na página `/ranking`. Sai o cartão de MMR da ficha (`PlayerRatingCard`), o MVP e o movimento da página de estatísticas. Mais fiel ao "só no ranking", mas o extrato, que é o que explica um movimento quando alguém reclamar, fica sem lugar para aparecer.

#### D25. MVP da pelada

Hoje o MVP é quem teve o maior movimento final. Com o fator vindo da estrela, isso favorece quem tem mais estrelas: um 1★ que fez a melhor noite (+30 antes do fator, +21 depois) perde o selo para um 5★ com uma noite pior (+20 antes, +26 depois).

- [x] **A (recomendado):** MVP pelo **desempenho da noite antes do fator de aposta** (resultado + ataque + defesa + ajuste da pelada, que já estão gravados no extrato). O desempate continua pelo `userId` menor. A seta do ranking e o movimento mostrado continuam pelo delta final.
- [ ] B: pelo movimento final, como hoje.

#### D26. Como desfazer o que já foi implementado

- [ ] **A (recomendado):** **commits novos por cima** de `feat/mmr-e-ranking` e uma migration nova que apaga o que sobrou (`StarsRevision`, `Team.averageMmr`, `PlayerRating.seededFromStars`), troca `RatingChange.starsEquivalent` por `starsUsed` e zera o extrato para ser recalculado (0.6). Em produção as migrations rodam em sequência no mesmo deploy, sobre tabelas que acabaram de nascer vazias, então não há custo. É o mesmo caminho que a branch já tomou com `starsVoters` (criada em `player_rating`, apagada em `drop_stars_voters`).
- [x] B: reescrever a branch: refazer os commits a partir de `167d12e` já no modelo novo e editar a migration `player_rating` no lugar. A história fica limpa, mas o banco de dev precisa de `prisma migrate reset` (perde os dados de teste) e é bem mais trabalho para o mesmo código no fim.

E as **mudanças locais que ainda não foram commitadas**? São: a remoção do campo "quantos votaram" (`starsVoters`, com a migration `20261020000000_drop_stars_voters`), o `Stars` com `hideEmpty` e a estrela na linha do ranking (`Player.tsx`, `RankingTable.tsx`), e o `TeamBuilder.tsx` com o botão "Painel" só quando há times montados. Atenção: o `TeamBuilder.tsx` também foi **reformatado para ~80 colunas**, diferente do resto do projeto (~110, sem Prettier configurado); parece coisa do editor.

- [x] o Sonnet commita antes de começar, separado por assunto: (1) `refactor(players): remove quantos votaram na estrela`; (2) `feat(ranking): estrelas na linha do ranking geral`; (3) `feat(teams): painel so com times montados`, **desfazendo só a reformatação** do `TeamBuilder.tsx` e mantendo o botão condicional (recomendado)
- [ ] o Sonnet commita como estão, inclusive a reformatação
- [ ] eu commito (ou descarto) antes de passar para o Sonnet

### 0.5 O que fazer com cada peça já implementada

Com as opções recomendadas. Se o Gabriel marcar outra, ajuste a linha correspondente.

| Peça | Arquivos | Destino |
| --- | --- | --- |
| Fórmula | `src/lib/mmr.ts`, `tests/mmr.test.ts` | **altera.** Fator de aposta pela estrela (`MmrPlayer.stars`), `quotaLevel` no lugar de `starsEquivalent(MMR) / 3`, `starsUsed` no resultado, MVP antes do fator (D25). Saem as conversões, `proposeStars` e as constantes de 0.3. Nos testes: os cenários da seção 2.5 ficam como estão; os exemplos de 2.6 passam a declarar a estrela (exemplo 2 com 2,5★ e fator 0,925; exemplo 4b com 5★ e 2★); saem os blocos `conversoes MMR <-> estrelas` (fica o fator de aposta, reescrito por estrela, e a calibração) e `proposeStars`; entram a tabela de 0.2 (mesmo MMR, estrelas diferentes, inclusive meia estrela), o sem estrela (D17), `quotaLevel` nas travas e o MVP. |
| Serviço | `src/services/rating.ts` | **altera.** `loadGameDayInput` lê a estrela do perfil para `MmrPlayer.stars` e cria o `PlayerRating` novo em `MMR.BASE` (D19). `SeedOverrides` vira um mapa `gameDayId → userId → starsUsed`, lido dos `RatingChange` antes de apagar na recomputação, e só cai na estrela atual quando não há linha gravada (D17). `createMany` grava `starsUsed`. Sai a parte de revisão inteira (`StarsReviewRow`, `StarsReview`, `buildStarsReview`, `applyStarsReview`, `DAY_MS`). |
| Encerramento, recomputação, ajuste manual | `src/services/gameday.ts`, `scripts/recompute-mmr.ts`, `src/app/api/admin/rating/recompute/route.ts`, `src/components/admin/RatingRecompute.tsx`, `src/hooks/useRatingRecompute.ts`, `src/app/api/players/[id]/mmr/route.ts`, `src/app/(app)/admin/system/page.tsx` | **ficam** como estão. |
| Sorteio | `src/lib/team-balancer.ts`, `tests/team-balancer.test.ts`, `src/services/teams.ts`, `src/hooks/useTeamBuilder.ts`, `src/app/(app)/game-days/[id]/teams/page.tsx` | **voltam ao conteúdo da `main`**: `git restore --source=main -- <arquivos>`. Conferido em 23/10: o diff da branch nesses cinco arquivos é só o MMR no sorteio. |
| Sorteio (tela) | `src/components/gameday/TeamBuilder.tsx` | **altera à mão**: remove só o bloco "MMR {averageMmr}" do resumo. O arquivo tem também as mudanças locais de D26. |
| Revisão de estrelas | `src/components/StarsReview.tsx`, `src/hooks/useStarsReview.ts`, `src/components/PlayersTabs.tsx`, `src/hooks/usePlayersTabs.ts`, `src/app/api/players/stars-review/route.ts` | **apaga** (D21). |
| Avaliar | `src/app/(app)/players/page.tsx`, `src/components/PlayerEvaluation.tsx`, `src/hooks/usePlayerEvaluation.ts` | **altera** (D22): sem `buildStarsReview` nem abas; `EvaluationPlayer` perde `mmrStars` e ganha a posição no ranking e `starsUpdatedAt`; sai o aviso de estrela defasada. Texto do topo: "As estrelas são a sua avaliação de cada jogador e é por elas que o sorteio equilibra os times. O MMR aparece aqui só como referência: ele ordena o ranking e não muda estrela nenhuma." |
| Ranking | `src/services/ranking.ts`, `src/hooks/useRankingTable.ts`, `src/components/RankingTable.tsx` | **altera** (D23): `RankingRow` perde `mmrStars` (a estrela do perfil já está em `stars`); a categoria "Geral" mostra a estrela do perfil e as peladas na segunda linha e, à direita, o número só para quem pode vê-lo. |
| Ficha | `src/app/api/players/[id]/route.ts`, `src/hooks/usePlayerModalProvider.ts`, `src/components/PlayerRatingCard.tsx` | **altera** (D24): `PlayerRatingDetail` perde `stars`; `RatingHistoryEntry` ganha `starsUsed`; a decomposição mostra "Soma × fator de aposta 1,30 (5★)" ou "(sem estrela)". |
| Estatísticas da pelada | `src/services/gameday-stats.ts` | **altera** só o MVP (D25): lê os quatro blocos do `RatingChange` e escolhe pela soma deles. A página `stats/page.tsx` não muda. |
| Validação | `src/lib/validation.ts` | **altera**: sai `starsReviewSchema`; ficam `starsSchema` e `mmrAdjustSchema`. |
| Auditoria | `src/lib/audit-actions.ts` | **altera**: sai `STARS_REVISED`. Linhas antigas do banco de dev aparecem com a chave crua (`AuditTable` já cai nela); produção nunca teve essa ação. Ficam as quatro `RATING_*`. |
| Rótulos | `src/lib/labels.ts` | **fica** (`formatStars` continua útil). |
| Schema e migration | `prisma/schema.prisma`, `prisma/migrations/<ts>_mmr_sem_estrelas/` | ver 0.6. |
| Capturas | `docs/verificacoes/mmr/` | `git rm` de `revisao-estrelas.jpg` e `sorteio-mmr-medio.jpg`; refazer `ranking-geral-jogador.jpg`, `ranking-geral-organizador-375px.jpg`, `ficha-com-mmr.jpg` e `ficha-decomposicao.jpg`; novas `avaliar-jogadores.jpg` e `sorteio-estrelas.jpg`. |

No fim, esta busca precisa voltar vazia fora de `prisma/migrations/` e de `docs/`:

```
rg "mmrToStars|starsEquivalent|starsToSeedMmr|proposeStars|StarsRevision|starsRevision|averageMmr|mmrUsed|seededFromStars|STARS_REVISED|stars-review|StarsReview|STAR_ANCHOR|POINTS_PER_STAR" src scripts tests prisma/schema.prisma
```

### 0.6 Modelo de dados

Mudanças no `schema.prisma`:

| Onde | Mudança |
| --- | --- |
| `StarsRevision` | sai o modelo, e com ele as relações `starsRevisions` e `starsRevisionsApplied` de `User` |
| `PlayerRating.seededFromStars` | sai (D19 = A) |
| `Team.averageMmr` | sai (D20 = A) |
| `RatingChange.starsEquivalent Float` | vira `starsUsed Float?`, com o comentário "estrela do perfil que entrou no fator de aposta; nula se o jogador nao tinha estrela" |
| `PlayerProfile.starsUpdatedAt` | **fica**: a aba Avaliar mostra a data (D22) |

A migration nova vem **depois** de `20261020000000_drop_stars_voters`. Escreva o SQL à mão (ou gere com `--create-only` e edite): o Prisma trata a troca de nome da coluna como apagar e criar, e aqui precisa ser `RENAME`. No estilo das existentes:

```sql
-- Revisao de 23/10 do plano de MMR: o MMR deixa de ser a mesma regua das estrelas.
-- A revisao de estrelas pelo MMR sai, o sorteio volta a usar so as estrelas e a
-- estrela do perfil entra no calculo apenas pelo fator de aposta.

-- DropTable
DROP TABLE "StarsRevision";

-- AlterTable
ALTER TABLE "PlayerRating" DROP COLUMN "seededFromStars";
ALTER TABLE "Team" DROP COLUMN "averageMmr";

-- Estrela do perfil que entrou no fator de aposta daquela pelada; nula se nao havia.
ALTER TABLE "RatingChange" RENAME COLUMN "starsEquivalent" TO "starsUsed";
ALTER TABLE "RatingChange" ALTER COLUMN "starsUsed" DROP NOT NULL;
ALTER TABLE "RatingChange"
  ADD CONSTRAINT "RatingChange_starsUsed_range"
  CHECK ("starsUsed" IS NULL OR ("starsUsed" >= 1 AND "starsUsed" <= 5));

-- O extrato existente foi calculado com a regra antiga, e starsUsed guardaria a
-- estrela equivalente ao MMR, nao a do perfil. Zera tudo para a recomputacao
-- refazer. Em producao estas tabelas ainda estao vazias: a migration
-- player_rating, do mesmo deploy, acabou de cria-las.
DELETE FROM "RatingChange";
DELETE FROM "PlayerRating";
UPDATE "GameDay" SET "ratedAt" = NULL, "ratingSkippedReason" = NULL;
```

O `DELETE` é necessário por causa de D17: sem ele, a primeira recomputação reaproveitaria como "estrela da época" um valor que é a estrela equivalente ao MMR. Depois da migration, **toda pelada encerrada fica sem MMR até rodar `npm run mmr:recompute`**: em dev, rode logo em seguida; em produção, isso já era o primeiro passo depois do deploy (seção 5, E9).

### 0.7 Etapas e commits

Cada etapa termina com `npm run typecheck` e `npm test` passando. Commits pequenos, em português sem acentos, no estilo do histórico. **Não faça push nem abra PR. Não commite este plano.** Use `git add` com caminhos explícitos.

| # | Etapa | Commit sugerido |
| --- | --- | --- |
| R0 | Mudanças locais (D26, segunda pergunta) | os três commits listados em D26 |
| R1 | Sorteio volta às estrelas (D20): `git restore --source=main` dos cinco arquivos de 0.5 e o bloco do MMR médio do `TeamBuilder`. `Team.averageMmr` continua no schema até R4, só deixa de ser gravada. | `feat(teams): sorteio volta a usar so as estrelas` |
| R2 | Sai a revisão de estrelas (D21) e a aba Avaliar fica como em D22. `StarsRevision` continua no schema até R4. | `feat(players): remove a revisao de estrelas pelo mmr` |
| R3 | Ranking e ficha sem estrela derivada do MMR (D23, D24). Ao final desta etapa nada fora de `src/lib/mmr.ts`, `src/services/rating.ts` e `tests/mmr.test.ts` usa `mmrToStars`. | `feat(ranking): ranking geral sem estrela derivada do mmr` |
| R4 | Fórmula (0.3), serviço, schema, migration (0.6) e MVP (D25). Depois de aplicar a migration, rode a recomputação no banco de dev. | `feat(rating): fator de aposta pela estrela do perfil` + `test(rating): fator de aposta pela estrela do perfil` |
| R5 | Verificação no navegador e capturas | `docs(rating): capturas do mmr desvinculado das estrelas` |

### 0.8 Cenários BDD

**Cenários da seção 6 que deixam de valer:**

| Cenário da seção 6 | O que acontece |
| --- | --- |
| Jogador de 5 estrelas perde mais na mesma noite | substituído por "A estrela decide quanto o jogador anda" |
| Jogador novo entra com a semente da votação e calibra mais rápido | substituído por "Jogador novo começa no centro" (já não valia desde D4 = B) |
| O sorteio usa o MMR · Quem não tem MMR entra pela estrela | substituídos por "O sorteio usa as estrelas, não o MMR" |
| Revisão de estrelas propõe as mudanças · A histerese segura o jogador na faixa · No máximo meia estrela por ciclo | removidos (D21) |
| Ranking geral pelo MMR | substituído pelos dois cenários de ranking abaixo |
| Jogador comum não mexe em MMR · Organizador não recomputa o mundo | substituídos por "Jogador comum continua sem acesso" e "Organizador não recomputa o mundo" abaixo |
| Encerrar a pelada aplica o MMR de quem jogou | continua, mas a linha "a soma de todos os movimentos de MMR da pelada é zero" vale para a soma **antes** do fator de aposta |
| A ficha do jogador explica o movimento | continua, e a decomposição mostra a estrela usada |

Os demais cenários da seção 6 continuam valendo como estão.

```gherkin
# language: pt
Funcionalidade: MMR desvinculado das estrelas
  Como organizador
  Quero que as estrelas sejam só a minha avaliação e o MMR só o placar do ranking
  Para que o sorteio dependa do que eu avaliei e o ranking mostre quem rende mais

  Contexto:
    Dado que a pelada tem 20 jogadores inscritos, times de 5, 2 gols para vencer
    E "Léo" é pivô com 5 estrelas e MMR 1000
    E "Duda" é pivô com 1 estrela e MMR 1000
    E "Zeca" é ala sem estrela e com MMR 1000

  Cenário: Encerrar peladas não muda estrela de ninguém
    Dado que "Léo" subiu 120 pontos de MMR nas últimas 4 peladas
    Quando abro "/players" como organizador
    Então a estrela de "Léo" continua 5,0
    E não existe a aba "Revisão"
    E "GET /api/players/stars-review" responde 404

  Cenário: A estrela decide quanto o jogador anda, nos dois sentidos
    Dado que "Léo" e "Duda" tiveram a mesma noite boa, com +25,49 antes do fator de aposta
    Quando a pelada é encerrada
    Então "Léo" sobe 33,1, com fator 1,30
    E "Duda" sobe 17,8, com fator 0,70
    Dado que em outra pelada os dois tiveram a mesma noite ruim, com −20,42 antes do fator
    Quando essa pelada é encerrada
    Então "Léo" cai 26,5 e "Duda" cai 14,3

  Cenário: Jogador sem estrela anda no ritmo neutro
    Quando uma pelada em que "Zeca" jogou é encerrada
    Então o fator de aposta de "Zeca" nessa pelada é 1,00
    E o extrato dele mostra "sem estrela"

  Cenário: Mudar a estrela não mexe no MMR
    Dado que "Duda" está com MMR 1032 e 1 estrela
    Quando o organizador muda a estrela de "Duda" para 3,0 em "/players"
    Então o MMR de "Duda" continua 1032 e a posição dele no ranking não muda
    E na próxima pelada encerrada o fator de aposta dele é 1,00

  Cenário: Jogador novo começa no centro, qualquer que seja a estrela
    Dado que "Novato" nunca jogou e tem 4,5 estrelas
    Quando a pelada em que ele estreou é encerrada
    Então o MMR dele antes da pelada era 1000
    E o fator de aposta dele foi 1,225

  Cenário: O sorteio usa as estrelas, não o MMR
    Dado que "Rafa" tem 3 estrelas e MMR 1200 com 8 peladas contadas
    Quando sorteio os times de uma pelada nova
    Então a força de "Rafa" no sorteio é a de 3 estrelas
    E quem não tem estrela entra com a mediana do grupo
    E o resultado do sorteio não mostra MMR

  Cenário: Recomputar preserva a estrela que valia em cada pelada
    Dado que a pelada de 09/10 foi encerrada com "Duda" em 1 estrela
    E depois o organizador mudou "Duda" para 3 estrelas
    E anotei o MMR de todos
    Quando rodo "npm run mmr:recompute"
    Então o movimento de "Duda" na pelada de 09/10 continua com o fator 0,70
    E o MMR de cada jogador é idêntico ao anotado

  Cenário: MVP pelo desempenho, não pela estrela
    Dado que na pelada "Duda" teve +30 antes do fator de aposta e "Léo" teve +20
    Quando abro "/game-days/{id}/stats"
    Então o selo de MVP está em "Duda"
    Mas o movimento final de "Léo" (+26) é maior que o de "Duda" (+21)

  Cenário: Ranking geral para o jogador comum
    Dado que estou logado como jogador (USER)
    Quando abro "/ranking"
    Então a aba "Geral" já vem selecionada e a lista está ordenada pelo MMR, do maior para o menor
    E cada linha mostra a estrela do perfil e o número da soma de vitórias de todas as peladas jogadas.
    E vejo a seta do último movimento de cada um em relação a posição na ultima pelada.
    

  Cenário: Ranking geral para o organizador
    Dado que estou logado como organizador (ADMIN)
    Quando abro "/ranking"
    Então cada linha mostra a estrela do perfil, as peladas contadas, o número do MMR e o movimento da última pelada
    Quando toco em "Artilharia"
    Então vejo o ranking de gols como antes

  Cenário: A ficha mostra a estrela usada no extrato
    Dado que estou logado como organizador
    Quando abro a ficha de "Léo" e toco na última pelada do extrato
    Então vejo "× fator de aposta 1,30 (5★)"
    E a ficha não mostra nenhuma estrela calculada pelo desempenho

  Cenário: Avaliar mostra o MMR só como referência
    Dado que estou logado como organizador
    Quando abro "/players"
    Então cada jogador mostra a estrela, a data da última avaliação e, em cinza, a posição e o MMR no ranking
    E não vejo aviso de que o desempenho indica outra estrela

  Cenário: Jogador comum continua sem acesso
    Dado que estou logado como jogador (USER)
    Quando chamo "PATCH /api/players/{id}/mmr"
    Então recebo 403
    Quando chamo "POST /api/admin/rating/recompute"
    Então recebo 403
    Quando abro "/players"
    Então sou redirecionado para "/"

  Cenário: Organizador não recomputa o mundo
    Dado que estou logado como organizador (ADMIN)
    Quando chamo "POST /api/admin/rating/recompute"
    Então recebo 403
    Mas consigo mudar a estrela de qualquer jogador em "/players"
```

### 0.9 Verificação

1. `npm run typecheck` e `npm test` ao fim de cada etapa. Ao fim de R1, `git diff main -- src/lib/team-balancer.ts tests/team-balancer.test.ts src/services/teams.ts src/hooks/useTeamBuilder.ts` tem que sair vazio.
2. A migration aplica limpa no banco de dev e também num banco zerado (todas as migrations em sequência). Depois de aplicar, `prisma migrate dev` não pode propor migration nova.
3. A busca de 0.5 volta vazia.
4. **Conferência da fórmula:** os cenários da seção 2.5 dão os mesmos números de antes (diferença acima de 0,01 é bug); a tabela de 0.2 sai exata; o exemplo 2 de 2.6 dá −5,4 com 2,5★. Se algum valor divergir deste documento, **pare e avise o Gabriel**, não ajuste constante.
5. `npm run mmr:recompute` duas vezes seguidas dá MMR idêntico. Depois mude a estrela de um jogador que já tem extrato, recompute e confirme que o passado dele não mudou (D17).
6. No navegador, os cenários de 0.8 e os da seção 6 que continuam valendo, também em 375px, com as capturas de 0.5.

Ambiente local: as notas de 16/10 da seção 8 sobre portas estão desatualizadas. O banco `voacraque-db-dev` agora mapeia a 5432 do host, ao lado do Postgres nativo, e o `.env.local` com a 5433 ficou velho: rode Prisma e scripts **dentro do container do app** (`docker exec voacraque-app-dev npx prisma migrate deploy`, `docker exec voacraque-app-dev npx tsx scripts/recompute-mmr.ts`). Depois de mudar o schema, rode `docker exec voacraque-app-dev npx prisma generate` **e** `docker restart voacraque-app-dev`, porque o container tem `src/generated` e `.next` próprios. Para um banco zerado, crie `voacraque_scratch` no container do banco e passe `-e DATABASE_URL=...` no `docker exec`. Faça backup com `pg_dump` antes de encerrar peladas. Se o banco de dev não tiver pelada encerrada, simule como na execução de 16/10 (inserir peladas `FINISHED` e apagar depois). O banco de dev não tem superadmin: promova o `adminteste` pelo banco e desfaça depois.

### 0.10 Riscos novos

1. **Viés de velocidade.** No curto prazo, o topo do ranking tende a ser de quem tem mais estrelas (0.2, item 1). É a regra 1.5 funcionando; se pegar mal, D6 = B (fator entre 0,85 e 1,15) suaviza sem mudar mais nada.
2. **A estrela volta a não mudar sozinha.** É o problema da seção 1 ("a nota nunca muda sozinha"), agora por escolha. O sorteio depende de o organizador reavaliar; a data da última avaliação na aba Avaliar (D22) ajuda a lembrar.
3. **O bloco de defesa não tem expectativa pelo MMR.** Goleiro e fixo de times que sofrem pouco continuam subindo enquanto isso acontecer, e com o fator pela estrela um goleiro 5★ sobe mais rápido. Já era assim antes; só fica mais visível.
4. **Primeiras peladas com todos em 1.000** (D19 = A): o ranking das 3 ou 4 primeiras noites parece aleatório. Vale avisar o grupo antes de ligar.

### 0.11 Relatório final

1. Decisões de 0.4 seguidas (e, se alguma não pôde ser, por quê).
2. Commits, de R0 a R5.
3. A conferência numérica de 0.9, item 4.
4. Depois da recomputação: média, maior e menor MMR, e o movimento médio absoluto por pelada em cada faixa de estrela, para confirmar que o 5★ anda cerca de 1,9 vez o que anda o 1★.
5. Cenários verificados no navegador, com as capturas, e qualquer um que não passou.
6. Decisões de implementação tomadas por conta própria e limitações encontradas.

---

## 1. Contexto: o que existe hoje e o que muda

### O problema

Hoje o ranking (`/ranking`) é uma lista de contadores: artilharia, assistências, aproveitamento e presença, cada um em sua aba. Quem fez mais gols lidera a artilharia, mesmo que tenha jogado o dobro de peladas; quem jogou duas partidas e ganhou as duas tem 100% de aproveitamento. Não existe **um número** que diga quem é o melhor jogador da pelada no geral.

E o sorteio de times (`src/lib/team-balancer.ts`) depende de `PlayerProfile.stars`, uma nota de 1 a 5 que o organizador digita na mão em `/players`. A nota nunca muda sozinha: um jogador que evoluiu ou caiu de rendimento continua com a mesma força no sorteio até alguém lembrar de mexer.

### A solução

Um **MMR** (Match Making Rating) por jogador: um número único, que começa a partir das estrelas e depois sobe ou desce sozinho ao fim de cada pelada, conforme o que aconteceu em quadra (resultado das partidas, gols, assistências e gols sofridos). Esse número passa a ser:

1. **o ranking geral** — uma aba nova em `/ranking`, que ordena todo mundo num só número;
2. **a entrada do sorteio** — o `team-balancer` usa o MMR em vez da estrela digitada, então os times se equilibram pelo que os jogadores realmente fazem;
3. **a origem das estrelas** — a cada 30 dias o organizador abre uma tela de revisão e aplica, com um toque, as estrelas novas, calculadas a partir do MMR.

> **Revisão de 23/10:** os itens 2 e 3 deixaram de valer. O sorteio volta a usar as estrelas (D20) e as estrelas são só do organizador (D21). O MMR fica só com o item 1, e a estrela do perfil passa a decidir quanto ele anda a cada pelada (seção 0).

### Como funciona hoje (premissas confirmadas no código)

| Tema | Onde | O que acontece |
| --- | --- | --- |
| Estrelas | `PlayerProfile.stars` (`Float?`), `PATCH /api/players/[id]/evaluation` | 1 a 5, de meia em meia, atribuídas **só pelo organizador** (`requireAdmin`). Nascem nulas. Auditadas como `PLAYER_STARS_SET`. |
| Tela de avaliação | `/players` + `PlayerEvaluation` + `usePlayerEvaluationRow` | Lista jogadores com perfil, busca por nome/apelido, botões de 1,0 a 5,0 e "sem nota". Avisa quantos estão sem estrelas. |
| Força no sorteio | `computeStrength` em `src/lib/team-balancer.ts` | `0,8 × estrelas + 0,12 × altura + 0,08 × peso`, normalizado em 0..100. Quem não tem estrela recebe a **mediana do grupo** (`ratePlayers`). |
| Sorteio | `balanceTeams` + `drawTeams` (`src/services/teams.ts`) | Sorteia quem é titular e quem é reserva, põe um goleiro por time, distribui o resto em faixas de força e refina por trocas de pares até o `spread` (diferença entre a média do time mais forte e do mais fraco) ficar ≤ 0,75. Grava `Team.averageStrength` e `TeamPlayer.strength`. |
| Quem entra no sorteio | `loadPool` (`src/services/teams.ts`) | Toda inscrição com pagamento ≠ `REJECTED`. Lê nome, apelido, foto, estrelas, altura, peso e posição do perfil. |
| Quem jogou | `MatchPlayer` | Uma linha por jogador por partida, criada quando a partida nasce (copia o elenco) e alterada só por substituição. **Esta é a fonte de verdade da presença**: quem entrou depois pontua e quem saiu mantém a partida. |
| Gols e assistências | `MatchEvent` (`GOAL`, `ASSIST`) | Nascem juntos na mesma transação (`planMatchEvents`), com o mesmo time e o mesmo minuto. `pairGoalsWithAssists` liga um ao outro quando precisa exibir. |
| Resultado da partida | `Match.result` (`HOME`/`AWAY`/`DRAW`), `winnerTeamId`, `homeScore`, `awayScore` | Preenchidos em `finalizeMatch`. A partida acaba por gols (`GameDay.goalsToWin`, padrão 2), por tempo (`matchDurationSec`, padrão 600s) ou na mão. |
| Fila | `Team.queuePosition` + `rotateQueue` | Quem ganha fica em quadra, quem perde vai para o fim da fila. Em 4 times, um time forte joga mais partidas que os outros. |
| Encerrar a pelada | `finishGameDay` (`src/services/gameday.ts`) | Fecha a partida aberta pelo placar atual, apaga as partidas `SCHEDULED`, zera a fila, grava `status = FINISHED` e `finishedAt`. Audita `GAMEDAY_FINISHED` e publica no canal ao vivo. |
| Pelada encerrada é definitiva | `restoreGameDay` e `undoMatchEvent` | `restoreGameDay` só aceita `TEAMS_SET`; `undoMatchEvent` recusa com "A pelada já foi encerrada.". **Depois de `FINISHED`, gols, assistências e resultados não mudam mais.** É essa garantia que deixa o MMR ser calculado uma vez, no encerramento, e nunca precisar ser revisto. |
| Estatísticas por pelada | `buildGameDayStats` + `/game-days/[id]/stats` | Página **pública** (sem login) com jogos, vitórias, aproveitamento, gols, assistências e o artilheiro daquela pelada. Só entra quem tem `played > 0`. |
| Ranking geral | `buildRanking` + `RankingTable` + `useRankingTable` | Quatro categorias em abas (`CATEGORIES`): artilharia, assistências, aproveitamento e presença. Conta só partidas `FINISHED`. |
| Ficha do jogador | `GET /api/players/[id]` + `PlayerModalProvider` | Modal que abre em qualquer lugar do site: foto, estrelas, posição, pé, idade, altura, peso e quatro números (gols, assistências, jogos, vitórias). |
| Auditoria | `recordAudit` + `AUDIT_ACTIONS` + `AUDIT_ENTITIES` | Toda mutação relevante grava uma linha. Falha de auditoria não derruba a operação. |
| Escala real | `prisma/seed-piloto.ts` | A "Pelada UFPB" tem 20 jogadores inscritos, `teamSize = 5`, `goalsToWin = 2`, partidas de 10 minutos. Numa pelada saem tipicamente de 6 a 10 partidas curtas, e cada jogador joga de 4 a 7. |

**Não existe nada de MMR ou rating no código hoje** (confirmado por busca). Também **não existe agendador de tarefas** no projeto: o que roda fora de uma requisição são scripts `npm` chamados na mão (`npm run db:purge-tokens`). Por isso a revisão de 30 dias é uma tela que o organizador abre e aplica, não um job.

### Stack e padrões do projeto

Next.js 16 (App Router), React 19, TypeScript, Prisma 7, PostgreSQL, Tailwind 4, lucide-react, zod, vitest. **Não adicione dependências** (nada de `glicko2`, `openskill` ou `ts-trueskill`: a fórmula deste plano é curta e tem que ser nossa, para poder ser explicada ao jogador).

- **Módulo puro + teste:** regra de negócio sem banco fica em `src/lib/*.ts`, testada em `tests/*.test.ts` com vitest (ex.: `team-balancer.ts`, `match-engine.ts`, `team-record.ts`). Módulos puros **não importam Prisma**; usam tipos literais próprios (`"GOALKEEPER" | "FIXO" | ...`) em vez dos enums gerados.
- **Serviços:** acesso a banco com regra de negócio fica em `src/services/*.ts`; o route handler só valida a entrada, chama o serviço e devolve.
- **Route handlers:** `route(async () => { await requireAdmin(); ... })` de `src/lib/http.ts` e `src/lib/session.ts`. Erros com `badRequest`, `conflict`, `notFound`.
- **Componente + hook:** a lógica de estado de um componente fica num hook em `src/hooks/useNomeDoComponente.ts`.
- **Paleta:** `pitch` para ação/sucesso, `amber` para alerta e estrelas, `rose` para erro, `slate` para texto secundário.
- **Toque:** todo alvo de toque com pelo menos 44px (`touch-target` ou `size="lg"`).
- **Idioma:** textos de interface em português com acentos. Comentários de código em português **sem** acentos, no tom dos existentes. Comente só o que não é óbvio — e aqui, comente **por quê** cada constante tem o valor que tem.

---

## 2. Como o MMR funciona

A ideia central, em uma frase: **o MMR mede o quanto o jogador rendeu acima ou abaixo do que se esperava dele**, e a expectativa é o próprio MMR dele.

Isso é o que resolve o problema que a sua ideia 3 já havia percebido: quem tem 5 estrelas precisa jogar muito bem só para ficar parado, e quem tem 2 estrelas sobe fazendo o normal. Em vez de isso valer só na revisão de 30 dias, vale em **toda partida**: a cota de gols esperada e a chance de vitória esperada crescem junto com o MMR.

### 2.1 Escala, semente e o que o número significa

| | |
| --- | --- |
| Centro da escala | **1000** (jogador médio da pelada) |
| Piso e teto | 600 e 1600 (travas de segurança; na prática ninguém chega perto) |
| Faixa realista depois de 10 peladas | 870 a 1150 |
| Quanto uma pelada mexe | ±15 a ±40 no normal, ±60 no limite |

> **Revisão de 23/10:** daqui até o fim da tabela de semente não vale mais. MMR e estrela deixam de ser a mesma régua (não existe conversão nenhuma) e o MMR inicial passa a ser 1.000 para todos (D19). Ver 0.3.

**MMR ↔ estrelas.** As duas coisas são a mesma régua, em unidades diferentes:

```
estrelasEquivalentes(MMR) = 1 + (MMR − 800) / 100        (travado entre 1 e 5)
MMR(estrelas)             = 800 + (estrelas − 1) × 100
```

| MMR | 800 | 850 | 900 | 950 | **1000** | 1050 | 1100 | 1150 | 1200 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| estrelas | 1,0 | 1,5 | 2,0 | 2,5 | **3,0** | 3,5 | 4,0 | 4,5 | 5,0 |

Cem pontos de MMR = uma estrela. Essa é a única conversão do sistema, e ela aparece em três lugares: na semente, no fator de aposta e na revisão de estrelas.

**Semente (a sua ideia 1).** O jogador novo não começa em 1000 cego: começa onde a votação dos jogadores colocou ele, mas **encolhido 25% em direção ao centro**, porque voto é palpite e palpite erra:

```
MMR inicial = 1000 + 0,75 × (estrelas − 3) × 100
```

| voto | 1★ | 1,5★ | 2★ | 2,5★ | 3★ | 3,5★ | 4★ | 4,5★ | 5★ | sem nota |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| MMR inicial | 850 | 888 | 925 | 963 | 1000 | 1038 | 1075 | 1113 | 1150 | 1000 |

Os 25% que faltam o jogador conquista jogando. É o mesmo princípio do *prior* do TrueSkill: a opinião inicial orienta, mas o resultado manda.

### 2.2 Os três blocos de cada partida

O MMR é calculado **partida por partida** e aplicado **uma vez só, no encerramento da pelada**. Para cada partida `FINISHED` em que o jogador tem linha em `MatchPlayer`, somam-se três blocos.

#### Bloco 1 — Resultado (Elo clássico)

Vale mais ganhar de quem é mais forte. É o Elo do xadrez, com o rating do "jogador" sendo a **média do MMR dos que estavam em quadra por aquele time naquela partida**:

```
E = 1 / (1 + 10^((MMR_adversário − MMR_time) / 200))
S = 1 (vitória) | 0,5 (empate) | 0 (derrota)

Δ_resultado = 10 × (S − E)
```

O divisor é **200**, não os 400 do xadrez, de propósito: depois do sorteio equilibrado os times ficam a poucos pontos de distância, e com 400 o bloco viraria sempre `±5,0` fixo. Com 200, uma diferença de 100 pontos entre os times já muda o prêmio de forma visível.

| diferença de MMR entre os times | E (chance de vitória) | ganha | perde |
| --- | --- | --- | --- |
| adversário 200 mais forte | 0,09 | **+9,09** | −0,91 |
| adversário 100 mais forte | 0,24 | **+7,60** | −2,40 |
| times iguais | 0,50 | **+5,00** | −5,00 |
| adversário 100 mais fraco | 0,76 | +2,40 | **−7,60** |
| adversário 200 mais fraco | 0,91 | +0,91 | **−9,09** |

O MMR usado aqui é o de **antes da pelada**, congelado: todas as partidas da noite usam o mesmo valor. Sem isso a conta dependeria da ordem das partidas e deixaria de ser reproduzível.

#### Bloco 2 — Ataque (gols e assistências contra a sua cota)

Os gols do time são um bolo que se divide. Cada jogador em quadra tem uma **cota esperada** daquele bolo, proporcional ao MMR e à posição dele; quem leva mais que a cota sobe, quem leva menos desce.

```
pontos do jogador            P = 1,0 × gols + 0,6 × assistências
bolo do time naquela partida B = 1,0 × gols do time + 0,6 × assistências do time

peso do jogador  w = pesoDeAtaque(posição) × estrelasEquivalentes(MMR) / 3
cota do jogador  C = 0,75 × (w / Σw em quadra) × B

Δ_ataque = 4 × (P − C)                   travado em ±10
```

| posição | peso de ataque | por quê |
| --- | --- | --- |
| Pivô | 1,2 | é quem finaliza |
| Ala | 1,0 | referência |
| Fixo | 0,8 | marca mais do que ataca |
| Goleiro | 0,15 | gol de goleiro é evento raro; a cota dele é quase zero de propósito |

> **Revisão de 23/10:** o peso passa a ser escrito como `pesoDeAtaque(posição) × nívelDeCota(MMR)`, com `nívelDeCota(MMR) = 1 + (MMR − 1000) / 300` travado entre 1/3 e 5/3. Dá exatamente os mesmos números de `estrelasEquivalentes(MMR) / 3` (ver 0.3, item 2).

Duas escolhas importantes aqui:

- **O `0,75`** (`ATTACK_EXPECTED_SHARE`) é uma margem: só 75% do bolo é "cobrado" de quem está em quadra. Sem ela, uma assistência numa partida de 2 gols daria saldo **negativo** (a cota seria maior que a assistência), o que ninguém entenderia. Com ela, gol e assistência são sempre positivos, e só não participar de nada fica negativo.
- **A cota cresce com o MMR.** Um jogador de 1200 num time de 1000 tem cota quase o dobro da de um companheiro: ele precisa fazer gol para empatar com a expectativa, enquanto o de 900 sobe só por aparecer no lance. É a sua ideia 3 agindo em cada partida, em vez de só a cada 30 dias.

#### Bloco 3 — Defesa (gols sofridos)

Sem este bloco, goleiro e fixo nunca subiriam: o sistema só enxerga gol, assistência e vitória, e eles não fazem gol. Então o gol **sofrido** entra como métrica, com peso por posição:

```
C̄ = média de gols sofridos por partida nesta pelada
   = (total de gols da pelada) / (2 × número de partidas)

Δ_defesa = 5 × pesoDeDefesa(posição) × (C̄ − gols que o time sofreu na partida)
           travado em ±7,5
```

| posição | peso de defesa |
| --- | --- |
| Goleiro | 1,0 |
| Fixo | 0,6 |
| Ala | 0,35 |
| Pivô | 0,2 |

A média `C̄` sai **da própria pelada**, não de uma constante: se a noite foi de 3x3, sofrer 2 gols é normal; se foi de 2x0, sofrer 2 é ruim. Isso também faz o bloco continuar funcionando se você mudar `goalsToWin` ou a duração das partidas.

Com `goalsToWin = 2`, a partida acaba no segundo gol, então os gols sofridos nunca passam de 2 e o bloco fica entre −4,5 e +5,5 para o goleiro. Um goleiro que não toma gol vale quase o mesmo que uma vitória; é assim que ele compete no ranking.

### 2.3 Fator de aposta: quem tem mais estrelas arrisca mais

> **Revisão de 23/10:** esta seção foi substituída por 0.3, item 1. O fator continua entre 0,70 e 1,30 e continua aplicado ao total da pelada, mas sai da **estrela do perfil** (`0,70 + 0,15 × (estrelas − 1)`), não do MMR. O último parágrafo abaixo (o fator usar o MMR para cortar a circularidade) perdeu o motivo: sem conversão entre os dois, não há mais círculo.

A sua ideia 2, aplicada ao **total da pelada**, não a cada evento (aplicar por evento permitiria escolher o sinal registrando os lances de forma conveniente):

```
fator = 0,70 + 0,0015 × (MMR − 800)        travado entre 0,70 e 1,30
```

| MMR | 800 (1★) | 900 (2★) | 1000 (3★) | 1100 (4★) | 1200 (5★) |
| --- | --- | --- | --- | --- | --- |
| fator | 0,70 | 0,85 | **1,00** | 1,15 | 1,30 |

Uma mesma noite custa **53% mais** para um 5★ do que para um 2★ — e 86% mais do que para um 1★. Quem está no topo tem mais a perder, como você queria — e, somado à cota de ataque e ao Elo, o topo da tabela fica genuinamente difícil de defender.

O fator usa o **MMR**, não a estrela digitada. Isso é de propósito e importa: se a estrela alimentasse a fórmula, a conta ficaria circular (estrela → MMR → estrela) e qualquer erro de digitação do organizador se amplificaria por 30 dias. Com o MMR, o fator reage na hora, e a estrela volta a ser o que ela é de melhor: a vitrine que o jogador entende.

### 2.4 Normalização, calibração e travas

**Normalização (soma zero).** Somados os três blocos de todos os jogadores da pelada, o total dá um pouco mais que zero (a margem de 25% do bloco de ataque cria saldo: `0,25 × 4 × B`, cerca de 0,42 por jogador em quadra por partida). Se nada for feito, todo mundo sobe de 2 a 3 pontos por pelada — em um ano de peladas semanais isso é quase uma estrela inteira para todo mundo, e a régua perde o sentido. Então, antes do fator de aposta, descontamos a sobra proporcionalmente às partidas jogadas:

```
sobra por partida = (soma dos blocos de todos) / (soma das partidas de todos)
Δ_ajuste(jogador) = − partidas do jogador × sobra por partida
```

O resultado é que **a soma dos movimentos de uma pelada é zero**: o MMR é uma disputa, o que um ganha o outro deixa de ganhar. Isso mantém a média da liga em 1000 para sempre e as faixas de estrela válidas para sempre. Na ficha do jogador o ajuste aparece como uma linha própria ("ajuste da pelada: −2,4"), porque esconder isso seria pior do que explicar.

**Calibração.** As primeiras peladas de um jogador valem mais, para ele chegar rápido ao lugar certo (é o *placement* do LoL e o RD alto do Glicko):

| peladas já contadas antes desta | multiplicador | entra no ranking oficial? |
| --- | --- | --- |
| 0, 1, 2 | **2,0×** | não — aparece em "Em calibração" |
| 3, 4, 5 | 1,4× | sim |
| 6 ou mais | 1,0× | sim |

**Travas.**

| trava | valor | por quê |
| --- | --- | --- |
| Teto por pelada | ±60 (±120 em calibração) | uma noite não decide um ranking |
| Teto do bloco de ataque por partida | ±10 | protege de `goalsToWin` alto e de dado estranho |
| Teto do bloco de defesa por partida | ±7,5 | idem |
| Piso e teto do MMR | 600 e 1600 | evita número absurdo depois de um bug |
| Pelada mínima para contar | 2 partidas encerradas e 2 times | pelada que não aconteceu não mexe em ninguém |
| Mínimo para o ranking oficial | 3 peladas contadas | 1 pelada não é amostra |

**Ordem exata do cálculo.** O executor precisa seguir esta ordem, porque trocá-la muda o resultado:

```
1. para cada partida: Δ_resultado + Δ_ataque + Δ_defesa   (com os tetos por partida)
2. soma por jogador                                        → blocos
3. normalização proporcional às partidas                   → + Δ_ajuste
4. fator de aposta (pelo MMR de antes da pelada)           → × fator
5. multiplicador de calibração                             → × calibração
6. teto da pelada                                          → travado em ±60 / ±120
7. MMR novo = MMR antigo + delta                           → travado em [600, 1600]
```

### 2.5 Tabela de pesos por evento

Esta é a tabela que responde "quanto vale um gol?". Como o sistema é relativo, **nenhum evento tem valor fixo**: o valor sai da fórmula. A tabela abaixo é o **cenário-base**, e é ele que você deve usar para julgar se as constantes estão boas:

> Jogador **ala, MMR 1000 (3★)**, num time de cinco com um goleiro, um fixo, dois alas e um pivô, todos também em 1000 (`Σw` = 4,15, cota do ala = 24,1% do bolo). Times equilibrados (E = 0,50). Média de gols sofridos da pelada `C̄` = 1,1. Valores **por partida**, arredondados a duas casas, antes da normalização e do fator de aposta.
>
> Os gols e as assistências **do time** mudam de linha para linha (é o que define o bolo `B`), por isso duas linhas com o mesmo placar podem ter cotas diferentes: num 1x2 em que o gol do time foi assistido, `B` = 1,6; se foi um gol solitário, `B` = 1,0.

| Situação na partida | resultado | ataque | defesa | **total** |
| --- | --- | --- | --- | --- |
| Vitória 2x0 e ele fez um gol | +5,00 | +2,12 | +1,93 | **+9,05** |
| Vitória 2x1 e ele fez os dois gols | +5,00 | +6,55 | +0,18 | **+11,73** |
| Vitória 2x1 e ele fez um gol | +5,00 | +2,12 | +0,18 | **+7,30** |
| Vitória 2x1 e ele deu a assistência | +5,00 | +0,52 | +0,18 | **+5,70** |
| Vitória 2x0 sem gol nem assistência | +5,00 | −1,88 | +1,93 | **+5,05** |
| Vitória 2x1 sem gol nem assistência | +5,00 | −1,88 | +0,18 | **+3,30** |
| Empate 1x1 e ele fez o gol | 0,00 | +3,28 | +0,18 | **+3,46** |
| Empate 1x1 sem participação | 0,00 | −0,72 | +0,18 | **−0,54** |
| Derrota 1x2 e ele fez o gol | −5,00 | +3,28 | −1,57 | **−3,29** |
| Derrota 1x2 e ele deu a assistência | −5,00 | +1,24 | −1,57 | **−5,33** |
| Derrota 1x2 sem participação no gol | −5,00 | −1,16 | −1,57 | **−7,73** |
| Derrota 0x2, o time não marcou | −5,00 | 0,00 | −1,57 | **−6,57** |

O que essa tabela diz, em português:

- **Um gol vale cerca de 4 pontos** de diferença (de −1,88 para +2,12), ou seja, ~80% de uma vitória. Uma **assistência vale ~2,4 pontos**, ~60% de um gol — que é exatamente a proporção `0,6` do `ASSIST_POINTS`.
- **Gol em derrota salva metade do prejuízo** (−7,73 → −3,29). Fazer gol em time que perde continua valendo, mas não o bastante para compensar a derrota: perder é ruim.
- **Vitória sem participar rende menos da metade de vitória com gol** (+3,30 contra +7,30). Pegar carona no time forte sobe, mas devagar.
- **Empate sem participação é levemente negativo** (−0,54). Isso é de propósito: no cenário-base o jogador é o terceiro melhor do time em cota, e passar em branco numa partida em que o time marcou é abaixo do esperado.
- **Não tomar gol vale dinheiro.** Para o ala o bloco de defesa é pequeno (±1,9), mas para o goleiro ele é o principal:

| Situação na partida (goleiro, MMR 1000) | resultado | ataque | defesa | **total** |
| --- | --- | --- | --- | --- |
| Vitória 2x0 | +5,00 | −0,28 | +5,50 | **+10,22** |
| Vitória 2x1 | +5,00 | −0,28 | +0,50 | **+5,22** |
| Empate 1x1 | 0,00 | −0,11 | +0,50 | **+0,39** |
| Derrota 1x2 | −5,00 | −0,17 | −4,50 | **−9,67** |
| Derrota 0x2 | −5,00 | 0,00 | −4,50 | **−9,50** |

E o efeito do adversário, no mesmo cenário-base (ala com um gol):

| Situação | resultado | ataque | defesa | **total** |
| --- | --- | --- | --- | --- |
| Vitória 2x1 contra time 150 pontos mais forte | +8,49 | +2,12 | +0,18 | **+10,79** |
| Vitória 2x1 contra time 150 pontos mais fraco | +1,51 | +2,12 | +0,18 | **+3,81** |
| Derrota 1x2 para time 150 pontos mais forte | −1,51 | +3,28 | −1,57 | **+0,20** |
| Derrota 1x2 para time 150 pontos mais fraco | −8,49 | +3,28 | −1,57 | **−6,78** |

Repare na penúltima linha: **perder apertado para um time muito mais forte, marcando o gol da equipe, é levemente positivo.** É assim que o Elo funciona e é o que faz o sistema não punir quem cai num time fraco no sorteio.

### 2.6 Exemplos de pelada inteira

Cinco jogadores reais de uma mesma pelada de 8 partidas. "Ajuste" é a normalização da seção 2.4 (nesta pelada, 0,48 por partida jogada).

**1. Pivô, MMR 1000 (3★), noite boa.** 5 partidas: 4 vitórias e 1 derrota. 4 gols e 2 assistências. O time dele marcou 9 gols (5 com assistência) e sofreu 3.

| bloco | conta | valor |
| --- | --- | --- |
| resultado | 4 × (+5,00) + 1 × (−5,00) | +15,00 |
| ataque | bolo 12,0 · cota 2,60 · pontos 5,20 → 4 × (5,20 − 2,60) | +10,39 |
| defesa | 5 × 0,2 × (5 × 1,1 − 3) | +2,50 |
| ajuste | −5 × 0,48 | −2,40 |
| fator de aposta | × 1,00 (MMR 1000) | — |
| **delta** | | **+25,5** |

MMR 1000 → **1025,5** (3,5★ na próxima revisão).

**2. Fixo, MMR 930 (2,3★), noite discreta.** 5 partidas: 2 vitórias, 1 empate, 2 derrotas. Nenhum gol, 1 assistência. Time marcou 7 (4 assistidos) e sofreu 6.

| bloco | conta | valor |
| --- | --- | --- |
| resultado | 2 × (+5,00) + 0 + 2 × (−5,00) | 0,00 |
| ataque | bolo 9,4 · cota 1,09 · pontos 0,60 | −1,96 |
| defesa | 5 × 0,6 × (5,5 − 6) | −1,50 |
| ajuste | −5 × 0,48 | −2,40 |
| fator de aposta | × 0,895 (MMR 930) | — |
| **delta** | | **−5,2** |

MMR 930 → **924,8**. Pela faixa ele cairia para 2,0★, mas a histerese de 15 pontos (seção 2.7) segura ele em 2,5★ até 910. **Um fixo que não faz gol não é punido por isso**: a cota dele é baixa de propósito. Ele caiu porque o time dele sofreu mais gols que a média da pelada e porque empatou/perdeu metade dos jogos.

> **Revisão de 23/10:** este exemplo passa a ser "fixo, MMR 930, com 2,5★": fator 0,925, delta **−5,4**, MMR 930 → 924,6. A frase sobre histerese não vale mais (não há revisão de estrelas). Nos demais exemplos o jogador tem a estrela que o MMR dele indicava (3★, 4★, 5★ e, na comparação do exemplo 4, 2★), então os números ficam como estão.

**3. Goleiro, MMR 1100 (4★), noite boa.** 6 partidas: 5 vitórias e 1 derrota. Sofreu 4 gols, 3 partidas sem sofrer. Time marcou 12 (6 assistidos).

| bloco | conta | valor |
| --- | --- | --- |
| resultado | 5 × (+5,00) + (−5,00) | +20,00 |
| ataque | cota 0,56 · pontos 0 | −2,23 |
| defesa | 5 × 1,0 × (6 × 1,1 − 4) | +13,00 |
| ajuste | −6 × 0,48 | −2,88 |
| fator de aposta | × 1,15 (MMR 1100) | — |
| **delta** | | **+32,1** |

MMR 1100 → **1132,1** (4,5★). **O goleiro tem o mesmo teto que o atacante**, pelo bloco de defesa.

**4. Pivô, MMR 1200 (5★), noite ruim.** 5 partidas: 1 vitória e 4 derrotas. 1 gol. Time marcou 4 (2 assistidos) e sofreu 8.

| bloco | conta | valor |
| --- | --- | --- |
| resultado | +5,00 + 4 × (−5,00) | −15,00 |
| ataque | bolo 5,2 · cota 1,58 · pontos 1,00 | −2,30 |
| defesa | 5 × 0,2 × (5,5 − 8) | −2,50 |
| ajuste | −5 × 0,48 | −2,40 |
| fator de aposta | × 1,30 (MMR 1200) | — |
| **delta** | | **−28,9** |

MMR 1200 → **1171,1**. A mesma noite para um pivô de MMR 900 custaria **−16,3**: o 5★ paga **77% mais caro**. Metade da diferença vem do fator de aposta (1,30 contra 0,85) e metade da cota de ataque — o de 900 fez gol e **ganhou** +0,67 no bloco, enquanto o de 1200 fez o mesmo gol e **perdeu** −2,30, porque a cota de um 1200 num time de 1000 é de um gol e meio.

**5. Reserva que entrou em uma partida só.** Vitória 2x1, 1 assistência.

| bloco | valor |
| --- | --- |
| resultado | +5,00 |
| ataque | +0,52 |
| defesa | +0,18 |
| ajuste (1 partida) | −0,48 |
| **delta (fator 1,00)** | **+5,2** |

Quem joga pouco mexe pouco, nos dois sentidos. Quem ficou de reserva e **não entrou em nenhuma partida não tem linha em `MatchPlayer`** e por isso **não tem o MMR alterado em nada** — nem para cima, nem para baixo.

### 2.7 As estrelas: primeira atribuição e revisão de 30 dias

> **Revisão de 23/10:** esta seção inteira deixou de valer. As estrelas são só do organizador, na aba Avaliar; não há revisão nem proposta a partir do MMR (D21), e a estrela não vira semente (D19).

**A primeira atribuição (sua ideia 1) já está pronta.** A votação é externa (grupo do WhatsApp, enquete), o organizador digita a média em `/players` e pronto: é o fluxo que existe hoje. A única mudança é que, quando um jogador recebe estrelas pela **primeira vez** e ainda não tem MMR, essa estrela vira a semente da seção 2.1. Depois disso, mexer na estrela na mão **não mexe mais no MMR** (o MMR é o dado medido; a estrela é a vitrine).

**A revisão (sua ideia 3), e por que ela muda de forma.** A sua proposta era medir a evolução do MMR em 30 dias contra uma meta proporcional às estrelas. A intenção está certa — e este plano a cumpre, mas em outro lugar: a meta virou a **cota de ataque** e o **E do Elo**, que são cobrados em toda partida. Levar a meta também para a revisão criaria um problema matemático real: com a soma dos movimentos travada em zero (seção 2.4), é **impossível** que todos os 5★ cresçam ao mesmo tempo. Exigir crescimento perpétuo de quem está no topo faria o topo esvaziar sozinho ao longo dos meses, independentemente de rendimento.

Então a revisão fica sendo o que ela realmente é: **traduzir o MMR em estrelas**. Simples, auditável e sem meta impossível — é como LoL e Valorant fazem (MMR interno, tier visível derivado dele).

```
estrela proposta = arredonda para a meia estrela mais próxima de  1 + (MMR − 800) / 100
```

| MMR | até 824 | 825–874 | 875–924 | 925–974 | 975–1024 | 1025–1074 | 1075–1124 | 1125–1174 | 1175+ |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| estrelas | 1,0 | 1,5 | 2,0 | 2,5 | **3,0** | 3,5 | 4,0 | 4,5 | 5,0 |

Com três regras em cima:

1. **Histerese de 15 pontos.** Para mudar de faixa, o MMR precisa passar da borda por 15 pontos. Quem está em 2,5★ e cai para 924 fica em 2,5★; só vira 2,0★ em 910. Evita o jogador trocando de estrela toda semana por causa de três pontos.
2. **No máximo meia estrela por ciclo.** Quem subiu 180 pontos no mês sobe meia estrela agora e o resto no ciclo seguinte. A estrela alimenta o sorteio, e uma mudança brusca desequilibra times de uma pelada para a outra.
3. **Mínimo de 2 peladas na janela e 3 peladas contadas no total.** Quem não jogou não é reavaliado.

**Quem aplica.** O projeto não tem agendador, e tirar do organizador a palavra final sobre estrelas seria uma mudança de poder que ele não pediu. Então a revisão é uma **tela de proposta**: o organizador abre, vê a lista ("Léo · 1.040 → 1.118 · 3,5★ → 4,0★ · 4 peladas"), desmarca o que não concordar e toca em "Aplicar". Fica tudo em `StarsRevision` + auditoria. A tela avisa quando faz mais de 30 dias da última revisão.

### 2.8 Como o MMR entra no sorteio

> **Revisão de 23/10:** esta seção inteira deixou de valer. O MMR não entra no sorteio; o `team-balancer` volta ao da `main` (D20).

O `team-balancer` não muda de algoritmo — ele é bom e está testado. Muda **só a origem da nota**:

```
hoje:  computeStrength(estrelas digitadas, altura, peso)
depois: computeStrength(estrelasEquivalentes(MMR), altura, peso)
```

A ordem de fallback, dentro de `ratePlayers`:

1. tem MMR com **pelo menos 1 pelada contada** → usa `estrelasEquivalentes(MMR)`;
2. não tem, mas tem estrela digitada → usa a estrela (é o caso do jogador novo, cuja estrela veio da votação);
3. não tem nem uma nem outra → a **mediana do grupo**, como já é hoje.

O que isso melhora na prática: os times passam a ser equilibrados pelo rendimento medido, não pelo palpite de três meses atrás; e o jogador que subiu é automaticamente "caro" no sorteio na pelada seguinte, sem ninguém precisar lembrar de reavaliar.

O resumo do sorteio e o `TeamBuilder` passam a mostrar também o **MMR médio do time** ("Time A · MMR 1.024"), que é mais informativo que a força 0..100 — a força continua existindo por dentro, porque é o que o algoritmo usa.

### 2.9 Todas as constantes num só lugar

> **Revisão de 23/10:** o bloco abaixo é o do plano original. O que vale agora está em 0.3 (constantes de estrela saem, o fator de aposta passa a ser por estrela e entram `QUOTA_MMR_SCALE`, `QUOTA_MMR_RANGE` e `STAKE_UNRATED`).

Ficam exportadas de `src/lib/mmr.ts`, cada uma com um comentário dizendo por que tem esse valor. Mexer aqui e rodar a recomputação (seção 5, E9) recalcula a história inteira.

```ts
export const MMR = {
  BASE: 1000,              // centro da escala
  MIN: 600,
  MAX: 1600,
  POINTS_PER_STAR: 100,    // 100 pontos = 1 estrela
  STAR_ANCHOR: 800,        // MMR equivalente a 1 estrela
  SEED_SHRINK: 0.75,       // quanto do voto inicial vale (o resto se conquista)

  ELO_SCALE: 200,          // 400 do xadrez achataria tudo: os times saem equilibrados
  K_RESULT: 10,
  K_ATTACK: 4,
  K_DEFENSE: 5,

  GOAL_POINTS: 1.0,
  ASSIST_POINTS: 0.6,
  ATTACK_EXPECTED_SHARE: 0.75,  // margem: sem ela a assistencia daria saldo negativo

  ATTACK_WEIGHT:  { PIVO: 1.2, ALA: 1.0, FIXO: 0.8, GOALKEEPER: 0.15 },
  DEFENSE_WEIGHT: { GOALKEEPER: 1.0, FIXO: 0.6, ALA: 0.35, PIVO: 0.2 },

  MATCH_ATTACK_CAP: 10,
  MATCH_DEFENSE_CAP: 7.5,

  STAKE_MIN: 0.7,
  STAKE_MAX: 1.3,
  STAKE_PER_POINT: 0.0015, // 0,70 em 800 e 1,30 em 1200

  CALIBRATION: [
    { upToGameDays: 2, factor: 2.0 },  // 1a, 2a e 3a pelada
    { upToGameDays: 5, factor: 1.4 },
    { upToGameDays: Infinity, factor: 1.0 },
  ],
  CALIBRATION_GAMEDAYS: 3,       // ate aqui fica fora do ranking oficial
  RANKING_MIN_GAMEDAYS: 3,

  GAMEDAY_CAP: 60,
  GAMEDAY_CAP_CALIBRATING: 120,

  MIN_MATCHES_TO_RATE: 2,        // pelada com 1 partida nao mexe em ninguem
  MIN_TEAMS_TO_RATE: 2,

  STARS_HYSTERESIS: 15,
  STARS_MAX_STEP: 0.5,
  STARS_REVIEW_DAYS: 30,
  STARS_REVIEW_MIN_GAMEDAYS: 2,
} as const;
```

### 2.10 De onde veio cada ideia

| De onde | O que foi aproveitado |
| --- | --- |
| **Elo** (xadrez, ranking FIFA) | o bloco de resultado inteiro: ganhar de quem é mais forte vale mais; `E = 1/(1+10^(Δ/escala))` |
| **Glicko-2** | a noção de incerteza, na versão simples: K maior nas primeiras peladas em vez de um desvio-padrão por jogador |
| **TrueSkill** (Xbox) | rating de time como média dos jogadores; e o *prior* (a votação como semente encolhida) |
| **LoL / Valorant** | MMR interno + tier visível derivado dele (as estrelas); partidas de calibração; não mostrar o número cru como única identidade |
| **CS2 Premier** | ganhar/perder pontos visíveis por partida, com o desempenho individual modulando a magnitude |
| **Cartola FC / fantasy** | pontuação por evento (gol, assistência) que o jogador entende sem explicação |
| **Plus-minus do basquete** | o bloco de defesa: o que aconteceu enquanto você estava em quadra também é seu |
| **Suas ideias 1, 2 e 3** | a votação como semente; o fator de aposta por estrelas; e a meta proporcional ao nível, que virou a cota de ataque cobrada em toda partida |

**O que foi deliberadamente deixado de fora e por quê:**

- **Bônus de sequência** (3 vitórias seguidas valem mais): numa pelada de 20 pessoas em que o vencedor fica em quadra, sequência mede mais "caí no time bom" do que mérito. Amplificaria ruído.
- **Decaimento por ausência** (perder MMR por não aparecer): impopular e injusto com quem viaja ou se machuca. Quem não joga fica parado; o mínimo de 3 peladas e a marca de inativo resolvem a vitrine.
- **MMR por posição separado**: tentador, mas com 20 jogadores viraria quatro rankings de 5 pessoas. Os pesos por posição no ataque e na defesa já corrigem o viés dentro de um ranking só.
- **Gol contra, cartão, desarme, finalização**: o sistema não registra esses eventos hoje. Inventar peso para dado que não existe é pior que não ter.

---

## 3. Decisões para o Gabriel

As recomendadas já estão marcadas. Cada decisão diz o que muda no código para o Sonnet saber o que fazer com cada escolha.

> **Revisão de 23/10:** estas são as decisões de 16/10, já executadas. D2, D3, D9, D10, D11 e D12 foram substituídas ou revistas pelas decisões D17 a D26 da seção 0.4 (cada uma tem uma nota abaixo). As demais continuam como marcadas.

### D1. Quando o MMR é atualizado?

- [x] **A (recomendado):** no **encerramento da pelada** (`finishGameDay`), dentro da mesma transação que grava `FINISHED`. Uma pelada encerrada nunca fica sem MMR, e o jogador vê um movimento por noite, não um por partida. Depois de `FINISHED` nada mais muda no histórico (`undoMatchEvent` já recusa), então a conta é definitiva.
- [ ] B: a cada partida encerrada (`finalizeMatch`). Mais imediato (daria para mostrar no painel ao vivo), mas o "desfazer gol" de uma partida encerrada precisaria reverter MMR, e aí a conta deixa de ser simples.
- [ ] C: por um botão "Calcular MMR" que o organizador aperta depois. Mais controle, mais chance de esquecer.

### D2. O que alimenta a cota esperada e o fator de aposta?

> **Substituída (revisão de 23/10).** O fator de aposta passa a vir da estrela do perfil (regra 1.5, D17); a cota esperada continua pelo MMR (D18).

- [x] **A (recomendado):** o **MMR** (convertido em estrelas equivalentes contínuas). Reage na hora, não deixa erro de digitação do organizador contaminar 30 dias de cálculo, e corta a circularidade estrela → MMR → estrela. As estrelas ficam sendo a vitrine, a semente inicial e o fallback de quem não tem MMR.
- [ ] B: as **estrelas atribuídas** (a ideia original). Mais explicável para o jogador ("minhas 4 estrelas valem 1,15×"), mas o parâmetro só muda a cada 30 dias e a avaliação humana volta a entrar na conta.

### D3. MMR inicial de quem nunca jogou

> **Substituída por D19 (revisão de 23/10).**

- [x] **A (recomendado):** semente pelas estrelas, encolhida 25% (850 a 1150, seção 2.1). Aproveita a votação sem deixar ela decidir tudo.
- [ ] B: 1000 para todo mundo. Mais "limpo", mas joga fora a informação da votação e faz as primeiras peladas serem muito desequilibradas no sorteio.
- [ ] C: semente pelas estrelas sem encolher (800 a 1200). Confia totalmente na votação.

### D4. Calibração

- [ ] **A (recomendado):** 3 peladas a 2,0×, 3 peladas a 1,4×, depois 1,0×. Fora do ranking oficial até a 3ª pelada, mostrado numa seção "Em calibração".
- [x] B: sem calibração — todo mundo com o mesmo peso desde a primeira pelada. Mais simples; quem chega leva mais tempo para achar o lugar.
- [ ] C: 5 peladas a 2,0×. Converge mais rápido, com mais ruído.

### D5. O bloco de defesa (gols sofridos) entra?

- [x] **A (recomendado):** entra, com peso por posição (goleiro 1,0 · fixo 0,6 · ala 0,35 · pivô 0,2). **Sem ele goleiro e fixo não têm como subir no ranking**, porque o sistema só vê gol, assistência e resultado.
- [ ] B: não entra. Só resultado e ataque. Mais simples, mas o ranking vira um ranking de atacantes e nenhum goleiro aparece no topo.
- [ ] C: entra só para o goleiro (peso 1,0 e 0 para os demais). Resolve o goleiro, deixa o fixo de fora.

### D6. Fator de aposta por estrelas (sua ideia 2)

- [x] **A (recomendado):** 0,70 a 1,30 (um 5★ oscila 53% mais que um 2★ pelo fator, e 77% mais somando o efeito da cota — ver o exemplo 4 da seção 2.6).
- [ ] B: mais suave, 0,85 a 1,15 (oscila 35% mais). Se achar que o topo vai sofrer demais.
- [ ] C: sem fator — todo mundo com a mesma volatilidade. A cota de ataque e o Elo já criam parte do efeito que você queria, então isto ainda funcionaria.

### D7. Normalização para soma zero

- [x] **A (recomendado):** normalizar (seção 2.4): a soma dos movimentos de uma pelada é zero. Mantém a média da liga em 1000 e as faixas de estrela válidas para sempre. Custo: o delta do jogador depende um pouco do que os outros fizeram, e isso precisa aparecer na ficha como "ajuste da pelada".
- [ ] B: não normalizar, e no lugar da normalização dar **+2 de bônus de presença** por pelada jogada. Delta 100% explicável por conta própria, mas infla de 4 a 5 pontos por jogador por pelada (2 a 3 da margem do ataque, mais os 2 do bônus): em um ano, todos sobem quase meia estrela de graça e as faixas precisam ser redesenhadas.
- [ ] C: não normalizar e **recentrar a liga** na revisão de 30 dias (desloca todo mundo igual para a média voltar a 1000). Mantém a régua, mas mexe no número de quem não jogou, o que gera pergunta.

### D8. Teto por pelada

- [x] **A (recomendado):** ±60, e ±120 em calibração.
- [ ] B: ±40 (±80). Ranking mais estável, mais lento para reagir.
- [ ] C: sem teto. Uma noite excepcional (ou um erro de registro) mexe muito.

### D9. Como as estrelas são atualizadas

> **Substituída por D21 (revisão de 23/10).** As estrelas só mudam pela mão do organizador.

- [x] **A (recomendado):** **faixas de MMR com histerese** (seção 2.7), no máximo meia estrela por ciclo de 30 dias. A sua ideia 3 continua valendo — ela virou a cota de ataque, cobrada em toda partida.
- [ ] B: **meta de evolução em 30 dias** como você propôs (1★ meta 0, 2★ +5, 3★ +12, 4★ +22, 5★ +35; bateu sobe meia, não bateu desce meia). Se escolher esta, o Sonnet implementa exatamente essa tabela, mas registre no relatório que, com D7 = A, o topo tende a esvaziar com o tempo porque a soma é zero e **não é possível** que todos os 5★ cresçam juntos.
- [ ] C: as estrelas continuam 100% na mão, e o MMR só aparece como informação na tela de avaliação. Zero automatismo; o organizador decide tudo vendo o número.

### D10. Quem aplica a revisão de estrelas

> **Substituída por D21 (revisão de 23/10).** Não há mais revisão.

- [x] **A (recomendado):** o organizador, numa tela de proposta onde ele desmarca o que não concordar e toca em "Aplicar" (`/players`, aba "Revisão"). Fica auditado com quem aplicou.
- [ ] B: automático, no primeiro encerramento de pelada depois de 30 dias da última revisão. Nenhum esforço, nenhum controle.
- [ ] C: um script `npm run mmr:revisao` que imprime a proposta e aplica. Sem interface.

### D11. O MMR aparece para quem?

> **Revista em D23 e D24 (revisão de 23/10).** C continua valendo (número só para o organizador), mas o jogador comum deixa de ver a "estrela pelo desempenho", que não existe mais.

- [ ] **A (recomendado):** para todo mundo — número e estrela no ranking e na ficha. O movimento da última pelada (↑12, ↓8) aparece no ranking, na ficha e na página de estatísticas da pelada. A **decomposição** (resultado/ataque/defesa/ajuste) aparece na ficha do próprio jogador e, para o organizador, de qualquer um.
- [ ] B: só a estrela e a posição no ranking; o número fica escondido. Menos atrito social, menos graça.
- [x] C: número só para ADMIN; jogador vê só estrela e posição.

### D12. Como o MMR entra no sorteio

> **Substituída por D20 (revisão de 23/10).** O MMR sai do sorteio.

- [x] **A (recomendado):** substitui as estrelas dentro de `computeStrength` (`estrelasEquivalentes(MMR)`), mantendo os pesos atuais (0,8 nota / 0,12 altura / 0,08 peso) e a cadeia de fallback da seção 2.8. Mudança mínima, nenhum teste existente quebra.
- [ ] B: o MMR vira a força direto (normalizado 0..100), e altura e peso saem da conta. Mais puro — o MMR já mede o que altura e peso tentavam aproximar — mas muda o comportamento do sorteio de uma vez.
- [ ] C: o sorteio continua com as estrelas; o MMR é só ranking. Separa as duas coisas, e o sorteio continua dependendo de alguém reavaliar na mão.

Se escolher A, o peso da nota em `computeStrength` sobe de 0,8 para **0,9** (e altura/peso caem para 0,07/0,03)? O MMR é um dado medido; altura e peso eram proxies ruins que só existiam porque a nota era um palpite.

- [x] **sim, sobe para 0,9** (recomendado)
- [ ] não, mantém 0,8 / 0,12 / 0,08

### D13. Qual pelada conta para o MMR?

- [ ] **A (recomendado):** pelada com pelo menos **2 partidas encerradas e 2 times**. Abaixo disso, nenhum MMR é mexido e a pelada fica marcada como "não contabilizada" (com o motivo na auditoria).
- [x] B: toda pelada encerrada conta, mesmo com uma partida só.
- [ ] C: pelo menos 3 partidas.

### D14. Temporadas com reset suave?

- [x] **A (recomendado):** não agora. O MMR é histórico e acumulado. Revisitar depois de um ano de uso, quando houver dado para saber se o ranking "congelou".
- [ ] B: a cada 6 meses, todo mundo anda 30% em direção a 1000, e o MMR final da temporada fica guardado como "melhor de cada temporada". Dá fôlego a quem chega e cria um ciclo de competição.

### D15. Extras derivados do histórico (saem de graça do ledger)

> **Revisão de 23/10:** continua A, mas o critério do MVP muda em D25.

- [x] **A (recomendado):** sim, os três:
  - **MVP da pelada** — quem teve o maior delta, com um selo na página de estatísticas da pelada;
  - **Em alta / Em baixa** — seta e número do movimento da última pelada no ranking;
  - **Pico** — o maior MMR que o jogador já alcançou, na ficha.
- [ ] B: só o MVP da pelada.
- [ ] C: nenhum por agora.

### D16. Votação das estrelas dentro do app?

- [x] **A (recomendado):** não. A votação continua externa (enquete no grupo) e o organizador digita a média em `/players`, como hoje.
- [ ] B: sim, votação no app (cada jogador avalia os outros, o sistema calcula a média). É uma funcionalidade inteira — permissões, anti-conluio, janela de votação, anonimato. **Não cabe neste plano:** se marcar B, o Sonnet para e eu escrevo um plano separado.

---

## 4. Modelo de dados

> **Revisão de 23/10:** `StarsRevision`, `Team.averageMmr` e `PlayerRating.seededFromStars` saem, e `RatingChange.starsEquivalent` vira `starsUsed` (nula se não havia estrela). Ver 0.6.

Quatro mudanças no schema. Uma migration só, em `prisma/migrations/<timestamp>_player_rating/migration.sql`, no estilo das existentes (SQL comentado, `CHECK` para as regras que o banco pode garantir).

### `PlayerRating` — o estado atual de cada jogador

Tabela separada, não colunas em `PlayerProfile`, por dois motivos: o perfil é opcional (dá para estar inscrito sem perfil completo, e o jogador pode nunca ter preenchido) e o rating precisa existir para qualquer `User` que tenha jogado; e porque `PlayerProfile` já é grande e misturar ali o dado derivado dificultaria a recomputação.

```prisma
model PlayerRating {
  userId          String    @id
  mmr             Float     @default(1000)
  peakMmr         Float     @default(1000)
  lowestMmr       Float     @default(1000)
  gameDaysRated   Int       @default(0)
  matchesRated    Int       @default(0)
  lastDelta       Float?
  lastGameDayId   String?
  lastRatedAt     DateTime?
  // Estrelas que viraram a semente, para a tela de revisao mostrar de onde o jogador partiu.
  seededFromStars Float?
  createdAt       DateTime  @default(now())
  updatedAt       DateTime  @updatedAt

  user        User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  lastGameDay GameDay?  @relation(fields: [lastGameDayId], references: [id], onDelete: SetNull)

  @@index([mmr])
}
```

### `RatingChange` — o extrato, uma linha por jogador por pelada

É a peça central do plano. Sem ela não há como explicar um movimento ao jogador, nem recomputar a história quando uma constante mudar. O `@@unique([gameDayId, userId])` é também a **garantia de idempotência**: encerrar duas vezes (ou uma requisição repetida) não duplica nada.

```prisma
model RatingChange {
  id                String   @id @default(cuid())
  gameDayId         String
  userId            String
  mmrBefore         Float
  mmrAfter          Float
  delta             Float
  // Decomposicao, na ordem em que a ficha mostra.
  resultDelta       Float
  attackDelta       Float
  defenseDelta      Float
  normalizeDelta    Float
  stakeFactor       Float
  calibrationFactor Float
  capped            Boolean  @default(false)
  starsEquivalent   Float
  matches           Int
  goals             Int
  assists           Int
  won               Int
  drawn             Int
  lost              Int
  conceded          Int
  cleanSheets       Int
  // Uma entrada por partida: adversario, resultado, E, gols, assistencias e os tres blocos.
  perMatch          Json
  createdAt         DateTime @default(now())

  gameDay GameDay @relation(fields: [gameDayId], references: [id], onDelete: Cascade)
  user    User    @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([gameDayId, userId])
  @@index([userId, createdAt])
}
```

### `StarsRevision` — o histórico das revisões de 30 dias

```prisma
model StarsRevision {
  id           String   @id @default(cuid())
  userId       String
  cycleStartAt DateTime
  cycleEndAt   DateTime
  mmrStart     Float
  mmrEnd       Float
  gameDays     Int
  starsBefore  Float?
  starsAfter   Float
  appliedById  String
  createdAt    DateTime @default(now())

  user      User @relation(fields: [userId], references: [id], onDelete: Cascade)
  appliedBy User @relation("StarsReviewer", fields: [appliedById], references: [id])

  @@index([userId, createdAt])
  @@index([createdAt])
}
```

### Colunas novas em tabelas existentes

| Tabela | Coluna | Para quê |
| --- | --- | --- |
| `GameDay` | `ratedAt DateTime?` | diz se a pelada já foi contabilizada; a recomputação usa isso e a tela mostra "MMR aplicado" |
| `GameDay` | `ratingSkippedReason String?` | pelada que não contou (D13) guarda o motivo |
| `Team` | `averageMmr Float?` | MMR médio do time no sorteio, para o resumo e o `TeamBuilder` |
| `PlayerProfile` | `starsUpdatedAt DateTime?` | quando a estrela mudou pela última vez; a revisão usa para saber de quando é o ciclo |

### Auditoria

`src/lib/audit-actions.ts` ganha, com os rótulos em português:

| Ação | Rótulo |
| --- | --- |
| `RATING_APPLIED` | "MMR da pelada aplicado" |
| `RATING_SKIPPED` | "MMR da pelada não aplicado" |
| `RATING_RECOMPUTED` | "MMR recomputado" |
| `RATING_ADJUSTED` | "MMR ajustado na mão" |
| `STARS_REVISED` | "Estrelas revisadas pelo ciclo" |

E `AUDIT_ENTITIES` ganha `"PlayerRating"`.

**Uma linha de auditoria por pelada**, não uma por jogador: `RATING_APPLIED` com o resumo ("20 jogadores, maior alta +32 (Léo), maior baixa −29 (Rafa)") e o `after` com a lista compacta. Vinte linhas por pelada afogariam `/admin/audit`, que já é o lugar onde se investiga problema.

---

## 5. Implementação

### Arquivos

| Arquivo | Novo? | O quê |
| --- | --- | --- |
| `src/lib/mmr.ts` | novo | **módulo puro**: constantes, `rateGameDay`, conversões MMR ↔ estrelas, revisão de estrelas |
| `tests/mmr.test.ts` | novo | testes da fórmula, incluindo as tabelas da seção 2.5 como casos |
| `prisma/schema.prisma` | altera | `PlayerRating`, `RatingChange`, `StarsRevision`, colunas novas |
| `prisma/migrations/<ts>_player_rating/migration.sql` | novo | a migration |
| `src/services/rating.ts` | novo | carrega, calcula, grava; recomputação; revisão de estrelas |
| `src/services/gameday.ts` | altera | `finishGameDay` passa a aplicar o MMR na mesma transação |
| `src/services/ranking.ts` | altera | `RankingRow` ganha MMR, estrela, movimento, pico e peladas contadas |
| `src/services/gameday-stats.ts` | altera | `GameDayPlayerStats` ganha o delta e a decomposição daquela pelada |
| `src/services/teams.ts` | altera | `loadPool` lê `PlayerRating`; `drawTeams`/`setTeamsManually` gravam `Team.averageMmr` |
| `src/lib/team-balancer.ts` | altera | `BalancerPlayer` ganha `mmr` e `ratedGameDays`; `ratePlayers` usa o MMR |
| `src/lib/validation.ts` | altera | `starsReviewSchema`, `mmrAdjustSchema` |
| `src/lib/audit-actions.ts` | altera | ações e rótulos novos |
| `src/lib/labels.ts` | altera | `formatMmr`, `formatMmrDelta` |
| `src/app/api/players/[id]/route.ts` | altera | ficha devolve MMR, estrela, pico e as últimas 5 peladas |
| `src/app/api/players/stars-review/route.ts` | novo | `GET` proposta, `POST` aplicar (admin) |
| `src/app/api/admin/rating/recompute/route.ts` | novo | `POST` recomputar tudo (superadmin) |
| `src/app/api/players/[id]/mmr/route.ts` | novo | `PATCH` ajuste manual (superadmin) |
| `src/app/(app)/ranking/page.tsx` + `RankingTable` + `useRankingTable` | altera | categoria "MMR" como padrão, seção "Em calibração" |
| `src/components/providers/PlayerModalProvider.tsx` + `usePlayerModalProvider` | altera | MMR, estrela, pico e histórico na ficha |
| `src/app/(app)/game-days/[id]/stats/page.tsx` | altera | delta da pelada por jogador, selo de MVP |
| `src/app/(app)/players/page.tsx` | altera | MMR ao lado da estrela, abas "Avaliar" e "Revisão" |
| `src/components/StarsReview.tsx` + `src/hooks/useStarsReview.ts` | novos | tela da revisão de 30 dias |
| `src/components/gameday/TeamBuilder.tsx` | altera | MMR médio do time |
| `scripts/recompute-mmr.ts` | novo | recomputação pela linha de comando |
| `package.json` | altera | script `mmr:recompute` |

### E1. Módulo puro `src/lib/mmr.ts`

Nenhum import de Prisma, React ou Next — igual a `team-balancer.ts`. Tipos literais próprios.

```ts
export type MmrPosition = "GOALKEEPER" | "FIXO" | "ALA" | "PIVO";

/** Estado do jogador ANTES da pelada. */
export type MmrPlayer = {
  userId: string;
  mmr: number;
  position: MmrPosition | null;
  gameDaysRated: number;
};

export type MmrMatch = {
  matchId: string;
  orderIndex: number;
  homeTeamId: string;
  awayTeamId: string;
  homeScore: number;
  awayScore: number;
  result: "HOME" | "AWAY" | "DRAW" | null;
  /** MatchPlayer: quem jogou, por qual time. */
  lineup: { userId: string; teamId: string }[];
  /** MatchEvent das partidas encerradas. */
  events: { userId: string; teamId: string; type: "GOAL" | "ASSIST" }[];
};

export type MmrMatchBreakdown = {
  matchId: string;
  orderIndex: number;
  opponentTeamId: string;
  teamMmr: number;
  opponentMmr: number;
  expected: number;
  outcome: "WIN" | "DRAW" | "LOSS";
  goals: number;
  assists: number;
  conceded: number;
  resultDelta: number;
  attackDelta: number;
  defenseDelta: number;
};

export type MmrPlayerResult = {
  userId: string;
  mmrBefore: number;
  mmrAfter: number;
  delta: number;
  resultDelta: number;
  attackDelta: number;
  defenseDelta: number;
  normalizeDelta: number;
  stakeFactor: number;
  calibrationFactor: number;
  capped: boolean;
  starsEquivalent: number;
  matches: number;
  goals: number;
  assists: number;
  won: number;
  drawn: number;
  lost: number;
  conceded: number;
  cleanSheets: number;
  perMatch: MmrMatchBreakdown[];
};

export type MmrGameDayResult = {
  /** Vazio quando a pelada nao conta (ver `skipped`). */
  players: MmrPlayerResult[];
  concededAverage: number;
  mvpUserId: string | null;
  /** Motivo de a pelada nao contar, ou null. */
  skipped: string | null;
};

export function rateGameDay(input: { players: MmrPlayer[]; matches: MmrMatch[] }): MmrGameDayResult;

export function starsEquivalent(mmr: number): number;        // 1..5 continuo
export function mmrToStars(mmr: number): number;             // 1..5 em passos de 0,5
export function starsToSeedMmr(stars: number | null): number;
export function stakeFactor(mmr: number): number;
export function calibrationFactor(gameDaysRated: number): number;

export type StarsProposal = {
  userId: string;
  mmrStart: number;
  mmrEnd: number;
  gameDays: number;
  starsBefore: number | null;
  starsAfter: number;
  changed: boolean;
  reason: "subiu" | "caiu" | "mantem" | "poucas-peladas";
};

export function proposeStars(input: {
  userId: string;
  starsBefore: number | null;
  mmrStart: number;
  mmrEnd: number;
  gameDays: number;
}): StarsProposal;

export const MMR = { /* seção 2.9 */ } as const;
```

**Pontos de atenção na implementação:**

1. **Arredondamento.** Arredonde para duas casas (`Math.round(v * 100) / 100`) em cada bloco e no delta final, como `round2` do `team-balancer`. O MMR guardado é `Float`; arredonde-o para **uma casa** ao gravar, para a ficha não mostrar `1032.4700000001`.
2. **Partidas sem resultado.** `Match.result` é anulável. Trate `null` como empate, igual a `summarizeTeam` em `team-record.ts`.
3. **Jogador em quadra pelos dois times.** O índice `@@unique([matchId, userId])` impede, mas se aparecer no dado antigo, a linha do mandante vence (igual à migration `match_lineups`).
4. **Time com menos jogadores que o outro** (substituição que não completou): a média de MMR é dos que de fato têm linha naquele time; não assuma `teamSize`.
5. **Partida sem gols** (0x0 por tempo): `B = 0`, cota 0, `Δ_ataque = 0` para todos. Não divida por zero.
6. **`Σw` igual a zero** (todos sem posição e MMR no piso): se der 0, distribua a cota igualmente entre os jogadores em quadra.
7. **Posição nula:** use o peso de `ALA` no ataque e na defesa. É a posição mediana e o `team-balancer` já trata o goleiro à parte.
8. **Normalização com denominador zero**: se ninguém jogou, `skipped` e fim.
9. **Determinismo:** a mesma entrada devolve sempre a mesma saída — é isso que a recomputação (E9) depende, e o teste precisa verificar.

**`tests/mmr.test.ts` precisa cobrir, no mínimo:**

- cada linha da tabela do cenário-base da seção 2.5 (monte o cenário e compare o total com tolerância de 0,01);
- a tabela do goleiro e a do efeito do adversário;
- os cinco exemplos de pelada inteira da seção 2.6;
- soma dos deltas da pelada ≈ 0 depois da normalização (com D7 = A);
- jogador sem linha em `MatchPlayer` não aparece no resultado;
- pelada com 1 partida devolve `skipped`;
- teto de ±60 e de ±120 em calibração;
- `mmrToStars` em cada borda de faixa, e a histerese de `proposeStars` nas duas direções;
- `starsToSeedMmr(null) === 1000`;
- determinismo: duas chamadas com a mesma entrada dão saídas idênticas.

### E2. Schema e migration

Modelos e colunas da seção 4. A migration **não faz backfill de MMR**: ela cria as tabelas vazias e a recomputação (E9) é que semeia a história, porque a semeadura é a própria fórmula rodando. Inclua os `CHECK` que o banco pode garantir, no estilo de `20260101000100_constraints`:

```sql
ALTER TABLE "PlayerRating"
  ADD CONSTRAINT "PlayerRating_mmr_range" CHECK ("mmr" >= 600 AND "mmr" <= 1600),
  ADD CONSTRAINT "PlayerRating_counts_non_negative" CHECK ("gameDaysRated" >= 0 AND "matchesRated" >= 0);

ALTER TABLE "StarsRevision"
  ADD CONSTRAINT "StarsRevision_stars_range" CHECK ("starsAfter" >= 1 AND "starsAfter" <= 5),
  ADD CONSTRAINT "StarsRevision_cycle_order" CHECK ("cycleEndAt" >= "cycleStartAt");
```

### E3. Serviço `src/services/rating.ts`

```ts
/** Monta a entrada do modulo puro a partir do banco. Usa o MMR de ANTES da pelada. */
async function loadGameDayInput(tx: Tx, gameDayId: string): Promise<{ players: MmrPlayer[]; matches: MmrMatch[] }>;

/**
 * Aplica o MMR de uma pelada. Idempotente: se ja existe RatingChange para ela,
 * devolve sem fazer nada (o unique (gameDayId, userId) e a trava real).
 */
export async function applyGameDayRatings(tx: Tx, gameDayId: string, actor: CurrentUser | null): Promise<MmrGameDayResult>;

/** Apaga RatingChange/PlayerRating e replica todas as peladas FINISHED em ordem. */
export async function recomputeAllRatings(actor: CurrentUser): Promise<{ gameDays: number; players: number }>;

/** Proposta de estrelas do ciclo (janela de 30 dias a partir da ultima revisao). */
export async function buildStarsReview(now?: Date): Promise<{ cycleStartAt: Date; cycleEndAt: Date; proposals: StarsProposalRow[] }>;

export async function applyStarsReview(userIds: string[], actor: CurrentUser): Promise<{ applied: number }>;

/** Escotilha de emergencia: superadmin corrige um MMR na mao, com motivo e auditoria. */
export async function adjustMmr(userId: string, mmr: number, reason: string, actor: CurrentUser): Promise<void>;
```

**Como `loadGameDayInput` monta os jogadores:**

1. `MatchPlayer` das partidas `FINISHED` daquela pelada → o conjunto de quem jogou (`distinct userId`);
2. para cada um, `PlayerRating`. **Não existe linha?** Cria uma com a semente: `starsToSeedMmr(PlayerProfile.stars)` (e grava `seededFromStars`). É aqui, e só aqui, que a estrela entra no MMR;
3. `PlayerProfile.position` para os pesos (nulo → `ALA`);
4. `gameDaysRated` para o multiplicador de calibração.

**Como `applyGameDayRatings` grava:**

1. se `GameDay.ratedAt` não é nulo → retorna (idempotência rápida);
2. chama `rateGameDay`;
3. `skipped` preenchido → grava `ratingSkippedReason` e `ratedAt`, audita `RATING_SKIPPED`, retorna;
4. `createMany` dos `RatingChange`;
5. `upsert` de cada `PlayerRating` (`mmr`, `peakMmr`, `lowestMmr`, `gameDaysRated + 1`, `matchesRated + matches`, `lastDelta`, `lastGameDayId`, `lastRatedAt`);
6. `GameDay.ratedAt = now`;
7. uma linha de auditoria `RATING_APPLIED`.

Tudo com o `tx` recebido, porque quem chama é `finishGameDay` dentro da transação dele.

### E4. Hook no encerramento (`src/services/gameday.ts`)

Dentro da `prisma.$transaction` que já existe em `finishGameDay`, **depois** de `gameDay.update({ status: "FINISHED" })`:

```ts
await applyGameDayRatings(tx, gameDayId, actor);
```

Nessa altura toda partida já está `FINISHED` (a partida aberta foi fechada por `finalizeMatch` logo acima) e as `SCHEDULED` já foram apagadas. Fica na mesma transação de propósito: **uma pelada nunca pode ficar `FINISHED` sem o MMR aplicado**, porque depois disso `undoMatchEvent` recusa qualquer correção e não haveria como reconstruir o estado anterior.

Se o cálculo lançar, a transação inteira volta e o encerramento falha com a mensagem do erro. Isso é intencional: é melhor o organizador tentar de novo do que ficar com uma pelada encerrada e sem MMR. A recomputação (E9) é a rede de segurança para o caso de algo escapar.

### E5. Ranking

`RankingRow` ganha:

```ts
mmr: number | null;
mmrStars: number | null;      // mmrToStars(mmr)
mmrDelta: number | null;      // movimento da ultima pelada
mmrPeak: number | null;
ratedGameDays: number;
calibrating: boolean;         // ratedGameDays < 3
```

`buildRanking` passa a buscar também `PlayerRating` (uma consulta a mais no `Promise.all`). Em `useRankingTable`, uma categoria nova **em primeiro lugar e como padrão**:

```ts
{
  key: "mmr",
  label: "Geral",
  icon: TrendingUp,
  format: (row) => (row.mmr === null ? "—" : formatMmr(row.mmr)),
  secondary: (row) => `${row.mmrStars?.toFixed(1).replace(".", ",")}★ · ${row.ratedGameDays} peladas`,
  sort: (rows) => ...  // mmr desc, sem mmr no fim
}
```

`setCategoryKey` começa em `"mmr"`. Na `RankingTable`, quem está em calibração sai da lista principal e vai para um bloco "Em calibração" abaixo, com o aviso "Faltam N peladas para entrar no ranking". O movimento da última pelada vai ao lado do número, em `pitch` quando positivo e `rose` quando negativo (`formatMmrDelta` devolve `"+12"` / `"−8"` com o sinal correto).

### E6. Ficha do jogador e estatísticas da pelada

**`GET /api/players/[id]`** devolve, além do que já devolve:

```ts
rating: {
  mmr: number | null;
  stars: number | null;        // mmrToStars
  peak: number | null;
  gameDays: number;
  calibrating: boolean;
  history: {                   // ultimas 5 RatingChange, mais recente primeiro
    gameDayId: string;
    gameDayTitle: string;
    date: string;
    delta: number;
    mmrAfter: number;
    resultDelta: number;
    attackDelta: number;
    defenseDelta: number;
    normalizeDelta: number;
    goals: number;
    assists: number;
    matches: number;
  }[];
}
```

No modal (`PlayerModalProvider`), entre as estrelas e a grade de números: o MMR grande, o pico abaixo e as últimas cinco peladas em linhas compactas ("Pelada de quinta · 12/10 · +18 · 2G 1A"). Tocar numa linha abre a decomposição (resultado/ataque/defesa/ajuste) daquela pelada — é o que torna o número defensável quando alguém reclamar.

**`buildGameDayStats`** ganha `mmrDelta`, `mmrAfter` e `mvp` por jogador (lendo `RatingChange` daquela pelada). A página `/game-days/[id]/stats` passa a mostrar o delta à direita de cada linha e um selo de **MVP da pelada** (maior delta) ao lado do nome, do mesmo jeito que o `Flame` do artilheiro. A página é pública: mostre o número e o delta, não a decomposição.

### E7. Sorteio

> **Revisão de 23/10:** desfeito. O sorteio volta ao conteúdo da `main` (D20, etapa R1 de 0.7).

`src/lib/team-balancer.ts`:

```ts
export type BalancerPlayer = {
  userId: string;
  name: string;
  stars: number | null;
  mmr: number | null;          // novo
  ratedGameDays: number;       // novo
  heightCm: number | null;
  weightKg: number | null;
  position: BalancerPosition | null;
};
```

Em `ratePlayers`, a nota passa a sair da cadeia da seção 2.8 (MMR com ≥1 pelada → estrela → mediana), e `RatedPlayer` ganha `mmrUsed: number | null` para o resumo poder mostrar o MMR médio. `computeStrength` **não muda de assinatura** — continua recebendo uma nota de 1 a 5 — então os testes existentes de `computeStrength` continuam valendo. Os pesos viram `0,9 / 0,07 / 0,03` (D12), o que **vai** mudar valores em `tests/team-balancer.test.ts`: ajuste as asserções que comparam números absolutos, mantendo as que comparam relações ("cresce com estrelas", "satura fora da faixa").

`loadPool` em `src/services/teams.ts` inclui `rating: { select: { mmr: true, gameDaysRated: true } }` no `include` do usuário e repassa. `drawTeams` e `setTeamsManually` gravam `Team.averageMmr` (média do `mmrUsed` dos jogadores do time, nula se nenhum tiver MMR) e o `DrawSummary` ganha `averageMmr` por time. `TeamBuilder` mostra o MMR médio sob o nome do time.

### E8. Revisão de estrelas

> **Revisão de 23/10:** desfeito. A aba Revisão e tudo o que a sustenta saem (D21, etapa R2 de 0.7); a aba Avaliar fica como em D22.

`/players` ganha duas abas: **Avaliar** (o `PlayerEvaluation` de hoje, com o MMR mostrado ao lado da estrela, em cinza, e um aviso quando a estrela estiver mais de uma faixa longe do MMR) e **Revisão**.

`GET /api/players/stars-review` devolve a janela do ciclo e as propostas; `POST` recebe `{ userIds: string[] }` e aplica. A janela começa na `StarsRevision.createdAt` mais recente (ou na primeira pelada contabilizada, se nunca houve revisão) e termina agora. `mmrStart` de cada jogador é o `mmrBefore` do primeiro `RatingChange` dentro da janela; `mmrEnd` é o `mmr` atual.

`StarsReview.tsx` + `useStarsReview.ts`: cabeçalho com o período e quantos dias desde a última revisão (em `amber` se passou de 30); lista com os jogadores que mudariam, cada linha com nome, `1.040 → 1.118`, `3,5★ → 4,0★`, as peladas da janela e um checkbox marcado; um bloco recolhido "Sem mudança (N)"; e o botão "Aplicar 6 revisões". Aplicar grava `PlayerProfile.stars` + `starsUpdatedAt`, cria `StarsRevision` e audita `STARS_REVISED`.

### E9. Recomputar

`recomputeAllRatings` apaga `RatingChange` e `PlayerRating`, zera `GameDay.ratedAt` e `ratingSkippedReason`, e replica as peladas `FINISHED` em ordem de `finishedAt ?? scheduledAt`, chamando `applyGameDayRatings` para cada uma. Numa transação só, com `timeout` folgado: com uma pelada por semana e 20 jogadores, mil peladas ainda caberiam.

Dois caminhos para a mesma função:

- **`npm run mmr:recompute`** (`scripts/recompute-mmr.ts`, no estilo de `scripts/purge-tokens.ts`): é como você vai rodar a primeira vez, para semear o histórico que já existe em produção, e depois de cada ajuste de constante. Imprime pelada por pelada e o MMR final de cada jogador.
- **`POST /api/admin/rating/recompute`** (`requireSuperadmin`): o botão em `/admin/system`, para quando não houver terminal à mão. Audita `RATING_RECOMPUTED` com a contagem.

E `PATCH /api/players/[id]/mmr` (`requireSuperadmin`, corpo `{ mmr, reason }`) para corrigir um caso isolado sem recomputar o mundo. Audita `RATING_ADJUSTED` com o antes, o depois e o motivo. **Importante:** um ajuste manual é apagado pela próxima recomputação completa — deixe isso escrito na tela.

---

## 6. Cenários BDD

Escritos para as opções recomendadas. Se o Gabriel marcar outra, ajuste os cenários afetados e registre no relatório.

> **Revisão de 23/10:** vários cenários abaixo deixaram de valer ou foram substituídos. A lista do que vale está em 0.8, junto com os cenários novos.

```gherkin
# language: pt
Funcionalidade: MMR, ranking geral e sorteio pelo MMR
  Como organizador e como jogador
  Quero um número único que meça cada jogador e equilibre os times
  Para que o ranking faça sentido e o sorteio não dependa de palpite

  Contexto:
    Dado que a pelada tem 20 jogadores inscritos, times de 5, 2 gols para vencer
    E "Léo" é pivô com MMR 1000 e 8 peladas contadas
    E "Rafa" é goleiro com MMR 1100 e 10 peladas contadas
    E "Duda" é fixo com MMR 930 e 6 peladas contadas
    E "Novato" nunca jogou e recebeu 3,5 estrelas na votação

  Cenário: Encerrar a pelada aplica o MMR de quem jogou
    Dado que a pelada está ao vivo com 8 partidas encerradas
    Quando toco em "Encerrar pelada" e confirmo
    Então a pelada fica "Encerrada"
    E cada jogador com linha na escalação de alguma partida tem uma linha de MMR daquela pelada
    E a soma de todos os movimentos de MMR da pelada é zero, com tolerância de 0,1
    E vejo em "/admin/audit" uma linha "MMR da pelada aplicado"

  Cenário: Reserva que não entrou não tem o MMR alterado
    Dado que "Zeca" ficou de reserva e não entrou em nenhuma partida
    Quando a pelada é encerrada
    Então o MMR de "Zeca" é o mesmo de antes
    E "Zeca" não tem linha de MMR nesta pelada
    E a contagem de peladas de "Zeca" não aumenta

  Cenário: Ganhar de um time mais forte rende mais
    Dado que o time de "Léo" tem MMR médio 980 e o adversário 1130
    E as duas partidas terminaram 2x1 para o time de "Léo", com um gol dele em cada
    Quando a pelada é encerrada
    Então o bloco de resultado de "Léo" em cada uma dessas partidas é maior que +7,0
    E a ficha dele mostra essas duas partidas no histórico

  Cenário: Gol em derrota reduz o prejuízo
    Dado que o time de "Léo" perdeu 1x2 e ele fez o gol
    E o time de "Duda" perdeu 1x2 sem ele participar do gol
    Quando a pelada é encerrada
    Então o movimento de "Léo" naquela partida é maior que o de "Duda"
    E os dois são negativos

  Cenário: Goleiro que não toma gol sobe
    Dado que "Rafa" jogou 6 partidas, ganhou 5 e não sofreu gol em 3
    E "Rafa" não fez gol nem deu assistência
    Quando a pelada é encerrada
    Então o MMR de "Rafa" sobe
    E o bloco de defesa dele é o maior dos três blocos
    E no ranking "Geral" ele está acima de jogadores que fizeram gols e perderam

  Cenário: Jogador de 5 estrelas perde mais na mesma noite
    Dado que "Léo" está com MMR 1200 e "Duda" com MMR 900
    E os dois jogaram 5 partidas, perderam 4 e fizeram 1 gol cada, com o mesmo saldo de gols sofridos
    Quando a pelada é encerrada
    Então a queda de "Léo" é maior que a de "Duda" em pelo menos 40%

  Cenário: Teto por pelada
    Dado que "Léo" fez 12 gols, ganhou as 8 partidas e o time não sofreu nenhum gol
    Quando a pelada é encerrada
    Então o movimento dele é exatamente +60
    E a linha de MMR dessa pelada está marcada como limitada pelo teto

  Cenário: Jogador novo entra com a semente da votação e calibra mais rápido
    Dado que "Novato" nunca jogou e tem 3,5 estrelas
    Quando a pelada é encerrada e ele jogou 4 partidas
    Então o MMR dele antes da pelada era 1038
    E o movimento dele foi o dobro do que seria com o multiplicador normal
    E ele aparece em "Em calibração" no ranking, não na lista principal
    E vejo "Faltam 2 peladas para entrar no ranking"

  Cenário: Pelada com uma partida só não conta para ninguém
    Dado que a pelada teve só 1 partida encerrada
    Quando toco em "Encerrar pelada" e confirmo
    Então nenhum MMR muda
    E a pelada fica marcada como não contabilizada
    E vejo em "/admin/audit" uma linha "MMR da pelada não aplicado"

  Cenário: Encerrar duas vezes não duplica
    Dado que a pelada já foi encerrada e o MMR aplicado
    Quando chamo "POST /api/game-days/{id}/finish" de novo
    Então recebo 409 com "Esta pelada já foi encerrada."
    E cada jogador continua com exatamente uma linha de MMR nesta pelada
    E o MMR de todos é o mesmo

  Cenário: Ranking geral pelo MMR
    Dado que a pelada foi encerrada
    Quando abro "/ranking"
    Então a aba "Geral" já vem selecionada
    E a lista está ordenada pelo MMR, do maior para o menor
    E cada linha mostra o MMR, as estrelas equivalentes e as peladas contadas
    E ao lado do MMR vejo o movimento da última pelada, verde para cima e vermelho para baixo
    Quando toco em "Artilharia"
    Então vejo o ranking de gols como antes

  Cenário: A ficha do jogador explica o movimento
    Dado que "Léo" subiu 18 pontos na última pelada
    Quando toco no nome dele em qualquer lugar do site
    Então vejo o MMR atual, o pico e as últimas 5 peladas
    E a linha da última pelada mostra "+18"
    Quando toco nessa linha
    Então vejo a decomposição: resultado, ataque, defesa e ajuste da pelada
    E a soma das quatro partes, multiplicada pelo fator de aposta, dá +18

  Cenário: Estatísticas da pelada mostram o movimento e o MVP
    Dado que a pelada foi encerrada
    Quando abro "/game-days/{id}/stats" sem estar logado
    Então cada jogador aparece com o movimento de MMR daquela pelada
    E quem teve o maior movimento tem o selo de MVP da pelada
    E não vejo a decomposição por bloco

  Cenário: O sorteio usa o MMR
    Dado que "Léo" está com MMR 1200 e tem 8 peladas contadas
    E a estrela digitada dele ainda é 3,0
    Quando sorteio os times de uma pelada nova
    Então a força de "Léo" no sorteio corresponde a 5 estrelas, não a 3
    E o resumo do sorteio mostra o MMR médio de cada time
    E a diferença entre o MMR médio do time mais forte e do mais fraco é menor que 40

  Cenário: Quem não tem MMR entra pela estrela
    Dado que "Novato" tem 3,5 estrelas e nenhuma pelada contada
    Quando sorteio os times
    Então ele entra no sorteio com a força de 3,5 estrelas
    E quem não tem estrela nem MMR entra com a mediana do grupo, como antes

  Cenário: Revisão de estrelas propõe as mudanças
    Dado que faz 32 dias da última revisão
    E "Léo" saiu de 1.040 para 1.118 em 4 peladas
    Quando abro "/players" e toco na aba "Revisão"
    Então vejo o aviso de que o ciclo venceu
    E vejo "Léo · 1.040 → 1.118 · 3,5★ → 4,0★ · 4 peladas" marcado
    E quem jogou menos de 2 peladas na janela não aparece como mudança
    Quando toco em "Aplicar"
    Então a estrela de "Léo" em "/players" passa a ser 4,0
    E vejo em "/admin/audit" uma linha "Estrelas revisadas pelo ciclo"

  Cenário: A histerese segura o jogador na faixa
    Dado que "Duda" tem 2,5 estrelas e o MMR dele caiu para 920
    Quando abro a aba "Revisão"
    Então "Duda" aparece em "Sem mudança", porque faltam 15 pontos para a faixa de baixo
    Quando o MMR dele cai para 905
    Então a revisão passa a propor 2,0★ para ele

  Cenário: No máximo meia estrela por ciclo
    Dado que "Léo" tem 3,0 estrelas e o MMR dele saltou de 1.000 para 1.190
    Quando aplico a revisão
    Então a estrela dele fica 3,5, não 5,0
    E no ciclo seguinte, mantido o MMR, a proposta é 4,0

  Cenário: Recomputar tudo dá exatamente o mesmo resultado
    Dado que 5 peladas já foram encerradas e contabilizadas
    E anotei o MMR de todos
    Quando rodo "npm run mmr:recompute"
    Então o MMR de cada jogador é idêntico ao anotado
    E o número de linhas de MMR é o mesmo

  Cenário: Ajuste manual pelo superadmin
    Dado que estou logado como superadmin
    Quando chamo "PATCH /api/players/{id}/mmr" com 1.050 e o motivo "erro de registro na pelada de 09/10"
    Então o MMR do jogador passa a 1.050
    E vejo em "/admin/audit" "MMR ajustado na mão" com o antes, o depois e o motivo

  Cenário: Jogador comum não mexe em MMR
    Dado que estou logado como jogador (USER)
    Quando chamo "GET /api/players/stars-review"
    Então recebo 403
    Quando chamo "POST /api/players/stars-review"
    Então recebo 403
    Quando chamo "PATCH /api/players/{id}/mmr"
    Então recebo 403
    Quando chamo "POST /api/admin/rating/recompute"
    Então recebo 403
    Quando abro "/players"
    Então sou redirecionado para "/"
    Mas quando abro "/ranking"
    Então vejo o MMR de todos, inclusive o meu

  Cenário: Organizador não recomputa o mundo
    Dado que estou logado como organizador (ADMIN)
    Quando chamo "POST /api/admin/rating/recompute"
    Então recebo 403
    Mas quando abro a aba "Revisão" em "/players"
    Então vejo a proposta e posso aplicar
```

---

## 7. Ordem de execução e commits

Trabalhe numa branch nova a partir do `main` atualizado: `feat/mmr-e-ranking`.

| # | Etapa | Commit sugerido |
| --- | --- | --- |
| 1 | E1 — módulo puro e testes | `feat(rating): formula de mmr` + `test(rating): formula de mmr` |
| 2 | E2 — schema e migration | `feat(rating): modelo de dados do mmr` |
| 3 | E3 e E4 — serviço e aplicação no encerramento | `feat(rating): aplicar mmr ao encerrar a pelada` |
| 4 | E9 (primeira parte) — script de recomputação | `feat(rating): recomputar o mmr pelo historico` |
| 5 | E5 — ranking geral | `feat(rating): ranking geral por mmr` |
| 6 | E6 — ficha e estatísticas da pelada | `feat(rating): mmr na ficha e na pelada` |
| 7 | E7 — sorteio | `feat(rating): sorteio pelo mmr` |
| 8 | E8 — revisão de estrelas | `feat(rating): revisao de estrelas por ciclo` |
| 9 | E9 (resto) — rota de recomputação e ajuste manual | `feat(rating): ajuste manual e recomputacao pelo painel` |

A etapa 4 vem antes da interface de propósito: **rode a recomputação sobre o banco de desenvolvimento assim que o cálculo existir** e olhe os números antes de construir tela em cima deles. Se as constantes estiverem erradas, é agora que dá para ver, e o custo de mudar é um `npm run mmr:recompute`.

Commits pequenos, mensagens em português sem acentos no estilo do histórico. **Não faça push nem abra PR**; o Gabriel revisa antes. **Não commite este plano** nem nada fora do escopo; use `git add` com caminhos explícitos.

---

## 8. Verificação

Ao final de cada etapa:

1. `npm run typecheck` sem erros.
2. `npm test` passando, incluindo `tests/mmr.test.ts` e `tests/team-balancer.test.ts` (que vai precisar de ajuste nos números absolutos por causa de D12).
3. `npx prisma migrate dev` aplicando a migration limpa, e `npx prisma migrate deploy` num banco zerado também.
4. No navegador, percorra os cenários BDD. Teste em largura de celular (375px). Screenshots dos estados principais em `docs/verificacoes/mmr/` (`ranking-geral.png`, `ranking-calibracao.png`, `ficha-com-mmr.png`, `ficha-decomposicao.png`, `stats-pelada-delta.png`, `revisao-estrelas.png`, `sorteio-mmr-medio.png`).

**Verificação específica da fórmula** (a parte que mais importa):

5. Monte uma planilha ou um script `tsx` de conferência que rode `rateGameDay` sobre os cenários da seção 2.5 e compare com a tabela deste documento, valor por valor. Qualquer diferença acima de 0,01 é bug de implementação ou erro deste documento — nos dois casos, **pare e avise o Gabriel**, não "conserte" a constante.
6. Rode `npm run mmr:recompute` duas vezes seguidas e confirme que o MMR final é idêntico.
7. Depois de recomputar o histórico do piloto, olhe a distribuição: a média deve ficar perto de 1000, o maior e o menor dentro de 850–1150, e nenhum jogador em 600 ou 1600. Se a distribuição estiver achatada (todos entre 980 e 1020), as constantes `K_*` estão baixas para a escala real — **relate, não mude por conta própria**.

Ambiente local (Windows), coisas que já custaram tempo:

> **Revisão de 23/10:** as notas de portas e de `.env.local` abaixo estão desatualizadas; as atuais estão em 0.9.

- O container `voacraque-app-dev` costuma já estar servindo o projeto em `localhost:3000` com hot-reload e o banco `voacraque-db-dev` na porta 5433. Nesse caso **não** rode `npm run dev` nem `preview_start` com nome (colide na 3000): abra o navegador com `preview_start` passando a `url` `http://localhost:3000`.
- O Postgres nativo do Windows ocupa a 5432. O `.env.local` (fora do git) já aponta `DATABASE_URL` para a 5433 e `MAIL_DRIVER=console`. Scripts `tsx` só leem o `.env`: rode com `(set -a; source .env.local; set +a; npx tsx ...)`. Se o Docker Desktop estiver fechado (`docker ps` falha), avise o Gabriel em vez de mexer no Postgres nativo.
- Login de organizador de teste: `adminteste` / `adminteste` (de `prisma/seed-pelada-teste.ts`); jogadores `jogadorteste1`..`19` com a senha do seed. Não existe superadmin nos seeds de teste: para os cenários de superadmin, promova um usuário pelo banco e desfaça depois.
- **Antes de qualquer teste que encerre pelada, faça backup**: `docker exec voacraque-db-dev pg_dump -U voacraque -d voacraque --clean --if-exists` para um arquivo temporário. Encerrar pelada agora é irreversível **e** mexe no MMR de 20 jogadores. Não restaure o dump inteiro (reverteria os tokens de sessão do navegador); restaure só as tabelas afetadas.
- O painel do navegador embutido pode ficar oculto e a página não hidrata até um `screenshot`. Cliques por coordenada no viewport de 375px podem cair no lugar errado: para testar lógica, clique pelo DOM e confira com `document.elementFromPoint`.
- Para gerar uma pelada inteira rápido, use o seed de teste e registre gols pelo painel ao vivo; com `goalsToWin = 2` cada partida sai em dois toques.

---

## 9. Riscos e limitações conhecidas

Coisas que eu sei que este sistema **não** resolve. Estão aqui para você decidir com os olhos abertos, não para serem consertadas neste plano.

1. **O sistema só mede o que ele registra.** Gol, assistência, resultado e gol sofrido. O fixo que anula o pivô adversário a noite inteira aparece só indiretamente, pelo bloco de defesa, que é um rateio grosseiro. O bloco de defesa e os pesos por posição reduzem o viés, mas não o eliminam: **este ranking favorece quem participa dos gols**. A solução de verdade é registrar mais eventos (desarme, finalização defendida, gol contra), o que é um plano próprio e mexe no painel ao vivo.
2. **Amostra pequena.** Com 20 jogadores que jogam juntos toda semana, o MMR mede em parte "com quem eu caí no sorteio". O Elo por partida compensa isso em parte (ganhar de time forte vale mais), mas **antes de umas 10 peladas o ranking não deve ser levado a sério** — é por isso que existe a calibração e o mínimo de 3 peladas.
3. **Normalização acopla os jogadores.** Com D7 = A, o seu delta depende um pouco do que os outros fizeram; numa noite em que todos jogaram bem, quem jogou só razoavelmente cai. Isso é correto para um ranking (é relativo por natureza) mas vai gerar a pergunta "por que eu caí se eu joguei bem?". A resposta está na ficha, na linha "ajuste da pelada" — e é por isso que ela não pode ser escondida.
> **Revisão de 23/10:** os riscos 4 e 5 deixaram de existir (não há mais conversão entre estrela e MMR nem revisão de estrelas). Os riscos novos estão em 0.10.

4. **A estrela e o MMR podem divergir por até 30 dias.** Entre revisões, o jogador pode estar com 3★ na vitrine e MMR de 4★. O sorteio usa o MMR (certo), a vitrine mostra a estrela (defasada). A tela de avaliação avisa quando a divergência passa de uma faixa.
5. **Crescimento perpétuo é impossível.** Se você escolher D9 = B (a meta de evolução), saiba que com a soma travada em zero o topo da tabela não consegue crescer coletivamente: ao longo dos meses, os 5★ migram para 4,5★ mesmo jogando bem. É o motivo de A ser a recomendação.
6. **Um número que cai desmotiva.** É o risco social, não técnico, e é o maior deles. Mitigações já embutidas: a estrela em destaque e o número em segundo plano; piso de 600 que nunca é alcançado; sem decaimento por ausência; movimento mostrado por pelada, não por partida; e nenhuma notificação de queda. Se mesmo assim pegar mal no grupo, D11 = B (esconder o número) é uma saída de uma linha de código.
7. **Goleiro depende da posição estar certa no perfil.** O peso de defesa 1,0 sai de `PlayerProfile.position == GOALKEEPER`. Quem está cadastrado como ala e joga no gol vai ser avaliado como ala. Vale uma passada na lista de `/players` antes de ligar o sistema.
8. **Substituição no meio da partida não é proporcional ao tempo.** Quem entrou no último minuto leva a partida inteira (resultado, cota de ataque e gols sofridos), porque é assim que `MatchPlayer` e as estatísticas de hoje funcionam. `MatchSubstitution.elapsedMs` existe e permitiria ponderar por tempo em quadra; não entra agora porque complicaria a fórmula bem antes de haver dado suficiente para saber se vale.
9. **O ajuste manual é apagado pela recomputação.** Está escrito na tela, mas vai acontecer com alguém.

---

## 10. Fora do escopo

Anote no relatório se achar que algum destes merece uma tarefa própria, mas **não implemente**:

- **Votação de estrelas dentro do app** (D16 = B).
- **Eventos novos de partida** (desarme, finalização, gol contra, cartão) e MMR ponderado por tempo em quadra.
- **MMR por posição** ou rankings separados por posição.
- **Temporadas com reset** (D14 = B).
- **MMR no painel ao vivo** (mostrar o movimento provisório durante a pelada). Tentador, mas exigiria recalcular a cada gol e abriria a porta para discussão em quadra.
- **Notificação por e-mail** do movimento da pelada.
- **Gráfico de evolução** do MMR na ficha. O histórico das 5 últimas peladas já basta por agora; gráfico pede biblioteca nova.
- **Reabrir pelada encerrada.** Hoje é impossível de propósito, e é essa impossibilidade que deixa o MMR ser definitivo. Se algum dia alguém quiser isso, a reabertura **precisa** reverter `RatingChange` e `PlayerRating`, e isso é um plano próprio.
- **Mexer no algoritmo do `team-balancer`** além da origem da nota: as faixas, as trocas de pares e o `SPREAD_TOLERANCE` continuam como estão.
- **Apagar ou mudar as quatro categorias atuais do ranking.** A aba "Geral" entra como primeira; artilharia, assistências, aproveitamento e presença continuam exatamente como estão.

---

## 11. Relatório final

Ao terminar, entregue ao Gabriel:

1. Quais decisões da seção 3 foram seguidas (e, se alguma não pôde ser, por quê).
2. Lista de commits.
3. **A conferência numérica:** a tabela da seção 2.5 ao lado dos valores que a implementação produziu, e qualquer divergência com o motivo.
4. **A distribuição real** depois de recomputar o histórico do piloto: média, mediana, maior, menor, e quantos jogadores em cada faixa de estrela. É o que vai dizer se as constantes servem para esta pelada.
5. Cenários BDD verificados no navegador, com os screenshots, e qualquer cenário que não passou, com o motivo.
6. Decisões de implementação tomadas por conta própria.
7. Limitações encontradas que não estavam na seção 9.
8. Sugestões de próximas tarefas.
