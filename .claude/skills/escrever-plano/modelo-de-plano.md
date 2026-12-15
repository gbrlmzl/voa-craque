# Modelo de plano

Esqueleto de `docs/planos/plano-<assunto>.md`. Siga a ordem; seção que não se aplica fica no plano
com "não se aplica" e o porquê.

## Cabeçalho

Todo plano abre com o título, os dois blocos abaixo e um sumário:

~~~markdown
# Plano: <funcionalidade>

> **Para o desenvolvedor:** leia a seção [Decisões](#5-decisões). As opções recomendadas já vêm marcadas com `[x]`. Para escolher outra, mova o `x`. Se quiser algo diferente de todas, escreva embaixo da decisão. Os cenários BDD mostram como a funcionalidade vai se comportar na prática; se algum não bater com o que você imaginou, corrija o cenário, porque ele vira o critério de aceite.
>
> **Para quem executa:** este documento é a especificação. Siga as opções marcadas com `[x]` na seção 5. Os cenários BDD e o plano de testes são critérios de aceite: cada um precisa ser verdadeiro ao final. Se o código contradisser alguma premissa daqui, pare e pergunte antes de seguir por outro caminho. Detalhes de implementação que o documento não cobre, decida, siga e registre no relatório final.

---
~~~

## Seções

1. **Contexto, problema e como o sistema funciona hoje:** as premissas confirmadas no código, em tabela "Tema / Onde / O que acontece".
2. **Pesquisa: como o mercado resolve:** tabela de abordagens, a escolha e o porquê; ou "não se aplica" e por quê.
3. **Bibliotecas e documentação consultada:** pacote, versão instalada e link.
4. **Dependências novas:** o pedido completo de cada uma, ou "nenhuma".
5. **Decisões:** `D1`, `D2`, ... com a recomendada já marcada `[x]` e o porquê de cada opção.
6. **O fluxo:** passo a passo, do ponto de vista de quem usa.
7. **Modelo de dados e migration:** o que muda no schema e como os dados atuais migram.
8. **Implementação:** arquivos e passos.
9. **Cenários BDD:** Dado / Quando / Então, em português.
10. **Plano de testes:** a tabela e as regras do passo 7 da skill (exemplo abaixo).
11. **Ordem de execução e commits:** etapas e mensagens de commit.
12. **Verificação no navegador:** o que percorrer e que screenshots tirar, em 375px.
13. **Riscos e conversa com outros planos:** o que pode dar errado e o que se cruza.
14. **Fora do escopo:** o que não será feito.
15. **Relatório final:** o que entregar; o formato está na skill `/executar-plano`.
16. **Fontes:** links do que foi consultado.

## Exemplo de tabela do plano de testes

Casos da substituição, que já existe no app. Os números de cenário e decisão são ilustrativos.

| Camada | Arquivo | Caso (`it`) | Cenário / decisão | Regra que protege |
| --- | --- | --- | --- | --- |
| Unitário | `tests/unit/substitution.test.ts` (`evaluateSubstitution`) | "Caio, do time E, entra no lugar de Bruno, do time C" | Cenário 1 | jogador de outro time entra só nesta partida |
| Integração | `tests/integration/api/substitutions.test.ts` | "partida encerrada: 409; so organizador: 403; corpo incompleto: 422" | Cenário 2 | jogador sem permissão não substitui (403) |
| Integração | `tests/integration/api/substitutions.test.ts` | "partida encerrada: 409; so organizador: 403; corpo incompleto: 422" | Cenário 3 | partida encerrada não aceita troca (409) |
| Componente | `cypress/component/SubstitutionModal.cy.tsx` | "escolher quem sai, quem entra e confirmar entrega a selecao" | Cenário 1 / D2 | o modal só entrega o que foi escolhido |
| E2E | `cypress/e2e/ao-vivo.cy.ts` | "substituicao: quem sai, quem entra da fila e confirmar" | Cenário 1 | a jornada do organizador funciona no app |
