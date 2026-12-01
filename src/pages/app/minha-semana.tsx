import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { daPaciente, useVista } from '../../lib/vista'
import { DIAS_SEMANA, semana, type Marcacao, type Meta } from '../../lib/metas'

/** Cartão "Minha semana": metas ativas e os dias feitos. Dia não marcado fica neutro, sem cobrança. */
export function MinhaSemana() {
  const vista = useVista()
  const [metas, setMetas] = useState<Meta[] | null>(null)
  const [marcas, setMarcas] = useState<Marcacao[]>([])
  const dias = semana()
  const carregar = () => {
    daPaciente(supabase.from('goals').select('*')).eq('status', 'ativa').order('created_at').then(({ data }) => setMetas((data as Meta[]) ?? []))
    daPaciente(supabase.from('goal_checks').select('goal_id, day')).gte('day', dias[0].iso).then(({ data }) => setMarcas((data as Marcacao[]) ?? []))
  }
  useEffect(carregar, [])
  if (!metas?.length) return null

  async function marcar(goal: string, dia: string, feito: boolean) {
    if (vista) return
    setMarcas(m => feito ? [...m, { goal_id: goal, day: dia }] : m.filter(x => !(x.goal_id === goal && x.day === dia)))
    const { error } = await supabase.rpc('marcar_meta', { p_goal: goal, p_dia: dia, p_feito: feito })
    if (error) carregar()
  }

  return (
    <section className="cartao p-4 flex flex-col gap-4" aria-labelledby="t-semana">
      <div>
        <h2 id="t-semana" className="titulo-bloco">Minha semana</h2>
        <p className="text-meta text-apoio">Toque no dia em que você conseguiu. Pode ajustar a meta com a equipe quando precisar.</p>
      </div>
      {metas.map(m => (
        <div key={m.id} className="flex flex-col gap-2">
          <p className="text-[16px] font-medium leading-snug">{m.descricao}</p>
          {m.dias.length > 0 && <p className="text-meta text-apoio">Combinado: {m.dias.map(d => DIAS_SEMANA[d]).join(', ')}</p>}
          <div className="grid grid-cols-7 gap-1.5">
            {dias.map(d => {
              const feito = marcas.some(x => x.goal_id === m.id && x.day === d.iso)
              const combinado = !m.dias.length || m.dias.includes(d.dow)
              return (
                <button key={d.iso} type="button" aria-pressed={feito} aria-label={`${DIAS_SEMANA[d.dow]} ${d.num}${feito ? ', feito' : ''}`} onClick={() => marcar(m.id, d.iso, !feito)}
                  className={`h-14 rounded-lg border flex flex-col items-center justify-center gap-0.5 text-[13px] ${feito ? 'bg-oliva border-oliva text-creme' : combinado ? 'bg-folha border-borda' : 'bg-folha border-dashed border-borda text-apoio'}`}>
                  <span>{DIAS_SEMANA[d.dow]}</span>{feito ? <Check className="w-4 h-4" /> : <span className="tabular-nums">{d.num}</span>}
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </section>
  )
}
