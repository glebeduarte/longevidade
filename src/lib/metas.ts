// Metas compartilhadas (esboço da Dra. Bartira, seção 7): de uma a três ativas, com as palavras da paciente,
// no formato "o quê, quando e onde". Sem pontuação e sem destaque para dias não realizados.

export type Meta = {
  id: string; patient_id: string; enrollment_id: string | null; descricao: string
  pilar: 'alimentacao' | 'comportamento' | 'movimento' | 'sono' | 'emocional' | 'rotina'
  dias: number[]; valor_inicial: string | null; alvo: string | null; unidade: string | null; prazo: string | null
  responsavel: string | null; barreiras: string | null; apoio: string | null; revisao: string | null
  status: 'ativa' | 'pausada' | 'concluida' | 'substituida'; created_at: string; updated_at: string
}
export type Marcacao = { goal_id: string; day: string }

export const PILARES: Record<Meta['pilar'], string> = {
  alimentacao: 'Alimentação', comportamento: 'Comportamento alimentar', movimento: 'Movimento',
  sono: 'Sono', emocional: 'Saúde emocional', rotina: 'Organização da rotina',
}
export const STATUS_META: Record<Meta['status'], string> = { ativa: 'Ativa', pausada: 'Pausada', concluida: 'Concluída', substituida: 'Ajustada' }
// 0 = domingo, como Date.getDay()
export const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

/** Os sete dias que terminam hoje, em AAAA-MM-DD, do mais antigo ao mais novo. */
export function semana(hoje = new Date()) {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(hoje); d.setDate(d.getDate() - (6 - i))
    return { iso: new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10), dow: d.getDay(), num: d.getDate() }
  })
}
