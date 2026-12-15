---
paths:
  - "tests/**"
  - "cypress/**"
---

# Ao escrever ou mudar um teste

Completa "Testes honestos" do CLAUDE.md. O porquê e exemplos de errado/certo estão em
docs/guias/guia-de-testes.md, seção "Testes honestos". A estrutura de testes válida é a desse guia:
planos antigos citam `vitest` e `tests/*.test.ts`, que não existem mais.

## Proibido para fazer um teste passar

- Trocar o valor esperado pelo obtido, ou recalcular o esperado com a própria função do app.
- Trocar asserção exata por `toBeTruthy`, `toBeDefined`, `expect.anything()`, `toContain` ou
  comparação de faixa quando o valor é conhecido.
- Apagar asserção, caso ou arquivo.
- `.only` e `.skip` (o lint barra; a exceção é o bug fora do escopo, abaixo).
- `try/catch` que engole o erro.
- Mockar o módulo testado. Mocke só a fronteira (rede, relógio, `next/headers`).
- Aumentar timeout, `retries` ou `cy.wait(ms)` para esconder instabilidade: ache a causa.
- Ajustar fábrica ou cenário só para o caso dar certo.

Mudar uma expectativa exige uma regra do plano que mostre que ela estava errada, e vai para o
relatório: antes, depois e a regra.

## Cobertura mínima de uma regra

Caso positivo e caso negativo. Negativos que se aplicam: permissão (visitante, jogador,
organizador, superadmin), entrada inválida no zod, estado errado (pelada encerrada, partida já
iniciada), concorrência (operação com `withLock`), limites (0, 1, máximo, máximo + 1). Toda rota
ou página nova tem o teste do acesso negado.

## Bug fora do escopo

1. Registre em `docs/verificacoes/testes/relatorio.md`, seção "Bugs e lacunas encontrados pelos testes".
2. Jest: `it.failing` (o CI fica verde enquanto o bug existe e o teste falha quando ele for corrigido).
   Cypress: `it.skip` precedido de
   `// eslint-disable-next-line no-restricted-properties -- BUG: docs/verificacoes/testes/relatorio.md, <item>`.
3. Comentário acima do teste dizendo o bug e apontando o registro, como em
   `tests/integration/api/players.test.ts`.
4. Cite no relatório final.

## Armadilhas

- `tests/setup/env.ts` zera S3, SMTP e Google.
- Jest: o Prisma 7 precisa do `moduleNameMapper` `.mjs` -> `.js`; o jsdom não tem
  `fetch`/`Response`; `next/headers` e `after()` são mockados em `tests/setup/next-mocks.ts`.
- No Jest, `startLiveGameDay({ players })` (`tests/helpers/factories.ts`) monta times de 4, com 12
  jogadores por padrão e no máximo 5 times: 12 -> 3 times (1 na fila), 13 -> 3 times e 1 reserva,
  15 -> 3 times e 3 reservas, 16 -> 4 times (2 na fila), 18 -> 4 times (2 na fila) e 2 reservas.
- O E2E não usa esse helper: a pelada ao vivo vem de `aoVivo()` em `cypress/tasks/cenarios.ts`,
  com 12 jogadores em 3 times de 4.
- `cy.screenshot` em component test headless dá timeout: use `--headed` (spec temporário em
  `cypress/component/`, apagado depois).
- Bugs conhecidos que os testes encontraram e ainda não foram corrigidos estão em
  `docs/verificacoes/testes/relatorio.md`.
