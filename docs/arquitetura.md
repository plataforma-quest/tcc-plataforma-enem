# Arquitetura do MVP

A interface atual tem Questões, Simulados, Meu progresso e Ranking, com conta secundária. É servida pelo mesmo Express, com `public/styles.css` como única camada de apresentação e `question-content.css` para Markdown. O frontend carrega `app.js`, `learning.js`, `theme.js` e o renderizador de questões, sem scripts de foco, jornada ou comunidade. Não há novo serviço, framework ou pacote frontend.

`src/modules/performance.ts` oferece `/users/me/progress`: XP do ledger e sequência simples de dias com atividade QUESTION, usando `questionStreak` em `src/lib/study-time.ts`. A regra é independente da qualificação/proteção de sequência dos módulos legados. Dados e APIs de foco, engajamento e social são mantidos para compatibilidade, mas o frontend não os consulta. Escopo vigente em [produto.md](produto.md); contratos em [api.md](api.md).

## Fluxo de execução

`src/server.ts` valida ambiente, conecta ao PostgreSQL e abre a porta. `src/app.ts` monta Express sem iniciar servidor, permitindo testes HTTP em portas temporárias.

Rotas → Zod/autenticação → serviço do módulo → Prisma/PostgreSQL. O importador é um comando de desenvolvimento separado; requisições de estudantes consultam o catálogo local, não dependem da ENEM.dev durante a resolução.

| Local | Responsabilidade |
|---|---|
| `src/config.ts` | Ambiente, origem, porta e diretório persistente de mídias |
| `src/modules/auth.ts` | Sessões, CSRF, cadastro/login/logout e perfil |
| `src/modules/questions/` | Contrato normalizado, adaptador ENEM, mídia, importação e consultas |
| `src/modules/simulados.ts` | Seleção por edição/área/dia, cotas, ordem aleatória/oficial, snapshot, tentativa, prazo, respostas e correção |
| `src/modules/performance.ts` | Histórico e estatísticas |
| `src/modules/ranking.ts` | Validação, paginação e resposta pública sem foto nem identificador de usuário |
| `src/modules/ranking-query.ts` | Soma XP antes de consultar medalhas e calcula a página e a posição do aluno na mesma consulta |
| `src/modules/gamification.ts` | Configuração única de patentes/distinções, progresso, desbloqueio transacional e backfill |
| `src/modules/study-sessions.ts` | Sessões de foco, intervalos confirmados, retomada, histórico e resumo de tempo |
| `src/modules/xp.ts` | Créditos únicos de XP, primeiro acerto, revisão de erro, limites de foco e conciliação histórica |
| `src/modules/engagement-rules.ts` | Catálogo de missões/marcos e regras puras de questões distintas e sequência |
| `src/modules/engagement.ts` | Progresso persistente, dias válidos, proteção mensal, calendário e resgate transacional |
| `src/lib/` e `src/middlewares/` | Erros públicos, validação e limitação de requisições |
| `public/` | Interface de demonstração sem framework nem regras de correção |
| `tests/` | Contrato do provedor, mídia, migrations, HTTP e browser |

## Decisões

- Monólito modular: um processo HTTP e um PostgreSQL. Sem Redis, microserviços ou abstrações genéricas de repositório.
- Catálogo local controlado + snapshot por item. Consultas e simulados continuam funcionando sem o provedor após importar.
- Uma tentativa por simulado. Para estudar novamente, criar outro simulado.
- Prazo absoluto calculado no servidor. Não há pausa nem extensão pelo frontend.
- Finalização tardia acontece ao consultar a tentativa/resultado, responder ou finalizar. Não há worker de expiração; histórico e estatísticas contabilizam apenas tentativas já finalizadas.
- Respostas e finalização obtêm o mesmo bloqueio `FOR UPDATE` da tentativa. Resultado, XP e desbloqueios são gravados em uma transação. O bloqueio adicional do usuário serializa a agregação de tentativas diferentes do mesmo estudante. Repetir `finish` retorna o resultado existente.
- XP e patente derivam de `XpEvent`: 3 XP por primeiro acerto, 1 XP por revisão correta de um erro após 24h (uma vez/questão) e 1 XP a cada 5 minutos de foco confirmado, até 24 XP/dia. Erros, brancos e repetições de acertos não pontuam. A versão 1 permanece em tentativas antigas; a migration copia seus totais sem recalcular. `User.xp`/`RankingEntry` continuam legados. Distinções existentes não concedem XP extra.
- O foco usa um intervalo aberto por sessão e uma sessão aberta por aluno, garantidos por índices parciais. Heartbeats de 15s confirmam tempo medido no servidor. Um intervalo sem confirmação por mais de 30s é descartado; a sessão pausa até retomada explícita. Há confirmação de presença a cada 10min. Retomadas sempre abrem um novo intervalo. O cliente pausa ao sair da tela/ocultar a página e não reproduz tempo offline.
- Bloqueios seguem a ordem entidade → usuário; créditos possuem chave de origem única por aluno. Ranking, perfil e painel usam o mesmo extrato. Esses limites reduzem abuso por repetição; um navegador não comprova aprendizado nem detecta automação sofisticada.
- Filtros do catálogo e dos simulados compartilham a resolução de áreas por ano/dia. A seleção por dia exige cotas balanceadas; prova completa exige cobertura suficiente de uma única edição.
- Riscos ficam no localStorage com chave por usuário/tentativa/item; não alteram respostas ou correção.
- Missões são atualizadas dentro das transações de correção e confirmação de foco. A consulta da jornada também concilia o histórico. Conclusões são preservadas após a virada de período; recompensas só entram no extrato após POST de coleta, sob bloqueio do usuário e origem única. O histórico antigo pode desbloquear marcos/especiais; não recria missões diárias de períodos passados.
- Sequência deriva de dias de estudo qualificados persistentes e proteções registradas. Presença não qualifica o dia. Uma falta pode ser protegida ao retomar após pelo menos 3 dias, uma vez por mês do dia perdido. Dias protegidos mantêm a continuidade, sem aumentar a quantidade de dias estudados. Sem cron, WebSocket ou serviço adicional. Ver [jornada.md](historico/jornada.md).

## Segurança

- Senhas: bcrypt, custo 12; 8 caracteres mínimos e até 72 bytes UTF8. Hash nunca sai na API.
- Cookie de sessão aleatório (256 bits), `HttpOnly`, `SameSite=Lax`, `Secure` em produção. No banco fica somente SHA-256 do token. Sessão expira em até 30 dias configuráveis, padrão 7.
- Token CSRF vinculado à sessão exigido para alterações autenticadas. Origin/Fetch Metadata e JSON obrigatório também protegem cadastro/login. Clientes HTTP sem Origin podem usar a API com JSON e CSRF nas operações privadas.
- A origem autorizada é `APP_ORIGIN`. O MVP usa frontend e backend no mesmo site; cross-site com cookies não é suportado pela configuração padrão.
- Controle de propriedade no backend, inclusive bloqueio de tentativa com proprietário na consulta SQL parametrizada.
- DTOs allowlist: `correctKey`, `correctAlternative` e `alternatives[].isCorrect` nunca aparecem antes da correção. Somente o endpoint de resultado/finish retorna gabarito ao dono.
- Erros HTTP não expõem SQL, stack, senha ou conexão. Tamanho do body: 16 KB.
- Limites em memória: API 300/min/IP, cadastro 5/10min/IP, login 10/10min/IP e e-mail, criação 30/h/IP. Reinício limpa os limites; múltiplas instâncias precisariam de armazenamento compartilhado. Não há confiança irrestrita em `X-Forwarded-For`.
- CSP, nosniff, frame denial e HSTS em produção. A interface monta texto/DOM sem `innerHTML`, inclusive Markdown e nomes; HTML externo é exibido literalmente.
- Mídias: somente HTTPS `enem.dev`, caminhos de questões, sem redirects; até 12 arquivos por questão e 5 MB por imagem. MIME e assinatura verificadas; SVG/HTML não são aceitos. Nome SHA-256 garante que reimportar não substitua imagens antigas.

## Implantação

Servidor Node com HTTPS no proxy, origem correta e `MEDIA_DIR` em disco/volume persistente. Fazer backup do PostgreSQL **e das mídias**. `storage/postgres` é apenas desenvolvimento local. Em produção: `NODE_ENV=production`, `APP_ORIGIN=https://...`, `prisma migrate deploy`, build e start; não usar `db:local`.

Para integrar outro frontend, utilizar `credentials: 'include'`, recuperar sessão com `/auth/session` e enviar `X-CSRF-Token`. O padrão recomendado continua sendo mesmo site. Não armazenar token de sessão no localStorage.
