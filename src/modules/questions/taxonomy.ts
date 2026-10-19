import type { Area } from '@prisma/client';
import { z } from 'zod';

// Editorial study taxonomy, inspired by INEP's knowledge objects; not official item metadata.
// Keywords generate review candidates only. They never publish a classification.
type TopicSpec = readonly [id: string, name: string, ...keywords: string[]];
function subject(id: string, name: string, area: Area, specs: TopicSpec[]) {
  return { id, name, area, topics: specs.map(([key, title, ...keywords]) => ({ id: `${id}.${key}`, name: title, keywords })) };
}
export const subjects = [
  subject('matematica', 'Matemática', 'MATEMATICA', [
    ['porcentagem', 'Porcentagem', 'porcentagem', 'percentual', 'por cento', '%'],
    ['regra-de-tres', 'Razão, proporção e regra de três', 'regra de tres', 'diretamente proporcional', 'inversamente proporcional', 'proporcionalidade'],
    ['funcao-afim', 'Função do primeiro grau', 'funcao afim', 'funcao do primeiro grau', 'funcao linear'],
    ['funcao-quadratica', 'Função do segundo grau', 'funcao quadratica', 'funcao do segundo grau', 'parabola'],
    ['exponenciais-logaritmos', 'Funções exponenciais e logaritmos', 'exponencial', 'logaritmo', 'logaritmica'],
    ['matematica-financeira', 'Matemática financeira', 'juros simples', 'juros compostos', 'taxa de juros', 'montante'],
    ['geometria-plana', 'Geometria plana', 'triangulo', 'quadrilatero', 'poligono', 'circunferencia', 'trapezio'],
    ['geometria-espacial', 'Geometria espacial', 'cilindro', 'esfera', 'prisma', 'piramide', 'cone', 'paralelepipedo'],
    ['geometria-analitica', 'Geometria analítica', 'plano cartesiano', 'coordenadas cartesianas', 'equacao da reta'],
    ['trigonometria', 'Trigonometria', 'seno', 'cosseno', 'tangente', 'trigonometria'],
    ['estatistica', 'Estatística e gráficos', 'media aritmetica', 'mediana', 'desvio padrao', 'frequencia relativa', 'grafico'],
    ['probabilidade', 'Probabilidade', 'probabilidade', 'evento aleatorio'],
    ['combinatoria', 'Análise combinatória', 'permutacao', 'combinatoria', 'combinacoes', 'arranjos'],
    ['progressoes', 'Progressões e sequências', 'progressao aritmetica', 'progressao geometrica', 'sequencia numerica'],
    ['unidades-escalas', 'Unidades, medidas e escalas', 'escala', 'conversao de unidades', 'sistema internacional'],
    ['aritmetica', 'Aritmética e conjuntos numéricos', 'divisibilidade', 'numero primo', 'minimo multiplo comum', 'fracao'],
    ['equacoes-sistemas', 'Equações, inequações e sistemas', 'sistema de equacoes', 'inequacao', 'equacao polinomial'],
  ]),
  subject('historia', 'História', 'HUMANAS', [
    ['antiguidade', 'Antiguidade', 'grecia antiga', 'roma antiga', 'imperio romano', 'mesopotamia'],
    ['idade-media', 'Idade Média', 'feudalismo', 'medieval', 'cruzadas'],
    ['idade-moderna', 'Idade Moderna', 'renascimento', 'reforma protestante', 'absolutismo', 'mercantilismo'],
    ['revolucoes', 'Iluminismo e revoluções', 'iluminismo', 'revolucao francesa', 'revolucao industrial'],
    ['brasil-colonia', 'Brasil Colônia', 'brasil colonial', 'colonizacao portuguesa', 'pacto colonial', 'capitanias'],
    ['brasil-imperio', 'Brasil Império', 'brasil imperio', 'segundo reinado', 'dom pedro', 'periodo regencial'],
    ['primeira-republica', 'Primeira República', 'primeira republica', 'republica velha', 'coronelismo', 'politica dos governadores'],
    ['era-vargas', 'Era Vargas', 'getulio vargas', 'era vargas', 'estado novo', 'trabalhismo'],
    ['ditadura', 'Ditadura militar e redemocratização', 'ditadura militar', 'regime militar', 'ato institucional', 'redemocratizacao'],
    ['brasil-contemporaneo', 'Brasil contemporâneo', 'constituicao de 1988', 'nova republica'],
    ['guerras', 'Guerras mundiais e Guerra Fria', 'guerra mundial', 'guerra fria', 'nazismo', 'fascismo'],
    ['africa-indigenas', 'História africana, indígena e afro-brasileira', 'quilombo', 'escravidao', 'escravizados', 'povos indigenas', 'afro brasileiro'],
    ['america', 'História das Américas', 'revolucao cubana', 'independencia da america', 'revolucao mexicana'],
    ['patrimonio', 'Memória e patrimônio', 'patrimonio historico', 'memoria coletiva', 'fonte historica'],
  ]),
  subject('geografia', 'Geografia', 'HUMANAS', [
    ['cartografia', 'Cartografia e orientação', 'cartografia', 'latitude', 'longitude', 'projecao cartografica'],
    ['clima', 'Clima e vegetação', 'clima', 'climatico', 'bioma', 'vegetacao'],
    ['relevo', 'Relevo, solos e geologia', 'tectonica', 'erosao', 'relevo', 'intemperismo'],
    ['hidrografia', 'Hidrografia e recursos hídricos', 'bacia hidrografica', 'aquifero', 'recursos hidricos'],
    ['populacao', 'População e migrações', 'demografica', 'migracao', 'imigracao', 'taxa de natalidade'],
    ['urbanizacao', 'Urbanização', 'urbanizacao', 'metropole', 'segregacao socioespacial', 'mobilidade urbana'],
    ['agraria', 'Geografia agrária', 'reforma agraria', 'agronegocio', 'estrutura fundiaria', 'agricultura familiar'],
    ['industria', 'Indústria e transportes', 'industrializacao', 'fordismo', 'toyotismo', 'rede de transportes'],
    ['energia', 'Fontes de energia', 'matriz energetica', 'energia renovavel', 'combustiveis fosseis'],
    ['geopolitica', 'Geopolítica e globalização', 'geopolitica', 'globalizacao', 'bloco economico', 'territorio'],
    ['ambiente', 'Questões ambientais', 'desmatamento', 'aquecimento global', 'sustentabilidade', 'impacto ambiental'],
  ]),
  subject('filosofia', 'Filosofia', 'HUMANAS', [
    ['antiga', 'Filosofia antiga', 'socrates', 'platao', 'aristoteles', 'pre socratico'],
    ['medieval', 'Filosofia medieval', 'agostinho', 'tomas de aquino', 'escolastica'],
    ['moderna', 'Filosofia moderna', 'descartes', 'kant', 'hume', 'racionalismo', 'empirismo'],
    ['contemporanea', 'Filosofia contemporânea', 'nietzsche', 'sartre', 'foucault', 'existencialismo'],
    ['etica', 'Ética e moral', 'etica', 'moral', 'imperativo categorico'],
    ['politica', 'Filosofia política', 'contrato social', 'hobbes', 'rousseau', 'maquiavel'],
    ['conhecimento', 'Conhecimento, lógica e ciência', 'epistemologia', 'logica', 'metodo cientifico', 'conhecimento cientifico'],
    ['estetica', 'Estética', 'estetica', 'juizo de gosto'],
  ]),
  subject('sociologia', 'Sociologia', 'HUMANAS', [
    ['classicos', 'Pensadores clássicos', 'durkheim', 'weber', 'marx', 'comte'],
    ['cultura', 'Cultura e identidade', 'etnocentrismo', 'relativismo cultural', 'identidade cultural', 'industria cultural'],
    ['trabalho', 'Trabalho e relações de produção', 'divisao do trabalho', 'alienacao', 'mais valia', 'precarizacao'],
    ['desigualdade', 'Desigualdade e estratificação', 'desigualdade social', 'estratificacao', 'mobilidade social'],
    ['cidadania', 'Estado, cidadania e direitos', 'cidadania', 'direitos humanos', 'democracia'],
    ['movimentos', 'Movimentos sociais', 'movimentos sociais', 'movimento social', 'feminismo', 'movimento negro'],
    ['genero-raca', 'Gênero, raça e diversidade', 'racismo', 'genero', 'discriminacao', 'diversidade'],
    ['comunicacao', 'Comunicação, tecnologia e sociedade', 'meios de comunicacao', 'redes sociais', 'sociedade de consumo'],
  ]),
  subject('biologia', 'Biologia', 'NATUREZA', [
    ['citologia', 'Citologia', 'celula', 'celulas', 'membrana plasmatica', 'organela', 'mitocondria'],
    ['bioquimica', 'Bioquímica', 'proteina', 'enzima', 'carboidrato', 'lipidio'],
    ['metabolismo', 'Metabolismo energético', 'fotossintese', 'respiracao celular', 'fermentacao'],
    ['genetica', 'Genética', 'genetica', 'hereditariedade', 'mendel', 'alelo', 'genotipo', 'dna'],
    ['biotecnologia', 'Biotecnologia', 'transgenico', 'clonagem', 'engenharia genetica', 'dna recombinante'],
    ['evolucao', 'Evolução', 'selecao natural', 'darwin', 'evolucao biologica', 'especiacao'],
    ['ecologia', 'Ecologia', 'cadeia alimentar', 'ecossistema', 'nicho ecologico', 'ciclo biogeoquimico'],
    ['ambiente', 'Desequilíbrios ambientais', 'eutrofizacao', 'biomagnificacao', 'bioacumulacao', 'especie invasora'],
    ['fisiologia', 'Fisiologia humana', 'sistema nervoso', 'hormonio', 'digestao', 'circulacao sanguinea', 'sistema imune'],
    ['saude', 'Saúde e parasitoses', 'vacina', 'dengue', 'malaria', 'esquistossomose', 'parasita'],
    ['botanica', 'Botânica', 'angiosperma', 'gimnosperma', 'xilema', 'floema', 'polinizacao'],
    ['zoologia', 'Zoologia', 'artropode', 'vertebrado', 'invertebrado', 'molusco'],
    ['microbiologia', 'Microbiologia', 'bacteria', 'virus', 'fungo', 'protozoario'],
    ['reproducao', 'Reprodução e embriologia', 'fecundacao', 'embriao', 'gameta', 'meiose'],
  ]),
  subject('quimica', 'Química', 'NATUREZA', [
    ['atomistica', 'Atomística', 'numero atomico', 'modelo atomico', 'isotopo', 'distribuicao eletronica'],
    ['tabela-periodica', 'Tabela periódica', 'tabela periodica', 'eletronegatividade', 'raio atomico', 'energia de ionizacao'],
    ['ligacoes', 'Ligações químicas', 'ligacao ionica', 'ligacao covalente', 'ligacao metalica', 'forca intermolecular'],
    ['misturas', 'Misturas e separação', 'destilacao', 'filtracao', 'decantacao', 'mistura homogenea'],
    ['inorganica', 'Funções inorgânicas', 'acido', 'base', 'oxido', 'neutralizacao'],
    ['estequiometria', 'Estequiometria', 'estequiometria', 'quantidade de materia', 'massa molar', 'mol'],
    ['solucoes', 'Soluções e concentrações', 'solubilidade', 'concentracao', 'diluicao', 'soluto'],
    ['termoquimica', 'Termoquímica', 'entalpia', 'exotermica', 'endotermica', 'calor de combustao'],
    ['cinetica', 'Cinética química', 'energia de ativacao', 'catalisador', 'velocidade da reacao'],
    ['equilibrio', 'Equilíbrio químico e pH', 'equilibrio quimico', 'ph', 'le chatelier', 'constante de equilibrio'],
    ['eletroquimica', 'Eletroquímica', 'pilha', 'eletrolise', 'oxidacao', 'reducao'],
    ['organica', 'Química orgânica', 'hidrocarboneto', 'funcao organica', 'isomeria', 'cadeia carbonica'],
    ['polimeros', 'Polímeros', 'polimero', 'polimerizacao', 'polietileno'],
    ['radioatividade', 'Radioatividade', 'radioatividade', 'meia vida', 'fissao nuclear'],
    ['ambiental', 'Química ambiental', 'chuva acida', 'tratamento de agua', 'ozonio', 'poluente'],
  ]),
  subject('fisica', 'Física', 'NATUREZA', [
    ['cinematica', 'Cinemática', 'velocidade media', 'aceleracao', 'movimento uniforme', 'queda livre'],
    ['dinamica', 'Dinâmica', 'leis de newton', 'forca resultante', 'atrito', 'forca centripeta'],
    ['energia', 'Trabalho, energia e potência', 'energia cinetica', 'energia potencial', 'potencia', 'trabalho mecanico'],
    ['impulso', 'Impulso e quantidade de movimento', 'quantidade de movimento', 'colisao', 'impulso'],
    ['estatica', 'Estática e hidrostática', 'empuxo', 'pressao hidrostatica', 'torque', 'equilibrio estatico'],
    ['gravitacao', 'Gravitação', 'gravitacao', 'kepler', 'orbita'],
    ['termologia', 'Termologia e calorimetria', 'calor especifico', 'calor latente', 'dilatacao termica', 'calorimetria'],
    ['termodinamica', 'Termodinâmica', 'termodinamica', 'maquina termica', 'ciclo de carnot'],
    ['optica', 'Óptica', 'refracao', 'reflexao', 'lente', 'espelho'],
    ['ondas', 'Ondulatória e acústica', 'frequencia', 'comprimento de onda', 'efeito doppler', 'ressonancia'],
    ['eletricidade', 'Eletricidade e circuitos', 'resistencia eletrica', 'corrente eletrica', 'circuito', 'resistor', 'tensao eletrica'],
    ['eletromagnetismo', 'Eletromagnetismo', 'campo magnetico', 'inducao eletromagnetica', 'faraday'],
    ['moderna', 'Física moderna', 'efeito fotoeletrico', 'foton', 'relatividade'],
  ]),
  subject('portugues', 'Língua Portuguesa', 'LINGUAGENS', [
    ['interpretacao', 'Interpretação de textos', 'efeito de sentido', 'sentido do texto', 'inferir', 'compreensao do texto'],
    ['generos', 'Gêneros e tipos textuais', 'genero textual', 'genero discursivo', 'tipologia textual'],
    ['variacao', 'Variação linguística', 'variacao linguistica', 'variedade linguistica', 'preconceito linguistico'],
    ['funcoes', 'Funções da linguagem', 'funcao da linguagem', 'funcao poetica', 'funcao conativa', 'funcao referencial'],
    ['figuras', 'Figuras de linguagem', 'metafora', 'metonimia', 'ironia', 'hiperbole', 'figura de linguagem'],
    ['coesao', 'Coesão e coerência', 'coesao', 'coerencia', 'conectivo', 'referenciacao'],
    ['argumentacao', 'Argumentação e persuasão', 'estrategia argumentativa', 'argumentacao', 'persuasao'],
    ['gramatica', 'Gramática em contexto', 'concordancia', 'regencia', 'pontuacao', 'pronome', 'sintaxe'],
    ['linguagem-digital', 'Linguagem, mídia e tecnologia', 'hipertexto', 'linguagem digital', 'multimodal', 'rede social'],
  ]),
  subject('literatura', 'Literatura', 'LINGUAGENS', [
    ['colonial', 'Literatura colonial', 'quinhentismo', 'barroco', 'arcadismo', 'gregorio de matos'],
    ['romantismo', 'Romantismo', 'romantismo', 'jose de alencar', 'goncalves dias', 'castro alves'],
    ['realismo', 'Realismo e Naturalismo', 'machado de assis', 'realismo', 'naturalismo', 'aluisio azevedo'],
    ['parnasianismo-simbolismo', 'Parnasianismo e Simbolismo', 'parnasianismo', 'simbolismo', 'cruz e sousa', 'olavo bilac'],
    ['pre-modernismo', 'Pré-Modernismo', 'pre modernismo', 'lima barreto', 'euclides da cunha'],
    ['modernismo', 'Modernismo', 'modernismo', 'semana de arte moderna', 'oswald de andrade', 'mario de andrade'],
    ['contemporanea', 'Literatura contemporânea', 'clarice lispector', 'conceicao evaristo', 'literatura contemporanea'],
    ['teoria', 'Gêneros e análise literária', 'eu lirico', 'narrador', 'verso', 'genero literario'],
  ]),
  subject('artes', 'Artes', 'LINGUAGENS', [
    ['visuais', 'Artes visuais', 'pintura', 'escultura', 'fotografia', 'instalacao artistica'],
    ['vanguardas', 'Vanguardas e arte moderna', 'cubismo', 'surrealismo', 'dadaismo', 'expressionismo'],
    ['brasileira', 'Arte brasileira', 'tarsila do amaral', 'portinari', 'tropicalismo', 'arte brasileira'],
    ['musica', 'Música', 'musica', 'cancao', 'ritmo musical'],
    ['cenicas', 'Teatro e dança', 'teatro', 'danca', 'performance'],
    ['patrimonio', 'Patrimônio e cultura popular', 'patrimonio imaterial', 'cultura popular', 'manifestacao cultural'],
  ]),
  subject('educacao-fisica', 'Educação Física', 'LINGUAGENS', [
    ['corpo', 'Corpo, saúde e qualidade de vida', 'atividade fisica', 'sedentarismo', 'imagem corporal'],
    ['esportes', 'Esportes e práticas corporais', 'esporte', 'pratica corporal', 'ginastica', 'luta'],
    ['cultura', 'Cultura corporal e inclusão', 'cultura corporal', 'paralimpiada', 'capoeira', 'jogos populares'],
  ]),
  subject('ingles', 'Inglês', 'LINGUAGENS', [
    ['leitura', 'Leitura e interpretação em inglês'], ['generos', 'Gêneros textuais em inglês'],
    ['vocabulario', 'Vocabulário em contexto'], ['cultura', 'Cultura e diversidade linguística'],
  ]),
  subject('espanhol', 'Espanhol', 'LINGUAGENS', [
    ['leitura', 'Leitura e interpretação em espanhol'], ['generos', 'Gêneros textuais em espanhol'],
    ['vocabulario', 'Vocabulário em contexto'], ['cultura', 'Cultura e diversidade linguística'],
  ]),
];
export const topics = subjects.flatMap(s => s.topics.map(t => ({ ...t, subjectId: s.id, area: s.area })));
export const subjectSchema = z.string().refine(id => subjects.some(s => s.id === id), 'Disciplina desconhecida.');
export const topicIdsSchema = z.array(z.string().refine(id => topics.some(t => t.id === id), 'Conteúdo desconhecido.')).max(12)
  .refine(ids => new Set(ids).size === ids.length, 'Conteúdos repetidos.');
export function validTopicSubject(input: { subject?: string; topics?: string[] }) {
  return !input.subject || !input.topics?.some(id => !id.startsWith(`${input.subject}.`));
}
export function publicTaxonomy() {
  return subjects.map(s => ({ ...s, topics: s.topics.map(t => ({ id: t.id, name: t.name })) }));
}
