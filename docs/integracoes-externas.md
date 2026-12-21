# Importação de questões da ENEM.dev

O Noesis consulta a ENEM.dev durante a importação. Depois de baixar as questões e as imagens, o servidor usa o catálogo local para montar simulados e corrigir respostas.

Consulte o [guia de importação](guia.md#importar-o-catálogo-inteiro) para escolher entre a API e uma cópia local do acervo.

## Como os dados são obtidos

O [adaptador da ENEM.dev](../src/modules/questions/enem-provider.ts) usa a base `https://api.enem.dev/v1`.

| Requisição | Resultado |
| --- | --- |
| `GET /exams` | Edições e idiomas disponíveis. |
| `GET /exams/{ano}` | Lista de questões da edição, com número e idioma. |
| `GET /exams/{ano}/questions/{numero}` | Enunciado, alternativas, arquivos e gabarito. |

O importador distingue as versões de língua estrangeira pelo idioma. As questões comuns aparecem uma única vez. Na importação pela rede, o intervalo configurado entre chamadas é de 1,1 segundo.

A [leitura local](../src/modules/questions/local-source.ts) usa os arquivos da pasta `public` do acervo. O importador registra a revisão do Git. Se os arquivos vierem de uma cópia sem histórico Git, informe `--source-version` com a identificação da versão utilizada.

## Questões e imagens

O [importador](../src/modules/questions/import.ts) atualiza o registro pela chave externa. O módulo de [mídias](../src/modules/questions/media.ts) verifica o endereço, o tamanho e o formato dos arquivos. Cada imagem pode ter até 5 MB. O nome é gerado a partir do conteúdo para reaproveitar imagens idênticas.

Ao transferir a instalação para outro ambiente, copie também a pasta indicada por `MEDIA_DIR`. O banco guarda as referências às imagens.

## Como interpretar o relatório

Abra `storage/import-report.json` e consulte os resultados em `reports` por edição.

| Campo | Significado |
| --- | --- |
| `imported` | Questões gravadas ou atualizadas. |
| `existing` | Itens já disponíveis que puderam ser reaproveitados. |
| `skipped` | Itens que não entraram na importação. |
| `pendingReview` e `rejected` | Quantidades separadas por motivo de exclusão. |
| `failures` | Número, idioma, motivo e classificação de cada falha. |

Uma execução concluída pode conter itens rejeitados. Confira os motivos antes de repetir a importação ou alterar a classificação.

[Qualidade do catálogo](qualidade-catalogo.md) · [Guia](guia.md)
