import type { CheckinV2 } from './checkin'
export type Modulos = { tema?: string; matriz?: boolean; fases?: { ativa: string; manutencao: string }; menopausa?: boolean; checkin?: boolean; checkin_versao?: string; avaliacao_inicial?: boolean; bateria_inicial?: string[]; metas?: boolean; conteudo_por_fase?: boolean; calculos?: string[]; questionarios_ocultos?: string[] }
export type Linha = { id: string; slug: string; name: string; description: string | null; modules: Modulos; sort: number; active: boolean }
export type Programa = {
  id: string; slug: string; name: string; duration_months: number; encounters: number; price_cents: number
  line_id: string; active_months: number | null; schedule: Record<string, unknown> | null; description: string | null; sort: number; active: boolean
  program_lines?: Linha | null
}
export type StatusMatricula = 'rascunho' | 'aguardando' | 'ativa' | 'pausada' | 'concluida' | 'cancelada'
export type Matricula = {
  id: string; patient_id: string; program_id: string; start_date: string; end_date: string; active_end_date: string | null
  status: StatusMatricula; notes: string | null; settings?: { peso_checkin?: boolean } | null; programs?: Programa | null
}
export type EventoMatricula = { id: string; enrollment_id: string; kind: string; detail: Record<string, unknown>; reason: string | null; author: string | null; at: string; profiles?: { full_name: string } | null }

/** Seleção padrão da matrícula com o plano e o programa. */
export const SEL_MATRICULA = '*, programs(*, program_lines(*))'
export const ABERTAS: StatusMatricula[] = ['rascunho', 'aguardando', 'ativa', 'pausada']

export const STATUS_MATRICULA: Record<StatusMatricula, string> = {
  rascunho: 'Rascunho', aguardando: 'Aguardando avaliação', ativa: 'Ativa', pausada: 'Pausada', concluida: 'Concluída', cancelada: 'Cancelada',
}
export const ACAO_MATRICULA: Record<string, string> = {
  criada: 'Matrícula criada', ativar: 'Acompanhamento iniciado', trilha: 'Trilha alterada', antecipar_manutencao: 'Manutenção antecipada',
  prolongar_ativa: 'Fase ativa prolongada', voltar_ativa: 'Volta à fase ativa', pausar: 'Pausado', retomar: 'Retomado', prazo: 'Término alterado', encerrada: 'Programa encerrado',
}

/** Módulos do programa; sem matrícula, vale o Longevidade (comportamento anterior). */
export function modulos(m: Matricula | null | undefined): Required<Modulos> {
  const md = m?.programs?.program_lines?.modules ?? {}
  return {
    menopausa: md.menopausa ?? true, checkin: md.checkin ?? true, checkin_versao: md.checkin_versao ?? 'longevidade-2',
    avaliacao_inicial: md.avaliacao_inicial ?? false, bateria_inicial: md.bateria_inicial ?? [], metas: md.metas ?? false, conteudo_por_fase: md.conteudo_por_fase ?? false,
    calculos: md.calculos ?? ['prevent', 'frax', 'tev', 'preensao', 'gail', 'fib4', 'ckd', 'calcio'],
    questionarios_ocultos: md.questionarios_ocultos ?? [],
    tema: md.tema ?? '', matriz: md.matriz ?? false, fases: md.fases ?? { ativa: 'Fase ativa', manutencao: 'Manutenção' },
  }
}

/** "Longevidade · Essencial", "Obesidade · Trilha A · Sobrepeso". */
export function nomePrograma(p: Programa | null | undefined) {
  if (!p) return ''
  const linha = p.program_lines?.name
  const plano = linha ? p.name.replace(new RegExp(`^${linha}\\s*`), '') : p.name
  return linha ? `${linha} · ${plano}` : p.name
}

/** Fase da trilha: ativa até active_end_date, manutenção depois. Null em programas sem fases. */
export function fase(m: Matricula): { fase: 'ativa' | 'manutencao'; transicao: string } | null {
  if (!m.active_end_date) return null
  return { fase: hojeISO() < m.active_end_date ? 'ativa' : 'manutencao', transicao: m.active_end_date }
}
/** "Fase ativa até 10/03" ou, no Diabetes, "Ajuste até 10/03" e "Seguimento desde 10/03". */
export function textoFase(m: Matricula, curto = false) {
  const f = fase(m)
  if (!f) return null
  const r = modulos(m).fases
  const d = dia(f.transicao).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' })
  if (curto) return f.fase === 'ativa' ? r.ativa : r.manutencao
  return f.fase === 'ativa' ? `${r.ativa} até ${d}` : `${r.manutencao} desde ${d}`
}
export type Encontro = {
  matriz?: string | null; janela_dias?: number | null
  id: string; enrollment_id: string; patient_id: string; number: number; kind: 'inicial' | 'seguimento' | 'final' | 'parceiro' | 'reavaliacao'
  title: string; target_date: string; scheduled_at: string | null; status: 'previsto' | 'agendado' | 'realizado' | 'faltou' | 'cancelado'
  location: 'equilibre' | 'spinel' | null; notes: string | null; done_at: string | null; extra?: boolean
  patients?: { full_name: string } | null
}
export type RespostasCheckin = {
  fogachos?: number; sono?: number; humor?: number; energia?: number
  adesao?: 'sim' | 'parcial' | 'nao'; reacao?: boolean; reacao_texto?: string; peso?: number | null; mensagem?: string
}
export type Checkin = {
  id: string; enrollment_id: string; patient_id: string; due_date: string; status: 'aberto' | 'respondido' | 'atendido' | 'perdido'
  answers: (RespostasCheckin & Partial<Omit<CheckinV2, 'sono' | 'humor' | 'energia' | 'peso' | 'reacao' | 'reacao_texto'>>) | null; reaction: boolean; submitted_at: string | null; reply: string | null; replied_at: string | null; reply_seen_at?: string | null
  patients?: { full_name: string } | null
}
export type ItemProtocolo = { tipo: 'medicacao' | 'habito' | 'exame' | 'orientacao'; titulo: string; detalhe?: string }
export type Protocolo = { id: string; patient_id: string; version: number; intro: string | null; items: ItemProtocolo[]; published_at: string | null; created_at: string }
export type Video = { id: string; title: string; description: string | null; url: string | null; thumbnail_url: string | null; duration_min: number | null; sort: number; active: boolean; line_id?: string | null; fase?: string | null; body?: string | null }

export const TIPO_ITEM: Record<ItemProtocolo['tipo'], string> = {
  medicacao: 'Medicações', habito: 'Hábitos', exame: 'Exames e medidas', orientacao: 'Orientações',
}
export const TIPO_ENCONTRO: Record<Encontro['kind'], string> = {
  inicial: 'Entrada', seguimento: 'Consulta', final: 'Encerramento', parceiro: 'Parceiro', reavaliacao: 'Reavaliação',
}
export const STATUS_ENCONTRO: Record<Encontro['status'], string> = {
  previsto: 'A agendar', agendado: 'Agendado', realizado: 'Realizado', faltou: 'Faltou', cancelado: 'Cancelado',
}
export const LOCAL: Record<string, string> = { equilibre: 'Clínica Equilibre', spinel: 'Instituto Espinel' }
export const ADESAO: Record<string, string> = { sim: 'Seguiu tudo', parcial: 'Seguiu em parte', nao: 'Não conseguiu seguir' }
export const SINTOMAS: Array<[keyof RespostasCheckin, string, string, string]> = [
  ['fogachos', 'Fogachos', 'nenhum', 'muitos'],
  ['sono', 'Sono', 'péssimo', 'ótimo'],
  ['humor', 'Humor', 'muito para baixo', 'muito bem'],
  ['energia', 'Energia', 'sem energia', 'disposta'],
]

const DIA = 864e5
/** Data local de um AAAA-MM-DD. */
export const dia = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00`)
export const hojeISO = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10)

/** Prazo de resposta: 3 dias úteis depois do envio. */
export function prazo(enviado: string) {
  const d = new Date(enviado)
  let uteis = 0
  while (uteis < 3) { d.setDate(d.getDate() + 1); if (d.getDay() !== 0 && d.getDay() !== 6) uteis++ }
  return d
}
export function prazoTexto(enviado: string) {
  const p = prazo(enviado), dias = Math.ceil((p.getTime() - Date.now()) / DIA)
  return { vencido: dias < 0, texto: dias < 0 ? `prazo vencido há ${-dias} ${-dias === 1 ? 'dia' : 'dias'}` : dias === 0 ? 'vence hoje' : `vence em ${dias} ${dias === 1 ? 'dia' : 'dias'}` }
}

export const dataHora = (d: string) => new Date(d).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
export const dataLonga = (d: string) => dia(d).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })

export function mesDoPrograma(m: Matricula) {
  const total = m.programs?.duration_months ?? 6
  const mes = Math.min(total, Math.max(1, Math.ceil((Date.now() - dia(m.start_date).getTime()) / (30.44 * DIA))))
  return { mes, total }
}

/** Converte link de YouTube ou Vimeo para o endereço de incorporação. */
export function embed(url: string) {
  const yt = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([\w-]{6,})/)
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}`
  const vm = url.match(/vimeo\.com\/(\d+)/)
  if (vm) return `https://player.vimeo.com/video/${vm[1]}`
  return null
}

/** Capa do vídeo: a enviada pela equipe ou, no YouTube, a imagem do próprio vídeo. */
export function capa(v: Pick<Video, 'url' | 'thumbnail_url'>) {
  if (v.thumbnail_url) return v.thumbnail_url
  const yt = (v.url ?? '').match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([\w-]{6,})/)
  return yt ? `https://i.ytimg.com/vi/${yt[1]}/hqdefault.jpg` : null
}
