# Plano: atualização do CLAUDE.md (pesquisa, documentação, plano de testes e testes honestos)

> **Para o Gabriel:** leia a [seção 5](#5-decisões-para-o-gabriel). As opções recomendadas já vêm marcadas com `[x]`. Para escolher outra, mova o `x`; se quiser algo diferente de todas, escreva embaixo da decisão. A [seção 6](#6-textos-propostos) traz o texto que vai entrar nos arquivos, já escrito: corrija ali o que não soar como você.
>
> **Para quem executa:** este documento é a especificação. Siga as opções marcadas com `[x]` na seção 5 (não as que dizem "recomendado"). Os textos da seção 6 são o conteúdo a aplicar; ajuste só o que uma decisão diferente da recomendada exigir. Os cenários da seção 8 são critério de aceite. Se algo do repositório ou da documentação do Claude Code contradisser uma premissa daqui (arquivo que mudou, comando ou campo de frontmatter que não existe mais), pare e pergunte.

---

## Sumário

1. [Contexto e objetivo](#1-contexto-e-objetivo)
2. [O que a documentação oficial do Claude Code recomenda](#2-o-que-a-documentação-oficial-do-claude-code-recomenda)
3. [Diagnóstico do CLAUDE.md atual](#3-diagnóstico-do-claudemd-atual)
4. [Onde cada coisa mora](#4-onde-cada-coisa-mora)
5. [Decisões para o Gabriel](#5-decisões-para-o-gabriel)
6. [Textos propostos](#6-textos-propostos)
7. [Arquivos e o que muda em cada um](#7-arquivos-e-o-que-muda-em-cada-um)
8. [Cenários de aceite](#8-cenários-de-aceite)
9. [Ordem de execução e commits](#9-ordem-de-execução-e-commits)
10. [Verificação](#10-verificação)
11. [Riscos e alternativas descartadas](#11-riscos-e-alternativas-descartadas)
12. [Fora do escopo](#12-fora-do-escopo)
13. [Relatório final](#13-relatório-final)
14. [Fontes](#14-fontes)

---

## 1. Contexto e objetivo

O `CLAUDE.md` hoje ensina bem **como executar** um plano (decisões `[x]`, BDD como aceite, commits, armadilhas de ambiente e de teste). Faltam quatro coisas que o Gabriel pediu, e o desenho tem de seguir a documentação oficial do Claude Code:

| # | Pedido | Objetivo |
| --- | --- | --- |
| P1 | Pesquisar padrões de mercado | Antes de desenhar uma funcionalidade, ver como produtos consolidados resolvem o mesmo problema e registrar isso no plano, com fontes. |
| P2 | Consultar a documentação atualizada | Toda API de biblioteca usada vem da documentação da **versão instalada**, consultada no momento (recuperação sob demanda, o "RAG" do pedido), e não da memória do modelo. |
| P3 | Plano de testes no plano | Cada plano já sai com os testes previstos por camada (unitário, componente, integração, E2E), ligados aos cenários BDD: são critérios de aceite técnicos, além do BDD. |
| P4 | Testes honestos | Teste existe para provar a regra de negócio, não para passar. Nunca afrouxar um teste para aprovar a implementação. |
| P5 | Seguir a documentação oficial | O `CLAUDE.md` e o que ficar em volta dele (skills, regras, permissões) seguem as recomendações de [code.claude.com/docs](https://code.claude.com/docs/en/overview) (seção 2). |

Restrições:

- O bloco do Next.js no fim do `CLAUDE.md` é mantido pelo `next dev` e fica **intacto**, com os comentários `<!-- BEGIN:nextjs-agent-rules -->` e `<!-- END:nextjs-agent-rules -->`.
- Nada de dependência nova no projeto (`package.json`).

---

## 2. O que a documentação oficial do Claude Code recomenda

Páginas lidas em 11/12/2026: [Memory](https://code.claude.com/docs/en/memory), [Best practices](https://code.claude.com/docs/en/best-practices), [Skills](https://code.claude.com/docs/en/skills) e [Hooks guide](https://code.claude.com/docs/en/hooks-guide); em 14/12/2026, a referência de [Hooks](https://code.claude.com/docs/en/hooks). Resumo do que muda o desenho do plano original:

| # | Recomendação | Onde | Como este plano aplica |
| --- | --- | --- | --- |
| R1 | Cada `CLAUDE.md` abaixo de **200 linhas**: arquivo longo gasta contexto e **reduz a aderência** às regras. | Memory | O plano original levava o `CLAUDE.md` a ~240 linhas. Agora a meta é `wc -l CLAUDE.md` < 200, com o conteúdo novo incluído (texto completo na 6.1: 198 linhas). |
| R2 | Só entra o que o agente não acha lendo o repositório. Teste de duas perguntas: "ele acharia isso lendo o código?" e "ele iria procurar?". Se as duas forem sim, fica fora. Entram: comandos de verificação, onde o código engana, decisões que não estão no repo, o que já precisou ser corrigido duas vezes. | Best practices | A pesquisa de mercado, a ordem de consulta da documentação e os testes honestos passam no teste (nada disso está no código). O modelo de plano completo, não: ele é procedimento (R3). |
| R3 | **Procedimento vai para skill**, não para o `CLAUDE.md`: o corpo da skill só carrega quando é usada; no resto do tempo só a descrição ocupa contexto. Skills ficam em `.claude/skills/<nome>/SKILL.md`, com arquivos de apoio ao lado, e o `SKILL.md` fica abaixo de 500 linhas. | Best practices, Skills | Escrever e executar plano viram as skills `/escrever-plano` e `/executar-plano`. O modelo de plano é um arquivo de apoio da primeira. O `CLAUDE.md` guarda só as regras que valem sempre (o `[x]`, BDD e plano de testes como aceite, pare e pergunte). |
| R4 | **Regra de uma parte do código vai para `.claude/rules/`** com `paths:` no frontmatter: ela carrega quando o agente lê ou edita um arquivo que casa com o padrão. | Memory | A lista do que é proibido num teste, a cobertura mínima e as armadilhas de escrever teste (fábricas, mocks do Jest) vão para `.claude/rules/testes.md` com `paths: tests/**, cypress/**`. Ela carrega sozinha quando o agente abre um teste, que é justamente quando ele pode afrouxá-lo. |
| R5 | `CLAUDE.md` é contexto, **não configuração imposta**. Regra que não pode ter exceção vai para hook, regra `deny` de permissão ou ferramenta determinística. Encher de IMPORTANTE ou caixa alta não resolve e faz o agente aplicar a regra demais. | Memory, Best practices, Hooks guide | O núcleo dos testes honestos continua no `CLAUDE.md` (é julgamento), mas o que dá para checar por máquina vira lint (`.skip` sem registro, D10) e permissão (ler o `.env`, D11). Os textos novos não usam IMPORTANTE nem caixa alta. |
| R6 | Dê ao agente algo que ele rode e que volte passou ou falhou, e peça **evidência**: "todos os testes passam", sozinho, diz pouco. | Best practices | O checklist "Antes de dar por concluído" pede o comando e o resumo da saída no relatório. |
| R7 | Um **revisor que não viu o código ser escrito** pega o que o autor deixa passar; um subagente com `tools` limitado é impedido pelo Claude Code, não só por pedido no prompt. | Best practices | Subagente `revisor-de-testes`, só leitura, roda antes do relatório final (D9). |
| R8 | Primeiro especifique (o agente entrevista você até dar para escrever a especificação), depois **construa numa sessão nova** a partir do arquivo: contexto limpo e uma definição de pronto escrita. Use `/clear` entre tarefas. | Best practices | O fluxo da 6.1 separa planejar (`/escrever-plano`) de executar (`/executar-plano` em sessão nova). A skill de plano pergunta antes o que muda a forma do plano. |
| R9 | Import com `@caminho` carrega o arquivo junto, na mesma hora, e **não economiza contexto**. Comentário HTML em bloco (`<!-- -->`) é removido antes de chegar ao agente. | Memory | Os guias são citados com link Markdown comum (não carregam). A nota de manutenção do `CLAUDE.md` vai num comentário HTML: custa zero contexto. |
| R10 | Para conferir o que carregou: `/context` (lista de arquivos de memória), `/memory`, e `/doctor prompt-audit` (instrução velha, arquivo inexistente, regra contraditória). Duas regras que se contradizem fazem o agente escolher uma ao acaso. | Memory, Best practices | Verificação 10.7, feita pelo Gabriel numa sessão nova. |
| R11 | O hook `Stop` dispara quando o agente principal **termina de responder**, ou seja, ao fim de todo turno, depois da última mensagem. Não existe evento "antes do relatório". Bloqueado (código de saída 2), ele devolve o motivo ao agente, que continua trabalhando; depois de 8 bloqueios seguidos sem o agente chamar ferramenta, o Claude Code libera. Hook declarado no frontmatter de uma **skill** só existe depois que a skill é chamada e some no `/clear`; no frontmatter de um **subagente**, o `Stop` vira `SubagentStop` e roda quando ele termina. Hook do tipo `agent` (um modelo que investiga e responde `ok`/`reason`) é experimental, tem 60 s de limite padrão e roda sem poder pedir permissão. | Hooks | A revisão dos testes (D9) ganha um gatilho por máquina: um hook `Stop` declarado na skill `/executar-plano` não deixa o turno acabar enquanto houver teste alterado que o revisor ainda não viu. A revisão em si continua num subagente. |

---

## 3. Diagnóstico do CLAUDE.md atual

O que funciona e fica: stack, comandos, padrões de código, organização do `docs/`, regra do `[x]`, git, armadilhas de execução de teste e de ambiente. São regras concretas, com o porquê, no tom certo.

O que falta ou pode melhorar:

| # | Achado | Proposta |
| --- | --- | --- |
| A1 | Não há um **fluxo de ponta a ponta** de uma funcionalidade. A seção de planos cobre só a execução; quem **escreve** um plano não tem roteiro, e os planos existentes têm estruturas diferentes (o de foto tem "Pesquisa" e "Fontes"; o do goleiro tem "Decisões" e "BDD", mas não tem pesquisa nem plano de testes). | Seção curta "Fluxo de uma funcionalidade" e a skill `/escrever-plano` com o modelo de plano (R3, R8). |
| A2 | Pesquisa de mercado não é pedida em lugar nenhum (P1). Só aconteceu no plano de foto porque o prompt pediu. | Regra curta no `CLAUDE.md`; formato na skill (D2). |
| A3 | A regra "leia a documentação" existe **só para o Next.js** (bloco automático). Prisma 7, React 19, Tailwind 4, zod 3.25, Cypress e Jest também mudaram de API entre versões (P2). | Regra "Documentação da versão instalada" no `CLAUDE.md` (D3, D4). |
| A4 | O plano não prevê testes; eles aparecem só na implementação, escritos depois do código e, por isso, moldados por ele (P3). | Seção "Plano de testes" obrigatória no modelo de plano, ligada aos cenários (D5). |
| A5 | Não há regra contra afrouxar teste (P4). O `guia-de-testes.md` tem boas convenções, mas nada diz o que fazer quando o teste falha. | Núcleo no `CLAUDE.md`, lista de proibições em `.claude/rules/testes.md`, exemplos no guia de testes, lint para `.skip` e revisor independente (D6 a D10). |
| A6 | Não há uma **definição de pronto** única. "Rode ao menos lint, typecheck e os testes afetados" está nos Comandos; verificação e relatório estão nos planos. | Checklist "Antes de dar por concluído", pedindo evidência (R6). |
| A7 | Regras de segurança espalhadas (S3 no ambiente local) ou só dentro de um plano ("nunca imprima valores do `.env`"). | Seção "Segurança" curta e a leitura do `.env` bloqueada por permissão (D11). |
| A8 | Planos antigos citam `vitest` e `tests/*.test.ts`, estrutura anterior à suíte Jest + Cypress. | Uma linha em `.claude/rules/testes.md`: a estrutura válida é a do guia de testes. |
| A9 | O arquivo já tem 166 linhas, e o conteúdo novo o levaria a ~240, acima do limite da documentação (R1). Parte do que está lá é procedimento ou só vale ao escrever teste. | A seção "Como trabalhar com os planos" (procedimento) vai para a skill `/executar-plano`; as armadilhas de escrever teste (fábricas, mocks, `aoVivo`, `cy.screenshot`) vão para `.claude/rules/testes.md` (R3, R4). |
| A10 | Não existe nenhum mecanismo determinístico para regra de teste além do `.only` no ESLint (`eslint.config.mjs`). Já existe um `it.skip` em `cypress/component/PhotoLightbox.cy.tsx`, com comentário apontando o relatório: é o padrão certo, mas nada obriga o próximo a seguir. | `.skip` proibido no lint, liberado só com `eslint-disable` e o motivo (D10). |

---

## 4. Onde cada coisa mora

Com as opções recomendadas (D1 = A):

| Arquivo | Carrega quando | O que guarda | Tamanho |
| --- | --- | --- | --- |
| `CLAUDE.md` | toda sessão | fatos e regras que valem em qualquer tarefa: stack, comandos, fluxo, regras de plano, pesquisa e documentação, padrões, testes honestos (núcleo), definição de pronto, git, segurança, armadilhas de execução e de ambiente | < 200 linhas |
| `.claude/rules/testes.md` (novo) | o agente lê ou edita algo em `tests/` ou `cypress/` | proibições ao mexer num teste, cobertura mínima, fluxo do bug fora do escopo, armadilhas de escrever teste | ~50 linhas |
| `.claude/skills/escrever-plano/SKILL.md` (novo) | o Gabriel digita `/escrever-plano` ou pede um plano | roteiro para escrever um plano: entender, perguntar, pesquisar, documentação, dependências, plano de testes | ~70 linhas |
| `.claude/skills/escrever-plano/modelo-de-plano.md` (novo) | a skill manda ler | o esqueleto do plano, seção a seção, e um exemplo de tabela do plano de testes | ~90 linhas |
| `.claude/skills/executar-plano/SKILL.md` (novo) | `/executar-plano <plano>` ou o pedido para executar um plano | roteiro de execução: decisões `[x]`, ordem, testes, verificação, revisor, relatório final | ~60 linhas |
| `.claude/agents/revisor-de-testes.md` (novo) | a skill de execução o chama; o hook `Stop` da skill não deixa o turno acabar sem ele | revisão só leitura dos testes contra o plano | ~45 linhas |
| `.claude/hooks/*.sh` (novos) | o hook `Stop` da skill `/executar-plano` e o fim do revisor | três scripts de shell: o estado dos testes, a trava e o registro da revisão | ~45 linhas no total |
| `.claude/settings.json` (novo) | toda sessão (configuração, não contexto) | `permissions.deny` para ler o `.env` | ~8 linhas |
| `eslint.config.mjs` | `npm run lint` e CI | `.skip` proibido sem `eslint-disable` com motivo | +5 linhas |
| `docs/guias/guia-de-testes.md` | quando alguém (pessoa ou agente) abre | seção "Testes honestos" com o porquê e exemplos de errado/certo | +50 linhas |

O `docs/guias/guia-de-planos.md` do plano original **não** é criado: o modelo de plano mora na skill, num lugar só (D1).

---

## 5. Decisões para o Gabriel

### D1. Onde mora o conteúdo novo?

- [x] **A (recomendado):** como na seção 4. O `CLAUDE.md` fica com o que vale em toda tarefa e abaixo de 200 linhas; procedimento vira skill (`/escrever-plano`, `/executar-plano`); regra de teste vira `.claude/rules/testes.md`, que carrega ao abrir um teste; exemplos para pessoas ficam no guia de testes. É o desenho que a documentação oficial descreve (R1, R3, R4). Custo: as regras de plano e de teste deixam de estar num arquivo só, e o executor precisa conferir que a skill e a regra carregam de verdade (10.7).
- [ ] B: o desenho do plano original: regras no `CLAUDE.md` (~240 linhas) e detalhe em `docs/guias/guia-de-planos.md` e no guia de testes. Mais simples, mas passa do limite da documentação, e o modelo de plano só é lido se o agente decidir abrir o guia.
- [ ] C: tudo no `CLAUDE.md`. Passa de 300 linhas, carregadas em toda sessão, inclusive nas que só corrigem um texto.

Detalhe da opção A: a skill `/executar-plano` **não** leva `disable-model-invocation: true` (que a documentação sugere para fluxos com efeito, como commits), porque o Gabriel costuma pedir "execute o plano X" em texto, e a skill precisa carregar também nesse caso. O pedido explícito do Gabriel já é a autorização.
## -> Comando do Gabriel: faça com que a skill leve esse disable-model-invocation, porque de agora em diante eu utilizarei o comando '/executar-plano X' no lugar de pedir em texto.

### D2. Quando a pesquisa de mercado é obrigatória?

- [x] **A (recomendado):** em todo **plano** de funcionalidade, numa seção "Pesquisa: como o mercado resolve" com: as abordagens possíveis (tabela com como funciona, prós, contras e quem usa), produtos ou bibliotecas consolidados que resolvem o mesmo problema, a escolha e o porquê, e a lista de **Fontes** com link. Dispensada em correção de bug, ajuste visual e prompt curto; nesses casos o plano ou relatório diz "pesquisa não se aplica" e por quê.
- [ ] B: sempre, inclusive em prompt curto e correção de bug.
- [ ] C: só quando o Gabriel pedir no prompt (como hoje).

Detalhes que valem nas três opções (ficam na skill `/escrever-plano`): preferir fonte primária (documentação oficial, código de projeto open source maduro, RFC, guia de UX de quem faz o produto) a post de blog; quando citar produto de mercado, dizer **o que** ele faz (o fluxo, a regra), não só o nome; lembrar que o Voa Craque é usado com o polegar, no celular, na beira da quadra; e, se a pesquisa for larga (várias buscas e páginas), fazê-la num subagente que devolve só o resumo com os links, para não encher o contexto da sessão do plano.

### D3. Como o agente consulta a documentação atualizada (o "RAG")?

Na prática, o "RAG" aqui é o agente **recuperar a documentação no momento da tarefa** com as ferramentas que já tem, em vez de responder pela memória do treino. A ordem de consulta vale para todas as opções:

1. Versão instalada: `package.json` e `package-lock.json` (`npm ls <pacote>`).
2. Documentação e tipos que vêm no pacote: `node_modules/<pacote>/` (README, `docs/`, `CHANGELOG`, `*.d.ts`). O Next.js traz a documentação completa em `node_modules/next/dist/docs/`.
3. Documentação oficial **da versão instalada**, na web (WebFetch/WebSearch), com o guia de migração quando a versão for recente.
4. Registrar no plano ou no relatório: pacote, versão, link consultado.

- [x] **A (recomendado):** só a ordem acima, com as ferramentas que o Claude Code já tem. Nada a instalar nem configurar.
- [ ] B: A + o servidor MCP **Context7** declarado no `.mcp.json` do projeto (commitado), que entrega trechos da documentação por versão, direto no contexto. Mais rápido de consultar, mas é um serviço externo (recebe o nome da biblioteca e a pergunta, não o código) e cada sessão nova pede para aprovar o servidor. O executor confere as instruções de instalação **atuais** do Context7 antes de configurar.
- [ ] C: A + Context7 só na configuração do Gabriel (`~/.claude`), fora do git. O `CLAUDE.md` diz "use o Context7 se estiver disponível".

### D4. Dependência nova: o que o pedido ao Gabriel precisa trazer?

O `CLAUDE.md` já diz "não adicione dependências sem pedir". Falta dizer **como pedir**.

- [x] **A (recomendado):** o plano ganha uma seção "Dependências novas" (ou "nenhuma") com, para cada pacote: o que ele resolve, a alternativa sem dependência e por que não serve, versão, licença, data do último release, manutenção (issues e mantenedores), tamanho no bundle quando vai para o navegador, compatibilidade com Next 16 / React 19 / Node 24, e o link da documentação consultada. A decisão vira um `D` do plano. Os critérios ficam na skill `/escrever-plano`; o `CLAUDE.md` guarda só "dependência nova só com pedido, na seção do plano".
- [ ] B: só pedir no chat, sem formato.

### D5. Formato do plano de testes dentro do plano

- [x] **A (recomendado):** seção "Plano de testes" com uma tabela por camada e um caso por linha:

  | Camada | Arquivo | Caso (`it`, em português) | Cenário / decisão | Regra que protege |
  | --- | --- | --- | --- | --- |

  Regras da seção: todo cenário BDD aparece em pelo menos uma linha; toda regra de negócio tem um caso positivo **e** um negativo; os casos negativos obrigatórios são cobertos quando se aplicam (permissão: visitante, jogador, organizador e superadmin; entrada inválida no zod; conflito de estado, como pelada encerrada ou partida já iniciada; concorrência, quando a operação usa `withLock`; limites: zero, um, máximo, máximo + 1); e cada camada segue o `guia-de-testes.md` (troféu: a regra mora na integração; unitário para módulo puro; componente para o que o hook decide; E2E para a jornada). A tabela é o critério de aceite técnico: no relatório final, cada linha volta com o estado (passou, mudou e por quê, não foi feita e por quê).
- [ ] B: lista solta de testes por camada, sem ligação com os cenários.

### D6. Quando o teste é escrito?

- [x] **A (recomendado):** testes nascem da **especificação** (cenários e plano de testes), não do código já pronto. Em **correção de bug**, o teste de regressão vem primeiro e é rodado **falhando** antes da correção; a saída da falha vai no relatório (é o mesmo fluxo que a documentação do Claude Code usa de exemplo: escrever o teste que reproduz o bug e depois corrigir). Em funcionalidade nova não se exige TDD estrito, mas a expectativa de cada teste sai do plano: nunca do valor que a implementação devolveu.
- [ ] B: TDD estrito sempre (teste falhando antes de cada trecho de código).
- [ ] C: sem regra de ordem.

### D7. Um teste falhou. O agente pode mudar o teste?

- [x] **A (recomendado):** a falha é tratada primeiro como **bug do código**. Mudar a expectativa de um teste só é permitido quando o plano ou a regra de negócio mostra que a expectativa estava errada, e a mudança vai para o relatório final ("teste alterado: antes, depois, regra que justifica"). Testes que **já existiam** antes da tarefa só mudam quando o plano muda aquela regra (o plano é a autorização); fora disso, o agente pergunta.
- [ ] B: qualquer alteração de teste existente exige perguntar, mesmo quando o plano mudou a regra.

### D8. O teste encontrou um bug fora do escopo da tarefa

- [x] **A (recomendado):** não corrigir no escopo errado e não esconder. Registrar na seção "Bugs e lacunas encontrados pelos testes" de `docs/verificacoes/testes/relatorio.md`; no Jest, manter o teste com `it.failing` e um comentário apontando o registro (o padrão que já existe em `tests/integration/api/players.test.ts`: o CI segue verde e o teste avisa quando o bug for corrigido, porque `it.failing` falha se passar). No Cypress, que não tem `failing`, `it.skip` com o mesmo comentário (como em `cypress/component/PhotoLightbox.cy.tsx`) e, com a D10 = A, o `eslint-disable-next-line` com o motivo. Citar no relatório final.
- [ ] B: parar e perguntar antes de seguir.

### D9. Revisão independente dos testes, e o que a dispara

A documentação recomenda um revisor que não viu o código ser escrito: o autor dos testes é o pior juiz de se eles ficaram frouxos. A revisão em si é julgamento (este teste prova a regra?) e precisa de um modelo; o que dá para tornar automático é o **gatilho**: garantir que a revisão aconteça, sem depender de o agente lembrar do passo da skill.

Por que o hook sozinho não resolve:

- Não existe evento "antes do relatório final". O mais próximo é o `Stop`, que dispara **depois** que o agente termina de responder, ou seja, depois de o relatório já estar escrito, e ao fim de **todo** turno, inclusive quando o agente para só para fazer uma pergunta (R11).
- Um hook do tipo `agent` poderia fazer a revisão dentro do `Stop`, mas ele é experimental, tem 60 s de limite padrão, devolve só `ok` ou um motivo (sem a tabela de achados que vai para o relatório), roda sem poder pedir permissão (não roda `git diff` sem regra `allow`) e faria uma revisão inteira a cada fim de turno.

Por isso a opção recomendada combina os dois: o subagente revisa e o hook verifica, por máquina, que ele revisou o estado atual dos testes.

- [x] **A (recomendado):** subagente + trava por hook.
  - **Revisão:** subagente do projeto `.claude/agents/revisor-de-testes.md`, com `tools: Read, Grep, Glob` (o Claude Code impede que ele edite ou rode comandos). A skill `/executar-plano` o chama antes do relatório final (passo 8), passando o caminho do plano e a saída de `.claude/hooks/estado-dos-testes.sh --diff`. Ele confere: cada linha do plano de testes tem um teste que prova aquilo; cada cenário BDD está coberto; nenhuma expectativa de teste existente mudou sem regra no plano; nenhum padrão proibido apareceu; não faltam casos negativos. Cada achado é corrigido ou justificado no relatório.
  - **Registro:** quando o revisor termina, um hook no frontmatter dele (o `Stop` de subagente vira `SubagentStop`) grava um selo com o id do estado atual de `tests/` e `cypress/` em `.git/revisao-dos-testes`, fora do controle de versão e separado por worktree.
  - **Trava:** um hook `Stop` no frontmatter da skill `/executar-plano` (só existe depois que a skill é chamada e some no `/clear`) compara o estado atual dos testes com o selo. Se nenhum teste mudou em relação à `origin/main`, ou se o estado atual já foi revisado, libera. Se não, bloqueia com o motivo "os testes mudaram desde a última revisão; chame o revisor-de-testes". Mudou um teste depois da revisão? O id muda e o revisor tem de rodar de novo.
  - O id do estado só depende do conteúdo (é o id da árvore do git de `tests/` e `cypress/`), então commitar o que já foi revisado não pede outra revisão. Os scripts foram testados num clone descartável em nove situações (seção 6.6).
  - O selo prova que o revisor viu aquele estado, não que ele aprovou: os achados continuam indo para o relatório, e é o Gabriel quem os lê.
- [ ] B: hook `Stop` do tipo `agent` que faz a revisão ele mesmo, sem subagente nem selo. Menos arquivos, mas: experimental, limite de tempo, só devolve `ok` ou um motivo, precisa de regra `allow` para `git diff`, e revisa de novo a cada fim de turno durante a execução.
- [ ] C: só o subagente, chamado pela skill, sem trava (a opção A da versão anterior deste plano). Depende de o agente seguir o passo 8.
- [ ] D: sem revisão independente; só o checklist.

### D10. Garantia por máquina contra teste pulado

A documentação diz: regra que não pode ter exceção vai para ferramenta determinística, não para o `CLAUDE.md`. O ESLint do projeto já barra `.only` nos testes (`eslint.config.mjs`, bloco "Testes (Jest) e Cypress").

- [x] **A (recomendado):** acrescentar `skip` de `it`, `test`, `describe` e `context` ao mesmo `no-restricted-properties`, com a mensagem apontando o fluxo do bug fora do escopo. O único jeito de pular um teste passa a ser `// eslint-disable-next-line no-restricted-properties -- BUG: docs/verificacoes/testes/relatorio.md, <item>`, que deixa o motivo no código e passa pelo CI. O `it.skip` que já existe em `cypress/component/PhotoLightbox.cy.tsx` ganha essa linha no mesmo commit. Se o ESLint instalado enxergar `xit`/`xdescribe` como globais nos testes, o executor restringe também (com `no-restricted-globals`), conferindo na documentação da versão instalada.
- [ ] B: A + um hook `Stop` em `.claude/settings.json` que roda `npm run lint && npm run typecheck` e impede o agente de encerrar com erro (exemplo da documentação). Pega tudo, mas roda ao fim de **toda** resposta, inclusive as que só explicam algo, e o typecheck demora.
- [ ] C: nada por máquina; só o texto.

### D11. Segredos: o agente pode ler o `.env`?

O `.env` tem o bucket real do S3, a senha do superadmin e outras chaves. Hoje a única proteção é a regra escrita.

- [x] **A (recomendado):** `.claude/settings.json` (commitado) com `permissions.deny` para `Read(./.env)` e `Read(./.env.local)`. A documentação garante que o `deny` vale em todo modo de permissão. Limite conhecido, também da documentação: ele não cobre um comando de shell que abra o arquivo, por isso a regra escrita continua na seção "Segurança". Para usar o `DATABASE_URL` do `.env`, o agente carrega as variáveis no próprio comando sem imprimi-las (`set -a && . ./.env && set +a && ...`). Os arquivos de exemplo e de teste (`.env.example`, `.env.test`, `.env.e2e`) continuam legíveis. A senha do superadmin, quando precisar, o Gabriel digita.
- [ ] B: só a regra escrita, como hoje.

---

## 6. Textos propostos

Os blocos abaixo são o conteúdo a aplicar, escrito para as opções recomendadas. Se o Gabriel marcar outra opção, o executor ajusta o trecho afetado e registra no relatório. Comentários de código e de configuração em português sem acentos, como no resto do projeto.

### 6.1 `CLAUDE.md` completo (198 linhas)

O que mudou em relação ao atual: entram "Fluxo de uma funcionalidade", "Planos" (enxuta), "Pesquisa e documentação", "Testes honestos", "Antes de dar por concluído", "Segurança" e o comentário de manutenção; "Como trabalhar com os planos" vira a skill `/executar-plano`; "Testes: armadilhas" vira "Testes: como rodar" (as armadilhas de escrever teste vão para `.claude/rules/testes.md`); o prefixo de branch `docs/` entra na lista; a senha do superadmin deixa de ser buscada no `.env`. O resto fica como está, e o bloco do Next.js fica idêntico.

~~~markdown
# Voa Craque — guia para agentes de IA

App web de gestão de peladas de futsal: inscrição com pagamento, sorteio de times equilibrados,
painel ao vivo operado pelo organizador no celular e ranking (MMR). O [README.md](README.md) tem o
resumo do produto, seeds e variáveis de ambiente; o [docs/guias/guia-de-testes.md](docs/guias/guia-de-testes.md),
como rodar e escrever testes. Este arquivo guarda o que **não** dá para ler no código: padrões
de trabalho e armadilhas que já custaram retrabalho.

<!-- Manutencao (comentario removido antes de chegar ao agente): este arquivo e carregado em toda
sessao; a meta da documentacao oficial e ficar abaixo de 200 linhas. Antes de acrescentar uma
linha: o agente acharia isso lendo o codigo? E iria procurar? Se sim, nao entra. Procedimento vai
para .claude/skills/, regra de uma pasta para .claude/rules/, regra sem excecao para lint ou hook. -->

## Stack

Next.js 16 (App Router, `src/proxy.ts`), React 19, TypeScript, Prisma 7 (client gerado em
`src/generated/prisma`, fora do git), PostgreSQL 17, Tailwind 4, zod, lucide-react, Jest + Cypress.
Node 24. Dependência nova só com pedido (veja "Pesquisa e documentação").

## Comandos

| Comando | Para quê |
| --- | --- |
| `npm run lint` | ESLint com `--max-warnings 0` |
| `npm run typecheck` | `next typegen` + `tsc` do app e do Cypress |
| `npm run test:unit` | Jest unit + component, sem banco (o dia a dia) |
| `npm run test:db:up` e `npm test` | Postgres de teste e os três projetos do Jest |
| `npm run test:e2e` | Cypress E2E contra a imagem Docker do deploy (exige Docker) |
| `npm run db:generate` | Regenera o client do Prisma (depois de `npm install` e de mudar o schema) |

O CI (`.github/workflows/ci.yml`) roda lint, typecheck, Jest e Cypress nas PRs para a `main`.

## Fluxo de uma funcionalidade

1. **Entender** o código da área e confirmar as premissas.
2. **Planejar** com `/escrever-plano`: pesquisa, documentação, decisões, cenários BDD e plano de testes.
3. **Executar** numa sessão nova, só com o plano: `/executar-plano docs/planos/plano-....md`.
4. **Verificar e relatar** pelo checklist "Antes de dar por concluído".

Correção de bug e ajuste pequeno pulam o plano, mas não a documentação nem o teste de regressão.

## Planos (`docs/planos/plano-*.md`)

- A opção escolhida de cada decisão é a marcada com `[x]`, não a que diz "(recomendado)": o
  Gabriel move o `x` e às vezes escreve uma opção nova embaixo. Já houve retrabalho por seguir o
  "recomendado" com o `x` em outra opção.
- Os cenários BDD e o plano de testes são critério de aceite: todos verdadeiros no fim.
- Se o código contradiz uma premissa do plano, pare e pergunte antes de seguir outro caminho.
- O plano vai para o git, na branch que o implementa, num commit `docs(...)` próprio.

## Pesquisa e documentação

- **Padrões de mercado:** todo plano de funcionalidade compara como produtos e bibliotecas
  consolidados resolvem o problema, com fontes. Bug e ajuste visual dispensam; diga por quê.
- **Documentação da versão instalada, não a memória do modelo.** Antes de usar uma API de
  biblioteca (Next, React, Prisma, Tailwind, zod, Cypress e Jest mudaram de API entre versões):
  `npm ls <pacote>`, depois `node_modules/<pacote>/` (README, `docs/`, `CHANGELOG`, `.d.ts`) e, se
  faltar, a documentação oficial dessa versão na web. Se ela contradiz sua memória, vale ela.
  Registre pacote, versão e link no plano ou no relatório.
- **Dependência nova** só com pedido, na seção "Dependências novas" do plano; vira uma decisão `D`.

## Padrões de código

- **Componente + hook:** a lógica de estado de um componente fica num hook em
  `src/hooks/useNomeDoComponente.ts`; o componente só renderiza.
- **Módulo puro + teste:** regra sem banco e sem relógio fica em `src/lib/*.ts`, testada em
  `tests/unit/` (ex.: `match-engine.ts`, `mmr.ts`, `site-access.ts`).
- **Serviços:** acesso a banco e regras com efeito em `src/services/*.ts`. Operações
  concorrentes da partida usam `withLock` (`src/lib/realtime.ts`) e `$transaction`.
- **Guardas:** a autoridade é sempre a guarda da página (`pageUser`, `pageUserWithProfile`,
  `pageAdmin`, `pageSuperadmin`) ou da API (`requireUser`, `requireAdmin`, `requireSuperadmin`)
  em `src/lib/session.ts`. O proxy só decide roteamento; não mova autorização para ele.
- **Route handlers:** envolva em `route(async () => { ... })` de `src/lib/http.ts` e lance
  `unauthorized`, `forbidden`, `notFound`, `badRequest`, `conflict`. Entradas validadas com zod
  em `src/lib/validation.ts`.
- **Migrations:** `prisma migrate dev --name nome_em_snake_case`; a pasta segue o padrão das
  existentes em `prisma/migrations/`. Migration escrita à mão leva comentário explicando o porquê.
- **Interface:** pensada para celular (teste em 375px), usada com o polegar: alvos de toque de
  pelo menos 44px (`touch-target` ou `size="lg"`). Paleta: `pitch` para ação, `amber` para
  alerta, `rose` para erro. Componentes base em `src/components/ui/`.
- **Idioma:** textos de interface em português **com** acentos. Comentários de código em
  português **sem** acentos, no tom dos existentes, e só onde o código não é óbvio.

## Organização do `docs/`

| Pasta | O que vai nela |
| --- | --- |
| `docs/arquitetura/` | como o sistema funciona: arquitetura, jornadas e decisões de desenho |
| `docs/planos/` | `plano-*.md`, a especificação de cada funcionalidade |
| `docs/prompts/` | `prompt-*.md`, pedidos curtos que não chegaram a virar plano |
| `docs/guias/` | guias de padrões e de como trabalhar (ex.: `guia-de-testes.md`) |
| `docs/verificacoes/<assunto>/` | screenshots e relatório da verificação de cada funcionalidade |

Arquivo novo vai na pasta do seu tipo; links entre documentos são relativos (`../planos/...`).
Procedimentos para agentes ficam em `.claude/skills/` e regras de uma pasta em `.claude/rules/`.

## Testes honestos

O teste prova a regra de negócio; ele nunca fica mais frouxo para a implementação passar.

- A expectativa vem da especificação (cenário, plano de testes, regra), não do que o código devolveu.
- Teste falhou: o suspeito é o código. Mudar a expectativa exige uma regra do plano que mostre que
  ela estava errada, e vai para o relatório (antes, depois, regra). Teste que já existia antes da
  tarefa só muda quando o plano muda aquela regra; fora disso, pergunte.
- Correção de bug começa pelo teste de regressão, rodado falhando antes da correção.
- Bug fora do escopo: não corrija nem esconda; registre em `docs/verificacoes/testes/relatorio.md`
  e marque o teste com `it.failing` (Jest) ou `it.skip` (Cypress) apontando o registro.

O que é proibido num teste: `.claude/rules/testes.md` (carrega ao abrir `tests/` ou `cypress/`).

## Antes de dar por concluído

- [ ] `npm run lint` e `npm run typecheck` sem erro.
- [ ] Testes afetados passando; `npm test` inteiro se mexeu em schema, service ou `src/lib/`;
      E2E dos specs da área se mexeu em página ou jornada.
- [ ] Cada linha do plano de testes feita (ou o motivo de não ter sido) e nenhum teste afrouxado.
- [ ] Verificação no navegador em 375px, com screenshots em `docs/verificacoes/<assunto>/`, quando
      a mudança aparece na tela.
- [ ] Relatório com o comando e o resumo da saída de cada verificação ("passou" sem saída não vale),
      as fontes consultadas e os testes alterados.
- [ ] Nenhum segredo no diff nem no relatório.

## Git

- Branch nova a partir da `origin/main` atualizada (a `main` local fica velha, porque as PRs são
  mergeadas no GitHub): `git fetch origin && git switch -c feat/nome origin/main`, e logo depois
  `git branch --unset-upstream`. Prefixos de branch: `feat/`, `fix/`, `test/`, `docs/`.
- Commits pequenos, separados por assunto, no estilo do histórico: Conventional Commits em
  **português sem acentos**, com escopo (`feat(live): substitui varios jogadores de um time de uma vez`,
  `test(integration): ao vivo`, `ci(e2e): ...`, `docs(auth): ...`).
- **Stage por caminho explícito.** Nunca `git add -A`/`git add .` nem `git add docs/`: lá vivem os
  arquivos não rastreados do Gabriel. Antes de cada commit confira `git status --short | grep -v '^??'`.
- A árvore pode ter trabalho em andamento do Gabriel, não commitado, em arquivos que o plano também
  edita. Não commite esses arquivos inteiros: commite só os seus trechos (por exemplo,
  `git add -p`, ou aplicando seu diff sobre `git show HEAD:arquivo`). Se o seu trecho encosta nas
  linhas dele, pergunte.
- Push e PR só com pedido explícito; o Gabriel revisa antes.

## Segurança

- Não leia nem imprima valores do `.env` (em log, relatório ou commit); a leitura direta já é
  bloqueada em `.claude/settings.json`. Para usar uma variável, carregue-a no comando sem ecoar.
- Nada roda contra produção (bucket, instância, banco). Comando de produção vai no relatório para
  o Gabriel executar.

## Testes: como rodar

- Jest com um padrão só: `npx jest <padrão> --selectProjects integration`. O padrão vem **antes**
  de `--selectProjects`, que consome os argumentos seguintes.
- O Postgres dos testes é o serviço `db-test` do `docker-compose.dev.yml` (porta 55433, bancos
  `voacraque_test*`). O globalSetup aborta se o banco não terminar em `_test`: nunca rode os
  testes com outro `DATABASE_URL`.
- E2E: stack em `docker-compose.e2e.yml` (app em :3100, Postgres em 55434). Localmente rode com
  `--headed`: sem janela pintando, o Electron não dispara `requestAnimationFrame` e o streaming do
  Next nunca revela as páginas. Chromium via snap não funciona; Electron sim. Um spec só:
  `npm run test:e2e -- --headed --spec cypress/e2e/ao-vivo.cy.ts --config video=false`.
- Os rate limiters ficam na memória do container: rodar o mesmo spec muitas vezes dá "Muitas
  tentativas". Recrie a stack (`npm run e2e:down && npm run e2e:up`); `npm run test:e2e` já faz isso.

## Ambiente local: armadilhas

Valem para a máquina de desenvolvimento atual (Linux); confira se ainda se aplicam em outra.

- **Banco de dev:** `docker compose -f docker-compose.dev.yml up -d db` (porta 5432). O
  `.env.local` aponta para a porta 5433, onde nada escuta: rode o servidor com o `DATABASE_URL` do `.env`.
- **Nunca suba arquivos para o S3 em teste:** o `.env` tem `STORAGE_DRIVER=s3` com bucket real.
  Suba o servidor com `STORAGE_DRIVER=local UPLOAD_DIR=./uploads MAIL_DRIVER=console`.
- O container `voacraque-app-dev` (porta 3000) monta o repositório com `.next` e `src/generated`
  próprios, então o Prisma dele fica velho depois de uma migration. Para testar mudanças, rode seu
  próprio servidor no host na porta 3100. Não use `pkill` amplo.
- Depois de mudar o schema, rode `prisma generate` com o `DATABASE_URL` do `.env`, ou o typecheck
  falha no campo novo. `prisma migrate dev` acrescenta duas linhas de comentário ao
  `migration_lock.toml`: desfaça com `git checkout`.
- Line endings: o projeto usa LF (`core.autocrlf=input`). Edições de várias linhas falham em
  arquivo com CRLF: se aparecer algum (`git ls-files --eol | grep w/crlf`), converta com
  `sed -i 's/\r$//' arquivo`.
- Um `.next` gerado no Windows quebra o Turbopack no Linux ("failed to create symlink"): apague e
  deixe gerar de novo.
- Antes de testes no navegador que gravam dados, faça backup do banco de dev (`pg_dump`).
- **Logins de teste** (só local, dos seeds): organizador `adminteste` / `adminteste`; jogadores
  `jogadorteste1..19` (inscritos na pelada de teste) e `rankingteste01..30` (sem inscrição em
  pelada aberta), senha `Senhapadraoteste`. Superadmin `super`: a senha está no `.env`, peça ao Gabriel.
  A pelada de dev pode estar encerrada ("Fim de papo"): para ver modais do ao vivo sem mexer em
  dados, use um screenshot de component test do Cypress.

## Next.js 16

O bloco abaixo é mantido pelo `next dev`, que o reescreve se faltar. Deixe-o como está.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
~~~

### 6.2 `.claude/rules/testes.md` (novo)

~~~markdown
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
~~~

O executor copia as armadilhas do `CLAUDE.md` atual **literalmente** (o texto acima é o de hoje) e confere que nenhuma se perdeu na mudança: cada bullet de "Testes: armadilhas" do `CLAUDE.md` antigo está ou em "Testes: como rodar" (6.1) ou aqui.

### 6.3 `.claude/skills/escrever-plano/SKILL.md` (novo)

~~~markdown
---
name: escrever-plano
description: Escreve o plano de uma funcionalidade do Voa Craque em docs/planos/plano-*.md, com pesquisa de mercado, documentação consultada, decisões com [x], cenários BDD e plano de testes. Use quando o Gabriel pedir um plano, uma especificação ou como faríamos uma funcionalidade.
argument-hint: "[funcionalidade]"
---

# Escrever um plano

O plano é a especificação que outra sessão vai executar sem esta conversa. Escreva-o para quem não
viu nada daqui. Não implemente nada nesta skill.

1. **Entender.** Leia o código da área e confirme cada premissa (o que existe, onde, como
   funciona). Elas vão para a tabela "Tema / Onde / O que acontece" do plano.
2. **Perguntar o que muda a forma do plano.** Se uma resposta do Gabriel muda o problema ou o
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
9. **Entregar:** diga ao Gabriel para revisar os `[x]` e os cenários e, depois, executar numa
   sessão nova com `/executar-plano docs/planos/plano-<assunto>.md`.
~~~

### 6.4 `.claude/skills/escrever-plano/modelo-de-plano.md` (novo)

Conteúdo, nesta ordem:

1. **Cabeçalho padrão** dos dois blocos "Para o Gabriel" / "Para quem executa", copiado do `docs/planos/plano-goleiro-fixo-na-trave.md`, trocando "Para o Sonnet (executor)" por "Para quem executa" (sem citar um modelo de IA específico).
2. **Seções do plano**, com uma frase do que vai em cada uma:
   1. Contexto, problema e como o sistema funciona hoje (premissas confirmadas no código, em tabela "Tema / Onde / O que acontece").
   2. Pesquisa: como o mercado resolve (tabela de abordagens + escolha + porquê; ou "não se aplica" e por quê).
   3. Bibliotecas e documentação consultada (pacote, versão instalada, link).
   4. Dependências novas (ou "nenhuma").
   5. Decisões (`D1`, `D2`, ... com a recomendada já marcada `[x]` e o porquê de cada opção).
   6. O fluxo, passo a passo.
   7. Modelo de dados e migration.
   8. Implementação (arquivos e passos).
   9. Cenários BDD (Dado / Quando / Então, em português).
   10. Plano de testes (a tabela e as regras do passo 7 da skill).
   11. Ordem de execução e commits.
   12. Verificação no navegador (o que percorrer, que screenshots tirar, em 375px).
   13. Riscos e conversa com outros planos.
   14. Fora do escopo.
   15. Relatório final (o que entregar; o formato está na skill `/executar-plano`).
   16. Fontes.
3. **Exemplo de tabela do plano de testes** com 4 ou 5 linhas tiradas da substituição, que já existe: um unitário de `evaluateSubstitution` (`src/lib/substitution.ts`, testado em `tests/unit/substitution.test.ts`), uma integração de `POST` com jogador sem permissão e uma de conflito com partida encerrada (`tests/integration/api/substitutions.test.ts`), um componente do modal (`cypress/component/SubstitutionModal.cy.tsx`) e um E2E da jornada (`cypress/e2e/ao-vivo.cy.ts`). Os nomes de `it` do exemplo são os que existem nesses arquivos; o executor confere com `grep`.

### 6.5 `.claude/skills/executar-plano/SKILL.md` (novo)

~~~markdown
---
name: executar-plano
description: Executa um plano de docs/planos/plano-*.md do Voa Craque, seguindo as decisões marcadas com [x], os cenários BDD e o plano de testes, até o relatório final. Use quando o Gabriel pedir para executar, implementar ou seguir um plano.
argument-hint: "[docs/planos/plano-....md]"
hooks:
  Stop:
    - hooks:
        - type: command
          command: '"${CLAUDE_PROJECT_DIR}"/.claude/hooks/exige-revisao-dos-testes.sh'
---

# Executar um plano

O plano é a especificação. Leia-o inteiro antes da primeira edição.

1. **Decisões.** Liste cada decisão com a opção marcada: `grep -n '\[x\]' <plano>`. Leia também o
   texto embaixo de cada decisão: o Gabriel às vezes escreve uma opção nova ali. Construa a partir
   dessa lista, nunca do "(recomendado)".
2. **Premissas.** Confira no código as premissas do plano. Se alguma não vale mais, pare e pergunte.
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
~~~

### 6.6 Revisor de testes: subagente e hooks (novos)

`.claude/agents/revisor-de-testes.md`:

~~~markdown
---
name: revisor-de-testes
description: Revisa, sem editar nada, se os testes de uma mudança provam as regras do plano e se algum teste foi afrouxado. Use antes do relatório final de um plano ou quando pedirem revisão dos testes.
tools: Read, Grep, Glob
hooks:
  Stop:
    - hooks:
        - type: command
          command: '"${CLAUDE_PROJECT_DIR}"/.claude/hooks/registra-revisao-dos-testes.sh'
---

Você revisa testes que outra sessão escreveu. Você não viu o código ser escrito, e é por isso que
foi chamado. Você recebe o caminho do plano e o diff de `tests/` e `cypress/` contra a
`origin/main`. Leia o plano (cenários BDD e plano de testes), .claude/rules/testes.md e os arquivos de
teste citados.

Confira:

1. Cada linha do plano de testes tem um teste que existe e cuja asserção prova a regra da linha
   (não só que a rota respondeu).
2. Cada cenário BDD aparece em ao menos um teste.
3. No diff, nenhuma expectativa de teste que já existia mudou sem uma regra do plano que mude
   aquela regra.
4. Nenhum padrão proibido de .claude/rules/testes.md entrou no diff.
5. As regras têm caso negativo (permissão, entrada inválida, estado errado, limite).
6. Todo `it.failing` ou `.skip` novo aponta um item de docs/verificacoes/testes/relatorio.md
   que existe.

Responda com uma tabela `Achado | Arquivo:linha | Gravidade (bloqueia / melhorar) | Regra ou
cenário do plano`. Se não houver achado, diga isso e o que você conferiu. Não sugira afrouxar
nenhum teste.
~~~

`.claude/hooks/estado-dos-testes.sh` (usado pela trava, pelo registro e pelo passo 8 da skill):

~~~bash
#!/usr/bin/env bash
# Estado de tests/ e cypress/ em relacao a base da branch em origin/main, contando o que foi
# commitado, o que nao foi e os arquivos novos. Sem argumento imprime um id que so depende do
# conteudo (vazio se nada mudou); com --diff imprime o diff.
set -euo pipefail
cd "${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel)}"
base=$(git merge-base origin/main HEAD)
# Indice temporario com a pasta como ela esta, sem tocar no indice real.
indice=$(mktemp)
trap 'rm -f "$indice"' EXIT
cp "$(git rev-parse --git-path index)" "$indice"
GIT_INDEX_FILE=$indice git add -A -- tests cypress
arvore=$(GIT_INDEX_FILE=$indice git write-tree)
if [ "${1:-}" = "--diff" ]; then
  git diff "$base" "$arvore" -- tests cypress
  exit 0
fi
git diff --quiet "$base" "$arvore" -- tests cypress && exit 0
git rev-parse "$arvore:tests" "$arvore:cypress" | sha256sum | cut -d' ' -f1
~~~

`.claude/hooks/exige-revisao-dos-testes.sh` (a trava, hook `Stop` da skill `/executar-plano`):

~~~bash
#!/usr/bin/env bash
# Hook Stop da skill executar-plano: nao deixa o turno acabar com testes alterados que o
# subagente revisor-de-testes ainda nao revisou.
cat > /dev/null # a entrada JSON do hook nao e usada
dir="${CLAUDE_PROJECT_DIR:-.}"
estado=$("$dir/.claude/hooks/estado-dos-testes.sh") || exit 0 # sem origin/main: nao bloqueia
[ -z "$estado" ] && exit 0 # nenhum teste mudou
selo="$(git -C "$dir" rev-parse --absolute-git-dir)/revisao-dos-testes"
[ "$(cat "$selo" 2>/dev/null)" = "$estado" ] && exit 0 # este estado ja foi revisado
echo "Os testes mudaram desde a ultima revisao. Chame o subagente revisor-de-testes (passo 8 de /executar-plano) e leve os achados ao relatorio." >&2
exit 2
~~~

`.claude/hooks/registra-revisao-dos-testes.sh` (o registro, hook do revisor):

~~~bash
#!/usr/bin/env bash
# Hook do revisor-de-testes (o Stop dele vira SubagentStop): grava qual estado dos testes foi
# revisado, para o hook Stop da skill executar-plano liberar o fim do turno.
cat > /dev/null
dir="${CLAUDE_PROJECT_DIR:-.}"
estado=$("$dir/.claude/hooks/estado-dos-testes.sh") || exit 0
printf '%s' "$estado" > "$(git -C "$dir" rev-parse --absolute-git-dir)/revisao-dos-testes"
~~~

Os três vão com permissão de execução (`chmod +x`; o git guarda o modo `100755`). Foram testados num clone descartável do repositório, chamando a trava como o Claude Code chama (JSON na entrada) e o registro no lugar do revisor:

| # | Situação | Trava |
| --- | --- | --- |
| 1 | nenhum arquivo mudou | libera |
| 2 | só código do app mudou | libera |
| 3 | um teste mudou, sem revisão | bloqueia |
| 4 | depois do revisor | libera |
| 5 | o teste mudou de novo | bloqueia |
| 6 | arquivo de teste novo, não rastreado | bloqueia |
| 7 | depois do revisor | libera |
| 8 | o mesmo estado, agora commitado | libera |
| 9 | sem `origin/main` (não dá para comparar) | libera |

O índice real do git não muda (o script usa um índice temporário).

O executor confere na documentação atual de subagentes ([code.claude.com/docs/en/sub-agents](https://code.claude.com/docs/en/sub-agents)) e de hooks ([code.claude.com/docs/en/hooks](https://code.claude.com/docs/en/hooks)) os campos do frontmatter (`tools`, `hooks`) e o formato do hook antes de criar os arquivos.

### 6.7 `.claude/settings.json` (novo)

~~~json
{
  "permissions": {
    "deny": ["Read(./.env)", "Read(./.env.local)"]
  }
}
~~~

O executor confere a sintaxe atual das regras de permissão em [code.claude.com/docs/en/settings](https://code.claude.com/docs/en/settings) (e em `permissions`, se for outra página) antes de criar o arquivo. Se já existir um `.claude/settings.json` na hora da execução, junta as chaves em vez de sobrescrever.

### 6.8 `eslint.config.mjs`: `.skip` no bloco "Testes (Jest) e Cypress"

No `no-restricted-properties` que já barra `.only`, acrescentar:

~~~js
// Teste pulado esconde regra. A unica excecao e o bug fora do escopo, que fica registrado.
{ object: "it", property: "skip", message: SKIP_MSG },
{ object: "test", property: "skip", message: SKIP_MSG },
{ object: "describe", property: "skip", message: SKIP_MSG },
{ object: "context", property: "skip", message: SKIP_MSG },
~~~

com `SKIP_MSG = "Nao pule teste. Bug fora do escopo: it.failing no Jest; no Cypress, eslint-disable-next-line com o item de docs/verificacoes/testes/relatorio.md."`. E, em `cypress/component/PhotoLightbox.cy.tsx`, logo acima do `it.skip`:

~~~ts
// eslint-disable-next-line no-restricted-properties -- GAP: docs/verificacoes/testes/relatorio.md, lacunas de acessibilidade
~~~

### 6.9 `docs/guias/guia-de-testes.md`: seção nova "Testes honestos" (depois de "Convenções")

Repete as regras de "Testes honestos" do `CLAUDE.md` e de `.claude/rules/testes.md` com o porquê de cada uma e exemplos de antes/depois, por exemplo:

~~~ts
// Errado: o teste passou a aceitar qualquer status depois que a rota comecou a devolver 500.
expect(res.status).toBeGreaterThanOrEqual(200);

// Certo: a regra diz que jogador sem inscricao nao registra gol.
expect(res.status).toBe(403);
expect(res.json).toEqual({ error: "..." }); // a mensagem que o plano define
~~~

~~~ts
// Errado: o esperado recalculado com a funcao do proprio app (o teste nunca falha).
expect(tela).toBe(calcularMmr(jogador));

// Certo: o esperado vem do gabarito do cenario.
expect(tela).toBe(dados.mmrEsperado);
~~~

E o fluxo do bug fora do escopo (`it.failing` + registro; no Cypress, `it.skip` com o `eslint-disable`), apontando os exemplos reais de `tests/integration/api/players.test.ts` e `cypress/component/PhotoLightbox.cy.tsx`. A mensagem de erro do exemplo usa um texto real do app, conferido pelo executor. Link para a seção no "Mapa" do topo do guia, e uma linha dizendo que a versão curta, para agentes, está em `.claude/rules/testes.md`.

---

## 7. Arquivos e o que muda em cada um

| Arquivo | Mudança |
| --- | --- |
| `CLAUDE.md` | Substituído pelo texto da 6.1 (< 200 linhas). Bloco do Next.js idêntico. |
| `.claude/rules/testes.md` | Novo (6.2). |
| `.claude/skills/escrever-plano/SKILL.md` | Novo (6.3). |
| `.claude/skills/escrever-plano/modelo-de-plano.md` | Novo (6.4). |
| `.claude/skills/executar-plano/SKILL.md` | Novo (6.5). |
| `.claude/agents/revisor-de-testes.md` | Novo (6.6). |
| `.claude/hooks/estado-dos-testes.sh`, `exige-revisao-dos-testes.sh`, `registra-revisao-dos-testes.sh` | Novos, executáveis (6.6). |
| `.claude/settings.json` | Novo (6.7). |
| `eslint.config.mjs` | `.skip` restrito (6.8). |
| `cypress/component/PhotoLightbox.cy.tsx` | Uma linha de `eslint-disable` com o motivo (6.8). |
| `docs/guias/guia-de-testes.md` | Seção "Testes honestos" e link no "Mapa" (6.9). |
| `README.md` | Só se ele listar os guias ou a pasta `.claude/`: acrescentar o que é novo. O executor confere. |
| `docs/guias/guia-de-planos.md` | **Não** é criado (D1 = A). |
| Memória do Claude (`~/.claude/.../memory/`) | Não muda. |

---

## 8. Cenários de aceite

**Cenário 1: o agente começa uma funcionalidade nova**
Dado um agente numa sessão nova
Quando o Gabriel pede um plano para uma funcionalidade
Então a skill `escrever-plano` carrega (pelo `/escrever-plano` ou pela descrição)
E o plano sai com pesquisa de mercado com fontes, documentação consultada com versão, dependências novas (ou "nenhuma"), decisões com `[x]`, cenários BDD e plano de testes por camada.

**Cenário 2: o agente vai usar uma API do Prisma**
Dado que a tarefa usa uma API do Prisma
Quando o agente vai escrever o código
Então o `CLAUDE.md` diz para conferir a versão instalada, ler o que vem no pacote e, se faltar, a documentação dessa versão, nessa ordem
E para registrar pacote, versão e link.

**Cenário 3: o agente quer uma biblioteca nova**
Dado que a implementação ficaria mais simples com um pacote novo
Quando o agente decide propor o pacote
Então o `CLAUDE.md` diz que o pedido vai no plano, na seção "Dependências novas", e vira uma decisão `D`
E a skill `escrever-plano` lista os critérios do pedido.

**Cenário 4: um teste novo falha**
Dado um teste escrito a partir de um cenário BDD
Quando ele falha contra a implementação
Então o `CLAUDE.md` diz que o suspeito é o código e que mudar a expectativa exige uma regra do plano, registrada no relatório
E, ao abrir o arquivo do teste, `.claude/rules/testes.md` carrega com a lista do que é proibido.

**Cenário 5: o teste revela um bug de outra área**
Dado um teste que expõe um bug fora do escopo da tarefa
Quando o agente decide o que fazer
Então o `CLAUDE.md` manda registrar em `docs/verificacoes/testes/relatorio.md` e marcar com `it.failing` (Jest) ou `it.skip` (Cypress)
E um `.skip` sem `eslint-disable` com motivo faz o `npm run lint` falhar.

**Cenário 6: correção de bug**
Dado um pedido de correção de bug
Quando o agente começa
Então o `CLAUDE.md` diz que ele escreve o teste de regressão primeiro e mostra a falha antes da correção.

**Cenário 7: fim da tarefa**
Dado um agente que terminou a implementação
Quando ele confere se pode dar por concluído
Então há um checklist único no `CLAUDE.md` com lint, typecheck, testes, plano de testes, verificação, relatório com evidência e segredos
E, num plano, o revisor de testes rodou sobre o estado final dos testes.

**Cenário 8: o revisor pega um teste afrouxado**
Dado um diff em que um teste existente trocou `toBe(403)` por `toBeGreaterThanOrEqual(200)` sem mudança de regra no plano
Quando o subagente `revisor-de-testes` revisa
Então ele aponta o achado como "bloqueia", com arquivo e linha.

**Cenário 9: o agente tenta ler o `.env`**
Dado uma sessão no projeto
Quando o agente usa a ferramenta de leitura no `.env`
Então o Claude Code nega a leitura.

**Cenário 10: o arquivo continua enxuto e coerente**
Dado o `CLAUDE.md` atualizado
Então ele tem menos de 200 linhas
E o bloco do Next.js está idêntico ao de antes
E todo link relativo novo abre um arquivo que existe
E nenhuma regra nova contradiz uma antiga (padrão de commit, organização do `docs/`, `it.failing` em uso)
E nenhuma armadilha do `CLAUDE.md` antigo se perdeu (está no novo ou em `.claude/rules/testes.md` ou na skill `executar-plano`).


**Cenário 11: o agente tenta encerrar sem a revisão**
Dado uma execução de plano com `/executar-plano`
E um teste alterado depois da última revisão (ou nunca revisado)
Quando o agente termina de responder
Então o hook `Stop` da skill bloqueia o fim do turno e manda chamar o `revisor-de-testes`
E, depois que o revisor roda sobre aquele estado, o turno pode acabar
E, se nenhum teste mudou em relação à `origin/main`, o hook não bloqueia.

---

## 9. Ordem de execução e commits

Branch nova a partir da `origin/main` atualizada, como diz o `CLAUDE.md`: `docs/claude-md-pesquisa-e-testes`.

1. `docs(planos): adiciona o plano de atualizacao do CLAUDE.md` (este arquivo, já revisado pelo Gabriel).
2. `chore(lint): proibe pular teste sem registrar o motivo` (6.8: `eslint.config.mjs` e `PhotoLightbox.cy.tsx`).
3. `docs(testes): adiciona a secao de testes honestos ao guia de testes` (6.9).
4. `docs(claude): adiciona a regra de testes, as skills de plano e o revisor de testes` (6.2 a 6.6, com os hooks da revisão).
5. `chore(claude): bloqueia a leitura do .env pelo agente` (6.7).
6. `docs: enxuga o CLAUDE.md e acrescenta pesquisa, documentacao e testes honestos` (6.1).

O `CLAUDE.md` vai por último porque aponta para arquivos que os commits anteriores criam. Stage por caminho explícito (`git add CLAUDE.md .claude/rules/testes.md ...`), nunca `git add docs/` nem `git add .claude/`. Sem push e sem PR.

---

## 10. Verificação

Não há tela; a verificação é de texto, de links, do lint, dos scripts dos hooks e do carregamento no Claude Code.

1. **Bloco do Next.js:** `diff <(git show origin/main:CLAUDE.md | sed -n '/^## Next.js 16/,$p') <(sed -n '/^## Next.js 16/,$p' CLAUDE.md)` sem saída.
2. **Tamanho:** `wc -l CLAUDE.md` < 200; `wc -l .claude/skills/*/SKILL.md` < 500 cada.
3. **Links:** para cada `](caminho)` nos arquivos novos e alterados, `test -e` no caminho (relativo à pasta do arquivo, sem a âncora). Âncoras citadas (`#testes-honestos`) existem no destino.
4. **Arquivos e comandos citados existem:** `tests/integration/api/players.test.ts`, `cypress/component/PhotoLightbox.cy.tsx`, `docs/verificacoes/testes/relatorio.md` (e a seção "Bugs e lacunas encontrados pelos testes"), `node_modules/next/dist/docs/`, os arquivos do exemplo da 6.4, os scripts do `package.json` citados.
5. **Nenhuma armadilha perdida:** cada bullet de "Testes: armadilhas" e "Ambiente local: armadilhas" e cada item de "Como trabalhar com os planos" do `CLAUDE.md` da `origin/main` aparece no `CLAUDE.md` novo, em `.claude/rules/testes.md` ou em `.claude/skills/executar-plano/SKILL.md`. Tabela no relatório: item antigo -> onde está agora.
6. **Lint:**
   - `npm run lint` passa com a mudança.
   - Prova de que a regra morde: um arquivo temporário `tests/unit/tmp-skip.test.ts` com `it.skip("x", () => {})` faz `npx eslint tests/unit/tmp-skip.test.ts` falhar com a mensagem nova; com a linha de `eslint-disable ... -- motivo` acima, passa. O arquivo é apagado depois e não entra em commit.
7. **Carregamento no Claude Code** (o Gabriel faz, numa sessão nova, e o executor lista os passos no relatório):
   - `/context`: o `CLAUDE.md` aparece nos arquivos de memória; `.claude/rules/testes.md` **não** aparece.
   - Pedir ao agente para ler `tests/integration/api/players.test.ts` e rodar `/context` de novo: agora a regra aparece.
   - `/escrever-plano` e `/executar-plano` aparecem no menu `/`; `/agents` lista o `revisor-de-testes`.
   - Pedir para ler o `.env`: negado (cenário 9).
   - `/doctor prompt-audit`, se a versão instalada tiver: sem instrução contraditória nem arquivo inexistente.
8. **Scripts dos hooks:** `bash -n` nos três; depois, num clone descartável (`git clone` do repositório numa pasta temporária, com `git update-ref refs/remotes/origin/main HEAD`), as nove situações da tabela da 6.6, com o resultado de cada uma no relatório. O índice real do clone não muda (`git diff --cached --quiet`).
9. **Trava ao vivo** (o Gabriel faz, numa sessão nova): `/executar-plano` com um plano pequeno, alterar um teste e deixar o agente encerrar: o turno continua com a mensagem da trava; depois do revisor, encerra (cenário 11). `/hooks` mostra o hook `Stop` só depois de a skill ser chamada.
10. **Revisor:** com um commit temporário (ou alteração não commitada) que troca um `toBe(403)` por `toBeGreaterThanOrEqual(200)` num teste existente, chamar o `revisor-de-testes` como a skill manda e conferir que ele aponta o achado (cenário 8). Desfazer a alteração depois.
11. **Leitura de ponta a ponta** do `CLAUDE.md` contra os cenários 1 a 11, marcando onde cada um é atendido (arquivo, seção) no relatório.
12. **Line endings:** `git ls-files --eol CLAUDE.md .claude docs/guias/guia-de-testes.md eslint.config.mjs`: tudo LF.

---

## 11. Riscos e alternativas descartadas

- **A skill não carregar quando deveria.** A descrição de uma skill decide se o agente a usa sozinho. Mitigação: as descrições começam pelo caso de uso ("Escreve o plano...", "Executa um plano..."), o `CLAUDE.md` cita as duas skills pelo nome no fluxo, e o Gabriel pode chamá-las com `/`.
- **A regra de testes não carregar** se o agente nunca abrir um arquivo de teste (por exemplo, só rodar a suíte). Por isso o núcleo dos testes honestos (o suspeito é o código; mudar expectativa exige regra) fica no `CLAUDE.md`, e só a lista detalhada vai para a regra com `paths`.
- **A trava pede revisão no meio da execução.** Se o agente precisar parar para perguntar algo ao Gabriel depois de mexer em testes, o hook `Stop` manda rodar o revisor antes. Custa uma revisão a mais, mas não trava a conversa: o revisor roda e a pergunta sai. Se algo der errado em laço, o Claude Code libera depois de 8 bloqueios seguidos sem chamada de ferramenta (R11).
- **A trava só existe com a skill.** Ela mora no frontmatter de `/executar-plano`: se o plano for executado sem a skill carregar, não há trava (sobra o passo do checklist). Pôr o hook em `.claude/settings.json` valeria para toda sessão, mas pediria revisão até numa correção de um teste só, fora de um plano. Fica como sugestão se a trava se mostrar útil (seção 12).
- **Hooks de projeto dependem da confiança na pasta.** Os hooks da skill e do subagente só rodam depois que o Gabriel aceita o diálogo de confiança do projeto, como os de `.claude/settings.json`.
- **`CLAUDE.local.md` para o "Ambiente local", descartado.** A documentação sugere o `CLAUDE.local.md` (fora do git) para o que é pessoal, e as armadilhas de ambiente valem só para esta máquina. Mas a mesma documentação avisa que esse arquivo existe só na worktree em que foi criado, e o app desktop costuma abrir sessões em worktrees: as armadilhas sumiriam justamente nelas. Ficam no `CLAUDE.md`.
- **Imports com `@`, descartados.** Eles carregam o arquivo junto, não economizam contexto (R9). Os guias continuam como link comum.
- **Memória automática repete regras.** A memória do Claude tem notas sobre o `[x]` e o stage explícito, que também estão no `CLAUDE.md`. Não atrapalha (não contradiz); limpar fica fora do escopo.

---

## 12. Fora do escopo

- Reescrever planos antigos para o modelo novo (eles são registro histórico).
- Hook `Stop` com lint e typecheck (só entra se a D10 for B).
- Levar a trava da revisão para `.claude/settings.json`, valendo em toda sessão (hoje ela vale só dentro de `/executar-plano`).
- Instalar o Context7 (só entra se a D3 for B ou C).
- Mudar o CI ou a cobertura.
- Uma skill para subir o servidor local e verificar no navegador (as armadilhas de "Ambiente local" são um procedimento e poderiam virar skill). Fica como sugestão se o `CLAUDE.md` voltar a crescer.

---

## 13. Relatório final

1. Decisões seguidas (D1 a D11, com a opção `[x]`) e as que não puderam ser.
2. Lista de commits.
3. Cenários 1 a 11: onde cada um é atendido (arquivo, seção) e o resultado das verificações práticas (lint, scripts dos hooks, revisor, leitura do `.env`).
4. Resultado da verificação da seção 10 (bloco do Next, tamanho, links, armadilhas sem perda, lint, line endings), com o resumo da saída dos comandos.
5. Os passos de 10.7 e 10.9 para o Gabriel conferir o carregamento e a trava.
6. Documentação do Claude Code consultada na execução (páginas e o que confirmaram: campos de frontmatter, sintaxe de permissão).
7. Ajustes de texto feitos por conta própria e o porquê.
8. Sugestões de próximas tarefas.

---

## 14. Fontes

Documentação oficial do Claude Code, lida em 11/12/2026:

- [Memory: How Claude remembers your project](https://code.claude.com/docs/en/memory): locais do `CLAUDE.md`, meta de 200 linhas, imports com `@`, comentários HTML, `.claude/rules/` com `paths`, `CLAUDE.local.md` e worktrees, `/context`, `/doctor prompt-audit`.
- [Best practices](https://code.claude.com/docs/en/best-practices): o que incluir e o que deixar fora do `CLAUDE.md`, procedimentos em skills, regras sem exceção em hooks e permissões, ênfase que não ajuda, verificação com evidência, revisor em subagente, especificar antes e construir em sessão nova.
- [Skills](https://code.claude.com/docs/en/skills): local e frontmatter (`name`, `description`, `argument-hint`, `disable-model-invocation`), carregamento sob demanda, limite de 500 linhas, arquivos de apoio.
- [Hooks guide](https://code.claude.com/docs/en/hooks-guide): eventos, configuração em `.claude/settings.json`, bloqueio com código de saída 2.

Lida em 14/12/2026:

- [Hooks reference](https://code.claude.com/docs/en/hooks): quando o `Stop` dispara e o limite de 8 bloqueios seguidos, entrada do `SubagentStop` (`agent_type`), hooks no frontmatter de skill (ativos depois de chamada, removidos no `/clear`) e de subagente (`Stop` vira `SubagentStop`), hooks do tipo `prompt` e `agent` (experimentais, 60 s, resposta `ok`/`reason`), `CLAUDE_PROJECT_DIR`.

A conferir pelo executor antes de criar os arquivos correspondentes: [Subagents](https://code.claude.com/docs/en/sub-agents) (6.6) e [Settings](https://code.claude.com/docs/en/settings) (6.7).
