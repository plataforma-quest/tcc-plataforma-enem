# Sessões de foco e XP — etapa 1

> Documento histórico. A tela de foco/timer não faz parte da interface atual; as regras vigentes de XP e sequência estão em [produto.md](../produto.md) e [interface.md](../interface.md).

Acessar **Timer de estudo** no painel (`/#/foco`). Escolher de 5 a 120 minutos e iniciar. A tela permite pausar, continuar, reiniciar e encerrar; o resumo mostra tempo confirmado e XP. O contador usa `25:00` ou `01:30:00`. A faixa compacta, fixa no centro do topo, aparece apenas nas outras telas e tem controles diretos. O histórico e o extrato ficam em **Meu progresso**. O prazo absoluto de simulados mantém seu comportamento.

## Confirmação de tempo

- O servidor mede o tempo entre confirmações, normalmente a cada 15 segundos. O cliente não envia tempo estudado nem XP.
- O contador compacto fica fixo e centralizado no topo e acompanha a navegação interna, inclusive banco de questões e simulados. Pausa manual e página oculta suspendem o foco. Em queda de conexão, somente o último tempo confirmado fica salvo. Intervalos com mais de 30s sem contato são descartados. Retomar inicia um novo intervalo, sem retroatividade.
- Recarregar a página ou assumir outra aba exige **Continuar aqui**. Apenas um controlador e uma sessão aberta por aluno podem contar tempo. A cada 10 minutos, a sessão pausa e exige retomada explícita para limitar abandono.
- A barra e o contador interpolam até 15s entre confirmações; o resumo usa somente o banco. Fechamento abrupto pode perder o último intervalo ainda não confirmado. A animação usa `transform` e respeita movimento reduzido.
- Uma sessão abandonada passa a pausada na próxima consulta/ação. Não há processo em segundo plano; sem novos heartbeats nenhum tempo extra é creditado.
- Dias usam `America/Sao_Paulo`; semanas começam na segunda. Não há configuração individual de fuso nesta etapa. Histórico e extrato têm paginação. O gráfico mostra 14 dias; a API permite 7–90 dias.

## Pontuação e progressão

| Ação | XP e validação |
|---|---|
| Primeiro acerto de uma questão | 3 XP por usuário/questão, na correção de uma tentativa |
| Revisão correta de erro antigo | +1 XP, uma vez/questão, quando existir erro ocorrido há pelo menos 24h |
| Foco confirmado | 1 XP por 5 minutos acumulados no dia, até 24 XP/dia, creditado na conclusão/finalização/reinício |
| Erro, branco ou repetição de acerto | 0 XP |
| Iniciar, pausar, retomar ou reiniciar | Nenhum bônus pela ação; somente tempo real já confirmado pode pontuar |

Blocos incompletos de foco podem somar com outras sessões do mesmo dia. Tempo que atravessa meia-noite é separado antes de calcular o limite diário. Os créditos exibem o dia de origem mesmo se a sessão for encerrada depois. A revisão pode acrescentar 1 XP a um primeiro acerto ou acontecer depois dele; o máximo novo por questão é 4 XP por aluno. Respostas são contabilizadas como atividade mesmo sem gerar pontos.

Os oito limites de progressão permanecem em 0, 100, 300, 700, 1.500, 3.000, 6.000 e 10.000 XP. Medalhas existentes permanecem com recompensa zero. O foco não altera o prazo de prova nem concede conquistas específicas de simulados.

Os pontos anteriores são copiados para o extrato exatamente como estavam. Tentativas iniciadas antes da atualização terminam na regra antiga. Questões já acertadas no histórico não concedem novamente o bônus de primeiro acerto. `User.xp` e `RankingEntry` permanecem legados. A etapa 2 acrescentou missões, sequência, presença e recompensas por coleta: [jornada.md](jornada.md). Área social pertence à etapa 3.

## API

Base `/api/v1`. Todas as rotas abaixo exigem sessão autenticada; os POSTs também exigem JSON, origem válida e `X-CSRF-Token`.

| Rota | Entrada / retorno |
|---|---|
| GET `/study-sessions/current` | Sessão aberta ou null, `serverNow`, `settings` |
| POST `/study-sessions` | `{clientId: UUID, createKey: UUID, durationMin: 5..120}`; 201 |
| POST `/study-sessions/:id/heartbeat` | Controle da sessão; confirma tempo |
| POST `/study-sessions/:id/pause` | Controle; pausa |
| POST `/study-sessions/:id/resume` | Controle; novo intervalo e transferência de controlador |
| POST `/study-sessions/:id/finish` | Controle; resultado e XP; repetição retorna o mesmo resultado |
| POST `/study-sessions/:id/restart` | Controle + `createKey: UUID`; encerra a anterior e cria novo objetivo atomicamente |
| GET `/study-sessions?page=1&pageSize=5` | `total`, paginação e `sessions` |
| GET `/users/me/study-summary?days=14` | `todayMs`, `weekMs`, `totalMs`, `history`, fuso e datas |
| GET `/users/me/xp-events?page=1&pageSize=5` | `total`, paginação e créditos allowlist |

Controle: `{clientId: UUID, requestId: UUID, revision: inteiro >= 0}`. `createKey` torna criação/reinício repetíveis sem duplicar sessões. A repetição imediata do mesmo `requestId` retorna o resultado salvo; outras requisições com revisão desatualizada retornam 409. Buscar o estado atual antes de decidir uma nova ação. Não reenviar tempo local após falha. Criar com outra sessão aberta retorna `focus_exists`; revisão obsoleta, `focus_changed`; heartbeat/pausa por outro controlador, `focus_other_tab`. Sessão de outro usuário retorna 404.

A sessão expõe `id`, `status`, `targetMs`, `confirmedMs`, `remainingMs`, `completed`, `xpEarned`, `revision`, `controllerId`, `lastHeartbeatAt`, `attentionDueAt`, `startedAt`, `finishedAt`. Chaves internas de idempotência não são retornadas. `controllerId` identifica uma aba, não substitui autenticação. Recompensas só são calculadas sob bloqueio do usuário, com unicidade de origem no banco.

## Verificação

`npm run test:integration` verifica tempo com relógio injetado, limite diário, confirmação periódica, duas abas, concorrência, CSRF, origem, isolamento, mudança de dia, horário de verão histórico, migração e preservação/idempotência de XP. `npm run test:browser:focus` exercita a integração real da tela com o banco `_test` em 1280 e 390 px, incluindo heartbeat, recarga, pausa, offline e conclusão. Os testes não usam dados da aplicação.

Limites: presença confirmada não comprova aprendizado; um navegador não consegue distinguir todo uso automatizado. O histórico mede foco confirmado nesta tela, não todo tempo gasto em resolução de questões. Navegadores fora do Chromium e dispositivos físicos ainda precisam de validação manual.
