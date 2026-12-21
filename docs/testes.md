# Testes

Execute os comandos na raiz do projeto, depois de instalar as dependências e gerar o cliente Prisma conforme o [README](../README.md#instalação-e-execução).

## Verificação local

```sh
npm run typecheck
npm test
```

O primeiro comando verifica os tipos sem gerar arquivos. O segundo compila o servidor e executa os arquivos `*.test.cjs`. Sem `TEST_DATABASE_URL`, os grupos que dependem de PostgreSQL aparecem como ignorados. Para verificar esses grupos, execute a etapa de integração.

## Testes de integração

Use um banco exclusivo para testes. O nome deve terminar em `_test`. O comando `npm run db:local` cria esse banco junto com o de desenvolvimento na configuração padrão. Deixe o banco em execução e abra outro terminal.

```sh
npm run test:integration
```

O [script de integração](../tests/run-integration.cjs) aplica as migrações e executa os grupos em sequência, pois eles compartilham o ranking do banco. Os testes cobrem autenticação, catálogo, simulados, estatísticas, XP, medalhas e permissões.

Se usar Docker ou outro PostgreSQL, crie o banco de testes separadamente. Defina `TEST_DATABASE_URL` no `.env` ou no ambiente. Fora de produção, se essa variável estiver ausente, o [script de configuração](../tests/database-url.cjs) acrescenta `_test` ao nome do banco indicado em `DATABASE_URL`. Ele não cria o banco.

## Testes no navegador

Depois da integração, instale o Chromium do Playwright e execute os testes.

```sh
npx playwright install chromium
npm run test:browser
```

O [roteiro do navegador](../tests/browser.cjs) usa as larguras de 1280 e 390 pixels por padrão. Para conferir outras larguras, execute `npm run test:browser -- 768 320`. As capturas ficam em `storage/previews/` e usam dados de teste.

## Verificação manual

| Ação | Resultado esperado |
| --- | --- |
| Responder uma questão incorretamente e depois acertá-la | A questão sai da lista de erros. |
| Solicitar mais questões do que a seleção permite | A interface orienta a ajustar os filtros e impede o início da prova. |
| Marcar uma resposta, aguardar a confirmação e recarregar a página | A alternativa continua selecionada e o prazo original é mantido. |
| Finalizar o simulado | A correção fica disponível e as respostas não podem mais ser alteradas. |
| Alternar entre o ranking geral e o semanal | A pontuação corresponde ao período e o nível continua baseado no XP total. |
| Enviar uma foto e abrir o ranking | A foto aparece no perfil e o ranking mantém o logotipo do Noesis. |

O [GitHub Actions](../.github/workflows/ci.yml) executa a compilação, os testes com PostgreSQL 17 e a verificação no Chromium a cada envio ou pull request. Consulte a execução do commit para conferir o resultado.

[Voltar ao guia](guia.md)
