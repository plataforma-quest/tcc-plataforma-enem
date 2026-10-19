# Integrações externas

## ENEM.dev — fonte inicial

Atualização de qualidade em 18/10/2026: a importação pela CLI agora usa as faixas verificadas dos cadernos azuis regulares de 2009–2023 para corrigir metadados de área inconsistentes, inclusive durante a retomada. Foram corrigidas 42 áreas do catálogo disponível. A heurística de maioria descrita no histórico abaixo permanece apenas para importadores sem esse layout verificado. Formatação e limites da classificação: [qualidade-catalogo.md](qualidade-catalogo.md).

Verificado em 08/10/2026: [documentação](https://docs.enem.dev), [limites](https://docs.enem.dev/rate-limits), [origem](https://github.com/yunger7/enem-api), [fork informado](https://github.com/Rrissoli/enem-questions).

Base `https://api.enem.dev/v1`: GET `/exams`, `/exams/{year}`, `/exams/{year}/questions`, `/exams/{year}/questions/{index}`. Amostra de questão respondeu 200 em cada ano 2009–2023. Ano 2024 retornou 404 na verificação inicial. Em 12/10/2026, `/exams` continuava listando 2009–2023 e o acervo bruto oficial foi percorrido integralmente pelo importador.

- Quatro áreas; idioma varia por ano (inglês em 2011 foi rejeitado no teste).
- Contexto em Markdown, introdução, arquivos e alternativas A–E. Gabarito em correctAlternative e alternatives[].isCorrect.
- Sem resolução comentada, dificuldade ou disciplina específica no contrato consultado.
- Filtro `discipline=matematica` foi ignorado pelo serviço. Nosso filtro acontece no PostgreSQL.
- A paginação usa intervalos de índices e pode retornar sobreposição/mais itens que limit. Adaptador utiliza referências de `/exams/{year}` e detalhe por índice/idioma.
- Limite documentado 1 req/s sem cache, janela de 10s; importador serializa chamadas com intervalo de 1,1s. Falhas transitórias têm até três retries; 429 respeita Retry-After em milissegundos, conforme documentação. Indisponibilidade persistente interrompe a importação; não há retry infinito. Detalhe 404 é registrado como questão rejeitada.
- Questões com placeholder de imagem, alternativas vazias ou gabarito inconsistente são rejeitadas. O relatório registra índices/razões. Falha no banco interrompe o comando, não é tratada como questão inválida.
- Revalidação completa neste ambiente em 12/10/2026: **2.637 questões disponíveis de 2009–2023**, com variantes de inglês/espanhol e mídias locais; **13 registros rejeitados e 107 pendentes de revisão** entre 2.757 referências. O relatório `storage/import-report.json` identifica ano, índice, idioma, classificação e motivo.
- Identidade divergente e metadados inconsistentes geram pendência de revisão. Uma heurística examina cada bloco de 45 índices: quando pelo menos 35 índices distintos concordam em uma área, referências de áreas minoritárias são isoladas para revisão, sem reclassificação automática. Pendências/rejeições retiram a disponibilidade atual, preservando IDs, snapshots e mídias. A heurística não comprova a área correta; a validação estrutural não substitui revisão pedagógica.

Comando: `npm run questions:import -- --year 2023 --limit 40 --language ingles`. Para 2009, sem língua estrangeira, usar `--language none`. Limite do comando: 1–200 registros válidos. Importação balanceada por round-robin das áreas fornecidas pela fonte; não corrige classificação pedagógica automaticamente.

Para todos os anos, sem limite de amostra: `npm run questions:import -- --all`. Esse modo inclui todos os idiomas e retoma registros disponíveis, com conteúdo válido e arquivos locais existentes; use `--refresh` para revalidar tudo. Referências com área desconhecida também são tentadas e registradas no relatório quando inválidas.

Para um intervalo, sem limite de amostra: `npm run questions:import -- --from-year 2009 --to-year 2023 --language all`. O idioma pode ser `ingles`, `espanhol`, `none` ou `all`; em intervalos, edições sem o idioma escolhido mantêm apenas questões comuns.

A documentação recomenda o [acervo bruto oficial](https://github.com/yunger7/enem-api/tree/main/public) para importação completa. Após `git clone --depth 1 https://github.com/yunger7/enem-api.git storage/enem-source`, execute `npm run questions:import -- --all --source-dir storage/enem-source/public`. JSONs passam pelo mesmo adaptador; imagens passam pelas mesmas restrições de origem, tamanho e assinatura, com cópia por hash. O leitor local reconhece PNG/JPEG/GIF/WebP/BMP pelos bytes, inclusive arquivos da fonte com extensão incorreta; títulos opcionais em imagens Markdown são normalizados. Não executa código do repositório baixado e não altera snapshots existentes.

A carga de 12/10/2026 utilizou o commit `938c56fbd3b391e03d93316c920a90c3e54842e5` do repositório oficial. O importador identifica o commit com `git rev-parse HEAD`; cópias sem histórico podem informar `--source-version`. O relatório inclui tipo, URL, versão e idioma da fonte. A cópia e seu histórico ficam apenas em `storage/enem-source`, fora do versionamento desta plataforma.

`QuestionProvider` isola a busca externa; `QuestionContent` define conteúdo independente do formato bruto. Outro adaptador pode fornecer o mesmo contrato. Novas fontes exigem ampliar identidade/filtros/importador de modo explícito; o MVP atende somente ENEM.dev.

## Uso e histórico

O projeto declara API pública e código GPL-2.0. Consumo da API, cópia de código GPL e redistribuição do material de provas são questões diferentes; preservar referência de origem e revisar termos para distribuição ampliada. A fonte não é serviço oficial do INEP.

Snapshots locais preservam texto/alternativas/gabarito mesmo após atualização externa. Imagens são copiadas para MEDIA_DIR com nome de hash; os snapshots usam caminhos locais. Nunca limpar arquivos utilizados pelo histórico. Gabaritos continuam consultáveis publicamente na fonte: nossa proteção evita vazamento pela própria API, não consulta externa pelo aluno.

## Fontes opcionais pesquisadas

| Fonte | Link / evidência | Classificação |
|---|---|---|
| Dataset ENEM | [JSON e imagens](https://github.com/yunger7/enem-api/tree/main/public) | Estruturado disponível; API testada |
| ENEM/ENEM PPL | [INEP 2023](https://www.gov.br/inep/pt-br/areas-de-atuacao/avaliacao-e-exames-educacionais/enem/provas-e-gabaritos/2023) | Arquivos oficiais em PDF; outra API não confirmada |
| Microdados ENEM | [INEP](https://www.gov.br/inep/pt-br/acesso-a-informacao/dados-abertos/microdados/enem) | ZIPs disponíveis; não substituem diretamente enunciados |
| ENCCEJA | [Provas/gabaritos](https://www.gov.br/inep/pt-br/areas-de-atuacao/avaliacao-e-exames-educacionais/encceja/provas-e-gabaritos) | PDFs; disponibilidade de cadernos varia; API não confirmada |
| Vestibulinho ETEC | [Acervo](https://vestibulinho.etec.sp.gov.br/provas-gabaritos/) | Índice acessível; detalhe 2025 retornou 403; arquivos/API não confirmados |
| FUVEST | [2025](https://www.fuvest.br/acervo-vestibular-2025/) | Links de provas/gabaritos PDF; API não confirmada |
| Provão Paulista | [Vunesp](https://provaopaulistaseriado.vunesp.com.br/) | 403 neste ambiente; fonte estruturada de questões não confirmada |

Projetos encontrados de ENCCEJA/vestibulinho não forneceram dataset/API confirmados. [DISSERTA-BENCH](https://github.com/jeanleeb/disserta-bench) anuncia dataset discursivo em construção, sem dados na raiz consultada. PDF não é API; OCR/importação/curadoria e direitos de uso são trabalhos posteriores e não bloqueiam o MVP.
