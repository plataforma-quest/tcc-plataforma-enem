# Produto

## Visão geral

O Noesis é uma plataforma web de estudo para o ENEM, desenvolvida como trabalho de conclusão de curso. O sistema reúne questões de edições anteriores, permite montar simulados e acompanha a evolução do estudante.

## Público

Estudantes que se preparam para o ENEM, tanto no computador quanto no celular.

## Objetivo

Permitir que o estudante resolva questões, faça simulados e acompanhe seu progresso com clareza. A interface tem quatro destinos principais: Questões, Simulados, Meu progresso e Ranking. A conta fica em acesso secundário.

## Contexto de uso

A aplicação é servida em português brasileiro pelo próprio servidor Express. Depois de entrar, o estudante chega diretamente às questões. Ele pode filtrar por área, edição e idioma, responder, conferir a correção, revisar erros, criar um simulado em um único formulário ou retomar uma prova.

Disciplina e conteúdo continuam disponíveis na API por compatibilidade, mas não são controles da interface. As datas de estudo seguem o horário de Brasília.

## Funcionalidades e limites

- Catálogo local importado da ENEM.dev, com imagens arquivadas e classificação por disciplina e conteúdo.
- Simulados com snapshots históricos, salvamento automático e correção por acertos, sem TRI.
- Gamificação com XP, nível e sequência. Uma questão respondida no dia mantém a sequência; simulados contam após a finalização. Visitas, tempo de foco e dias protegidos não contam. Não há tarefas de coleta.
- Ranking geral e semanal por XP real, com participação opcional e revogável. A semana começa na segunda-feira, no horário de Brasília. Nome, XP e nível ficam públicos apenas com consentimento; e-mail e respostas nunca são expostos.
- Timer de foco, painel inicial, missões, medalhas, comunidade, metas e personalização extensa foram retirados da experiência do estudante.
- Conta com nome, e-mail e saída. A curadoria fica em acesso secundário, restrito a contas autorizadas. A correção não abre avaliação de dificuldade.
- Histórico e XP já creditados, autenticação, navegação por hash, acessibilidade por teclado e temas claro/escuro são preservados. Rotas e tabelas legadas permanecem por compatibilidade, mas o frontend não carrega seus módulos.
- Frontend em JavaScript e CSS puros, com recursos e fontes locais e CSP same-origin.

## Identidade

O nome Noesis e a base visual foram preservados: branco, preto, azul e fontes locais. A interface prioriza simplicidade e leitura confortável, com menos molduras, números decorativos e títulos dominantes.

## Documentos relacionados

- [arquitetura.md](arquitetura.md): organização técnica do sistema.
- [api.md](api.md): rotas e contratos.
- [design.md](design.md): sistema visual.
- [interface.md](interface.md): decisões de interface.
- [estudo-e-xp.md](estudo-e-xp.md): regras de XP e sequência.

## Princípios

- Estudo e clareza da tarefa vêm antes de decoração.
- Mostrar progresso real e estados confiáveis, sem confundir XP com nota do ENEM.
- Facilitar a continuidade entre questões e simulados, com uma próxima ação evidente.
- Manter a privacidade e a autonomia do estudante.
