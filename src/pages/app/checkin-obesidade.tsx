import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { Aviso, Botao } from '../../components/ui'
import { useVista } from '../../lib/vista'
import { dataLonga } from '../../lib/programa'
import {
  ALERTAS_OBESIDADE, EFEITOS, MODULO_A, faltandoObesidade, vazioObesidade, type CheckinObesidade as Dados,
} from '../../lib/checkin-obesidade'
import { Bloco, Dias, Emergencia, Escolha, Nota, NumCampo, Pergunta, Texto, Varias } from './checkin'
import { Cabecalho, usePrograma } from './app'

const CHAVE = 'bartira:rascunho-checkin-obesidade-1'
const SN: Array<['sim' | 'nao', string]> = [['sim', 'Sim'], ['nao', 'Não']]

/** Check-in do programa de Obesidade: núcleo fixo e módulos que alternam, referente aos últimos sete dias. */
export function CheckinObesidade() {
  const { m, aberto, proximoCheckin, checkins, carregar } = usePrograma()
  const vista = useVista()
  const [a, setA] = useState<Dados>(vazioObesidade)
  const [usaRemedio, setUsaRemedio] = useState(false)
  const [fase, setFase] = useState<'form' | 'enviando' | 'ok' | 'erro'>('form')
  const [erro, setErro] = useState('')

  useEffect(() => {
    try { const r = localStorage.getItem(CHAVE); if (r) setA({ ...vazioObesidade(), ...JSON.parse(r) }) } catch { /* sem rascunho */ }
    supabase.rpc('meus_tratamentos', { pid: vista?.pid ?? null }).then(({ data }) => data && setUsaRemedio(!!(data as { glp1: boolean }).glp1))
  }, [])
  useEffect(() => { try { localStorage.setItem(CHAVE, JSON.stringify(a)) } catch { /* sem armazenamento */ } }, [a])

  const respondidos = checkins.filter(c => c.status === 'respondido' || c.status === 'atendido').length
  const modulo: 'A' | 'B' = respondidos % 2 === 0 ? 'A' : 'B'
  const comPeso = !!(m?.settings as { peso_checkin?: boolean } | undefined)?.peso_checkin
  const up = <K extends keyof Dados>(k: K, p: Partial<NonNullable<Dados[K]>>) => setA(x => ({ ...x, [k]: { ...(x[k] as object), ...p } }))
  const falta = faltandoObesidade(a, usaRemedio, modulo)
  const historico = checkins.filter(c => c.status === 'respondido' || c.status === 'atendido').reverse().slice(0, 6)

  async function enviar() {
    setFase('enviando')
    const final: Dados = { ...a, versao: 'obesidade-1', modulo, medicacao: usaRemedio ? a.medicacao : undefined, peso: comPeso ? a.peso : null }
    if (modulo === 'A') { final.conquista = undefined } else { final.sono = undefined; final.emocional = undefined }
    const efeitosFortes = usaRemedio && a.medicacao?.efeitos?.length && (a.medicacao.intensidade === 'forte' || a.medicacao.atrapalhou === 'sim')
    const reacao_texto = efeitosFortes ? `${a.medicacao!.efeitos!.join(', ')} (${a.medicacao!.intensidade ?? 'intensidade não informada'}${a.medicacao!.atrapalhou === 'sim' ? ', atrapalhou comer ou beber' : ''})` : ''
    const { error } = await supabase.rpc('salvar_checkin', { cid: aberto?.id ?? null, p_answers: { ...final, reacao: !!reacao_texto, reacao_texto }, pid: vista?.pid ?? null })
    if (error) { setErro(error.message); return setFase('erro') }
    try { localStorage.removeItem(CHAVE) } catch { /* sem armazenamento */ }
    setFase('ok'); carregar()
  }

  if (fase === 'ok') {
    return (
      <div className="px-4 pt-8 flex flex-col gap-4 items-start">
        <Check className="w-7 h-7 text-oliva" />
        <h1 className="titulo-pagina !text-[28px] leading-tight">Check-in salvo</h1>
        {a.alertas.length > 0 ? <Emergencia /> : (
          <p className="text-[16px] text-apoio leading-relaxed">Obrigado por contar como foi a semana. A equipe lê todos os check-ins, e você vai ver aqui quando o seu for revisado.</p>
        )}
        {a.alimentar.compensacao === 'sim' && <Aviso>A equipe vai entrar em contato nesta semana para conversar com calma. Se precisar antes, fale com a clínica.</Aviso>}
        <Link to="/app"><Botao>Voltar ao início</Botao></Link>
      </div>
    )
  }

  if (!aberto) {
    return (
      <div className="px-4 pt-6 flex flex-col gap-5">
        <Cabecalho titulo="Check-in" sub="Como foram os últimos sete dias" />
        <div className="cartao p-5"><p className="text-[16px]">{proximoCheckin ? `O próximo check-in abre em ${dataLonga(proximoCheckin.due_date)}.` : 'Nenhum check-in aberto agora.'}</p></div>
        <Historico lista={historico} />
      </div>
    )
  }

  return (
    <div className="px-4 pt-6 flex flex-col gap-5">
      <Cabecalho titulo="Check-in da semana" sub="Sobre os últimos sete dias. Leva uns 3 minutos." />

      <Bloco titulo="Sinais que não podem esperar" tema="alerta" sub="Marque se aconteceu. Se nada aconteceu, siga em frente.">
        <Varias opcoes={ALERTAS_OBESIDADE} valor={a.alertas} onChange={v => setA(x => ({ ...x, alertas: v }))} />
        {a.alertas.length > 0 && <Emergencia />}
      </Bloco>

      <Bloco titulo="Fome e saciedade" tema="alimentacao">
        <Nota rotulo="Como ficou sua fome?" tema="alimentacao" valor={a.fome.fome} onChange={n => up('fome', { fome: n })} min="sem fome" max="muito intensa" />
        <Nota rotulo="Como ficou sua satisfação depois das refeições?" tema="alimentacao" valor={a.fome.saciedade} onChange={n => up('fome', { saciedade: n })} min="nenhuma" max="completa" />
        <Pergunta texto="A falta de fome impediu você de comer o suficiente?"><Escolha opcoes={SN} valor={a.fome.impediu} onChange={v => up('fome', { impediu: v })} colunas={2} /></Pergunta>
      </Bloco>

      <Bloco titulo="Sobre o jeito de comer" tema="alimentacao" sub="Não existem respostas certas ou erradas.">
        <Pergunta texto="Sentiu que não conseguia parar ou controlar o que comia?"><Escolha opcoes={SN} valor={a.alimentar.controle} onChange={v => up('alimentar', { controle: v })} colunas={2} /></Pergunta>
        {a.alimentar.controle === 'sim' && <>
          <NumCampo rotulo="Quantas vezes isso aconteceu?" valor={a.alimentar.episodios} onChange={v => up('alimentar', { episodios: v })} />
          <Texto rotulo="Em que situação? (opcional)" valor={a.alimentar.situacao} onChange={v => up('alimentar', { situacao: v })} />
        </>}
        <Pergunta texto="Nesta semana, você provocou vômito, ficou muitas horas sem comer ou usou laxante ou diurético para compensar o que comeu ou controlar o peso?">
          <Escolha opcoes={SN} valor={a.alimentar.compensacao} onChange={v => up('alimentar', { compensacao: v })} colunas={2} />
        </Pergunta>
      </Bloco>

      {usaRemedio && (
        <Bloco titulo="Seu remédio" tema="medicacao">
          <Pergunta texto="Usou o remédio como foi combinado?">
            <Escolha opcoes={[['sim', 'Sim'], ['parcial', 'Em parte'], ['nao', 'Não']]} valor={a.medicacao?.uso} onChange={v => up('medicacao', { uso: v })} colunas={3} />
          </Pergunta>
          {a.medicacao?.uso && a.medicacao.uso !== 'sim' && (
            <Pergunta texto="O que aconteceu?">
              <Escolha opcoes={[['acesso', 'Não consegui comprar ou retirar'], ['aplicacao', 'Dificuldade para aplicar'], ['esqueci', 'Esqueci'], ['efeito', 'Por causa de efeitos'], ['outro', 'Outro motivo']]} valor={a.medicacao.motivo} onChange={v => up('medicacao', { motivo: v })} />
            </Pergunta>
          )}
          <Pergunta texto="Sentiu algum destes?"><Varias opcoes={EFEITOS} valor={a.medicacao?.efeitos ?? []} onChange={v => up('medicacao', { efeitos: v })} /></Pergunta>
          {!!a.medicacao?.efeitos?.length && <>
            <Pergunta texto="Quanto incomodou?"><Escolha opcoes={[['leve', 'Pouco'], ['moderada', 'Médio'], ['forte', 'Muito']]} valor={a.medicacao.intensidade} onChange={v => up('medicacao', { intensidade: v })} colunas={3} /></Pergunta>
            <Pergunta texto="Atrapalhou comer ou beber líquidos?"><Escolha opcoes={SN} valor={a.medicacao.atrapalhou} onChange={v => up('medicacao', { atrapalhou: v })} colunas={2} /></Pergunta>
          </>}
        </Bloco>
      )}

      <Bloco titulo="Movimento" tema="atividade">
        <Pergunta texto="Em quantos dias fez caminhada ou outra atividade que acelera a respiração?"><Dias valor={a.movimento.aerobico} onChange={v => up('movimento', { aerobico: v as number })} /></Pergunta>
        {!!a.movimento.aerobico && <NumCampo rotulo="Quantos minutos no total da semana?" sufixo="min" valor={a.movimento.minutos} onChange={v => up('movimento', { minutos: v })} />}
        <Pergunta texto="Em quantos dias fez exercício de força (peso, elástico, musculação)?"><Dias valor={a.movimento.forca} onChange={v => up('movimento', { forca: v as number })} /></Pergunta>
        <Pergunta texto="Dor ou falta de ar limitaram você?"><Escolha opcoes={SN} valor={a.movimento.limitou} onChange={v => up('movimento', { limitou: v })} colunas={2} /></Pergunta>
      </Bloco>

      <Bloco titulo="Como você se sentiu" tema="humor">
        <Escolha opcoes={[['bem', 'Bem'], ['oscilante', 'Oscilando'], ['mal', 'Mal']]} valor={a.humor.estado} onChange={v => up('humor', { estado: v })} colunas={3} />
        <Pergunta texto="Gostaria de conversar com a equipe sobre isso?"><Escolha opcoes={SN} valor={a.humor.conversar} onChange={v => up('humor', { conversar: v })} colunas={2} /></Pergunta>
      </Bloco>

      {modulo === 'A' ? (<>
        <Bloco titulo="Sono e energia" tema="sono">
          <NumCampo rotulo="Quantas horas dormiu por noite, em média?" sufixo="horas" valor={a.sono?.horas} onChange={v => up('sono', { horas: v })} />
          <Nota rotulo="Qualidade do sono" tema="sono" valor={a.sono?.qualidade} onChange={n => up('sono', { qualidade: n })} min="péssima" max="ótima" />
          <Nota rotulo="Energia no dia a dia" tema="sono" valor={a.sono?.energia} onChange={n => up('sono', { energia: n })} min="sem energia" max="muita" />
        </Bloco>
        <Bloco titulo="Comer e emoções" tema="humor">
          <Pergunta texto={MODULO_A.emocional}>
            <Escolha opcoes={[['0', 'Nenhum dia'], ['1-2', '1 ou 2 dias'], ['3-4', '3 ou 4 dias'], ['5-7', '5 a 7 dias']]} valor={a.emocional?.dias} onChange={v => up('emocional', { dias: v })} colunas={2} />
          </Pergunta>
          {a.emocional?.dias && a.emocional.dias !== '0' && <Texto rotulo="O que costuma disparar? (opcional)" valor={a.emocional.gatilho} onChange={v => up('emocional', { gatilho: v })} />}
        </Bloco>
      </>) : (
        <Bloco titulo="Sua semana" tema="evolucao">
          <Texto rotulo="Qual foi sua principal conquista? (opcional)" valor={a.conquista?.conquista} onChange={v => up('conquista', { conquista: v })} />
          <Texto rotulo="Qual foi sua maior dificuldade? (opcional)" valor={a.conquista?.dificuldade} onChange={v => up('conquista', { dificuldade: v })} />
          <Texto rotulo="Que pequena mudança quer priorizar? (opcional)" valor={a.conquista?.mudanca} onChange={v => up('conquista', { mudanca: v })} />
        </Bloco>
      )}

      {comPeso && (
        <Bloco titulo="Peso" tema="peso" sub="Opcional. Se não quiser se pesar, pode deixar em branco.">
          <NumCampo rotulo="Peso" sufixo="kg" valor={a.peso} onChange={v => setA(x => ({ ...x, peso: v }))} />
        </Bloco>
      )}

      <Bloco titulo="Contato" tema="checkin">
        <Pergunta texto="Precisa falar com a equipe antes da próxima consulta?"><Escolha opcoes={SN} valor={a.contato.precisa} onChange={v => up('contato', { precisa: v })} colunas={2} /></Pergunta>
        {a.contato.precisa === 'sim' && <Texto rotulo="Sobre o quê? (opcional)" valor={a.contato.motivo} onChange={v => up('contato', { motivo: v })} />}
        <Pergunta texto="Quem está preenchendo?">
          <Escolha opcoes={[['paciente', 'Eu mesmo(a)'], ['familiar', 'Um familiar ou cuidador']]} valor={a.preenchido_por} onChange={v => setA(x => ({ ...x, preenchido_por: v }))} colunas={2} />
        </Pergunta>
        {a.preenchido_por === 'familiar' && <Texto rotulo="Nome de quem ajudou" valor={a.ajudante} onChange={v => setA(x => ({ ...x, ajudante: v }))} linhas={1} />}
      </Bloco>

      {fase === 'erro' && <Aviso tipo="erro">Não foi possível salvar. Confira a conexão e tente de novo.{erro ? ` (${erro})` : ''}</Aviso>}
      {falta.length > 0 && <p className="text-corpo text-apoio">Falta responder: {falta.join(', ')}.</p>}
      <Botao disabled={!!vista || falta.length > 0 || fase === 'enviando'} onClick={enviar} className="!h-14 !text-[17px]">{fase === 'enviando' ? 'Salvando' : 'Salvar check-in'}</Botao>
      {vista && <p className="text-meta text-apoio">Visualização somente leitura.</p>}
      <Historico lista={historico} />
    </div>
  )
}

function Historico({ lista }: { lista: ReturnType<typeof usePrograma>['checkins'] }) {
  if (!lista.length) return null
  return (
    <section className="flex flex-col gap-3" aria-labelledby="t-hist">
      <h2 id="t-hist" className="titulo-bloco">Check-ins anteriores</h2>
      <ul className="cartao divide-y divide-regra overflow-hidden">
        {lista.map(c => (
          <li key={c.id} className="px-4 py-3">
            <p className="text-corpo font-medium">{dataLonga(c.due_date)}</p>
            <p className="text-meta text-apoio">{c.replied_at ? `Sua equipe viu seu check-in em ${dataLonga(c.replied_at)}` : 'Recebido. A equipe ainda vai revisar.'}</p>
            {c.reply && <p className="text-corpo mt-2 pl-3 border-l-2 border-cobre">{c.reply}</p>}
          </li>
        ))}
      </ul>
    </section>
  )
}
