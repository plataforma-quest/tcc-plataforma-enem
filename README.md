# Noesis · Preparação para o ENEM

O estudante pode resolver questões de provas anteriores, montar um simulado e continuar de onde parou. O painel mostra o desempenho por área e ajuda a decidir o que revisar.

Projeto em equipe desenvolvido como TCC de Desenvolvimento de Sistemas na ETEC Abdias do Nascimento em 2026.

**TypeScript · Node.js · Express · PostgreSQL · Prisma · JavaScript · Playwright**

[Executar localmente](#como-rodar) · [Arquitetura](docs/arquitetura.md) · [API](docs/api.md) · [Testes](docs/testes.md) · [Progresso no celular](docs/imagens/progresso.png)

![Tela de entrada do Noesis](docs/imagens/acesso.png)

## Decisões de engenharia

| Problema | Solução no código |
| --- | --- |
| Uma questão pode mudar depois que o aluno começa a prova. | O [módulo de simulados](src/modules/simulados.ts) salva uma cópia dos itens para preservar a prova e a correção. |
| Uma resposta precisa pertencer à tentativa certa. | O [modelo relacional](prisma/schema.prisma) usa duas chaves estrangeiras compostas para garantir que tentativa e item pertençam ao mesmo simulado. |
| Uma medalha adicional poderia duplicar pontos na soma. | A [consulta do ranking](src/modules/ranking-query.ts) agrega os eventos de XP antes de contar as medalhas. A classificação semanal preserva o nível acumulado. |
| A foto de perfil é privada. | A [rota da foto](src/modules/gamification.ts) usa a identidade da sessão. O ranking exibe a marca do Noesis. |

## O que dá para fazer

**Questões.** Depois do login, o estudante filtra por área, edição e idioma e responde uma questão por vez, com correção na hora. Em seguida pode revisar o que errou. A questão exibe apenas a área do conhecimento.

**Simulados.** A prova é montada em uma tela só, por área, por dia ou com uma configuração própria, indo até 90 questões e 330 minutos. O trabalho fica salvo enquanto ele responde, dá para fechar e continuar depois, e a correção aparece quando a prova termina.

**Meu progresso.** Mostra respostas, acertos, desempenho por área e a sequência de dias em que o estudante respondeu pelo menos uma questão. Um simulado também conta para a sequência quando é finalizado, e o cálculo segue o horário de Brasília. XP e nível aparecem como incentivo.

**Ranking.** Mostra a comparação por XP entre os estudantes, no período geral ou semanal. A participação é automática. Nome ou apelido, XP, nível, moldura e quantidade de medalhas são públicos. A foto é privada.

**Perfil.** O estudante vê sua patente por XP e o progresso das nove medalhas de simulados. Pode enviar ou remover uma foto privada e escolher uma moldura: Essencial desde o início, Órbita com uma medalha e Constelação com três.

Funções como foco, comunidade e missões saíram da interface nesta versão. Os dados e as rotas dessas etapas continuam no banco por compatibilidade. O escopo atual está em [docs/produto.md](docs/produto.md), as decisões de interface em [docs/interface.md](docs/interface.md) e o sistema visual em [docs/design.md](docs/design.md).

## Como rodar

Você precisa de Node.js 22 ou mais recente, npm e internet para instalar as dependências e importar as questões. Não precisa de Docker nem de um PostgreSQL instalado, porque o projeto sobe um PostgreSQL embutido para desenvolvimento.

No Windows, prefira uma pasta sem acentos, como `C:\dev\noesis`. Caminhos acentuados podem impedir a inicialização de um banco novo em UTF-8.

No primeiro terminal, na raiz do projeto:

```sh
npm ci
npm run env:init
npm run db:local
```

Deixe esse terminal aberto. O `env:init` cria uma senha aleatória no `.env` sem mostrar na tela e sem sobrescrever um arquivo que já exista. O banco fica em `storage/postgres/`, mantém os dados entre execuções e só aceita conexões da própria máquina. Use Ctrl+C para encerrar, sem apagar nada. Se a porta já estiver em uso, o comando avisa e para.

No segundo terminal, na mesma pasta:

```sh
npm run db:generate
npm run db:deploy
npm run questions:import -- --year 2023 --limit 40 --language ingles
npm run dev
```

Depois abra http://localhost:3333 e crie sua conta. A importação traz uma amostra das quatro áreas e pode levar alguns minutos. Se você importar de novo, o catálogo é atualizado sem duplicar questões e sem mexer nos simulados que já existem.

## Importar o catálogo inteiro

```sh
npm run questions:import -- --all
```

O comando descobre os anos disponíveis e inclui inglês e espanhol sem duplicar questões comuns. Ele pula o que já está salvo, então pode ser rodado de novo para continuar de onde parou. Pela rede, respeita 1,1 segundo entre chamadas e pode levar cerca de uma hora, com até três tentativas quando a conexão falha. Se quiser revalidar tudo o que já existe, acrescente `--refresh`.

Para importar muito mais rápido, baixe o acervo bruto recomendado pela [documentação da ENEM.dev](https://docs.enem.dev/rate-limits) e aponte o importador para ele:

```sh
git clone --depth 1 https://github.com/yunger7/enem-api.git storage/enem-source
npm run questions:import -- --all --source-dir storage/enem-source/public
```

Nesse modo não há chamada de rede durante a importação, e os mesmos validadores e o mesmo arquivamento de mídia são usados. A pasta `storage/enem-source` é ignorada pelo Git. Para atualizá-la, rode `git -C storage/enem-source pull --ff-only` antes de importar de novo.

Também dá para escolher um intervalo de anos e um idioma:

```sh
npm run questions:import -- --from-year 2009 --to-year 2023 --language all --source-dir storage/enem-source/public
```

O idioma aceita `ingles`, `espanhol`, `none` ou `all`. Em um intervalo, os anos sem a língua estrangeira escolhida ficam apenas com as questões comuns.

O relatório da importação fica em `storage/import-report.json`, com o progresso, a versão da fonte e as falhas por ano. As questões e as imagens ficam no banco e em `storage/media`, fora do Git.

## Sobre os simulados

Cada dia de prova tem 90 questões, 45 por área. Até 2016, o dia 1 reúne Ciências Humanas e Ciências da Natureza, e o dia 2 reúne Linguagens e Matemática. A partir de 2017, o dia 1 passa a reunir Linguagens e Ciências Humanas, e o dia 2 fica com Ciências da Natureza e Matemática. A redação não faz parte do projeto.

Ao escolher um dia completo com uma edição só, o sistema exige que existam questões suficientes para a prova inteira e não reduz a quantidade sozinho. Para treinar com menos itens, diminua a quantidade na tela inicial.

## Usar Docker ou um PostgreSQL já instalado

Se você preferir um banco que já tem, troque o `db:local` por:

```sh
npm run env:init
docker compose up -d --wait db
```

Depois siga os mesmos passos de geração, migrations, importação e servidor. Não rode o Docker e o `db:local` na mesma porta ao mesmo tempo. Para um banco próprio, configure o `.env` a partir do `.env.example` e use PostgreSQL com encoding UTF8. As migrations são aditivas, e se já houver dados antigos vale ler [banco-de-dados.md](docs/banco-de-dados.md) antes de aplicar.

## Verificações

```sh
npm run typecheck
npm test
npm run test:integration
npx playwright install chromium
npm run test:browser
```

O `npm test` roda sem acessar a internet e pula os testes de PostgreSQL quando a variável `TEST_DATABASE_URL` não está definida. O `test:integration` aplica as migrations e roda tudo em um banco separado, com o sufixo `_test`, que o `db:local` já cria. Veja [testes.md](docs/testes.md).

Para saber se o servidor subiu de verdade, a rota `GET /health` responde `{ "status": "ok", "database": "connected" }`. Olhar só o log de inicialização não basta.

## Build

```sh
npm run build
npm start
```

O build gera a pasta `dist/`, e a pasta `public/` também precisa existir para servir a interface. O modo de desenvolvimento não verifica tipos, então use `npm run typecheck` ao alterar o código. O `npm run prisma:studio` abre o banco em uma interface visual.

## Documentação

- [Arquitetura e segurança](docs/arquitetura.md)
- [Produto e escopo](docs/produto.md)
- [Interface](docs/interface.md)
- [Sistema visual](docs/design.md)
- [Banco de dados e DER](docs/banco-de-dados.md)
- [Contrato da API e exemplos](docs/api.md)
- [Integrações externas](docs/integracoes-externas.md)
- [Classificação e curadoria de conteúdos](docs/conteudos.md)
- [Qualidade do catálogo](docs/qualidade-catalogo.md)
- [Histórico das regras de estudo e XP](docs/historico/estudo-e-xp.md)
- [Roadmap, escopo e pendências](docs/roadmap.md)
- [Testes e resultados verificados](docs/testes.md)

## Como trabalhar no projeto

A branch `main` guarda as versões estáveis. Crie uma branch `feat/nome-da-funcionalidade` para novidades e `fix/nome-do-problema` para correções, e abra um pull request para a `main` explicando o que mudou e quais verificações você rodou.

Nunca versione o `.env`, a pasta `storage/`, credenciais ou dados de usuários. Em produção, use um PostgreSQL administrado, HTTPS e um armazenamento de mídias que não se perca. O PostgreSQL embutido serve apenas para desenvolvimento.

## Equipe

Pedro Henrique, Raphael Delfino, Ryan Wallace e Thiago Rodrigues.
