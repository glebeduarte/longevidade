import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, Plus, Search, X } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { Icone, degrade, temaDoDominio, type Tema } from '../../components/icones'
import { can, useAuth } from '../../auth/AuthProvider'
import { Aviso, Botao, Campo, Iniciais, Selecao, Selo, Titulo, Vazio } from '../../components/ui'
import { dataBR } from '../../lib/faixas'
import { idadeEm } from '../../lib/clinica'
import { Sugestoes } from './obesidade'
import { SEL_MATRICULA, STATUS_MATRICULA, hojeISO, modulos, nomePrograma, textoFase, type Checkin, type Encontro, type Matricula } from '../../lib/programa'
import { DEFS, GRUPOS, PENDENCIAS, buscarCondicoes, guardarFiltros, type Condicao } from './condicoes'
import { AcessoPronto, SENHA_PADRAO, TrocarSenha } from './acesso'

export async function convidar(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('convidar', {
    body: { ...body, redirect_to: `https://bartirareboucas.com.br/definir-senha` },
  })
  if (error) {
    let msg = 'Não foi possível criar o acesso.'
    try { msg = (await (error as { context: Response }).context.json()).erro ?? msg } catch { /* sem corpo */ }
    throw new Error(msg)
  }
  return data
}

const LOCAL: Record<string, string> = { equilibre: 'Clínica Equilibre', spinel: 'Instituto Espinel' }
const nomeLimpo = (n?: string | null) => (n ?? '').replace(/\s*\(teste\)/, '')
const plural = (n: number, s: string, p: string) => `${n} ${n === 1 ? s : p}`
const quando = (d: string) => {
  const dias = Math.floor((Date.now() - new Date(d).getTime()) / 864e5)
  return dias <= 0 ? 'hoje' : dias === 1 ? 'ontem' : dias < 30 ? `há ${dias} dias` : dataBR(d)
}

type Alerta = { id: string; message: string; created_at: string; patient_id: string; kind: string; priority: 'maxima' | 'alta' | 'normal'; due_at: string | null; acknowledged_at: string | null; assigned_to: string | null; patients: { full_name: string } | null; responsavel?: { full_name: string } | null }
type MapaAberto = { id: string; started_at: string; patient_id: string; patients: { full_name: string } | null }
type Envio = { id: string; created_at: string; patient_id: string; patients: { full_name: string } | null; questionnaires: { name: string } | null }
type RespostaR = { id: string; submitted_at: string; patient_id: string; band_label: string | null; band_level: string | null; patients: { full_name: string } | null; questionnaires: { name: string } | null }

function saudacao() {
  const h = new Date().getHours()
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'
}

type Acompanhada = { id: string; patient_id: string; start_date: string; end_date: string; programs: { name: string; duration_months: number } | null; patients: { full_name: string; status: string } | null }
type QDominio = { questionnaires: { domain: string } | null }

/** Cartão grande colorido do topo: ícone, número e um destino. */
function Destaque({ tema, valor, rotulo, nota, to, urgente }: { tema: Tema; valor: number | null; rotulo: string; nota: string; to: string; urgente?: boolean }) {
  return (
    <Link to={to} className="group rounded-xl border border-borda p-4 flex flex-col gap-3 transition-[transform,box-shadow] hover:-translate-y-0.5 hover:shadow-[0_8px_24px_-14px_rgba(46,34,27,.35)]"
      style={{ background: degrade(tema) }}>
      <div className="flex items-start justify-between">
        <Icone tema={tema} fundo tamanho={52} className="!bg-folha/80" />
        <ChevronRight className="w-4 h-4 text-apoio/70 group-hover:translate-x-0.5 transition-transform" strokeWidth={1.6} />
      </div>
      <div>
        <p className={`text-[32px] leading-none tabular-nums ${urgente && valor ? 'text-[#9a4632]' : 'text-texto'}`}>{valor ?? '·'}</p>
        <p className="text-corpo font-medium mt-1.5">{rotulo}</p>
        <p className="text-meta text-apoio">{nota}</p>
      </div>
    </Link>
  )
}

const PESO = { maxima: 0, alta: 1, normal: 2 } as const
const dataHoraCurta = (d: string) => new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

export function Hoje() {
  const { profile, perms } = useAuth()
  const [alertas, setAlertas] = useState<Alerta[]>([])
  const [mapas, setMapas] = useState<MapaAberto[]>([])
  const [envios, setEnvios] = useState<Envio[]>([])
  const [respostas, setRespostas] = useState<(RespostaR & QDominio)[]>([])
  const [fila, setFila] = useState<Checkin[]>([])
  const [agenda, setAgenda] = useState<Encontro[]>([])
  const [turma, setTurma] = useState<Acompanhada[] | null>(null)
  const [todas, setTodas] = useState(false)

  const carregar = () => {
    supabase.from('clinical_alerts').select('id, message, created_at, patient_id, kind, priority, due_at, acknowledged_at, assigned_to, patients(full_name), responsavel:assigned_to(full_name)').is('resolved_at', null).order('created_at')
      .then(({ data }) => setAlertas(((data as unknown as Alerta[]) ?? []).sort((a, b) => PESO[a.priority] - PESO[b.priority] || (a.due_at ?? '').localeCompare(b.due_at ?? ''))))
    supabase.from('health_maps').select('id, started_at, patient_id, patients(full_name)').eq('status', 'em_andamento').order('started_at')
      .then(({ data }) => setMapas((data as unknown as MapaAberto[]) ?? []))
    supabase.from('questionnaire_assignments').select('id, created_at, patient_id, patients(full_name), questionnaires(name)').eq('status', 'pendente').lte('available_from', hojeISO()).order('created_at')
      .then(({ data }) => setEnvios((data as unknown as Envio[]) ?? []))
    supabase.from('questionnaire_responses').select('id, submitted_at, patient_id, band_label, band_level, patients(full_name), questionnaires(name, domain)').order('submitted_at', { ascending: false }).limit(8)
      .then(({ data }) => setRespostas((data as unknown as (RespostaR & QDominio)[]) ?? []))
    supabase.from('checkins').select('*, patients(full_name)').eq('status', 'respondido').order('submitted_at')
      .then(({ data }) => setFila(((data as Checkin[]) ?? []).sort((a, b) => Number(b.reaction) - Number(a.reaction))))
    supabase.from('encounters').select('*, patients(full_name)').eq('status', 'agendado').gte('scheduled_at', new Date(Date.now() - 864e5 / 2).toISOString()).order('scheduled_at').limit(4)
      .then(({ data }) => setAgenda((data as Encontro[]) ?? []))
    supabase.from('enrollments').select('id, patient_id, start_date, end_date, programs(name, duration_months), patients(full_name, status)').eq('status', 'ativa').order('start_date')
      .then(({ data }) => setTurma((data as unknown as Acompanhada[]) ?? []))
  }
  useEffect(carregar, [])

  async function assumir(id: string) { await supabase.rpc('assumir_alerta', { p_id: id }); carregar() }
  async function resolver(id: string) {
    await supabase.from('clinical_alerts').update({ resolved_at: new Date().toISOString(), resolved_by: profile?.id }).eq('id', id)
    carregar()
  }

  const nome = profile?.full_name?.split(' ')[0]
  const fato = alertas.length
    ? `${plural(alertas.length, 'alerta clínico pede', 'alertas clínicos pedem')} avaliação hoje.`
    : fila.length ? `${plural(fila.length, 'check-in aguarda', 'check-ins aguardam')} resposta.`
    : mapas.length ? `${plural(mapas.length, 'mapa da saúde aguarda', 'mapas da saúde aguardam')} sua revisão.`
    : 'Nada urgente por aqui.'
  const hoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })
  const porPaciente = (pid: string) => ({
    reacao: fila.some(c => c.patient_id === pid && c.reaction) || alertas.some(a => a.patient_id === pid),
    checkin: fila.some(c => c.patient_id === pid),
    mapa: mapas.some(m => m.patient_id === pid),
    quest: envios.filter(e => e.patient_id === pid).length,
    encontro: agenda.find(e => e.patient_id === pid),
  })

  // Pacientes com pendência primeiro; com muitas, mostra só as que pedem ação até abrir "Ver todas"
  const LIMITE = 6
  const pend = (pid: string) => { const x = porPaciente(pid); return (x.reacao ? 8 : 0) + (x.checkin ? 4 : 0) + (x.mapa ? 2 : 0) + (x.quest ? 1 : 0) }
  const ativasT = (turma ?? []).filter(t => t.patients?.status === 'ativa').sort((a, b) => pend(b.patient_id) - pend(a.patient_id))
  const comPendencia = ativasT.filter(t => pend(t.patient_id) > 0)
  const visiveis = todas || ativasT.length <= LIMITE ? ativasT : comPendencia.slice(0, LIMITE)

  return (
    <div className="flex flex-col gap-7">
      <header className="pt-1">
        <h1 className="titulo-pagina">{saudacao()}{nome ? `, ${nome}` : ''}. {fato}</h1>
        <p className="mt-2 text-corpo text-apoio first-letter:uppercase">{hoje}</p>
      </header>

      <section aria-label="Resumo do dia" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Destaque tema="alerta" valor={alertas.length} rotulo="Alertas para avaliar" nota="Resposta no mesmo dia" to="#avaliar" urgente />
        <Destaque tema="checkin" valor={fila.length} rotulo="Check-ins na fila" nota="Prazo de 3 dias úteis" to="/painel/checkins" />
        <Destaque tema="mapa" valor={mapas.length} rotulo="Mapas para revisar" nota="Antes de entregar" to="/painel/pacientes?sit=todas&filtro=mapa" />
        <Destaque tema="questionario" valor={envios.length} rotulo="Questionários sem resposta" nota={plural(new Set(envios.map(e => e.patient_id)).size, 'paciente', 'pacientes')} to="/painel/pacientes?sit=todas&filtro=quest" />
      </section>

      {alertas.length > 0 && (
        <section id="avaliar" className="rounded-xl border border-[#e8c9bd] overflow-hidden" style={{ background: degrade('alerta') }} aria-labelledby="t-alertas">
          <div className="px-5 pt-4 pb-2 flex items-center gap-2.5">
            <Icone tema="alerta" fundo tamanho={36} className="!bg-folha/80" />
            <h2 id="t-alertas" className="titulo-bloco">Avaliar hoje</h2>
          </div>
          <ul className="px-3 pb-3 flex flex-col gap-2">
            {alertas.map(a => (
              <li key={a.id} className="rounded-lg bg-folha/90 px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                <Iniciais nome={a.patients?.full_name} />
                <div className="flex-1 min-w-[220px]">
                  <Link to={`/painel/pacientes/${a.patient_id}`} className="text-corpo font-medium link">{nomeLimpo(a.patients?.full_name)}</Link>
                  <p className="text-meta text-apoio mt-0.5">{a.message}</p>
                  <p className="text-meta mt-1 flex flex-wrap gap-x-3 gap-y-1">
                    <Selo tom={a.priority === 'maxima' ? 'risco' : a.priority === 'alta' ? 'alerta' : 'neutro'}>{{ maxima: 'Prioridade máxima', alta: 'Prioridade alta', normal: 'Rotina' }[a.priority]}</Selo>
                    {a.due_at && <span className={`tabular-nums ${new Date(a.due_at) < new Date() ? 'text-terracota font-medium' : 'text-apoio'}`}>prazo {dataHoraCurta(a.due_at)}</span>}
                    <span className="text-apoio">{a.responsavel?.full_name ? `com ${a.responsavel.full_name}` : 'sem responsável'}</span>
                  </p>
                </div>
                <span className="text-meta text-apoio tabular-nums">{quando(a.created_at)}</span>
                {a.assigned_to !== profile?.id && (profile?.role === 'medica' || can(profile, perms, 'can_answer_checkins')) && <Botao variante="texto" tamanho="sm" onClick={() => assumir(a.id)}>Assumir</Botao>}
                {profile?.role === 'medica' && <Botao variante="linha" tamanho="sm" onClick={() => resolver(a.id)}>Marcar como avaliado</Botao>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <Sugestoes podeDecidir={profile?.role === 'medica' || can(profile, perms, 'can_manage_patients')} />

      <section aria-labelledby="t-turma" className="flex flex-col gap-3">
        <div className="flex items-center gap-2.5">
          <Icone tema="pessoas" fundo tamanho={36} />
          <h2 id="t-turma" className="titulo-bloco flex-1">Pacientes em acompanhamento <span className="text-apoio font-normal">{ativasT.length}</span></h2>
          {ativasT.length > LIMITE && (
            <button onClick={() => setTodas(!todas)} className="text-meta link">{todas ? 'Mostrar só pendências' : `Ver todas (${ativasT.length})`}</button>
          )}
        </div>
        {turma && turma.length === 0 && <Vazio titulo="Nenhuma paciente matriculada" texto="Matricule pela aba Programa da ficha." />}
        {!todas && ativasT.length > LIMITE && (
          <p className="text-meta text-apoio -mt-1">{comPendencia.length ? `Mostrando ${Math.min(comPendencia.length, LIMITE)} com pendência. ${ativasT.length - comPendencia.length} estão em dia.` : 'Todas em dia.'}</p>
        )}
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {visiveis.map(t => {
            const total = t.programs?.duration_months ?? 6
            const mes = Math.min(total, Math.max(1, Math.ceil((Date.now() - new Date(`${t.start_date}T12:00`).getTime()) / (30.44 * 864e5))))
            const st = porPaciente(t.patient_id)
            const sinais: Array<[Tema, string, boolean]> = [
              ['alerta', 'Reação ou alerta', st.reacao], ['checkin', 'Check-in aguardando resposta', st.checkin],
              ['mapa', 'Mapa em andamento', st.mapa], ['questionario', `${st.quest} questionário(s) sem resposta`, st.quest > 0],
            ]
            return (
              <Link key={t.id} to={`/painel/pacientes/${t.patient_id}?aba=programa`}
                className="group cartao p-4 flex flex-col gap-3 transition-[transform,box-shadow] hover:-translate-y-0.5 hover:shadow-[0_8px_24px_-14px_rgba(46,34,27,.35)]">
                <div className="flex items-center gap-3">
                  <Iniciais nome={t.patients?.full_name} className="w-11 h-11 text-[15px]" />
                  <div className="flex-1 min-w-0">
                    <p className="text-bloco font-medium truncate">{nomeLimpo(t.patients?.full_name)}</p>
                    <p className="text-meta text-apoio">{t.programs?.name.replace('Longevidade ', 'Plano ')} · mês {mes} de {total}</p>
                  </div>
                  {st.reacao && <Selo tom="risco">Atenção</Selo>}
                </div>
                <div className="flex gap-1" aria-label={`Mês ${mes} de ${total}`}>
                  {Array.from({ length: total }, (_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i < mes ? 'bg-oliva' : 'bg-tom'}`} />)}
                </div>
                <div className="flex items-center gap-1.5">
                  {sinais.filter(x => x[2]).map(([tema, rot]) => <span key={tema} title={rot}><Icone tema={tema} fundo tamanho={30} /></span>)}
                  {!sinais.some(x => x[2]) && <span className="text-meta text-apoio">Tudo em dia</span>}
                  <span className="ml-auto text-meta text-apoio">{st.encontro ? `Encontro ${new Date(st.encontro.scheduled_at!).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${new Date(st.encontro.scheduled_at!).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''}</span>
                </div>
              </Link>
            )
          })}
        </div>
      </section>

      <div className="grid lg:grid-cols-12 gap-4 items-start">
        <section className="lg:col-span-7 flex flex-col gap-3" aria-labelledby="t-agenda">
          <div className="flex items-center gap-2.5">
            <Icone tema="encontro" fundo tamanho={36} />
            <h2 id="t-agenda" className="titulo-bloco flex-1">Próximos encontros</h2>
            <Link to="/painel/agenda" className="text-meta link">Agenda</Link>
          </div>
          {agenda.length ? (
            <div className="grid sm:grid-cols-2 gap-3">
              {agenda.map(e => {
                const d = new Date(e.scheduled_at!)
                return (
                  <Link key={e.id} to={`/painel/pacientes/${e.patient_id}?aba=programa`} className="cartao flex overflow-hidden hover:border-controle transition-colors">
                    <div className="w-20 shrink-0 grid place-items-center text-center py-3" style={{ background: degrade('encontro') }}>
                      <div><p className="text-meta text-apoio capitalize">{d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}</p>
                        <p className="text-[28px] leading-none tabular-nums">{d.getDate()}</p>
                        <p className="text-meta text-apoio">{d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p></div>
                    </div>
                    <div className="p-3.5 min-w-0">
                      <p className="text-corpo font-medium truncate">{nomeLimpo(e.patients?.full_name)}</p>
                      <p className="text-meta text-apoio">{e.title}</p>
                      <p className="text-meta text-apoio">{e.location ? LOCAL[e.location] : ''}</p>
                    </div>
                  </Link>
                )
              })}
            </div>
          ) : <Vazio titulo="Nenhum encontro agendado" texto="Agende na aba Programa da paciente." />}
        </section>

        <section className="lg:col-span-5 flex flex-col gap-3" aria-labelledby="t-resp">
          <div className="flex items-center gap-2.5">
            <Icone tema="nota" fundo tamanho={36} />
            <h2 id="t-resp" className="titulo-bloco flex-1">Respostas recentes</h2>
          </div>
          {respostas.length ? (
            <div className="grid grid-cols-2 gap-2">
              {respostas.map(r => {
                const tema = temaDoDominio(r.questionnaires?.domain ?? '')
                return (
                  <Link key={r.id} to={`/painel/pacientes/${r.patient_id}?aba=estilo&resposta=${r.id}`} className="rounded-lg border border-borda p-3 flex items-start gap-2.5 hover:border-controle transition-colors" style={{ background: degrade(tema) }}>
                    <Icone tema={tema} fundo tamanho={32} className="!bg-folha/80" />
                    <div className="min-w-0">
                      <p className="text-meta font-medium truncate">{nomeLimpo(r.patients?.full_name).split(' ')[0]} · {r.questionnaires?.name}</p>
                      <p className={`text-meta ${r.band_level === 'ruim' ? 'text-[#9a4632]' : r.band_level === 'atencao' ? 'text-atencao' : 'text-apoio'}`}>{r.band_label ?? 'Registro'} · {quando(r.submitted_at)}</p>
                    </div>
                  </Link>
                )
              })}
            </div>
          ) : <Vazio titulo="Nenhuma resposta ainda" />}
        </section>
      </div>
    </div>
  )
}

/** Folha lateral para formulários curtos. */
export function Folha({ aberto, titulo, sub, onFechar, children, larga = false }: { larga?: boolean; aberto: boolean; titulo: string; sub?: string; onFechar: () => void; children: ReactNode }) {
  useEffect(() => {
    if (!aberto) return
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onFechar()
    addEventListener('keydown', esc); return () => removeEventListener('keydown', esc)
  }, [aberto, onFechar])
  if (!aberto) return null
  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={titulo}>
      <button className="absolute inset-0 bg-texto/25" aria-label="Fechar" onClick={onFechar} />
      <div className={`relative w-full ${larga ? 'max-w-[600px]' : 'max-w-[440px]'} h-full bg-fundo overflow-y-auto shadow-[0_0_40px_rgba(46,34,27,0.18)] entra`}>
        <div className="flex items-start justify-between gap-4 px-6 pt-6 pb-4">
          <div><h2 className="titulo-pagina !text-[26px]">{titulo}</h2>{sub && <p className="text-corpo text-apoio mt-1">{sub}</p>}</div>
          <button onClick={onFechar} aria-label="Fechar" className="w-9 h-9 -mr-2 grid place-items-center rounded hover:bg-tom"><X className="w-5 h-5" strokeWidth={1.6} /></button>
        </div>
        <div className="px-6 pb-8">{children}</div>
      </div>
    </div>
  )
}

type Paciente = { id: string; full_name: string; email: string; phone: string | null; birth_date: string | null; location: string | null; status: string; user_id: string | null; created_at: string }

const faseRotulo = (m?: Matricula) => m && m.status === 'ativa' ? textoFase(m, true) : null

export function Pacientes() {
  const [lista, setLista] = useState<Paciente[] | null>(null)
  const [mapas, setMapas] = useState<Record<string, string>>({})
  const { profile, perms } = useAuth()
  const [mats, setMats] = useState<Record<string, Matricula>>({})
  const [cond, setCond] = useState<Map<string, Set<Condicao>> | null>(null)
  const [falhou, setFalhou] = useState(false)
  // Os filtros ficam no endereço: voltar da ficha mantém a mesma lista
  const [q, setQ] = useSearchParams()
  const mudar = (k: string, v: string) => { const n = new URLSearchParams(window.location.search); if (v) n.set(k, v); else n.delete(k); setQ(n, { replace: true }) }
  const busca = q.get('busca') ?? '', prog = q.get('prog') ?? '', faixa = q.get('idade') ?? '', ordem = q.get('ordem') ?? ''
  const filtro = (['todas', 'encerradas'].includes(q.get('sit') ?? '') ? q.get('sit') : 'ativas') as 'ativas' | 'todas' | 'encerradas'
  const chaves = q.get('filtro') ?? ''
  const ligados = useMemo(() => chaves.split(',').filter(k => k in DEFS) as Condicao[], [chaves])
  const alternar = (k: Condicao) => mudar('filtro', (ligados.includes(k) ? ligados.filter(x => x !== k) : [...ligados, k]).join(','))
  const [mais, setMais] = useState(() => ligados.some(k => !GRUPOS[0].itens.some(i => i.k === k)))
  const temFiltro = !!(busca || prog || faixa || ligados.length)
  useEffect(() => guardarFiltros(q.toString()), [q])
  const [abrir, setAbrir] = useState(false)
  const vazio = () => ({ full_name: '', email: '', phone: '', birth_date: '', location: 'equilibre' })
  const [f, setF] = useState(vazio)
  const [msg, setMsg] = useState<{ t: 'ok' | 'erro'; m: string } | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [criado, setCriado] = useState<{ nome: string; email: string; senha: string; telefone: string } | null>(null)
  const novaPaciente = () => { setF(vazio()); setCriado(null); setMsg(null); setAbrir(true) }

  const carregar = async () => {
    supabase.from('health_maps').select('patient_id, status, started_at').order('started_at').then(({ data }) =>
      setMapas(Object.fromEntries((data ?? []).map(m => [m.patient_id, m.status]))))
    const [{ data: ps }, { data: es }] = await Promise.all([
      supabase.from('patients').select('id, full_name, email, phone, birth_date, location, status, user_id, created_at').order('full_name'),
      supabase.from('enrollments').select(SEL_MATRICULA).order('created_at'),
    ])
    const porId = Object.fromEntries(((es as Matricula[]) ?? []).map(m => [m.patient_id, m]))
    setLista(ps ?? []); setMats(porId)
    const c = await buscarCondicoes(ps ?? [], porId)
    setCond(c.mapa); setFalhou(c.falhou)
  }
  useEffect(() => { carregar() }, [])

  const contagem = {
    ativas: lista?.filter(p => p.status === 'ativa').length ?? 0,
    todas: lista?.length ?? 0,
    encerradas: lista?.filter(p => p.status === 'encerrada').length ?? 0,
  }
  // Base: situação, programa, idade e busca. As condições são contadas sobre ela.
  const base = useMemo(() => (lista ?? [])
    .filter(p => filtro === 'todas' || p.status === (filtro === 'encerradas' ? 'encerrada' : 'ativa'))
    .filter(p => { if (!faixa) return true; const i = idadeEm(p.birth_date); return faixa === '-' ? i == null : i != null && i >= Number(faixa.split('-')[0]) && i <= Number(faixa.split('-')[1]) })
    .filter(p => {
      const m = mats[p.id]
      if (!prog) return true
      if (prog === '-') return !m
      const [t, id, f] = prog.split('|')
      return t === 'l' ? m?.programs?.line_id === id : m?.program_id === id && (!f || faseRotulo(m) === f)
    })
    .filter(p => `${p.full_name} ${p.email}`.toLowerCase().includes(busca.toLowerCase())), [lista, busca, filtro, prog, faixa, mats])
  const pendentes = (id: string) => PENDENCIAS.filter(k => cond?.get(id)?.has(k))
  const filtrada = useMemo(() => {
    const peso = (id: string) => PENDENCIAS.reduce((s, k, i) => s + (cond?.get(id)?.has(k) ? 2 ** (PENDENCIAS.length - i) : 0), 0)
    const l = base.filter(p => ligados.every(k => cond?.get(p.id)?.has(k)))
    if (ordem === 'pendencias') l.sort((a, b) => peso(b.id) - peso(a.id))
    if (ordem === 'recentes') l.sort((a, b) => b.created_at.localeCompare(a.created_at))
    if (ordem === 'inicio') l.sort((a, b) => (mats[b.id]?.start_date ?? '').localeCompare(mats[a.id]?.start_date ?? ''))
    return l
  }, [base, ligados, cond, ordem, mats])
  const clinico = can(profile, perms, 'can_view_clinical')
  const visivel = (k: Condicao) => !DEFS[k].clinico || clinico || (['alerta', 'ausencia'].includes(k) && can(profile, perms, 'can_answer_checkins'))
  // Com filtro ligado, a ficha já abre na aba daquela condição
  const destino = ligados.map(k => DEFS[k].aba).find(Boolean)
  const ficha = (id: string) => `/painel/pacientes/${id}${destino ? `?aba=${destino}` : ''}`
  const chip = (k: Condicao) => {
    const n = cond ? base.filter(p => cond.get(p.id)?.has(k)).length : null
    const on = ligados.includes(k)
    return (
      <button key={k} aria-pressed={on} title={DEFS[k].dica} disabled={n === 0 && !on} onClick={() => alternar(k)}
        className={`h-9 px-3.5 rounded-full border text-corpo inline-flex items-center gap-2 transition-colors disabled:opacity-45 ${on ? 'bg-cafe border-cafe text-creme' : 'bg-folha border-borda enabled:hover:border-controle'}`}>
        {DEFS[k].rotulo}<span className={`tabular-nums text-meta ${on ? 'text-areia' : DEFS[k].tom === 'risco' && n ? 'text-terracota font-medium' : 'text-apoio'}`}>{n ?? '·'}</span>
      </button>
    )
  }
  const seloPend = (id: string) => {
    const l = pendentes(id)
    if (!cond) return <span className="text-apoio/60">·</span>
    if (!l.length) return <span className="text-meta text-apoio">Em dia</span>
    return <span className="flex flex-wrap gap-1" title={l.map(k => DEFS[k].rotulo).join(', ')}>{l.slice(0, 2).map(k => <Selo key={k} tom={DEFS[k].tom}>{DEFS[k].curto}</Selo>)}{l.length > 2 && <span className="text-meta text-apoio self-center">+{l.length - 2}</span>}</span>
  }
  const linhas = useMemo(() => {
    const m = new Map<string, { nome: string; planos: Map<string, string> }>()
    Object.values(mats).forEach(x => {
      const l = x.programs?.program_lines; if (!l || !x.programs) return
      if (!m.has(l.id)) m.set(l.id, { nome: l.name, planos: new Map() })
      m.get(l.id)!.planos.set(x.program_id, x.programs.name.replace(/^Longevidade /, ''))
    })
    return [...m.entries()]
  }, [mats])

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setEnviando(true); setMsg(null)
    try {
      await convidar({ role: 'paciente', full_name: f.full_name, email: f.email, senha: SENHA_PADRAO, patient: { phone: f.phone, birth_date: f.birth_date, location: f.location } })
      setCriado({ nome: f.full_name, email: f.email, senha: SENHA_PADRAO, telefone: f.phone })
      carregar()
    } catch (err) { setMsg({ t: 'erro', m: (err as Error).message }) }
    setEnviando(false)
  }

  const mapaSelo = (s?: string) => s === 'em_andamento' ? <Selo tom="alerta">Para revisar</Selo> : s === 'finalizado' ? <Selo tom="ok">Entregue</Selo> : <span className="text-apoio/60">·</span>

  return (
    <div className="flex flex-col gap-6">
      <Titulo sub={`${plural(contagem.ativas, 'paciente ativa', 'pacientes ativas')} no programa`}
        acao={<Botao onClick={novaPaciente}><Plus className="w-4 h-4" strokeWidth={1.8} />Nova paciente</Botao>}>Pacientes</Titulo>
      {msg && <Aviso tipo={msg.t}>{msg.m}</Aviso>}

      <div className="flex flex-wrap items-center gap-3">
        <div className="segmentado" role="tablist" aria-label="Filtrar pacientes">
          {([['ativas', 'Ativas'], ['encerradas', 'Encerradas'], ['todas', 'Todas']] as const).map(([k, r]) => (
            <button key={k} role="tab" aria-selected={filtro === k} onClick={() => mudar('sit', k === 'ativas' ? '' : k)}>{r} <span className="tabular-nums text-apoio ml-0.5">{contagem[k]}</span></button>
          ))}
        </div>
        <label className="sr-only" htmlFor="f-prog">Programa</label>
        <select id="f-prog" value={prog} onChange={e => mudar('prog', e.target.value)} className="campo w-auto">
          <option value="">Todos os programas</option>
          {linhas.map(([id, l]) => <optgroup key={id} label={l.nome}>
            <option value={`l|${id}`}>{l.nome}: todas</option>
            {[...l.planos].flatMap(([pid, n]) => {
              const exemplo = Object.values(mats).find(x => x.program_id === pid && x.active_end_date)
              if (!exemplo) return [<option key={pid} value={`p|${pid}`}>{n}</option>]
              const { ativa, manutencao } = modulos(exemplo).fases
              return [<option key={pid} value={`p|${pid}`}>{n}</option>, <option key={pid + 'a'} value={`p|${pid}|${ativa}`}>{n} · {ativa.toLowerCase()}</option>, <option key={pid + 'm'} value={`p|${pid}|${manutencao}`}>{n} · {manutencao.toLowerCase()}</option>]
            })}
          </optgroup>)}
          <option value="-">Sem programa</option>
        </select>
        <select aria-label="Idade" value={faixa} onChange={e => mudar('idade', e.target.value)} className="campo w-auto">
          <option value="">Todas as idades</option><option value="0-39">Até 39 anos</option><option value="40-49">40 a 49 anos</option><option value="50-59">50 a 59 anos</option><option value="60-120">60 anos ou mais</option><option value="-">Sem data de nascimento</option>
        </select>
        <select aria-label="Ordenar" value={ordem} onChange={e => mudar('ordem', e.target.value)} className="campo w-auto">
          <option value="">Ordem alfabética</option><option value="pendencias">Pendências primeiro</option><option value="inicio">Início do programa mais recente</option><option value="recentes">Cadastro mais recente</option>
        </select>
        <div className="relative flex-1 min-w-[220px] max-w-sm ml-auto">
          <Search className="w-4 h-4 text-apoio absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.6} />
          <label htmlFor="busca" className="sr-only">Buscar paciente</label>
          <input id="busca" value={busca} onChange={e => mudar('busca', e.target.value)} placeholder="Buscar por nome ou e-mail" className="campo pl-9" />
        </div>
      </div>

      <section aria-label="Filtrar por condição" className="-mt-2 flex flex-col gap-3">
        {GRUPOS.map((g, i) => (i === 0 || mais) && (
          <div key={g.nome} role="group" aria-label={g.nome} className="flex flex-col gap-1.5">
            <p className="text-meta text-apoio">{g.nome}</p>
            <div className="flex flex-wrap gap-2">{g.itens.filter(d => visivel(d.k)).map(d => chip(d.k))}</div>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-corpo">
          <button onClick={() => setMais(!mais)} aria-expanded={mais} className="inline-flex items-center gap-1.5 text-cafe hover:underline underline-offset-4">{mais ? 'Menos filtros' : 'Mais filtros: acompanhamento e cadastro'}<ChevronDown className={`w-4 h-4 transition-transform ${mais ? 'rotate-180' : ''}`} /></button>
          {temFiltro && <button onClick={() => setQ(filtro === 'ativas' ? {} : { sit: filtro }, { replace: true })} className="inline-flex items-center gap-1.5 text-apoio hover:text-texto"><X className="w-4 h-4" />Limpar filtros</button>}
          {lista && <p className="ml-auto text-meta text-apoio" role="status">{plural(filtrada.length, 'paciente', 'pacientes')}{ligados.length > 1 ? ' com todas as condições marcadas' : ''}</p>}
        </div>
        {falhou && <Aviso tipo="erro">Uma parte das pendências não carregou, então os números podem estar incompletos. Recarregue a página.</Aviso>}
      </section>

      <section className="cartao overflow-hidden">
        {/* Desktop: tabela */}
        <table className="w-full text-corpo hidden md:table">
          <thead>
            <tr className="text-left text-meta text-apoio">
              <th className="font-normal py-3 px-5">Paciente</th><th className="font-normal py-3 px-4 text-right">Idade</th>
              <th className="font-normal py-3 px-4">Programa</th>
              <th className="font-normal py-3 px-4">Pendências</th><th className="font-normal py-3 px-4">Mapa da saúde</th>
              <th className="font-normal py-3 px-4">Acesso</th><th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {filtrada.map(p => (
              <tr key={p.id} className="group border-t border-regra hover:bg-tom/50 transition-colors">
                <td className="py-2.5 px-5">
                  <Link to={ficha(p.id)} className="flex items-center gap-3">
                    <Iniciais nome={p.full_name} />
                    <span className="min-w-0"><span className="block font-medium truncate group-hover:underline underline-offset-4">{p.full_name}</span><span className="block text-meta text-apoio truncate">{p.email}</span></span>
                  </Link>
                </td>
                <td className="py-2.5 px-4 text-right tabular-nums">{idadeEm(p.birth_date) ?? <span className="text-apoio/60">·</span>}</td>
                <td className="py-2.5 px-4">{mats[p.id] ? <><span className="flex items-center gap-1.5"><span className="ponto-programa" data-p={mats[p.id].programs?.program_lines?.slug} />{mats[p.id].programs?.program_lines?.name}</span><span className="block text-meta text-apoio">{[mats[p.id].programs?.name.replace(/^Longevidade /, ''), faseRotulo(mats[p.id]), mats[p.id].status !== 'ativa' ? STATUS_MATRICULA[mats[p.id].status] : null].filter(Boolean).join(' · ')}</span></> : <span className="text-apoio/60">·</span>}</td>
                <td className="py-2.5 px-4">{seloPend(p.id)}</td>
                <td className="py-2.5 px-4">{mapaSelo(mapas[p.id])}</td>
                <td className="py-2.5 px-4">{p.status === 'encerrada' ? <Selo>Encerrado</Selo> : p.user_id ? <Selo tom="ok">Ativo</Selo> : <Selo>Sem acesso</Selo>}</td>
                <td className="pr-4"><ChevronRight className="w-4 h-4 text-apoio/60" strokeWidth={1.6} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        {/* Celular: linhas de duas linhas */}
        <ul className="md:hidden">
          {filtrada.map((p, i) => (
            <li key={p.id} className={i ? 'border-t border-regra' : ''}>
              <Link to={ficha(p.id)} className="flex items-center gap-3 px-4 py-3 min-h-[60px]">
                <Iniciais nome={p.full_name} />
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">{p.full_name}</p>
                  <p className="text-meta text-apoio truncate">{[mats[p.id] ? nomePrograma(mats[p.id].programs) : null, idadeEm(p.birth_date) ? `${idadeEm(p.birth_date)} anos` : null, ].filter(Boolean).join(' · ')}</p>
                  {pendentes(p.id).length > 0 && <div className="mt-1">{seloPend(p.id)}</div>}
                </div>
                <ChevronRight className="w-4 h-4 text-apoio/60" strokeWidth={1.6} />
              </Link>
            </li>
          ))}
        </ul>
        {lista && (cond || !ligados.length) && filtrada.length === 0 && (
          <div className="p-5">
            <Vazio titulo={busca ? 'Nenhum resultado' : lista.length ? 'Ninguém neste filtro' : 'Nenhuma paciente ainda'}
              texto={busca ? 'Tente outro nome ou e-mail.' : lista.length ? undefined : 'Cadastre a primeira paciente. O acesso é criado na hora, com a senha padrão.'}
              acao={!lista.length ? <Botao tamanho="sm" onClick={novaPaciente}><Plus className="w-4 h-4" />Nova paciente</Botao> : undefined} />
          </div>
        )}
        {(!lista || (!cond && ligados.length > 0)) && <div className="p-5 text-corpo text-apoio">Carregando</div>}
      </section>

      <Folha aberto={abrir} titulo="Nova paciente" sub={`O acesso é criado na hora com a senha padrão ${SENHA_PADRAO}. No primeiro acesso ela cria a própria senha.`} onFechar={() => setAbrir(false)}>
        {criado ? <AcessoPronto nome={criado.nome} email={criado.email} senha={criado.senha} telefone={criado.telefone} onFechar={() => setAbrir(false)} /> : (
        <form onSubmit={enviar} className="flex flex-col gap-4">
          <Campo id="p-nome" label="Nome completo" required value={f.full_name} onChange={e => setF({ ...f, full_name: e.target.value })} />
          <Campo id="p-email" label="E-mail" type="email" required value={f.email} onChange={e => setF({ ...f, email: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Campo id="p-tel" label="Telefone" inputMode="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} />
            <Campo id="p-nasc" label="Nascimento" type="date" value={f.birth_date} onChange={e => setF({ ...f, birth_date: e.target.value })} />
          </div>
          <Selecao id="p-local" label="Local de atendimento" value={f.location} onChange={e => setF({ ...f, location: e.target.value })}>
            <option value="equilibre">Clínica Equilibre</option>
            <option value="spinel">Instituto Espinel</option>
          </Selecao>
          {msg?.t === 'erro' && <Aviso tipo="erro">{msg.m}</Aviso>}
          <Botao type="submit" disabled={enviando} className="mt-2 w-full"><Plus className="w-4 h-4" strokeWidth={1.8} />{enviando ? 'Criando acesso' : 'Cadastrar paciente'}</Botao>
        </form>)}
      </Folha>
    </div>
  )
}

const PERMS: Array<[string, string, string]> = [
  ['can_manage_patients', 'Cadastrar pacientes', 'Cria fichas e acessos'],
  ['can_upload_measurements', 'Lançar medidas e exames', 'Bioimpedância, circunferências, exames'],
  ['can_answer_checkins', 'Responder check-ins', 'Atende a fila sem sinalização'],
  ['can_view_clinical', 'Ver dados clínicos', 'Acesso a todas as fichas'],
  ['is_partner', 'Parceiro', 'Vê só as pacientes vinculadas'],
]

type Membro = { id: string; full_name: string | null; email: string | null; active: boolean; team_permissions: Record<string, boolean | string | null> | null }

export function Chave({ ligado, aoTrocar, rotulo }: { ligado: boolean; aoTrocar: () => void; rotulo: string }) {
  return (
    <button role="switch" aria-checked={ligado} aria-label={rotulo} onClick={aoTrocar}
      className={`relative w-9 h-5 rounded-full shrink-0 transition-colors ${ligado ? 'bg-oliva' : 'bg-controle'}`}>
      <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow-sm transition-transform ${ligado ? 'translate-x-4' : ''}`} />
    </button>
  )
}

export function Equipe() {
  const [lista, setLista] = useState<Membro[] | null>(null)
  const [abrir, setAbrir] = useState(false)
  const vazio = () => ({ full_name: '', email: '', perms: {} as Record<string, boolean>, partner_specialty: '' })
  const [f, setF] = useState(vazio)
  const [msg, setMsg] = useState<{ t: 'ok' | 'erro'; m: string } | null>(null)
  const [criado, setCriado] = useState<{ nome: string; email: string; senha: string } | null>(null)
  const adicionar = () => { setF(vazio()); setCriado(null); setMsg(null); setAbrir(true) }

  const carregar = () => supabase.from('profiles').select('id, full_name, email, active, team_permissions(*)').eq('role', 'equipe').order('full_name')
    .then(({ data }) => setLista((data as unknown as Membro[]) ?? []))
  useEffect(() => { carregar() }, [])

  async function enviar(e: FormEvent) {
    e.preventDefault(); setMsg(null)
    try {
      await convidar({ role: 'equipe', full_name: f.full_name, email: f.email, perms: { ...f.perms, partner_specialty: f.partner_specialty }, senha: SENHA_PADRAO })
      setCriado({ nome: f.full_name, email: f.email, senha: SENHA_PADRAO }); carregar()
    } catch (err) { setMsg({ t: 'erro', m: (err as Error).message }) }
  }
  async function alternar(m: Membro, k: string) {
    await supabase.from('team_permissions').upsert({ user_id: m.id, [k]: !m.team_permissions?.[k] }); carregar()
  }
  async function acesso(m: Membro) {
    await supabase.from('profiles').update({ active: !m.active }).eq('id', m.id); carregar()
  }

  return (
    <div className="flex flex-col gap-6">
      <Titulo sub="Cada pessoa vê apenas o que a função dela exige. Toda abertura de ficha fica registrada."
        acao={<Botao onClick={adicionar}><Plus className="w-4 h-4" strokeWidth={1.8} />Adicionar pessoa</Botao>}>Equipe e acessos</Titulo>
      {msg && <Aviso tipo={msg.t}>{msg.m}</Aviso>}

      {lista && lista.length === 0 && (
        <div className="grid lg:grid-cols-[320px_1fr] gap-x-10 gap-y-4">
          <div>
            <h2 className="titulo-bloco flex items-center gap-2.5"><Icone tema="pessoas" fundo tamanho={36} />Quem pode fazer o quê</h2>
            <p className="text-corpo text-apoio mt-1">Você escolhe as permissões de cada pessoa ao cadastrar e pode mudar depois.</p>
          </div>
          <div className="painel-tom p-4 flex flex-col gap-1">
            {PERMS.map(([, r, d]) => (
              <div key={r} className="flex items-baseline justify-between gap-4 py-2"><span className="text-corpo">{r}</span><span className="text-meta text-apoio text-right">{d}</span></div>
            ))}
            <div className="pt-3"><Vazio titulo="Nenhuma pessoa na equipe ainda" texto="Cadastre assistentes e parceiros." acao={<Botao tamanho="sm" variante="linha" onClick={adicionar}>Adicionar pessoa</Botao>} /></div>
          </div>
        </div>
      )}

      {lista && lista.length > 0 && (
        <div className="grid md:grid-cols-2 gap-4">
          {lista.map(m => (
            <article key={m.id} className={`cartao p-5 flex flex-col gap-4 ${m.active ? '' : 'opacity-60'}`}>
              <div className="flex items-center gap-3">
                <Iniciais nome={m.full_name ?? m.email} className="w-10 h-10 text-[14px]" />
                <div className="min-w-0 flex-1">
                  <p className="titulo-bloco truncate">{m.full_name ?? m.email}</p>
                  <p className="text-meta text-apoio truncate">{m.email}</p>
                </div>
                {m.active ? <Selo tom="ok">Ativo</Selo> : <Selo>Suspenso</Selo>}
              </div>
              <ul className="painel-tom px-4 py-1">
                {PERMS.map(([k, r, d]) => (
                  <li key={k} className="flex items-center gap-4 py-2.5 border-b border-borda/70 last:border-0">
                    <div className="flex-1 min-w-0"><p className="text-corpo">{r}</p><p className="text-meta text-apoio">{d}</p></div>
                    <Chave ligado={!!m.team_permissions?.[k]} aoTrocar={() => alternar(m, k)} rotulo={r} />
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button onClick={() => acesso(m)} className="text-corpo text-apoio hover:text-terracota">{m.active ? 'Suspender acesso' : 'Reativar acesso'}</button>
                {m.active && m.email && <TrocarSenha role="equipe" nome={m.full_name ?? m.email} email={m.email} />}
              </div>
            </article>
          ))}
        </div>
      )}

      <Folha aberto={abrir} titulo="Adicionar pessoa" sub={`O acesso é criado na hora com a senha padrão ${SENHA_PADRAO}. No primeiro acesso a pessoa cria a própria senha.`} onFechar={() => setAbrir(false)}>
        {criado ? <AcessoPronto nome={criado.nome} email={criado.email} senha={criado.senha} role="equipe" onFechar={() => setAbrir(false)} /> : (
        <form onSubmit={enviar} className="flex flex-col gap-4">
          <Campo id="e-nome" label="Nome" required value={f.full_name} onChange={e => setF({ ...f, full_name: e.target.value })} />
          <Campo id="e-email" label="E-mail" type="email" required value={f.email} onChange={e => setF({ ...f, email: e.target.value })} />
          <fieldset className="flex flex-col gap-2 mt-1">
            <legend className="text-corpo font-medium mb-2">O que pode fazer</legend>
            {PERMS.map(([k, r, d]) => (
              <label key={k} className={`flex gap-3 items-start p-3 rounded-lg border cursor-pointer transition-colors ${f.perms[k] ? 'border-cafe/60 bg-folha' : 'border-borda hover:border-controle'}`}>
                <input type="checkbox" className="mt-0.5 w-4 h-4 accent-cafe" checked={!!f.perms[k]} onChange={e => setF({ ...f, perms: { ...f.perms, [k]: e.target.checked } })} />
                <span><span className="block text-corpo">{r}</span><span className="block text-meta text-apoio mt-0.5">{d}</span></span>
              </label>
            ))}
          </fieldset>
          {f.perms.is_partner && <Campo id="e-esp" label="Especialidade" placeholder="Ex.: nutricionista" value={f.partner_specialty} onChange={e => setF({ ...f, partner_specialty: e.target.value })} />}
          {msg?.t === 'erro' && <Aviso tipo="erro">{msg.m}</Aviso>}
          <Botao type="submit" className="w-full mt-2"><Plus className="w-4 h-4" strokeWidth={1.8} />Criar acesso</Botao>
        </form>)}
      </Folha>
    </div>
  )
}


