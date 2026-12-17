# API REST — /api/v1

## Interface simplificada e progresso

A interface atual tem Questões, Simulados, Meu progresso, Ranking e conta secundária. Foco, missões, comunidade e dificuldade permanecem como APIs históricas, sem telas nem chamadas pelo frontend simplificado. [produto.md](produto.md) é a referência de escopo atual.

## Perfil e conquistas

O perfil privado usa `GET /users/me/achievements` (medalhas, patente por XP, molduras e data da foto).
`PUT /users/me/frame` recebe `{"frame":"orbita"}`; `base`, `orbita` e `constelacao` exigem respectivamente 0, 1 e 3 medalhas.
`PUT /users/me/photo` recebe `{"image":"<base64>"}` de um JPEG/PNG de até 2 MiB. O servidor recorta e regrava a imagem como JPEG 320×320 sem metadados.
`GET /users/me/photo` entrega a foto exclusivamente à própria sessão; `DELETE /users/me/photo` restaura a marca padrão. As escritas exigem CSRF.

## Ranking geral e semanal

- `GET /ranking?period=all|week&page=1&pageSize=10` (público; padrão `all`, até 50 por página): retorna `{period,page,pageSize,total,ranking,me,weekStart,weekEnd,timeZone}`. Cada linha: `{name,xp,position,patent,isMe,frame,medalCount,level}`. `me` contém a própria posição, mesmo fora da página, apenas para sessão participante; sem sessão é null. IDs e e-mails não são publicados. `patent` usa XP total também no semanal.
- `GET /users/me/ranking` (sessão): `{eligible,participating}` sem criar perfil. Somente estudantes participam.
- O ranking é automático para todos os estudantes. A rota `GET /users/me/ranking` informa apenas elegibilidade. Não existe mais opção de sair.
- O ranking inclui todos os estudantes automaticamente, com nome, XP, nível, moldura e quantidade de medalhas. Foto, e-mail e respostas nunca são exibidos. XP vem exclusivamente de `XpEvent`; nunca de `User.xp`, `RankingEntry` ou valores enviados pelo navegador. A entrada reconcilia os créditos históricos do próprio usuário.
- Geral soma todos os créditos preservados. Semanal soma créditos com `day` de segunda até hoje em `America/Sao_Paulo` e `earnedAt` não futuro; a semana termina domingo. Virada semanal não altera créditos. Empates: criação da conta crescente e ID crescente. Consulta de linhas, total e posição pessoal usa snapshot consistente do banco.
- A tela em `/#/ranking` oferece alternância de período, atualização, paginação, estado vazio e recuperação de erro. Não carrega as APIs sociais antigas.

`GET /users/me/progress` exige sessão e retorna:

```json
{
  "xp": 123,
  "level": { "code": "iniciado", "title": "Iniciado", "minXp": 100, "xp": 123, "next": { "code": "estudioso", "title": "Estudioso", "minXp": 300, "iconUrl": "/assets/patents/estudioso.svg" }, "iconUrl": "/assets/patents/iniciado.svg", "xpToNext": 177, "progressXp": 23, "rangeXp": 200, "progressPercent": 11.5 },
  "streak": { "current": 1, "longest": 2, "todayComplete": true },
  "day": "2026-10-18",
  "timeZone": "America/Sao_Paulo"
}
```

XP vem de `XpEvent`, incluindo valores históricos preservados. Níveis reutilizam as faixas existentes. A sequência simples conta dias distintos de `LearningActivity` QUESTION: uma resposta já conta, correta ou errada, e simulados registram atividades ao finalizar. Visitas, foco e proteção legada não contam. Se hoje ainda não houver resposta, a sequência de ontem permanece visível até o fim do dia local; dias futuros são ignorados. Essa leitura não gera nem coleta recompensas e não substitui a regra histórica de `/engagement`.

## APIs das etapas anteriores

Estudo avulso, dificuldade percebida, revisão de erros, metas, amizades, perfis e Ágoras: [social-e-aprendizagem.md](historico/social-e-aprendizagem.md). Escritas seguem a autenticação por cookie, CSRF e proteção de origem existentes. O ranking geral agora é automático para estudantes.

Sessões de foco, resumo de tempo, extrato de XP e contratos de controle: [estudo-e-xp.md](historico/estudo-e-xp.md#api). Todas essas rotas usam a autenticação e a proteção CSRF existentes.

Missões, calendário, sequência e recompensas: [jornada.md](historico/jornada.md#api). `GET /engagement` consulta o progresso privado; `POST /engagement/rewards/:id/claim` coleta uma recompensa pronta com JSON `{}` e CSRF. XP nunca é recebido do cliente.

## Filtros de conteúdo e revisão editorial

Detalhes de operação e taxonomia: [Classificação por conteúdo](conteudos.md). Rotas adicionais sob `/api/v1`:

| Método e rota | Acesso e contrato |
|---|---|
| `GET /questions/taxonomy` | Sessão; lista disciplinas `{id,name,area,topics:[{id,name}]}` |
| `GET /classification/questions` | Administrador; `status=PENDING`, `AUTOMATIC`, `APPROVED`, `REJECTED` ou `UNCLASSIFIED`, `area` opcional e paginação. Pendentes incluem questões sem sugestão. Não retorna gabarito. |
| `PUT /classification/questions/:id` | Administrador + CSRF; `{topicIds: string[],status: "APPROVED" ou "REJECTED",revision: number}`. Use revisão 0 quando não há classificação. Aprovação exige 1–12 conteúdos conhecidos da área; rejeição limpa os conteúdos publicados. Conflito: 409. |

`GET /questions` e `/questions/availability` aceitam também `subject=matematica` e `topics=matematica.porcentagem,matematica.regra-de-tres`. Vários conteúdos são combinados por OU, e os demais filtros por E. A disciplina escolhida deve conter todos os conteúdos enviados. Classificações automáticas e aprovadas são consideradas. A ausência dos parâmetros mantém o catálogo por área, incluindo questões sem classificação. Esses dois parâmetros permanecem como contrato de API, mas a interface do estudante filtra apenas por área, edição e idioma e exibe somente a área na questão. DTOs incluem `topics: string[]` com rótulos publicados e `classificationMethod: "automatic" | "reviewed" | null`, usados pela curadoria, sem dados internos de revisão ou gabarito. A atribuição `AUTOMATIC` é feita exclusivamente pelo comando administrativo local; a API de revisão continua exigindo administrador e CSRF para aprovar/rejeitar.

`POST /simulados` aceita `subject` e `topics: string[]` opcionais com as mesmas regras. Os parâmetros são salvos em `filters`. A interface de Novo simulado envia apenas área, edição, idioma e quantidade; os filtros de conteúdo seguem aceitos para clientes existentes. O modo `completeExam` rejeita filtros de conteúdo; disponibilidade não anuncia prova completa quando há esses filtros. `/auth/session` e o usuário público da própria sessão incluem `canReviewQuestions`, derivado do papel no servidor; esse campo não é editável pelo cliente.

JSON em todas as operações com body. Respostas privadas usam `Cache-Control: no-store`. IDs são strings UUID. Datas em ISO UTC. Paginação `page` (1–10000), `pageSize` (1–50); padrão 20, ranking 10.

## Sessão e segurança

Cadastro e login retornam `{ user: { id, name, email, createdAt }, csrfToken, expiresAt }` e configuram cookie `enem_session`. O cadastro já inicia sessão. Enviar o cookie nas chamadas privadas e `X-CSRF-Token` nas alterações; recuperar o token após recarga com `GET /auth/session`.

Rotas **privadas** exigem sessão. Rotas de simulado/tentativa também exigem proprietário. Gabarito só existe nas respostas de finish/result finalizado.

| Método / rota | Acesso | Entrada | Sucesso |
|---|---|---|---|
| POST `/auth/register` | Público | name, email, password | 201, sessão e perfil |
| POST `/auth/login` | Público | email, password | 200, sessão e perfil |
| GET `/auth/session` | Privado | Cookie | 200, sessão e perfil |
| POST `/auth/logout` | Privado + CSRF | `{}` | 204, revoga cookie no banco |
| GET `/users/me` | Privado | — | Perfil sem hash |
| PATCH `/users/me` | Privado + CSRF | `{ name }` | Perfil atualizado |
| GET `/exams` | Público | — | `{ exams, source: 'local_catalog', message }` |
| GET `/questions` | Privado | year ou years; area ou areas ou day; language/page/pageSize | `{ questions, total, page, pageSize }` |
| GET `/questions/availability` | Privado | Mesmos filtros; questionCount opcional | `{ total, areas, quotas, completeExamAvailable, years }` |
| GET `/questions/:id` | Privado | UUID | Questão normalizada sem gabarito |
| POST `/simulados` | Privado + CSRF | Exemplo abaixo | 201, configuração e id |
| GET `/simulados` | Privado | Paginação | `{ simulados, total, page, pageSize }` |
| GET `/simulados/:id` | Privado | UUID | Configuração e resumo de tentativa |
| POST `/simulados/:id/attempts` | Privado + CSRF | `{}` | 201, tentativa, itens e expiresAt |
| GET `/attempts/:id` | Privado | UUID | Tentativa e respostas, sem gabarito |
| PUT `/attempts/:id/answers/:itemId` | Privado + CSRF | `{ selectedKey: 'A' }` ou null | `{ itemId, selectedKey, answeredAt }` |
| POST `/attempts/:id/finish` | Privado + CSRF | `{}` | Resultado completo; idempotente |
| GET `/attempts/:id/result` | Privado | UUID | Resultado se finalizada ou já expirada |
| GET `/users/me/history` | Privado | Paginação | Tentativas finalizadas, percentuais e XP |
| GET `/users/me/stats` | Privado | — | Totais, patent, accuracy, areas e até 20 pontos de evolução |
| GET `/users/me/xp` | Privado | — | `{ xp, rule }` |
| GET `/ranking` | Público | Paginação | `{ ranking: [{ name, xp, position, patent }], page, pageSize }` |
| GET `/achievements` | Público | — | `{ achievements, patents }`: catálogo e faixas de XP |
| GET `/users/me/achievements` | Privado | — | Distinções com progress, target, unlocked e unlockedAt |

`GET /exams` informa somente anos/áreas/idiomas importados e contagens por combinação. Não afirma que todo o acervo externo está disponível localmente.

Cada ano também inclui `presets: [{ id, label, areas, questionCount, durationMin }]`. O catálogo aceita `year=2023` ou `years=2022,2023` (exclusivos), uma área (`area=MATEMATICA`), várias (`areas=LINGUAGENS,HUMANAS`) ou dia (`day=1` ou `day=2`), sem combinar os três filtros de área/dia. O dia considera a distribuição de áreas **de cada ano**. A navegação anterior/próxima usa `pageSize=1` e `page`. Anos repetidos são rejeitados.

`GET /questions/availability` usa a mesma seleção do catálogo e dos simulados. Retorna contagens por área, quotas equilibradas para treinos por dia e cobertura para prova completa. Não retorna enunciados nem gabaritos. `completeExamAvailable` só é true para um dia de uma única edição com pelo menos 45 questões válidas em cada uma das duas áreas.

Áreas: `LINGUAGENS`, `HUMANAS`, `NATUREZA`, `MATEMATICA`. Idioma: `ingles`, `espanhol` ou `none`. Um idioma inclui suas questões estrangeiras e as questões comuns (`none`); `none` exclui questões estrangeiras.

## Criar simulado

```json
{
  "title": "Revisão de Matemática",
  "years": [2022, 2023],
  "areas": ["MATEMATICA"],
  "language": "none",
  "questionCount": 5,
  "durationMin": 20,
  "orderMode": "random",
  "preset": "custom"
}
```

Título 1–120 caracteres; `year` (compatibilidade) ou `years` com 1–100 edições distintas entre 2009–2100; 1–4 áreas distintas; **1–90 questões; 1–330 minutos**. Defaults: título "Simulado ENEM", idioma none, orderMode random, preset custom. Seleção sem repetição; `official` ordena por edição decrescente e índice crescente, `random` embaralha. Sem dia, o modo personalizado não garante distribuição igual entre áreas. Filtros indisponíveis ou quantidade insuficiente: 422. Simulados antigos maiores continuam acessíveis; o novo limite vale para criação.

`preset`: `custom`, `day1`, `day2`, `linguagens45`, `humanas45`, `natureza45` ou `matematica45`. Modelos diferentes de custom definem áreas/dia e quantidade no servidor; `durationMin` pode personalizar o tempo até 330 minutos ou ser omitido para usar o padrão. Exemplo: `{ "years": [2023], "preset": "day1", "language": "ingles" }`. Os modelos de área usam 45 questões; de dia, 90. Modelos com Linguagens a partir de 2010 exigem inglês ou espanhol (`422 language_required`).

No modo `custom`, informar `areas` **ou** `day`, além de `questionCount` e `durationMin`. Exemplo: `{ "years": [2016, 2017], "day": 1, "language": "ingles", "questionCount": 30, "durationMin": 90 }`. As questões são distribuídas igualmente entre as áreas elegíveis; restos de divisão vão às primeiras áreas do filtro. Misturar épocas pode incluir três áreas, pois a composição do dia mudou em 2017. Não há redução silenciosa nem uso de anos fora da seleção quando falta cobertura.

`completeExam: true` exige um dia, uma única edição, 90 questões e cobertura de 45 por área. Presets de dia com um único ano ativam esse requisito por padrão. Com várias edições, são treinos mistos e `completeExam` fica false; pedir true retorna 400. A disponibilidade é novamente verificada durante a criação, em transação.

Até 2016: dia 1 Humanas/Natureza; dia 2 Linguagens/Matemática. A partir de 2017: dia 1 Linguagens/Humanas; dia 2 Natureza/Matemática. Tempos dos dias: 270/330 minutos até 2016, 330/270 em 2017 e 330/300 a partir de 2018. Modelos de área usam 150 minutos para treino. A redação não faz parte do simulado.

Iniciar tentativa somente uma vez. Para retomar, utilizar o id retornado na listagem de simulados. Cada alteração de resposta usa PUT, incluindo limpeza com null. Antes do prazo, somente respostas salvas contam; o frontend não envia percentual, nota, correctKey ou XP.

No frontend, o menu lateral permite salto direto e anterior/próxima. O mapa distingue respondida/pendente e, após finalizar, correta/errada/branco com símbolos e rótulos acessíveis. Riscar alternativas só altera a apresentação: persiste em localStorage por usuário/tentativa/item, sem enviar respostas ou tocar no gabarito. Falha nesse armazenamento não impede responder.

A interface separa o criador (`/#/estudar`), consulta (`/#/questoes`) e provas anteriores (`/#/simulados`). A criação segue três passos e envia o contrato `custom`, com áreas ou dia explícitos; uma única edição/dia com 90 itens pede `completeExam: true`. As demais seções também têm endereços próprios; tentativas/resultados usam `/#/prova/<id>` e `/#/resultado/<id>`. O tema é uma preferência local (`academy:theme`), com o tema do sistema na primeira visita, sem alterar a API.

O menu lateral pode ser fechado pelo botão interno e reaberto no cabeçalho. No desktop, `academy:sidebar-collapsed` guarda essa preferência; no mobile, abrir/fechar o menu não altera a preferência do desktop. Fontes e ícones são servidos pela própria aplicação; origens externas não são adicionadas à CSP. Proveniência/licenças das fontes em `public/assets/fonts/`.

## Academia de Piltover

`patent` em stats/ranking: `{ code, title, minXp, iconUrl, xp, next, xpToNext, progressXp, rangeXp, progressPercent }`. `next` é a próxima patente ou null; Luminar mantém barra em 100% e xpToNext zero. Configuração única em `src/modules/gamification.ts`; XP é a soma de `XpEvent`, incluindo créditos históricos, sem caches legados nem bônus de medalhas.

| Patente | XP mínimo |
|---|---:|
| Aprendiz | 0 |
| Iniciado | 100 |
| Estudioso | 300 |
| Pesquisador | 700 |
| Inventor | 1.500 |
| Especialista | 3.000 |
| Mestre da Academia | 6.000 |
| Luminar | 10.000 |

| Distinção | Condição exata |
|---|---|
| Primeira Engrenagem | Primeiro simulado finalizado com pelo menos 1 resposta |
| Caderno de Campo | 50 respostas acumuladas em tentativas finalizadas |
| Método e Precisão | Pelo menos 80% do total corretas em simulado de ≥10 itens, incluindo brancos no denominador |
| Obra-Prima | Todos os itens corretos em simulado de ≥10 itens |
| Pesquisa Continuada | 5 tentativas finalizadas, cada uma com ≥5 respostas |
| Domínio das Linguagens | 25 acertos em Linguagens |
| Visão Humanista | 25 acertos em Ciências Humanas |
| Método Científico | 25 acertos em Ciências da Natureza |
| Precisão Matemática | 25 acertos em Matemática |

Acertos por área usam os itens congelados e respostas corrigidas, mesmo se o catálogo mudar. O catálogo público define code/title/description/iconUrl/symbol/target/xpReward (sempre zero). A rota privada inclui progress limitado ao target, unlocked e unlockedAt. O desbloqueio usa Achievement/UserAchievement e a mesma transação de correção/XP; a unicidade existente impede duplicações. Finalizações de tentativas diferentes do mesmo aluno também serializam a agregação.

Histórico anterior: `npm run achievements:backfill` ou `npm run achievements:backfill -- --user-id <UUID>`. O job pagina usuários com tentativas finalizadas e usa uma transação por aluno, preservando a data do primeiro marco e desbloqueios existentes. Reexecutá-lo não duplica registros nem concede XP.

## Resultado e estatísticas

Resultado: id/simuladoId/title/status/datas, totalQuestions, answeredCount/correctCount/wrongCount/unansweredCount/percentage/xpEarned e itens com conteúdo congelado, selectedKey/correctKey/isCorrect/explanation. `explanation` é null quando a fonte não disponibiliza uma explicação.

- `percentage` do simulado = corretas / total de itens × 100, incluindo não respondidas no denominador.
- `accuracy` das estatísticas = corretas / respondidas × 100; zero se não houver respostas.
- Novas tentativas: 3 XP no primeiro acerto de cada questão por aluno e 1 XP adicional por revisão correta após 24h de um erro, uma vez por questão. Erros e brancos não concedem XP. Tentativas já iniciadas na regra anterior mantêm sua regra e os pontos históricos são preservados. Resultado repetido não duplica XP.
- Resultado de tentativa em andamento: 409. Se o prazo venceu, consulta/finalização encerra com as respostas já salvas.
- Empates do ranking são ordenados deterministicamente por criação e id do usuário; posição é ordinal, não ranking competitivo com empate compartilhado.

## Validações e erros

Cadastro: nome 2–120; e-mail válido até 254, trim/lowercase e UNIQUE; senha mínimo 8 caracteres e máximo 72 bytes UTF8. Perfil aceita somente nome. Bodies desconhecidos são rejeitados nos schemas de escrita.

```json
{ "error": { "code": "insufficient_questions", "message": "Há 3 questões disponíveis para estes filtros." } }
```

400 validation_error/invalid_json (fields quando aplicável); 401 unauthorized/invalid_credentials; 403 invalid_csrf/invalid_origin; 404 not_found (inclui recurso de outro usuário); 409 conflict/already_started/not_finished/attempt_closed; 413 body_too_large; 415 unsupported_media_type; 422 insufficient_questions; 429 rate_limited (Retry-After em segundos); 500 internal_error. A indisponibilidade do provedor afeta o comando de importação, não consultas ao catálogo já importado.

## Exemplo frontend

```js
const session = await fetch('/api/v1/auth/session', { credentials: 'include' }).then(r => r.json());
const response = await fetch('/api/v1/simulados', {
  method: 'POST', credentials: 'include',
  headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': session.csrfToken },
  body: JSON.stringify({ year: 2023, areas: ['MATEMATICA'], questionCount: 5, durationMin: 20 })
});
if (!response.ok) throw new Error((await response.json()).error.message);
```

Verificar status HTTP em todas as chamadas. Sessão/token CSRF ficam na memória da página; não colocar senha ou token no URL/localStorage.
