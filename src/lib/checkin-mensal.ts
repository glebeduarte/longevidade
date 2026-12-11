// Check-in mensal do programa de Obesidade (roteiro do programa, 11/12/2026). Próprio do programa, não é escala validada.
// As perguntas 13 e 14 são o PHQ-2 (os dois primeiros itens do PHQ-9, mesmo texto e mesmas opções).

export type Intensidade = 'leve' | 'moderado' | 'intenso'
export type CheckinMensal = {
  versao?: 'obesidade-mensal-1'
  peso?: string; cintura?: string; cintura_nao_medi?: boolean
  fome?: number
  satisfeito?: 'sempre' | 'maioria' | 'raramente'
  medicamento?: 'todas' | 'esqueci_1_2' | 'esqueci_varias' | 'parei' | 'nao_uso'
  medicamento_motivo?: string; medicamento_outro?: string
  sintomas: Record<string, Intensidade>; sem_sintomas?: boolean
  refeicoes?: '1-2' | '3' | '4+'
  proteina?: 'sempre' | 'as_vezes' | 'raramente'
  agua?: 'menos_1' | '1_2' | 'mais_2'
  musculacao_dias?: number | null; aerobico_min?: number | null
  sono_horas?: number | null; ronco?: boolean
  compulsao?: 'nao' | 'mensal' | 'semanal'
  phq2_1?: number; phq2_2?: number
  contar?: string
}

export const vazioMensal = (): CheckinMensal => ({ sintomas: {} })

export const SINTOMAS = ['Náusea', 'Vômitos', 'Intestino preso', 'Diarreia', 'Azia ou refluxo', 'Dor abdominal', 'Tontura ou fraqueza', 'Queda de cabelo']
export const FREQ_PHQ: Array<[number, string]> = [[0, 'Nenhuma vez'], [1, 'Vários dias'], [2, 'Mais da metade dos dias'], [3, 'Quase todos os dias']]

const R = {
  satisfeito: { sempre: 'Sempre', maioria: 'Na maioria das vezes', raramente: 'Raramente' },
  medicamento: { todas: 'Sim, todas as doses', esqueci_1_2: 'Esqueci 1 ou 2 doses', esqueci_varias: 'Esqueci várias doses', parei: 'Parei de usar', nao_uso: 'Não uso medicamento' },
  refeicoes: { '1-2': '1 a 2', '3': '3', '4+': '4 ou mais' },
  proteina: { sempre: 'Sempre', as_vezes: 'Às vezes', raramente: 'Raramente' },
  agua: { menos_1: 'Menos de 1 litro', '1_2': '1 a 2 litros', mais_2: 'Mais de 2 litros' },
  compulsao: { nao: 'Não', mensal: '1 a 3 vezes no mês', semanal: '1 vez por semana ou mais' },
} as const
export const ROTULOS = R

/** Linhas legíveis para o painel, na ordem do questionário. */
export function linhasMensal(a: CheckinMensal): Array<[string, string]> {
  const sint = Object.entries(a.sintomas ?? {}).map(([s, i]) => `${s} (${i})`).join(', ')
  const phq2 = (a.phq2_1 ?? 0) + (a.phq2_2 ?? 0)
  const l: Array<[string, string | null | undefined]> = [
    ['Peso', a.peso ? `${a.peso} kg` : null],
    ['Cintura', a.cintura ? `${a.cintura} cm` : a.cintura_nao_medi ? 'Não mediu' : null],
    ['Fome (4 semanas)', a.fome != null ? `${a.fome} de 10` : null],
    ['Satisfação após refeições', a.satisfeito ? R.satisfeito[a.satisfeito] : null],
    ['Medicamento', a.medicamento ? R.medicamento[a.medicamento] + (a.medicamento_motivo ? ` · motivo: ${a.medicamento_motivo}${a.medicamento_outro ? ` (${a.medicamento_outro})` : ''}` : '') : null],
    ['Sintomas no mês', sint || (a.sem_sintomas ? 'Nenhum' : null)],
    ['Refeições por dia', a.refeicoes ? R.refeicoes[a.refeicoes] : null],
    ['Proteína nas refeições', a.proteina ? R.proteina[a.proteina] : null],
    ['Água por dia', a.agua ? R.agua[a.agua] : null],
    ['Atividade física', a.musculacao_dias != null || a.aerobico_min != null ? `musculação ${a.musculacao_dias ?? 0} dia(s) · aeróbico ${a.aerobico_min ?? 0} min` : null],
    ['Sono', a.sono_horas != null ? `${a.sono_horas} h por noite${a.ronco ? ' · ronco ou acorda cansado(a)' : ''}` : a.ronco ? 'Ronco ou acorda cansado(a)' : null],
    ['Compulsão no mês', a.compulsao ? R.compulsao[a.compulsao] : null],
    ['PHQ-2', a.phq2_1 != null && a.phq2_2 != null ? `${phq2} (interesse ${a.phq2_1}, humor ${a.phq2_2})${phq2 >= 3 ? ' · sugere PHQ-9 e GAD-7' : ''}` : null],
    ['Recado para a médica', a.contar],
  ]
  return l.filter((x): x is [string, string] => !!x[1])
}

/** Pontos para a próxima revisão: parou o medicamento, sintoma moderado, peso maior que no mês anterior por 2 meses seguidos. */
export function paraRevisao(a: CheckinMensal, anteriores: CheckinMensal[]) {
  const r: string[] = []
  if (a.medicamento === 'parei') r.push('Parou o medicamento')
  const mod = Object.entries(a.sintomas ?? {}).filter(([, i]) => i === 'moderado').map(([s]) => s)
  if (mod.length) r.push(`Sintoma moderado: ${mod.join(', ')}`)
  const pesos = [a, ...anteriores].map(x => Number(x.peso)).filter(n => n > 0)
  if (pesos.length >= 3 && pesos[0] > pesos[1] && pesos[1] > pesos[2]) r.push('Peso maior que no mês anterior por 2 meses seguidos')
  return r
}
