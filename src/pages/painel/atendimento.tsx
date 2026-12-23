import { ReceitasEquipe } from '../../components/receitas'
import { useEffect, useMemo, useState } from 'react'
import { Check, Copy, Plus, Search, X } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { Icone } from '../../components/icones'
import { useAuth } from '../../auth/AuthProvider'
import { Botao } from '../../components/ui'
import { dataBR } from '../../lib/faixas'
import { CLASSE, classeSugerida, type Classe } from '../../lib/diabetes'
import { hojeISO, type Encontro } from '../../lib/programa'
import { calculados, idadeEm, nivelDe, ultimas, type Indicador, type Medida } from '../../lib/clinica'

/** auto: sem etapa ainda; etapa: encontro da agenda; extra: consulta fora da agenda; fora: não conta no programa */
type Etapa = 'auto' | 'etapa' | 'extra' | 'fora'
type Nota = { id: string; kind: 'evolucao' | 'anotacao'; noted_at: string; body: string; author: string | null; etapa: Etapa; encounter_id: string | null; profiles: { full_name: string | null } | null }
type Problema = { id: string; title: string; detail: string | null; active: boolean; created_at: string; resolved_at: string | null }
type Conduta = { id: string; kind: 'medicacao' | 'plano'; title: string; detail: string | null; active: boolean; started_at: string; ended_at: string | null; prescription_id?: string | null
  drug_class?: Classe | null; replaces?: string | null; change_reason?: string | null }

const MODELOS: Record<string, string> = {
  'Primeiro encontro': `Queixa principal:

História da doença atual:

Climatério: data da última menstruação, fogachos, sono, humor, libido, sintomas urogenitais.

Antecedentes pessoais:

Antecedentes familiares:

Medicações em uso:

Hábitos: alimentação, atividade física, álcool, tabagismo.

Exame físico: PA, FC, peso, altura, cintura.

Impressão:

Conduta:`,
  'Encontro de seguimento': `Como chegou desde o último encontro:

Adesão ao plano de cuidado:

Sintomas: fogachos, sono, humor, energia.

Exames e medidas novos:

Impressão:

Ajustes no plano de cuidado:`,
}

const campo = 'campo'

export function AbaAtendimento({ pid, nascimento, classes = false }: { pid: string; nascimento: string | null; classes?: boolean }) {
  return (
    <div className="grid xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] gap-6 items-start">
      <div className="flex flex-col gap-6 min-w-0">
        <Evolucao pid={pid} />
        <Condutas pid={pid} classes={classes} />
      </div>
      <div className="flex flex-col gap-6 min-w-0">
        <Problemas pid={pid} nascimento={nascimento} />
      </div>
    </div>
  )
}

function Evolucao({ pid }: { pid: string }) {
  const { session, profile } = useAuth()
  const [notas, setNotas] = useState<Nota[]>([])
  const [texto, setTexto] = useState('')
  const [tipo, setTipo] = useState<'evolucao' | 'anotacao'>('evolucao')
  const [data, setData] = useState(hojeISO)
  const [busca, setBusca] = useState('')
  const [filtro, setFiltro] = useState<'todas' | 'evolucao' | 'anotacao'>('todas')
  const [aberta, setAberta] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ t: 'ok' | 'erro'; m: string } | null>(null)
  const [copiado, setCopiado] = useState<string | null>(null)
  const [encontros, setEncontros] = useState<Encontro[]>([])
  const [matricula, setMatricula] = useState<string | null | undefined>(undefined)
  const [etapa, setEtapa] = useState('') // id do encontro, 'extra' ou 'fora'; vazio: o sistema escolhe pela data
  const [trocando, setTrocando] = useState<string | null>(null)
  const [erroTroca, setErroTroca] = useState(false)
  const [salvando, setSalvando] = useState(false)

  const carregar = () => Promise.all([
    supabase.from('clinical_notes').select('id, kind, noted_at, body, author, etapa, encounter_id, profiles:author(full_name)')
      .eq('patient_id', pid).order('noted_at', { ascending: false }).order('created_at', { ascending: false })
      .then(({ data }) => setNotas((data as unknown as Nota[]) ?? [])),
    supabase.from('encounters').select('*').eq('patient_id', pid).order('target_date').then(({ data }) => setEncontros((data as Encontro[]) ?? [])),
    supabase.from('enrollments').select('id').eq('patient_id', pid).in('status', ['ativa', 'pausada']).order('created_at', { ascending: false }).limit(1).maybeSingle()
      .then(({ data }) => setMatricula(data?.id ?? null)),
  ])
  useEffect(() => { carregar() }, [pid])

  // Etapa pré-escolhida pela data do atendimento
  useEffect(() => {
    if (!matricula || !data) return
    let vivo = true
    setEtapa('')
    supabase.rpc('etapa_sugerida', { p_pid: pid, p_data: data }).maybeSingle().then(({ data: s }) => {
      const x = s as { etapa: Etapa; encounter_id: string | null } | null
      if (vivo && x) setEtapa(x.etapa === 'etapa' ? x.encounter_id ?? '' : x.etapa === 'auto' ? '' : x.etapa)
    })
    return () => { vivo = false }
  }, [pid, data, matricula, notas])

  const etapas = encontros.filter(e => e.enrollment_id === matricula && e.kind !== 'parceiro' && e.status !== 'cancelado')
  const escolhida = etapas.find(e => e.id === etapa)
  const daEtapa = (v: string) => v === 'extra' || v === 'fora' ? { etapa: v, encounter_id: null } : v ? { etapa: 'etapa', encounter_id: v } : { etapa: 'auto', encounter_id: null }
  const opcoesEtapa = (<>
    {etapas.map(e => <option key={e.id} value={e.id}>{e.title} · {e.done_at ? `feita em ${dataBR(e.done_at)}` : e.status === 'agendado' && e.scheduled_at ? `agendada para ${dataBR(e.scheduled_at)}` : `prevista para ${dataBR(e.target_date)}`}</option>)}
    <option value="extra">Consulta extra, fora da agenda</option>
    <option value="fora">Não conta como encontro do programa</option>
  </>)

  async function salvar() {
    if (salvando) return
    setMsg(null); setSalvando(true)
    const { data: nova, error } = await supabase.from('clinical_notes').insert({ patient_id: pid, kind: tipo, noted_at: data, body: texto.trim(), author: session?.user.id, ...(tipo === 'evolucao' ? daEtapa(etapa) : {}) })
      .select('etapa, encounters(title, status, matriz)').single()
    setSalvando(false)
    if (error) return setMsg({ t: 'erro', m: 'Não foi possível salvar. Tente de novo.' })
    const enc = (nova as unknown as { encounters: Pick<Encontro, 'title' | 'status' | 'matriz'> | null }).encounters
    setTexto(''); carregar()
    setMsg({ t: 'ok', m: tipo === 'anotacao' ? 'Anotação salva.' : !enc ? 'Evolução salva.'
      : enc.status === 'realizado' ? `Evolução salva. ${enc.title}: realizada em ${dataBR(data)}.` : `Evolução salva em ${enc.title}. Para concluir a consulta, falta a matriz ${enc.matriz} na aba Programa.` })
  }

  async function trocarEtapa(n: Nota, v: string) {
    setErroTroca(false)
    const { error } = await supabase.from('clinical_notes').update(daEtapa(v)).eq('id', n.id)
    if (error) return setErroTroca(true)
    setTrocando(null); carregar()
  }

  async function copiar(n: Nota) {
    await navigator.clipboard.writeText(`${dataBR(n.noted_at)}\n\n${n.body}`)
    setCopiado(n.id); setTimeout(() => setCopiado(null), 1600)
  }

  const visiveis = useMemo(() => notas.filter(n =>
    (filtro === 'todas' || n.kind === filtro) && (!busca || n.body.toLowerCase().includes(busca.toLowerCase()))), [notas, filtro, busca])

  return (
    <section className="cartao" aria-labelledby="t-evolucao">
      <div className="px-5 pt-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="t-evolucao" className="titulo-bloco flex items-center gap-2.5"><Icone tema="nota" fundo tamanho={36} />Evolução clínica</h2>
          <p className="text-meta text-apoio mt-0.5">Visível só para você e para a equipe com acesso clínico.</p>
        </div>
        <div role="radiogroup" aria-label="Tipo de registro" className="segmentado">
          {([['evolucao', 'Evolução'], ['anotacao', 'Anotação interna']] as const).map(([k, r]) => (
            <button key={k} role="radio" aria-checked={tipo === k} onClick={() => setTipo(k)}
              >{r}</button>
          ))}
        </div>
      </div>

      <div className="p-5 flex flex-col gap-3">
        <div className="flex flex-wrap gap-3">
          <label className="sr-only" htmlFor="ev-data">Data do registro</label>
          <input id="ev-data" type="date" max={hojeISO()} value={data} onChange={e => setData(e.target.value)} className={`${campo} min-h-[44px] w-auto`} />
          <label className="sr-only" htmlFor="ev-modelo">Modelo de anamnese</label>
          <select id="ev-modelo" value="" className={`${campo} min-h-[44px] w-auto text-apoio`}
            onChange={e => { const m = MODELOS[e.target.value]; if (m) setTexto(t => (t.trim() ? `${t}\n\n${m}` : m)) }}>
            <option value="">Inserir modelo de anamnese</option>
            {Object.keys(MODELOS).map(k => <option key={k}>{k}</option>)}
          </select>
        </div>
        {tipo === 'evolucao' && matricula && (
          <label className="flex flex-col gap-1.5">
            <span className="text-corpo font-medium">Etapa do programa</span>
            <select value={etapa} onChange={e => setEtapa(e.target.value)} className={`${campo} min-h-[44px]`}>
              {!etapa && <option value="">Escolher pela data</option>}
              {opcoesEtapa}
            </select>
            <span className="text-meta text-apoio">{etapa === 'fora' ? 'O texto fica só no histórico clínico.'
              : escolhida?.done_at ? 'Esta etapa já foi feita. O texto entra como complemento dela.'
              : `Sugerida pela data. Ao salvar, ${etapa === 'extra' ? 'entra uma consulta extra, já realizada,' : 'esta etapa é marcada como realizada'} no programa e no app da paciente.`}</span>
          </label>
        )}
        {tipo === 'evolucao' && matricula === null && <p className="text-meta text-apoio">Sem programa em andamento. Quando a paciente for matriculada, esta evolução é ligada à etapa correspondente.</p>}
        <label className="sr-only" htmlFor="ev-texto">Texto do registro</label>
        <textarea id="ev-texto" value={texto} onChange={e => setTexto(e.target.value)} rows={12}
          placeholder={tipo === 'evolucao' ? 'Descreva o encontro. O texto fica no histórico da paciente.' : 'Nota interna, fora da evolução.'}
          className={`${campo} py-4 leading-relaxed resize-y min-h-[240px]`} />
        <div className="flex items-center gap-4">
          <Botao disabled={!texto.trim() || !data || salvando} onClick={salvar}>{tipo === 'evolucao' ? 'Salvar evolução' : 'Salvar anotação'}</Botao>
          {msg && <span className={`text-corpo ${msg.t === 'ok' ? 'text-oliva' : 'text-terracota'}`} role="status">{msg.m}</span>}
        </div>
      </div>

      <div className="border-t border-borda">
        <div className="px-5 py-4 flex flex-wrap items-center gap-3">
          <h3 className="titulo-bloco mr-auto">Histórico <span className="text-apoio text-base">{notas.length}</span></h3>
          <div className="relative">
            <Search className="w-4 h-4 text-apoio absolute left-3 top-1/2 -translate-y-1/2" />
            <label className="sr-only" htmlFor="ev-busca">Buscar no histórico</label>
            <input id="ev-busca" value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar" className={`${campo} min-h-[40px] pl-9 w-48`} />
          </div>
          <label className="sr-only" htmlFor="ev-filtro">Filtrar</label>
          <select id="ev-filtro" value={filtro} onChange={e => setFiltro(e.target.value as typeof filtro)} className={`${campo} min-h-[40px] w-auto`}>
            <option value="todas">Tudo</option><option value="evolucao">Evoluções</option><option value="anotacao">Anotações</option>
          </select>
        </div>
        {visiveis.length === 0 ? (
          <p className="px-5 pb-5 text-corpo text-apoio">{notas.length ? 'Nada encontrado com esse filtro.' : 'Nenhum registro ainda. A primeira evolução aparece aqui.'}</p>
        ) : (
          <ol className="pb-2">
            {visiveis.map(n => {
              const ab = aberta === n.id
              return (
                <li key={n.id} className="px-5 py-4 border-t border-regra first:border-t-0">
                  <div className="flex items-baseline gap-3">
                    <p className="font-medium tabular-nums">{dataBR(n.noted_at)}</p>
                    <p className="text-meta text-apoio">{n.kind === 'anotacao' ? 'Anotação interna' : 'Evolução'}{n.profiles?.full_name && n.author !== profile?.id ? ` · ${n.profiles.full_name}` : ''}</p>
                    <button onClick={() => copiar(n)} className="ml-auto text-meta text-apoio hover:text-texto inline-flex items-center gap-1.5">
                      {copiado === n.id ? <><Check className="w-3.5 h-3.5" />Copiado</> : <><Copy className="w-3.5 h-3.5" />Copiar</>}
                    </button>
                  </div>
                  {n.kind === 'evolucao' && (n.encounter_id || matricula) && (trocando === n.id ? (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <select aria-label="Etapa do programa" autoFocus value={n.encounter_id ?? (n.etapa === 'fora' ? 'fora' : '')} onChange={e => trocarEtapa(n, e.target.value)} className={`${campo} min-h-[40px] w-auto max-w-full`}>
                        {!n.encounter_id && n.etapa === 'auto' && <option value="" disabled>Escolha a etapa</option>}
                        {n.encounter_id && !etapas.some(e => e.id === n.encounter_id) && <option value={n.encounter_id} disabled>{encontros.find(e => e.id === n.encounter_id)?.title ?? 'Programa anterior'}</option>}
                        {opcoesEtapa}
                      </select>
                      <button onClick={() => { setTrocando(null); setErroTroca(false) }} className="text-meta text-apoio hover:text-texto">Cancelar</button>
                      {erroTroca && <span className="text-meta text-terracota" role="alert">Não foi possível trocar. Tente de novo.</span>}
                    </div>
                  ) : (
                    <p className="mt-1 text-meta text-apoio">
                      <span className={n.encounter_id ? 'text-oliva font-medium' : ''}>{encontros.find(e => e.id === n.encounter_id)?.title ?? (n.etapa === 'fora' ? 'Não conta no programa' : 'Sem etapa do programa')}</span>
                      {matricula && (n.author === profile?.id || profile?.role === 'medica') && <> · <button onClick={() => { setTrocando(n.id); setErroTroca(false) }} className="underline underline-offset-4 hover:text-texto">Trocar etapa</button></>}
                    </p>
                  ))}
                  <p className={`mt-2 text-[15px] leading-relaxed whitespace-pre-wrap ${ab ? '' : 'line-clamp-3'}`}>{n.body}</p>
                  {n.body.split('\n').length > 3 || n.body.length > 260 ? (
                    <button onClick={() => setAberta(ab ? null : n.id)} className="mt-1 text-corpo text-cafe hover:underline">{ab ? 'Recolher' : 'Ler tudo'}</button>
                  ) : null}
                </li>
              )
            })}
          </ol>
        )}
      </div>
    </section>
  )
}

/** classes: pede a classe de cada medicação (programa Diabetes), usada nas regras da matriz e nos lembretes. */
function Condutas({ pid, classes = false }: { pid: string; classes?: boolean }) {
  const { session } = useAuth()
  const [lista, setLista] = useState<Conduta[]>([])
  type Linha = { title: string; detail: string; classe?: Classe | '' }
  const [ajuste, setAjuste] = useState<{ id: string; detail: string; motivo: string; erro?: string } | null>(null)
  const [novo, setNovo] = useState<{ kind: 'medicacao' | 'plano'; itens: Linha[] } | null>(null)
  const [salvando, setSalvando] = useState(false)
  const validos = (novo?.itens ?? []).filter(i => i.title.trim())
  const mudar = (k: number, campo: keyof Linha, v: string) => novo && setNovo({ ...novo, itens: novo.itens.map((i, j) => j === k ? { ...i, [campo]: v } : i) })
  const [historico, setHistorico] = useState(false)

  const carregar = () => supabase.from('conducts').select('*').eq('patient_id', pid).order('started_at', { ascending: false })
    .then(({ data }) => setLista((data as Conduta[]) ?? []))
  useEffect(() => { carregar() }, [pid])

  // Salva todas as linhas preenchidas de uma vez (várias medicações num só envio)
  async function salvar() {
    if (!novo || !validos.length || salvando) return
    setSalvando(true)
    await supabase.from('conducts').insert(validos.map(i => ({
      patient_id: pid, kind: novo.kind, title: i.title.trim(), detail: i.detail.trim() || null, created_by: session?.user.id,
      drug_class: novo.kind === 'medicacao' && classes ? (i.classe || classeSugerida(i.title) || null) : null,
    })))
    setSalvando(false); setNovo(null); carregar()
  }
  async function ajustar() {
    if (!ajuste) return
    const { error } = await supabase.rpc('ajustar_conduta', { p_id: ajuste.id, p_detalhe: ajuste.detail, p_motivo: ajuste.motivo })
    if (error) return setAjuste({ ...ajuste, erro: error.message.includes('motivo') ? 'Informe o motivo da mudança.' : 'Não foi possível salvar.' })
    setAjuste(null); carregar()
  }
  async function classificar(c: Conduta, classe: string) {
    await supabase.from('conducts').update({ drug_class: classe || null }).eq('id', c.id)
    carregar()
  }
  async function encerrar(c: Conduta) {
    await supabase.from('conducts').update({ active: false, ended_at: new Date().toISOString().slice(0, 10) }).eq('id', c.id)
    carregar()
  }

  const ativas = lista.filter(c => c.active)
  const encerradas = lista.filter(c => !c.active)

  return (
    <section className="cartao" aria-labelledby="t-condutas">
      <div className="px-5 pt-4 pb-2 flex items-end justify-between gap-4">
        <h2 id="t-condutas" className="titulo-bloco flex items-center gap-2.5"><Icone tema="medicacao" fundo tamanho={36} />Condutas ativas</h2>
        {encerradas.length > 0 && (
          <button onClick={() => setHistorico(!historico)} className="text-corpo text-apoio hover:text-texto">
            {historico ? 'Ocultar encerradas' : `Ver encerradas (${encerradas.length})`}
          </button>
        )}
      </div>
      <div className="grid md:grid-cols-2">
        {(['medicacao', 'plano'] as const).map((k, i) => {
          const itens = (historico ? lista : ativas).filter(c => c.kind === k)
          return (
            <div key={k} className={`px-5 pb-5 pt-2 flex flex-col gap-3 ${i ? 'md:border-l border-t md:border-t-0 border-borda' : ''}`}>
              <p className="rotulo">{k === 'medicacao' ? 'Medicações' : 'Plano e combinados'}</p>
              {itens.length === 0 && <p className="text-corpo text-apoio">{k === 'medicacao' ? 'Nenhuma medicação ativa.' : 'Nenhum combinado ativo.'}</p>}
              <ul className="flex flex-col">
                {itens.map(c => (
                  <li key={c.id} className={`group py-2.5 border-b border-regra last:border-0 flex gap-3 ${c.active ? '' : 'opacity-55'}`}>
                    <div className="flex-1 min-w-0">
                      <p className="text-[15px]">{c.title}{c.drug_class && classes ? <span className="ml-2 text-meta text-apoio">{CLASSE[c.drug_class]}</span> : null}</p>
                      <p className="text-meta text-apoio">{c.prescription_id ? 'Com receita · ' : ''}{c.detail ? `${c.detail} · ` : ''}desde {dataBR(c.started_at)}{c.ended_at ? ` até ${dataBR(c.ended_at)}` : ''}</p>
                      {c.change_reason && <p className="text-meta text-apoio">Ajuste: {c.change_reason}</p>}
                      {c.active && k === 'medicacao' && classes && !c.drug_class && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-meta">
                          <span className="text-terracota">Sem classe</span>
                          {classeSugerida(c.title) && <button onClick={() => classificar(c, classeSugerida(c.title))} className="h-[30px] px-3 rounded-full border border-cafe text-cafe hover:bg-cafe hover:text-creme">
                            Confirmar {CLASSE[classeSugerida(c.title) as Classe]}</button>}
                          <select aria-label={`Classe de ${c.title}`} value="" onChange={e => classificar(c, e.target.value)} className="campo !min-h-[30px] w-auto text-meta py-0">
                            <option value="">{classeSugerida(c.title) ? 'Outra classe' : 'Escolha a classe'}</option>
                            {(Object.keys(CLASSE) as Classe[]).map(x => <option key={x} value={x}>{CLASSE[x]}</option>)}
                          </select>
                        </div>
                      )}
                      {ajuste?.id === c.id && (
                        <div className="mt-2 flex flex-col gap-2">
                          <label className="flex flex-col gap-1 text-meta text-apoio">Nova dose e horário
                            <input autoFocus value={ajuste.detail} onChange={e => setAjuste({ ...ajuste, detail: e.target.value })} className={`${campo} min-h-[40px]`} /></label>
                          <label className="flex flex-col gap-1 text-meta text-apoio">Motivo
                            <input value={ajuste.motivo} onChange={e => setAjuste({ ...ajuste, motivo: e.target.value })} onKeyDown={e => e.key === 'Enter' && ajustar()} className={`${campo} min-h-[40px]`} placeholder="Ex.: glicemia de jejum acima da meta" /></label>
                          {ajuste.erro && <p className="text-meta text-terracota">{ajuste.erro}</p>}
                          <div className="flex gap-2"><Botao tamanho="sm" onClick={ajustar} disabled={!ajuste.motivo.trim()}>Salvar ajuste</Botao><Botao tamanho="sm" variante="texto" onClick={() => setAjuste(null)}>Cancelar</Botao></div>
                        </div>
                      )}
                    </div>
                    {c.active && ajuste?.id !== c.id && (
                      <div className="flex flex-col items-end gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                        {k === 'medicacao' && <button onClick={() => setAjuste({ id: c.id, detail: c.detail ?? '', motivo: '' })} aria-label={`Ajustar ${c.title}`}
                          className="text-meta text-apoio hover:text-cafe">Ajustar</button>}
                        <button onClick={() => encerrar(c)} aria-label={`Encerrar ${c.title}`}
                          className="text-meta text-apoio hover:text-terracota">Encerrar</button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              {novo?.kind === k ? (
                <div className="flex flex-col gap-3">
                  {novo.itens.map((it, n) => (
                    <div key={n} className={`flex gap-2 ${n ? 'pt-3 border-t border-regra' : ''}`}>
                      <div className="flex-1 min-w-0 flex flex-col gap-2">
                        <label className="sr-only" htmlFor={`cd-${k}-${n}`}>Nome</label>
                        <input id={`cd-${k}-${n}`} autoFocus={n === novo.itens.length - 1} value={it.title} onChange={e => mudar(n, 'title', e.target.value)}
                          placeholder={k === 'medicacao' ? 'Ex.: Estradiol gel 0,75 mg' : 'Ex.: Caminhar 30 min, 5x por semana'} className={`${campo} min-h-[44px]`} />
                        {k === 'medicacao' && classes && (
                          <select aria-label="Classe" value={it.classe || classeSugerida(it.title)} onChange={e => mudar(n, 'classe', e.target.value)} className={`${campo} min-h-[44px]`}>
                            <option value="">Classe</option>{(Object.keys(CLASSE) as Classe[]).map(x => <option key={x} value={x}>{CLASSE[x]}</option>)}
                          </select>
                        )}
                        <label className="sr-only" htmlFor={`cdd-${k}-${n}`}>Posologia ou detalhe</label>
                        <input id={`cdd-${k}-${n}`} value={it.detail} onChange={e => mudar(n, 'detail', e.target.value)}
                          placeholder={k === 'medicacao' ? (classes ? 'Dose e horário' : 'Posologia') : 'Detalhe'} className={`${campo} min-h-[44px]`}
                          onKeyDown={e => e.key === 'Enter' && salvar()} />
                      </div>
                      {novo.itens.length > 1 && (
                        <button onClick={() => setNovo({ ...novo, itens: novo.itens.filter((_, j) => j !== n) })} aria-label="Remover esta linha"
                          className="w-10 shrink-0 self-start min-h-[44px] grid place-items-center rounded text-apoio hover:text-terracota hover:bg-ativo"><X className="w-4 h-4" /></button>
                      )}
                    </div>
                  ))}
                  <button onClick={() => setNovo({ ...novo, itens: [...novo.itens, { title: '', detail: '' }] })}
                    className="self-start inline-flex items-center gap-1.5 text-corpo text-cafe hover:underline">
                    <Plus className="w-4 h-4" />{k === 'medicacao' ? 'Adicionar outro medicamento' : 'Adicionar outro combinado'}
                  </button>
                  <div className="flex gap-2">
                    <Botao onClick={salvar} disabled={!validos.length || salvando} className="min-h-[42px] px-5">
                      {salvando ? 'Salvando' : validos.length > 1 ? `Salvar ${validos.length}` : 'Salvar'}
                    </Botao>
                    <Botao variante="texto" onClick={() => setNovo(null)}>Cancelar</Botao>
                  </div>
                </div>
              ) : (
                <button onClick={() => setNovo({ kind: k, itens: [{ title: '', detail: '' }] })} className="self-start inline-flex items-center gap-1.5 text-corpo text-cafe hover:underline">
                  <Plus className="w-4 h-4" />{k === 'medicacao' ? 'Adicionar medicação' : 'Adicionar combinado'}
                </button>
              )}
            </div>
          )
        })}
      </div>
      <ReceitasEquipe pid={pid} aoMudar={carregar} />
    </section>
  )
}

function Problemas({ pid, nascimento }: { pid: string; nascimento: string | null }) {
  const { session } = useAuth()
  const [lista, setLista] = useState<Problema[]>([])
  const [cat, setCat] = useState<Indicador[]>([])
  const [med, setMed] = useState<Medida[]>([])
  const [ignorados, setIgnorados] = useState<string[]>([])
  const [todas, setTodas] = useState(false)
  const [novo, setNovo] = useState('')
  const [detalhe, setDetalhe] = useState('')

  const carregar = () => supabase.from('problems').select('*').eq('patient_id', pid).order('created_at', { ascending: false })
    .then(({ data }) => setLista((data as Problema[]) ?? []))
  useEffect(() => {
    carregar()
    supabase.from('indicator_catalog').select('*').then(({ data }) => setCat((data as Indicador[]) ?? []))
    supabase.from('measurements').select('id, code, value, measured_at, note').eq('patient_id', pid).then(({ data }) => setMed((data as Medida[]) ?? []))
  }, [pid])

  // Sugestões: indicadores na faixa ruim ou atenção que ainda não viraram problema
  const sugestoes = useMemo(() => {
    const ult = ultimas(med)
    const titulos = new Set(lista.map(p => p.title.toLowerCase()))
    const itens = [
      ...cat.map(c => ({ name: c.name, unit: c.unit, bands: c.bands, v: ult.get(c.code)?.[0] })).filter(x => x.v).map(x => ({ ...x, value: x.v!.value, data: x.v!.measured_at })),
      ...calculados(ult, idadeEm(nascimento)).map(c => ({ name: c.name, unit: c.unit, bands: c.bands, value: c.value, data: '' })),
    ]
    return itens.map(x => ({ ...x, nivel: nivelDe(x.value, x.bands) }))
      .filter(x => (x.nivel === 'ruim' || x.nivel === 'atencao'))
      .map(x => ({ nivel: x.nivel, titulo: `${x.name} ${x.nivel === 'ruim' ? 'fora da faixa' : 'em atenção'}`, detalhe: `${x.value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} ${x.unit}${x.data ? ` em ${dataBR(x.data)}` : ''}` }))
      .filter(s => !titulos.has(s.titulo.toLowerCase()) && !ignorados.includes(s.titulo))
      .sort((a, b) => (a.nivel === 'ruim' ? 0 : 1) - (b.nivel === 'ruim' ? 0 : 1))
  }, [cat, med, lista, ignorados, nascimento])

  async function adicionar(title: string, detail: string | null) {
    await supabase.from('problems').insert({ patient_id: pid, title, detail, created_by: session?.user.id })
    setNovo(''); setDetalhe(''); carregar()
  }
  async function alternar(p: Problema) {
    await supabase.from('problems').update({ active: !p.active, resolved_at: p.active ? new Date().toISOString() : null }).eq('id', p.id)
    carregar()
  }

  const ativos = lista.filter(p => p.active), resolvidos = lista.filter(p => !p.active)

  return (
    <section className="cartao" aria-labelledby="t-problemas">
      <div className="px-5 pt-4 pb-4">
        <h2 id="t-problemas" className="titulo-bloco flex items-center gap-2.5"><Icone tema="alerta" fundo tamanho={36} />Lista de problemas</h2>
        <p className="text-meta text-apoio mt-0.5">{ativos.length} ativo{ativos.length === 1 ? '' : 's'}{resolvidos.length ? ` · ${resolvidos.length} resolvido${resolvidos.length === 1 ? '' : 's'}` : ''}</p>
      </div>

      {sugestoes.length > 0 && (
        <div className="mx-5 mb-4 rounded-lg bg-tom p-3 flex flex-col gap-1">
          <p className="rotulo px-1 pb-1">Sugeridos pelos exames · {sugestoes.length}</p>
          {(todas ? sugestoes : sugestoes.slice(0, 3)).map(s => (
            <div key={s.titulo} className="flex items-center gap-2.5 rounded bg-folha px-3 py-2">
              <span className={`w-2 h-2 rounded-full shrink-0 ${s.nivel === 'ruim' ? 'bg-terracota' : 'bg-cobre/70'}`} aria-hidden="true" />
              <div className="flex-1 min-w-0">
                <p className="text-corpo truncate">{s.titulo}</p>
                <p className="text-meta text-apoio">{s.detalhe}</p>
              </div>
              <button onClick={() => adicionar(s.titulo, s.detalhe)} className="h-8 px-2 rounded text-meta font-medium text-cafe hover:bg-tom inline-flex items-center gap-1"><Plus className="w-3.5 h-3.5" />Incluir</button>
              <button onClick={() => setIgnorados([...ignorados, s.titulo])} aria-label={`Ignorar ${s.titulo}`} title="Ignorar" className="w-8 h-8 grid place-items-center rounded text-apoio hover:text-texto hover:bg-tom"><X className="w-4 h-4" /></button>
            </div>
          ))}
          {sugestoes.length > 3 && (
            <button onClick={() => setTodas(!todas)} className="self-start px-1 pt-1 text-meta text-cafe hover:underline">{todas ? 'Mostrar menos' : `Ver mais ${sugestoes.length - 3}`}</button>
          )}
        </div>
      )}

      <ul>
        {[...ativos, ...resolvidos].map(p => (
          <li key={p.id} className="px-5 py-3.5 border-t border-regra flex gap-3 items-start">
            <button onClick={() => alternar(p)} aria-label={p.active ? `Marcar ${p.title} como resolvido` : `Reabrir ${p.title}`}
              className={`mt-0.5 w-5 h-5 shrink-0 border grid place-items-center transition-colors ${p.active ? 'border-areia hover:border-cafe' : 'bg-oliva border-oliva text-creme'}`}>
              {!p.active && <Check className="w-3.5 h-3.5" />}
            </button>
            <div className={`min-w-0 ${p.active ? '' : 'opacity-55'}`}>
              <p className={`text-[15px] ${p.active ? '' : 'line-through decoration-apoio/50'}`}>{p.title}</p>
              {p.detail && <p className="text-meta text-apoio mt-0.5 leading-relaxed">{p.detail}</p>}
            </div>
          </li>
        ))}
      </ul>
      {lista.length === 0 && sugestoes.length === 0 && <p className="px-5 pb-2 text-corpo text-apoio">Nenhum problema registrado.</p>}

      <form className="p-5 border-t border-borda flex flex-col gap-2" onSubmit={e => { e.preventDefault(); if (novo.trim()) adicionar(novo.trim(), detalhe.trim() || null) }}>
        <label className="sr-only" htmlFor="pb-novo">Novo problema</label>
        <input id="pb-novo" value={novo} onChange={e => setNovo(e.target.value)} placeholder="Novo problema, ex.: Sarcopenia" className={`${campo} min-h-[44px]`} />
        {novo && (<>
          <label className="sr-only" htmlFor="pb-det">Descrição curta</label>
          <input id="pb-det" value={detalhe} onChange={e => setDetalhe(e.target.value)} placeholder="Descrição curta (opcional)" className={`${campo} min-h-[44px]`} />
        </>)}
        <Botao type="submit" variante="linha" disabled={!novo.trim()} className="self-start min-h-[42px] px-5"><Plus className="w-4 h-4" />Adicionar</Botao>
      </form>
      
    </section>
  )
}

