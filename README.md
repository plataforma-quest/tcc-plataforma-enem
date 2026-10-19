# Noesis — Plataforma de preparação para o ENEM

MVP do TCC — ETEC Abdias do Nascimento, 2026. Backend Node.js/TypeScript, Express 4, Prisma 6 e PostgreSQL, com interface responsiva de demonstração servida pelo próprio backend.

## O que está disponível

- **Questões:** entrada direta após login, filtros recolhidos por padrão, uma questão por vez, correção imediata e revisão dos erros. Sem avaliações ou tarefas adicionais após responder.
- **Simulados:** configuração em uma tela, provas por área/dia ou personalizadas, até 90 questões e 330 minutos. Salvamento automático, retomada, riscos persistidos, mapa opcional e correção após finalizar.
- **Meu progresso:** respostas, acertos, desempenho por área/disciplinas e apenas XP, nível e sequência como incentivo. Uma questão respondida no dia mantém a sequência; simulados contam ao finalizar, no horário de Brasília.
- Conta simples com nome/e-mail/saída e curadoria restrita a administradores. Classificação automática e revisão: [docs/conteudos.md](docs/conteudos.md).
- Markdown e imagens locais, snapshots históricos, temas claro/escuro e navegação direta em desktop/celular. Visual Noesis branco/preto/azul inspirado em ITSUA, com menos ornamentos e fontes locais. Sistema: [DESIGN.md](DESIGN.md).
- Foco, comunidade, ranking, missões, medalhas, metas e coleta de recompensas foram retirados do frontend. Dados e APIs anteriores são preservados por compatibilidade; documentos dessas etapas são históricos. Escopo atual: [PRODUCT.md](PRODUCT.md).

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

Se o catálogo estiver vazio, siga a importação abaixo. A interface mostra a disponibilidade por filtro; quantidades acima do disponível também são rejeitadas pelo servidor com HTTP 422.

### Importar todos os anos e idiomas

```sh
npm run questions:import -- --all
```

O comando descobre os anos disponíveis, inclui inglês e espanhol sem duplicar questões comuns e retoma pulando registros válidos com mídias locais presentes. Pela API, a importação respeita 1,1 segundo entre chamadas e pode levar cerca de uma hora. Falhas transitórias têm até três novas tentativas; indisponibilidade persistente interrompe o comando. Execute novamente para retomar. `--all --refresh` revalida e atualiza todos os registros.

Para importar mais rápido, use o acervo bruto recomendado pela própria [documentação ENEM.dev](https://docs.enem.dev/rate-limits):

```sh
git clone --depth 1 https://github.com/yunger7/enem-api.git storage/enem-source
npm run questions:import -- --all --source-dir storage/enem-source/public
```

Esse modo usa os mesmos validadores e arquivamento de mídia, sem chamadas de rede durante a importação. `storage/enem-source` é uma cópia local ignorada pelo Git; para atualizá-la, execute `git -C storage/enem-source pull --ff-only` antes de reimportar.

Também é possível escolher intervalo e idioma: `npm run questions:import -- --from-year 2009 --to-year 2023 --language all --source-dir storage/enem-source/public`. Use `ingles`, `espanhol` ou `none` para restringir o idioma. Em intervalos, anos sem o idioma estrangeiro escolhido mantêm apenas questões comuns.

O progresso, a versão da fonte e as falhas por ano ficam em `storage/import-report.json`. A revalidação de 12/10/2026 percorreu **2.757 referências de 2009–2023: 2.637 disponíveis, 13 rejeitadas e 107 pendentes de revisão**, incluindo variantes de idioma. Pendências incluem metadados inconsistentes e áreas que destoam do bloco de 45; ficam fora dos simulados pontuados. A análise de área é uma heurística conservadora, sem reclassificação automática. Os dados e as imagens ficam no banco e em `storage/media`, não no Git.

Em **Simulados → Novo simulado**, escolha uma área, um dia ou uma combinação, ajuste quantidade/tempo e inicie na mesma tela. Edição, conteúdo, idioma, nome e ordem ficam em “Personalizar conteúdo e edição”. A disponibilidade é conferida antes de iniciar. Para estudar sem cronômetro, use **Questões**; para retomar uma prova ou rever resultados, **Simulados**.

Os dias têm 90 questões, com 45 por área; até 2016, dia 1 reúne Humanas/Natureza e dia 2 Linguagens/Matemática. De 2017 em diante, dia 1 reúne Linguagens/Humanas e dia 2 Natureza/Matemática. A redação não está incluída. Uma seleção de dia com 90 questões e uma única edição exige cobertura para prova completa, sem redução silenciosa. Para estudar com menos itens, ajuste a quantidade.

### Reconhecer conquistas do histórico — manutenção legada

```sh
npm run achievements:backfill
```

O job é idempotente e preserva registros históricos; conquistas não fazem parte da interface simplificada. XP e níveis continuam usando o extrato `XpEvent`, incluindo os créditos históricos, sem cache legado. Não é necessário executar esse job para estudar.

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
