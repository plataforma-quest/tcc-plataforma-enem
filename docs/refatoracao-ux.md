# Revisão de experiência e funcionalidades

## Diagnóstico e ordem de execução

O frontend é uma SPA em JavaScript e DOM, servida pelo mesmo Express. Autenticação usa cookie opaco e CSRF. Prisma/PostgreSQL persistem tentativas, sessões de foco, atividades, extrato de XP, dias estudados, recompensas e conquistas. Não é necessário criar outro serviço ou framework.

| Antes | Depois | Motivo |
| --- | --- | --- |
| Dashboard com hero, três treinos, métricas, foco, jornada, patente, medalhas e gráficos | Próxima atividade, três indicadores diários e missões | Hierarquia e menor carga cognitiva |
| Novo simulado separado dos meus simulados no menu | Simulados com criação dentro da página | Uma entrada por tarefa |
| Timer duplicado com texto técnico permanente | Contagem tradicional, controles centrais, miniatura apenas fora da página de foco | Clareza e espaço de leitura |
| Histórico separado das estatísticas | Meu progresso reúne resultados e áreas | Descoberta previsível |

## Inventário verificado

- Operacionais: autenticação, catálogo local, filtro de conteúdo conservador, simulados com prazo e autosave, correção, XP idempotente por primeiro acerto/revisão e foco, níveis, conquistas, missões diárias/semanais/especiais, resgate, calendário, melhor sequência e proteção mensal.
- Ausentes no início desta revisão: resolução avulsa interativa, avaliações percebidas, amizades, perfis públicos com privacidade, Ágoras, convites válidos, metas pessoais configuráveis e ranking social semanal.
- A interface de consulta de questões não aceitava respostas; não deve ser apresentada como estudo interativo concluído.
- Salas ao vivo e recomendações adaptativas permanecem futuras; exigem validação própria.

## Etapas e verificação

1. Navegação, dashboard e foco: `public/index.html`, `app.js`, `focus.js`, CSS e testes de navegador. Reutilizar APIs existentes; sem migration. Testar desktop/celular, rotas, pausa, retorno à aba, offline, finalização e XP.
2. Aprendizagem: módulo Express para respostas avulsas e avaliações 0–10; tabelas aditivas, validação e XP reutilizado. Testar resposta sem vazamento, rating único, atualização, médias e ausência em provas.
3. Social: perfis opt-in, amizades, Ágoras e metas coletivas; migration aditiva, serviços com autorização e paginação. Testar acesso negado, privacidade, concorrência e convite.
4. Integração: metas e missões dependentes dos eventos sociais, histórico e testes completos. Documentar limitações sem apresentar interface vazia como entrega.

Riscos: duplicidade de XP exige origem única e bloqueio do usuário; métricas públicas precisam respeitar consentimento; ranking precisa usar o extrato semanal; tempo em aba oculta continua pausado conforme regra antifraude existente. Retorno à aba sincroniza e oferece retomada explícita, sem creditar ausência.

## Entrega da revisão

### Etapa 1 — navegação, início e timer

- Menu principal: Início, Questões, Simulados, Meu progresso, Missões e conquistas, Comunidade, Perfil e configurações. Criação de simulado fica dentro de Simulados; ranking geral é secundário em Meu progresso.
- Início: próximo simulado ativo quando existir (consulta própria, sem depender das primeiras páginas da listagem), prática de questões, três indicadores diários e acessos a timer/missões. Sem medalhas, ilustração ou gráficos competindo com a ação principal.
- Timer: prévia da duração, `MM:SS`/`HH:MM:SS`, iniciar/pausar/continuar/encerrar/reiniciar, progresso discreto e resumo. Link explícito para minimizar e estudar. Fora da página de foco, faixa fixa centralizada no topo, com pausa e encerramento diretos; sem menu ou contador duplicado. Histórico e extrato foram para Meu progresso.
- Filtros de questões ficam em uma seção recolhível. Preferências e conquistas são acessíveis em seções próprias do perfil. Layouts usam DOM seguro, fontes locais, tema existente, foco de teclado e áreas de toque.
- Arquivos: `public/index.html`, `app.js`, `focus.js`, `focus.css`, `ux.css`, `journey.js`; continuidade em `src/modules/performance.ts`.

### Etapa 2 — estudo, dificuldade e progresso

- Questões agora aceitam resposta no modo normal, com correção do servidor, XP, atividades e missão na mesma transação. Reenvio usa chave idempotente. Repetir um acerto não repete o crédito.
- Correção avulsa de questão presente em uma prova ativa do próprio estudante é bloqueada. A prova mantém snapshots, prazo, autosave e correção próprios.
- Avaliação percebida opcional de 0–10 após responder: uma por estudante/questão, atualizável, com média e quantidade. Não aparece no componente de prova ou de correção de simulado.
- Revisão de erros considera a última resposta de cada questão, respeita o proprietário e não expõe gabarito antes da resposta. O bônus existente de revisão após 24h é reutilizado.
- Progresso inclui respostas avulsas; disciplinas usam a última resposta por questão e conteúdos publicados. Questões sem disciplina confiável continuam explicitamente sem classificação. Não é certificação de domínio ou nota TRI.
- Arquivos: `src/modules/learning.ts`, `xp.ts`, `performance.ts`, `public/learning.js`, `app.js`.

### Etapa 3 — comunidade

- Perfis privados por padrão na criação das preferências; identificador único e doze avatares locais. A tela reúne identidade, nível, metas, personalização e dados da conta em uma hierarquia responsiva. Visibilidade privada, amigos ou pública, com opções separadas para XP/nível, tempo, sequência e conquistas. Ranking geral usa apenas perfis públicos com XP compartilhado.
- Busca por nome/identificador; pedidos de amizade, aceitação apenas pelo destinatário, recusa/cancelamento/remoção; lista paginada e perfil em diálogo acessível.
- Ágoras com nome, descrição e imagem por avatar; convite revogável, um grupo por estudante e até 100 integrantes. Responsável, administradores e membros; edição com autorização, promoção, remoção, transferência e saída. Responsável sozinho pode encerrar sua Ágora; com outros integrantes precisa transferir a responsabilidade.
- Meta coletiva semanal e tempo confirmado após a entrada, reinício na segunda-feira de Brasília. Integrantes ordenados por XP semanal, com paginação, tempo de hoje e XP total/semanal sujeitos à privacidade. A contribuição agregada para a meta é informada antes de entrar/criar.
- Ranking semanal entre amigos, respeitando o compartilhamento de XP. Metas pessoais de questões/dia e minutos/dia/semana persistem no perfil; não reduzem os critérios de sequência e bônus.
- Convite de novo aluno: código usado nas primeiras 24h da conta; sem autoindicação ou troca de indicador. Só valida após conta com 24h e 10 questões distintas em pelo menos dois dias após a indicação. Bônus único de 25 XP, coletável nas missões; cadastrar não gera XP. Não substitui verificação de identidade/e-mail em uma futura implantação pública.
- Participar de Ágora desbloqueia recompensa única de 10 XP. Sair/voltar ou criar outro grupo não concede novamente.
- Arquivos: `src/modules/social.ts`, `engagement.ts`, `engagement-rules.ts`, `public/social.js`, `ux.css` e avatares SVG em `public/assets/avatars/`.

### Banco e verificações

Migrations aditivas: `20261018045009_learning_and_social` e `20261018050000_study_answer_activity`. Criam sete tabelas e vinculam atividades avulsas à resposta correspondente. O CHECK antigo de origem foi estendido para aceitar exatamente uma origem: tentativa ou resposta avulsa. Registros, snapshots, gabaritos, sessões e XP antigos são preservados. Não houve reset.

- `npm run typecheck`: aprovado.
- `npm test`: 31 aprovados; os sete grupos dependentes de banco ficam para a suíte de integração.
- `npm run test:integration`: 65 aprovados, sem skips; inclui migração sobre base legada, segurança, concorrência, privacidade, médias, resgates e revisão de erros.
- `npm run test:browser`, `test:browser:focus`, `test:browser:journey`, `test:browser:social`: cenários de 1280 e 390 px, sem erros de JavaScript nos fluxos verificados. Os cenários de viewport têm orçamentos de rate limit independentes; os limites da aplicação permanecem ativos.
- Evidências em `storage/previews/ux-*.png`, `focus-floating-*.png` e `layout-*.png` (artefatos locais ignorados pelo Git).

## Pendências de validação e evolução

- Validação em aparelhos físicos, Safari/Firefox, leitor de tela e condições de rede definidas. Emulação Chromium não confirma comportamento do teclado/notch em hardware.
- Curadoria pedagógica dos conteúdos ambíguos do catálogo; sugestões pendentes não entram nos filtros por conteúdo. Nenhuma interface pode transformar uma sugestão em validação oficial.
- Salas de estudo ao vivo, recomendações adaptativas, classificação pedagógica oficial e explicações completas exigem projetos próprios. Não há botões simulando esses recursos.
