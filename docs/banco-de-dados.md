# Banco de dados

O projeto usa PostgreSQL e Prisma. O [schema](../prisma/schema.prisma) descreve os modelos atuais. As [migrações](../prisma/migrations/) registram as alterações de estrutura, índices e restrições.

## Relações principais

```mermaid
erDiagram
  users ||--o{ sessions : autentica
  users ||--o{ simulados : cria
  questions ||--o{ simulado_items : origina
  simulados ||--|{ simulado_items : contem
  simulados ||--o| simulado_attempts : permite
  simulado_attempts ||--o{ simulado_answers : registra
  simulado_items ||--o{ simulado_answers : recebe
```

O catálogo armazena o conteúdo da questão em JSONB. Ao criar um simulado, o sistema copia o enunciado, as alternativas e os dados de correção para os itens da prova. A tentativa usa essa versão até a consulta do resultado.

## Como as respostas são vinculadas à prova

- Cada simulado admite uma tentativa. A posição de cada item é única dentro da prova.
- Em `simulado_answers`, as chaves estrangeiras compostas verificam os pares `(attemptId, simuladoId)` e `(itemId, simuladoId)`. A tentativa e o item devem pertencer ao mesmo simulado.
- O par `(attemptId, itemId)` identifica a resposta. Se o estudante trocar a alternativa, o servidor atualiza o mesmo registro.

## Outras tabelas

| Tabelas | Dados armazenados |
| --- | --- |
| `users`, `sessions`, `profile_appearances` | Conta, sessões, foto e moldura. |
| `questions`, `question_classifications` | Questões importadas, origem, disponibilidade e classificação por conteúdo. |
| `study_answers`, `learning_activities` | Respostas avulsas e atividades usadas nas estatísticas. |
| `xp_events` | Créditos de XP. A combinação de usuário e chave de origem evita créditos repetidos. |
| `achievements`, `user_achievements` | Definições das medalhas e registros de conquista. |

Para consultar simulados e classificação geral, use `simulado_attempts` e `xp_events`. As tabelas antigas `attempts` e `ranking_entries` não alimentam essas telas.

## Atualizar um banco existente

Faça uma cópia de segurança antes de aplicar migrações. Confirme o banco selecionado em `DATABASE_URL` e verifique a codificação com `SHOW server_encoding`. O projeto usa UTF-8.

Em instalações anteriores à restrição de ordem dos itens, verifique se há posições repetidas.

```sql
SELECT "simuladoId", "order", COUNT(*)
FROM "simulado_items"
GROUP BY "simuladoId", "order"
HAVING COUNT(*) > 1;
```

Se a consulta retornar linhas, confira as provas afetadas antes de alterar a ordem. Não apague respostas para resolver duplicidades.

```sh
npm run db:deploy
npm run db:generate
```

Para consultar os dados em desenvolvimento, execute `npm run prisma:studio`. Para criar uma migração, altere o schema em um banco de desenvolvimento e use `npx prisma migrate dev --name nome_da_alteracao`. Revise o SQL e execute os [testes de integração](testes.md) antes de aplicar a mudança em outro ambiente.

[Voltar ao guia](guia.md)
