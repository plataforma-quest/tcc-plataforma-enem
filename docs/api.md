# API do Noesis

Com a configuração local, use `http://localhost:3333/api/v1` como endereço base. A verificação do servidor fica fora desse prefixo, em `GET /health`. Quando o banco está acessível, a resposta é `{"status":"ok","database":"connected"}`.

## Autenticação

Envie o corpo das requisições em JSON com `Content-Type: application/json`. O cadastro e o login retornam `user`, `csrfToken` e `expiresAt`. O navegador recebe o cookie `enem_session`.

Para alterar dados após o login, mantenha o cookie e envie o valor de `csrfToken` no cabeçalho `X-CSRF-Token`. Ao recarregar a página, consulte `GET /auth/session` para recuperar os dados da sessão.

| Método | Rota | Uso |
| --- | --- | --- |
| POST | `/auth/register` | Criar conta com `name`, `email` e `password`. |
| POST | `/auth/login` | Entrar com `email` e `password`. |
| GET | `/auth/session` | Consultar a sessão atual. |
| POST | `/auth/logout` | Encerrar a sessão. Retorna 204. |
| GET | `/users/me` | Consultar os dados da conta. |
| PATCH | `/users/me` | Alterar o nome público com `{"name":"Estudante"}`. |

O nome aceita de 2 a 120 caracteres. A senha deve ter pelo menos 8 caracteres e ocupar no máximo 72 bytes em UTF-8.

## Questões

Consulte `GET /exams` para listar as edições disponíveis, os idiomas e a quantidade de questões por área. Essa consulta é pública. As rotas de questões exigem login.

```http
GET /api/v1/questions?year=2023&area=MATEMATICA&page=1&pageSize=10
```

A resposta contém `questions`, `total`, `page` e `pageSize`. As listas paginadas começam na página 1 e aceitam até 50 itens por página.

| Filtro | Valores |
| --- | --- |
| `year` ou `years` | Informe uma edição ou uma lista separada por vírgulas, como `years=2022,2023`. Use apenas uma das duas opções. |
| `area`, `areas` ou `day` | Escolha uma área, várias áreas separadas por vírgulas ou o dia 1 ou 2. Use no máximo um desses filtros. |
| `language` | `none`, `ingles` ou `espanhol`. As questões comuns entram em todas as opções. |
| `subject` e `topics` | Identificador da disciplina e até 12 conteúdos separados por vírgulas. Consulte `GET /questions/taxonomy`. |

As áreas são `LINGUAGENS`, `HUMANAS`, `NATUREZA` e `MATEMATICA`. Use `GET /questions/availability` com os mesmos filtros e `questionCount` para conferir a quantidade disponível por área antes de montar o simulado.

### Responder uma questão

Consulte `GET /questions/:id` para obter o enunciado e as alternativas. Em seguida, envie a resposta para `POST /questions/:id/answer`.

```json
{
  "selectedKey": "B",
  "requestKey": "4c6be8cf-4b29-4727-b2ba-d68731b5a760"
}
```

Gere um UUID para cada nova resposta. Se a conexão falhar, repita o envio com a mesma chave e a mesma alternativa. Reutilizar a chave para outra resposta gera um conflito. A correção fica bloqueada se a questão fizer parte de uma prova em andamento do estudante.

## Simulados

Crie o simulado com `POST /simulados`. O exemplo usa dez questões de Matemática e um prazo de 30 minutos.

```json
{
  "title": "Matemática — 2023",
  "year": 2023,
  "areas": ["MATEMATICA"],
  "questionCount": 10,
  "durationMin": 30,
  "orderMode": "random"
}
```

No modo personalizado, informe `year` ou `years`, `areas` ou `day`, de 1 a 90 questões e de 1 a 330 minutos. No corpo JSON, `years` e `areas` são listas. Para seguir a ordem da prova, use `orderMode: "official"`.

O campo `preset` também aceita `day1`, `day2`, `linguagens45`, `humanas45`, `natureza45` e `matematica45`. Consulte `GET /exams` para conferir as opções de cada edição. Um dia completo exige 90 itens da mesma edição e 45 questões por área.

| Etapa | Método e rota | Resultado |
| --- | --- | --- |
| Listar | `GET /simulados` | Simulados da conta. |
| Consultar | `GET /simulados/:id` | Dados do simulado. |
| Iniciar | `POST /simulados/:id/attempts` | Uma tentativa com identificador próprio e prazo de entrega. |
| Retomar | `GET /attempts/:id` | Questões e alternativas salvas. |
| Responder | `PUT /attempts/:id/answers/:itemId` | Envie `{"selectedKey":"B"}` ou `{"selectedKey":null}` para desmarcar. |
| Finalizar | `POST /attempts/:id/finish` | Encerra a tentativa. |
| Corrigir | `GET /attempts/:id/result` | Gabarito, acertos, erros, itens em branco e XP. |

Nas rotas `/attempts`, use o identificador da tentativa. O valor de `:itemId` vem de `items[].id` dessa tentativa. O percentual do resultado considera o total de questões da prova, inclusive as que ficaram em branco.

## Desempenho e perfil

| Método e rota | Uso |
| --- | --- |
| `GET /users/me/continue-study` | Localizar a tentativa em andamento. |
| `GET /users/me/history` | Consultar o histórico de simulados finalizados. |
| `GET /users/me/stats` | Consultar totais e desempenho por área. |
| `GET /users/me/learning-progress` | Consultar o desempenho por disciplina. |
| `GET /users/me/review-questions` | Listar questões cuja última resposta foi incorreta. |
| `GET /users/me/progress` | Consultar XP, nível e sequência de estudos. |
| `GET /users/me/xp` | Consultar o total e a regra de pontuação. |
| `GET /achievements` | Listar medalhas e patentes disponíveis. A consulta é pública. |
| `GET /users/me/achievements` | Consultar medalhas, molduras e nível da conta. |
| `PUT /users/me/frame` | Enviar `frame` com o valor `base`, `orbita` ou `constelacao`. |
| `GET /users/me/photo` | Obter a foto privada em JPEG. Retorna 404 se não houver foto. |
| `PUT /users/me/photo` | Enviar `image` com o conteúdo em Base64, sem prefixo. Aceita JPEG ou PNG de até 2 MB. |
| `DELETE /users/me/photo` | Remover a foto. |

## Ranking

A consulta pública `GET /ranking?period=week&page=1&pageSize=10` retorna a classificação semanal. Use `period=all` para o total acumulado. Por padrão, o ranking mostra 10 estudantes por página.

A resposta inclui `ranking`, `total`, `me`, `weekStart`, `weekEnd` e `timeZone`. O campo `me` traz a posição do estudante autenticado mesmo quando ele está em outra página. Para visitantes, o valor é `null`. A participação é automática para contas de estudante e pode ser consultada por `GET /users/me/ranking`.

## Revisão do catálogo

As duas rotas exigem uma conta com a função `ADMIN`.

- `GET /classification/questions` filtra a fila por `status` e `area`. Use `UNCLASSIFIED` para localizar questões sem registro.
- `PUT /classification/questions/:id` recebe `revision`, `topicIds` e `status`. Use `APPROVED` com conteúdos da área ou `REJECTED` com uma lista vazia. Se a revisão mudou, consulte a fila novamente.

Consulte o [guia de classificação](conteudos.md) para preparar a conta e gerar sugestões.

## Erros

A API devolve `error.code` e `error.message`. Falhas de validação também podem incluir `error.fields`.

| HTTP | Como proceder |
| --- | --- |
| 400 | Confira o JSON, os campos e os filtros. |
| 401 | Verifique as credenciais ou entre novamente. |
| 403 | Confira a permissão, a origem e o token CSRF. |
| 404 | Confira o identificador e se o recurso pertence à conta. |
| 409 | Consulte o estado atual da tentativa, da resposta ou da revisão antes de repetir o envio. |
| 413 ou 415 | Verifique o tamanho do corpo e o tipo de conteúdo. |
| 422 | Confira o idioma e a disponibilidade de questões para os filtros escolhidos. |
| 429 | Aguarde o intervalo informado em `Retry-After`. |

## Rotas mantidas por compatibilidade

A interface atual não inclui telas para sessões de foco, missões ou comunidade. Essas rotas continuam disponíveis no servidor. Os módulos abaixo definem os parâmetros e as permissões de cada operação.

| Módulo | Rotas relacionadas |
| --- | --- |
| [Estudo](../src/modules/study-sessions.ts) | `/study-sessions`, `/users/me/study-summary` e `/users/me/xp-events`. |
| [Recompensas](../src/modules/engagement.ts) | `/engagement` e `/engagement/rewards/:id/claim`. |
| [Prática](../src/modules/learning.ts) | `/daily-question` e `/questions/:id/difficulty`. |
| [Comunidade](../src/modules/social.ts) | Rotas sob `/social`, incluindo amizades e grupos. |

[Arquitetura](arquitetura.md) · [Testes](testes.md) · [Guia](guia.md)
