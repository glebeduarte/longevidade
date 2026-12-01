// Check-in semanal do programa de Obesidade (esboço da Dra. Bartira, v1.0, seção 8).
// Núcleo fixo em todo check-in; módulos A (sono e energia, comer e emoções) e B (conquista e dificuldade) alternam.

type SN = 'sim' | 'nao'
export type CheckinObesidade = {
  versao?: 'obesidade-1'; modulo?: 'A' | 'B'
  alertas: string[]
  fome: { fome?: number; saciedade?: number; impediu?: SN }
  alimentar: { controle?: SN; episodios?: number | null; situacao?: string; compensacao?: SN }
  medicacao?: { uso?: 'sim' | 'parcial' | 'nao'; motivo?: string; efeitos?: string[]; intensidade?: 'leve' | 'moderada' | 'forte'; atrapalhou?: SN }
  movimento: { aerobico?: number; minutos?: number | null; forca?: number; limitou?: SN }
  humor: { estado?: 'bem' | 'oscilante' | 'mal'; conversar?: SN }
  sono?: { horas?: number | null; qualidade?: number; energia?: number }
  emocional?: { dias?: '0' | '1-2' | '3-4' | '5-7'; gatilho?: string }
  conquista?: { conquista?: string; dificuldade?: string; mudanca?: string }
  peso?: number | null
  contato: { precisa?: SN; motivo?: string }
  preenchido_por?: 'paciente' | 'familiar'; ajudante?: string
  reacao?: boolean; reacao_texto?: string
}

export const vazioObesidade = (): CheckinObesidade => ({
  alertas: [], fome: {}, alimentar: {}, movimento: {}, humor: {}, contato: {}, sono: {}, emocional: {}, conquista: {}, medicacao: {}, preenchido_por: 'paciente',
})

export const ALERTAS_OBESIDADE = [
  'Dor forte na barriga que não passa',
  'Vômitos que não param ou não consigo beber líquidos',
  'Tontura forte ou urina muito pouca',
  'Dor no peito ou falta de ar de repente ou em repouso',
  'Desmaio',
  'Se uso insulina ou remédio que baixa o açúcar: tremor, suor frio, confusão ou fraqueza súbita',
]

export const EFEITOS = ['Náusea', 'Vômitos', 'Diarreia', 'Intestino preso', 'Dor na barriga', 'Outro']

export const MODULO_A = { emocional: 'Em quantos dias percebeu que comeu por ansiedade, tristeza, estresse ou tédio?' }

export function faltandoObesidade(a: CheckinObesidade, remedio: boolean, modulo: 'A' | 'B') {
  const f: string[] = []
  if (a.fome.fome == null || a.fome.saciedade == null) f.push('fome e saciedade')
  if (!a.alimentar.controle || !a.alimentar.compensacao) f.push('jeito de comer')
  if (remedio && !a.medicacao?.uso) f.push('remédio')
  if (a.movimento.aerobico == null || a.movimento.forca == null) f.push('movimento')
  if (!a.humor.estado) f.push('como se sentiu')
  if (modulo === 'A' && (a.sono?.qualidade == null || !a.emocional?.dias)) f.push('sono e emoções')
  if (!a.contato.precisa) f.push('contato')
  return f
}

const SIMNAO = (v?: string) => v === 'sim' ? 'Sim' : v === 'nao' ? 'Não' : null
/** Linhas legíveis para o painel. */
export function linhasObesidade(a: CheckinObesidade): Array<[string, string]> {
  const l: Array<[string, string | null | undefined]> = [
    ['Sinais de alerta', a.alertas?.length ? a.alertas.join('; ') : null],
    ['Fome', a.fome?.fome != null ? `${a.fome.fome} de 10` : null],
    ['Satisfação após refeições', a.fome?.saciedade != null ? `${a.fome.saciedade} de 10` : null],
    ['Falta de fome impediu comer', SIMNAO(a.fome?.impediu)],
    ['Perda de controle', a.alimentar?.controle === 'sim' ? `Sim${a.alimentar.episodios ? `, ${a.alimentar.episodios} vez(es)` : ''}${a.alimentar.situacao ? `: ${a.alimentar.situacao}` : ''}` : SIMNAO(a.alimentar?.controle)],
    ['Compensação', SIMNAO(a.alimentar?.compensacao)],
    ['Remédio', a.medicacao?.uso ? `${{ sim: 'Usou como combinado', parcial: 'Usou em parte', nao: 'Não usou' }[a.medicacao.uso]}${a.medicacao.motivo ? ` (${a.medicacao.motivo})` : ''}` : null],
    ['Efeitos', a.medicacao?.efeitos?.length ? `${a.medicacao.efeitos.join(', ')}${a.medicacao.intensidade ? `, ${a.medicacao.intensidade}` : ''}${a.medicacao.atrapalhou === 'sim' ? ', atrapalhou comer ou beber' : ''}` : null],
    ['Atividade aeróbica', a.movimento?.aerobico != null ? `${a.movimento.aerobico} dia(s)${a.movimento.minutos ? `, ${a.movimento.minutos} min` : ''}` : null],
    ['Força', a.movimento?.forca != null ? `${a.movimento.forca} dia(s)` : null],
    ['Dor ou falta de ar limitou', SIMNAO(a.movimento?.limitou)],
    ['Humor', a.humor?.estado ? { bem: 'Bem', oscilante: 'Oscilando', mal: 'Mal' }[a.humor.estado] + (a.humor.conversar === 'sim' ? ', quer conversar' : '') : null],
    ['Sono', a.sono?.horas != null || a.sono?.qualidade != null ? `${a.sono?.horas ?? '?'} h, qualidade ${a.sono?.qualidade ?? '?'} de 10, energia ${a.sono?.energia ?? '?'} de 10` : null],
    ['Comer e emoções', a.emocional?.dias ? `${a.emocional.dias === '0' ? 'Nenhum dia' : `${a.emocional.dias} dias`}${a.emocional.gatilho ? `: ${a.emocional.gatilho}` : ''}` : null],
    ['Conquista', a.conquista?.conquista], ['Dificuldade', a.conquista?.dificuldade], ['Mudança a priorizar', a.conquista?.mudanca],
    ['Peso', a.peso ? `${a.peso} kg` : null],
    ['Pediu contato', a.contato?.precisa === 'sim' ? `Sim${a.contato.motivo ? `: ${a.contato.motivo}` : ''}` : SIMNAO(a.contato?.precisa)],
    ['Preenchido por', a.preenchido_por === 'familiar' ? `Familiar ou cuidador${a.ajudante ? ` (${a.ajudante})` : ''}` : null],
  ]
  return l.filter((x): x is [string, string] => !!x[1])
}
