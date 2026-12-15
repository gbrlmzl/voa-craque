---
name: escrever-plano
description: Escreve o plano de uma funcionalidade do Voa Craque em docs/planos/plano-*.md, com pesquisa de mercado, documentação consultada, decisões com [x], cenários BDD e plano de testes. Use quando o desenvolvedor pedir um plano, uma especificação ou como faríamos uma funcionalidade.
argument-hint: "[funcionalidade]"
model: opus
effort: high
---

# Escrever um plano

O plano é a especificação que outra sessão vai executar sem esta conversa. Escreva-o para quem não
viu nada daqui. Não implemente nada nesta skill.

1. **Entender.** Leia o código da área e confirme cada premissa (o que existe, onde, como
   funciona). Elas vão para a tabela "Tema / Onde / O que acontece" do plano. Para varrer muitos
   arquivos, chame o subagente `leitor-de-codigo` (Haiku) e leia você mesmo os trechos que ele
   apontar antes de tirar conclusões.
2. **Perguntar o que muda a forma do plano.** Se uma resposta do desenvolvedor muda o problema ou o
   escopo (não só a escolha entre opções), pergunte antes de escrever, com perguntas de múltipla
   escolha. O que é escolha entre opções vira uma decisão `D` com a recomendada marcada `[x]`.
3. **Pesquisar o mercado.** Como produtos e bibliotecas consolidados resolvem o mesmo problema:
   tabela de abordagens (como funciona, prós, contras, quem usa), a escolha e o porquê, e as fontes
   com link. Prefira fonte primária (documentação oficial, projeto open source maduro, RFC, guia de
   UX de quem faz o produto) a post de blog. Descreva o que o produto faz (o fluxo, a regra), não
   só o nome. Filtre pelo uso real: celular, uma mão, beira da quadra. Pesquisa larga (muitas
   buscas e páginas) vai para um subagente que devolve só o resumo com os links.
4. **Ler a documentação da versão instalada** de cada biblioteca que o plano usa, na ordem do
   CLAUDE.md, e registrar pacote, versão e link.
5. **Dependências novas**, se houver, cada uma com: o que resolve; a alternativa sem dependência e
   por que não serve; versão; licença; data do último release; manutenção (issues, mantenedores);
   tamanho no bundle, se vai para o navegador; compatibilidade com Next 16, React 19 e Node 24;
   link da documentação. A escolha vira uma decisão `D`. Se não houver, escreva "nenhuma".
6. **Escrever o plano** em `docs/planos/plano-<assunto>.md`, seguindo
   [modelo-de-plano.md](modelo-de-plano.md) seção a seção.
7. **Plano de testes.** Uma tabela, um caso por linha:
   `Camada | Arquivo | Caso (it, em português) | Cenário / decisão | Regra que protege`.
   Todo cenário BDD aparece em pelo menos uma linha; toda regra tem caso positivo e negativo; os
   negativos que se aplicam estão lá (permissão dos quatro papéis, entrada inválida, estado errado,
   concorrência com `withLock`, limites 0, 1, máximo e máximo + 1); cada camada segue o
   docs/guias/guia-de-testes.md (a regra mora na integração; unitário para módulo puro; componente
   para o que o hook decide; E2E para a jornada).
8. **Conferir antes de entregar:**
   - [ ] todo cenário tem ao menos um teste;
   - [ ] toda regra tem caso negativo;
   - [ ] toda dependência nova tem o pedido completo;
   - [ ] toda fonte tem link e toda biblioteca tem versão;
   - [ ] todo arquivo citado existe (`ls`);
   - [ ] cada decisão tem exatamente uma opção `[x]`.
9. **Entregar:** diga ao desenvolvedor para revisar os `[x]` e os cenários e, depois, executar numa
   sessão nova com `/executar-plano docs/planos/plano-<assunto>.md`.
