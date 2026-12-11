import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Check, ClipboardList } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { Aviso, Botao } from '../../components/ui'
import { daPaciente, useVista } from '../../lib/vista'
import { ACOLHIMENTO, SECOES, visivel, type Avaliacao as Form, type CampoCond, type Respostas } from '../../lib/avaliacao'
import { Escolha, NumCampo, Pergunta, Texto, Varias } from './checkin'
import { Decimal } from './checkin-mensal'
import { usePendentes } from './questionarios'

/** Avaliação inicial: blocos com progresso, salvos a cada passo para continuar depois. */
export function AvaliacaoInicial() {
  const vista = useVista()
  const pend = usePendentes()
  const [f, setF] = useState<Form | null | undefined>(undefined)
  const [r, setR] = useState<Respostas>({})
  const [passo, setPasso] = useState(-1)
  const [quem, setQuem] = useState<'paciente' | 'familiar'>('paciente')
  const [ajudante, setAjudante] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState(false)
  const [medidas, setMedidas] = useState(false)
  const [med, setMed] = useState<{ peso?: string; altura?: string; cintura?: string; pescoco?: string; pescoco_nao?: boolean }>({})

  useEffect(() => {
    daPaciente(supabase.from('intake_forms').select('*')).order('created_at', { ascending: false }).limit(1).maybeSingle()
      .then(({ data }) => {
        const x = (data as Form) ?? null
        setF(x)
        if (x) { setR(x.answers ?? {}); setQuem(x.filled_by === 'familiar' ? 'familiar' : 'paciente'); setAjudante(x.helper_name ?? '') }
      })
  }, [])

  if (f === undefined) return <div className="px-4 pt-8"><p className="rotulo">Carregando</p></div>
  if (!f) return <div className="px-4 pt-6"><Aviso>Nenhuma avaliação inicial disponível.</Aviso></div>

  const completa = f.kind === 'completa'
  const total = completa ? 0 : SECOES.length
  const temMedidas = !!(f.answers as Record<string, unknown>)?.medidas
  const dec = (v?: string) => { const x = (v ?? '').trim().replace(',', '.'); return /^\d+(\.\d+)?$/.test(x) ? x : undefined }
  async function salvarMedidas() {
    if (vista) { setMedidas(false); return completa ? undefined : setPasso(0) }
    setSalvando(true); setErro(false)
    const { error } = await supabase.rpc('registrar_medidas_paciente', { p_form: f!.id, p_medidas: { peso: dec(med.peso), altura: dec(med.altura), cintura: dec(med.cintura), pescoco: med.pescoco_nao ? null : dec(med.pescoco) } })
    setSalvando(false)
    if (error) return setErro(true)
    setF({ ...f!, answers: { ...f!.answers, medidas: {} }, status: completa ? 'enviada' : f!.status })
    setMedidas(false)
    if (!completa) setPasso(Math.min(f!.step, SECOES.length - 1))
    window.scrollTo(0, 0)
  }
  async function salvar(proximo: number, enviar = false) {
    if (vista) { setPasso(proximo); return }
    setSalvando(true); setErro(false)
    const sec = passo >= 0 ? SECOES[passo] : null
    const { error } = await supabase.rpc('salvar_avaliacao', {
      p_id: f!.id, p_answers: sec ? { [sec.k]: r[sec.k] ?? {} } : {}, p_step: Math.max(0, proximo), p_quem: quem, p_ajudante: quem === 'familiar' ? ajudante : '', p_enviar: enviar,
    })
    setSalvando(false)
    if (error) return setErro(true)
    if (enviar) setF({ ...f!, status: 'enviada' })
    setPasso(proximo)
    window.scrollTo(0, 0)
  }

  const bateria = (pend ?? []).length
  if (f.status === 'enviada') {
    return (
      <div className="px-4 pt-6 flex flex-col gap-5">
        <div className="flex flex-col gap-2 items-start">
          <Check className="w-7 h-7 text-oliva" />
          <h1 className="titulo-pagina !text-[28px] leading-tight">{completa ? 'Medidas enviadas' : 'Avaliação inicial enviada'}</h1>
          <p className="text-[16px] text-apoio leading-relaxed">Obrigado. A equipe vai ler tudo antes da sua consulta.</p>
        </div>
        {bateria > 0 && <Questionarios n={bateria} />}
        <Link to="/app"><Botao variante="linha">Voltar ao início</Botao></Link>
      </div>
    )
  }

  if (medidas) {
    const ok = dec(med.peso) && dec(med.altura) && dec(med.cintura)
    return (
      <div className="px-4 pt-6 flex flex-col gap-5">
        <button onClick={() => setMedidas(false)} className="self-start text-corpo text-apoio inline-flex items-center gap-1.5 min-h-[44px]"><ArrowLeft className="w-4 h-4" />Voltar</button>
        <header><p className="rotulo">Medidas</p><h1 className="titulo-pagina !text-[28px] mt-1">{completa ? 'Suas medidas de hoje' : 'Medidas iniciais'}</h1></header>
        <section className="cartao p-4 flex flex-col gap-4">
          <Decimal rotulo="Peso" sufixo="kg" valor={med.peso} onChange={v => setMed({ ...med, peso: v })} />
          <Decimal rotulo="Altura" sufixo="m" valor={med.altura} onChange={v => setMed({ ...med, altura: v })} />
          <Decimal rotulo="Cintura (fita na altura do umbigo, sem apertar)" sufixo="cm" valor={med.cintura} onChange={v => setMed({ ...med, cintura: v })} />
          {!med.pescoco_nao && <Decimal rotulo="Pescoço (fita logo abaixo do “pomo de Adão”, sem apertar)" sufixo="cm" valor={med.pescoco} onChange={v => setMed({ ...med, pescoco: v })} />}
          <label className="flex items-center gap-2 text-[16px] min-h-[44px]"><input type="checkbox" className="w-5 h-5 accent-cafe" checked={!!med.pescoco_nao} onChange={e => setMed({ ...med, pescoco_nao: e.target.checked })} />Não consegui medir o pescoço</label>
        </section>
        {erro && <Aviso tipo="erro">Não foi possível salvar. Confira a conexão e tente de novo.</Aviso>}
        <Botao className="!h-14 !text-[17px]" disabled={!ok || salvando} onClick={salvarMedidas}>{salvando ? 'Salvando' : completa ? 'Enviar medidas' : <>Salvar e continuar<ArrowRight className="w-5 h-5" /></>}</Botao>
      </div>
    )
  }

  if (passo < 0) {
    const feito = Math.min(f.step, total)
    return (
      <div className="px-4 pt-6 flex flex-col gap-5">
        <header>
          <h1 className="titulo-pagina !text-[30px]">{completa ? 'Avaliação de acompanhamento' : 'Avaliação inicial'}</h1>
          <p className="mt-1.5 text-[16px] text-apoio leading-relaxed">{completa
            ? 'Hora de repetir as medidas e os questionários da avaliação. As respostas ajudam a Dra. Bartira a comparar com o início.'
            : 'Bem-vindo(a) ao Programa Obesidade. Estas perguntas ajudam a Dra. Bartira a conhecer você e a acompanhar sua evolução. Leva cerca de 15 minutos e você pode parar e continuar depois. Não existem respostas certas ou erradas.'}</p>
        </header>
        {!completa && <Progresso atual={feito} total={total} />}
        <section className="cartao p-4 flex flex-col gap-4">
          <Pergunta texto="Quem está preenchendo?">
            <Escolha opcoes={[['paciente', 'Eu mesmo(a)'], ['familiar', 'Um familiar ou cuidador está ajudando']]} valor={quem} onChange={setQuem} />
          </Pergunta>
          {quem === 'familiar' && <Texto rotulo="Nome de quem está ajudando" valor={ajudante} onChange={setAjudante} linhas={1} />}
        </section>
        <Botao className="!h-14 !text-[17px]" disabled={salvando} onClick={() => temMedidas ? salvar(Math.min(feito, total - 1)) : (setMedidas(true), window.scrollTo(0, 0))}>{feito || temMedidas ? 'Continuar de onde parei' : 'Começar'}<ArrowRight className="w-5 h-5" /></Botao>
        {bateria > 0 && <Questionarios n={bateria} />}
      </div>
    )
  }

  const sec = SECOES[passo]
  const rs = r[sec.k] ?? {}
  const set = (k: string, v: string | string[] | number | null) => setR(x => ({ ...x, [sec.k]: { ...(x[sec.k] ?? {}), [k]: v } }))
  const ultimo = passo === total - 1

  return (
    <div className="px-4 pt-6 flex flex-col gap-5">
      <button onClick={() => setPasso(passo === 0 ? -1 : passo - 1)} className="self-start text-corpo text-apoio inline-flex items-center gap-1.5 min-h-[44px]"><ArrowLeft className="w-4 h-4" />Voltar</button>
      <Progresso atual={passo} total={total} />
      <header>
        <p className="rotulo">Parte {passo + 1} de {total} · {sec.tempo}</p>
        <h1 className="titulo-pagina !text-[28px] mt-1">{sec.titulo}</h1>
      </header>
      {sec.acolhimento && <Aviso>{ACOLHIMENTO}</Aviso>}
      <section className="cartao p-4 flex flex-col gap-5">
        {sec.campos.filter(c => visivel(c, rs)).map(c => <CampoAvaliacao key={c.k} c={c} valor={rs[c.k]} onChange={v => set(c.k, v)} />)}
      </section>
      {erro && <Aviso tipo="erro">Não foi possível salvar. Confira a conexão e tente de novo.</Aviso>}
      <Botao className="!h-14 !text-[17px]" disabled={salvando} onClick={() => ultimo ? salvar(total, true) : salvar(passo + 1)}>
        {salvando ? 'Salvando' : ultimo ? 'Enviar avaliação' : <>Salvar e continuar<ArrowRight className="w-5 h-5" /></>}
      </Botao>
      {!ultimo && <button onClick={() => salvar(passo + 1).then(() => setPasso(-1))} className="text-corpo text-apoio underline underline-offset-4 min-h-[44px]">Salvar e continuar depois</button>}
      {vista && <p className="text-meta text-apoio">Visualização somente leitura: nada é salvo.</p>}
    </div>
  )
}

function CampoAvaliacao({ c, valor, onChange }: { c: CampoCond; valor: unknown; onChange: (v: string | string[] | number | null) => void }) {
  if (c.tipo === 'texto') return <Texto rotulo={`${c.rotulo} (opcional)`} valor={(valor as string) ?? ''} onChange={onChange} linhas={c.linhas ?? 2} dica={c.dica} />
  if (c.tipo === 'numero') return <NumCampo rotulo={c.rotulo} sufixo={c.sufixo} valor={(valor as number) ?? null} onChange={onChange} />
  if (c.tipo === 'simnao') return <Pergunta texto={c.rotulo}><Escolha opcoes={[['sim', 'Sim'], ['nao', 'Não']]} valor={valor as string} onChange={onChange} colunas={2} /></Pergunta>
  if (c.tipo === 'escolha') return <Pergunta texto={c.rotulo}><Escolha opcoes={c.opcoes.map(o => [o, o] as [string, string])} valor={valor as string} onChange={onChange} /></Pergunta>
  return <Pergunta texto={c.rotulo}><Varias opcoes={c.opcoes} valor={(valor as string[]) ?? []} onChange={onChange} /></Pergunta>
}

function Progresso({ atual, total }: { atual: number; total: number }) {
  return (
    <div className="flex flex-col gap-1.5" aria-label={`${atual} de ${total} partes concluídas`}>
      <div className="flex gap-1" aria-hidden="true">{Array.from({ length: total }, (_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i < atual ? 'bg-cafe' : 'bg-tom'}`} />)}</div>
      <p className="text-meta text-apoio">{atual} de {total} partes concluídas</p>
    </div>
  )
}

function Questionarios({ n }: { n: number }) {
  return (
    <Link to="/app/questionarios" className="cartao p-4 flex items-center gap-3.5 min-h-[72px]">
      <ClipboardList className="w-6 h-6 text-cafe shrink-0" strokeWidth={1.5} />
      <div className="flex-1"><p className="text-corpo font-medium">{n} questionário{n > 1 ? 's' : ''} da avaliação inicial</p>
        <p className="text-meta text-apoio">Cerca de 3 minutos cada. Pode responder um por vez.</p></div>
      <ArrowRight className="w-4 h-4 text-apoio" />
    </Link>
  )
}
