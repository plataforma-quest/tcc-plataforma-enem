# Arquitetura

O Noesis usa um servidor Express para entregar a interface e a API. O navegador consulta os dados pelo mesmo domínio. O servidor acessa o PostgreSQL pelo Prisma e lê as imagens das questões no diretório de mídias.

## Organização do código

| Caminho | Responsabilidade |
| --- | --- |
| [public/](../public/) | Páginas, estilos, navegação e chamadas à API. |
| [src/server.ts](../src/server.ts) | Carrega a configuração, conecta ao banco e inicia o servidor. |
| [src/app.ts](../src/app.ts) | Configura as rotas, os controles de acesso e a entrega de arquivos. |
| [src/modules/](../src/modules/) | Reúne as regras de cada funcionalidade. |
| [src/scripts/](../src/scripts/) | Importa, classifica e verifica o catálogo. |
| [prisma/](../prisma/) | Define os modelos e registra as migrações do banco. |

## Como uma questão chega ao estudante

1. O [importador](../src/modules/questions/import.ts) lê a fonte, valida a questão e salva as imagens localmente.
2. A [consulta do catálogo](../src/modules/questions/routes.ts) seleciona os itens disponíveis e envia o enunciado e as alternativas sem o gabarito.
3. Na prática individual, o servidor corrige a resposta assim que a recebe. Em um [simulado](../src/modules/simulados.ts), o servidor usa a cópia da questão salva na criação da prova e libera a correção ao final.

Essa cópia preserva o conteúdo da prova se o catálogo mudar. Uma questão que faz parte de uma tentativa em andamento não pode ser corrigida pela rota de prática individual do mesmo estudante.

## Progresso e ranking

O [painel](../src/modules/performance.ts) combina as respostas individuais com os resultados dos simulados finalizados. O [ranking](../src/modules/ranking-query.ts) soma os eventos de XP de cada estudante antes de contar as medalhas. Assim, obter outra medalha não multiplica os pontos.

## Sessões e permissões

O [módulo de autenticação](../src/modules/auth.ts) usa bcrypt para as senhas. O navegador recebe um cookie de sessão e o banco guarda o hash do identificador. As operações autenticadas de escrita exigem o cabeçalho `X-CSRF-Token`.

O servidor identifica o titular da foto pela sessão. O ranking usa a marca do Noesis e não entrega fotos privadas. A revisão do catálogo exige uma conta com a função `ADMIN`.

## Configuração do servidor

| Variável | Uso |
| --- | --- |
| `DATABASE_URL` | Conexão com o PostgreSQL. |
| `PORT` | Porta HTTP, por padrão `3333`. |
| `APP_ORIGIN` | Origem da interface, por padrão `http://localhost:3333`. |
| `SESSION_DAYS` | Validade da sessão em dias, de 1 a 30. O padrão é 7. |
| `MEDIA_DIR` | Pasta das imagens importadas, por padrão `./storage/media`. |
| `NODE_ENV` | `development`, `test` ou `production`. |

Em produção, configure `APP_ORIGIN` com HTTPS. Mantenha o banco e as mídias em armazenamento persistente. O PostgreSQL incluído no projeto serve para desenvolvimento.

[Guia](guia.md) · [API](api.md) · [Banco de dados](banco-de-dados.md)
