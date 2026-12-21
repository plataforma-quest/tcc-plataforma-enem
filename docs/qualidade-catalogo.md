# Qualidade do catálogo

Use a auditoria para investigar questões atribuídas à área errada, problemas de formatação e classificações que precisam de revisão.

## Conferir sem alterar o banco

```sh
npm run questions:audit
```

O comando cria uma pasta em `storage/quality/` com a data e a hora da execução.

- `report.json` reúne os problemas encontrados e os identificadores das questões.
- `catalog-before.json` contém os dados consultados antes da auditoria. Mantenha essa cópia fora do Git.

Confira o ano, o número e o enunciado de cada item sinalizado. A [regra de áreas](../src/modules/questions/catalog-quality.ts) usa a numeração do caderno azul da aplicação regular entre 2009 e 2023. A ordem dos dois primeiros blocos de 2009 difere da usada entre 2010 e 2016. Não aplique essa correspondência a outros cadernos.

## Aplicar correções

```sh
npm run questions:audit -- --apply
```

Esse comando faz uma nova análise. Ele corrige as áreas identificadas pela regra do caderno e retira do catálogo ativo as questões com radicais ambíguos. A questão permanece no banco. Os simulados já criados mantêm a cópia original.

Confira os totais de áreas corrigidas (`correctedAreas`), itens retirados (`withdrawn`) e conflitos (`conflicts`). Se uma questão mudou durante a execução, revise a versão atual antes de repetir o processo.

## Conferir a exibição

Os alertas de HTML antigo ou de fórmulas copiadas não indicam, por si só, que a questão está incorreta. Compare o conteúdo original com a exibição no navegador. Confira expoentes, índices, sinais, imagens e alternativas em telas pequenas.

A apresentação dos enunciados fica em [question-content.js](../public/question-content.js). Para problemas de disciplina ou assunto, consulte a [classificação de questões](conteudos.md).

[Voltar ao guia](guia.md)
