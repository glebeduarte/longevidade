// Condições de cada paciente, usadas nos filtros e na coluna de pendências da lista.
import { supabase } from '../../lib/supabase'
import { hojeISO, type Matricula } from '../../lib/programa'

export type Condicao = 'alerta' | 'ausencia' | 'checkin' | 'reacao' | 'mapa' | 'sugestao'
  | 'resultado' | 'quest' | 'atrasado' | 'agendar' | 'agendado' | 'receita' | 'termina' | 'sem_mapa'
  | 'sem_programa' | 'aguardando' | 'pausada' | 'sem_acesso' | 'sem_telefone'
type Def = { k: Condicao; rotulo: string; curto: string; dica: string; aba?: string; clinico?: boolean; tom?: 'risco' | 'alerta' }

/** Grupos na ordem da tela. `aba` é a parte da ficha que abre quando o filtro está ligado. */
export const GRUPOS: Array<{ nome: string; itens: Def[] }> = [
  { nome: 'Pede atenção', itens: [
    { k: 'alerta', rotulo: 'Alerta clínico', curto: 'Alerta clínico', dica: 'Alerta em aberto, ainda não avaliado', tom: 'risco', clinico: true },
    { k: 'reacao', rotulo: 'Reação relatada', curto: 'Reação', dica: 'Check-in com reação, aguardando resposta', aba: 'programa', tom: 'risco' },
    { k: 'checkin', rotulo: 'Check-in para responder', curto: 'Check-in', dica: 'Check-in respondido pela paciente, aguardando a equipe', aba: 'programa', tom: 'alerta' },
    { k: 'mapa', rotulo: 'Mapa para revisar', curto: 'Mapa para revisar', dica: 'Mapa da saúde em andamento, ainda não entregue', aba: 'mapa', clinico: true, tom: 'alerta' },
    { k: 'sugestao', rotulo: 'Questionário sugerido', curto: 'Sugestão', dica: 'Sugestão de questionário aguardando decisão', aba: 'programa', tom: 'alerta' },
    { k: 'ausencia', rotulo: 'Sem responder check-ins', curto: 'Sem check-in', dica: 'Alerta de ausência em aberto', aba: 'programa', clinico: true, tom: 'alerta' },
  ] },
  { nome: 'Acompanhamento', itens: [
    { k: 'atrasado', rotulo: 'Encontro atrasado', curto: 'Encontro atrasado', dica: 'Data do encontro já passou e ele não foi marcado como realizado', aba: 'programa', tom: 'alerta' },
    { k: 'agendar', rotulo: 'Agendar em 30 dias', curto: 'Agendar', dica: 'Encontro previsto para os próximos 30 dias, sem horário marcado', aba: 'programa' },
    { k: 'agendado', rotulo: 'Encontro agendado', curto: 'Agendado', dica: 'Tem encontro futuro com horário marcado', aba: 'programa' },
    { k: 'quest', rotulo: 'Questionário sem resposta', curto: 'Questionário', dica: 'Questionário enviado e ainda não respondido', aba: 'estilo' },
    { k: 'resultado', rotulo: 'Resultado ruim em questionário', curto: 'Resultado ruim', dica: 'A última resposta de algum questionário ficou na faixa ruim', aba: 'estilo', tom: 'alerta' },
    { k: 'receita', rotulo: 'Receita vencida ou vencendo', curto: 'Receita', dica: 'A receita mais recente já venceu ou vence em até 15 dias', aba: 'atendimento', clinico: true, tom: 'alerta' },
    { k: 'termina', rotulo: 'Programa no fim', curto: 'Programa no fim', dica: 'Término do programa já passou ou acontece em até 30 dias', aba: 'programa' },
    { k: 'sem_mapa', rotulo: 'Sem mapa da saúde', curto: 'Sem mapa', dica: 'Nenhum mapa iniciado ou entregue', aba: 'mapa', clinico: true },
  ] },
  { nome: 'Cadastro', itens: [
    { k: 'sem_programa', rotulo: 'Sem programa', curto: 'Sem programa', dica: 'Nunca foi matriculada', aba: 'programa' },
    { k: 'aguardando', rotulo: 'Aguardando avaliação', curto: 'Aguardando avaliação', dica: 'Matriculada, com o acompanhamento ainda não iniciado', aba: 'programa' },
    { k: 'pausada', rotulo: 'Programa pausado', curto: 'Pausado', dica: 'Matrícula pausada', aba: 'programa' },
    { k: 'sem_acesso', rotulo: 'Sem acesso ao app', curto: 'Sem acesso', dica: 'Ficha sem login criado' },
    { k: 'sem_telefone', rotulo: 'Sem telefone', curto: 'Sem telefone', dica: 'Não recebe avisos por WhatsApp' },
  ] },
]
export const DEFS = Object.fromEntries(GRUPOS.flatMap(g => g.itens).map(d => [d.k, d])) as Record<Condicao, Def>
/** Aparecem na coluna de pendências, por ordem de importância. */
export const PENDENCIAS: Condicao[] = ['alerta', 'reacao', 'checkin', 'mapa', 'sugestao', 'atrasado', 'receita', 'resultado', 'ausencia']

const emDias = (n: number) => { const d = new Date(`${hojeISO()}T12:00:00`); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10) }
type P = { id: string; user_id: string | null; phone: string | null }

/** Busca as pendências de todas as pacientes. Devolve também se alguma consulta falhou. */
export async function buscarCondicoes(pacientes: P[], mats: Record<string, Matricula>): Promise<{ mapa: Map<string, Set<Condicao>>; falhou: boolean }> {
  const hoje = hojeISO(), agora = new Date().toISOString()
  const [al, ch, hm, su, en, qa, qr, rx] = await Promise.all([
    supabase.from('clinical_alerts').select('patient_id, kind').is('resolved_at', null),
    supabase.from('checkins').select('patient_id, reaction').eq('status', 'respondido'),
    supabase.from('health_maps').select('patient_id, status').in('status', ['em_andamento', 'finalizado']),
    supabase.from('questionnaire_suggestions').select('patient_id').eq('status', 'pendente'),
    supabase.from('encounters').select('patient_id, enrollment_id, status, target_date, scheduled_at, done_at').in('status', ['previsto', 'agendado']).or(`target_date.lte.${emDias(30)},status.eq.agendado`),
    supabase.from('questionnaire_assignments').select('patient_id').eq('status', 'pendente').lte('available_from', hoje),
    supabase.from('questionnaire_responses').select('patient_id, questionnaire_id, band_level').order('submitted_at', { ascending: false }),
    supabase.from('prescriptions').select('patient_id, valida_ate').eq('active', true),
  ])
  const mapa = new Map<string, Set<Condicao>>(pacientes.map(p => [p.id, new Set<Condicao>()]))
  const por = (pid: string, k: Condicao) => { mapa.get(pid)?.add(k) }

  al.data?.forEach(a => por(a.patient_id, a.kind === 'ausencia' ? 'ausencia' : 'alerta'))
  ch.data?.forEach(c => { por(c.patient_id, 'checkin'); if (c.reaction) por(c.patient_id, 'reacao') })
  const comMapa = new Set<string>()
  hm.data?.forEach(m => { comMapa.add(m.patient_id); if (m.status === 'em_andamento') por(m.patient_id, 'mapa') })
  su.data?.forEach(s => por(s.patient_id, 'sugestao'))
  en.data?.forEach(e => {
    const m = mats[e.patient_id]
    if (!m || m.id !== e.enrollment_id || m.status !== 'ativa' || e.done_at) return
    if (e.status === 'agendado' && e.scheduled_at) por(e.patient_id, e.scheduled_at < agora ? 'atrasado' : 'agendado')
    else por(e.patient_id, e.target_date < hoje ? 'atrasado' : 'agendar')
  })
  qa.data?.forEach(q => por(q.patient_id, 'quest'))
  const vistos = new Set<string>()
  qr.data?.forEach(r => { // já vem da mais recente para a mais antiga
    const k = `${r.patient_id}|${r.questionnaire_id}`
    if (vistos.has(k)) return
    vistos.add(k); if (r.band_level === 'ruim') por(r.patient_id, 'resultado')
  })
  const validade = new Map<string, string>()
  rx.data?.forEach(r => { if (r.valida_ate && r.valida_ate > (validade.get(r.patient_id) ?? '')) validade.set(r.patient_id, r.valida_ate) })
  validade.forEach((v, pid) => { if (v <= emDias(15)) por(pid, 'receita') })

  pacientes.forEach(p => {
    const m = mats[p.id]
    if (!comMapa.has(p.id)) por(p.id, 'sem_mapa')
    if (!m) por(p.id, 'sem_programa')
    if (m?.status === 'aguardando' || m?.status === 'rascunho') por(p.id, 'aguardando')
    if (m?.status === 'pausada') por(p.id, 'pausada')
    if (m?.status === 'ativa' && m.end_date <= emDias(30)) por(p.id, 'termina')
    if (!p.user_id) por(p.id, 'sem_acesso')
    if ((p.phone ?? '').replace(/\D/g, '').length < 10) por(p.id, 'sem_telefone')
  })
  return { mapa, falhou: [al, ch, hm, su, en, qa, qr, rx].some(x => x.error) }
}

/** Última busca da lista, para o "Pacientes" da ficha voltar com os mesmos filtros. */
const CHAVE = 'pacientes-filtros'
export const guardarFiltros = (q: string) => { try { sessionStorage.setItem(CHAVE, q) } catch { /* sem armazenamento */ } }
export const voltarParaLista = () => { try { const q = sessionStorage.getItem(CHAVE); return `/painel/pacientes${q ? `?${q}` : ''}` } catch { return '/painel/pacientes' } }
