# Roadmap e acompanhamento

## Escopo vigente

Plataforma simplificada: **Questões, Simulados, Meu progresso e Ranking**, conta secundária e gamificação apenas com **XP, nível e sequência**. Entrada direta nas questões e criação de simulado em um formulário. Sem timer de foco, missões, coleta, medalhas, comunidade ou personalização extensa no frontend. Dados e APIs anteriores permanecem por compatibilidade. Catálogo ENEM.dev com curadoria administrativa. Escopo atual: [produto.md](produto.md); interface: [interface.md](interface.md). Etapas anteriores abaixo são registro histórico, não exigência de reintroduzir telas.

| Requisito | Entrega atual | Verificação |
|---|---|---|
| RF01 | Cadastro, login, logout, perfil e autorização | HTTP/PostgreSQL e navegador |
| RF02 adaptado | Consulta por várias edições/áreas/dia/idioma no catálogo local | Adaptador, HTTP, importação real e navegador |
| RF03 | Configuração, seleção, prazo, tentativa única e autosave | HTTP, concorrência, expiração e navegador |
| RF04 adaptado | Correção/gabarito após finalizar | Redação do contrato, testes de não vazamento e snapshot |
| RF05 | Histórico, métricas e evolução simples | Agregações e navegação |
| RF06 simplificado | XP automático, nível e sequência por dias de questões | Ledger, fuso, repetição, isolamento e navegador |
| RF07 legado | Ranking preservado somente na API; removido da interface | Integração HTTP legada |
| RNF01/RNF04/RNF06 | Interface responsiva com mídia local e três áreas | Chromium 1280/768/390/320px; demais navegadores ainda manuais |
| RNF02 | Hash, sessão revogável, CSRF e validação | HTTP e bcrypt |
| RNF05 | FKs compostas, transações, snapshot e migration aditiva | PostgreSQL real, incluindo base legada |
| RNF03 | Catálogo local reduz latência/dependência externa | Não foi comprovado SLA de 3s em conexão instável; medir com perfil de rede definido |

## Etapas

0. Diagnóstico e pesquisa: realizados.
1. Arquitetura/modelo: implementados conforme proposta, com preservação aditiva dos modelos legados.
2. Banco: migrations e PostgreSQL local disponíveis; integridade testada.
3. Autenticação: implementada e testada.
4. Questões: importação completa de 2009–2023, incluindo idiomas e mídias; 2.637 disponíveis, 13 rejeitados e 107 pendentes de revisão entre 2.757 referências. Importação retomável por intervalo/idioma, API ou acervo bruto oficial versionado. Suspeitas de área são isoladas por heurística, sem reclassificação automática.
5. Simulados: modelos por dia/45 por área/personalizado, até 90 questões e 330 minutos, várias edições, cotas por área/dia, disponibilidade e cobertura para prova completa. Ordem oficial/aleatória, navegação direta/anterior/próxima, mapas da tentativa/correção e riscos locais persistentes; isolamento e concorrência preservados.
6. Desempenho: implementado e testado.
7. Gamificação: Academia de Piltover implementada e testada. Patentes derivadas do XP, nove distinções nos modelos existentes, desbloqueio transacional e backfill idempotente.
8. Demonstração: interface e testes ponta a ponta disponíveis. Apresentação e validação final pela equipe pendentes.

## Ampliação da gamificação Noesis

1. **Base implementada:** sessão de foco independente do prazo de prova, pausa/retomada/reinício/finalização, barra animada com movimento reduzido, histórico e resumo diário/semanal/total. Extrato único de XP, preservação histórica, primeiro acerto e revisão de erro com limites. Regras e API: [estudo-e-xp.md](estudo-e-xp.md).
2. **Engajamento implementado:** quatro missões diárias, quatro semanais, duas especiais, meta diária, presença separada, sequência e melhor sequência, calendário, seis marcos com distinções, proteção limitada e resgate idempotente. Integra eventos e agregados da etapa 1. Ver [jornada.md](jornada.md).
3. **Social implementado:** amizades, identificadores, perfis com privacidade, Ágoras, metas coletivas, convites válidos, metas pessoais e ranking semanal paginado. Salas ao vivo permanecem futuras. Ver [social-e-aprendizagem.md](social-e-aprendizagem.md).
4. **Aprendizagem implementada na base:** resposta avulsa e correção, avaliação percebida de 0 a 10 após responder, excluída da prova, revisão de erros e desempenho por disciplina. Recomendações adaptativas permanecem futuras; classificação pedagógica não é inferida da média percebida.

As quatro etapas têm implementação e testes próprios. Convite validado e participação em Ágora desbloqueiam recompensas únicas coletáveis. A revisão geral simplificou navegação, início, filtros e timer e reuniu os históricos em Meu progresso.

## Próximas decisões e tarefas

- Filtro por disciplina/conteúdo permanece no contrato da API e na curadoria, com classificação semântica automática local e revisão restrita a administradores. A interface do estudante em Questões e Novo simulado filtra apenas por área, edição e idioma; classificações automáticas continuam identificadas nas questões e na revisão. Validação pedagógica e definição de revisores pela equipe continuam pendentes. Ver [conteudos.md](conteudos.md).

- Testar manualmente o fluxo com a equipe e revisar fidelidade das questões/classificação de áreas.
- Atualizar o TCC: retirar professores/salas, limitar filtros a metadados reais, distinguir gabarito de explicação e acertos de TRI.
- Validar com a equipe a nova identidade Noesis: acesso à conta, painel, cartões de treino, perfil, navegação responsiva e temas claro/escuro.
- Definir hospedagem, HTTPS, backup de banco+mídias e prazo de entrega.
- Medir desempenho com condições de rede/dispositivo e volume definidos; testar Firefox/Safari/Edge manualmente.
- Resolver os alertas da árvore de ferramentas Prisma antes de implantação definitiva; manter Prisma/client sincronizados e não executar audit fix --force sem revisar migração de versão.
- Revisar as 107 pendências do catálogo com evidência da prova original antes de disponibilizá-las; não corrigir áreas automaticamente.
- Posteriores: outros provedores, filtros finos com metadados confiáveis, cache/importação maior, redefinição de senha se necessária.

As funcionalidades têm testes automatizados. A homologação pela equipe e a validação pedagógica do catálogo são etapas pendentes.
