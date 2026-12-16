import { useEffect, useRef, useState } from 'react'
import { Download, FileText, Upload, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { classeSugerida } from '../lib/diabetes'
import { useAuth } from '../auth/AuthProvider'
import { Aviso, Botao } from './ui'
import { Icone } from './icones'
import { dataBR } from '../lib/faixas'
import { daPaciente } from '../lib/vista'
import {
  TIPO_RECEITA, diasDeValidade, lerMemed, receitaValida, somarDias, textoDoPdf,
  type DadosReceita, type ItemReceita, type TipoReceita,
} from '../lib/receita'

export type Receita = {
  id: string; patient_id: string; file_path: string; numero: string | null; tipo: TipoReceita
  emitida_em: string; valida_ate: string; uso_continuo: boolean; token: string | null; codigo: string | null
  itens: ItemReceita[]; orientacoes: string | null; active: boolean; created_at: string
}

const campo = 'w-full rounded-md border border-controle bg-folha px-3 text-corpo focus:outline-none focus:border-cafe min-h-[40px]'

export async function baixarReceita(id: string) {
  const { data, error } = await supabase.functions.invoke('receita', { body: { id } })
  if (error || !data?.url) {
    let m = 'Não foi possível baixar a receita.'
    try { m = (await (error as { context?: Response })?.context?.json())?.erro ?? m } catch { /* mantém a mensagem padrão */ }
    throw new Error(m)
  }
  window.location.assign(data.url as string)
}

const diasAte = (iso: string) => Math.round((new Date(`${iso}T12:00:00`).getTime() - new Date(new Date().toLocaleDateString('sv-SE') + 'T12:00:00').getTime()) / 864e5)

function SeloValidade({ r, grande }: { r: Receita; grande?: boolean }) {
  const d = diasAte(r.valida_ate)
  const cls = d < 0 ? 'bg-areia/60 text-apoio' : d <= 7 ? 'bg-[#f5e1d6] text-terracota' : 'bg-[#e3ecd9] text-oliva'
  const txt = d < 0 ? `Vencida em ${dataBR(r.valida_ate)}` : d === 0 ? 'Vence hoje' : `Válida até ${dataBR(r.valida_ate)}${d <= 7 ? ` · faltam ${d} dia${d > 1 ? 's' : ''}` : ''}`
  return <span className={`inline-flex items-center rounded-full px-3 ${grande ? 'py-1.5 text-[15px]' : 'py-0.5 text-meta'} font-medium ${cls}`}>{txt}</span>
}

type Rascunho = { chave: string; arquivo: File; d: DadosReceita & { valida_ate: string; orientacoes: string }; aviso: string }

/** Lê um PDF da Memed. Se não der para ler, devolve o formulário em branco para preencher à mão. */
async function lerArquivo(f: File): Promise<Rascunho> {
  const chave = crypto.randomUUID()
  try {
    const lido = lerMemed(await textoDoPdf(f))
    return { chave, arquivo: f, d: { ...lido, valida_ate: somarDias(lido.emitida_em, diasDeValidade(lido.tipo, lido.itens)), orientacoes: '' },
      aviso: lido.itens.length ? '' : 'Não encontrei os medicamentos no PDF. Preencha abaixo.' }
  } catch {
    const hoje = new Date().toLocaleDateString('sv-SE')
    return { chave, arquivo: f, d: { numero: '', emitida_em: hoje, tipo: 'simples', uso_continuo: false, token: '', codigo: '', paciente_nome: '', itens: [], valida_ate: somarDias(hoje, 180), orientacoes: '' },
      aviso: 'Não consegui ler este PDF. Preencha os dados abaixo.' }
  }
}

/** Na ficha (equipe): enviar um ou vários PDFs, conferir o que foi lido e salvar tudo como conduta. */
export function ReceitasEquipe({ pid, aoMudar }: { pid: string; aoMudar: () => void }) {
  const { session } = useAuth()
  const [lista, setLista] = useState<Receita[]>([])
  const [nome, setNome] = useState('')
  const [rascunhos, setRascunhos] = useState<Rascunho[]>([])
  const [fase, setFase] = useState<'lendo' | 'salvando' | null>(null)
  const [erro, setErro] = useState('')
  const entrada = useRef<HTMLInputElement>(null)

  const carregar = () => supabase.from('prescriptions').select('*').eq('patient_id', pid).eq('active', true).order('emitida_em', { ascending: false })
    .then(({ data }) => setLista((data as Receita[]) ?? []))
  useEffect(() => {
    carregar()
    supabase.from('patients').select('full_name').eq('id', pid).maybeSingle().then(({ data }) => setNome(data?.full_name ?? ''))
  }, [pid])

  async function escolher(arquivos: File[]) {
    if (!arquivos.length) return
    setErro('')
    const pdfs = arquivos.filter(f => f.type === 'application/pdf')
    if (!pdfs.length) return setErro('Envie o PDF da receita.')
    setFase('lendo')
    const lidos = await Promise.all(pdfs.map(lerArquivo))
    setRascunhos(r => [...r, ...lidos])
    if (pdfs.length < arquivos.length) setErro(`${arquivos.length - pdfs.length} arquivo(s) não eram PDF e ficaram de fora.`)
    setFase(null)
  }

  const mudar = (chave: string, d: Rascunho['d']) => setRascunhos(rs => rs.map(r => r.chave === chave ? { ...r, d } : r))
  const tirar = (chave: string) => setRascunhos(rs => rs.filter(r => r.chave !== chave))

  async function salvarUma(r: Rascunho): Promise<string | null> {
    const { d, arquivo } = r
    const itens = d.itens.filter(i => i.nome.trim())
    if (!itens.length) return `${arquivo.name}: inclua pelo menos um medicamento.`
    const caminho = `${pid}/${crypto.randomUUID()}.pdf`
    const up = await supabase.storage.from('receitas').upload(caminho, arquivo, { contentType: 'application/pdf' })
    if (up.error) return `${arquivo.name}: não foi possível enviar o arquivo.`
    const { data: rx, error } = await supabase.from('prescriptions').insert({
      patient_id: pid, file_path: caminho, numero: d.numero || null, tipo: d.tipo, emitida_em: d.emitida_em, valida_ate: d.valida_ate,
      uso_continuo: d.uso_continuo, token: d.token || null, codigo: d.codigo || null, itens, orientacoes: d.orientacoes.trim() || null, created_by: session?.user.id,
    }).select('id').single()
    if (error || !rx) return `${arquivo.name}: não foi possível salvar a receita.`
    await supabase.from('conducts').insert(itens.map(i => ({
      patient_id: pid, kind: 'medicacao', title: i.nome, detail: i.posologia || null, started_at: d.emitida_em, prescription_id: rx.id, created_by: session?.user.id,
      drug_class: classeSugerida(`${i.nome} ${i.principio}`) || null,
    })))
    return null
  }

  async function salvar() {
    const semItem = rascunhos.find(r => !r.d.itens.some(i => i.nome.trim()))
    if (semItem) return setErro(`${semItem.arquivo.name}: inclua pelo menos um medicamento.`)
    setFase('salvando'); setErro('')
    const falhas: string[] = []
    const restantes: Rascunho[] = []
    for (const r of rascunhos) {
      const e = await salvarUma(r)
      if (e) { falhas.push(e); restantes.push(r) }
    }
    setRascunhos(restantes); setFase(null)
    if (falhas.length) setErro(falhas.join(' '))
    carregar(); aoMudar()
  }

  async function arquivar(r: Receita) {
    await supabase.from('prescriptions').update({ active: false }).eq('id', r.id)
    carregar()
  }

  const editando = rascunhos.length > 0

  return (
    <div className="px-5 pb-5 pt-4 border-t border-borda flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <p className="rotulo">Receitas</p>
        <input ref={entrada} type="file" accept="application/pdf" multiple className="sr-only" id={`rx-${pid}`} onChange={e => { escolher([...(e.target.files ?? [])]); e.target.value = '' }} />
        <Botao variante="linha" tamanho="sm" onClick={() => entrada.current?.click()} disabled={fase !== null}>
          <Upload className="w-4 h-4" />{fase === 'lendo' ? 'Lendo os PDFs' : editando ? 'Adicionar mais PDFs' : 'Enviar receitas (PDF)'}
        </Botao>
      </div>

      {!editando && lista.length === 0 && <p className="text-corpo text-apoio">Envie os PDFs da Memed, um ou vários de uma vez. Os medicamentos entram nas condutas e a paciente vê como usar e baixa a receita enquanto ela for válida.</p>}

      {!editando && lista.map(r => (
        <div key={r.id} className="painel-tom p-3.5 flex flex-col gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <FileText className="w-4 h-4 text-apoio" />
            <span className="text-corpo font-medium">{TIPO_RECEITA[r.tipo]}</span>
            <span className="text-meta text-apoio">emitida em {dataBR(r.emitida_em)}{r.numero ? ` · n.º ${r.numero}` : ''}</span>
            <span className="ml-auto"><SeloValidade r={r} /></span>
          </div>
          <ul className="text-corpo">{r.itens.map((i, k) => <li key={k}>· {i.nome}{i.quantidade ? <span className="text-apoio"> ({i.quantidade})</span> : null}</li>)}</ul>
          <div className="flex gap-4">
            <button onClick={() => baixarReceita(r.id).catch(e => setErro((e as Error).message))} className="inline-flex items-center gap-1.5 text-corpo text-cafe hover:underline"><Download className="w-4 h-4" />Baixar PDF</button>
            <button onClick={() => arquivar(r)} className="text-corpo text-apoio hover:text-terracota">Arquivar</button>
          </div>
        </div>
      ))}

      {editando && (<>
        <p className="text-meta text-apoio">{rascunhos.length > 1 ? `${rascunhos.length} receitas para conferir.` : 'Confira o que foi lido do PDF.'} Ajuste o que precisar e salve tudo de uma vez.</p>
        {rascunhos.map(r => <FormReceita key={r.chave} r={r} nome={nome} aoMudar={d => mudar(r.chave, d)} aoTirar={() => tirar(r.chave)} />)}
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <div className="flex flex-wrap gap-2">
          <Botao onClick={salvar} disabled={fase !== null}>{fase === 'salvando' ? 'Salvando' : rascunhos.length > 1 ? `Salvar ${rascunhos.length} receitas e condutas` : 'Salvar receita e condutas'}</Botao>
          <Botao variante="linha" onClick={() => { setRascunhos([]); setErro('') }} disabled={fase === 'salvando'}>Cancelar</Botao>
        </div>
      </>)}
      {!editando && erro && <Aviso tipo="erro">{erro}</Aviso>}
    </div>
  )
}

/** Conferência de uma receita lida do PDF. */
function FormReceita({ r, nome, aoMudar, aoTirar }: { r: Rascunho; nome: string; aoMudar: (d: Rascunho['d']) => void; aoTirar: () => void }) {
  const { d, arquivo } = r
  const setD = aoMudar
  const mudarTipo = (tipo: TipoReceita) => setD({ ...d, tipo, valida_ate: somarDias(d.emitida_em, diasDeValidade(tipo, d.itens)) })
  const item = (i: number, k: keyof ItemReceita, v: string) => setD({ ...d, itens: d.itens.map((x, j) => j === i ? { ...x, [k]: v } : x) })
  const primeiro = (s: string) => s.trim().split(/\s+/)[0]?.toLowerCase() ?? ''
  const nomeDiferente = d.paciente_nome && nome && primeiro(d.paciente_nome) !== primeiro(nome)
  return (
        <div className="rounded-lg border border-controle bg-folha p-4 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-apoio" />
            <p className="text-corpo font-medium flex-1 truncate">{arquivo.name}</p>
            <button onClick={aoTirar} aria-label="Tirar esta receita" className="w-8 h-8 grid place-items-center rounded hover:bg-tom"><X className="w-4 h-4" /></button>
          </div>
          {r.aviso && <Aviso>{r.aviso}</Aviso>}
          {nomeDiferente && <Aviso tipo="erro">A receita está em nome de {d.paciente_nome}, e esta ficha é de {nome}. Confira se é o arquivo certo.</Aviso>}
          {d.itens.map((i, k) => (
            <div key={k} className="painel-tom p-3 flex flex-col gap-2">
              <div className="flex gap-2">
                <input aria-label="Medicamento" value={i.nome} onChange={e => item(k, 'nome', e.target.value)} className={campo} placeholder="Medicamento" />
                <input aria-label="Quantidade" value={i.quantidade} onChange={e => item(k, 'quantidade', e.target.value)} className={`${campo} !w-36`} placeholder="Quantidade" />
                <button onClick={() => setD({ ...d, itens: d.itens.filter((_, j) => j !== k) })} aria-label="Remover medicamento" className="w-10 shrink-0 grid place-items-center rounded hover:bg-ativo"><X className="w-4 h-4" /></button>
              </div>
              <input aria-label="Princípio ativo" value={i.principio} onChange={e => item(k, 'principio', e.target.value)} className={campo} placeholder="Princípio ativo" />
              <textarea aria-label="Como usar" rows={2} value={i.posologia} onChange={e => item(k, 'posologia', e.target.value)} className={`${campo} py-2`} placeholder="Como usar" />
            </div>
          ))}
          <button onClick={() => setD({ ...d, itens: [...d.itens, { nome: '', principio: '', quantidade: '', posologia: '' }] })} className="self-start text-corpo text-cafe hover:underline">Adicionar medicamento</button>

          <div className="grid sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-meta text-apoio">Tipo de receita
              <select value={d.tipo} onChange={e => mudarTipo(e.target.value as TipoReceita)} className={campo}>
                {(Object.keys(TIPO_RECEITA) as TipoReceita[]).map(t => <option key={t} value={t}>{TIPO_RECEITA[t]}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-meta text-apoio">Número
              <input value={d.numero} onChange={e => setD({ ...d, numero: e.target.value })} className={campo} />
            </label>
            <label className="flex flex-col gap-1 text-meta text-apoio">Emitida em
              <input type="date" value={d.emitida_em} onChange={e => setD({ ...d, emitida_em: e.target.value, valida_ate: somarDias(e.target.value, diasDeValidade(d.tipo, d.itens)) })} className={campo} />
            </label>
            <label className="flex flex-col gap-1 text-meta text-apoio">Válida até
              <input type="date" value={d.valida_ate} min={d.emitida_em} onChange={e => setD({ ...d, valida_ate: e.target.value })} className={campo} />
            </label>
            <label className="flex flex-col gap-1 text-meta text-apoio">Token da farmácia
              <input value={d.token} onChange={e => setD({ ...d, token: e.target.value })} className={campo} />
            </label>
            <label className="flex flex-col gap-1 text-meta text-apoio">Código de desbloqueio da paciente
              <input value={d.codigo} onChange={e => setD({ ...d, codigo: e.target.value })} className={campo} />
            </label>
          </div>
          <p className="text-meta text-apoio">Validade sugerida pelo tipo ({diasDeValidade(d.tipo, d.itens)} dias). Ajuste se a receita disser outra coisa. Depois dessa data a paciente não consegue mais baixar o PDF.</p>
          <label className="flex items-center gap-2 text-corpo"><input type="checkbox" className="w-4 h-4 accent-cafe" checked={d.uso_continuo} onChange={e => setD({ ...d, uso_continuo: e.target.checked })} />Uso contínuo</label>
          <label className="flex flex-col gap-1 text-meta text-apoio">Orientação extra para a paciente (opcional)
            <textarea rows={2} value={d.orientacoes} onChange={e => setD({ ...d, orientacoes: e.target.value })} className={`${campo} py-2`} placeholder="Ex.: guardar na geladeira, não congelar" />
          </label>
        </div>
  )
}

/** No app da paciente: o que ela precisa saber de cada receita e o download dentro da validade. */
export function ReceitasPaciente() {
  const [lista, setLista] = useState<Receita[] | null>(null)
  const [erro, setErro] = useState<Record<string, string>>({})
  const [baixando, setBaixando] = useState<string | null>(null)
  useEffect(() => {
    daPaciente(supabase.from('prescriptions').select('*')).eq('active', true).order('emitida_em', { ascending: false })
      .then(({ data }) => setLista((data as Receita[]) ?? []))
  }, [])
  if (!lista?.length) return null
  const validas = lista.filter(r => receitaValida(r.valida_ate))
  const vencidas = lista.filter(r => !receitaValida(r.valida_ate))

  async function baixar(r: Receita) {
    setBaixando(r.id); setErro({ ...erro, [r.id]: '' })
    try { await baixarReceita(r.id) } catch (e) { setErro({ ...erro, [r.id]: (e as Error).message }) }
    setBaixando(null)
  }

  return (
    <section className="flex flex-col gap-3" aria-labelledby="t-receitas">
      <h2 id="t-receitas" className="titulo-bloco flex items-center gap-2.5"><Icone tema="medicacao" fundo tamanho={40} />Seus medicamentos</h2>
      {[...validas, ...vencidas].map(r => {
        const valida = receitaValida(r.valida_ate)
        return (
          <article key={r.id} className={`cartao p-4 flex flex-col gap-4 ${valida ? '' : 'opacity-75'}`}>
            {r.itens.map((i, k) => (
              <div key={k} className="flex flex-col gap-1.5">
                <p className="text-[18px] font-medium leading-snug">{i.nome}</p>
                {i.principio && <p className="text-corpo text-apoio">{i.principio}</p>}
                {i.posologia && (
                  <div className="mt-1 rounded-lg bg-tom px-4 py-3">
                    <p className="rotulo mb-1">Como usar</p>
                    <p className="text-[17px] leading-relaxed">{i.posologia}</p>
                  </div>
                )}
                {i.quantidade && <p className="text-corpo text-apoio">Quantidade na receita: {i.quantidade}</p>}
              </div>
            ))}
            {r.orientacoes && <p className="text-[16px] leading-relaxed border-l-2 border-cobre pl-3">{r.orientacoes}</p>}

            <div className="border-t border-borda pt-3 flex flex-col gap-2.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-corpo font-medium">{TIPO_RECEITA[r.tipo]}</span>
                <SeloValidade r={r} grande />
              </div>
              {r.tipo !== 'simples' && <p className="text-corpo text-apoio">A farmácia fica com uma via desta receita.{r.uso_continuo ? ' Como é de uso contínuo, dá para comprar mais de uma vez dentro da validade.' : ''}</p>}
              {valida && (r.token || r.codigo) && (
                <div className="grid grid-cols-2 gap-2">
                  {r.token && <div className="rounded-lg bg-tom px-3 py-2"><p className="text-meta text-apoio">Token para a farmácia</p><p className="text-[20px] font-medium tracking-wider tabular-nums">{r.token}</p></div>}
                  {r.codigo && <div className="rounded-lg bg-tom px-3 py-2"><p className="text-meta text-apoio">Seu código de desbloqueio</p><p className="text-[20px] font-medium tracking-wider tabular-nums">{r.codigo}</p></div>}
                </div>
              )}
              {valida
                ? <Botao className="w-full !h-12" onClick={() => baixar(r)} disabled={baixando === r.id}><Download className="w-4 h-4" />{baixando === r.id ? 'Preparando' : 'Baixar receita (PDF)'}</Botao>
                : <p className="text-corpo text-apoio">Esta receita venceu e não pode mais ser usada. Se ainda precisa do medicamento, peça uma nova no check-in.</p>}
              {erro[r.id] && <Aviso tipo="erro">{erro[r.id]}</Aviso>}
            </div>
          </article>
        )
      })}
    </section>
  )
}
