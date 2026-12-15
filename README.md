# Voa Craque

## Índice

- [Sobre o projeto](#sobre-o-projeto)
- [Dependências](#dependências)
  - [Infraestrutura](#infraestrutura)
  - [Dependências de produção](#dependências-de-produção)
  - [Dependências de desenvolvimento](#dependências-de-desenvolvimento)
- [Subir](#subir)
  - [Desenvolvimento](#desenvolvimento)
  - [Desenvolvimento com Docker (hot-reload)](#desenvolvimento-com-docker-hot-reload)
  - [Seed de teste (pelada com 19 jogadores)](#seed-de-teste-pelada-com-19-jogadores)
  - [Seed do piloto (Pelada UFPB)](#seed-do-piloto-pelada-ufpb)
- [Variáveis de ambiente](#variáveis-de-ambiente)
  - [Login com Google](#login-com-google)
- [Autenticação e sessão](#autenticação-e-sessão)
- [Alterar e recuperar senha](#alterar-e-recuperar-senha)
- [Papéis](#papéis)
- [Auditoria](#auditoria)
- [Suposições assumidas](#suposições-assumidas)
- [Testes](#testes)

## Sobre o projeto

O **Voa Craque** é uma aplicação web para **auxiliar no gerenciamento de peladas de futsal**.
Ele tira da planilha e do grupo de WhatsApp o trabalho do organizador e dá ao jogador um
lugar só para acompanhar tudo:

- **Inscrição com pagamento**: o jogador se inscreve na pelada e anexa o comprovante; o
  organizador confirma o pagamento.
- **Sorteio de times equilibrados**: os times saem balanceados por estrelas, altura e peso,
  com reservas e a possibilidade de sortear de novo.
- **Painel ao vivo**: o organizador opera a partida (placar, cronômetro, fila de times) pelo
  celular, com o polegar, e os jogadores acompanham em tempo real.
- **Ranking e estatísticas**: gols e desempenho dos jogadores calculados a partir das
  partidas encerradas.

Next.js 16 (App Router) + TypeScript + PostgreSQL, tudo em um `docker compose`.

## Dependências

Versões conforme o `package.json` (as faixas `^` aceitam atualizações compatíveis). O que
for instalado de fato fica travado no `package-lock.json`.

### Infraestrutura

| Item | Versão | Para que serve |
| --- | --- | --- |
| Node.js | 24 (imagem `node:24-bookworm-slim`) | Runtime da aplicação |
| PostgreSQL | 17 (`postgres:17-alpine`) | Banco de dados |
| Docker e Docker Compose | — | Sobe o app e o banco; necessário também para os testes E2E |
| Caddy | 2 (`caddy:2-alpine`) | Proxy reverso com HTTPS em produção |

### Dependências de produção

| Pacote | Versão | Para que serve |
| --- | --- | --- |
| `next` | 16.3.5 | Framework web (App Router, Server Actions, route handlers) |
| `react`, `react-dom` | 19.3.0 | Interface |
| `@prisma/client`, `@prisma/adapter-pg` | 7.10.0 | ORM e driver do PostgreSQL |
| `zod` | ^3.25.76 | Validação de formulários e entradas das APIs |
| `jose` | ^6.2.12 | Assinatura e verificação do JWT da sessão |
| `bcryptjs` | ^3.0.3 | Hash das senhas |
| `arctic` | ^3.7.0 | Fluxo OAuth do login com Google |
| `nodemailer` | ^8.0.11 | Envio de e-mail (recuperação de senha) via SMTP |
| `sharp` | ^0.35.4 | Redimensiona a foto de perfil para WebP 512×512 |
| `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner` | ^3.x | Armazenamento dos arquivos no S3 e URLs assinadas |
| `lucide-react` | ^1.45.0 | Ícones |
| `clsx`, `tailwind-merge` | ^2.1.1, ^3.4.0 | Composição de classes CSS |
| `dotenv` | ^18.0.1 | Carrega o `.env` na configuração do Prisma |

### Dependências de desenvolvimento

| Pacote | Para que serve |
| --- | --- |
| `typescript` (5.9.3), `@types/*` | Tipagem estática |
| `tailwindcss`, `@tailwindcss/postcss` | Estilização (Tailwind CSS 4) |
| `prisma` (7.10.0) | CLI: migrations, geração do client |
| `tsx` | Executa os seeds e scripts em TypeScript |
| `eslint`, `eslint-config-next`, `typescript-eslint` | Lint |
| `jest`, `jest-environment-jsdom`, `@types/jest` | Testes unitários, de componente e de integração |
| `@testing-library/react`, `/dom`, `/jest-dom`, `/user-event` | Utilitários de teste de componentes |
| `cypress`, `@testing-library/cypress` | Testes de componente no navegador e E2E |

## Subir

```bash
docker compose up --build
```

Isso levanta o Postgres, aplica as migrations, roda o seed e serve a aplicação em
http://localhost:3000. O seed é idempotente: subir de novo não duplica nada.

Credenciais criadas pelo seed:

O login é por **username** + senha; o e-mail só identifica a conta.

| Papel | Username | E-mail | Senha |
| --- | --- | --- | --- |
| Superadmin | `super` | `super@voacraque.app` | `VoaCraque123!` |
| Organizador | `organizador` | `organizador@voacraque.app` | `VoaCraque123!` |
| Jogadores (20) | `nome.sobrenome` | `nome.sobrenome@voacraque.app` | `VoaCraque123!` |

Os jogadores de exemplo seguem o padrão do nome, como o username `gabriel.marques`.
Eles já estão inscritos na pelada "Pelada de quinta", pronta para sortear os times.

### Desenvolvimento

```bash
cp .env.example .env
docker compose up -d db
npm install
npm run db:generate
npm run db:deploy
npm run db:seed
npm run dev
```

O projeto usa o Prisma 7: o client é gerado em `src/generated/prisma` (fora do git), então
rode `npm run db:generate` depois do `npm install` e sempre que o `prisma/schema.prisma` mudar.
A URL do banco e o comando de seed ficam em `prisma.config.ts`.

### Desenvolvimento com Docker (hot-reload)

Para rodar tudo (app + banco) em container, mas com o código do host montado e o
`next dev` reagindo em tempo real:

```bash
cp .env.example .env
docker compose -f docker-compose.dev.yml up --build
```

Isso usa o `Dockerfile.dev`, roda `npm ci` e `prisma generate` dentro da imagem (Linux),
aplica as migrations e sobe o `next dev` na porta 3000. `node_modules`, `.next` e
`src/generated` ficam em volumes anônimos, então o que foi instalado/gerado dentro do
container não é sobrescrito pelo que existe no host — importante porque os binários do
Prisma e de dependências nativas são específicos da plataforma. O resto do código é
montado do host, então qualquer alteração salva aparece imediatamente no navegador.

A seed roda a cada subida e é idempotente. No dev ela cria só o superadmin de teste
(`super` / `VoaCraque123!`, sobrescrevíveis por `SUPERADMIN_USERNAME` e `SUPERADMIN_PASSWORD`
no `.env`), porque `SEED_SAMPLE_DATA` vale `false` por padrão aqui. Para criar também o
organizador, os 20 jogadores e a pelada de exemplo:

```bash
docker compose -f docker-compose.dev.yml exec -e SEED_SAMPLE_DATA=true app npm run db:seed
```

Se instalar ou remover uma dependência, refaça o build da imagem:

```bash
docker compose -f docker-compose.dev.yml up --build
```

### Seed de teste (pelada com 19 jogadores)

Além do seed principal, `prisma/seed-pelada-teste.ts` cria uma pelada de teste isolada,
sem misturar com os dados de exemplo do seed principal:

```bash
npm run db:seed:pelada-teste
```

Cria 19 jogadores (`jogadorteste1` a `jogadorteste19`, senha `Senhapadraoteste`, e-mail
`jogadortesteN@teste.com`, nome e sobrenome aleatórios, 10 deles com vulgo) e um admin
(`adminteste`, senha `adminteste`), todos inscritos e com pagamento confirmado na pelada
"Pelada Sesi 23/09" (23/09/2026 16h, local Sesi, times de 4, R$ 6 por jogador, partidas de
8 minutos, 2 gols encerram). É idempotente: rodar de novo não duplica nada.

Para aplicar no banco do `docker-compose.dev.yml` (o que o app containerizado realmente
usa) em vez do Postgres apontado pelo `DATABASE_URL` do host:

```bash
docker exec -it voacraque-app-dev npm run db:seed:pelada-teste
```

### Seed do piloto (Pelada UFPB)

`prisma/seed-piloto.ts` monta o piloto real:

```bash
npm run db:seed:piloto
```

Cria o superadmin `mizael` (`gabrielmzl100@gmail.com`), o organizador `ariel` (ADMIN) e 19 jogadores
(`diego`, `jotaum`, `matheus`, `paulo`, `iran`, `pedro`, `jotadois`, `dagoberto`, `wendel`, `guilherme`,
`walison`, `caio`, `marcone`, `samuel`, `joao`, `jean`, `john`, `caua`, `vinicius`). As senhas
provisórias estão no próprio arquivo: trocar depois do primeiro login. Só o mizael tem e-mail real;
os outros saem como `usuario@example.com` até cada um cadastrar o seu.

Também cria a pelada "Pelada UFPB" (30/09/2026 16h, Ginásio do Sesi, R$ 6, partidas de 8 minutos,
2 gols encerram, 20 vagas, times de 4, Pix `arielliragdrf@gmail.com`, criada pelo mizael) e inscreve
os 20 jogadores (mizael incluso, pagamento no local e pendente). O ariel organiza e **não** é
inscrito. Nenhum perfil de jogador é criado: cada um o monta no primeiro acesso. É idempotente e não
mexe em senha nem em pelada que já existem.

## Variáveis de ambiente

Estão todas em `.env.example`, com valores que funcionam sem edição.

| Variável | Para que serve |
| --- | --- |
| `DATABASE_URL` | Conexão do Postgres usada pelo Prisma fora do compose |
| `VOACRAQUE_DB_USER` / `_PASSWORD` / `_NAME` | Credenciais do container do banco |
| `VOACRAQUE_DB_PORT` | Porta do banco publicada no host (padrão do arquivo: `55432`) |
| `VOACRAQUE_APP_PORT` | Porta da aplicação no host |
| `AUTH_SECRET` | Assina o JWT do cookie de sessão e o state do login com o Google. Mínimo de 32 caracteres; gere com `openssl rand -base64 32`. Para trocar sem derrubar as sessões, mova o antigo para `AUTH_SECRET_1` (quem tem este valor assina sessão de qualquer usuário: nunca commite) |
| `AUTH_URL` | Origem pública da aplicação. Com `https://`, os cookies de sessão saem com `Secure` e o prefixo `__Host-`; também define o redirect URI do Google e o link do e-mail de redefinição de senha (`NEXTAUTH_URL` ainda é aceito) |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Login com Google (opcional). Sem as duas, o botão não aparece |
| `TRUST_PROXY_HOPS` | Quantos proxies confiáveis ficam na frente da aplicação; define o IP usado no rate limit e na auditoria (padrão `1`) |
| `SUPERADMIN_USERNAME` / `_EMAIL` / `_PASSWORD` / `_NAME` | Superadmin criado pelo seed (o login é o username; padrão `super`) |
| `SEED_SAMPLE_DATA` | `false` cria só o superadmin |
| `STORAGE_DRIVER` | `local` (volume do container) ou `s3` |
| `UPLOAD_DIR` | Pasta dos arquivos no driver local |
| `MAX_UPLOAD_MB`, `MAX_PHOTO_UPLOAD_MB` | Limite do comprovante (padrão 5 MB) e da foto de perfil (padrão 20 MB; a foto é reduzida no servidor para WebP 512×512) |
| `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Usados só quando `STORAGE_DRIVER=s3`. O bucket fica privado; os arquivos são sempre servidos por `/api/files` (que confere sessão e dono), nunca por link direto do bucket: o comprovante via URL assinada de 60s, a foto de perfil (WebP 512×512, cache imutável no navegador) lida pelo próprio servidor. Sem as duas credenciais, o SDK usa a IAM role da instância |
| `MAIL_DRIVER` | `console` (padrão: imprime a mensagem no log do servidor, fora de produção) ou `smtp` (envia de verdade) |
| `MAIL_FROM` | Remetente dos e-mails de recuperação de senha e avisos de segurança |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` | Usados só quando `MAIL_DRIVER=smtp`. `SMTP_SECURE=true` para a porta 465 (TLS direto); `false` para 587 (STARTTLS) |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Endpoint OTLP para onde o servidor envia traces (Grafana Cloud). Vazio (padrão) = telemetria desligada. Ver [`arquitetura-observabilidade.md`](docs/arquitetura/arquitetura-observabilidade.md) |
| `OTEL_EXPORTER_OTLP_HEADERS` | Cabeçalho de autenticação do endpoint (`Authorization=Basic ...`). É segredo: só no `.env` do host |
| `OTEL_EXPORTER_OTLP_PROTOCOL` | Protocolo do exportador; o compose fixa `http/protobuf` |
| `OTEL_SDK_DISABLED` | `true` desliga a telemetria mesmo com endpoint preenchido |
| `OTEL_TRACES_SAMPLER_ARG` | Fração de requisições traçadas, de 0 a 1 (padrão `1`; valor inválido vale `1`) |
| `OTEL_TRACE_SSE` | `true` volta a traçar a conexão ao vivo (SSE), descartada por padrão; só para investigar |
| `OTEL_ENVIRONMENT` | Ambiente marcado nos traces (`deployment.environment`; padrão `development`) |

O compose usa nomes próprios (`VOACRAQUE_*`) de propósito: `POSTGRES_PASSWORD` e afins
são comuns no ambiente da máquina e o Docker Compose dá precedência ao ambiente sobre
o `.env`, o que trocaria a senha do banco sem aviso.

### Login com Google

1. Em [console.cloud.google.com/apis/credentials](https://console.cloud.google.com/apis/credentials),
   crie um **ID do cliente OAuth** do tipo **Aplicativo da Web**.
2. Origem JavaScript autorizada: `http://localhost:3000`. URI de redirecionamento:
   `http://localhost:3000/api/auth/callback/google`. Em produção, as mesmas duas com o
   domínio público em `https`.
3. Na tela de consentimento, os escopos `openid`, `email` e `profile` bastam.
4. Preencha `AUTH_GOOGLE_ID` e `AUTH_GOOGLE_SECRET` no `.env` e reinicie a aplicação.

Quem entra pelo Google pela primeira vez ganha uma conta sem senha local e cai no
primeiro acesso com a foto do Google já preenchida. Se já existir uma conta de senha com
o mesmo e-mail, o Google é vinculado a ela, e a senha é **removida**: o cadastro por senha
não verifica e-mail, então essa senha pode ter sido criada por outra pessoa antes da dona
chegar. Daí em diante, essa conta entra só pelo Google. O perfil mostra as formas de
entrar de cada conta.

## Autenticação e sessão

A arquitetura completa (e o modelo para outros projetos) está em
[`docs/arquitetura/arquitetura-modulo-autenticacao.md`](docs/arquitetura/arquitetura-modulo-autenticacao.md). O
caminho que o código percorre, da conta nova até a inscrição numa pelada, está em
[`docs/arquitetura/jornada-autenticacao-ate-inscricao.md`](docs/arquitetura/jornada-autenticacao-ate-inscricao.md). O
essencial para operar:

- **Dois cookies.** `voacraque.session` é um JWT (HS256) de **15 minutos** que não tem linha
  nenhuma no banco: `getCurrentUser()` só confere a assinatura e lê o usuário. `voacraque.refresh`
  é um valor opaco de **7 dias** cujo hash fica em `RefreshToken`. Ambos são `HttpOnly` e
  `SameSite=Lax`; em https saem com `Secure` e o prefixo `__Host-`.
- **Só o `src/proxy.ts` renova**, e só quando o cookie de sessão falta ou está a menos de 60 s
  de vencer (nunca a cada requisição): troca o refresh por um par novo, na mesma família, e a
  requisição segue já autenticada. Vale para páginas, Server Actions e `/api/*`. A sessão cai
  após 7 dias sem uso.
- **Rotação com graça de 10 s e detecção de reuso.** Um refresh já rotacionado que volta depois
  de 10 s é tratado como roubo: a família daquele login cai e o evento `refresh_token_reuse`
  vai para o log. Dentro dos 10 s é concorrência normal (`refresh_token_grace_reuse`); um
  refresh revogado por logout ou troca de senha gera só `refresh_token_revoked_use`, sem alarme.
- **Limite conhecido:** o cookie de sessão não é revogável nos seus 15 minutos. O logout revoga o
  refresh na hora, mas uma cópia do cookie de sessão vale até vencer.
- Eventos de segurança saem no stderr como JSON de uma linha (`"type":"security"`), prontos
  para filtro e alarme.
- Refresh tokens expirados ou revogados há mais de 30 dias são apagados no boot do container e
  por `npm run db:purge-tokens` (vale agendar diariamente).
- Detalhes, decisões e fluxos: [`docs/arquitetura/arquitetura-sessao-jwt.md`](docs/arquitetura/arquitetura-sessao-jwt.md).
- **Ao publicar esta versão, todo mundo precisa entrar de novo uma vez**: os cookies do Auth.js
  deixam de valer (ficam órfãos no navegador e expiram sozinhos).

## Alterar e recuperar senha

Quem tem senha local (`hasPassword`) troca a senha logado em `/profile`, informando a
senha atual; a troca revoga os refresh tokens de todos os aparelhos e abre uma sessão nova neste; os
*outros* aparelhos são encerrados **em até 15 minutos** (quando o cookie de sessão deles vence). Quem esqueceu a senha pede um link em `/forgot-password`: a resposta é
sempre a mesma frase neutra, exista ou não conta com aquele e-mail (a diferença vai só
para o log de segurança), e todo o trabalho que revelaria a existência da conta
(consulta, emissão do token, envio do e-mail) roda depois da resposta já ter saído
(`after()`), para não vazar pela latência. O link em `/reset-password` vale por 30
minutos, funciona uma única vez e, ao ser usado, revoga **todas** as sessões do usuário
(em até 15 minutos; nenhuma é aberta automaticamente) e marca o e-mail como verificado. Conta só-Google
(sem `passwordHash`) não ganha senha por nenhum dos dois fluxos. Toda troca ou
redefinição dispara um e-mail curto avisando o dono da conta.

Com `MAIL_DRIVER=console` (padrão fora de produção), o e-mail não é enviado de verdade:
a mensagem inteira, inclusive o link, aparece no log do servidor. Em produção com esse
driver, nada é impresso — só um aviso de que o e-mail não saiu.

## Papéis

**Superadmin** — um só, criado pelo seed. Liga e desliga o acesso público (com o site
desligado, todo mundo menos ele vê a página de manutenção), abre e fecha as inscrições,
muda o papel dos outros e consulta o log de auditoria.

**Organizador (admin)** — cria e edita peladas, confirma pagamento na mão, define
estrelas, sorteia e monta times, opera o painel ao vivo e encerra a pelada.

**Jogador (user)** — edita o próprio perfil, se inscreve, acompanha a partida ao vivo e
vê o ranking. Não define as próprias estrelas.

A autorização é aplicada duas vezes: o proxy (`src/proxy.ts`) barra quem não tem cookie de
sessão, e cada route handler e página confere sessão e papel de novo no banco
(`requireUser`, `pageAdmin`...), porque o proxy sozinho não protege chamada direta à API.
Os menus escondem o que o papel não alcança, mas isso é só aparência: quem decide é o servidor.

## Auditoria

Toda mutação relevante passa por `recordAudit` e grava ator, papel, ação, entidade, id,
diferença antes/depois, IP, user agent e data. O superadmin consulta em
`/admin/auditoria` com filtro por ator, entidade, ação e período. O encerramento
automático pela virada do cronômetro aparece com ator "Sistema".

## Suposições assumidas

1. **Quem entra no sorteio**: todo inscrito cujo pagamento não foi recusado, incluindo
   quem vai pagar no local. Excluir os pendentes deixaria de fora metade do grupo antes
   do jogo começar. O painel mostra quem ainda está devendo.
2. **Quem fica de reserva** sai no sorteio, não por força: sortear de novo troca os
   reservas. Escolher sempre os mais fracos seria constrangedor e imprevisível.
3. **Times**: no máximo cinco (A a E). Sobrando gente para um sexto time, o excedente
   vai para a reserva.
4. **Estrelas**: 1 a 5 em passos de meia estrela, nascem `null`. Jogador sem avaliação
   entra no sorteio com a mediana do grupo e aparece marcado como "sem avaliação".
5. **Força do jogador**: estrelas pesam 80%, altura 12% e peso 8%. Altura e peso saturam
   entre 1,60 m e 1,95 m e entre 55 kg e 95 kg.
6. **Equilíbrio suficiente**: o refinamento por trocas para quando a diferença entre o
   time mais forte e o mais fraco cai abaixo de 0,75 ponto. Otimizar até o fim daria
   sempre o mesmo arranjo e tiraria a graça de sortear de novo.
7. **Fim da partida**: por gols ou pelo fim do cronômetro, o que vier primeiro. Empate
   no fim do tempo tira os dois times; entram as duas próximas equipes da fila.
8. **Fim por tempo** é detectado pelo canal ao vivo, que checa o relógio a cada segundo.
   A aplicação roda em uma instância só, com trava em memória para duas conexões não
   encerrarem a mesma partida.
9. **Desfazer** um gol que encerrou a partida reabre a partida pausada, desfaz o giro da
   fila e apaga a partida seguinte que tinha sido montada. A fila anterior fica guardada
   em `Match.queueSnapshot`.
10. **Estatísticas** contam só partidas encerradas, igual ao que o painel mostra.
11. **Pagamento** não tem integração bancária: o comprovante é um arquivo anexado e o
    organizador confirma na mão. Comprovante só é visível para o dono e para os
    organizadores.
12. **Arquivos** ficam em volume local por padrão. `STORAGE_DRIVER=s3` sobe para um
    bucket da AWS; o driver local mantém o `docker compose up` funcionando sem conta na
    nuvem.
13. **E-mail só para senha**: o único uso de e-mail no projeto é a recuperação de senha
    (`/forgot-password` → `/reset-password`) e o aviso de senha alterada; não há
    verificação de e-mail no cadastro, nem redefinição pelo superadmin, nem "definir
    primeira senha" para quem só entra pelo Google (essa conta não tem `passwordHash` e
    continua entrando só pelo Google). Sem SMTP configurado (`MAIL_DRIVER=console`, o
    padrão), o link de redefinição sai no log do servidor em vez de numa caixa de
    entrada de verdade.
14. **Porta do banco**: o `.env.example` publica o Postgres em `55432` porque a máquina
    de desenvolvimento já tinha um Postgres nativo ocupando 5432. Dentro do compose a
    aplicação sempre fala com `db:5432`.

## Testes

Jest (unitário, componente e integração com Postgres real) e Cypress (componente e E2E). Guia
completo, com convenções e como escrever cenários: [docs/guias/guia-de-testes.md](docs/guias/guia-de-testes.md).

```bash
npm run test:db:up      # Postgres descartável dos testes (porta 55433), uma vez
npm test                # os três projetos do Jest
npm run test:unit       # unitário + componente, sem banco
npm run test:coverage   # com cobertura e a trava de 70% (verificada em scripts/check-coverage.mjs)
npm run cy:component    # Cypress Component Testing (navegador de verdade)
npm run test:e2e        # imagem Docker do deploy + Cypress E2E na porta 3100 (precisa de Docker)
npm run typecheck       # app, testes e Cypress
npm run lint            # ESLint (sem warnings); npm run lint:fix corrige o que for automatico
```

Os testes nunca falam com S3, SMTP, Google nem com o banco de desenvolvimento: o
`tests/setup/env.ts` zera essas variáveis e o `globalSetup` aborta se o banco não terminar em
`_test`. O CI (`.github/workflows/ci.yml`) roda tudo em todo pull request para a `main`, e o ruleset da `main` só libera o merge com os
cinco jobs verdes; o deploy (push na `main`) não roda a suíte de novo.

Verificação de tipos e lint:

```bash
npm run typecheck
npm run lint
```
