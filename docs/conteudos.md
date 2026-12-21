# Classificação de questões

Cada questão pertence a uma área do ENEM e pode receber até 12 conteúdos. A [taxonomia](../src/modules/questions/taxonomy.ts) organiza os conteúdos por disciplina. A classificação alimenta as estatísticas por disciplina e os filtros específicos da API.

## Estados da classificação

| Estado | Uso |
| --- | --- |
| Sem classificação | A questão ainda não tem registro de classificação. |
| `PENDING` | A sugestão aguarda revisão. |
| `AUTOMATIC` | A classificação automática está disponível para consulta. |
| `APPROVED` | Um revisor confirmou os conteúdos. |
| `REJECTED` | Um revisor optou por deixar a questão sem conteúdos. |

Só as classificações `AUTOMATIC` e `APPROVED` entram nos filtros por conteúdo. Uma questão sem classificação ainda pode ser encontrada pela área.

## Gerar sugestões

Durante a importação, o sistema já procura indícios de conteúdo no texto da questão. Para processar novamente o catálogo, execute `npm run questions:classify`. Use `--limit` para restringir a quantidade de questões analisadas.

```sh
npm run questions:classify -- --limit 100
```

## Classificar com o modelo local

O comando abaixo gera um plano para até 100 questões. Na primeira execução, o projeto baixa o modelo `Xenova/paraphrase-multilingual-MiniLM-L12-v2` para `storage/models/`. A análise roda na CPU.

```sh
npm run questions:classify:auto -- --limit 100
```

Confira o arquivo `automatic-*.json` indicado no terminal. O arquivo `before-*.json` guarda a classificação anterior. Os dois ficam em `storage/classification/`.

Para aplicar o plano revisado, substitua `automatic-EXEMPLO.json` pelo nome gerado.

```sh
npm run questions:classify:auto -- --plan storage/classification/automatic-EXEMPLO.json --apply
```

Sem `--apply`, o comando automático não altera as classificações no banco. Ele preserva decisões manuais e encaminha casos incertos para revisão. As opções `--limit` e `--plan` não podem ser usadas juntas.

## Revisar pela interface

O comando abaixo atribui a função `ADMIN` a uma conta existente. Use uma conta destinada à revisão e substitua o e-mail de exemplo.

```sh
npm run questions:reviewer -- --email revisor@example.com
```

Entre novamente na conta e abra **Perfil → Revisar conteúdos**. Selecione a situação e a área, confira o enunciado e aprove os conteúdos ou escolha **Deixar sem classificação**. Se outro revisor tiver alterado o registro, atualize a fila antes de salvar.

[API de revisão](api.md#revisão-do-catálogo) · [Guia](guia.md)
