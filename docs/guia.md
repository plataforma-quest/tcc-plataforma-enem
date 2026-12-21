# Guia do Noesis

Para instalar o projeto e testar uma amostra de questões, siga o [README](../README.md#instalação-e-execução). Este guia reúne as opções de configuração, importação e manutenção.

## Configurar o banco de dados

Execute `npm run env:init` na raiz do projeto. O comando cria um arquivo `.env` com uma senha aleatória e preserva o arquivo se ele já existir.

Escolha uma opção para o PostgreSQL.

| Opção | Como iniciar |
| --- | --- |
| Banco local incluído no projeto | Execute `npm run db:local` e mantenha o terminal aberto. Para encerrar, use Ctrl+C. Os dados ficam em `storage/postgres/`. |
| Docker Compose | Execute `docker compose up -d --wait db`. O serviço usa a senha de `POSTGRES_PASSWORD` e mantém os dados em um volume. |
| Instalação própria | Configure `DATABASE_URL` no `.env` com o endereço de um banco PostgreSQL em UTF-8. |

O banco local e o Docker usam a porta 5432 por padrão. Inicie apenas um deles. No Windows, se o banco local falhar ao iniciar em uma pasta com acentos, tente um caminho como `C:\dev\noesis`.

Com o banco em execução, gere o cliente Prisma e aplique as migrações em outro terminal.

```sh
npm run db:generate
npm run db:deploy
```

Antes de atualizar um banco com dados, consulte os [cuidados com as migrações](banco-de-dados.md#atualizar-um-banco-existente).

## Importar o catálogo inteiro

```sh
npm run questions:import -- --all
```

O importador consulta as edições disponíveis na ENEM.dev e inclui inglês e espanhol. Se a execução for interrompida, repita o comando. Para revalidar também as questões já salvas, acrescente `--refresh`.

### Usar uma cópia local do acervo

Esta opção requer Git. Na primeira execução, baixe o acervo e indique a pasta `public` ao importador.

```sh
git clone --depth 1 https://github.com/yunger7/enem-api.git storage/enem-source
npm run questions:import -- --all --source-dir storage/enem-source/public
```

Para atualizar uma cópia existente, execute `git -C storage/enem-source pull --ff-only` antes da importação. A leitura local evita uma requisição à API para cada questão.

### Escolher edições e idiomas

```sh
npm run questions:import -- --year 2023 --limit 40 --language ingles
npm run questions:import -- --from-year 2019 --to-year 2023 --language all
```

Use `--year` para uma edição ou informe os dois limites do intervalo. A opção `--all` não aceita ano, intervalo nem limite de questões.

O parâmetro `--language` aceita `ingles`, `espanhol`, `all` ou `none`. As questões comuns entram em todas as opções. Use `none` para excluir as de língua estrangeira.

Confira o resultado em `storage/import-report.json`. O relatório mostra os itens importados, os que já existiam e os que precisam de revisão. Se houver falhas, consulte a [integração com a ENEM.dev](integracoes-externas.md).

## Iniciar a aplicação

Para desenvolver, execute `npm run dev` e abra [localhost:3333](http://localhost:3333). Para conferir a versão compilada, encerre o servidor de desenvolvimento e execute os comandos abaixo.

```sh
npm run build
npm start
```

O servidor precisa de `dist/` e `public/`. Consulte `GET /health` para confirmar a conexão com o banco. Se mudar a porta, atualize também `APP_ORIGIN` no `.env`.

## Documentação

- [Funcionalidades e regras de estudo](produto.md)
- [Navegação](interface.md) e [estilos da interface](design.md)
- [Arquitetura](arquitetura.md), [API](api.md) e [banco de dados](banco-de-dados.md)
- [Classificação de conteúdos](conteudos.md) e [qualidade do catálogo](qualidade-catalogo.md)
- [Testes e verificação manual](testes.md)
