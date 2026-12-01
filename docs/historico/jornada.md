# Missões e sequência — etapa 2

> Documento histórico. As telas de missões e jornada não fazem parte da interface atual; os dados e as APIs permanecem por compatibilidade.

A tela **Missões e sequência** (`/#/jornada`) reúne meta diária, calendário de cinco semanas, sequência atual/melhor, missões e recompensas. O painel resume o hábito e o perfil mostra os seis novos marcos de constância. As regras da etapa 1 para acertos, foco e preservação histórica continuam em vigor.

## Dia de estudo e proteção

Um dia conta quando o aluno responde **5 questões diferentes**, avulsas ou em cadernos finalizados, independentemente de acerto, **ou confirma 10 minutos de foco**. Repetir a mesma questão no dia não aumenta a quantidade distinta. Voltar a uma questão em outro dia pode contar como estudo daquele dia, mas não repete seu bônus de primeiro acerto. Pausas, login, XP e coleta de recompensa não contam como estudo.

O calendário usa `America/Sao_Paulo`, com semanas iniciadas na segunda-feira. Hoje ainda em andamento mantém a sequência de ontem. Depois de uma falta, a sequência atual zera; o recorde permanece. Caso o caminho anterior tenha pelo menos 3 dias estudados, atingir a meta no dia seguinte à falta aplica automaticamente uma proteção, limitada a **um dia por mês do dia perdido**. Não há proteção para duas faltas consecutivas nem uso retroativo em outros intervalos. Um dia protegido mantém a continuidade, mas não aumenta os dias estudados ou o progresso da missão de estudar 5 dias na semana.

Exemplo: estudar nos dias 1, 2 e 3, faltar no dia 4 e retomar a meta no dia 5 gera uma sequência de **4 dias estudados**, com o dia 4 protegido. Outra falta no mesmo mês não recebe proteção. Se a falta for no último dia do mês, vale a disponibilidade desse mês, mesmo que a retomada aconteça no mês seguinte.

## Recompensas

Todas exigem coleta explícita. Abrir a jornada, concluir a missão ou desbloquear um marco não concede XP automaticamente. Os créditos entram no extrato na data da coleta e atualizam a mesma fonte usada por painel, patente e ranking.

| Período | Objetivo | XP |
|---|---|---|
| Diário | Responder 10 questões diferentes | 10 |
| Diário | Acertar 5 questões diferentes consecutivas | 10 |
| Diário | Confirmar 30 minutos de foco | 10 |
| Diário | Responder questões de 2 disciplinas classificadas | 10 |
| Diário | Meta de estudo: 5 questões diferentes ou 10 minutos de foco | 5 |
| Diário | Presença, separada da sequência | 1 |
| Semanal | Confirmar 5 horas de foco | 40 |
| Semanal | Responder 100 questões diferentes | 40 |
| Semanal | Alcançar a meta de estudo em 5 dias | 30 |
| Semanal | 70% de acertos com pelo menos 20 questões diferentes | 25 |
| Especial, uma vez | Primeiro caderno finalizado com pelo menos 5 respostas | 15 |
| Especial, uma vez | Responder 50 questões diferentes no total | 25 |
| Especial, uma vez | Criar ou participar de uma Ágora | 10 |
| Especial, uma vez | Convite válido: novo aluno, 24h de conta, 10 questões distintas em 2 dias | 25 |
| Sequência, uma vez por marco | 3 / 7 / 14 / 30 / 60 / 100 dias estudados | 10 / 20 / 35 / 75 / 150 / 250 |

Missões diárias e semanais consideram a **primeira resposta de cada questão no período**. Repetir um erro corretamente no mesmo período não melhora artificialmente a precisão ou a sequência de acertos da missão. A ordem da sequência de acertos é a dos cadernos finalizados e dos itens dentro de cada caderno, não a ordem de cliques ou alterações de alternativas. A precisão semanal começa a progredir depois de 20 questões diferentes. Uma missão já concluída mantém seu direito à recompensa mesmo se novas respostas reduzirem a porcentagem depois.

Disciplinas usam os conteúdos congelados no caderno, sem reclassificar o histórico ao mudar o catálogo. Quando houver múltiplos conteúdos, vale a primeira disciplina reconhecida; uma questão sozinha não representa duas disciplinas. Matemática pode ser reconhecida pela área; questões de outras áreas sem conteúdo classificado não contam para esta missão específica.

O incentivo diário por recompensas soma no máximo 46 XP; as quatro missões semanais, 135 XP. As quatro especiais e os marcos concedem 615 XP no total, uma vez por aluno. Esses bônus são separados dos créditos limitados de foco e primeiro acerto. As nove distinções anteriores continuam sem XP; os seis marcos registram uma distinção e uma recompensa associada, com crédito somente pela coleta.

Missões são persistidas na transação que finaliza respostas ou confirma foco, inclusive sem abrir a jornada. Ao virar o período, missões incompletas expiram; concluídas permanecem disponíveis em uma lista paginada até serem coletadas. A primeira consulta reconhece os dias históricos para sequência/melhor sequência, marcos e especiais. Não cria missões diárias antigas retroativamente. A proteção automática só é avaliada quando o dia atual qualifica pela primeira vez.

## API

Base `/api/v1`, autenticação por cookie existente.

| Rota | Contrato |
|---|---|
| GET `/engagement?page=1&pageSize=6` | Jornada privada, progresso e recompensas antigas prontas paginadas; `pageSize` máximo 20 |
| POST `/engagement/rewards/:id/claim` | JSON `{}`, origem válida e `X-CSRF-Token`; coleta somente do proprietário |

Consulta retorna `today`, `timeZone`, `weekStart`, `serverNow`, `streak` (`current`, `longest`, `todayComplete`, disponibilidade de proteção/recuperação), `goal`, `calendar`, `rewards` atuais e `pending` (`total`, `page`, `pageSize`, `rewards`). O calendário distingue estudo, proteção e dias futuros.

Recompensa: `id`, `code`, `category`, `period`, `periodEnd` exclusivo, `title`, `description`, `unit`, `progress`, `target`, `xpReward`, `completedAt`, `claimedAt`, `state`. Estados: `IN_PROGRESS`, `READY`, `CLAIMED`, `EXPIRED`. Missões usam código/período únicos por usuário. Marcos e especiais usam período `lifetime`.

Coleta retorna `{reward, xpEarned, alreadyClaimed}`. Repetição retorna `xpEarned: 0, alreadyClaimed: true`. Recurso de outro usuário: 404; missão incompleta: 409 `reward_not_ready`. Campos como XP/progresso no body são rejeitados. O servidor recalcula o progresso a partir das atividades, bloqueia o usuário e grava crédito e coleta na mesma transação. A chave única `reward:<id>` protege contra crédito duplicado, inclusive em requisições simultâneas.

Não há rota para alterar progresso, dia estudado, fuso ou proteção pelo cliente. Consultas e transações usam o banco local; nenhuma chamada externa de questões foi adicionada. A classificação automática continua sendo uma sugestão de conteúdo, não uma validação pedagógica oficial.

## Arquivos e verificação

- `src/modules/engagement-rules.ts`: catálogo, contagem distinta e cálculo de sequência.
- `src/modules/engagement.ts`: persistência, proteção, conciliação, API e coleta.
- `src/modules/simulados.ts` e `study-sessions.ts`: atualização na transação de estudo existente.
- `public/journey.js`, `journey.css`, `index.html` e integração em `app.js`: interface com DOM seguro, temas e teclado.
- `prisma/migrations/20261018035354_engagement_rewards`: evolução aditiva, sem reescrever catálogos ou XP.
- `tests/engagement.test.cjs`: regras, limites, histórico, isolamento, CSRF, coleta concorrente, precisão, viradas e os 100 dias de sequência.
- `npm run test:browser:journey`: fluxo integrado em Chromium 1280/390 px, incluindo presença, calendário, proteção, filtros, coleta, recarga, paginação, perfil e temas.

Amigos, indicações válidas, Ágoras, meta coletiva semanal e metas pessoais foram implementados na etapa social. Recompensas de convite e participação usam o mesmo resgate idempotente. Metas pessoais não reduzem o critério de qualificação da sequência. Ver [social-e-aprendizagem.md](social-e-aprendizagem.md). Outros fusos, salas ao vivo e notificações permanecem futuros. A validação limita repetição e duplicidade; não comprova atenção humana ou aprendizado e não detecta toda automação sofisticada.
