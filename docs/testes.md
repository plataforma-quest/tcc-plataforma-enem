# Testes e verificação

## Como verificar a versão atual

O fluxo em [.github/workflows/ci.yml](../.github/workflows/ci.yml) instala as dependências, gera o cliente Prisma, compila o projeto e executa os testes com PostgreSQL 17 e Chromium. Os arquivos de integração rodam em sequência porque compartilham o ranking global do banco de testes. Os cenários de concorrência dentro de cada teste continuam ativos.

- `tests/request-path.test.cjs` verifica a expiração dos limites, os campos lidos na sessão e a paginação sem banco.
- `tests/ranking.test.cjs` verifica se duas medalhas preservam os 303 XP gerais e 3 XP semanais do cenário, além do acesso privado à foto.
- `tests/browser.cjs` confere o aviso de nome público no cadastro e a marca padrão no ranking depois do envio de uma foto.

Os resultados abaixo registram versões anteriores. Para verificar uma nova revisão, siga os [comandos do README](../README.md).

## Histórico da plataforma simplificada

- `npm run typecheck` e sintaxe de `public/app.js`, `public/learning.js`, `public/theme.js` aprovados.
- `npm test`: 32 testes aprovados. Sem `TEST_DATABASE_URL`, nove grupos que usam PostgreSQL são pulados. `npm run test:integration` executou 69 testes no banco separado `_test`, sem falhas nem testes pulados.
- A suíte de navegador simula uma falha ao carregar a segunda página de simulados e verifica que uma nova tentativa recupera a mesma página.
- Novo `tests/simple-progress.test.cjs`: sequência simples por dias com questões, repetição no mesmo dia, dia atual pendente, quebra após falta, fronteira de Brasília, isolamento, XP vindo do ledger e ausência de coleta/geração de recompensas na leitura.
- Novo fluxo `tests/browser.cjs`, aprovado em 1280/390 e 768/320px: entrada direta, quatro destinos, filtros, correção/XP, revisão de erros, formulário único de simulado, bloqueio de cobertura insuficiente, autosave/recarga/riscos, resultado, conta, saída/entrada, tema persistido, ranking e curadoria restrita. Verifica que não há chamadas a foco, jornada, social, conquistas ou questão diária; não há requisições externas ou vazamento de gabarito.
- Capturas atuais em `storage/previews/simple-*.png`. A junção de palavras no título de acesso mobile foi corrigida, testada e confirmada em 1280/390px.
- `test:browser:focus`, `test:browser:journey` e `test:browser:social` e suas suítes foram removidos junto com as telas aposentadas. Testes de integração desses módulos continuam preservando seus contratos históricos. As seções anteriores abaixo registram versões passadas e não descrevem o frontend vigente.

## Repaginação ITSUA / Noesis — 18/10/2026

- `npm run typecheck`, `node --check public/app.js` e `node --check public/focus.js` passaram; integração PostgreSQL: 66 testes aprovados, sem skips.
- Fluxo principal (`node tests/browser.cjs`, após build) aprovado em 1280/390px e `node tests/browser.cjs 768 320` aprovado em tablet/tela estreita. A asserção de tipografia agora verifica Space Grotesk e JetBrains Mono realmente carregadas, sem requisições externas.
- Foco, jornada e social aprovados em 1280/390px pelos scripts correspondentes. A falha intermediária do social, causada pelo caractere de fechamento somado ao texto exato do aviso, foi resolvida com botão SVG; a suíte passou novamente.
- Capturas principais em `storage/previews/layout-*.png`, incluindo prova, correção, cadastro, ranking, gaveta e estados do foco. A pasta é local; usuários e questões temporários são removidos pelas suítes.
- Sistema visual e escopo da interface: [interface.md](interface.md) e [design.md](design.md). As descrições históricas abaixo de fontes, paletas e resultados permanecem como registro de etapas anteriores.

## Publicação automática — 18/10/2026

- 24 verificações unitárias passaram; os quatro grupos PostgreSQL desse comando são executados separadamente.
- 35 testes de integração passaram, sem skips, no banco `_test`, incluindo publicação `AUTOMATIC`, distinção de revisão humana, bloqueios/conflitos, disponibilidade, simulados e preservação de correções manuais.
- Chromium passou em 1280 e 390 px, incluindo a identificação de classificação automática na questão, a fila de automáticas e a criação de um simulado por conteúdo.
- No catálogo local disponível, 2.637 questões foram publicadas como `AUTOMATIC`; todas têm um conteúdo conhecido da sua área e nenhuma recebeu autoria/data de revisão humana. O algoritmo sinalizou 1.291 resultados ambíguos, de baixa similaridade ou dependentes de imagens; esse sinal não mede a taxa de erro.
- Reexecução: zero alterações, 2.637 preservadas, zero conflitos. Backup anterior e relatório completo da aplicação em `storage/classification/before-2026-10-18T03-11-03-281Z.json` e `automatic-2026-10-18T03-11-03-281Z.json`. Esse processamento confirma cobertura técnica, não validação pedagógica da classificação.

## Classificação temática — 17/10/2026

`npm test` cobre taxonomia, palavras-chave, acentos, exemplos das áreas, ausência de indícios e idioma. `npm run test:integration` executa também `classification.test.cjs` no banco `_test`: permissões de administrador, CSRF/origem, validação, exclusão de pendências dos filtros, consistência de disponibilidade/simulado, concorrência de revisão, idempotência, invalidação por conteúdo e preservação de snapshots. `npm run test:browser` verifica filtro por conteúdo, acesso restrito à curadoria, correção/aprovação e criação de um simulado com a questão aprovada. Capturas: `storage/previews/layout-content-filter-*.png` e `layout-content-review-*.png`.

## Comandos

```sh
npm run typecheck
npm test
npm run test:integration
npx playwright install chromium
npm run test:browser
```

- `npm test`: build + testes Node. Testes de provedor/mídia usam fixtures e fetch controlado, sem ENEM.dev ao vivo. Integração/migration têm skip explícito se TEST_DATABASE_URL não estiver no ambiente.
- `test:integration`: carrega `.env`, utiliza TEST_DATABASE_URL explícita ou deriva DATABASE_URL com sufixo `_test` em desenvolvimento, aplica migrations nesse banco e executa os testes obrigatoriamente. Se banco não existir ou não estiver acessível, falha. `db:local` cria o banco `_test`; com Docker/banco próprio, criar separadamente.
- `test:browser`: usa a mesma configuração de banco de teste, que deve estar migrado; cria app em porta temporária e testa Chromium desktop/mobile. O browser precisa de `playwright install chromium` uma vez.
- Em CI/ambiente remoto, definir explicitamente TEST_DATABASE_URL. A seleção automática de banco separado não é permitida quando NODE_ENV=production.

Fixtures têm identificadores próprios e são removidas depois dos testes. Não há truncate/reset do banco de aplicação. Teste de migration cria um schema temporário no banco `_test`, aplica schema inicial, insere legado, aplica evolução e verifica preservação; exige permissão para criar schema. Nunca apontar testes para dados reais, mesmo que o nome termine em `_test`.

## Cobertura significativa

- Normalização: idiomas, identidade, alternativas únicas, gabarito consistente, enunciado e placeholders.
- Importação completa: ambos os idiomas sem duplicar questões comuns, limite da amostra, retomada idempotente, recuperação de mídia ausente e interrupção com progresso salvo em falha persistente.
- Acervo local passa pelo mesmo adaptador; extensões de imagem incorretas, BMP, títulos Markdown e restrições de origem são verificados.
- Modelos de simulado: dias antes/depois de 2017, várias edições com mudança das áreas, cotas balanceadas, 90 questões/330 minutos, cobertura insuficiente sem redução silenciosa, idioma e ordem oficial. Catálogo e disponibilidade com os mesmos filtros.
- Gamificação: limites de promoção, ausência de bônus/caches de XP, condições das nove distinções, backfill com data histórica/idempotência e finalizações concorrentes da mesma tentativa e de tentativas diferentes.
- Reimportação: IDs e snapshots preservados, metadados divergentes e suspeitas de área em blocos colocados em revisão e indisponíveis.
- Falhas de rede/429; mídia: arquivos arquivados, URLs reescritas, restrição de host, redirect, MIME/assinatura e tamanho.
- Hash/limite UTF8, e-mail normalizado, sessão/expiração, logout revogável, CSRF/origem, validação e limite de login.
- Isolamento entre usuários nas operações privadas; FKs não permitem resposta de outro simulado.
- Resposta/limpeza/recarga; correção com não respondidas, snapshot após atualização do catálogo, finalização simultânea, corrida save/finish e XP único.
- Expiração rejeita resposta tardia e persiste finalização mesmo retornando erro HTTP.
- Histórico, estatísticas e ranking sem e-mail/hash/token.
- Migration preserva valores e respostas antigas.
- Navegador: cadastro, consulta, autosave, refresh, mídia, correção, histórico, estatísticas, perfil, ranking, logout/login, injeção HTML exibida como texto, nenhum erro JS ou vazamento de gabarito nas respostas anteriores à finalização, sem overflow nas larguras verificadas.
- Navegador: cartões e múltiplos anos, resumo/disponibilidade, catálogo paginado, modelo insuficiente, navegação direta/anterior/próxima, respostas e riscos preservados após recarga; mapa de resultado com correta/errada/branco. Perfil/dashboard e ranking exibem patentes, medalhas e SVGs carregados.

## Resultados de validação — 08/10/2026

- Prisma generate e typecheck/build executados com sucesso.
- Migrations aplicadas em PostgreSQL real (base vazia e base inicial com fixtures legadas).
- Suíte completa final: **29 testes passaram, zero falhas e zero skips**, incluindo a corrida save/finish e Unicode no PostgreSQL UTF8.
- Fluxo Chromium passou em 1280×800 e 390×844.
- Importação real no banco de desenvolvimento: 40 questões válidas de 2023; 3 registros inválidos ignorados. Mídias salvas localmente. Unicode matemático/emoji verificado na integração PostgreSQL UTF8.
- Diff Prisma entre schema e banco não indicou alterações pendentes na verificação inicial.
- `npm audit` aponta 3 alertas altos na cadeia `prisma → @prisma/config → deepmerge-ts`. A troca de ts-node-dev por tsx removeu outros 3 alertas antigos. A atualização dessa cadeia permanece pendente e deve considerar a compatibilidade entre Prisma, client e migrations.

## Validação das ampliações — 12/10/2026

- TypeScript/build e verificação de sintaxe do frontend passaram.
- 21 testes unitários de provedor/importação/mídia/gamificação passaram em `npm test`; os três grupos PostgreSQL são pulados nesse comando sem TEST_DATABASE_URL e foram executados separadamente.
- 26 testes HTTP/migration/gamificação passaram em `npm run test:integration`, sem skips, usando somente o banco `_test`.
- `npm run test:browser` passou em 1280×800 e 390×844, incluindo filtros multi-ano, riscos persistentes, mapas da tentativa/correção e identidade da Academia. Capturas locais em `storage/previews/academy-1280.png` e `academy-390.png`.
- Revalidação real: 2.757 referências percorridas, 2.637 questões disponíveis em 15 anos, 13 rejeições e 107 pendências documentadas no relatório local, com commit da fonte identificado. `/health` confirmou a conexão e `/api/v1/exams` confirmou as contagens/modelos no servidor.

## Teste manual recomendado

### Qualidade do catálogo e foco global — 18/10/2026

- Auditoria examinou 2.637 questões: corrigiu 42 áreas por faixa verificada do caderno, retirou 1 alternativa matemática ambígua de novos treinos e preservou os hashes de snapshots e XP. Backups e verificações em `storage/quality`.
- Reclassificação completa do catálogo disponível: 432 rótulos automáticos publicados e 2.204 sugestões pendentes. Nenhum rótulo com `needsReview` permanece publicado. As pendências continuam consultáveis por área e exigem curadoria antes de entrar em filtros de conteúdo.
- `npm test`: 31 testes passaram; seis grupos de banco foram executados separadamente. `test:integration`: 54 testes passaram, sem skips ou falhas, incluindo bloqueio da publicação de sugestões duvidosas.
- Navegador em 1280/390 px verificou Markdown, entidades, subscritos/expoentes, imagens locais e HTML perigoso literal. Foco global foi verificado em questões e durante uma tentativa, com pausa/retomada pelo contador e término independente do prazo de prova.
- O contador agora é fixo no centro do topo, inclusive durante a rolagem. Capturas em `storage/previews/focus-floating-{1280,390}.png`. Detalhes e limitações em [qualidade-catalogo.md](qualidade-catalogo.md).

### Jornada e engajamento — 18/10/2026

- `npm run typecheck` e sintaxe dos módulos de frontend passaram. `npm test`: 27 testes passaram, com seis grupos PostgreSQL executados separadamente na integração.
- `npm run test:integration`: 53 testes passaram, sem falhas ou skips. Inclui presença separada de estudo, questões distintas, precisão sem benefício por repetição, meta por foco, quatro missões diárias/quatro semanais, duas especiais, os seis marcos até 100 dias, proteção mensal, melhor sequência, coleta simultânea idempotente, paginação e manutenção de recompensas depois da virada.
- A migration é testada a partir de dados anteriores ao MVP: preserva valores/snapshots, importa ordem histórica e reconhece um dia com cinco questões distintas sem conceder recompensas. Um heartbeat também verifica a conclusão persistida da meta diária sem consultar a tela da jornada.
- `npm run test:browser:journey` passou em 1280/390 px com temas claro/escuro, filtros de período, calendário, proteção, marcos, coleta, recarga, paginação, perfil e limpeza dos indicadores ao sair da conta. Capturas em `storage/previews/journey-{light,dark}-{1280,390}.png`.
- Regressão: `test:browser` e `test:browser:focus` passaram em 1280/390 px, preservando cadastro, catálogo, simulados, correção, ranking e sessão de foco.
- Banco local atualizado após backup lógico e cópia das mídias em `storage/backups/engagement-*`. Contagens dos registros existentes e hashes de catálogo, snapshots/gabaritos e de todo o extrato de XP foram comparados antes/depois; não houve alteração de XP na migration. Os testes usam exclusivamente `_test`.
- Fuso individual, convites, Ágoras e sua verificação de abuso pertencem às próximas etapas. Dispositivos físicos e navegadores fora do Chromium ainda exigem validação manual.

### Base de estudo e XP — 18/10/2026

- `npm run typecheck`, build e verificação de sintaxe de `public/app.js`/`public/focus.js` passaram.
- `npm test`: 25 testes passaram; cinco grupos de banco são pulados sem `TEST_DATABASE_URL` e executados pelo comando de integração.
- `npm run test:integration`: 44 testes passaram, sem falhas ou skips. Inclui migração sobre histórico, preservação de XP e snapshots, concorrência de acertos, revisão após 24h, limite diário de foco, pausa/retomada, duas abas, perda de contato, confirmação após 10min e fronteiras de dia/semana.
- `npm run test:browser:focus`: passou em 1280 e 390 px. Exercita heartbeat real, pausa, retomada, recarga, queda curta de conexão, resumo, histórico e conclusão com XP. O relógio é controlado apenas no servidor de testes e no trecho de conclusão do navegador; a aplicação usa relógio real.
- `npm run test:browser`: os fluxos de catálogo, simulados, correção, perfil e ranking passaram em 1280 e 390 px.
- Migration aplicada no banco local após backup lógico das tabelas, migrations aplicadas e cópia das mídias em `storage/backups/study-foundation-*`. Contagens antigas, hashes de catálogo/snapshots/gabaritos e totais históricos de XP foram comparados antes/depois. Nenhum dado do banco principal foi usado pelos testes.
- Capturas: `storage/previews/focus-1280.png` e `focus-390.png`. Firefox/Safari e aparelhos físicos continuam pendentes de validação manual.

### Layout e navegação — 12/10/2026

Chromium em 1280×800 e 390×844 verifica o criador em três passos, seleção por teclado, combinação de áreas/edições, bloqueio por cobertura insuficiente e consulta em seção independente. Verifica também rotas `/#/...` com recarga/voltar/avançar, menu mobile com Escape, tema inicial do sistema e preferência persistente após recarga. Os fluxos anteriores de resposta, riscos, correção e gamificação continuam cobertos. Capturas dos temas claro/escuro ficam em `storage/previews/layout-*.png`.

A interface Noesis verifica o carregamento real das fontes locais Ubuntu/Source Sans Pro, ausência de requisições externas, cartões que preparam o tipo de treino e fechamento/reabertura do menu em desktop/mobile. O estado recolhido persiste ao navegar/recarregar e não é sobrescrito pelo uso do menu mobile; o conteúdo ocupa a largura liberada. Captura adicional: `storage/previews/layout-sidebar-collapsed-1280.png`.

### Redesign Noesis — 17/10/2026

O acesso e as telas internas usam a marca Noesis, com logotipo/ilustração SVG locais e temas claro/escuro. O teste de navegador verifica a marca no título, ausência de rolagem horizontal nas telas capturadas e barras por área coerentes com o simulado concluído. As capturas incluem acesso, painel, menu recolhido, os três passos do criador e perfil, em `storage/previews/layout-*.png`.

Execute `npm run test:browser` para 1280 e 390 px, e `npm run test:browser -- 768 320` para tablet e telas menores. Cada execução aceita até duas larguras, mantendo o tráfego dentro dos limites HTTP reais. Os testes usam exclusivamente o banco `_test` e removem seus registros ao terminar. Interação em aparelhos físicos e Safari/Firefox ainda exige validação manual.

### Revisão geral de UX e comunidade — 18/10/2026

`npm test`: 31 testes aprovados; sete grupos de banco ficam para `npm run test:integration`, que executou **66 testes aprovados, sem skips**. A suíte adicional `tests/learning-social.test.cjs` cobre privacidade, autorização, amizade, Ágora, convite, questão diária global, resposta avulsa, revisão de erros, médias e atualização de dificuldade, integridade de XP e coleta concorrente. As migrations também foram verificadas sobre a base inicial legada.

`test:browser`, `test:browser:focus`, `test:browser:journey` e `test:browser:social` usam Chromium 1280/390 px, banco `_test`, dados próprios e limpeza. Verificam os fluxos antigos e novos sem erros de JavaScript. A regressão geral também confirma que a questão diária é a mesma nos dois cenários, não revela gabarito antes da resposta e permanece utilizável no celular. Capturas em `storage/previews/ux-*.png`, `layout-dashboard-light-*.png` e `focus-floating-*.png`. A variante compacta é fixa e centralizada no topo, com controles diretos; na página do timer não há duplicação. O teste detectou e verificou a correção do overflow dos controles de administração no celular.

A repaginação do perfil foi validada em 1280/390 px por `test:browser`, `test:browser:social` e `test:browser:journey`. O fluxo cobre seleção e persistência de um dos doze avatares, metas, privacidade, nível, medalhas, navegação social, nomes/e-mails extensos e ausência de rolagem horizontal. Capturas: `storage/previews/ux-profile-{1280,390}.png`.

Os cenários de viewport da regressão geral instanciam aplicações independentes no mesmo servidor de teste, para não consumir o orçamento de rate limit de outro cenário. Os limites de produção permanecem ativos. Validação em aparelhos físicos, Safari/Firefox e leitor de tela continua necessária; emulação não confirma teclado virtual/notch.

### Roteiro atualizado

1. Abrir localhost:3333; criar estudante e atualizar nome. Alternar o tema no cabeçalho e recarregar para conferir a preferência.
2. Resolver uma questão avulsa e avaliar opcionalmente sua dificuldade. Criar uma prova em Simulados → Novo simulado, passando por foco, ritmo e revisão; retomar em Simulados.
3. Responder, limpar uma resposta e recarregar; conferir persistência.
4. Finalizar com uma questão em branco; conferir gabarito, contagens e XP.
5. Abrir histórico/dashboard/perfil/ranking; conferir totais, patente, barra de formação e distinções.
6. Executar o backfill duas vezes; a segunda execução deve desbloquear zero conquistas adicionais.
7. Sair; confirmar acesso privado bloqueado e entrar novamente.
8. Criar segundo usuário; confirmar que não acessa tentativa do primeiro.
9. Testar prazo de 1 minuto sem responder; abrir tentativa depois e conferir finalização.
10. Usar dois estudantes para pesquisar/aceitar amizade; testar perfil privado e flags de compartilhamento.
11. Criar Ágora, entrar com código, alterar papéis, revogar convite e conferir progresso coletivo; testar ações administrativas com membro comum.
12. Registrar indicação em conta nova; confirmar que cadastrar não libera XP. Conferir os critérios completos antes de coletar a recompensa única.

Aprovação pedagógica, acessibilidade completa, testes em outros browsers e requisito de carregamento <3s em rede instável ainda dependem de validação específica.
