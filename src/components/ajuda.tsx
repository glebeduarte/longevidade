import { useState } from 'react'
import { LifeBuoy, MessageCircle, Phone, X } from 'lucide-react'
import { CONTATO, LOCAIS } from '../lib/site'
import { ALERTAS_OBESIDADE } from '../lib/checkin-obesidade'

/** Botão "Preciso de ajuda", presente em todas as telas do app da paciente. */
export function PrecisoDeAjuda({ obesidade }: { obesidade: boolean }) {
  const [aberto, setAberto] = useState(false)
  return (<>
    <button onClick={() => setAberto(true)} className="h-9 px-3 rounded-full border border-terracota/50 text-terracota text-[13px] font-medium inline-flex items-center gap-1.5 hover:bg-[#fbf0e9]">
      <LifeBuoy className="w-4 h-4" />Preciso de ajuda
    </button>
    {aberto && (
      <div className="fixed inset-0 z-50 bg-texto/60 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-labelledby="t-ajuda" onClick={() => setAberto(false)}>
        <div className="w-full max-w-lg bg-fundo rounded-t-2xl sm:rounded-2xl max-h-[90vh] overflow-y-auto p-5 flex flex-col gap-4" onClick={e => e.stopPropagation()}>
          <div className="flex items-start gap-3">
            <h2 id="t-ajuda" className="titulo-pagina !text-[26px] flex-1">Precisa de ajuda?</h2>
            <button onClick={() => setAberto(false)} aria-label="Fechar" className="w-11 h-11 -mr-2 -mt-1 grid place-items-center rounded hover:bg-tom"><X className="w-5 h-5" /></button>
          </div>
          <section className="rounded-lg bg-folha border border-terracota/40 p-4 flex flex-col gap-2.5">
            <p className="text-[16px] font-medium text-terracota">Em uma emergência, não espere a equipe</p>
            <p className="flex items-center gap-3 text-[16px]"><Phone className="w-5 h-5 text-terracota shrink-0" /><span><b>SAMU 192</b> ou o pronto-socorro mais próximo</span></p>
            <p className="flex items-center gap-3 text-[16px]"><Phone className="w-5 h-5 text-terracota shrink-0" /><span><b>CVV 188</b> · apoio emocional, ligação gratuita, 24 horas</span></p>
          </section>
          {obesidade && (
            <section className="flex flex-col gap-2">
              <p className="text-[16px] font-medium">Procure atendimento na hora se tiver:</p>
              <ul className="flex flex-col gap-1.5 text-[16px] leading-snug list-disc pl-5">{ALERTAS_OBESIDADE.map(a => <li key={a}>{a}</li>)}</ul>
            </section>
          )}
          <section className="flex flex-col gap-2">
            <p className="text-[16px] font-medium">Falar com a equipe</p>
            <p className="text-corpo text-apoio">{CONTATO.horarioEquipe}</p>
            {LOCAIS.map(l => (
              <a key={l.nome} href={`https://wa.me/${l.whatsapp}`} target="_blank" rel="noopener noreferrer" className="cartao px-4 min-h-[56px] flex items-center gap-3 hover:bg-tom/60">
                <MessageCircle className="w-5 h-5 text-oliva shrink-0" /><span className="flex-1 text-[16px]">{l.nome}</span><span className="text-meta text-apoio">{l.telefone}</span>
              </a>
            ))}
            <p className="text-meta text-apoio">O check-in e o WhatsApp não são canais de urgência.</p>
          </section>
        </div>
      </div>
    )}
  </>)
}
