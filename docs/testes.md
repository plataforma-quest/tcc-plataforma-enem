# Testes e verificação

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
- Falhas de rede/429; mídia: arquivos arquivados, URLs reescritas, restrição de host, redirect, MIME/assinatura e tamanho.
- Hash/limite UTF8, e-mail normalizado, sessão/expiração, logout revogável, CSRF/origem, validação e limite de login.
- Isolamento entre usuários nas operações privadas; FKs não permitem resposta de outro simulado.
- Resposta/limpeza/recarga; correção com não respondidas, snapshot após atualização do catálogo, finalização simultânea, corrida save/finish e XP único.
- Expiração rejeita resposta tardia e persiste finalização mesmo retornando erro HTTP.
- Histórico, estatísticas e ranking sem e-mail/hash/token.
- Migration preserva valores e respostas antigas.
- Navegador: cadastro, consulta, autosave, refresh, mídia, correção, histórico, estatísticas, perfil, ranking, logout/login, injeção HTML exibida como texto, nenhum erro JS ou vazamento de gabarito nas respostas anteriores à finalização, sem overflow nas larguras verificadas.

## Resultados de validação — 08/10/2026

- Prisma generate e typecheck/build executados com sucesso.
- Migrations aplicadas em PostgreSQL real (base vazia e base inicial com fixtures legadas).
- Suíte completa final: **29 testes passaram, zero falhas e zero skips**, incluindo a corrida save/finish e Unicode no PostgreSQL UTF8.
- Fluxo Chromium passou em 1280×800 e 390×844.
- Importação real no banco de desenvolvimento: 40 questões válidas de 2023; 3 registros inválidos ignorados. Mídias salvas localmente. Unicode matemático/emoji verificado na integração PostgreSQL UTF8.
- Diff Prisma entre schema e banco não indicou alterações pendentes na verificação inicial.
- `npm audit` aponta 3 alertas altos na cadeia `prisma → @prisma/config → deepmerge-ts`. A troca de ts-node-dev por tsx removeu outros 3 alertas antigos. A atualização dessa cadeia permanece pendente e deve considerar a compatibilidade entre Prisma, client e migrations.

## Teste manual recomendado

1. Abrir localhost:3333; criar estudante e atualizar nome.
2. Consultar questões; criar simulado de 5 questões e 10 minutos.
3. Responder, limpar uma resposta e recarregar; conferir persistência.
4. Finalizar com uma questão em branco; conferir gabarito, contagens e XP.
5. Abrir histórico/estatísticas/ranking; conferir os totais.
6. Sair; confirmar acesso privado bloqueado e entrar novamente.
7. Criar segundo usuário; confirmar que não acessa tentativa do primeiro.
8. Testar prazo de 1 minuto sem responder; abrir tentativa depois e conferir finalização.

Aprovação pedagógica, acessibilidade completa, testes em outros browsers e requisito de carregamento <3s em rede instável ainda dependem de validação específica.
