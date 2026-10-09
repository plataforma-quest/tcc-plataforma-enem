# Roadmap e acompanhamento

## Escopo vigente

MVP focado no estudante. Sem cadastro de questões por professores, editor, aprovação de conteúdo, salas virtuais ou métricas de grupo. Fonte inicial exclusiva ENEM.dev. Os trechos contrários do `tcc-req.docx` precisam de revisão pela equipe; o arquivo Word não foi alterado.

| Requisito | Entrega atual | Verificação |
|---|---|---|
| RF01 | Cadastro, login, logout, perfil e autorização | HTTP/PostgreSQL e navegador |
| RF02 adaptado | Consulta por ano/área/idioma no catálogo externo importado | Adaptador, HTTP, importação real e navegador |
| RF03 | Configuração, seleção, prazo, tentativa única e autosave | HTTP, concorrência, expiração e navegador |
| RF04 adaptado | Correção/gabarito após finalizar | Redação do contrato, testes de não vazamento e snapshot |
| RF05 | Histórico, métricas e evolução simples | Agregações e navegação |
| RF06 mínimo | XP por resposta/acerto | Finalização concorrente/idempotente |
| RF07 mínimo | Ranking por XP, sem dados privados | HTTP e navegador |
| RNF01/RNF04/RNF06 | Interface responsiva com mídia local e navegação simples | Chromium 1280px/390px; demais navegadores ainda manuais |
| RNF02 | Hash, sessão revogável, CSRF e validação | HTTP e bcrypt |
| RNF05 | FKs compostas, transações, snapshot e migration aditiva | PostgreSQL real, incluindo base legada |
| RNF03 | Catálogo local reduz latência/dependência externa | Não foi comprovado SLA de 3s em conexão instável; medir com perfil de rede definido |

## Etapas

0. Diagnóstico e pesquisa: realizados.
1. Arquitetura/modelo: implementados conforme proposta, com preservação aditiva dos modelos legados.
2. Banco: migrations e PostgreSQL local disponíveis; integridade testada.
3. Autenticação: implementada e testada.
4. Questões: adaptador/importador/filtros e mídias; amostra real de 2023 importada.
5. Simulados: implementados e testados com isolamento e concorrência.
6. Desempenho: implementado e testado.
7. Gamificação: XP/ranking mínimos implementados e testados; conquistas adiadas.
8. Demonstração: interface e testes ponta a ponta disponíveis. Apresentação e validação final pela equipe pendentes.

## Próximas decisões e tarefas

- Testar manualmente o fluxo com a equipe e revisar fidelidade das questões/classificação de áreas.
- Atualizar o TCC: retirar professores/salas, limitar filtros a metadados reais, distinguir gabarito de explicação e acertos de TRI.
- Integrar o frontend definitivo ao contrato documentado; a interface atual é demonstradora, não substitui decisões visuais da equipe.
- Definir hospedagem, HTTPS, backup de banco+mídias e prazo de entrega.
- Medir desempenho com condições de rede/dispositivo e volume definidos; testar Firefox/Safari/Edge manualmente.
- Resolver os alertas da árvore de ferramentas Prisma antes de implantação definitiva; manter Prisma/client sincronizados e não executar audit fix --force sem revisar migração de versão.
- Gamificação: definir regras de conquistas, medalhas, níveis por XP e banners de perfil; implementar desbloqueios com migrations que preservem os dados existentes.
- Design: definir identidade visual, fontes, cores, nome e componentes da interface definitiva após a validação dos fluxos.
- Posteriores: outros provedores, filtros finos com metadados confiáveis, cache/importação maior, redefinição de senha se necessária.

As funcionalidades têm testes automatizados. A homologação pela equipe e a validação pedagógica do catálogo são etapas pendentes.
