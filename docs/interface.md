# Interface

Este documento registra as decisões de interface do Noesis: o que a tela mostra, como o estudante navega e o que foi retirado do escopo original.

## Escopo

A preparação essencial ficou concentrada em questões e simulados, com XP, nível e sequência. O timer de foco foi retirado. A referência visual original é a base da identidade, mas não obriga a manter sua densidade ou ornamentação.

O Ranking geral e semanal é uma extensão funcional opcional, no mesmo visual do restante da plataforma. Ele não é um redesign nem uma restauração dos módulos retirados.

## Estrutura

A plataforma tem quatro destinos principais — Questões, Simulados, Meu progresso e Ranking — e uma conta secundária. Não há painel intermediário, sidebar, tarefas de coleta ou telas de comunidade.

- **Questões:** entrada direta após o login. Os filtros ficam recolhidos em uma linha e só são abertos quando o estudante quer mudar o treino. A questão aparece com a área do conhecimento como único metadado.
- **Simulados:** criação em um único formulário e retomada de provas em andamento. O mapa da prova é opcional.
- **Meu progresso:** respostas, acertos, desempenho por área e sequência de dias estudados.
- **Ranking:** comparação por XP, com consentimento explícito e revogável nos períodos geral e semanal. A tabela é discreta, sem pódio.

## Identidade visual

Branco, tinta e azul Noesis. Space Grotesk local para leitura e controles; JetBrains Mono apenas para medidas. Títulos menores, superfícies leves, cantos discretos de 3–6px e divisórias somente quando ajudam a leitura. Os temas claro e escuro são equivalentes.

O detalhamento de cores, tipografia, espaçamento e componentes está em [design.md](design.md).

## Navegação e responsividade

O cabeçalho traz a marca, os quatro links e os controles de conta e tema. Até 800px, os links ficam em uma segunda linha sempre visível, sem gaveta. Até 360px, a navegação usa um grid de quatro colunas, com quebra de texto permitida.

## Privacidade no ranking

Participar do ranking torna públicos apenas o nome, o XP e o nível. E-mail e respostas nunca são exibidos. Sair do ranking preserva o XP e o progresso do estudante. A semana começa na segunda-feira, no horário de Brasília, e o nível considera o XP total.

## Remoções e compatibilidade

- Retirados do frontend: início, foco/timer, missões, medalhas, recompensas, comunidade, metas, personalização social e avaliação de dificuldade. O Ranking é a exceção aprovada, com consentimento opcional e revogável.
- Mantidos: catálogo, curadoria, correção, autosave, snapshots, mídia local, filtros necessários, provas históricas, riscos de alternativas, conta, temas e acessibilidade.
- Dados e APIs anteriores permanecem por compatibilidade. As suítes de navegador dos módulos retirados foram substituídas pelo fluxo simplificado; os testes de integração continuam verificando as APIs legadas.
- O progresso simples usa `/users/me/progress`, o XP já registrado e a sequência de dias com atividade de questão. Uma resposta conta; simulados entram após a correção.

## Testes e capturas

Os testes de navegador estão em `tests/browser.cjs` e os testes de progresso em `tests/simple-progress.test.cjs`. As capturas são geradas em `storage/previews/`, que não é versionado, e usam dados temporários de teste.
