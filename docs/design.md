# Estilos da interface

Os estilos gerais ficam em [styles.css](../public/styles.css). A apresentação de textos, fórmulas e alternativas fica em [question-content.css](../public/question-content.css).

## Cores e temas

Use as variáveis de `:root` para que cada componente acompanhe o tema selecionado. O seletor `:root[data-theme=dark]` define as cores do tema escuro.

| Variável | Uso | Claro | Escuro |
| --- | --- | --- | --- |
| `--bg` | Fundo da página | `#fff` | `#121416` |
| `--ink` | Texto principal | `#0e1012` | `#f0f1f3` |
| `--brand` | Links e ações principais | `#2f4cff` | `#a6b2ff` |
| `--good` | Acertos e confirmações | `#047857` | `#75d5b0` |
| `--bad` | Erros e avisos | `#b42335` | `#ffabb5` |

O [script de tema](../public/theme.js) aplica a preferência salva antes de carregar os estilos. Na correção das questões, acompanhe a cor com uma mensagem que identifique a resposta.

## Tipografia e telas pequenas

A interface usa Space Grotesk e JetBrains Mono. Os arquivos e as [licenças das fontes](../public/assets/fonts/FONTES.md) ficam no próprio projeto.

Os estilos têm ajustes para larguras de até 800, 600 e 360 pixels. Ao alterar a interface, confira se os enunciados, as imagens e os nomes longos no ranking cabem na tela. Teste também a navegação por teclado e o indicador de foco.

[Navegação](interface.md) · [Testes no navegador](testes.md#testes-no-navegador)
