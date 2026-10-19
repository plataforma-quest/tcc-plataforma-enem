# Qualidade do catálogo e apresentação

O acervo tem problemas em duas camadas: a fonte contém metadados de área incorretos e alguns textos matemáticos corrompidos; a interface anterior apresentava Markdown como texto literal. O classificador também publicava rótulos ambíguos sem uma revisão prévia. A correção trata cada camada separadamente.

## Formatação

`public/question-content.js` interpreta os tokens de Markdown com `markdown-it` 15.0.3, servido localmente pelo Express. Constrói elementos DOM de uma lista permitida, sem `innerHTML` ou cópia de atributos HTML da fonte. Suporta parágrafos, ênfase, listas, tabelas, citações, entidades, índices e expoentes simples. Imagens continuam restritas aos arquivos locais por hash. HTML desconhecido é exibido como texto, e scripts/eventos não executam. A política CSP permanece a mesma.

Alternativas com expoentes de clipboard duplicados são normalizadas apenas quando as duas representações concordam. Exemplo: `10^{-8}10​−8` aparece como uma única potência. Cifrões monetários e comparações como `pH < 7` são preservados. Não há interpretação arbitrária de expressões científicas incompletas, OCR ou LaTeX geral. Uma alternativa com radical ambíguo foi retirada de novos treinos até conferência da prova; seu registro e os snapshots antigos permanecem intactos.

## Áreas

`src/modules/questions/catalog-quality.ts` codifica as faixas da numeração dos cadernos azuis regulares utilizados pela ENEM.dev entre 2009 e 2023. O primeiro ano tem ordem diferente de 2010–2016; a partir de 2017 muda o primeiro dia. Essa regra não é aplicada a fontes arbitrárias, PPL ou anos fora do intervalo conhecido. Referências constam em `QUALITY_SOURCES` e no relatório local.

O CLI de importação ativa `verifiedLayout`, conferindo a área pela faixa do caderno em vez de confiar somente no rótulo da fonte. A retomada também repara um registro cuja área esteja divergente. A API de estudantes continua lendo o catálogo local.

```sh
npm run questions:audit
npm run questions:audit -- --apply
```

A primeira forma gera um relatório e uma cópia local do catálogo; a segunda aplica as correções revisadas de área e retira itens com a anomalia matemática detectada. O comando só trata questões atualmente disponíveis, não reativa rejeições antigas. Grava backup antes de alterar, verifica hash sob bloqueio de linha e invalida classificações ao corrigir a área. Os arquivos em `storage/quality` contêm dados da fonte, incluindo gabaritos, e não são servidos nem versionados.

Execução de 18/10/2026: 2.637 questões examinadas, **42 áreas corrigidas** e **1 questão com alternativa ambígua retirada**. Foram verificadas, entre outras, questões de Natureza de 2023 cadastradas como Humanas/Matemática e textos de Linguagens de 2010 cadastrados como Humanas. Os hashes dos snapshots e do extrato de XP foram conferidos antes/depois.

## Conteúdos

Todo o catálogo disponível foi reanalisado. A versão conservadora mantém as sugestões ambíguas como `PENDING`, sem aparecerem nos filtros por conteúdo. As regras reconhecem explicitamente operações com logaritmos e médias para evitar regressões reais de itens marcados como análise combinatória. O comando preserva revisões humanas, detecta conflitos e não utiliza gabaritos como entrada. Ver [conteudos.md](conteudos.md).

A remoção de um rótulo inadequado não transforma uma sugestão diferente em classificação pedagógica validada. As pendências precisam de curadoria; a interface continua permitindo consulta por área. Essa revisão técnica não certifica a ausência de todos os erros de texto, imagem ou conteúdo do acervo.

## Temporizador

O foco acompanha todas as telas por um contador compacto centralizado no topo, abaixo do cabeçalho. Pode ser pausado, retomado e finalizado pelo próprio contador. Opções adicionais ficam recolhidas. O timer de um simulado mantém seu prazo independente; estudar nele também pode gerar tempo de foco, sem duplicar intervalos ou prolongar a prova.

Ocultar a aba, desconectar ou recarregar continuam sujeitos às proteções de confirmação de tempo. Uma consulta inicial atrasada não sobrescreve uma sessão criada ou um heartbeat mais recente. O resumo de uma sessão finalizada permanece disponível no contador e no histórico.

## Verificação

`tests/catalog-quality.test.cjs` cobre faixas históricas, preservação de expressões e regressões de classificação. O teste de importação verifica reparo de metadados inconsistentes e retomada. A integração verifica que sugestões duvidosas não entram nos filtros. O navegador verifica Markdown, índices/expoentes, entidades, imagens locais e ausência de execução de scripts em desktop e celular. `test:browser:focus` verifica navegação até questões, foco durante uma tentativa, pausa/retomada pelo contador e posicionamento fixo centralizado no topo.
