# Comunidade e estudo avulso

Implementação na mesma aplicação Express/Prisma e frontend DOM existente. Cookies opacos, CSRF, proteção de origem, JSON, validação estrita e limites de requisição são reutilizados. Rotas abaixo usam `/api/v1`.

| Método e rota | Função |
| --- | --- |
| GET `/daily-question` | Questão global do dia em `America/Sao_Paulo`; estável para todos, sem gabarito antes da resposta e com a resposta própria depois de concluída |
| POST `/questions/:id/answer` | `{selectedKey, requestKey: UUID}`; correção e XP privados; recusa questão em prova ativa do proprietário |
| GET/PUT `/questions/:id/difficulty` | Média/quantidade e avaliação própria; escrita `{value: inteiro 0–10}` exige resposta avulsa anterior |
| GET `/users/me/learning-progress` | Desempenho por disciplina, última resposta de cada questão |
| GET `/users/me/review-questions` | Últimos erros do próprio aluno, paginados e sem gabarito |
| GET `/users/me/continue-study` | Simulado ativo mais recente e ainda no prazo |
| GET/PATCH `/social/me` | Identificador, avatar, privacidade, metas e código de indicação; GET inclui progresso pessoal |
| GET `/social/users?q=...` | Busca paginada por nome ou identificador, com `@` opcional; exclui perfis privados |
| GET `/social/profiles/:id` | Perfil autorizado e estatísticas consentidas; nunca e-mail, senha ou sessão |
| GET `/social/friends` | Amigos e solicitações paginados |
| POST/PATCH/DELETE `/social/friends/:id` | Solicitar, aceitar (`{accept:true}`) ou recusar/cancelar/remover |
| POST `/social/referrals` | Registrar `{code}` nas primeiras 24h da conta; validação posterior em `/social/me` |
| GET `/social/agora` | Grupo atual, progresso coletivo e membros/ranking semanal paginados |
| GET `/social/agora/room` | Sala da Ágora com todos os membros e presença de estudo derivada de sessões de foco válidas |
| POST `/social/agoras` | Criar grupo com `{name,description,image,weeklyGoalMinutes}` |
| POST `/social/agora/join` | Entrar pelo `{code}` de convite |
| PATCH `/social/agora` | Edição parcial por administrador; `{rotateInvite:true}` revoga o código anterior |
| DELETE `/social/agora` | Responsável encerra apenas um grupo sem outros membros |
| PATCH `/social/agora/members/:id` | Responsável define `{role: MEMBER/ADMIN/OWNER}`; OWNER transfere a responsabilidade |
| DELETE `/social/agora/members/:id` | Saída própria ou remoção autorizada de membro |
| GET `/social/ranking` | XP semanal entre amigos, com consentimento e paginação |

Paginação usa `page` e `pageSize` da validação comum. Escritas exigem cookie, origem válida e `X-CSRF-Token`. `visibility` aceita `PRIVATE`, `FRIENDS` ou `PUBLIC`; estatísticas têm flags `shareXp`, `shareTime`, `shareStreak`, `shareAchievements`. Avatares/imagens aceitam as doze chaves locais publicadas pela interface (`owl`, `sophia`, `atlas`, `athena`, `hermes`, `apollo`, `artemis`, `socrates`, `olive`, `laurel`, `column`, `cosmos`); não existe upload de arquivo neste fluxo.

Metas pessoais: `dailyQuestions` 1–100, `dailyMinutes` 5–240 e `weeklyMinutes` 30–1680. A meta de qualificação da sequência permanece 5 questões distintas ou 10 minutos; alterar preferências não facilita bônus. Meta coletiva: 30–10080 minutos por semana; inclui contribuições após a entrada e não concede XP automaticamente.

Respostas avulsas têm origem persistida em `StudyAnswer`, vínculo único em `LearningActivity` e chave de reenvio por usuário. XP por primeiro acerto/revisão usa as mesmas origens únicas do simulado. Resposta, XP, agregado diário e progresso de missões são atômicos. Avaliação percebida é independente de `Question.difficulty`.

A questão diária reutiliza esse fluxo. Uma seleção é persistida por dia e compartilhada entre todos os estudantes. O seletor evita os 60 dias anteriores quando o catálogo permite, prioriza classificações publicadas e nunca inclui o gabarito no DTO público. Atualizar a página mantém a mesma questão e mostra apenas a correção do próprio estudante, caso ele já tenha respondido.

Amizades usam par canônico de IDs, com CHECK de participantes e solicitante. Somente o destinatário aceita. Ágoras serializam alterações na linha do grupo e verificam os papéis novamente sob bloqueio; entrada respeita código atual e limite de membros. Resgates reutilizam a transação e chave única do sistema de missões.

A sala de estudos não cria uma fonte paralela de tempo. Um membro aparece como estudando somente quando possui `StudySession` em execução, com heartbeat recente dentro da concessão de 30 segundos e confirmação de atenção ainda válida. A resposta expõe apenas nome, avatar, papel e tempo da sessão atual aos integrantes da mesma Ágora; não inclui IDs de sessão ou controle. O frontend consulta a sala a cada 10 segundos enquanto a aba está visível e interrompe as consultas ao sair da Comunidade.

Este documento é histórico: as telas sociais não fazem parte do frontend atual, mas as APIs e tabelas continuam por compatibilidade. Testes: `tests/learning-social.test.cjs`.
