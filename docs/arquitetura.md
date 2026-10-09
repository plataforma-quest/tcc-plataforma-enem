# Arquitetura do MVP

## Fluxo de execução

`src/server.ts` valida ambiente, conecta ao PostgreSQL e abre a porta. `src/app.ts` monta Express sem iniciar servidor, permitindo testes HTTP em portas temporárias.

Rotas → Zod/autenticação → serviço do módulo → Prisma/PostgreSQL. O importador é um comando de desenvolvimento separado; requisições de estudantes consultam o catálogo local, não dependem da ENEM.dev durante a resolução.

| Local | Responsabilidade |
|---|---|
| `src/config.ts` | Ambiente, origem, porta e diretório persistente de mídias |
| `src/modules/auth.ts` | Sessões, CSRF, cadastro/login/logout e perfil |
| `src/modules/questions/` | Contrato normalizado, adaptador ENEM, mídia, importação e consultas |
| `src/modules/simulados.ts` | Seleção aleatória, snapshot, tentativa, prazo, respostas e correção |
| `src/modules/performance.ts` | Histórico, estatísticas, XP e ranking |
| `src/lib/` e `src/middlewares/` | Erros públicos, validação e limitação de requisições |
| `public/` | Interface de demonstração sem framework nem regras de correção |
| `tests/` | Contrato do provedor, mídia, migrations, HTTP e browser |

## Decisões

- Monólito modular: um processo HTTP e um PostgreSQL. Sem Redis, microserviços ou abstrações genéricas de repositório.
- Catálogo local controlado + snapshot por item. Consultas e simulados continuam funcionando sem o provedor após importar.
- Uma tentativa por simulado. Para estudar novamente, criar outro simulado.
- Prazo absoluto calculado no servidor. Não há pausa nem extensão pelo frontend.
- Finalização tardia acontece ao consultar a tentativa/resultado, responder ou finalizar. Não há worker de expiração; histórico e estatísticas contabilizam apenas tentativas já finalizadas.
- Respostas e finalização obtêm o mesmo bloqueio `FOR UPDATE` da tentativa. O resultado e XP são gravados uma vez em transação. Repetir `finish` retorna o resultado existente.
- XP = respostas não nulas + 2 × acertos. Não respondidas recebem zero. Totais são derivados das tentativas, sem atualizar os caches legados `User.xp`/`RankingEntry`.
- Ranking é motivacional: novas tentativas em novos simulados pontuam novamente. Não há anti-fraude nem garantia de avaliação supervisionada.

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
