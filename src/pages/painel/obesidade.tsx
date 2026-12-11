import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, X } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { Bloco, Botao, Selo } from '../../components/ui'
import { Icone } from '../../components/icones'
import { dataBR } from '../../lib/faixas'
import { dia, type Matricula } from '../../lib/programa'

type Sugestao = { id: string; patient_id: string; slugs: string[]; reason: string; created_at: string; patients?: { full_name: string } | null }
const NOMES: Record<string, string> = { phq9: 'PHQ-9', gad7: 'GAD-7', ecap: 'ECAP', stopbang: 'STOP-Bang', ipaq: 'IPAQ' }

/** Sugestões de liberação vindas do check-in. Nada é enviado sem a decisão da médica. */
export function Sugestoes({ pid, podeDecidir }: { pid?: string; podeDecidir: boolean }) {
  const [lista, setLista] = useState<Sugestao[]>([])
  const carregar = useCallback(() => {
    let q = supabase.from('questionnaire_suggestions').select('id, patient_id, slugs, reason, created_at, patients(full_name)').eq('status', 'pendente').order('created_at')
    if (pid) q = q.eq('patient_id', pid)
    q.then(({ data }) => setLista((data as unknown as Sugestao[]) ?? []))
  }, [pid])
  useEffect(carregar, [carregar])
  if (!lista.length) return null
  async function decidir(id: string, liberar: boolean) {
    await supabase.rpc('decidir_sugestao', { p_id: id, p_liberar: liberar })
    carregar()
  }
  return (
    <Bloco icone={<Icone tema="questionario" fundo tamanho={36} />} titulo="Sugestões de questionário" sub="Vindas do check-in. A paciente só recebe se você liberar." semPad>
      <ul className="pb-2">
        {lista.map(s => (
          <li key={s.id} className="px-5 py-3 border-t border-regra flex flex-wrap items-center gap-3">
            <div className="flex-1 min-w-[200px]">
              <p className="text-corpo font-medium">{!pid && s.patients?.full_name ? <><Link to={`/painel/pacientes/${s.patient_id}`} className="link">{s.patients.full_name}</Link> · </> : null}{s.slugs.map(x => NOMES[x] ?? x).join(' e ')}</p>
              <p className="text-meta text-apoio">{s.reason} · {dataBR(s.created_at)}</p>
            </div>
            {podeDecidir && <>
              <Botao tamanho="sm" onClick={() => decidir(s.id, true)}><Check className="w-4 h-4" />Liberar</Botao>
              <Botao tamanho="sm" variante="texto" onClick={() => decidir(s.id, false)}><X className="w-4 h-4" />Agora não</Botao>
            </>}
          </li>
        ))}
      </ul>
    </Bloco>
  )
}

type Medida = { code: string; value: number; measured_at: string }
type Resposta = { score: number | null; band_label: string | null; submitted_at: string; questionnaires: { slug: string } | null }

function Serie({ pontos, cor }: { pontos: Medida[]; cor: string }) {
  if (pontos.length < 2) return null
  const v = pontos.map(p => Number(p.value)), min = Math.min(...v), max = Math.max(...v), w = 240, h = 56
  const x = (i: number) => (i / (pontos.length - 1)) * (w - 8) + 4
  const y = (n: number) => max === min ? h / 2 : h - 6 - ((n - min) / (max - min)) * (h - 12)
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-14" aria-hidden="true">
      <polyline fill="none" stroke={cor} strokeWidth="2" strokeLinejoin="round" points={v.map((n, i) => `${x(i)},${y(n)}`).join(' ')} />
      {v.map((n, i) => <circle key={i} cx={x(i)} cy={y(n)} r="2.6" fill={cor} />)}
    </svg>
  )
}

/** Peso e cintura com o percentual desde a entrada, e comparação dos questionários entre entrada, 12 meses e fim. */
export function EvolucaoObesidade({ pid, mat }: { pid: string; mat: Matricula }) {
  const [med, setMed] = useState<Medida[]>([])
  const [resp, setResp] = useState<Resposta[]>([])
  useEffect(() => {
    supabase.from('measurements').select('code, value, measured_at').eq('patient_id', pid).in('code', ['peso', 'cintura']).order('measured_at').then(({ data }) => setMed((data as Medida[]) ?? []))
    supabase.from('questionnaire_responses').select('score, band_label, submitted_at, questionnaires(slug)').eq('patient_id', pid).order('submitted_at').then(({ data }) => setResp((data as unknown as Resposta[]) ?? []))
  }, [pid])

  const inicio = dia(mat.start_date).getTime()
  const fim = dia(mat.end_date).getTime()
  const mes12 = (() => { const d = dia(mat.start_date); d.setMonth(d.getMonth() + 12); return d.getTime() })()
  const longo = (mat.programs?.duration_months ?? 0) >= 24
  const momento = (t: number) => t <= inicio + 45 * 864e5 ? 'entrada' : longo && Math.abs(t - mes12) <= 45 * 864e5 ? 'm12' : t >= fim - 45 * 864e5 ? 'fim' : null
  const colunas = longo ? (['entrada', 'm12', 'fim'] as const) : (['entrada', 'fim'] as const)
  const ROT = { entrada: 'Entrada', m12: '12 meses', fim: 'Fim' }

  const tabela = useMemo(() => {
    const t: Record<string, Partial<Record<string, string>>> = {}
    for (const r of resp) {
      const slug = r.questionnaires?.slug; const m = momento(new Date(r.submitted_at).getTime())
      if (!slug || !m || !NOMES[slug] || r.score == null) continue
      t[slug] = { ...t[slug], [m]: `${Number(r.score)}${r.band_label ? ` · ${r.band_label}` : ''}` }
    }
    for (const code of ['peso', 'cintura']) for (const x of med.filter(z => z.code === code)) {
      const m = momento(dia(x.measured_at).getTime()); if (!m) continue
      t[code] = { ...t[code], [m]: `${Number(x.value)} ${code === 'peso' ? 'kg' : 'cm'}` }
    }
    return t
  }, [resp, med])

  const linha = (code: 'peso' | 'cintura', nome: string, un: string, cor: string) => {
    const s = med.filter(m => m.code === code)
    if (!s.length) return <div className="flex-1 min-w-[220px]"><p className="rotulo">{nome}</p><p className="text-corpo text-apoio mt-1">Sem registro</p></div>
    const p = Number(s[0].value), u = Number(s[s.length - 1].value), pct = p ? ((u - p) / p) * 100 : 0
    return (
      <div className="flex-1 min-w-[220px]">
        <p className="rotulo">{nome}</p>
        <p className="numero mt-1">{u.toLocaleString('pt-BR')}<span className="text-meta text-apoio"> {un}</span></p>
        {s.length > 1 && <p className="text-meta text-apoio">{pct > 0 ? '+' : ''}{pct.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% desde {dataBR(s[0].measured_at)} ({p.toLocaleString('pt-BR')} {un})</p>}
        <Serie pontos={s} cor={cor} />
      </div>
    )
  }
  const linhasTab = [['peso', 'Peso'], ['cintura', 'Cintura'], ['phq9', 'PHQ-9'], ['gad7', 'GAD-7'], ['ecap', 'ECAP'], ['stopbang', 'STOP-Bang'], ['ipaq', 'IPAQ (min/semana)']].filter(([k]) => tabela[k])

  return (
    <Bloco icone={<Icone tema="evolucao" fundo tamanho={36} />} titulo="Evolução no programa" sub="Peso e cintura informados nos check-ins e nas consultas">
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap gap-6">{linha('peso', 'Peso', 'kg', 'rgb(47 104 92)')}{linha('cintura', 'Cintura', 'cm', 'rgb(140 118 96)')}</div>
        {linhasTab.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-corpo">
              <thead><tr className="text-left text-meta text-apoio"><th className="font-normal py-1.5 pr-3">Avaliação completa</th>{colunas.map(c => <th key={c} className="font-normal py-1.5 px-3">{ROT[c]}</th>)}</tr></thead>
              <tbody>{linhasTab.map(([k, n]) => (
                <tr key={k} className="border-t border-regra"><td className="py-2 pr-3 font-medium">{n}</td>
                  {colunas.map(c => <td key={c} className="py-2 px-3 tabular-nums">{tabela[k][c] ?? <span className="text-apoio/60">·</span>}</td>)}</tr>
              ))}</tbody>
            </table>
            <p className="text-meta text-apoio mt-2">Entrada: até 45 dias do início. {longo ? '12 meses: 45 dias antes ou depois. ' : ''}Fim: últimos 45 dias do programa. <Selo>escores visíveis só para a equipe</Selo></p>
          </div>
        )}
      </div>
    </Bloco>
  )
}
