import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Check, Phone } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { Aviso, Botao } from '../../components/ui'
import { daPaciente, useVista } from '../../lib/vista'
import { dataLonga, hojeISO } from '../../lib/programa'
import { FREQ_PHQ, ROTULOS as R, SINTOMAS, vazioMensal, type CheckinMensal as Dados, type Intensidade } from '../../lib/checkin-mensal'
import { Escolha, Nota, NumCampo, Texto } from './checkin'
import { Cabecalho, usePrograma } from './app'

const CHAVE = 'bartira:rascunho-checkin-mensal-1'
const op = <T extends string>(m: Record<T, string>) => Object.entries(m) as Array<[T, string]>

const num = (v?: string) => { const x = (v ?? '').trim().replace(',', '.'); return /^\d+(\.\d+)?$/.test(x) ? x : undefined }

/** Campo decimal que aceita vírgula enquanto a pessoa digita. */
export function Decimal({ rotulo, sufixo, valor, onChange }: { rotulo: string; sufixo: string; valor?: string; onChange: (v: string) => void }) {
  return (
    <label className="flex flex-col gap-1.5 text-corpo">{rotulo}
      <span className="relative"><input inputMode="decimal" value={valor ?? ''} onChange={e => onChange(e.target.value.replace(/[^\d,.]/g, ''))}
        className="w-full rounded-lg border border-controle bg-folha px-4 min-h-[56px] text-[22px] tabular-nums pr-14 focus:outline-none focus:border-cafe" />
        <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-apoio">{sufixo}</span></span>
    </label>
  )
}

type Tela = { k: string; titulo: string; dica?: string; pronta: boolean; corpo: ReactNode }

/** Check-in mensal da Obesidade: uma pergunta por tela, com barra de progresso e rascunho salvo no aparelho. */
export function CheckinMensal() {
  const { aberto, proximoCheckin, checkins, carregar } = usePrograma()
  const vista = useVista()
  const [a, setA] = useState<Dados>(vazioMensal)
  const [i, setI] = useState(0)
  const [medidasHoje, setMedidasHoje] = useState(false)
  const [fase, setFase] = useState<'form' | 'enviando' | 'ok' | 'erro'>('form')

  useEffect(() => {
    try { const r = localStorage.getItem(CHAVE); if (r) setA({ ...vazioMensal(), ...JSON.parse(r) }) } catch { /* sem rascunho */ }
    daPaciente(supabase.from('measurements').select('id')).eq('code', 'peso').eq('measured_at', hojeISO()).eq('note', 'Informado pela paciente na avaliação').limit(1)
      .then(({ data }) => setMedidasHoje(!!data?.length))
  }, [])
  useEffect(() => { try { localStorage.setItem(CHAVE, JSON.stringify(a)) } catch { /* sem armazenamento */ } }, [a])
  const set = (p: Partial<Dados>) => setA(x => ({ ...x, ...p }))

  async function enviar() {
    setFase('enviando')
    const { error } = await supabase.rpc('salvar_checkin', { cid: aberto?.id ?? null, p_answers: { ...a, peso: num(a.peso), cintura: num(a.cintura), versao: 'obesidade-mensal-1', reacao: false }, pid: vista?.pid ?? null })
    if (error) return setFase('erro')
    try { localStorage.removeItem(CHAVE) } catch { /* sem armazenamento */ }
    setFase('ok'); carregar()
  }

  const urgente = a.sintomas['Vômitos'] === 'intenso' || a.sintomas['Dor abdominal'] === 'intenso'
  const respondidos = checkins.filter(c => c.status === 'respondido' || c.status === 'atendido').reverse()

  if (fase === 'ok') {
    return (
      <div className="px-4 pt-8 flex flex-col gap-4 items-start">
        <Check className="w-7 h-7 text-oliva" />
        <h1 className="titulo-pagina !text-[28px] leading-tight">Respostas enviadas</h1>
        {urgente ? (
          <div className="cartao p-5 flex flex-col gap-3 border-terracota/50">
            <p className="text-[17px] font-medium text-terracota">Procure atendimento ou entre em contato com a clínica hoje.</p>
            <p className="flex items-center gap-3 text-[16px]"><Phone className="w-5 h-5 text-terracota" /><span><b>SAMU 192</b> em caso de emergência</span></p>
            <p className="text-corpo text-apoio">A Dra. Bartira foi avisada.</p>
          </div>
        ) : <p className="text-[16px] text-apoio leading-relaxed">Obrigada! Suas respostas foram enviadas para a Dra. Bartira e serão usadas na sua próxima consulta.</p>}
        <Link to="/app"><Botao>Voltar ao início</Botao></Link>
      </div>
    )
  }

  if (!aberto) {
    return (
      <div className="px-4 pt-6 flex flex-col gap-5">
        <Cabecalho titulo="Check-in do mês" sub="A cada 4 semanas, cerca de 3 minutos" />
        <div className="cartao p-5"><p className="text-[16px]">{proximoCheckin ? `O próximo check-in abre em ${dataLonga(proximoCheckin.due_date)}.` : 'Nenhum check-in aberto agora.'}</p></div>
        {respondidos.length > 0 && (
          <ul className="cartao divide-y divide-regra overflow-hidden">{respondidos.slice(0, 6).map(c => (
            <li key={c.id} className="px-4 py-3"><p className="text-corpo font-medium">{dataLonga(c.due_date)}</p>
              <p className="text-meta text-apoio">{c.replied_at ? `Sua equipe viu seu check-in em ${dataLonga(c.replied_at)}` : 'Recebido. A equipe ainda vai revisar.'}</p>
              {c.reply && <p className="text-corpo mt-2 pl-3 border-l-2 border-cobre">{c.reply}</p>}</li>))}</ul>
        )}
      </div>
    )
  }

  const telas: Tela[] = [
    ...(medidasHoje ? [] : [
      { k: 'peso', titulo: 'Qual é o seu peso hoje?', dica: 'Pese-se pela manhã, em jejum, depois de ir ao banheiro.', pronta: !!num(a.peso),
        corpo: <Decimal rotulo="Peso" sufixo="kg" valor={a.peso} onChange={v => set({ peso: v })} /> },
      { k: 'cintura', titulo: 'Qual é a medida da sua cintura?', dica: 'Fita na altura do umbigo, sem apertar.', pronta: !!num(a.cintura) || !!a.cintura_nao_medi,
        corpo: <div className="flex flex-col gap-3">
          <Decimal rotulo="Cintura" sufixo="cm" valor={a.cintura} onChange={v => set({ cintura: v, cintura_nao_medi: false })} />
          <label className="flex items-center gap-2 text-[16px] min-h-[44px]"><input type="checkbox" className="w-5 h-5 accent-cafe" checked={!!a.cintura_nao_medi} onChange={e => set({ cintura_nao_medi: e.target.checked, cintura: e.target.checked ? undefined : a.cintura })} />Não medi</label>
        </div> },
    ]),
    { k: 'fome', titulo: 'Nas últimas 4 semanas, como esteve sua fome?', pronta: a.fome != null,
      corpo: <Nota rotulo="Fome" tema="alimentacao" valor={a.fome} onChange={n => set({ fome: n })} min="nenhuma fome" max="fome intensa o tempo todo" /> },
    { k: 'satisfeito', titulo: 'Você se sente satisfeito(a) após as refeições?', pronta: !!a.satisfeito,
      corpo: <Escolha opcoes={op(R.satisfeito)} valor={a.satisfeito} onChange={v => set({ satisfeito: v })} /> },
    { k: 'medicamento', titulo: 'Está usando o medicamento prescrito como orientado?', pronta: !!a.medicamento && (!(a.medicamento === 'parei' || a.medicamento === 'esqueci_varias') || !!a.medicamento_motivo),
      corpo: <div className="flex flex-col gap-4">
        <Escolha opcoes={op(R.medicamento)} valor={a.medicamento} onChange={v => set({ medicamento: v, medicamento_motivo: undefined })} />
        {(a.medicamento === 'parei' || a.medicamento === 'esqueci_varias') && <>
          <p className="text-[17px] font-medium">Por quê?</p>
          <Escolha opcoes={[['Efeito colateral', 'Efeito colateral'], ['Custo', 'Custo'], ['Falta na farmácia', 'Falta na farmácia'], ['Esquecimento', 'Esquecimento'], ['Outro', 'Outro']]} valor={a.medicamento_motivo} onChange={v => set({ medicamento_motivo: v })} colunas={2} />
          {a.medicamento_motivo === 'Outro' && <Texto rotulo="Qual?" valor={a.medicamento_outro} onChange={v => set({ medicamento_outro: v })} linhas={1} />}
        </>}
      </div> },
    { k: 'sintomas', titulo: 'Teve algum destes sintomas no último mês?', dica: 'Para cada um, marque a intensidade.', pronta: a.sem_sintomas || Object.keys(a.sintomas).length > 0,
      corpo: <div className="flex flex-col gap-3">
        {SINTOMAS.map(s => (
          <div key={s} className="flex flex-col gap-1.5">
            <p className="text-[16px] font-medium">{s}</p>
            <div className="grid grid-cols-3 gap-1.5">{(['leve', 'moderado', 'intenso'] as Intensidade[]).map(n => {
              const on = a.sintomas[s] === n
              return <button key={n} type="button" aria-pressed={on} onClick={() => { const x = { ...a.sintomas }; if (on) delete x[s]; else x[s] = n; set({ sintomas: x, sem_sintomas: false }) }}
                className={`min-h-[48px] rounded-lg border text-[15px] capitalize ${on ? 'bg-cafe text-creme border-cafe' : 'bg-folha border-borda'}`}>{n}</button>
            })}</div>
          </div>
        ))}
        <button type="button" aria-pressed={!!a.sem_sintomas} onClick={() => set({ sem_sintomas: !a.sem_sintomas, sintomas: {} })}
          className={`min-h-[52px] rounded-lg border text-[16px] ${a.sem_sintomas ? 'bg-cafe text-creme border-cafe' : 'bg-folha border-borda'}`}>Nenhum</button>
        {(a.sintomas['Vômitos'] === 'intenso' || a.sintomas['Dor abdominal'] === 'intenso') && <Aviso tipo="erro">Procure atendimento ou entre em contato com a clínica hoje.</Aviso>}
      </div> },
    { k: 'refeicoes', titulo: 'Quantas refeições você faz por dia?', pronta: !!a.refeicoes,
      corpo: <Escolha opcoes={op(R.refeicoes)} valor={a.refeicoes} onChange={v => set({ refeicoes: v })} colunas={3} /> },
    { k: 'proteina', titulo: 'Você inclui proteína nas principais refeições?', dica: 'Carne, frango, peixe, ovos, laticínios ou leguminosas.', pronta: !!a.proteina,
      corpo: <Escolha opcoes={op(R.proteina)} valor={a.proteina} onChange={v => set({ proteina: v })} /> },
    { k: 'agua', titulo: 'Quanta água você bebe por dia?', pronta: !!a.agua,
      corpo: <Escolha opcoes={op(R.agua)} valor={a.agua} onChange={v => set({ agua: v })} /> },
    { k: 'atividade', titulo: 'Atividade física na última semana', pronta: a.musculacao_dias != null && a.aerobico_min != null,
      corpo: <div className="flex flex-col gap-3">
        <NumCampo rotulo="Musculação: quantos dias?" sufixo="dias" valor={a.musculacao_dias} onChange={v => set({ musculacao_dias: v })} />
        <NumCampo rotulo="Caminhada ou aeróbico: quantos minutos no total?" sufixo="min" valor={a.aerobico_min} onChange={v => set({ aerobico_min: v })} />
      </div> },
    { k: 'sono', titulo: 'Quantas horas você dorme por noite, em média?', pronta: a.sono_horas != null,
      corpo: <div className="flex flex-col gap-3">
        <NumCampo rotulo="Horas de sono" sufixo="horas" valor={a.sono_horas} onChange={v => set({ sono_horas: v })} />
        <label className="flex items-center gap-2 text-[16px] min-h-[44px]"><input type="checkbox" className="w-5 h-5 accent-cafe" checked={!!a.ronco} onChange={e => set({ ronco: e.target.checked })} />Ronco ou acordo cansado(a)</label>
      </div> },
    { k: 'compulsao', titulo: 'No último mês, teve episódios em que comeu uma grande quantidade de comida sentindo que perdeu o controle?', pronta: !!a.compulsao,
      corpo: <Escolha opcoes={op(R.compulsao)} valor={a.compulsao} onChange={v => set({ compulsao: v })} /> },
    { k: 'phq2_1', titulo: 'Nas últimas 2 semanas, com que frequência você teve pouco interesse ou pouco prazer em fazer as coisas?', pronta: a.phq2_1 != null,
      corpo: <Escolha opcoes={FREQ_PHQ.map(([v, r]) => [String(v), r] as [string, string])} valor={a.phq2_1 != null ? String(a.phq2_1) : undefined} onChange={v => set({ phq2_1: Number(v) })} /> },
    { k: 'phq2_2', titulo: 'Nas últimas 2 semanas, com que frequência você se sentiu “para baixo”, deprimido(a) ou sem perspectiva?', pronta: a.phq2_2 != null,
      corpo: <Escolha opcoes={FREQ_PHQ.map(([v, r]) => [String(v), r] as [string, string])} valor={a.phq2_2 != null ? String(a.phq2_2) : undefined} onChange={v => set({ phq2_2: Number(v) })} /> },
    { k: 'contar', titulo: 'Há algo que gostaria de contar à médica?', dica: 'Opcional.', pronta: true,
      corpo: <Texto rotulo="Seu recado" valor={a.contar} onChange={v => set({ contar: v })} linhas={4} /> },
  ]
  const n = Math.min(i, telas.length - 1)
  const t = telas[n]
  const ultima = n === telas.length - 1

  return (
    <div className="px-4 pt-6 flex flex-col gap-6 min-h-[70vh]">
      <div className="flex items-center gap-4">
        <button onClick={() => n > 0 && setI(n - 1)} disabled={n === 0} aria-label="Pergunta anterior" className="w-11 h-11 -ml-2 grid place-items-center rounded hover:bg-tom disabled:opacity-30"><ArrowLeft className="w-4 h-4" /></button>
        <div className="flex-1">
          <p className="rotulo">Check-in do mês · {n + 1} de {telas.length}</p>
          <div className="mt-2 h-1.5 rounded-full bg-tom overflow-hidden"><div className="h-1.5 rounded-full bg-cafe transition-all" style={{ width: `${((n + 1) / telas.length) * 100}%` }} /></div>
        </div>
      </div>
      <div key={t.k} className="entra flex flex-col gap-4">
        <h1 className="text-[22px] leading-snug font-medium">{t.titulo}</h1>
        {t.dica && <p className="text-corpo text-apoio -mt-2">{t.dica}</p>}
        {t.corpo}
      </div>
      {fase === 'erro' && <Aviso tipo="erro">Não foi possível enviar. Confira a conexão e tente de novo.</Aviso>}
      <div className="mt-auto flex flex-col gap-2">
        <Botao className="!h-14 !text-[17px]" disabled={!t.pronta || fase === 'enviando' || (ultima && !!vista)} onClick={() => ultima ? enviar() : setI(n + 1)}>
          {ultima ? (fase === 'enviando' ? 'Enviando' : 'Enviar respostas') : 'Continuar'}
        </Botao>
        <p className="text-meta text-apoio text-center">{vista ? 'Visualização somente leitura.' : 'As respostas ficam guardadas neste aparelho até você enviar.'}</p>
      </div>
    </div>
  )
}
