# Noesis

O Noesis é uma plataforma gratuita de questões e simulados para o ENEM. Desenvolvemos o projeto em 2026 como Trabalho de Conclusão de Curso (TCC) de Desenvolvimento de Sistemas na ETEC Abdias do Nascimento.

Nosso objetivo foi reunir em um só lugar questões de provas anteriores, simulados personalizados e estatísticas de desempenho por área do conhecimento.

<p align="center">
  <img src="docs/imagens/acesso.png" alt="Tela de entrada do Noesis" width="720">
</p>

<p align="center">
  <a href="docs/noesis.webm">Ver demonstração em vídeo (WebM)</a> · <a href="docs/imagens/progresso.png">Ver versão mobile</a>
</p>

## Funcionalidades

- Filtro de questões por área, edição e idioma.
- Correção imediata e revisão das questões respondidas incorretamente.
- Simulados personalizados com salvamento automático e opção de retomar a prova.
- Painel de desempenho por área e sequência de dias de estudo.
- Ranking semanal e geral, níveis e medalhas.

| Configuração do simulado | Desempenho por área | Ranking |
| --- | --- | --- |
| [![Escolha da área e do tempo de prova](docs/imagens/simulado.png)](docs/imagens/simulado.png) | [![Painel de desempenho no tema escuro](docs/imagens/desempenho.png)](docs/imagens/desempenho.png) | [![Classificação por pontos de experiência](docs/imagens/ranking.png)](docs/imagens/ranking.png) |

## Tecnologias utilizadas

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-276749?logo=nodedotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-336791?logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-2D3748?logo=prisma&logoColor=white)

- **Front-end** — HTML, CSS e JavaScript
- **Back-end** — Node.js, TypeScript e Express
- **Banco de dados** — PostgreSQL e Prisma ORM
- **Testes** — Node.js e Playwright

## Instalação e execução

Para executar o projeto, é necessário ter o [Node.js](https://nodejs.org/) 22 ou superior, o npm e acesso à internet para instalar as dependências e importar as questões. O projeto inclui um banco de dados local para desenvolvimento.

Na pasta do projeto, execute os comandos abaixo e mantenha o terminal aberto.

```sh
npm ci
npm run env:init
npm run db:local
```

Em outro terminal, na mesma pasta, importe 40 questões do ENEM de 2023 e inicie o servidor.

```sh
npm run db:generate
npm run db:deploy
npm run questions:import -- --year 2023 --limit 40 --language ingles
npm run dev
```

Acesse [localhost:3333](http://localhost:3333) e crie uma conta para testar a plataforma com as questões importadas.

## Importação completa das questões (opcional)

Para importar o catálogo completo de questões das edições do ENEM disponíveis na ENEM.dev, use o comando abaixo no lugar da importação da amostra. Se já importou as 40 questões, execute-o em outro terminal, na pasta do projeto, com o banco de dados em execução.

```sh
npm run questions:import -- --all
```

O importador identifica os anos disponíveis e inclui as questões de inglês e espanhol sem duplicar as questões comuns às duas provas. A importação pela API pode levar cerca de uma hora. Em caso de interrupção, execute o mesmo comando para retomar de onde parou.

Para acelerar o processo, consulte a opção de [importação a partir de uma cópia local do acervo](docs/guia.md#importar-o-catálogo-inteiro).

## Documentação

[Guia do projeto](docs/guia.md) · [Arquitetura](docs/arquitetura.md) · [Banco de dados](docs/banco-de-dados.md) · [API](docs/api.md) · [Testes](docs/testes.md)

## Equipe

[Pedro Henrique](https://github.com/phc-silva), Raphael Delfino, Ryan Wallace e Thiago Rodrigues.

Entre as contribuições de Pedro Henrique estão a implementação do [ranking geral e semanal](https://github.com/plataforma-quest/tcc-plataforma-enem/commit/6373b8e), a [personalização do perfil](https://github.com/plataforma-quest/tcc-plataforma-enem/commit/cbd45d6) e os testes dessas funcionalidades.
