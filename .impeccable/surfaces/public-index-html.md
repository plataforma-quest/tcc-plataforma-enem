---
version: 1
slug: "public-index-html"
primary_target: "public/index.html"
related_targets: ["public/studio.css","public/app.js","public/learning.js"]
---

# Noesis simples

Modo: Operate. Simplificação aprovada: Questões, Simulados e Meu progresso, conta secundária, sem timer e somente XP/nível/sequência. Pedido explícito posterior aprovou Ranking geral e semanal como quarto destino, com participação opcional e revogável, preservando o visual Noesis. É extensão funcional, não redesign ou restauração dos demais módulos retirados. Escopo e evidências em docs/direcao-interface.md e contrato específico em .impeccable/surfaces/ranking.md.

## Direction contract

THESIS: Retirar obstáculos entre entrar e estudar. Sem painel inicial ou sidebar; cada tela tem uma próxima ação clara.

OWN-WORLD: Branco, tinta e azul, fontes locais e divisórias úteis. Tipografia de interface 13–16px, títulos 30–42px, cantos discretos 3–6px; sem ornamentos de gamificação. Tema escuro correspondente.

STORY: Entrar em Questões, responder, conferir e seguir. Criar um simulado em um único formulário. Consultar progresso pessoal; comparação opcional fica no Ranking geral/semanal, com consentimento explícito e saída dos dois períodos sem perder XP. Nome, XP e nível públicos apenas ao participar; e-mail e respostas não aparecem no ranking.

FIRST VIEWPORT: Cabeçalho com quatro links — Questões, Simulados, Meu progresso e Ranking —, conta/tema e marca. Filtros recolhidos em uma linha e questão na área principal. Até 800px, os quatro links ficam em segunda linha sempre visível; até 360px, grid de quatro colunas permite quebra de Meu progresso. Nenhum menu adicional.

FORM: Simplificação do mundo existente por pedido explícito. Construção em código; referência original herdada seed:d35bc04016290ba0. Não abrir nova rodada de escolha visual.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

## Adaptação
No celular, conteúdo em uma coluna, navegação sempre visível, controles de pelo menos 44px, tema persistido e enunciado legível. Manter segurança, autosave e snapshots; não reinserir módulos retirados só porque suas APIs históricas ainda existem.
