---
name: executar-plano
description: Executa um plano de docs/planos/plano-*.md do Voa Craque, seguindo as decisões marcadas com [x], os cenários BDD e o plano de testes, até o relatório final.
argument-hint: "[docs/planos/plano-....md]"
disable-model-invocation: true
model: sonnet
effort: high
hooks:
  Stop:
    - hooks:
        - type: command
          command: '"${CLAUDE_PROJECT_DIR}"/.claude/hooks/exige-revisao-dos-testes.sh'
---

# Executar um plano

O plano é a especificação. Leia-o inteiro antes da primeira edição.

1. **Decisões.** Liste cada decisão com a opção marcada: `grep -n '\[x\]' <plano>`. Leia também o
   texto embaixo de cada decisão: o desenvolvedor às vezes escreve uma opção nova ali. Construa a partir
   dessa lista, nunca do "(recomendado)".
2. **Premissas.** Confira no código as premissas do plano. Se alguma não vale mais, pare e pergunte.
   Para localizar código em muitos arquivos, use o subagente `leitor-de-codigo` (Haiku).
3. **Branch e commits** como manda a seção Git do CLAUDE.md, na ordem e com as mensagens do plano.
   O plano vai num commit `docs(...)` próprio.
4. **Testes a partir da especificação.** Cada linha do plano de testes vira um teste com a
   expectativa tirada do cenário ou da regra. Bug: teste de regressão primeiro, rodado falhando.
5. **Documentação da versão instalada** antes de cada API de biblioteca (ordem no CLAUDE.md).
6. **Detalhes que o plano não cobre:** decida, siga e anote para o relatório.
7. **Verificação no navegador:** percorra os cenários em 375px e salve screenshots dos estados
   principais em `docs/verificacoes/<assunto>/`.
8. **Revisão independente:** chame o subagente `revisor-de-testes` passando o caminho do plano e
   a saída de `.claude/hooks/estado-dos-testes.sh --diff` (o diff de `tests/` e `cypress/` contra
   a `origin/main`, com o que não foi commitado e os arquivos novos). Corrija cada achado ou
   justifique no relatório. Se corrigir um teste, chame o revisor de novo. Enquanto houver teste
   alterado sem revisão, o hook `Stop` desta skill não deixa o turno acabar.
9. **Confira de novo** a lista do passo 1 e o checklist "Antes de dar por concluído" do CLAUDE.md.
10. **Relatório final**, nesta ordem:
    1. decisões seguidas (D1, D2, ... com a opção `[x]`) e as que não puderam ser;
    2. commits;
    3. cenários BDD verificados, com screenshots, e os que falharam, com motivo;
    4. plano de testes linha a linha: passou, mudou (e por quê) ou não foi feito (e por quê);
    5. testes alterados: antes, depois e a regra do plano que justifica;
    6. comandos de verificação rodados, com o resumo da saída (quantos testes, quantos passaram);
    7. achados do revisor e o que foi feito com cada um;
    8. fontes consultadas (padrões e documentação, com versão);
    9. decisões tomadas por conta própria;
    10. bugs fora do escopo registrados e limitações conhecidas;
    11. sugestões de próximas tarefas.
