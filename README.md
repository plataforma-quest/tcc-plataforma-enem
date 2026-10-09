# Plataforma de Questões para ENEM e Vestibulares

MVP do TCC — ETEC Abdias do Nascimento, 2026. Backend Node.js/TypeScript, Express 4, Prisma 6 e PostgreSQL, com interface responsiva de demonstração servida pelo próprio backend.

## O que está disponível

- Cadastro, login, logout revogável e edição do nome.
- Catálogo ENEM.dev validado, com filtros por ano, área e idioma.
- Simulados de até 50 questões, uma tentativa por simulado, prazo no servidor e respostas salvas individualmente.
- Correção, histórico, estatísticas, XP e ranking simples.
- Snapshot do conteúdo e gabarito; mídias arquivadas localmente.
- Testes unitários, integração PostgreSQL e fluxo de navegador desktop/mobile.

O escopo atual é voltado a estudantes, sem cadastro por professores, salas virtuais ou editor de questões. A correção utiliza acertos, sem TRI. Os resultados exibem o gabarito; a fonte inicial não fornece resoluções comentadas.

## Começar sem Docker — recomendado para demonstração

Pré-requisitos: **Node.js 22+**, npm e internet para instalar dependências/importar questões. O PostgreSQL incluído é exclusivo de desenvolvimento (binários obtidos pelo pacote `embedded-postgres`).

Na raiz do projeto:

```sh
npm ci
npm run env:init
npm run db:local
```

Mantenha esse terminal aberto. `env:init` gera uma senha aleatória em `.env`, sem exibi-la e sem sobrescrever um arquivo existente. O banco fica em `storage/postgres/`, persiste entre execuções e aceita conexões somente em loopback. Ctrl+C encerra o processo sem remover os dados. Uma segunda execução recusa uma porta já ocupada.

**Em outro terminal**, na mesma pasta:

```sh
npm run db:generate
npm run db:deploy
npm run questions:import -- --year 2023 --limit 40 --language ingles
npm run dev
```

Acesse **http://localhost:3333** e crie sua conta. O importador procura uma amostra distribuída entre as quatro áreas, rejeita registros inválidos e respeita o limite externo. Pode levar alguns minutos. Uma reimportação atualiza o catálogo sem duplicar identidades nem alterar simulados existentes.

Se o catálogo estiver vazio, a interface explica como importar. Quantidades acima do disponível para um filtro são rejeitadas com HTTP 422.

### Com Docker ou PostgreSQL já instalado

Alternativa ao `db:local`:

```sh
npm run env:init
docker compose up -d --wait db
```

Depois siga geração, migrations, importação e servidor acima. **Não execute Docker e db:local na mesma porta.** Para banco próprio, configure `.env` a partir de `.env.example`, utilizando PostgreSQL com encoding UTF8. A migration é aditiva; se houver dados antigos, leia [banco-de-dados.md](docs/banco-de-dados.md) antes de aplicar.

### Verificações

```sh
npm run typecheck
npm test
npm run test:integration
npx playwright install chromium
npm run test:browser
```

`npm test` executa testes sem rede externa; os testes PostgreSQL são pulados quando `TEST_DATABASE_URL` não está definida. `test:integration` aplica migrations e executa a integração obrigatoriamente em um banco separado `_test`, criado pelo `db:local`. Por padrão deriva esse nome da `.env` em desenvolvimento. Veja [testes.md](docs/testes.md).

`GET /health` deve retornar `{ "status": "ok", "database": "connected" }`. Apenas o log de startup não substitui esse teste.

### Build

```sh
npm run build
npm start
```

O build gera `dist/`; mantenha também `public/` para servir a interface. `npm run dev` não verifica tipos. `npm run prisma:studio` abre o banco.

## Documentação

- [Arquitetura e segurança](docs/arquitetura.md)
- [Banco e DER](docs/banco-de-dados.md)
- [Contrato da API e exemplos](docs/api.md)
- [Integrações externas](docs/integracoes-externas.md)
- [Roadmap, escopo e pendências](docs/roadmap.md)
- [Testes e resultados verificados](docs/testes.md)

## Desenvolvimento em equipe

A branch `main` reúne as versões estáveis. Desenvolva funcionalidades em branches `feat/nome-da-funcionalidade` e correções em `fix/nome-do-problema`. Abra um pull request para `main`, descreva as mudanças e registre as verificações executadas antes de integrar.

## Equipe

- Pedro Henrique
- Raphael Delfino
- Ryan Wallace
- Thiago Rodrigues

Não versionar `.env`, `storage/`, credenciais ou dados de usuários. Em produção use PostgreSQL administrado, HTTPS e armazenamento persistente de mídias; não execute o PostgreSQL embutido de desenvolvimento.
