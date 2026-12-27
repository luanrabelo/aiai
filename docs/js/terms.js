import { tr } from "./i18n.js";

// Vocabulário da IUCN, em português como no resto do código; tr() leva aos outros idiomas. As fichas do SALVE usam a mesma numeração de ameaças.

const THREAT_GROUPS = {
  1: "Urbanização", 2: "Agropecuária", 3: "Energia e mineração", 4: "Transportes e linhas de transmissão", 5: "Uso de recursos biológicos",
  "5_1": "Caça e captura", "5_2": "Coleta de plantas", "5_3": "Extração de madeira", "5_4": "Pesca",
  6: "Perturbação humana", 7: "Fogo, represas e outras mudanças no ambiente", 8: "Espécies invasoras e doenças", 9: "Poluição", 10: "Eventos geológicos", 11: "Mudanças climáticas", 12: "Outras",
};
const THREATS = {
  "1_1": "Áreas urbanas e habitação", "1_2": "Áreas comerciais e industriais", "1_3": "Turismo e lazer",
  "2_1": "Lavouras", "2_2": "Silvicultura", "2_3": "Pecuária", "2_4": "Aquicultura",
  "3_1": "Petróleo e gás", "3_2": "Mineração", "3_3": "Energia renovável",
  "4_1": "Estradas e ferrovias", "4_2": "Linhas de transmissão e serviços", "4_3": "Navegação", "4_4": "Rotas de voo",
  "5_1": "Caça e captura", "5_1_1": "Caça e captura intencional", "5_1_2": "Caça e captura não intencional", "5_1_3": "Perseguição e controle", "5_2": "Coleta de plantas", "5_3": "Extração de madeira", "5_4": "Pesca",
  "6_1": "Atividades recreativas", "6_2": "Conflitos armados", "6_3": "Trabalho e outras atividades",
  "7_1": "Fogo e supressão do fogo", "7_1_1": "Aumento da frequência ou intensidade do fogo", "7_2": "Represas e uso da água", "7_2_10": "Grandes represas", "7_3": "Outras modificações do ecossistema",
  "8_1": "Espécies exóticas invasoras", "8_2": "Espécies nativas problemáticas", "8_3": "Material genético introduzido", "8_4": "Espécies problemáticas de origem desconhecida", "8_5": "Doenças virais ou por príons", "8_6": "Doenças de causa desconhecida",
  "9_1": "Esgoto e águas urbanas", "9_2": "Efluentes industriais e militares", "9_2_1": "Derramamento de óleo", "9_3": "Efluentes agrícolas e florestais", "9_3_3": "Herbicidas e pesticidas", "9_4": "Lixo e resíduos sólidos", "9_5": "Poluentes do ar", "9_6": "Excesso de energia (luz, ruído, calor)", "9_6_1": "Poluição luminosa",
  "11_1": "Deslocamento e alteração do hábitat", "11_2": "Secas", "11_3": "Temperaturas extremas", "11_4": "Tempestades e enchentes", "11_5": "Outros impactos do clima",
};
const ACTION_GROUPS = { 1: "Proteção de áreas e hábitats", 2: "Manejo de áreas", 3: "Manejo da espécie", 4: "Educação e conscientização", 5: "Leis e políticas", 6: "Incentivos econômicos" };
const ACTIONS = {
  "1_1": "Proteção de áreas", "1_2": "Proteção de recursos e hábitats", "2_1": "Manejo de áreas", "2_2": "Controle de espécies invasoras ou problemáticas", "2_3": "Restauração de hábitats e processos naturais",
  "3_1": "Manejo da espécie", "3_1_1": "Manejo da caça e da coleta", "3_1_2": "Manejo do comércio", "3_1_3": "Controle do crescimento populacional", "3_2": "Recuperação da espécie", "3_3": "Reintrodução", "3_4": "Conservação ex situ", "3_4_1": "Reprodução em cativeiro",
  "4_1": "Educação formal", "4_2": "Capacitação", "4_3": "Conscientização e comunicação", "5_1": "Legislação", "5_1_1": "Legislação internacional", "5_1_2": "Legislação nacional", "5_2": "Políticas e regulamentos", "5_3": "Normas do setor privado", "5_4": "Fiscalização", "5_4_1": "Fiscalização internacional", "5_4_2": "Fiscalização nacional",
  "6_1": "Alternativas de renda", "6_2": "Substituição de produtos", "6_3": "Forças de mercado", "6_4": "Pagamento por conservação", "6_5": "Valores não monetários",
};
const STRESSES = {
  "1_1": "Conversão do ecossistema", "1_2": "Degradação do ecossistema", "1_3": "Efeitos indiretos no ecossistema", "2_1": "Mortalidade", "2_2": "Perturbação da espécie", "2_3": "Efeitos indiretos na espécie",
  "2_3_1": "Hibridação", "2_3_2": "Competição", "2_3_7": "Redução do sucesso reprodutivo",
};
const RESEARCH = {
  "1_1": "Taxonomia", "1_2": "Tamanho, distribuição e tendência da população", "1_3": "História de vida e ecologia", "1_4": "Coleta, uso e subsistência", "1_5": "Ameaças", "1_6": "Ações de conservação",
  "2_1": "Plano de ação ou recuperação", "2_2": "Plano de manejo de área", "2_3": "Plano de manejo de coleta e comércio", "3_1": "Monitoramento da população", "3_2": "Monitoramento da coleta", "3_3": "Monitoramento do comércio", "3_4": "Monitoramento do hábitat",
};
const USES = {
  1: "Alimentação humana", 2: "Alimentação animal", 3: "Medicina humana ou veterinária", 4: "Venenos", 5: "Produtos químicos", 6: "Outros produtos químicos", 7: "Combustíveis", 8: "Fibras", 9: "Construção",
  10: "Vestuário e acessórios", 11: "Outros utensílios", 12: "Artesanato e joias", 13: "Animais de estimação e ornamentais", 14: "Pesquisa", 15: "Caça esportiva e coleta de espécimes", 16: "Produção ex situ", 17: "Outros", 18: "Desconhecido",
};
const HABITATS = {
  1: "Floresta", "1_1": "Floresta boreal", "1_2": "Floresta subártica", "1_3": "Floresta subantártica", "1_4": "Floresta temperada", "1_5": "Floresta tropical ou subtropical seca", "1_6": "Floresta tropical ou subtropical úmida de baixada", "1_7": "Manguezal", "1_8": "Floresta tropical ou subtropical inundável", "1_9": "Floresta tropical ou subtropical úmida montana",
  2: "Savana", "2_1": "Savana seca", "2_2": "Savana úmida",
  3: "Vegetação arbustiva", "3_4": "Arbustal temperado", "3_5": "Arbustal tropical ou subtropical seco", "3_6": "Arbustal tropical ou subtropical úmido", "3_7": "Arbustal tropical ou subtropical de altitude", "3_8": "Arbustal mediterrâneo",
  4: "Campo", "4_1": "Tundra", "4_4": "Campo temperado", "4_5": "Campo tropical ou subtropical seco", "4_6": "Campo tropical ou subtropical inundável", "4_7": "Campo tropical ou subtropical de altitude",
  5: "Áreas úmidas continentais", "5_1": "Rios e riachos permanentes", "5_2": "Rios e riachos temporários", "5_3": "Áreas úmidas arbustivas", "5_4": "Brejos, pântanos e turfeiras", "5_5": "Lagos de água doce permanentes", "5_6": "Lagos de água doce temporários", "5_7": "Brejos e poças de água doce permanentes", "5_8": "Brejos e poças de água doce temporários", "5_9": "Nascentes e oásis", "5_13": "Deltas interiores permanentes",
  6: "Áreas rochosas", 7: "Cavernas", 8: "Deserto", 9: "Marinho nerítico", "9_10": "Estuários", 10: "Marinho oceânico", 11: "Fundo oceânico", 12: "Entremarés", "12_1": "Costão rochoso", "12_2": "Praias e bancos de areia", "12_4": "Planícies de lama e sal", "12_5": "Marismas",
  13: "Costeiro", "13_1": "Falésias e ilhas rochosas", "13_3": "Dunas costeiras", "13_4": "Lagoas costeiras salobras ou salgadas", "13_5": "Lagos costeiros de água doce",
  14: "Áreas alteradas terrestres", "14_1": "Lavouras", "14_2": "Pastagens", "14_3": "Plantações", "14_4": "Jardins rurais", "14_5": "Áreas urbanas", "14_6": "Floresta muito degradada",
  15: "Áreas alteradas aquáticas", "15_1": "Reservatórios", "15_2": "Açudes e tanques", "15_3": "Tanques de aquicultura", "15_4": "Salinas", "15_5": "Escavações", "15_6": "Estações de tratamento de esgoto", "15_7": "Áreas irrigadas", "15_8": "Lavouras inundadas", "15_9": "Canais e valas",
  16: "Vegetação introduzida", 17: "Outros", 18: "Desconhecido",
};
const REALMS = { 0: "Afrotropical", 1: "Antártico", 2: "Australasiano", 3: "Indomalaio", 4: "Neártico", 5: "Neotropical", 6: "Oceaniano", 7: "Paleártico" };
const SYSTEMS = { 0: "Terrestre", 1: "Água doce", 2: "Marinho" };
const IN_PLACE = {
  "Action Recovery Plan": "Plano de ação", "Systematic monitoring scheme": "Monitoramento", "Conservation sites identified": "Áreas de conservação identificadas", "Occurs in at least one protected area": "Ocorre em área protegida",
  "Area based regional management plan": "Plano de manejo regional", "Invasive species control or prevention": "Controle de invasoras", "Harvest management plan": "Plano de manejo da caça",
  "Successfully reintroduced or introduced benignly": "Reintrodução", "Subject to ex-situ conservation": "Conservação ex situ", "Subject to recent education and awareness programmes": "Educação ambiental",
  "Included in international legislation": "Legislação internacional", "Subject to any international management / trade controls": "Controle do comércio internacional",
};
const TABLES = { threats: { ...THREAT_GROUPS, ...THREATS }, actions: { ...ACTION_GROUPS, ...ACTIONS }, stresses: STRESSES, researches: RESEARCH, uses: USES, habitats: HABITATS, realms: REALMS, systems: SYSTEMS };

/** Termo pelo código, subindo de nível até achar; sem tradução, o original. */
export function term(kind, item) {
  if (typeof item === "string") return item; // proxy antigo: só o texto em inglês
  for (let c = String(item.code ?? ""); c; c = c.includes("_") ? c.slice(0, c.lastIndexOf("_")) : "") if (TABLES[kind][c]) return tr(TABLES[kind][c]);
  return item.name;
}
export const terms = (kind, list) => [...new Set((list || []).map((x) => term(kind, x)).filter(Boolean))];
export const inPlace = (name) => tr(IN_PLACE[name] || name);

/** Grupo de ameaça para as listas e filtros. Aceita "5_1_1" (IUCN) e "5.1.1" (SALVE). */
export function threatGroup(code) {
  const [a, b] = String(code).split(/[._]/);
  return THREAT_GROUPS[`${a}_${b}`] || THREAT_GROUPS[a];
}

const VALUES = {
  Yes: "Sim", No: "Não", Unknown: "Desconhecido", Ongoing: "em curso", Future: "futura", Unset: "",
  "Past, Likely to Return": "passada, pode voltar", "Past, Unlikely to Return": "passada, não deve voltar", "Only in the past and unlikely to return": "passada, não deve voltar",
  "Not a Migrant": "Não migratória", "Full Migrant": "Migratória", "Altitudinal Migrant": "Migratória altitudinal", Nomadic: "Nômade",
};
export const value = (v) => (v in VALUES ? tr(VALUES[v]) : v);
/** "Low Impact: 4" -> "impacto baixo" */
export const impact = (score) => {
  const m = /^(High|Medium|Low|No\/Negligible|Past)/.exec(score || "");
  return m ? tr({ High: "impacto alto", Medium: "impacto médio", Low: "impacto baixo", "No/Negligible": "impacto desprezível", Past: "impacto passado" }[m[1]]) : "";
};
