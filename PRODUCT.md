# Noesis

<!-- impeccable:product-schema 1 -->

## Platform
web

## Users
Estudantes que se preparam para o ENEM, no computador e no celular. Público e escopo confirmados pelo responsável pelo projeto.

## Product Purpose
Permitir que o estudante resolva questões do ENEM, faça simulados e acompanhe sua evolução com clareza. Áreas: Questões, Simulados, Meu progresso e, por novo pedido explícito, Ranking; conta em acesso secundário.

## Operating Context
Aplicação em português brasileiro, servida pelo próprio Express. Após entrar, o estudante chega diretamente às questões. Pode filtrar por área/conteúdo, responder, conferir a correção, revisar erros, criar um simulado em um único formulário ou retomar uma prova. Datas de estudo usam o horário de Brasília.

## Capabilities and Constraints
- Catálogo local importado da ENEM.dev, com imagens arquivadas e classificação por disciplina e conteúdo.
- Simulados com snapshots históricos, salvamento automático e correção por acertos, sem TRI.
- Gamificação confirmada: somente XP, nível e sequência, com crédito automático. Uma questão respondida no dia mantém a sequência; simulados contam após finalizar. Não contar visitas, foco ou dias protegidos. Sem tarefas de coleta.
- Ranking geral e semanal por XP real, com participação opcional e revogável. Semana começa segunda no horário de Brasília; nome, XP e nível públicos apenas com consentimento. Não expor e-mail nem respostas.
- Timer de foco, painel inicial, missões, medalhas, comunidade, metas e personalização extensa foram retirados da experiência do estudante por solicitação do usuário. Não reintroduzir sem pedido explícito.
- Conta com nome/e-mail/saída; curadoria em acesso secundário exclusivo de contas autorizadas. Correção não abre avaliação de dificuldade.
- Preservar histórico e XP já creditado, autenticação, navegação por hash, acessibilidade por teclado e temas claro/escuro. Rotas e tabelas legadas permanecem por compatibilidade; o frontend não carrega seus módulos.
- Frontend vanilla JS/CSS, recursos e fontes locais; CSP same-origin.

## Brand Commitments
Nome Noesis e base visual inspirada em `uploads/itsua_com.html` preservados: branco/preto, azul e fontes locais. A instrução mais recente prioriza simplicidade e uma interface agradável acima da reprodução literal do ITSUA: reduzir molduras, números decorativos, tamanho de títulos e decisões. Referência visual não transfere textos comerciais, marca ou promessas do estúdio.

## Evidence on Hand
README.md, docs/api.md, docs/estudo-e-xp.md, docs/jornada.md, docs/social-e-aprendizagem.md; implementação em public/; referência HTML em uploads/itsua_com.html. Não inventar resultados de estudantes, depoimentos ou métricas.

## Product Principles
- Estudo e clareza da tarefa vêm antes de decoração.
- Mostrar progresso real e estados confiáveis, sem confundir XP com nota do ENEM.
- Facilitar a continuidade entre questões e simulados, com uma próxima ação evidente.
- Manter privacidade e autonomia do estudante.
