# Banco de dados

## Estratégia de evolução

A migration inicial foi preservada. `20261008000000_mvp_sessions_and_snapshots` foi gerada a partir de diff Prisma 6 e adiciona sessões, snapshots e execução completa do simulado. Não exclui tabelas ou registros legados.

Os campos `Question.subject` e `difficulty` deixam de ser obrigatórios; a dificuldade perde o default, pois a fonte não fornece classificação confiável. Registros legados mantêm seus valores. Questões antigas ficam `isAvailable=false` até importação/adaptação explícita.

Modelos antigos `Attempt`, `RankingEntry`, `Achievement`, `UserAchievement` e papéis TEACHER/ADMIN permanecem para preservar compatibilidade, mas o MVP não usa seus fluxos. Respostas antigas em `SimuladoItem` também não são reescritas. A API lista apenas simulados novos com `filters` preenchido.

## Modelo conceitual e lógico

Usuário possui sessões e simulados. Simulado possui itens e uma tentativa. Tentativa possui respostas; cada resposta referencia um item daquele mesmo simulado. Catálogo fornece o conteúdo, copiado na criação.

```mermaid
erDiagram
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
| `simulados` | `id` PK, `userId` FK, title/durationMin, filters JSONB, createdAt; campos antigos espelham a finalização |
| `simulado_items` | `id` PK, simuladoId/questionId FKs, order, snapshot JSONB, correctKey, explanation, externalKey, area; respostas antigas não são utilizadas pelo novo fluxo |
| `simulado_attempts` | `id` PK, `simuladoId` UNIQUE FK, status, startedAt/expiresAt/finishedAt, answeredCount/correctCount/xpEarned |
| `simulado_answers` | PK `(attemptId,itemId)`, simuladoId, selectedKey CHAR(1), answeredAt, isCorrect |

### Restrições e índices

- E-mail único e normalizado; senha nunca em texto puro.
- Identidade externa inclui fonte/prova/ano/número/idioma: `enem-dev:enem:2023:1:ingles`.
- Questões: índice provider/year/area/isAvailable; sessões: usuário e expiração; simulados: usuário/criação; tentativas: status/expiração.
- Item único por simulado/questão e por simulado/ordem.
- FKs compostas nas respostas para `(attemptId,simuladoId)` e `(itemId,simuladoId)` impedem misturar simulados.
- CHECK de alternativa A–E ou nula; contagens e XP não negativos; resultado exige campos quando FINISHED; expiração posterior ao início.
- Uma tentativa por simulado. Resultado e estatísticas não têm tabela extra: o primeiro fica na tentativa, as últimas são agregações.
- Respostas/tentativas usam exclusões restritas. Limpar catálogo não apaga snapshots; a FK antiga também impede apagar uma questão utilizada. Usar `isAvailable=false` para retirada.

Conteúdo e gabarito do snapshot são imutáveis na API. Atualizações no catálogo não mudam histórico. O JSON é validado em código: cinco alternativas distintas, enunciado e conteúdo de cada alternativa.

### Antes de aplicar em banco existente

A nova unicidade de ordem pode falhar se houver duplicatas antigas. Diagnosticar com:

```sql
SELECT "simuladoId", "order", COUNT(*)
FROM "simulado_items"
GROUP BY "simuladoId", "order" HAVING COUNT(*) > 1;
```

Não apagar/renumerar automaticamente dados da equipe. Fazer backup, revisar duplicatas e aplicar `npm run db:deploy`. Não usar reset em banco real. PostgreSQL deve estar em UTF8, necessário para símbolos matemáticos, idiomas e emojis; conferir `SHOW server_encoding`.

### Futuras migrations

Editar schema → `npx prisma migrate dev --name <nome>` em banco de desenvolvimento → revisar SQL → `npm run db:generate` → testar migrations/integridade → aplicar em produção com `migrate deploy`. Em ambiente não interativo, gerar diff contra banco de desenvolvimento e revisar o SQL; nunca contra dados de produção sem revisão.
