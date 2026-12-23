import { FOME, GERAL, HIDRATACAO, MEDICACAO, MOTIVO_THM, PROTEINA, SANGRAMENTO, rotulo, type CheckinV2 } from '../../lib/checkin'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Check, ChevronDown, Plus, Trash2, X } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { linhasObesidade, type CheckinObesidade } from '../../lib/checkin-obesidade'
import { EvolucaoObesidade, Sugestoes } from './obesidade'
import { MatrizConsulta, PerfilDiabetesBloco } from './diabetes'
import { textoJanela } from '../../lib/diabetes'
import { linhasMensal, paraRevisao, type CheckinMensal } from '../../lib/checkin-mensal'
import { DIAS_SEMANA, PILARES, STATUS_META, semana, type Marcacao, type Meta } from '../../lib/metas'
import { SECOES, textoResposta, visivel, type Avaliacao } from '../../lib/avaliacao'
import { useAuth } from '../../auth/AuthProvider'
import { Aviso, Bloco, Botao, Selo, Vazio } from '../../components/ui'
import { dataBR } from '../../lib/faixas'
import { COR, Icone, type Tema } from '../../components/icones'
import {
  ACAO_MATRICULA, ADESAO, LOCAL, SEL_MATRICULA, STATUS_ENCONTRO, STATUS_MATRICULA, TIPO_ITEM, dataHora, dia, fase, hojeISO, mesDoPrograma, modulos, nomePrograma, textoFase,
  type Checkin, type Encontro, type EventoMatricula, type ItemProtocolo, type Linha, type Matricula, type Programa, type Protocolo,
} from '../../lib/programa'

const TEMA_ITEM: Record<ItemProtocolo['tipo'], Tema> = { medicacao: 'protocolo', habito: 'atividade', exame: 'evolucao', orientacao: 'checkin' }
const preco = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })

export function AbaPrograma({ pid, nome, podeGerir, clinico, aoEncerrar }:
  { pid: string; nome: string; podeGerir: boolean; clinico: boolean; aoEncerrar: () => void }) {
  const [mat, setMat] = useState<Matricula | null | undefined>(undefined)
  const [todosEncontros, setEncontros] = useState<Encontro[]>([])
  const [todosCheckins, setCheckins] = useState<Checkin[]>([])
  const [eventos, setEventos] = useState<EventoMatricula[]>([])
  const [nova, setNova] = useState(false)

  const carregar = useCallback(() => {
    supabase.from('enrollments').select(SEL_MATRICULA).eq('patient_id', pid).order('created_at', { ascending: false }).limit(1).maybeSingle()
      .then(({ data }) => {
        const m = (data as Matricula) ?? null
        setMat(m); setNova(false)
        if (m) supabase.from('enrollment_events').select('*, profiles:author(full_name)').eq('enrollment_id', m.id).order('at', { ascending: false })
          .then(({ data: ev }) => setEventos((ev as EventoMatricula[]) ?? []))
      })
    supabase.from('encounters').select('*').eq('patient_id', pid).order('target_date').then(({ data }) => setEncontros((data as Encontro[]) ?? []))
    supabase.from('checkins').select('*').eq('patient_id', pid).order('due_date').then(({ data }) => setCheckins((data as Checkin[]) ?? []))
  }, [pid])
  useEffect(carregar, [carregar])

  if (mat === undefined) return <p className="text-corpo text-apoio">Carregando</p>
  const encerrada = mat && (mat.status === 'concluida' || mat.status === 'cancelada')
  if (!mat || (nova && encerrada)) return podeGerir ? <NovaMatricula pid={pid} aoSalvar={carregar} /> : <Aviso>Esta paciente ainda não foi matriculada em um programa.</Aviso>

  const trilha = !!mat.programs?.schedule
  const linhaSlug = mat.programs?.program_lines?.slug
  const obes = linhaSlug === 'obesidade'
  const diab = linhaSlug === 'diabetes'
  const enc = mat.programs?.program_lines ? mat.programs : null
  if (mat.status === 'rascunho' || mat.status === 'aguardando')
    return <div className="flex flex-col gap-4">
      <Aviso>{nomePrograma(enc ?? mat.programs)} · {STATUS_MATRICULA[mat.status]}. A agenda de consultas e check-ins é criada quando o acompanhamento começa.</Aviso>
      {podeGerir && <Iniciar mat={mat} aoSalvar={carregar} />}
      <Historico eventos={eventos} planos={modulos(mat).matriz} />
    </div>

  const encontros = todosEncontros.filter(e => e.enrollment_id === mat.id)
  const checkins = todosCheckins.filter(c => c.enrollment_id === mat.id)
  const { mes, total } = mesDoPrograma(mat)
  const ff = fase(mat)
  const respondidos = checkins.filter(c => c.status === 'respondido' || c.status === 'atendido').length
  const vencidos = checkins.filter(c => c.due_date <= hojeISO()).length
  const ativa = mat.status === 'ativa'

  return (
    <div className="flex flex-col gap-4">
      {encerrada && podeGerir && <div className="flex items-center gap-3"><Aviso>Programa {STATUS_MATRICULA[mat.status].toLowerCase()}. Os dados abaixo são da última matrícula.</Aviso>
        <Botao variante="linha" tamanho="sm" onClick={() => setNova(true)}><Plus className="w-4 h-4" />Nova matrícula</Botao></div>}
      <section aria-label="Resumo do programa" className="rounded-lg border border-borda overflow-hidden grid grid-cols-2 lg:grid-cols-4 gap-px bg-borda">
        <div className="bg-folha px-5 py-4"><p className="rotulo">{mat.programs?.program_lines?.name ?? 'Programa'}</p><p className="text-bloco font-medium mt-1.5">{mat.programs?.name.replace(/^Longevidade /, 'Plano ')}</p><p className="text-meta text-apoio">{dataBR(mat.start_date)} a {dataBR(mat.end_date)}</p></div>
        <div className="bg-folha px-5 py-4"><p className="rotulo">Momento</p><p className="numero mt-1">{!ativa ? STATUS_MATRICULA[mat.status] : <>Mês {mes}<span className="text-meta text-apoio"> de {total}</span></>}</p>
          <div className="mt-2 flex gap-1" aria-hidden="true">{Array.from({ length: total }, (_, i) => <span key={i} className={`h-1 flex-1 rounded-full ${i < mes ? 'bg-cafe' : 'bg-tom'}`} />)}</div>
          {ff && <p className="text-meta text-apoio mt-1.5">{textoFase(mat)}</p>}</div>
        <div className="bg-folha px-5 py-4"><p className="rotulo">{diab ? 'Consultas' : 'Encontros'}</p><p className="numero mt-1">{encontros.filter(e => e.status === 'realizado').length}<span className="text-meta text-apoio"> de {encontros.filter(e => e.status !== 'cancelado').length} realizados</span></p></div>
        <div className="bg-folha px-5 py-4"><p className="rotulo">Adesão aos check-ins</p><p className="numero mt-1">{vencidos ? Math.round((respondidos / vencidos) * 100) : 0}%<span className="text-meta text-apoio"> · {respondidos} de {vencidos}</span></p></div>
      </section>

      <div className="grid xl:grid-cols-12 gap-4 items-start">
        <div className="xl:col-span-7 flex flex-col gap-4">
          <Encontros lista={encontros} pid={pid} podeGerir={podeGerir} encerrada={!!encerrada} clinico={clinico} aoMudar={carregar} />
          {obes && <EvolucaoObesidade pid={pid} mat={mat} />}
          {obes && <Metas pid={pid} mat={mat} podeEditar={!encerrada} />}
          {obes && <AvaliacaoPainel pid={pid} podeRevisar={podeGerir} />}
          {trilha && clinico && <MapaAnexo pid={pid} mat={mat} />}
          {clinico && <Protocolos pid={pid} podeEditar={!encerrada} />}
        </div>
        <div className="xl:col-span-5 flex flex-col gap-4">
          {diab && clinico && <PerfilDiabetesBloco pid={pid} podeEditar={!encerrada} />}
          {obes && <Sugestoes pid={pid} podeDecidir={podeGerir} />}
          {trilha && podeGerir && !encerrada && <TrilhaFase mat={mat} aoMudar={carregar} />}
          {obes && podeGerir && !encerrada && <Combinados mat={mat} aoMudar={carregar} />}
          <LinhaCheckins lista={checkins} />
          {trilha && <Historico eventos={eventos} planos={diab} />}
          {podeGerir && !encerrada && <Encerrar pid={pid} nome={nome} mat={mat} aoEncerrar={() => { carregar(); aoEncerrar() }} />}
        </div>
      </div>
    </div>
  )
}

function usePlanos() {
  const [linhas, setLinhas] = useState<Linha[]>([])
  const [planos, setPlanos] = useState<Programa[]>([])
  useEffect(() => {
    supabase.from('program_lines').select('*').eq('active', true).order('sort').then(({ data }) => setLinhas((data as Linha[]) ?? []))
    supabase.from('programs').select('*, program_lines(*)').eq('active', true).order('sort').then(({ data }) => setPlanos((data as Programa[]) ?? []))
  }, [])
  return { linhas, planos }
}
const somaMeses = (d: string, n: number) => { const x = dia(d); x.setMonth(x.getMonth() + n); return x.toISOString().slice(0, 10) }

function Planos({ planos, sel, setSel }: { planos: Programa[]; sel: string; setSel: (id: string) => void }) {
  return (
    <div role="radiogroup" aria-label="Plano ou trilha" className="grid sm:grid-cols-3 gap-2">
      {planos.map(x => (
        <button key={x.id} role="radio" aria-checked={sel === x.id} onClick={() => setSel(x.id)}
          className={`text-left rounded-lg border p-3.5 transition-colors ${sel === x.id ? 'border-cafe bg-folha' : 'border-borda bg-folha/70 hover:border-controle'}`}>
          <p className="text-corpo font-medium">{x.name.replace(/^Longevidade /, '')}</p>
          <p className="text-meta text-apoio mt-0.5">{x.duration_months} meses{x.schedule && 'consultas' in x.schedule ? ` · ${x.encounters} consultas` : x.active_months ? ` · ${x.active_months} de fase ativa` : ` · ${x.encounters} encontros${x.slug === 'completo' ? ' + parceiros' : ''}`}</p>
          {x.description && <p className="text-meta text-apoio mt-1.5">{x.description}</p>}
          {x.price_cents > 0 && <p className="text-corpo tabular-nums mt-2">{preco(x.price_cents)}</p>}
        </button>
      ))}
    </div>
  )
}

function NovaMatricula({ pid, aoSalvar }: { pid: string; aoSalvar: () => void }) {
  const { linhas, planos } = usePlanos()
  const [linha, setLinha] = useState('')
  const [sel, setSel] = useState('')
  const [inicio, setInicio] = useState(hojeISO())
  const [aguardar, setAguardar] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const l = linhas.find(x => x.id === linha) ?? (linhas.length === 1 ? linhas[0] : undefined)
  const doPrograma = planos.filter(x => x.line_id === l?.id)
  const p = doPrograma.find(x => x.id === sel)
  const comTrilha = !!doPrograma[0]?.schedule
  const fim = p ? somaMeses(inicio, p.duration_months) : null

  async function salvar() {
    if (!p || !fim) return
    setErro(null)
    const espera = comTrilha && aguardar
    const { error } = await supabase.from('enrollments').insert({
      patient_id: pid, program_id: p.id, start_date: inicio, end_date: fim,
      status: espera ? 'aguardando' : 'ativa', active_end_date: p.active_months ? somaMeses(inicio, p.active_months) : null,
    })
    if (!error) await supabase.from('patients').update({ status: 'ativa', closed_at: null, closed_reason: null }).eq('id', pid).eq('status', 'encerrada')
    if (error) return setErro(error.message.includes('enrollments_uma_aberta') ? 'Esta paciente já tem um programa em andamento. Encerre o atual antes de matricular em outro.' : 'Não foi possível matricular. Tente de novo.')
    aoSalvar()
  }

  return (
    <div className="grid lg:grid-cols-[320px_1fr] gap-x-10 gap-y-4">
      <div>
        <h2 className="titulo-bloco flex items-center gap-2.5"><Icone tema="protocolo" fundo tamanho={36} />Matricular no programa</h2>
        <p className="text-corpo text-apoio mt-1">Cada paciente participa de um programa por vez. A agenda de encontros e check-ins segue o plano ou a trilha escolhida.</p>
      </div>
      <div className="painel-tom p-4 flex flex-col gap-3">
        <div role="radiogroup" aria-label="Programa" className="flex flex-wrap gap-2">
          {linhas.map(x => (
            <button key={x.id} role="radio" aria-checked={l?.id === x.id} onClick={() => { setLinha(x.id); setSel('') }}
              className={`rounded-full border px-4 h-9 text-corpo transition-colors ${l?.id === x.id ? 'border-cafe bg-cafe text-creme' : 'border-borda bg-folha hover:border-controle'}`}>{x.name}</button>
          ))}
        </div>
        {l && <>
          {l.description && <p className="text-meta text-apoio">{l.description}</p>}
          <Planos planos={doPrograma} sel={sel} setSel={setSel} />
          {comTrilha && l.slug === 'diabetes' && <p className="text-meta text-apoio">Todo paciente faz a mesma avaliação de entrada. O plano define a duração e as reavaliações, e pode ser trocado depois com justificativa, por exemplo do Ajuste para o Anual.</p>}
          {comTrilha && l.slug === 'obesidade' && <p className="text-meta text-apoio">A trilha é decisão clínica: considere gravidade, complicações, reganho, comportamento alimentar e limitações, e não só o IMC. Ela pode ser trocada depois, com justificativa.</p>}
          {comTrilha && (
            <div role="radiogroup" aria-label="Situação" className="flex flex-col gap-1.5">
              <label className="flex items-start gap-2 text-corpo"><input type="radio" className="mt-1 accent-cafe" checked={aguardar} onChange={() => setAguardar(true)} />Aguardando avaliação inicial: a agenda é criada quando a médica iniciar o acompanhamento.</label>
              <label className="flex items-start gap-2 text-corpo"><input type="radio" className="mt-1 accent-cafe" checked={!aguardar} onChange={() => setAguardar(false)} />Iniciar agora, com a agenda {l.slug === 'diabetes' ? 'do plano' : 'da trilha'} a partir da data abaixo.</label>
            </div>
          )}
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1.5"><span className="text-corpo font-medium">Início{comTrilha && aguardar ? ' previsto' : ''}</span>
              <input type="date" value={inicio} onChange={e => setInicio(e.target.value)} className="campo w-auto" /></label>
            {fim && <p className="text-corpo text-apoio pb-3">Termina em {dataBR(fim)}{p?.active_months ? ` · ${(l.modules.fases?.ativa ?? 'fase ativa').toLowerCase()} até ${dataBR(somaMeses(inicio, p.active_months))}` : ''}</p>}
            <Botao className="ml-auto" disabled={!p} onClick={salvar}>Matricular</Botao>
          </div>
        </>}
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
      </div>
    </div>
  )
}

/** Matrícula aguardando avaliação: a médica confirma a trilha e a data de início. */
function Iniciar({ mat, aoSalvar }: { mat: Matricula; aoSalvar: () => void }) {
  const { planos } = usePlanos()
  const [sel, setSel] = useState(mat.program_id)
  const [inicio, setInicio] = useState(hojeISO())
  const [erro, setErro] = useState<string | null>(null)
  const doPrograma = planos.filter(x => x.line_id === mat.programs?.line_id)
  const p = doPrograma.find(x => x.id === sel)
  async function iniciar() {
    setErro(null)
    const { error } = await supabase.rpc('mudar_matricula', { p_id: mat.id, p_acao: 'ativar', p_motivo: '', p_trilha: sel, p_data: inicio })
    if (error) return setErro(error.message)
    aoSalvar()
  }
  return (
    <Bloco icone={<Icone tema="protocolo" fundo tamanho={36} />} titulo="Iniciar acompanhamento" sub={`Depois da avaliação inicial, confirme ${modulos(mat).matriz ? 'o plano' : 'a trilha'} e a data de início.`}>
      <div className="flex flex-col gap-3">
        <Planos planos={doPrograma} sel={sel} setSel={setSel} />
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1.5"><span className="text-corpo font-medium">Início</span>
            <input type="date" value={inicio} onChange={e => setInicio(e.target.value)} className="campo w-auto" /></label>
          {p && <p className="text-corpo text-apoio pb-3">{p.active_months ? `${modulos(mat).fases.ativa} até ${dataBR(somaMeses(inicio, p.active_months))} · ` : ''}termina em {dataBR(somaMeses(inicio, p.duration_months))}</p>}
          <Botao className="ml-auto" disabled={!p} onClick={iniciar}>Iniciar e gerar a agenda</Botao>
        </div>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
      </div>
    </Bloco>
  )
}

const ACOES: Array<[string, string, string]> = [
  ['trilha', 'Trocar a trilha', 'A agenda futura é refeita pela nova trilha, a partir de hoje.'],
  ['antecipar_manutencao', 'Antecipar a manutenção', 'Meta atingida ou platô de peso por 2 a 3 meses. A manutenção começa na data escolhida.'],
  ['prolongar_ativa', 'Prolongar a fase ativa', 'Meta não atingida ou ajuste de dose em curso. Informe o novo fim da fase ativa.'],
  ['voltar_ativa', 'Voltar à fase ativa', 'Reganho de 5% ou mais do peso, ou piora de complicação. Informe até quando vai a nova fase ativa.'],
  ['pausar', 'Pausar', 'Os check-ins futuros são suspensos. O prazo não se estende sozinho.'],
  ['retomar', 'Retomar', 'A agenda é refeita a partir de hoje. Se quiser estender o término, informe a nova data.'],
  ['prazo', 'Alterar o término', 'Muda a data de término do acompanhamento.'],
]

function TrilhaFase({ mat, aoMudar }: { mat: Matricula; aoMudar: () => void }) {
  const { planos: todos } = usePlanos()
  const [acao, setAcao] = useState('')
  const [motivo, setMotivo] = useState('')
  const [data, setData] = useState('')
  const [trilha, setTrilha] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const pausada = mat.status === 'pausada'
  const ff = fase(mat)
  const planos = modulos(mat).matriz
  const opcoes = ACOES.filter(([k]) => pausada ? k === 'retomar' || k === 'prazo' || k === 'trilha'
    : k !== 'retomar' && (ff?.fase === 'ativa' ? k !== 'voltar_ativa' : k !== 'antecipar_manutencao' && k !== 'prolongar_ativa'))
    .filter(([k]) => !planos || ['trilha', 'pausar', 'retomar', 'prazo'].includes(k))
    .map(([k, r, t]): [string, string, string] => planos && k === 'trilha' ? [k, 'Trocar o plano', 'A agenda futura é refeita pelo novo plano, a partir de hoje. Consultas já feitas continuam valendo e não se repetem.'] : [k, r, t])
  const pedeData = ['antecipar_manutencao', 'prolongar_ativa', 'voltar_ativa', 'retomar', 'prazo'].includes(acao)
  const atual = ACOES.find(a => a[0] === acao)

  async function aplicar() {
    setErro(null)
    const { error } = await supabase.rpc('mudar_matricula', { p_id: mat.id, p_acao: acao, p_motivo: motivo, p_trilha: acao === 'trilha' ? trilha : null, p_data: data || null })
    if (error) return setErro(error.message)
    setAcao(''); setMotivo(''); setData(''); aoMudar()
  }

  return (
    <Bloco icone={<Icone tema="evolucao" fundo tamanho={36} />} titulo={planos ? 'Plano' : 'Trilha e fase'}
      sub={`${mat.programs?.name}${pausada ? ' · pausada' : ff ? ` · ${textoFase(mat)}` : ''}`}>
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1.5"><span className="text-corpo font-medium">Mudança</span>
          <select value={acao} onChange={e => { setAcao(e.target.value); setErro(null) }} className="campo">
            <option value="">Escolha</option>{opcoes.map(([k, r]) => <option key={k} value={k}>{r}</option>)}
          </select></label>
        {atual && <p className="text-meta text-apoio">{atual[2]}</p>}
        {acao === 'trilha' && <select value={trilha} onChange={e => setTrilha(e.target.value)} className="campo" aria-label={planos ? 'Novo plano' : 'Nova trilha'}>
          <option value="">{planos ? 'Novo plano' : 'Nova trilha'}</option>{todos.filter(x => x.line_id === mat.programs?.line_id && x.id !== mat.program_id).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>}
        {pedeData && <label className="flex flex-col gap-1.5"><span className="text-corpo font-medium">{acao === 'antecipar_manutencao' ? 'Início da manutenção (vazio: hoje)' : acao === 'retomar' ? 'Novo término (opcional)' : acao === 'prazo' ? 'Novo término' : 'Novo fim da fase ativa'}</span>
          <input type="date" value={data} onChange={e => setData(e.target.value)} className="campo w-auto" /></label>}
        {acao && <label className="flex flex-col gap-1.5"><span className="text-corpo font-medium">Justificativa</span>
          <textarea value={motivo} onChange={e => setMotivo(e.target.value)} rows={2} className="campo" placeholder="Fica registrada no histórico" /></label>}
        {acao && <Botao className="self-end" disabled={!motivo.trim() || (acao === 'trilha' && !trilha)} onClick={aplicar}>Aplicar</Botao>}
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
      </div>
    </Bloco>
  )
}

const META_VAZIA = { descricao: '', pilar: 'movimento' as Meta['pilar'], dias: [] as number[], valor_inicial: '', alvo: '', unidade: '', prazo: '', responsavel: '', barreiras: '', apoio: '', revisao: '' }

/** Metas compartilhadas: até três ativas, escritas com a paciente. Ajustar não é falhar. */
function Metas({ pid, mat, podeEditar }: { pid: string; mat: Matricula; podeEditar: boolean }) {
  const [lista, setLista] = useState<Meta[]>([])
  const [marcas, setMarcas] = useState<Marcacao[]>([])
  const [edit, setEdit] = useState<string | 'nova' | null>(null)
  const [f, setF] = useState(META_VAZIA)
  const [erro, setErro] = useState<string | null>(null)
  const carregar = useCallback(() => {
    supabase.from('goals').select('*').eq('patient_id', pid).order('created_at').then(({ data }) => setLista((data as Meta[]) ?? []))
    supabase.from('goal_checks').select('goal_id, day').eq('patient_id', pid).gte('day', semana()[0].iso).then(({ data }) => setMarcas((data as Marcacao[]) ?? []))
  }, [pid])
  useEffect(carregar, [carregar])
  const ativas = lista.filter(m => m.status === 'ativa')
  const outras = lista.filter(m => m.status !== 'ativa')
  const dias = semana()

  function abrir(m?: Meta) {
    setErro(null)
    if (!m) { setF(META_VAZIA); return setEdit('nova') }
    setF({ descricao: m.descricao, pilar: m.pilar, dias: m.dias, valor_inicial: m.valor_inicial ?? '', alvo: m.alvo ?? '', unidade: m.unidade ?? '', prazo: m.prazo ?? '',
      responsavel: m.responsavel ?? '', barreiras: m.barreiras ?? '', apoio: m.apoio ?? '', revisao: m.revisao ?? '' })
    setEdit(m.id)
  }
  async function salvar() {
    setErro(null)
    const dados = { ...f, prazo: f.prazo || null, revisao: f.revisao || null, patient_id: pid, enrollment_id: mat.id }
    const { error } = edit === 'nova' ? await supabase.from('goals').insert(dados) : await supabase.from('goals').update(dados).eq('id', edit!)
    if (error) return setErro(error.message.includes('limite') ? 'Já há três metas ativas. Pause ou conclua uma antes de criar outra.' : 'Não foi possível salvar.')
    setEdit(null); carregar()
  }
  async function status(m: Meta, st: Meta['status']) {
    const { error } = await supabase.from('goals').update({ status: st }).eq('id', m.id)
    if (error) setErro(error.message.includes('limite') ? 'Já há três metas ativas.' : 'Não foi possível mudar.')
    carregar()
  }
  const campoTxt = (k: keyof typeof f, r: string, dica?: string) => (
    <label className="flex flex-col gap-1 text-meta text-apoio">{r}<input value={f[k] as string} placeholder={dica} onChange={e => setF({ ...f, [k]: e.target.value })} className="campo" /></label>
  )

  return (
    <Bloco icone={<Icone tema="atividade" fundo tamanho={36} />} titulo="Metas" sub="Até três ativas, com as palavras da paciente. Ela vê as ativas no cartão Minha semana."
      acao={podeEditar && ativas.length < 3 && edit === null ? <Botao variante="linha" tamanho="sm" onClick={() => abrir()}><Plus className="w-4 h-4" />Nova meta</Botao> : undefined}>
      <div className="flex flex-col gap-3">
        {edit && (
          <div className="painel-tom p-3 flex flex-col gap-3">
            {campoTxt('descricao', 'O quê, quando e onde', 'Caminhar 15 minutos depois do almoço')}
            <label className="flex flex-col gap-1 text-meta text-apoio">Pilar
              <select value={f.pilar} onChange={e => setF({ ...f, pilar: e.target.value as Meta['pilar'] })} className="campo">{Object.entries(PILARES).map(([k, r]) => <option key={k} value={k}>{r}</option>)}</select></label>
            <div className="flex flex-col gap-1"><span className="text-meta text-apoio">Dias combinados (vazio: qualquer dia)</span>
              <div className="flex gap-1">{DIAS_SEMANA.map((d, i) => {
                const on = f.dias.includes(i)
                return <button key={d} type="button" aria-pressed={on} onClick={() => setF({ ...f, dias: on ? f.dias.filter(x => x !== i) : [...f.dias, i].sort() })}
                  className={`h-9 flex-1 rounded border text-meta ${on ? 'bg-cafe text-creme border-cafe' : 'bg-folha border-borda'}`}>{d}</button>
              })}</div></div>
            <div className="grid grid-cols-3 gap-2">{campoTxt('valor_inicial', 'Valor inicial')}{campoTxt('alvo', 'Alvo')}{campoTxt('unidade', 'Unidade')}</div>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-meta text-apoio">Prazo<input type="date" value={f.prazo} onChange={e => setF({ ...f, prazo: e.target.value })} className="campo" /></label>
              <label className="flex flex-col gap-1 text-meta text-apoio">Revisar em<input type="date" value={f.revisao} onChange={e => setF({ ...f, revisao: e.target.value })} className="campo" /></label>
            </div>
            {campoTxt('responsavel', 'Responsável')}{campoTxt('barreiras', 'Barreiras')}{campoTxt('apoio', 'Apoio necessário')}
            <div className="flex gap-2 justify-end">
              <Botao variante="texto" tamanho="sm" onClick={() => setEdit(null)}><X className="w-4 h-4" />Cancelar</Botao>
              <Botao tamanho="sm" disabled={!f.descricao.trim()} onClick={salvar}>Salvar meta</Botao>
            </div>
          </div>
        )}
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        {!ativas.length && !edit && <p className="text-corpo text-apoio">Nenhuma meta ativa.</p>}
        {ativas.map(m => (
          <div key={m.id} className="border-t border-regra pt-3 first:border-0 first:pt-0">
            <div className="flex items-start gap-3">
              <div className="flex-1 min-w-0">
                <p className="text-corpo font-medium">{m.descricao}</p>
                <p className="text-meta text-apoio">{[PILARES[m.pilar], m.dias.length ? m.dias.map(d => DIAS_SEMANA[d]).join(', ') : null, m.alvo ? `alvo ${m.alvo}${m.unidade ? ` ${m.unidade}` : ''}` : null, m.revisao ? `revisar em ${dataBR(m.revisao)}` : null].filter(Boolean).join(' · ')}</p>
                {(m.barreiras || m.apoio) && <p className="text-meta text-apoio">{[m.barreiras && `Barreiras: ${m.barreiras}`, m.apoio && `Apoio: ${m.apoio}`].filter(Boolean).join(' · ')}</p>}
              </div>
              {podeEditar && <Botao variante="texto" tamanho="sm" onClick={() => abrir(m)}>Ajustar</Botao>}
            </div>
            <div className="mt-2 flex gap-1" aria-label="Últimos sete dias">
              {dias.map(d => <span key={d.iso} title={dataBR(d.iso)} className={`h-6 flex-1 rounded text-[11px] grid place-items-center ${marcas.some(x => x.goal_id === m.id && x.day === d.iso) ? 'bg-oliva text-creme' : 'bg-tom text-apoio'}`}>{DIAS_SEMANA[d.dow][0]}</span>)}
            </div>
            {podeEditar && <div className="mt-2 flex gap-3 text-meta">
              <button className="link" onClick={() => status(m, 'concluida')}>Concluir</button>
              <button className="link" onClick={() => status(m, 'pausada')}>Pausar</button>
            </div>}
          </div>
        ))}
        {outras.length > 0 && <details className="text-meta text-apoio"><summary className="cursor-pointer">Anteriores ({outras.length})</summary>
          <ul className="mt-2 flex flex-col gap-1.5">{outras.map(m => <li key={m.id} className="flex gap-2"><span className="flex-1">{m.descricao} · {STATUS_META[m.status]}</span>
            {podeEditar && m.status === 'pausada' && ativas.length < 3 && <button className="link" onClick={() => status(m, 'ativa')}>Retomar</button>}</li>)}</ul></details>}
      </div>
    </Bloco>
  )
}

type Anexo = { id: string; moment: 'inicio' | 'encerramento' | 'outro'; file_path: string; sent_at: string; note: string | null }
const MOMENTO: Record<Anexo['moment'], string> = { inicio: 'Início do plano', encerramento: 'Encerramento', outro: 'Outro momento' }

/** Mapa em saúde enviado à paciente: no início (depois da primeira consulta) e no encerramento. Fica no app, em Evolução. */
function MapaAnexo({ pid, mat }: { pid: string; mat: Matricula }) {
  const [lista, setLista] = useState<Anexo[]>([])
  const [momento, setMomento] = useState<Anexo['moment']>('inicio')
  const [data, setData] = useState(hojeISO())
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [estado, setEstado] = useState<'' | 'enviando' | 'erro'>('')
  const carregar = useCallback(() => {
    supabase.from('health_map_files').select('*').eq('patient_id', pid).order('sent_at').then(({ data: d }) => setLista((d as Anexo[]) ?? []))
  }, [pid])
  useEffect(carregar, [carregar])
  async function enviar() {
    if (!arquivo) return
    setEstado('enviando')
    const caminho = `${pid}/mapa-${momento}-${Date.now()}.${arquivo.name.split('.').pop()?.toLowerCase() ?? 'pdf'}`
    const up = await supabase.storage.from('clinico').upload(caminho, arquivo, { contentType: arquivo.type })
    if (up.error) return setEstado('erro')
    const { error } = await supabase.from('health_map_files').insert({ patient_id: pid, enrollment_id: mat.id, moment: momento, file_path: caminho, sent_at: data })
    if (error) return setEstado('erro')
    setArquivo(null); setEstado(''); carregar()
  }
  async function abrir(path: string) {
    const { data: d } = await supabase.storage.from('clinico').createSignedUrl(path, 120)
    if (d?.signedUrl) window.open(d.signedUrl, '_blank', 'noopener')
  }
  const falta = (['inicio', 'encerramento'] as const).filter(k => !lista.some(a => a.moment === k))
  return (
    <Bloco icone={<Icone tema="mapa" fundo tamanho={36} />} titulo="Mapa em saúde enviado" sub={falta.length ? `Falta enviar: ${falta.map(k => MOMENTO[k].toLowerCase()).join(' e ')}` : 'Início e encerramento enviados'}>
      <div className="flex flex-col gap-3">
        {lista.map(a => (
          <button key={a.id} onClick={() => abrir(a.file_path)} className="text-left flex items-center gap-2 text-corpo link">{MOMENTO[a.moment]} · enviado em {dataBR(a.sent_at)}</button>
        ))}
        <div className="painel-tom p-3 flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-meta text-apoio">Momento
            <select value={momento} onChange={e => setMomento(e.target.value as Anexo['moment'])} className="campo w-auto">{Object.entries(MOMENTO).map(([k, r]) => <option key={k} value={k}>{r}</option>)}</select></label>
          <label className="flex flex-col gap-1 text-meta text-apoio">Data de envio<input type="date" value={data} onChange={e => setData(e.target.value)} className="campo w-auto" /></label>
          <label className="flex flex-col gap-1 text-meta text-apoio">Arquivo (PDF ou imagem)<input type="file" accept="application/pdf,image/jpeg,image/png" onChange={e => setArquivo(e.target.files?.[0] ?? null)} className="text-meta" /></label>
          <Botao tamanho="sm" disabled={!arquivo || estado === 'enviando'} onClick={enviar}>{estado === 'enviando' ? 'Enviando' : 'Enviar à paciente'}</Botao>
        </div>
        {estado === 'erro' && <Aviso tipo="erro">Não foi possível enviar. Confira o arquivo (até 15 MB) e tente de novo.</Aviso>}
        <p className="text-meta text-apoio">A paciente recebe um e-mail e encontra o arquivo no app, em Evolução.</p>
      </div>
    </Bloco>
  )
}

function Combinados({ mat, aoMudar }: { mat: Matricula; aoMudar: () => void }) {
  const peso = !!mat.settings?.peso_checkin
  async function trocar() {
    await supabase.from('enrollments').update({ settings: { ...(mat.settings ?? {}), peso_checkin: !peso } }).eq('id', mat.id)
    aoMudar()
  }
  return (
    <section className="cartao p-5 flex items-start gap-3" aria-label="Combinados">
      <div className="flex-1"><p className="text-corpo font-medium">Peso no check-in</p>
        <p className="text-meta text-apoio">Só ligue se foi combinado com a paciente e se a balança não faz mal a ela. Mesmo ligado, o peso é opcional.</p></div>
      <button role="switch" aria-checked={peso} onClick={trocar} aria-label="Peso no check-in"
        className={`w-11 h-6 rounded-full shrink-0 relative transition-colors ${peso ? 'bg-cafe' : 'bg-areia'}`}>
        <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-folha transition-all ${peso ? 'left-[22px]' : 'left-0.5'}`} />
      </button>
    </section>
  )
}

/** Avaliação inicial: respostas por bloco, origem do preenchimento e revisão pela equipe. */
function AvaliacaoPainel({ pid, podeRevisar }: { pid: string; podeRevisar: boolean }) {
  const { session } = useAuth()
  const [f, setF] = useState<Avaliacao | null>(null)
  const [abrir, setAbrir] = useState(false)
  const carregar = useCallback(() => {
    supabase.from('intake_forms').select('*').eq('patient_id', pid).order('created_at', { ascending: false }).limit(1).maybeSingle()
      .then(({ data }) => setF((data as Avaliacao) ?? null))
  }, [pid])
  useEffect(carregar, [carregar])
  if (!f) return null
  async function revisar() {
    await supabase.from('intake_forms').update({ reviewed_at: new Date().toISOString(), reviewed_by: session?.user.id }).eq('id', f!.id)
    carregar()
  }
  const origem = f.filled_by === 'familiar' ? `familiar ou cuidador${f.helper_name ? ` (${f.helper_name})` : ''}` : f.filled_by === 'equipe' ? 'equipe' : 'paciente'
  return (
    <Bloco icone={<Icone tema="questionario" fundo tamanho={36} />} titulo="Avaliação inicial"
      sub={f.status === 'enviada' ? `Enviada em ${dataBR(f.submitted_at!)} · preenchida por ${origem}${f.reviewed_at ? ` · revisada em ${dataBR(f.reviewed_at)}` : ''}` : `Em andamento · ${Math.min(f.step, SECOES.length)} de ${SECOES.length} partes`}
      acao={<Botao variante="linha" tamanho="sm" onClick={() => setAbrir(!abrir)}>{abrir ? 'Fechar' : 'Ver respostas'}</Botao>}>
      <div className="flex flex-col gap-4">
        <p className="text-meta text-apoio">Relato da paciente. Os dados confirmados pela equipe ficam no atendimento e nos exames.</p>
        {abrir && SECOES.map(s => {
          const r = f.answers?.[s.k]
          const linhas = s.campos.filter(c => visivel(c, r)).map(c => [c.rotulo, textoResposta(r?.[c.k])] as const).filter(([, v]) => v)
          if (!linhas.length) return null
          return (
            <div key={s.k}>
              <p className="rotulo mb-1">{s.titulo}</p>
              {linhas.map(([q, v]) => <Linha key={q} r={q}>{v}</Linha>)}
            </div>
          )
        })}
        {podeRevisar && f.status === 'enviada' && !f.reviewed_at && <Botao className="self-start" tamanho="sm" onClick={revisar}><Check className="w-4 h-4" />Marcar como revisada</Botao>}
      </div>
    </Bloco>
  )
}

function Historico({ eventos, planos = false }: { eventos: EventoMatricula[]; planos?: boolean }) {
  if (!eventos.length) return null
  return (
    <Bloco icone={<Icone tema="evolucao" fundo tamanho={36} />} titulo="Histórico da matrícula" semPad>
      <ul className="pb-2">
        {eventos.map(e => (
          <li key={e.id} className="px-5 py-2.5 border-t border-regra">
            <p className="text-corpo font-medium">{planos && e.kind === 'trilha' ? 'Plano alterado' : ACAO_MATRICULA[e.kind] ?? e.kind}</p>
            {e.reason && <p className="text-corpo">{e.reason}</p>}
            <p className="text-meta text-apoio">{dataHora(e.at)}{e.profiles?.full_name ? ` · ${e.profiles.full_name}` : ''}</p>
          </li>
        ))}
      </ul>
    </Bloco>
  )
}

function Encontros({ lista, pid, podeGerir, encerrada, clinico, aoMudar }: { lista: Encontro[]; pid: string; podeGerir: boolean; encerrada: boolean; clinico: boolean; aoMudar: () => void }) {
  const [edit, setEdit] = useState<string | null>(null)
  const [matriz, setMatriz] = useState<string | null>(null)
  const [data, setData] = useState('')
  const [hora, setHora] = useState('09:00')
  const [erro, setErro] = useState<{ id: string; m: string } | null>(null)
  const [notas, setNotas] = useState<Array<{ id: string; encounter_id: string; noted_at: string; body: string }>>([])
  const [ler, setLer] = useState<string | null>(null)
  useEffect(() => {
    if (!clinico) return
    supabase.from('clinical_notes').select('id, encounter_id, noted_at, body').eq('patient_id', pid).not('encounter_id', 'is', null).order('noted_at').order('created_at')
      .then(({ data }) => setNotas(data ?? []))
  }, [pid, clinico, lista])
  const comMatriz = lista.some(e => e.matriz)

  async function mudar(e: Encontro, patch: Partial<Encontro>) {
    setErro(null)
    const { error } = await supabase.from('encounters').update(patch).eq('id', e.id)
    if (error) return setErro({ id: e.id, m: error.message })
    setEdit(null); aoMudar()
  }
  // Abre com a data que vale hoje para o encontro: a do atendimento, a agendada ou a prevista
  function abrir(e: Encontro) {
    if (edit === e.id) return setEdit(null)
    const base = e.done_at ?? (e.status === 'agendado' ? e.scheduled_at : null)
    const local = base ? new Date(new Date(base).getTime() - new Date(base).getTimezoneOffset() * 6e4).toISOString() : null
    setData(local?.slice(0, 10) ?? e.target_date)
    setHora(!e.done_at && local ? local.slice(11, 16) : '09:00')
    setEdit(e.id); setMatriz(null); setErro(null)
  }
  const meioDia = () => new Date(`${data}T12:00:00`).toISOString()
  const tom = (s: Encontro['status']) => s === 'realizado' ? 'ok' : s === 'agendado' ? 'escuro' : s === 'faltou' ? 'risco' : 'neutro'

  return (
    <Bloco icone={<Icone tema="encontro" fundo tamanho={36} />} titulo={comMatriz ? 'Consultas' : 'Encontros'} semPad
      sub={comMatriz ? 'Geradas pelo plano. Cada consulta é concluída pela matriz, com os itens obrigatórios feitos ou justificados.' : 'Gerados pelo plano. A evolução escrita em Atendimento já marca a etapa como realizada. Use a seta para editar a data.'}>
      <ol className="pb-2">
        {lista.map(e => {
          const futura = data > hojeISO()
          const textos = notas.filter(n => n.encounter_id === e.id)
          const janela = e.status === 'previsto' && !e.done_at ? textoJanela(e.target_date, e.janela_dias ?? null) : null
          return (
            <li key={e.id} className="px-5 py-3 border-t border-regra">
              <div className="flex items-center gap-3">
                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${e.status === 'realizado' ? 'bg-oliva' : e.status === 'agendado' ? 'bg-cafe' : e.status === 'faltou' ? 'bg-terracota' : 'border border-controle'}`} aria-hidden="true" />
                <div className="flex-1 min-w-0">
                  <p className={`text-corpo font-medium ${e.status === 'cancelado' ? 'line-through text-apoio' : ''}`}>{e.title}</p>
                  <p className="text-meta text-apoio">
                    {e.status === 'realizado' && e.done_at ? `realizado em ${dataBR(e.done_at)}` : e.done_at ? `atendimento em ${dataBR(e.done_at)} · falta concluir a matriz` : e.scheduled_at ? dataHora(e.scheduled_at) : `previsto para ${dataBR(e.target_date)}`}
                    {janela ? ` · ${janela}` : ''}{e.location ? ` · ${LOCAL[e.location]}` : ''}
                  </p>
                </div>
                {textos.length > 0 && (
                  <button onClick={() => setLer(ler === e.id ? null : e.id)} aria-expanded={ler === e.id} className="text-meta text-cafe underline underline-offset-4 whitespace-nowrap">{ler === e.id ? 'Fechar' : 'Ler evolução'}</button>
                )}
                {e.matriz && clinico && (
                  <button onClick={() => { setMatriz(matriz === e.id ? null : e.id); setEdit(null) }} aria-expanded={matriz === e.id}
                    className={`h-8 px-3 rounded-full border text-meta transition-colors ${matriz === e.id ? 'border-cafe bg-cafe text-creme' : 'border-borda hover:border-controle'}`}>Matriz {e.matriz}</button>
                )}
                <Selo tom={tom(e.status)}>{STATUS_ENCONTRO[e.status]}</Selo>
                {podeGerir && e.status !== 'cancelado' && (
                  <button onClick={() => abrir(e)} aria-expanded={edit === e.id} aria-label={`Editar a data de ${e.title}`} title="Editar data" className="w-8 h-8 shrink-0 grid place-items-center rounded hover:bg-tom text-apoio">
                    <ChevronDown className={`w-4 h-4 transition-transform ${edit === e.id ? 'rotate-180' : ''}`} />
                  </button>
                )}
              </div>
              {ler === e.id && textos.map(n => (
                <div key={n.id} className="mt-3 ml-5 painel-tom p-4">
                  <p className="text-meta text-apoio mb-1">{dataBR(n.noted_at)}</p>
                  <p className="text-corpo leading-relaxed whitespace-pre-wrap">{n.body}</p>
                </div>
              ))}
              {edit === e.id && (
                <div className="mt-3 ml-5 painel-tom p-3 flex flex-col gap-3">
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="flex flex-col gap-1"><span className="text-meta text-apoio">{e.done_at ? 'Data em que foi realizado' : 'Data'}</span>
                      <input type="date" value={data} max={e.done_at ? hojeISO() : undefined} onChange={x => setData(x.target.value)} className="campo w-auto" /></label>
                    {!e.done_at && !encerrada && <label className="flex flex-col gap-1"><span className="text-meta text-apoio">Hora, para agendar</span>
                      <input type="time" value={hora} onChange={x => setHora(x.target.value)} className="campo w-auto" /></label>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {e.done_at ? <Botao tamanho="sm" disabled={!data || futura} onClick={() => mudar(e, { done_at: meioDia() })}>Salvar data</Botao> : <>
                      {e.status !== 'agendado' && <Botao tamanho="sm" variante="linha" disabled={!data} onClick={() => mudar(e, { target_date: data })}>Salvar data prevista</Botao>}
                      {!encerrada && <Botao tamanho="sm" variante="linha" disabled={!data || !hora} onClick={() => mudar(e, { status: 'agendado', scheduled_at: new Date(`${data}T${hora}`).toISOString() })}>{e.status === 'agendado' ? 'Remarcar' : 'Agendar'}</Botao>}
                      {e.matriz
                        ? clinico && !encerrada && <Botao tamanho="sm" onClick={() => { setMatriz(e.id); setEdit(null) }}><Check className="w-4 h-4" />Concluir pela matriz</Botao>
                        : <Botao tamanho="sm" disabled={!data || futura} onClick={() => mudar(e, { status: 'realizado', done_at: meioDia() })}><Check className="w-4 h-4" />Realizado nesta data</Botao>}
                      {!encerrada && e.status !== 'faltou' && <Botao tamanho="sm" variante="texto" onClick={() => mudar(e, { status: 'faltou' })}>Faltou</Botao>}
                    </>}
                  </div>
                </div>
              )}
              {erro?.id === e.id && <div className="mt-2 ml-5"><Aviso tipo="erro">{erro.m}</Aviso></div>}
              {matriz === e.id && <div className="mt-3 ml-5"><MatrizConsulta enc={e} pid={pid} podeEditar={clinico && e.status !== 'cancelado'} aoMudar={aoMudar} /></div>}
            </li>
          )
        })}
      </ol>
    </Bloco>
  )
}

function LinhaCheckins({ lista }: { lista: Checkin[] }) {
  const [aberto, setAberto] = useState<string | null>(null)
  const hoje = hojeISO()
  const passados = lista.filter(c => c.due_date <= hoje || c.status !== 'aberto').reverse()
  const proximo = lista.find(c => c.due_date > hoje && c.status === 'aberto')
  const cor = (c: Checkin) => c.reaction ? 'bg-terracota' : c.status === 'atendido' ? 'bg-oliva' : c.status === 'respondido' ? 'bg-cobre' : c.status === 'perdido' ? 'bg-areia' : 'border border-controle'

  return (
    <Bloco icone={<Icone tema="checkin" fundo tamanho={36} />} titulo="Check-ins" sub={proximo ? `Próximo em ${dataBR(proximo.due_date)}` : 'Sem check-ins futuros'} semPad>
      <div className="px-5 pb-3 flex flex-wrap gap-1" aria-label="Linha do tempo dos check-ins">
        {lista.map(c => <span key={c.id} title={`${dataBR(c.due_date)} · ${c.status}`} className={`w-3 h-3 rounded-full ${cor(c)} ${c.due_date > hoje ? 'opacity-40' : ''}`} />)}
      </div>
      <div className="px-5 pb-3 flex flex-wrap gap-x-3 gap-y-1 text-meta text-apoio">
        {([['bg-oliva', 'Atendido'], ['bg-cobre', 'Aguardando resposta'], ['bg-terracota', 'Reação relatada'], ['bg-areia', 'Não respondido']] as const).map(([c, r]) => (
          <span key={r} className="inline-flex items-center gap-1.5"><span className={`w-2 h-2 rounded-full ${c}`} />{r}</span>
        ))}
      </div>
      <ul>
        {passados.slice(0, 6).map(c => (
          <li key={c.id} className="border-t border-regra">
            <button className="w-full text-left px-5 py-2.5 flex items-center gap-3 hover:bg-tom/50" onClick={() => setAberto(aberto === c.id ? null : c.id)} aria-expanded={aberto === c.id} disabled={!c.answers}>
              <span className={`w-2 h-2 rounded-full shrink-0 ${cor(c)}`} />
              <span className="text-corpo tabular-nums w-24">{dataBR(c.due_date)}</span>
              <span className="text-meta text-apoio flex-1 truncate">{c.answers?.duvida || c.answers?.dificuldade || c.answers?.mensagem || (c.status === 'perdido' ? 'Não respondido' : c.status === 'aberto' ? 'Aberto' : 'Sem mensagem')}</span>
            </button>
            {aberto === c.id && c.answers && <DetalheCheckin c={c} anteriores={passados.filter(x => x.due_date < c.due_date && x.answers)} />}
          </li>
        ))}
      </ul>
    </Bloco>
  )
}

export function DetalheCheckin({ c, anteriores = [] }: { c: Checkin; anteriores?: Checkin[] }) {
  const a = c.answers!
  if ((a as { versao?: string }).versao === 'obesidade-mensal-1') {
    const m = a as unknown as CheckinMensal
    const rev = paraRevisao(m, anteriores.filter(x => (x.answers as { versao?: string } | null)?.versao === 'obesidade-mensal-1').map(x => x.answers as unknown as CheckinMensal))
    return (
      <div className="px-5 pb-4 flex flex-col">
        {rev.length > 0 && <div className="mb-2 rounded-md bg-[#fbf0e9] px-3 py-2 text-corpo"><p className="font-medium text-[#7c3f29]">Para a próxima revisão</p><ul className="list-disc pl-5">{rev.map(r => <li key={r}>{r}</li>)}</ul></div>}
        {linhasMensal(m).map(([r, v]) => <Linha key={r} r={r}>{v}</Linha>)}
      </div>
    )
  }
  if ((a as { versao?: string }).versao === 'obesidade-1') return (
    <div className="px-5 pb-4 flex flex-col">
      {linhasObesidade(a as unknown as CheckinObesidade).map(([r, v]) => <Linha key={r} r={r}>{v}</Linha>)}
    </div>
  )
  if (a.v === 2) return <DetalheV2 c={c} />
  return (
    <div className="px-5 pb-4 flex flex-col gap-2">
      <div className="grid grid-cols-4 gap-2">
        {(['fogachos', 'sono', 'humor', 'energia'] as const).map(k => (
          <div key={k} className="painel-tom px-3 py-2"><p className="text-meta text-apoio capitalize">{k}</p><p className="text-bloco tabular-nums">{a[k] ?? '·'}<span className="text-meta text-apoio">/10</span></p></div>
        ))}
      </div>
      <p className="text-meta text-apoio">{a.adesao ? ADESAO[a.adesao] : ''}{a.peso ? ` · peso em casa ${a.peso} kg` : ''}</p>
      {a.reacao && <p className="text-corpo text-[#7c3f29]">Reação relatada: {a.reacao_texto || 'sem descrição'}</p>}
      {a.mensagem && <p className="text-corpo">“{a.mensagem}”</p>}
      {c.reply && <p className="text-corpo text-apoio border-l-2 border-areia pl-3">Resposta: {c.reply}</p>}
    </div>
  )
}

function Protocolos({ pid, podeEditar }: { pid: string; podeEditar: boolean }) {
  const { session } = useAuth()
  const [lista, setLista] = useState<Protocolo[]>([])
  const [rasc, setRasc] = useState<{ intro: string; items: ItemProtocolo[] } | null>(null)
  const [ver, setVer] = useState<number | null>(null)

  const carregar = () => supabase.from('protocols').select('*').eq('patient_id', pid).order('version', { ascending: false }).then(({ data }) => setLista((data as Protocolo[]) ?? []))
  useEffect(() => { carregar() }, [pid])

  const atual = lista.find(p => p.published_at)
  async function novaVersao() {
    if (atual) return setRasc({ intro: atual.intro ?? '', items: atual.items.map(i => ({ ...i })) })
    const { data } = await supabase.from('conducts').select('kind, title, detail').eq('patient_id', pid).eq('active', true)
    setRasc({ intro: '', items: (data ?? []).map(c => ({ tipo: c.kind === 'medicacao' ? 'medicacao' : 'habito', titulo: c.title, detalhe: c.detail ?? '' })) })
  }
  async function publicar() {
    if (!rasc) return
    await supabase.from('protocols').insert({ patient_id: pid, version: (lista[0]?.version ?? 0) + 1, intro: rasc.intro || null,
      items: rasc.items.filter(i => i.titulo.trim()), published_at: new Date().toISOString(), author: session?.user.id })
    setRasc(null); carregar()
  }
  const [reenvio, setReenvio] = useState<string | null>(null)
  async function reenviar() {
    setReenvio('Enviando...')
    const { error } = await supabase.rpc('reenviar_plano_cuidado', { pid })
    setReenvio(error ? 'Não foi possível reenviar' : 'Reenviado por e-mail e WhatsApp')
    setTimeout(() => setReenvio(null), 4000)
  }
  const mostrado = ver != null ? lista.find(p => p.version === ver) : atual

  return (
    <Bloco icone={<Icone tema="protocolo" fundo tamanho={36} />} titulo="Plano de cuidado" sub={atual ? `Versão ${atual.version} publicada em ${dataBR(atual.published_at!)} · a paciente vê esta versão no app` : 'Nenhuma versão publicada'}
      acao={podeEditar && !rasc ? <div className="flex flex-wrap gap-2">
        {atual && <Botao tamanho="sm" variante="texto" disabled={reenvio !== null} onClick={reenviar}>{reenvio ?? 'Reenviar à paciente'}</Botao>}
        <Botao tamanho="sm" variante="linha" onClick={novaVersao}><Plus className="w-4 h-4" />{atual ? 'Nova versão' : 'Criar plano de cuidado'}</Botao>
      </div> : undefined}>
      {rasc ? (
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5"><span className="text-corpo font-medium">Mensagem de abertura</span>
            <textarea value={rasc.intro} onChange={e => setRasc({ ...rasc, intro: e.target.value })} rows={2} className="campo !h-auto py-2.5" placeholder="O foco deste momento, na sua voz." /></label>
          <ul className="flex flex-col gap-2">
            {rasc.items.map((it, i) => (
              <li key={i} className="grid grid-cols-[150px_1fr_1fr_auto] max-md:grid-cols-[1fr_auto] gap-2 items-center">
                <select aria-label="Tipo" value={it.tipo} onChange={e => setRasc({ ...rasc, items: rasc.items.map((x, k) => k === i ? { ...x, tipo: e.target.value as ItemProtocolo['tipo'] } : x) })} className="campo">
                  {Object.entries(TIPO_ITEM).map(([k, r]) => <option key={k} value={k}>{r}</option>)}
                </select>
                <input aria-label="Item" value={it.titulo} placeholder="Item" onChange={e => setRasc({ ...rasc, items: rasc.items.map((x, k) => k === i ? { ...x, titulo: e.target.value } : x) })} className="campo max-md:col-span-2" />
                <input aria-label="Como fazer" value={it.detalhe ?? ''} placeholder="Como fazer" onChange={e => setRasc({ ...rasc, items: rasc.items.map((x, k) => k === i ? { ...x, detalhe: e.target.value } : x) })} className="campo" />
                <button onClick={() => setRasc({ ...rasc, items: rasc.items.filter((_, k) => k !== i) })} aria-label="Remover item" className="w-9 h-9 grid place-items-center rounded text-apoio hover:text-terracota hover:bg-tom"><Trash2 className="w-4 h-4" /></button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Botao tamanho="sm" variante="suave" onClick={() => setRasc({ ...rasc, items: [...rasc.items, { tipo: 'medicacao', titulo: '', detalhe: '' }] })}><Plus className="w-4 h-4" />Item</Botao>
            <Botao tamanho="sm" variante="texto" className="ml-auto" onClick={() => setRasc(null)}>Cancelar</Botao>
            <Botao tamanho="sm" onClick={publicar} disabled={!rasc.items.some(i => i.titulo.trim())}>Publicar versão {(lista[0]?.version ?? 0) + 1}</Botao>
          </div>
        </div>
      ) : mostrado ? (
        <div className="flex flex-col gap-3">
          {lista.length > 1 && (
            <div className="segmentado self-start" role="tablist" aria-label="Versões">
              {lista.map(p => <button key={p.id} role="tab" aria-selected={(mostrado?.version) === p.version} onClick={() => setVer(p.version)}>v{p.version}</button>)}
            </div>
          )}
          {mostrado.intro && <p className="text-corpo">{mostrado.intro}</p>}
          <ListaProtocolo itens={mostrado.items} />
        </div>
      ) : <Vazio titulo="Sem plano de cuidado ainda" texto="Crie a partir das condutas ativas e publique. A paciente recebe por e-mail e vê no app." />}
    </Bloco>
  )
}

export function ListaProtocolo({ itens }: { itens: ItemProtocolo[] }) {
  return (
    <div className="grid sm:grid-cols-2 gap-3">
      {(Object.keys(TIPO_ITEM) as ItemProtocolo['tipo'][]).filter(t => itens.some(i => i.tipo === t)).map(t => (
        <div key={t} className="rounded-lg px-4 py-3" style={{ background: COR[TEMA_ITEM[t]][0] + '99' }}>
          <p className="flex items-center gap-2 text-corpo font-medium" style={{ color: COR[TEMA_ITEM[t]][1] }}><Icone tema={TEMA_ITEM[t]} tamanho={26} />{TIPO_ITEM[t]}</p>
          <ul className="mt-1">
            {itens.filter(i => i.tipo === t).map((i, k) => (
              <li key={k} className="py-1.5"><p className="text-corpo font-medium">{i.titulo}</p>{i.detalhe && <p className="text-meta text-apoio">{i.detalhe}</p>}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

function Encerrar({ pid, nome, mat, aoEncerrar }: { pid: string; nome: string; mat: Matricula; aoEncerrar: () => void }) {
  const [abrir, setAbrir] = useState(false)
  const [motivo, setMotivo] = useState('Programa concluído')
  const [ok, setOk] = useState(false)
  async function confirmar() {
    const agora = new Date().toISOString()
    await supabase.from('enrollments').update({ status: motivo === 'Programa concluído' ? 'concluida' : 'cancelada' }).eq('id', mat.id)
    await supabase.from('enrollment_events').insert({ enrollment_id: mat.id, patient_id: pid, kind: 'encerrada', reason: motivo })
    await supabase.from('encounters').update({ status: 'cancelado' }).eq('enrollment_id', mat.id).in('status', ['previsto', 'agendado'])
    await supabase.from('checkins').update({ status: 'perdido' }).eq('enrollment_id', mat.id).eq('status', 'aberto')
    await supabase.from('patients').update({ status: 'encerrada', closed_at: agora, closed_reason: motivo }).eq('id', pid)
    setAbrir(false); aoEncerrar()
  }
  return (
    <section className="cartao p-5 flex flex-col gap-3" aria-labelledby="t-encerrar">
      <div className="flex items-start justify-between gap-3">
        <div><h2 id="t-encerrar" className="titulo-bloco flex items-center gap-2.5"><Icone tema="encontro" fundo tamanho={36} />Encerrar programa</h2>
          <p className="text-meta text-apoio mt-0.5">A paciente perde o acesso ao app. Prontuário e exames ficam guardados por 20 anos, como manda a lei.</p></div>
        {!abrir && <Botao tamanho="sm" variante="linha" onClick={() => setAbrir(true)}>Encerrar</Botao>}
      </div>
      {abrir && (
        <div className="painel-tom p-3 flex flex-col gap-2">
          <label className="flex flex-col gap-1.5"><span className="text-corpo font-medium">Motivo</span>
            <select value={motivo} onChange={e => setMotivo(e.target.value)} className="campo">
              <option>Programa concluído</option><option>Desistência</option><option>Mudou de cidade</option><option>Outro</option>
            </select></label>
          <label className="flex items-start gap-2 text-corpo"><input type="checkbox" className="mt-1 w-4 h-4 accent-cafe" checked={ok} onChange={e => setOk(e.target.checked)} />Confirmo o encerramento do acompanhamento de {nome.replace(/\s*\(teste\)/, '')}.</label>
          <div className="flex gap-2 justify-end">
            <Botao tamanho="sm" variante="texto" onClick={() => setAbrir(false)}><X className="w-4 h-4" />Cancelar</Botao>
            <Botao tamanho="sm" disabled={!ok} onClick={confirmar} className="!bg-terracota hover:!bg-[#7c3f29]">Encerrar programa</Botao>
          </div>
        </div>
      )}
    </section>
  )
}

function Linha({ r, children }: { r: string; children: ReactNode }) {
  return <div className="flex gap-3 py-1"><span className="text-meta text-apoio w-36 shrink-0">{r}</span><span className="text-corpo flex-1">{children}</span></div>
}

/** Check-in semanal (versão de 28/10/2026). */
function DetalheV2({ c }: { c: Checkin }) {
  const a = c.answers as unknown as CheckinV2
  const g = a.glp1, t = a.thm
  const dias = (n?: number | 'sem_meta') => n === 'sem_meta' ? 'sem meta definida' : n == null ? '·' : `${n} de 7 dias`
  return (
    <div className="px-5 pb-4 flex flex-col gap-3">
      {a.alertas?.length > 0 && <div className="rounded-lg bg-[#fbeee9] border border-terracota/40 px-3 py-2 text-corpo text-[#7c3f29]"><b>Sinal de alerta marcado:</b> {a.alertas.join('; ')}</div>}
      <div className="grid grid-cols-4 gap-2">
        <div className="painel-tom px-3 py-2"><p className="text-meta text-apoio">Geral</p><p className="text-corpo font-medium">{rotulo(GERAL, a.geral)}</p></div>
        {(['energia', 'sono', 'humor'] as const).map(k => (
          <div key={k} className="painel-tom px-3 py-2"><p className="text-meta text-apoio capitalize">{k}</p><p className="text-bloco tabular-nums">{a[k] ?? '·'}<span className="text-meta text-apoio">/10</span></p></div>
        ))}
      </div>
      <div className="flex flex-col">
        <Linha r="Alimentação">{dias(a.dias_alimentacao)}</Linha>
        <Linha r="Atividade física">{dias(a.dias_atividade)}{a.dias_forca ? `, ${a.dias_forca} com força` : ''}</Linha>
        <Linha r="Hidratação">{rotulo(HIDRATACAO, a.hidratacao)}{a.hidratacao_dificuldade ? ` · ${a.hidratacao_dificuldade}` : ''}</Linha>
        <Linha r="Medicamentos">{rotulo(MEDICACAO, a.medicacao)}{a.medicacao_detalhe ? ` · ${a.medicacao_detalhe}` : ''}</Linha>
        {a.peso ? <Linha r="Peso">{a.peso} kg</Linha> : null}
        <Linha r="Sintoma novo">{a.sintoma_novo ? 'Sim' : 'Não'}</Linha>
        {a.sintoma_novo && a.sintomas.map((s, i) => <Linha key={i} r={`Sintoma ${i + 1}`}><b>{s.qual}</b>{s.inicio ? ` · desde ${s.inicio}` : ''}{s.relato ? ` · ${s.relato}` : ''}</Linha>)}
        {a.mudancas?.length > 0 && <Linha r="Mudanças">{a.mudancas.join(', ')}</Linha>}
      </div>
      {g && (
        <div className="painel-tom px-3 py-2 flex flex-col">
          <p className="rotulo mb-1">GLP-1 / tirzepatida</p>
          <Linha r="Fome">{rotulo(FOME, g.fome)}</Linha>
          <Linha r="Refeições e proteína">{rotulo(PROTEINA, g.proteina)}</Linha>
          <Linha r="Sintomas">{g.sintomas.length ? g.sintomas.join(', ') : 'Nenhum'}</Linha>
          {(g.dv_episodios != null || g.dv_dias != null) && <Linha r="Diarreia ou vômitos">{g.dv_episodios ?? '·'} episódios no pior dia, há {g.dv_dias ?? '·'} dias · bebe líquidos: {g.dv_liquidos ? 'sim' : 'não'} · urina normal: {g.dv_urina ? 'sim' : 'não'}</Linha>}
          {g.constipacao_dias != null && <Linha r="Sem evacuar">{g.constipacao_dias} dias</Linha>}
        </div>
      )}
      {t && (
        <div className="painel-tom px-3 py-2 flex flex-col">
          <p className="rotulo mb-1">Terapia hormonal</p>
          <Linha r="Sintomas do motivo">{rotulo(MOTIVO_THM, t.motivo)}{t.quais.length || t.quais_outro ? ` · ${[...t.quais, t.quais_outro].filter(Boolean).join(', ')}` : ''}</Linha>
          <Linha r="Sangramento">{rotulo(SANGRAMENTO, t.sangramento)}{t.sangramento && t.sangramento !== 'nao' ? ` · início ${t.sang_inicio || '·'}, ${t.sang_dias ?? '·'} dias, ${t.sang_qtd ?? '·'}${t.sang_coagulos ? ', coágulos' : ''}${t.sang_dor ? ', dor' : ''}${t.sang_pos_relacao ? ', após relação' : ''}` : ''}</Linha>
          <Linha r="Efeitos">{t.efeitos.length ? t.efeitos.join(', ') : 'Nenhum'}</Linha>
        </div>
      )}
      {(a.conquista || a.dificuldade || a.duvida) && (
        <div className="flex flex-col">
          {a.conquista && <Linha r="Conquista">“{a.conquista}”</Linha>}
          {a.dificuldade && <Linha r="Dificuldade">“{a.dificuldade}”</Linha>}
          {a.duvida && <Linha r="Dúvida para o contato">“{a.duvida}”</Linha>}
        </div>
      )}
      {c.reply && <p className="text-corpo text-apoio border-l-2 border-areia pl-3">Resposta: {c.reply}</p>}
    </div>
  )
}
