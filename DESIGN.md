---
name: Noesis
description: Estudo simples e agradável, uma questão de cada vez.
colors:
  primary: "#2f4cff"
  primary-hover: "#2039d6"
  primary-soft: "#eef0ff"
  on-primary: "#fff"
  bg: "#fff"
  surface: "#fff"
  surface-soft: "#f5f5f3"
  ink: "#0e1012"
  muted: "#60636a"
  border: "#d9dadd"
  good: "#047857"
  good-soft: "#eaf5ef"
  bad: "#b42335"
  bad-soft: "#fff0f0"
  dark-primary: "#a6b2ff"
  dark-primary-hover: "#bdc7ff"
  dark-primary-soft: "#242d50"
  dark-on-primary: "#101629"
  dark-bg: "#121416"
  dark-surface: "#17191c"
  dark-surface-soft: "#1f2226"
  dark-ink: "#f0f1f3"
  dark-muted: "#acb0b9"
  dark-border: "#393d45"
  dark-good: "#75d5b0"
  dark-good-soft: "#15392f"
  dark-bad: "#ffabb5"
  dark-bad-soft: "#40252d"
typography:
  display:
    fontFamily: "'Space Grotesk','Segoe UI',sans-serif"
    fontSize: "clamp(40px,5vw,66px)"
    fontWeight: 500
    lineHeight: 1.05
    letterSpacing: "-.04em"
  headline:
    fontFamily: "'Space Grotesk','Segoe UI',sans-serif"
    fontSize: "clamp(30px,3.2vw,42px)"
    fontWeight: 500
    lineHeight: 1.15
    letterSpacing: "-.035em"
  title:
    fontFamily: "'Space Grotesk','Segoe UI',sans-serif"
    fontSize: "23px"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "-.025em"
  body:
    fontFamily: "'Space Grotesk','Segoe UI',sans-serif"
    fontSize: "16px"
    lineHeight: 1.65
  label:
    fontFamily: "'Space Grotesk','Segoe UI',sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.65
  button:
    fontFamily: "'Space Grotesk','Segoe UI',sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.4
  measure:
    fontFamily: "'JetBrains Mono',monospace"
    fontSize: "12px"
    lineHeight: 1.5
  question:
    fontFamily: "'Space Grotesk','Segoe UI',sans-serif"
    fontSize: "16px"
    lineHeight: 1.85
rounded:
  tag: "3px"
  timer: "4px"
  control: "5px"
  panel: "6px"
spacing:
  compact: ".5rem"
  action-gap: ".75rem"
  unit: "1rem"
  mobile-gutter: "1.25rem"
  group: "1.5rem"
  form: "1.75rem"
  desktop-gutter: "2rem"
  main-top: "2.75rem"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.button}"
    rounded: "{rounded.control}"
    padding: ".7rem 1.1rem"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.control}"
    padding: ".7rem 1.1rem"
  button-text:
    backgroundColor: "transparent"
    textColor: "{colors.muted}"
    typography: "{typography.button}"
    rounded: "{rounded.control}"
    padding: ".6rem .75rem"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: ".7rem .8rem"
  nav-item:
    textColor: "{colors.muted}"
  content-tag:
    backgroundColor: "{colors.surface-soft}"
    textColor: "{colors.muted}"
    rounded: "{rounded.tag}"
    padding: ".25rem .6rem"
  question-card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    padding: "1.75rem 2rem"
  filter-panel:
    backgroundColor: "{colors.surface-soft}"
    rounded: "{rounded.panel}"
    padding: ".5rem 1.25rem"
---

# Design System: Noesis

## Overview

**Creative North Star: "Um espaço de estudo preciso"**

Noesis mantém branco, tinta, azul e fontes locais da referência ITSUA, com a simplificação aprovada: menos molduras, números decorativos e títulos dominantes; cantos discretos e controles familiares tornam o estudo mais leve e agradável.

A implementação acabada é a autoridade: `public/studio.css` é o único stylesheet de interface; `public/question-content.css` trata apenas Markdown. A marca local é `public/assets/noesis-studio-mark.svg`. Produto e contrato vigentes: `PRODUCT.md`, `.impeccable/surfaces/public-index-html.md` e `docs/direcao-interface.md`.

**Key Characteristics:**
- Conteúdo primeiro, divisórias úteis e superfícies planas.
- Space Grotesk para leitura e controles; JetBrains Mono somente para medidas.
- Azul para ação e seleção; verde/vermelho para correção.
- Cantos discretos, navegação visível e temas claro/escuro equivalentes.

## Colors

### Primary
Azul elétrico (`primary`) preenche a ação principal, sublinha a navegação atual e marca seleções e progressos. `primary-hover` intensifica a ação no mouse; `primary-soft` oferece apoio sem competir com o enunciado. `on-primary` garante o texto sobre azul.

### Neutral
`bg` e `surface` compartilham o branco no claro; `surface-soft` destaca filtros, metadados e feedback. `ink`, `muted` e `border` organizam texto e separação. Verde (`good`) e vermelho (`bad`), com seus fundos suaves, comunicam acerto/erro acompanhados de texto.

No escuro, os tokens `dark-*` substituem os mesmos papéis semânticos: três tons de fundo e azul mais claro. O frontmatter usa `primary`; o CSS correspondente usa `--brand`, `--brand-hover`, `--brand-soft` e `--on-brand`. O foco também usa `--brand`, sem token de foco separado.

**The Semantic Theme Rule.** Usar as variáveis semânticas do tema em superfícies e estados; preservar a correspondência entre seleção, acerto e erro.

## Typography

Space Grotesk local é a voz de títulos, navegação, formulários e botões; fallback Segoe UI/sans-serif. JetBrains Mono local fica nas letras de alternativas, posições, porcentagens e relógio da prova. Fontes variáveis com `font-display:swap`; licenças em `public/assets/fonts/ITSUA-FONTS.md`.

O frontmatter registra a hierarquia reutilizável. Terceiro nível: 20px/1.35, peso 500, tracking −.02em; ajuda: 13px/1.6; apoio: 14px; tags: 12px. O display pertence ao acesso (42px no celular), não a todas as páginas. Títulos de página passam a 30px no celular; o título da prova usa 30px/27px. Questões mantêm leitura até 75ch; alternativas usam 15px/1.85. Medidas não são rótulos gerais nem numeração decorativa.

**The Sans Controls Rule.** Botões compartilhados usam Space Grotesk de 14px; reduções locais no celular não redefinem a base.

## Layout

Cabeçalho sticky, marca e quatro destinos: Questões, Simulados, Meu progresso e Ranking. Ranking geral e semanal é uma extensão funcional aprovada, não um redesign; herda integralmente a identidade Noesis. Conta e tema são secundários. Entrada autenticada direta em Questões, sem painel ou sidebar. Barra com mínimo de 80px mais safe area; alinhamento externo até 1180px. Conteúdo central até 1060px, padding 2.75rem 2rem 4rem; formulários/conta até 680px; acesso até 940px em duas colunas. Espaçamento segue os passos observados do frontmatter, sem impor uma razão de escala artificial.

Filtros começam recolhidos em `details`, com resumo da seleção, e fecham após aplicar. Conteúdo e filtros adicionais têm abertura opcional. Novo simulado é um formulário único; o mapa da prova também é opcional. Progresso usa dados abertos e divisórias, sem uma moldura por métrica.

| Limite inclusivo | Comportamento observado |
| --- | --- |
| 800px | Gutter do cabeçalho de 1.5rem, quatro links principais em segunda linha sempre visível; gaps menores em navegação, acesso e progresso. Consentimento do ranking em coluna. |
| 600px | Navegação distribuída em largura total, links de 13px; conta vira ícone com nome acessível. Conteúdo com gutter de 1.25rem, acesso/progresso/áreas em uma coluna, filtros empilhados, início/finalização da prova em largura total. Métricas mantêm três colunas; resumo da correção passa a duas. Botão de consentimento do ranking em largura total; tabela com padding e colunas numéricas menores. |
| 360px | Gutter principal de 1rem, navegação em grid de quatro colunas iguais e texto com quebra permitida, incluindo Meu progresso; configuração quantidade/tempo em uma coluna. |

Cabeçalhos e nomes longos podem quebrar; respeitar safe areas e `100svh`. Imagens Markdown são responsivas e tabelas têm rolagem local. Não criar gaveta para acomodar o celular.

## Elevation & Depth

Sistema plano, sem sombras ou blur. Fundo, tons suaves, bordas de 1px e espaço definem agrupamentos. Cabeçalho sticky usa fundo opaco; foco é outline, não elevação. Transições de cor de controles: 150ms `ease`, somente propriedades de cor; hover condicionado a mouse fino. `prefers-reduced-motion` desliga transições, animações e rolagem suave.

## Shapes

Cantos discretos de 3–6px: tags/progressos usam `tag`, relógio usa `timer`, campos/botões/alternativas usam `control`, questão/formulário/filtros usam `panel`. Progressos têm 5px de altura. Abas de acesso continuam retas com sublinhado; radios e checkboxes mantêm geometria nativa. Não transformar essas exceções em uma regra de cantos retos para todo o sistema.

## Components

- **Ações:** principal azul, secundária com superfície/borda neutra, textual transparente. Mínimo 46px; padding e tipografia no frontmatter. Hover usa azul de hover, superfície suave ou texto azul conforme variante; disabled usa opacidade .45 e cursor indisponível. Sem deslocamento ao pressionar. Ícones de conta/tema/fechar têm área mínima de 44px.
- **Campos e filtros:** input/select/textarea de 16px, mínimo 46px, rótulo persistente e ajuda. `summary` e seleções com rótulo oferecem pelo menos 44px. Área/conteúdo selecionado combina controle marcado, borda azul e fundo suave; o radio de área pode ficar visualmente oculto mantendo foco no rótulo. Disponibilidade informa o motivo antes de habilitar iniciar; erros não dependem só de cor.
- **Navegação:** quatro links sans sem índices, ativos por `aria-current="page"`, azul e sublinhado de 2px; mínimo 48px. Abas de acesso, modos de prática e períodos do ranking usam `aria-pressed`. Conta secundária mantém `aria-label` no celular. Curadoria autorizada permanece secundária, sem destino principal adicional.
- **Questão e metadados:** uma moldura leve para o enunciado; tags neutras são informação, não botões. Alternativas têm radio e ação de riscar; seleção azul, acerto verde, erro vermelho. Eliminada usa tracejado, texto riscado e estado acessível. Correção só após resposta avulsa ou prova terminada, sem avaliação de dificuldade. Mapa usa alvos de 44px e `aria-current="step"`, com rótulos textuais dos estados.
- **Progresso e conta:** XP, nível e sequência com crédito automático, sem coleta. Uma resposta no dia de Brasília mantém a sequência; provas contam após finalizar. XP não é nota do ENEM. Métricas e desempenho usam texto/barra rotulada; detalhes por disciplina são opcionais. Conta contém nome, e-mail e saída; curadoria só para autorizados.
- **Ranking:** geral e semanal por XP real, com participação opcional e revogável nos dois períodos. Consentimento em superfície suave, regras recolhíveis e ação explícita de participar/sair; informar que participar torna o perfil público e compartilha nome, XP e nível, nunca e-mail ou respostas, mantendo preferências anteriores de compartilhamento. Sair preserva XP e progresso. Semana começa segunda em Brasília; nível considera XP total. Tabela sem pódio, com caption e cabeçalhos de posição/estudante/XP, nome e nível na mesma coluna também no celular, nomes com quebra e números alinhados. Própria linha usa fundo azul suave e indicação textual; própria posição aparece mesmo fora da página. Manter paginação, carregamento, vazio e recuperação de erro.
- **Estados e acessibilidade:** `[hidden]` remove conteúdo da apresentação; carregando, vazio, disponibilidade, autosave e avisos têm mensagens úteis, com `role="status"`/`aria-live` onde implementado. Escritas usam disabled e, no helper de ação, `aria-busy`/“Aguarde…”. Foco de teclado: outline azul de 2px com offset 4px; manter skip link, rótulos, foco após navegação e área interativa mínima de 44px. Não confundir radio de 18px com seu alvo rotulado.
- **Tema e conteúdo:** `theme.js` aplica preferência antes do CSS; `academy:theme` persiste escolha, com preferência do sistema como fallback. Scripts próprios: `theme.js`, `question-content.js`, `learning.js`, `app.js`; `vendor/markdown-it.js` é dependência do renderer. Markdown passa por `NoesisContent.render`, com allowlist e imagens locais `/media/`; identidades entram como texto, sem HTML arbitrário.

As oito amostras do sidecar representam três variantes de botão, campo, navegação, tag, questão/alternativa e filtros recolhíveis. Snippets usam variáveis CSS com fallback e estados aplicáveis, sem runtime da aplicação.

## Do's and Don'ts

### Do:
- **Do** usar `studio.css` como única autoridade de apresentação e `question-content.css` somente para Markdown.
- **Do** preservar Noesis, fontes locais, temas semânticos, foco visível e alvos de pelo menos 44px.
- **Do** manter filtros recolhidos, quatro destinos visíveis e uma próxima ação clara.
- **Do** renderizar questões por `NoesisContent.render` e identidades como texto.

### Don't:
- **Don't** reintroduzir painel, sidebar, foco, comunidade, missões, medalhas, metas ou tarefas de coleta. A extensão aprovada de Ranking não autoriza restaurar os demais módulos retirados.
- **Don't** restaurar perfil extenso, avaliação de dificuldade, numeração decorativa ou molduras em cada métrica.
- **Don't** transformar o legado retangular rígido em regra; preservar os cantos discretos e botões sans atuais.
- **Don't** carregar fontes externas ou inserir Markdown/HTML de conteúdo diretamente com `innerHTML`.

Evidências: fontes/contratos citados acima, `public/index.html`, `public/app.js`, `public/theme.js` e amostras de `public/question-content.css`; capturas existentes inspecionadas em `.impeccable/review/`: `simple-questions-1280.png`, `simple-questions-390.png`, `simple-new-exam-390.png`, `simple-progress-1280.png`, `simple-progress-dark-390.png`, `simple-auth-390.png`, `simple-account-390.png`. Fixtures com anos futuros ou HTML literal não são copy de produção. Nenhum raster novo.

Extensão Ranking: contrato em `.impeccable/surfaces/ranking.md`, `PRODUCT.md` e `docs/api.md`; comportamento documentado a partir de `public/index.html`, `public/app.js` e `public/studio.css`. Capturas verificadas em `.impeccable/review/`: `simple-ranking-1280.png`, `simple-ranking-week-dark-390.png`, `simple-ranking-many-768.png`, `simple-ranking-week-dark-320.png`, `simple-ranking-many-320.png` e `simple-ranking-empty-768.png`. São fixtures temporárias, sem raster novo de produção. Após a correção de exclusão mútua (`rankingChanging`), 69 integrações e browser 1280/390/768/320 passaram, incluindo PUT pendente com troca de período, paginação, nomes longos, vazio e recuperação de erro. Revisão independente: disposition `ship` no verdict pass, com os dois achados (concorrência e persistência documental) resolvidos; o veredito cobre esses fixes, não uma nova aprovação irrestrita de toda a superfície. Detector executado uma vez: warning de fonte fixada e advisories da escala documentada, sem mudança de identidade para silenciá-los. Tokens YAML e sidecar permanecem inalterados.

Validação anterior informada pelo responsável: typecheck/sintaxe, 68 integrações e browser 1280/390/768/320 passaram; revisão independente degradada passou (`ship`) após corrigir a junção no acesso para `Um passo <br>de cada vez.` e recapturar. Não reexecutados nesta documentação. Detector já executado uma vez: warning de Space Grotesk fixada e advisories de escala/radius baseados no DESIGN anterior; não há alegação de detector limpo. Valores aqui extraídos do CSS acabado, não ajustados para silenciar achados. Rampas do sidecar são amostras sintéticas do painel, não tokens publicados. APIs/tabelas legadas preservadas por compatibilidade não autorizam restaurar suas telas. O Documenter degradado foi executado inline; o legado documental foi atualizado por autorização explícita.
