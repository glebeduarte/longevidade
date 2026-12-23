// Questionário respondido, inteiro: todas as perguntas, todas as opções e a que a paciente marcou.
import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { Aviso } from '../../components/ui'
import { NIVEL, dataBR, num, type Nivel } from '../../lib/faixas'
import { Folha } from './painel'

type Resposta = {
  id: string; questionnaire_id: string; score: number | null; band_label: string | null; band_level: Nivel | null; submitted_at: string
  answers: Record<string, unknown>; questionnaires: { name: string; domain: string; instructions: string | null } | null
}
type Pergunta = { id: string; position: number; text: string; kind: 'escolha' | 'sim_nao' | 'numero'; options: Array<{ label: string; value: number }>; scored: boolean; alert_if_gt: number | null }

const valor = (r: Resposta | undefined, q: Pergunta) => {
  const v = r?.answers?.[q.id]
  return v == null || v === '' ? null : Number(v)
}
const texto = (q: Pergunta, v: number) => q.kind === 'numero' ? num(v, 1) : q.options.find(o => Number(o.value) === v)?.label ?? num(v, 1)

export function VerResposta({ pid, id, onFechar }: { pid: string; id: string; onFechar: () => void }) {
  const [lista, setLista] = useState<Resposta[] | null>(null)
  const [perguntas, setPerguntas] = useState<Pergunta[]>([])
  const [atual, setAtual] = useState(id)
  const [erro, setErro] = useState(false)

  useEffect(() => {
    let vivo = true
    async function carregar() {
      const { data: alvo } = await supabase.from('questionnaire_responses').select('questionnaire_id').eq('id', id).eq('patient_id', pid).maybeSingle()
      if (!alvo) { if (vivo) setErro(true); return }
      const [r, q] = await Promise.all([
        supabase.from('questionnaire_responses').select('id, questionnaire_id, score, band_label, band_level, submitted_at, answers, questionnaires(name, domain, instructions)')
          .eq('patient_id', pid).eq('questionnaire_id', alvo.questionnaire_id).order('submitted_at', { ascending: false }),
        supabase.from('questions').select('id, position, text, kind, options, scored, alert_if_gt').eq('questionnaire_id', alvo.questionnaire_id).order('position'),
      ])
      if (!vivo) return
      if (r.error || q.error) return setErro(true)
      setLista(r.data as unknown as Resposta[]); setPerguntas(q.data as Pergunta[])
    }
    carregar()
    return () => { vivo = false }
  }, [pid, id])

  const i = lista?.findIndex(r => r.id === atual) ?? -1
  const r = i >= 0 ? lista![i] : undefined
  const anterior = i >= 0 ? lista![i + 1] : undefined
  const n = r?.band_level ? NIVEL[r.band_level] : null
  // STOP-Bang: itens que o sistema preencheu com o cadastro e as medidas
  const auto = (r?.answers?._auto ?? {}) as Record<string, unknown>

  return (
    <Folha aberto larga titulo={r?.questionnaires?.name ?? 'Questionário'} sub={r ? `${r.questionnaires?.domain} · respondido em ${dataBR(r.submitted_at)}` : undefined} onFechar={onFechar}>
      {erro ? <Aviso tipo="erro">Não foi possível abrir este questionário. Feche e tente de novo.</Aviso> : !r ? <p className="rotulo">Carregando</p> : (
        <div className="flex flex-col gap-5">
          {lista!.length > 1 && (
            <div>
              <p className="text-meta text-apoio mb-2">Escolha a data da resposta</p>
              <div className="flex flex-wrap gap-2">
                {lista!.map(x => (
                  <button key={x.id} aria-pressed={x.id === r.id} onClick={() => setAtual(x.id)}
                    className={`h-9 px-3.5 rounded-full border text-corpo tabular-nums transition-colors ${x.id === r.id ? 'bg-cafe border-cafe text-creme' : 'bg-folha border-borda hover:border-controle'}`}>{dataBR(x.submitted_at)}</button>
                ))}
              </div>
            </div>
          )}

          <div className="cartao px-5 py-4 flex items-center gap-4">
            {r.score != null && <p className="text-[28px] leading-none tabular-nums">{num(r.score, 1)}</p>}
            <div className="min-w-0">
              <p className={`text-corpo font-medium ${n?.cor ?? ''}`}>{r.band_label ?? 'Registro, sem faixa de resultado'}</p>
              {anterior && <p className="text-meta text-apoio">Anterior, em {dataBR(anterior.submitted_at)}: {[anterior.score != null ? num(anterior.score, 1) : null, anterior.band_label].filter(Boolean).join(' · ') || 'registro'}</p>}
            </div>
          </div>

          {r.questionnaires?.instructions && <p className="text-corpo text-apoio leading-relaxed">{r.questionnaires.instructions}</p>}

          <ol className="flex flex-col gap-3">
            {perguntas.map(q => {
              const v = valor(r, q)
              const va = valor(anterior, q)
              const alerta = v != null && q.alert_if_gt != null && v > q.alert_if_gt
              const curtas = q.kind === 'sim_nao' || (q.options.length > 0 && q.options.length <= 2)
              return (
                <li key={q.id} className={`cartao p-4 ${alerta ? '!border-terracota' : ''}`}>
                  <p className="text-corpo font-medium leading-snug"><span className="text-apoio tabular-nums mr-1.5">{q.position}.</span>{q.text}</p>
                  {q.kind === 'numero' ? (
                    v != null && <p className="mt-2 text-[20px] tabular-nums">{num(v, 1)}</p>
                  ) : (
                    <ul className={`mt-2.5 flex gap-1.5 ${curtas ? 'flex-wrap' : 'flex-col'}`}>
                      {q.options.map(o => {
                        const marcada = v != null && Number(o.value) === v
                        return (
                          <li key={o.label} className={`flex items-center gap-2.5 rounded px-3 min-h-9 py-1.5 text-corpo border ${marcada ? (alerta ? 'border-terracota bg-[#f6e3dc] font-medium' : 'border-cafe/70 bg-ativo font-medium') : 'border-transparent text-apoio'}`}>
                            <span className={`w-4 h-4 shrink-0 rounded-full grid place-items-center border ${marcada ? (alerta ? 'bg-terracota border-terracota text-creme' : 'bg-cafe border-cafe text-creme') : 'border-apoio/40'}`}>{marcada && <Check className="w-3 h-3" />}</span>
                            <span className="flex-1">{o.label}{marcada && <span className="sr-only"> (resposta da paciente)</span>}</span>
                            {marcada && r.score != null && q.scored && <span className="text-meta text-apoio font-normal tabular-nums whitespace-nowrap">{num(v, 1)} {Math.abs(v!) === 1 ? 'ponto' : 'pontos'}</span>}
                          </li>
                        )
                      })}
                    </ul>
                  )}
                  {v == null && <p className="mt-2 text-meta text-apoio">Sem resposta</p>}
                  {alerta && <p className="mt-2 text-meta text-terracota font-medium">Esta resposta gera alerta clínico</p>}
                  {auto[String(q.position)] != null && <p className="mt-2 text-meta text-apoio">Preenchido pelo sistema com o cadastro e as medidas</p>}
                  {v != null && va != null && va !== v && <p className="mt-2 text-meta text-apoio">Na resposta anterior: {texto(q, va)}</p>}
                </li>
              )
            })}
          </ol>
        </div>
      )}
    </Folha>
  )
}
