# Banco de dados

## Questão diária — 18/10/2026

A migration aditiva `20261018161535_daily_question` cria `daily_questions`, com o dia local (`CHAR(10)`) como chave primária, referência à questão escolhida e data da seleção. A linha única por dia garante que todos recebam a mesma questão mesmo com acessos simultâneos. A migration não altera catálogo, respostas, snapshots, mídia ou XP.

## Estudo avulso e comunidade — 18/10/2026

Migrations aditivas `20261018045009_learning_and_social` e `20261018050000_study_answer_activity`: `StudyAnswer` (resposta/XP e reenvio único por usuário), `DifficultyRating` (PK usuário/questão, CHECK 0–10), `SocialProfile` (identificador/código únicos, consentimentos e metas), `Friendship` (PK par canônico e CHECK solicitante/estado), `Agora`, `AgoraMember` (uma comunidade por estudante) e `Referral` (um indicador por conta, sem autoindicação). Imagens são chaves de avatares locais.

`LearningActivity.studyAnswerId` é nullable, único e referencia a resposta avulsa. O CHECK de origem foi estendido: atividade QUESTION referencia exatamente uma tentativa ou uma resposta avulsa; FOCUS permanece vinculado somente à sessão. A migração valida os registros antigos sem reescrevê-los. Gabaritos, snapshots, mídia, sessões e XP existentes são preservados; a migração sobre base legada é testada.

Regras e privacidade em [social-e-aprendizagem.md](historico/social-e-aprendizagem.md). As descrições de MVP abaixo documentam a evolução anterior e não limitam o novo módulo social.

## Classificação editorial por conteúdo

A migration `20261018030251_automatic_classification` acrescenta o valor `AUTOMATIC` ao enum, sem atualizar registros existentes. A publicação automática usa esse estado com autoria/data de revisão humana nulas; modelo, versão, sinal de ambiguidade e data de execução ficam em `evidence`. A consulta por conteúdo inclui estados `AUTOMATIC` e `APPROVED`. Uma reimportação com mudança no enunciado/área/idioma volta a classificação a `PENDING`.

A migration aditiva `20261018025022_question_classification` cria `question_classifications` e o enum `ClassificationStatus` (`PENDING`, `APPROVED`, `REJECTED`). A migration seguinte é vazia e não altera o banco. A relação 1:1 com `questions` guarda múltiplos IDs de conteúdo, indícios JSONB, hash SHA-256 do conteúdo, revisão numérica e revisão humana opcional (usuário/data). Há índice GIN nos conteúdos e índice de situação/data. A remoção de usuário limpa a autoria sem apagar a classificação; a FK da questão usa cascade, sem alterar as restrições históricas que impedem excluir questões utilizadas.

As colunas legadas `Question.subject/topic` não são usadas nem reescritas por esse fluxo. Sugestões e revisões adquirem bloqueio da questão; importação e revisão se serializam sobre a mesma linha. Alteração no conteúdo importado gera pendência na mesma transação, preservando simulados, snapshots e mídias. Ver [conteudos.md](conteudos.md).

## Estratégia de evolução

A migration inicial foi preservada. `20261008000000_mvp_sessions_and_snapshots` foi gerada a partir de diff Prisma 6 e adiciona sessões, snapshots e execução completa do simulado. Não exclui tabelas ou registros legados.

Os campos `Question.subject` e `difficulty` deixam de ser obrigatórios; a dificuldade perde o default, pois a fonte não fornece classificação confiável. Registros legados mantêm seus valores. Questões antigas ficam `isAvailable=false` até importação/adaptação explícita.

Modelos antigos `Attempt`, `RankingEntry` e papéis TEACHER/ADMIN permanecem para preservar compatibilidade, mas o MVP não usa seus fluxos. `Achievement` e `UserAchievement` são reutilizados pela Academia de Piltover, sem alteração de schema ou nova migration. O catálogo ativo usa códigos `PILTOVER_*`; outras conquistas existentes são preservadas. Respostas antigas em `SimuladoItem` não são reescritas. A API lista apenas simulados novos com `filters` preenchido.

## Modelo conceitual e lógico

Usuário possui sessões e simulados. Simulado possui itens e uma tentativa. Tentativa possui respostas; cada resposta referencia um item daquele mesmo simulado. Catálogo fornece o conteúdo, copiado na criação.

```mermaid
erDiagram
  users ||--o{ user_achievements : conquista
  achievements ||--o{ user_achievements : define
  users ||--o{ sessions : autentica
  users ||--o{ simulados : cria
  simulados ||--|{ simulado_items : contem
  questions ||--o{ simulado_items : origina
  simulados ||--o| simulado_attempts : executa
  simulado_attempts ||--o{ simulado_answers : registra
  simulado_items ||--o{ simulado_answers : recebe
```

## Modelo físico em uso

Fonte completa: `prisma/schema.prisma` e SQL das migrations. IDs novos são UUIDs gerados pelo Prisma, **armazenados em TEXT**, para manter o padrão inicial; não são colunas PostgreSQL UUID. DateTime usa TIMESTAMP(3), gravado e serializado em UTC pela aplicação. Conteúdo e filtros usam JSONB.

| Tabela | Colunas essenciais e finalidade |
|---|---|
| `users` | `id` PK, `name`, `email` UNIQUE, `passwordHash`, timestamps; campos legados role/xp preservados |
| `sessions` | `id` PK, `userId` FK, `tokenHash CHAR(64)` UNIQUE, `csrfToken CHAR(64)`, criação/expiração |
| `questions` | `id` PK, `externalKey` UNIQUE nullable para legado, provider/examKey/year/externalIndex/language/area, content JSONB, correctKey, sourceUrl/fetchedAt/isAvailable; campos legados preservados |
| `daily_questions` | `day CHAR(10)` PK, `questionId` FK e `selectedAt`; seleção global e estável por dia de estudo |
| `simulados` | `id` PK, `userId` FK, title/durationMin, filters JSONB, createdAt; campos antigos espelham a finalização |
| `simulado_items` | `id` PK, simuladoId/questionId FKs, order, snapshot JSONB, correctKey, explanation, externalKey, area; respostas antigas não são utilizadas pelo novo fluxo |
| `simulado_attempts` | `id` PK, `simuladoId` UNIQUE FK, status, startedAt/expiresAt/finishedAt, answeredCount/correctCount/xpEarned |
| `simulado_answers` | PK `(attemptId,itemId)`, simuladoId, selectedKey CHAR(1), answeredAt, isCorrect |
| `achievements` | `id` PK, `code` UNIQUE, title/description/iconUrl/xpReward; catálogo ativo sem bônus de XP |
| `user_achievements` | PK `(userId,achievementId)`, FKs, unlockedAt; desbloqueio único por estudante/distinção |

### Restrições e índices

- E-mail único e normalizado; senha nunca em texto puro.
- Identidade externa inclui fonte/prova/ano/número/idioma: `enem-dev:enem:2023:1:ingles`.
- Questões: índice provider/year/area/isAvailable; sessões: usuário e expiração; simulados: usuário/criação; tentativas: status/expiração.
- Item único por simulado/questão e por simulado/ordem.
- FKs compostas nas respostas para `(attemptId,simuladoId)` e `(itemId,simuladoId)` impedem misturar simulados.
- CHECK de alternativa A–E ou nula; contagens e XP não negativos; resultado exige campos quando FINISHED; expiração posterior ao início.
- Uma tentativa por simulado. Resultado e estatísticas não têm tabela extra: o primeiro fica na tentativa, as últimas são agregações.
- Respostas/tentativas usam exclusões restritas. Limpar catálogo não apaga snapshots; a FK antiga também impede apagar uma questão utilizada. Usar `isAvailable=false` para retirada.

O desbloqueio usa a mesma transação da correção e adquire também o bloqueio do usuário para agregar tentativas simultâneas. `createMany` com `skipDuplicates` respeita a chave composta. O backfill usa esse serviço e mantém a primeira data histórica de conquista. Patente é uma função do XP somado do extrato `XpEvent`, incluindo os créditos históricos de tentativas finalizadas.

### Base de estudo e XP — 18/10/2026

A migration aditiva `20261018032715_study_foundation` cria `StudySession`, `StudyInterval`, `LearningActivity`, `XpEvent` e `DailyStudy`. Adiciona `SimuladoAttempt.xpRuleVersion` (default 1 para preservar registros/inícios antigos; novas tentativas da API usam 2) e `SimuladoItem.topicIds`, congelando conteúdos classificados para novas atividades. Não altera snapshots, gabaritos ou mídias.

`StudySession` guarda objetivo, tempo confirmado, revisão de concorrência, controlador da aba, prazo da próxima confirmação e resultado. `StudyInterval` guarda trechos efetivamente confirmados. Índices parciais permitem somente uma sessão aberta por aluno e um intervalo aberto por sessão. CHECKs validam duração, término, contagens e tipos de atividade. Controle e tempo são validados no servidor.

`LearningActivity` registra questão corrigida ou foco confirmado e referencia sua tentativa/sessão. `XpEvent` registra um crédito positivo com versão, origem única por aluno e dia de estudo. `DailyStudy` agrega tempo e respostas por `(userId, day)`; dias usam `America/Sao_Paulo`, semana começa na segunda-feira. Intervalos que atravessam meia-noite são divididos no dia local correto.

A migration copia os valores de XP das tentativas finalizadas, sem conceder `User.xp` legado novamente. Respostas históricas são importadas como atividades para impedir premiar novamente questões já acertadas. A conciliação idempotente também cobre registros legados importados depois da migration e tentativas antigas ainda em andamento. O extrato é a fonte dos totais de XP; `SimuladoAttempt.xpEarned` continua sendo o resultado histórico daquela tentativa. Ver [estudo-e-xp.md](historico/estudo-e-xp.md).

Conteúdo e gabarito do snapshot são imutáveis na API. Atualizações no catálogo não mudam histórico. O JSON é validado em código: cinco alternativas distintas, enunciado e conteúdo de cada alternativa.

### Antes de aplicar em banco existente

A migration aditiva `20261018035354_engagement_rewards` acrescenta `DailyStudy.qualifiedAt` e `LearningActivity.questionOrder`, com índice por usuário/dia/tipo. Copia a ordem histórica do item sem modificar snapshots e reconhece dias antigos com pelo menos 5 questões distintas ou 10 minutos confirmados. Não concede XP nem cria recompensas durante a migration.

`StudyReward` registra código, categoria, período (dia, segunda-feira da semana ou `lifetime`), progresso, alvo, XP, conclusão e coleta. A chave `(userId, code, period)` impede instâncias repetidas. CHECKs exigem progresso válido, conclusão coerente e coleta após conclusão. `StreakProtection` possui PK usuário/dia e UNIQUE usuário/mês; o mês é o do dia protegido, inclusive ao atravessar a virada do mês. Exclusão do usuário remove seus registros.

Marcos usam também `Achievement/UserAchievement`, com códigos `NOESIS_STREAK_3/7/14/30/60/100`. O catálogo legado permanece intacto; os novos marcos e seu resgate são expostos em `/engagement` e no perfil. A origem `reward:<id>` no extrato garante crédito único. Conclusão, resgate e atividade são serializados pelo bloqueio do usuário. Não há campos de streak ou saldo duplicados em `User`.

A nova unicidade de ordem pode falhar se houver duplicatas antigas. Diagnosticar com:

```sql
SELECT "simuladoId", "order", COUNT(*)
FROM "simulado_items"
GROUP BY "simuladoId", "order" HAVING COUNT(*) > 1;
```

Não apagar/renumerar automaticamente dados da equipe. Fazer backup, revisar duplicatas e aplicar `npm run db:deploy`. Não usar reset em banco real. PostgreSQL deve estar em UTF8, necessário para símbolos matemáticos, idiomas e emojis; conferir `SHOW server_encoding`.

### Futuras migrations

Editar schema → `npx prisma migrate dev --name <nome>` em banco de desenvolvimento → revisar SQL → `npm run db:generate` → testar migrations/integridade → aplicar em produção com `migrate deploy`. Em ambiente não interativo, gerar diff contra banco de desenvolvimento e revisar o SQL; nunca contra dados de produção sem revisão.
