# Noesis simples

O usuário substituiu o escopo amplo pela preparação essencial: questões e simulados, com XP, nível e sequência. Timer de foco foi explicitamente retirado. A identidade ITSUA anterior é a base visual, não uma obrigação de manter sua densidade ou ornamentação.

Por pedido explícito posterior, Ranking geral e semanal foi aprovado como extensão funcional opcional no mesmo visual Noesis, não como redesign nem restauração dos demais módulos retirados. Contrato específico em `.impeccable/surfaces/ranking.md`.

## Direction contract

THESIS: A plataforma deve sair do caminho do estudo. Quatro destinos — Questões, Simulados, Meu progresso e Ranking — e conta secundária. Sem painel intermediário, sidebar, tarefas de coleta ou telas de comunidade.

OWN-WORLD: Branco, tinta e azul Noesis; Space Grotesk local para leitura e controles, JetBrains Mono apenas para medidas. Títulos menores, superfícies mais leves, cantos discretos de 3–6px e divisórias somente quando ajudam a leitura. Claro/escuro equivalentes.

STORY: Entrar diretamente numa questão; abrir filtros somente quando quiser mudar o treino; responder, ler a correção e seguir. Criar/retomar provas em Simulados; consultar progresso pessoal. Comparação por XP fica no Ranking opcional: consentir ou revogar participação nos dois períodos, consultar posição e voltar ao estudo. Somente nome, XP e nível ficam públicos no ranking, nunca e-mail ou respostas; saída preserva XP. Semana começa segunda em Brasília; nível usa XP total.

FIRST VIEWPORT: Cabeçalho com marca, quatro links e conta/tema. Título curto, filtros recolhidos numa linha e questão legível. Sem indicadores competindo com a resposta. Até 800px, links ficam numa segunda linha sempre visível, sem gaveta; até 360px, grid de quatro colunas com quebra de Meu progresso. Ranking mantém tabela discreta e consentimento explícito, sem pódio.

FORM: Simplificação aprovada do sistema existente, guiada pelo pedido mais recente. Sem novo sorteio de identidade; herda a referência original seed:d35bc04016290ba0. Formulário de simulado em uma tela; mapa da prova por abertura opcional.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

## Remoções e compatibilidade
- Retirados do frontend: início, foco/timer, missões, medalhas, recompensas, comunidade/Ágoras, metas, personalização social e avaliação de dificuldade. Os módulos e estilos retirados não são mais servidos pelo HTML. Ranking geral/semanal é a exceção posteriormente aprovada, com consentimento opcional e revogável; não carrega os módulos sociais antigos.
- Mantidos: catálogo/curadoria, correção, autosave, snapshots, mídia local, filtros necessários, provas históricas, riscos de alternativas, conta, temas e acessibilidade.
- Dados e APIs anteriores permanecem por compatibilidade. As antigas suítes de navegador desses módulos foram substituídas pelo fluxo simplificado; os testes de integração continuam verificando as APIs legadas.
- Progresso simples: `/users/me/progress`, XP do ledger existente e sequência de dias distintos com atividade QUESTION, sem foco/proteção/visitas. Uma resposta conta; provas entram após correção. Não há nova migration.

## Evidências
Testes atuais em `tests/browser.cjs` e `tests/simple-progress.test.cjs`. Capturas em `.impeccable/review/simple-<tela>-<largura>.png` e `storage/previews/simple-*.png`. As imagens usam fixtures temporárias; anos futuros e HTML literal são dados de teste, não conteúdo de produção.
