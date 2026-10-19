# Classificação por disciplina e conteúdo

A Noesis organiza o catálogo por área → disciplina → conteúdo. O catálogo inicial inclui 14 disciplinas: Matemática; História, Geografia, Filosofia e Sociologia; Biologia, Química e Física; Língua Portuguesa, Literatura, Artes, Educação Física, Inglês e Espanhol. Uma questão pode receber até 12 conteúdos de disciplinas da mesma área.

A taxonomia editorial está em `src/modules/questions/taxonomy.ts`, tomando os [objetos de conhecimento da matriz do ENEM](https://download.inep.gov.br/enem/outros_documentos/enem_matriz_referencia.pdf) como referência de organização. Os rótulos não são classificações oficiais dos itens nem metadados fornecidos pela ENEM.dev. A redação não faz parte do catálogo de questões objetivas. A lista é extensível e não pretende esgotar todos os recortes pedagógicos possíveis; mantenha os IDs estáveis ao ampliar os conteúdos.

## Uso pelo estudante

No Banco de questões ou no primeiro passo de Novo simulado, selecione uma área, uma disciplina e, opcionalmente, um ou mais conteúdos. Sem conteúdo marcado, o filtro inclui todos os conteúdos classificados da disciplina. Com vários conteúdos, basta a questão possuir um deles. Ano, idioma, área e demais filtros continuam sendo combinados por interseção.

Classificações `AUTOMATIC` e `APPROVED` entram nesses filtros. A questão indica quando o conteúdo foi classificado automaticamente, sem revisão humana. Questões pendentes, rejeitadas ou sem classificação continuam disponíveis nos filtros normais por área. A disponibilidade e a criação de simulados usam a mesma consulta; não há redução silenciosa da quantidade solicitada. Ao escolher um dia do ENEM, a interface limpa os filtros de conteúdo; a API também impede apresentar um treino filtrado por conteúdo como prova completa.

## Classificação automática de todo o catálogo

O comando abaixo analisa as questões disponíveis e publica o conteúdo principal somente quando passa pelos critérios conservadores. As demais sugestões ficam pendentes, sem promover contas ou atribuir revisão humana:

```sh
npm run questions:classify:auto -- --apply
```

Sem `--apply`, gera apenas um plano. `--limit 100` permite examinar uma amostra. Um plano gerado pode ser publicado sem repetir a inferência:

```sh
npm run questions:classify:auto -- --apply --plan storage/classification/automatic-<data>.json
```

O modelo [multilíngue MiniLM](https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2) é baixado na primeira execução e executado localmente por Transformers.js. A revisão do modelo e a versão do algoritmo são fixadas no código. Não há envio dos enunciados para um serviço de inferência. A biblioteca é uma dependência de desenvolvimento e o servidor de estudantes não carrega o modelo.

A análise combina similaridade dos textos com os nomes/descrições da taxonomia e termos técnicos do enunciado. Palavras presentes apenas em alternativas não recebem bônus de conteúdo, evitando que distratores determinem os rótulos. Candidatos são restritos à área e ao idioma. Na versão `semantic-minilm-context-v3-conservative`, casos de baixa similaridade, candidatos próximos ou sem sustentação suficiente permanecem `PENDING` e não entram nos filtros por conteúdo. Não se publica mais um rótulo só para preencher o catálogo inteiro. Questões pendentes continuam consultáveis pela área. Esse sinal e a similaridade não são uma probabilidade de acerto nem uma validação pedagógica; um rótulo automático pode estar errado mesmo sem o sinal. Não há interpretação das imagens.

Planos, relatório de aplicação e backup dos metadados anteriores ficam em `storage/classification/`; os pesos ficam em `storage/models/`, ambos ignorados pelo Git. A aplicação revalida hash/revisão sob bloqueio de linha, preserva classificações aprovadas/rejeitadas por humanos e detecta alterações concorrentes. Reexecutar a mesma versão sobre conteúdo inalterado preserva a classificação. Questões rejeitadas ou indisponíveis no catálogo não são reativadas, e snapshots/respostas/mídias não são alterados.

## Sugestões e revisão

O comando de sugestões `questions:classify` continua usando palavras-chave normalizadas, sem modelo de IA. Examina enunciado e alternativas e mantém o resultado como `PENDING`. O idioma da fonte permite uma sugestão ampla de leitura em inglês/espanhol. Sugestões pendentes não são publicadas automaticamente por esse comando; use o fluxo semântico acima para publicação automática. Nenhum dos classificadores utiliza o gabarito.

Novas importações geram sugestões automaticamente. Para preencher ou atualizar as pendências do catálogo existente:

```sh
npm run db:deploy
npm run db:generate
npm run questions:classify
```

Opcionalmente, `npm run questions:classify -- --limit 100` limita a quantidade de registros examinados, começando pelo início do catálogo. A execução completa é retomável por idempotência: conteúdo e versão de regras iguais preservam as sugestões existentes. Uma nova versão das regras atualiza somente pendências; aprovações e rejeições de conteúdo inalterado são preservadas.

Nenhuma conta recebe privilégio automaticamente. Quando a equipe definir uma conta já cadastrada para revisar:

```sh
npm run questions:reviewer -- --email revisor@exemplo.com
```

Esse comando administrativo local promove a conta ao papel existente `ADMIN`; cadastro e edição pública de perfil não permitem essa promoção. Recarregue o site e abra **Revisar conteúdos** no menu. A tela permite percorrer pendências, automáticas, aprovadas, rejeitadas ou questões sem sugestão, filtrar por área, corrigir conteúdos e aprovar ou deixar sem classificação. Não é um editor do enunciado ou do gabarito. Os acessos HTTP exigem sessão de administrador, e alterações também exigem CSRF e validação de origem/JSON.

Cada revisão registra usuário, data e revisão numérica. Alterações simultâneas com uma revisão antiga retornam HTTP 409; atualize a fila para trabalhar sobre a versão atual. A reimportação de enunciado, área ou idioma alterados invalida a classificação anterior e gera uma pendência na mesma transação. Ela não altera snapshots, respostas ou mídias históricas. Alterar somente o gabarito não altera o hash da classificação temática.

## Persistência e testes

`question_classifications` é uma tabela aditiva ligada a `questions`, com conteúdos, situação, indícios, hash do conteúdo, revisão e autoria da revisão. Os campos legados `Question.subject/topic` permanecem intactos. A classificação não entra no snapshot das alternativas; os filtros escolhidos ficam registrados no JSON do simulado.

`npm run test:integration` cobre autorização, CSRF/origem, validação da taxonomia, conflitos de revisão, filtros/aprovação, disponibilidade, snapshots e invalidação por alteração de conteúdo. `npm run test:browser` cobre seleção por conteúdo, aprovação/correção pela equipe e criação de um simulado com o conteúdo aprovado, usando somente usuários e questões temporários no banco `_test`.
