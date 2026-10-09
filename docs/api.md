# API REST — /api/v1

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
| GET `/questions` | Privado | year obrigatório; area/language/page/pageSize | `{ questions, total, page, pageSize }` |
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
| GET `/users/me/stats` | Privado | — | Totais, accuracy, areas e até 20 pontos de evolução |
| GET `/users/me/xp` | Privado | — | `{ xp, rule }` |
| GET `/ranking` | Público | Paginação | `{ ranking: [{ name, xp, position }], page, pageSize }` |

`GET /exams` informa somente anos/áreas/idiomas importados e contagens por combinação. Não afirma que todo o acervo externo está disponível localmente.

Áreas: `LINGUAGENS`, `HUMANAS`, `NATUREZA`, `MATEMATICA`. Idioma: `ingles`, `espanhol` ou `none`. Um idioma inclui suas questões estrangeiras e as questões comuns (`none`); `none` exclui questões estrangeiras.

## Criar simulado

```json
{
  "title": "Revisão de Matemática",
  "year": 2023,
  "areas": ["MATEMATICA"],
  "language": "none",
  "questionCount": 5,
  "durationMin": 20
}
```

Título 1–120 caracteres; ano 2009–2100, mas precisa de catálogo; 1–4 áreas distintas; 1–50 questões; 1–300 minutos. Defaults: título "Simulado ENEM", idioma none. Seleção aleatória sem repetição, sem garantia de distribuição igual entre áreas selecionadas. Filtros indisponíveis ou quantidade insuficiente: 422.

Iniciar tentativa somente uma vez. Para retomar, utilizar o id retornado na listagem de simulados. Cada alteração de resposta usa PUT, incluindo limpeza com null. Antes do prazo, somente respostas salvas contam; o frontend não envia percentual, nota, correctKey ou XP.

## Resultado e estatísticas

Resultado: id/simuladoId/title/status/datas, totalQuestions, answeredCount/correctCount/wrongCount/unansweredCount/percentage/xpEarned e itens com conteúdo congelado, selectedKey/correctKey/isCorrect/explanation. `explanation` é null quando a fonte não disponibiliza uma explicação.

- `percentage` do simulado = corretas / total de itens × 100, incluindo não respondidas no denominador.
- `accuracy` das estatísticas = corretas / respondidas × 100; zero se não houver respostas.
- XP = respondidas + 2 × corretas. Resultado repetido não duplica XP.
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
