/** Programa Diabetes: perfil, classes de medicação e matriz de parâmetros por consulta. */

export type TipoDiabetes = 'dm1' | 'dm2' | 'outro'
export type Perfil = 'S' | 'C'
export type Esquema = 'basal_bolus' | 'basal' | 'secretagogo' | 'sem_hipoglicemiante'
export type Categoria = 'baixo' | 'intermediario' | 'alto' | 'muito_alto'

export type PerfilDiabetes = {
  id: string; patient_id: string; tipo: TipoDiabetes; ano_diagnostico: number | null; perfil: Perfil; sensor_modelo: string | null
  esquema: Esquema; categoria_risco: Categoria | null; meta_flexivel: boolean; contagem_carboidratos: boolean
  relacao_ic: string | null; fator_sensibilidade: string | null; motivo: string | null; created_at: string
  profiles?: { full_name: string } | null
}

export const TIPO: Record<TipoDiabetes, string> = { dm1: 'Tipo 1', dm2: 'Tipo 2', outro: 'Outro tipo' }
export const PERFIL: Record<Perfil, [string, string]> = {
  S: ['Perfil S · sensor', 'Usa sensor contínuo e envia o relatório (AGP) antes de cada consulta.'],
  C: ['Perfil C · glicemia capilar', 'Registra as glicemias no app, na frequência do esquema de tratamento.'],
}
/** Esquema de tratamento: define a rotina mínima de glicemia capilar e os lembretes. */
export const ESQUEMA: Record<Esquema, [string, string]> = {
  basal_bolus: ['Insulina basal-bolus ou bomba', '4 a 6 glicemias por dia, antes das refeições e ao deitar'],
  basal: ['Insulina basal isolada', 'Jejum todos os dias; perfil de 6 pontos em 3 dias antes da consulta'],
  secretagogo: ['Sulfonilureia ou glinida', '3 vezes por semana em horários alternados; perfil de 6 pontos em 3 dias antes da consulta'],
  sem_hipoglicemiante: ['Sem medicação que cause hipoglicemia', '1 perfil por semana nos 3 primeiros meses; perfil de 6 pontos em 2 dias antes da consulta'],
}
export const CATEGORIA: Record<Categoria, string> = {
  baixo: 'Baixo', intermediario: 'Intermediário', alto: 'Alto', muito_alto: 'Muito alto',
}

export type Classe =
  | 'metformina' | 'sulfonilureia' | 'glinida' | 'isglt2' | 'idpp4' | 'glp1' | 'tirzepatida' | 'pioglitazona' | 'acarbose'
  | 'insulina_basal' | 'insulina_prandial' | 'insulina_premisturada' | 'bomba_insulina' | 'estatina' | 'anti_hipertensivo' | 'antiagregante' | 'outra'

export const CLASSE: Record<Classe, string> = {
  metformina: 'Metformina', sulfonilureia: 'Sulfonilureia', glinida: 'Glinida', isglt2: 'iSGLT2', idpp4: 'iDPP-4',
  glp1: 'Agonista de GLP-1', tirzepatida: 'Tirzepatida', pioglitazona: 'Pioglitazona', acarbose: 'Acarbose',
  insulina_basal: 'Insulina basal', insulina_prandial: 'Insulina rápida ou ultrarrápida', insulina_premisturada: 'Insulina pré-misturada',
  bomba_insulina: 'Bomba de insulina', estatina: 'Estatina', anti_hipertensivo: 'Anti-hipertensivo', antiagregante: 'Antiagregante', outra: 'Outra',
}
export const INSULINAS: Classe[] = ['insulina_basal', 'insulina_prandial', 'insulina_premisturada', 'bomba_insulina']

const PADROES: Array<[Classe, RegExp]> = [
  ['tirzepatida', /tirzepatida|mounjaro|zepbound/i],
  ['glp1', /semaglutida|liraglutida|dulaglutida|exenatida|lixisenatida|ozempic|wegovy|rybelsus|saxenda|victoza|trulicity/i],
  ['metformina', /metformina|glifage|glucoformin/i],
  ['sulfonilureia', /gliclazida|glibenclamida|glimepirida|glipizida|diamicron|amaryl|daonil/i],
  ['glinida', /repaglinida|nateglinida|novonorm|starlix/i],
  ['isglt2', /dapagliflozina|empagliflozina|canagliflozina|forxiga|jardiance|invokana/i],
  ['idpp4', /sitagliptina|vildagliptina|linagliptina|saxagliptina|alogliptina|januvia|galvus|trayenta/i],
  ['pioglitazona', /pioglitazona/i],
  ['acarbose', /acarbose/i],
  ['insulina_premisturada', /70\/30|75\/25|mix|pr[eé]-?misturada/i],
  ['insulina_basal', /glargina|degludeca|detemir|nph|lantus|toujeo|tresiba|basaglar|levemir/i],
  ['insulina_prandial', /lispro|asparte|glulisina|insulina regular|humalog|novorapid|fiasp|apidra|lyumjev/i],
  ['estatina', /rosuvastatina|atorvastatina|sinvastatina|pitavastatina|pravastatina/i],
  ['antiagregante', /aas\b|[aá]cido acetilsalic|clopidogrel/i],
  ['anti_hipertensivo', /losartana|valsartana|olmesartana|telmisartana|candesartana|enalapril|ramipril|captopril|anlodipino|hidroclorotiazida|clortalidona|indapamida|espironolactona/i],
]
/** Classe sugerida pelo nome. A médica confirma. */
export function classeSugerida(nome: string): Classe | '' {
  for (const [c, r] of PADROES) if (r.test(nome)) return c
  return ''
}
/** Esquema sugerido pelas classes em uso. */
export function esquemaSugerido(classes: Array<string | null>): Esquema {
  if (classes.some(c => c === 'insulina_prandial' || c === 'bomba_insulina' || c === 'insulina_premisturada')) return 'basal_bolus'
  if (classes.includes('insulina_basal')) return 'basal'
  if (classes.some(c => c === 'sulfonilureia' || c === 'glinida')) return 'secretagogo'
  return 'sem_hipoglicemiante'
}

export type ColunaMatriz = 'D0' | 'D15' | 'D30' | 'M3' | 'M6' | 'M9' | 'M12'
export type ItemMatriz = { codigo: string; grupo: string; rotulo: string; ordem: number; nivel: 'obr' | 'ind'; indicadores: string[]; nota: string | null }
export type Registro = { codigo: string; situacao: 'feito' | 'justificado'; justificativa: string | null; at?: string }

export const GRUPO_MATRIZ: Record<string, string> = {
  clinico: 'Clínico e composição corporal', glicemico: 'Controle glicêmico e tratamento', laboratorio: 'Exames laboratoriais',
  complicacoes: 'Complicações e exames complementares', questionarios: 'Questionários',
}
export const COLUNA: Record<ColunaMatriz, string> = { D0: 'Dia 0', D15: 'Dia 15', D30: 'Dia 30', M3: 'Mês 3', M6: 'Mês 6', M9: 'Mês 9', M12: 'Mês 12' }

/** Janela da consulta: "dia 15 (12 a 18)". */
export function textoJanela(alvo: string, janela: number | null) {
  if (!janela) return null
  const f = (n: number) => { const d = new Date(`${alvo}T12:00:00`); d.setDate(d.getDate() + n); return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) }
  return `entre ${f(-janela)} e ${f(janela)}`
}
