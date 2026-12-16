import { useCallback, useEffect, useMemo, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { Aviso, Bloco, Botao, Selo } from '../../components/ui'
import { Icone } from '../../components/icones'
import { dataBR } from '../../lib/faixas'
import { dataHora, type Encontro } from '../../lib/programa'
import {
  CATEGORIA, COLUNA, ESQUEMA, GRUPO_MATRIZ, PERFIL, TIPO, esquemaSugerido,
  type Categoria, type ColunaMatriz, type Esquema, type ItemMatriz, type Perfil, type PerfilDiabetes, type Registro, type TipoDiabetes,
} from '../../lib/diabetes'

const VAZIO = {
  tipo: 'dm2' as TipoDiabetes, ano_diagnostico: '', perfil: 'C' as Perfil, sensor_modelo: '', esquema: 'sem_hipoglicemiante' as Esquema,
  categoria_risco: '' as Categoria | '', meta_flexivel: false, contagem_carboidratos: false, relacao_ic: '', fator_sensibilidade: '', motivo: '',
}

/** Perfil do diabetes: tipo, perfil de monitorização e esquema. Cada mudança fica no histórico. */
export function PerfilDiabetesBloco({ pid, podeEditar }: { pid: string; podeEditar: boolean }) {
  const [lista, setLista] = useState<PerfilDiabetes[] | null>(null)
  const [classes, setClasses] = useState<string[]>([])
  const [edit, setEdit] = useState(false)
  const [f, setF] = useState(VAZIO)
  const [hist, setHist] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const carregar = useCallback(() => {
    supabase.from('diabetes_profiles').select('*, profiles:author(full_name)').eq('patient_id', pid).order('created_at', { ascending: false })
      .then(({ data }) => setLista((data as PerfilDiabetes[]) ?? []))
    supabase.from('conducts').select('drug_class').eq('patient_id', pid).eq('kind', 'medicacao').eq('active', true)
      .then(({ data }) => setClasses((data ?? []).map(c => c.drug_class).filter(Boolean)))
  }, [pid])
  useEffect(carregar, [carregar])
  const atual = lista?.[0]
  const sugerido = esquemaSugerido(classes)

  function abrir() {
    setErro(null)
    setF(atual ? {
      tipo: atual.tipo, ano_diagnostico: atual.ano_diagnostico ? String(atual.ano_diagnostico) : '', perfil: atual.perfil, sensor_modelo: atual.sensor_modelo ?? '',
      esquema: atual.esquema, categoria_risco: atual.categoria_risco ?? '', meta_flexivel: atual.meta_flexivel, contagem_carboidratos: atual.contagem_carboidratos,
      relacao_ic: atual.relacao_ic ?? '', fator_sensibilidade: atual.fator_sensibilidade ?? '', motivo: '',
    } : { ...VAZIO, esquema: sugerido })
    setEdit(true)
  }
  async function salvar() {
    setErro(null)
    if (atual && !f.motivo.trim()) return setErro('Informe o motivo da mudança. Ele fica no histórico.')
    const ano = f.ano_diagnostico ? Number(f.ano_diagnostico) : null
    if (ano != null && (ano < 1920 || ano > new Date().getFullYear())) return setErro('Ano do diagnóstico inválido.')
    const { error } = await supabase.from('diabetes_profiles').insert({
      patient_id: pid, tipo: f.tipo, ano_diagnostico: ano, perfil: f.perfil, sensor_modelo: f.perfil === 'S' ? f.sensor_modelo.trim() || null : null,
      esquema: f.esquema, categoria_risco: f.categoria_risco || null, meta_flexivel: f.meta_flexivel,
      contagem_carboidratos: f.tipo === 'dm1' && f.contagem_carboidratos, relacao_ic: f.tipo === 'dm1' ? f.relacao_ic.trim() || null : null,
      fator_sensibilidade: f.tipo === 'dm1' ? f.fator_sensibilidade.trim() || null : null, motivo: f.motivo.trim() || null,
    })
    if (error) return setErro('Não foi possível salvar.')
    setEdit(false); carregar()
  }

  const escolha = <K extends string>(rotulo: string, valor: K, opcoes: Array<[K, string]>, aoMudar: (v: K) => void) => (
    <div className="flex flex-col gap-1.5"><span className="text-meta text-apoio">{rotulo}</span>
      <div role="radiogroup" aria-label={rotulo} className="flex flex-wrap gap-1.5">
        {opcoes.map(([k, r]) => (
          <button key={k} type="button" role="radio" aria-checked={valor === k} onClick={() => aoMudar(k)}
            className={`rounded-full border px-3.5 min-h-[36px] text-corpo transition-colors ${valor === k ? 'border-cafe bg-cafe text-creme' : 'border-borda bg-folha hover:border-controle'}`}>{r}</button>
        ))}
      </div>
    </div>
  )

  return (
    <Bloco icone={<Icone tema="metabolismo" fundo tamanho={36} />} titulo="Perfil do diabetes"
      sub={atual ? `Desde ${dataBR(atual.created_at)}${atual.profiles?.full_name ? ` · ${atual.profiles.full_name}` : ''}` : 'Definido na consulta de entrada'}
      acao={podeEditar && !edit ? <Botao variante="linha" tamanho="sm" onClick={abrir}>{atual ? 'Mudar' : 'Definir'}</Botao> : undefined}>
      {lista === null ? <p className="text-corpo text-apoio">Carregando</p> : edit ? (
        <div className="flex flex-col gap-4">
          {escolha('Tipo', f.tipo, Object.entries(TIPO) as Array<[TipoDiabetes, string]>, v => setF({ ...f, tipo: v, perfil: v === 'dm1' && !atual ? 'S' : f.perfil }))}
          <label className="flex flex-col gap-1.5 text-meta text-apoio">Ano do diagnóstico
            <input inputMode="numeric" value={f.ano_diagnostico} onChange={e => setF({ ...f, ano_diagnostico: e.target.value.replace(/\D/g, '').slice(0, 4) })} className="campo w-32" placeholder="2019" /></label>
          {escolha('Perfil de monitorização', f.perfil, (Object.keys(PERFIL) as Perfil[]).map(k => [k, PERFIL[k][0]]), v => setF({ ...f, perfil: v }))}
          <p className="text-meta text-apoio -mt-2">{PERFIL[f.perfil][1]}{f.tipo === 'dm1' && f.perfil === 'C' ? ' No tipo 1, o padrão é o sensor; o perfil C fica para quem não aderir.' : ''}</p>
          {f.perfil === 'S' && <label className="flex flex-col gap-1.5 text-meta text-apoio">Modelo do sensor
            <input value={f.sensor_modelo} onChange={e => setF({ ...f, sensor_modelo: e.target.value })} className="campo" placeholder="Ex.: FreeStyle Libre 2" /></label>}
          <label className="flex flex-col gap-1.5 text-meta text-apoio">Esquema de tratamento
            <select value={f.esquema} onChange={e => setF({ ...f, esquema: e.target.value as Esquema })} className="campo">
              {(Object.keys(ESQUEMA) as Esquema[]).map(k => <option key={k} value={k}>{ESQUEMA[k][0]}</option>)}
            </select>
            <span>{ESQUEMA[f.esquema][1]}.{f.esquema !== sugerido ? ` As medicações cadastradas sugerem: ${ESQUEMA[sugerido][0].toLowerCase()}.` : ''}</span></label>
          <label className="flex flex-col gap-1.5 text-meta text-apoio">Categoria de risco cardiovascular (SBD/SBC)
            <select value={f.categoria_risco} onChange={e => setF({ ...f, categoria_risco: e.target.value as Categoria | '' })} className="campo">
              <option value="">Ainda não definida</option>{(Object.keys(CATEGORIA) as Categoria[]).map(k => <option key={k} value={k}>{CATEGORIA[k]}</option>)}
            </select></label>
          <label className="flex items-start gap-2 text-corpo"><input type="checkbox" className="mt-1 accent-cafe" checked={f.meta_flexivel} onChange={e => setF({ ...f, meta_flexivel: e.target.checked })} />
            Idoso frágil ou alto risco de hipoglicemia (metas do sensor mais flexíveis)</label>
          {f.tipo === 'dm1' && (
            <div className="painel-tom p-3 flex flex-col gap-3">
              <p className="text-meta text-apoio">Tipo 1: preenchido pela médica. O sistema não calcula nem sugere dose.</p>
              <label className="flex items-start gap-2 text-corpo"><input type="checkbox" className="mt-1 accent-cafe" checked={f.contagem_carboidratos} onChange={e => setF({ ...f, contagem_carboidratos: e.target.checked })} />Faz contagem de carboidratos</label>
              <div className="grid sm:grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 text-meta text-apoio">Relação insulina/carboidrato<input value={f.relacao_ic} onChange={e => setF({ ...f, relacao_ic: e.target.value })} className="campo" placeholder="Ex.: 1 UI para 15 g" /></label>
                <label className="flex flex-col gap-1 text-meta text-apoio">Fator de sensibilidade<input value={f.fator_sensibilidade} onChange={e => setF({ ...f, fator_sensibilidade: e.target.value })} className="campo" placeholder="Ex.: 1 UI baixa 50 mg/dL" /></label>
              </div>
            </div>
          )}
          {atual && <label className="flex flex-col gap-1.5 text-meta text-apoio">Motivo da mudança
            <textarea rows={2} value={f.motivo} onChange={e => setF({ ...f, motivo: e.target.value })} className="campo" placeholder="Fica registrado no histórico" /></label>}
          {erro && <Aviso tipo="erro">{erro}</Aviso>}
          <div className="flex gap-2"><Botao onClick={salvar}>Salvar</Botao><Botao variante="texto" onClick={() => setEdit(false)}>Cancelar</Botao></div>
        </div>
      ) : !atual ? (
        <p className="text-corpo text-apoio">Defina o tipo, o perfil de monitorização e o esquema de tratamento. Eles decidem os lembretes de glicemia e os itens obrigatórios das consultas.</p>
      ) : (
        <div className="flex flex-col gap-3">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-corpo">
            <div><dt className="rotulo">Tipo</dt><dd>{TIPO[atual.tipo]}{atual.ano_diagnostico ? ` · desde ${atual.ano_diagnostico}` : ''}</dd></div>
            <div><dt className="rotulo">Monitorização</dt><dd>{PERFIL[atual.perfil][0]}{atual.sensor_modelo ? ` · ${atual.sensor_modelo}` : ''}</dd></div>
            <div><dt className="rotulo">Esquema</dt><dd>{ESQUEMA[atual.esquema][0]}</dd></div>
            <div><dt className="rotulo">Risco cardiovascular</dt><dd>{atual.categoria_risco ? CATEGORIA[atual.categoria_risco] : <span className="text-apoio">A definir</span>}{atual.meta_flexivel ? ' · metas flexíveis' : ''}</dd></div>
            {atual.tipo === 'dm1' && (atual.relacao_ic || atual.fator_sensibilidade || atual.contagem_carboidratos) && (
              <div className="col-span-2"><dt className="rotulo">Tipo 1</dt><dd>{[atual.contagem_carboidratos ? 'contagem de carboidratos' : null, atual.relacao_ic ? `I/C ${atual.relacao_ic}` : null, atual.fator_sensibilidade ? `FS ${atual.fator_sensibilidade}` : null].filter(Boolean).join(' · ')}</dd></div>
            )}
          </dl>
          {atual.esquema !== sugerido && <p className="text-meta text-terracota">As medicações ativas sugerem outro esquema: {ESQUEMA[sugerido][0].toLowerCase()}. Confira o perfil.</p>}
          {lista.length > 1 && (
            <div>
              <button onClick={() => setHist(!hist)} aria-expanded={hist} className="text-meta text-apoio hover:text-texto inline-flex items-center gap-1">
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${hist ? 'rotate-180' : ''}`} />Histórico ({lista.length - 1})</button>
              {hist && <ul className="mt-2">{lista.slice(1).map((x, i) => (
                <li key={x.id} className="py-2 border-t border-regra text-meta">
                  <p className="text-corpo">{TIPO[x.tipo]} · {PERFIL[x.perfil][0]} · {ESQUEMA[x.esquema][0]}</p>
                  <p className="text-apoio">{dataBR(x.created_at)} a {dataBR(lista[i].created_at)}{lista[i].motivo ? ` · trocado por: ${lista[i].motivo}` : ''}</p>
                </li>))}</ul>}
            </div>
          )}
        </div>
      )}
    </Bloco>
  )
}

type Medida = { code: string; value: number; measured_at: string }
type Estado = Record<string, { situacao: Registro['situacao'] | ''; justificativa: string; sugerido?: boolean }>

/** Matriz da consulta: cada item obrigatório precisa estar feito ou justificado para concluir. */
export function MatrizConsulta({ enc, pid, podeEditar, aoMudar }: { enc: Encontro; pid: string; podeEditar: boolean; aoMudar: () => void }) {
  const [itens, setItens] = useState<ItemMatriz[] | null>(null)
  const [estado, setEstado] = useState<Estado>({})
  const [salvos, setSalvos] = useState<Registro[]>([])
  const [achados, setAchados] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState<{ t: 'ok' | 'erro'; m: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const realizado = enc.status === 'realizado'

  const carregar = useCallback(async () => {
    const desde = new Date(`${enc.target_date}T12:00:00`); desde.setDate(desde.getDate() - 45)
    const d0 = desde.toISOString().slice(0, 10)
    const [{ data: it }, { data: reg }, { data: med }, { data: bio }] = await Promise.all([
      supabase.rpc('itens_da_consulta', { p_enc: enc.id }),
      supabase.from('encounter_checks').select('codigo, situacao, justificativa, at').eq('encounter_id', enc.id),
      supabase.from('measurements').select('code, value, measured_at').eq('patient_id', pid).gte('measured_at', d0).order('measured_at', { ascending: false }),
      supabase.from('bioimpedance').select('measured_at').eq('patient_id', pid).gte('measured_at', d0).order('measured_at', { ascending: false }).limit(1),
    ])
    const lista = (it as ItemMatriz[]) ?? []
    const regs = (reg as Registro[]) ?? []
    const ms = (med as Medida[]) ?? []
    const ach: Record<string, string> = {}
    const completos = new Set<string>()
    for (const i of lista) {
      if (i.indicadores.includes('bio')) { if (bio?.[0]) { ach[i.codigo] = `bioimpedância em ${dataBR(bio[0].measured_at)}`; completos.add(i.codigo) } continue }
      const encontrados = i.indicadores.map(c => ms.find(m => m.code === c)).filter(Boolean) as Medida[]
      if (encontrados.length) ach[i.codigo] = `registrado em ${dataBR(encontrados[0].measured_at)}${encontrados.length < i.indicadores.length ? ' (em parte)' : ''}`
      if (encontrados.length === i.indicadores.length) completos.add(i.codigo)
    }
    const est: Estado = {}
    for (const i of lista) {
      const r = regs.find(x => x.codigo === i.codigo)
      est[i.codigo] = r ? { situacao: r.situacao, justificativa: r.justificativa ?? '' }
        : completos.has(i.codigo) && !realizado ? { situacao: 'feito', justificativa: '', sugerido: true } : { situacao: '', justificativa: '' }
    }
    setItens(lista); setSalvos(regs); setAchados(ach); setEstado(est)
  }, [enc.id, enc.target_date, pid, realizado])
  useEffect(() => { carregar() }, [carregar])

  const pendentes = useMemo(() => (itens ?? []).filter(i => i.nivel === 'obr' && !(estado[i.codigo]?.situacao === 'feito' || (estado[i.codigo]?.situacao === 'justificado' && estado[i.codigo].justificativa.trim()))), [itens, estado])
  const mudou = useMemo(() => (itens ?? []).some(i => {
    const s = salvos.find(x => x.codigo === i.codigo), e = estado[i.codigo]
    return (s?.situacao ?? '') !== (e?.situacao ?? '') || (s?.justificativa ?? '') !== (e?.justificativa.trim() ?? '')
  }), [itens, salvos, estado])

  async function salvar(concluir: boolean) {
    if (!itens) return
    setMsg(null); setOcupado(true)
    const payload = itens.map(i => ({ codigo: i.codigo, situacao: estado[i.codigo]?.situacao || null, justificativa: estado[i.codigo]?.justificativa.trim() || null }))
      .filter(p => p.situacao || salvos.some(s => s.codigo === p.codigo))
    const { error } = await supabase.rpc('salvar_matriz', { p_enc: enc.id, p_itens: payload, p_concluir: concluir })
    setOcupado(false)
    if (error) return setMsg({ t: 'erro', m: error.message.replace(/^.*?Faltam/, 'Faltam') })
    setMsg({ t: 'ok', m: concluir ? 'Consulta concluída.' : 'Matriz salva.' })
    await carregar()
    if (concluir) aoMudar()
  }
  const marcar = (codigo: string, situacao: Registro['situacao'] | '') =>
    setEstado(s => ({ ...s, [codigo]: { situacao: s[codigo]?.situacao === situacao ? '' : situacao, justificativa: s[codigo]?.justificativa ?? '' } }))

  if (!itens) return <p className="text-corpo text-apoio py-2">Carregando a matriz</p>
  const grupos = Object.keys(GRUPO_MATRIZ).filter(g => itens.some(i => i.grupo === g))
  const obr = itens.filter(i => i.nivel === 'obr').length

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-meta text-apoio">
        <span>Coluna {COLUNA[enc.matriz as ColunaMatriz]} da matriz</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-cafe" />obrigatório</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full border border-cafe" />se indicado</span>
        <span className="ml-auto tabular-nums">{obr - pendentes.length} de {obr} obrigatórios</span>
      </div>
      {grupos.map(g => (
        <fieldset key={g} className="rounded-lg border border-borda bg-folha">
          <legend className="sr-only">{GRUPO_MATRIZ[g]}</legend>
          <p className="rotulo px-4 pt-3 pb-1">{GRUPO_MATRIZ[g]}</p>
          <ul>
            {itens.filter(i => i.grupo === g).map(i => {
              const e = estado[i.codigo] ?? { situacao: '', justificativa: '' }
              const s = salvos.find(x => x.codigo === i.codigo)
              return (
                <li key={i.codigo} className="px-4 py-2.5 border-t border-regra first:border-t-0">
                  <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                    <span className={`mt-1.5 w-2.5 h-2.5 rounded-full shrink-0 ${i.nivel === 'obr' ? 'bg-cafe' : 'border border-cafe'}`} aria-label={i.nivel === 'obr' ? 'Obrigatório' : 'Se indicado'} />
                    <div className="flex-1 min-w-[180px]">
                      <p className="text-corpo">{i.rotulo}</p>
                      <p className="text-meta text-apoio">{[achados[i.codigo] ? `${achados[i.codigo][0].toUpperCase()}${achados[i.codigo].slice(1)}` : null, e.sugerido && !s ? 'marcado como feito pelo registro encontrado' : null, i.nota].filter(Boolean).join(' · ')}</p>
                      {s && <p className="text-meta text-apoio">{s.situacao === 'feito' ? 'Feito' : 'Justificado'}{s.at ? ` em ${dataHora(s.at)}` : ''}</p>}
                    </div>
                    {podeEditar ? (
                      <div className="flex gap-1.5" role="group" aria-label={`Situação de ${i.rotulo}`}>
                        <button type="button" aria-pressed={e.situacao === 'feito'} onClick={() => marcar(i.codigo, 'feito')}
                          className={`inline-flex items-center gap-1 rounded-full border px-3 min-h-[34px] text-meta ${e.situacao === 'feito' ? 'border-oliva bg-oliva text-creme' : 'border-borda hover:border-controle'}`}><Check className="w-3.5 h-3.5" />Feito</button>
                        {(i.nivel === 'obr' || e.situacao === 'justificado') && <button type="button" aria-pressed={e.situacao === 'justificado'} onClick={() => marcar(i.codigo, 'justificado')}
                          className={`rounded-full border px-3 min-h-[34px] text-meta ${e.situacao === 'justificado' ? 'border-cobre bg-cobre text-creme' : 'border-borda hover:border-controle'}`}>Justificar</button>}
                      </div>
                    ) : e.situacao ? <Selo tom={e.situacao === 'feito' ? 'ok' : 'alerta'}>{e.situacao === 'feito' ? 'Feito' : 'Justificado'}</Selo> : null}
                  </div>
                  {e.situacao === 'justificado' && (podeEditar ? (
                    <label className="block mt-2 ml-5"><span className="sr-only">Justificativa de {i.rotulo}</span>
                      <input value={e.justificativa} onChange={x => setEstado(st => ({ ...st, [i.codigo]: { ...e, justificativa: x.target.value } }))} className="campo"
                        placeholder="Por que não foi feito nesta consulta" /></label>
                  ) : e.justificativa ? <p className="mt-1 ml-5 text-meta">{e.justificativa}</p> : null)}
                </li>
              )
            })}
          </ul>
        </fieldset>
      ))}
      {msg && <Aviso tipo={msg.t}>{msg.m}</Aviso>}
      {podeEditar && (
        <div className="flex flex-wrap items-center gap-2">
          <Botao variante="linha" disabled={ocupado || !mudou} onClick={() => salvar(false)}>Salvar</Botao>
          {!realizado && <Botao disabled={ocupado || pendentes.length > 0} onClick={() => salvar(true)}><Check className="w-4 h-4" />Concluir consulta</Botao>}
          {!realizado && pendentes.length > 0 && <p className="text-meta text-apoio">Falta{pendentes.length > 1 ? 'm' : ''} {pendentes.length} obrigatório{pendentes.length > 1 ? 's' : ''} para concluir.</p>}
        </div>
      )}
    </div>
  )
}
