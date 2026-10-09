# Integrações externas

## ENEM.dev — fonte inicial

Verificado em 08/10/2026: [documentação](https://docs.enem.dev), [limites](https://docs.enem.dev/rate-limits), [origem](https://github.com/yunger7/enem-api), [fork informado](https://github.com/Rrissoli/enem-questions).

Base `https://api.enem.dev/v1`: GET `/exams`, `/exams/{year}`, `/exams/{year}/questions`, `/exams/{year}/questions/{index}`. Amostra de questão respondeu 200 em cada ano 2009–2023. Ano 2024 retornou 404. Não foi feita validação integral de todo o acervo.

- Quatro áreas; idioma varia por ano (inglês em 2011 foi rejeitado no teste).
- Contexto em Markdown, introdução, arquivos e alternativas A–E. Gabarito em correctAlternative e alternatives[].isCorrect.
- Sem resolução comentada, dificuldade ou disciplina específica no contrato consultado.
- Filtro `discipline=matematica` foi ignorado pelo serviço. Nosso filtro acontece no PostgreSQL.
- A paginação usa intervalos de índices e pode retornar sobreposição/mais itens que limit. Adaptador utiliza referências de `/exams/{year}` e detalhe por índice/idioma.
- Limite documentado 1 req/s sem cache, janela de 10s; importador serializa chamadas com intervalo de 1,1s. 429 interrompe a importação; não há retry infinito.
- Questões com placeholder de imagem, alternativas vazias ou gabarito inconsistente são rejeitadas. O relatório registra índices/razões. Falha no banco interrompe o comando, não é tratada como questão inválida.
- Importação já realizada neste ambiente: **40 questões válidas de 2023**, com mídias locais; 3 registros rejeitados na busca dessa amostra. Outros anos/idiomas precisam de importação explícita.

Comando: `npm run questions:import -- --year 2023 --limit 40 --language ingles`. Para 2009, sem língua estrangeira, usar `--language none`. Limite do comando: 1–200 registros válidos. Importação balanceada por round-robin das áreas fornecidas pela fonte; não corrige classificação pedagógica automaticamente.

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
