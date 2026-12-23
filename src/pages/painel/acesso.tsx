// Cadastro direto com a senha padrão: sem convite, sem link por e-mail.
// No primeiro acesso a pessoa é obrigada a criar a própria senha.
import { useState } from 'react'
import { Check, Copy, KeyRound, MessageCircle } from 'lucide-react'
import { Aviso, Botao } from '../../components/ui'
import { SENHA_PADRAO } from '../../lib/senha'
import { convidar } from './painel'
export { SENHA_PADRAO }

const SITE = 'https://bartirareboucas.com.br'

/** Mensagem de WhatsApp com o acesso. A da paciente ensina também a salvar o app no celular. */
export function mensagemAcesso(nome: string, email: string, senha: string, role: 'paciente' | 'equipe' = 'paciente') {
  const primeiro = nome.trim().split(' ')[0]
  if (role === 'equipe') return [
    `Olá, ${primeiro}! Seu acesso ao painel da Dra. Bartira Rebouças está pronto.`,
    '',
    `Entre em: ${SITE}/entrar`,
    `E-mail: ${email.trim().toLowerCase()}`,
    `Senha provisória: ${senha}`,
    '',
    'No primeiro acesso o sistema pede para você criar a sua própria senha.',
  ].join('\n')
  return [
    `Olá, ${primeiro}! O seu acesso ao app da Dra. Bartira Rebouças está pronto.`,
    '',
    'Por ele você acompanha o seu plano de cuidado, responde aos check-ins e questionários e vê a sua evolução.',
    '',
    '*1. Entre no app*',
    `${SITE}/entrar`,
    `E-mail: ${email.trim().toLowerCase()}`,
    `Senha provisória: ${senha}`,
    '',
    '*2. Crie a sua senha*',
    'No primeiro acesso, o app pede uma senha nova, com pelo menos 6 caracteres. É ela que você vai usar daqui em diante.',
    '',
    '*3. Salve o app no celular*',
    'Depois de entrar, siga o passo do seu aparelho:',
    '',
    '*iPhone (Safari):* toque em Compartilhar e depois em _Adicionar à Tela de Início_.',
    '*Android (Chrome):* toque nos três pontos, no alto da tela, e depois em _Adicionar à tela inicial_ ou _Instalar app_.',
    '',
    'O ícone aparece junto dos seus outros aplicativos. No iPhone, ele pode pedir o e-mail e a senha mais uma vez na primeira abertura.',
    '',
    'Se tiver dificuldade para entrar, responda a esta mensagem.',
  ].join('\n')
}

/** Mostra o e-mail e a senha recém-criados, com botão para copiar a mensagem pronta. */
export function AcessoPronto({ nome, email, senha, telefone, role = 'paciente', onFechar }: { role?: 'paciente' | 'equipe'; nome: string; email: string; senha: string; telefone?: string | null; onFechar?: () => void }) {
  const [copiado, setCopiado] = useState(false)
  const texto = mensagemAcesso(nome, email, senha, role)
  const tel = (telefone ?? '').replace(/\D/g, '')
  const zap = tel.length >= 10 ? `https://wa.me/${tel.length <= 11 ? '55' + tel : tel}?text=${encodeURIComponent(texto)}` : null
  async function copiar() {
    try { await navigator.clipboard.writeText(texto); setCopiado(true); setTimeout(() => setCopiado(false), 1800) } catch { /* sem área de transferência */ }
  }
  return (
    <div className="flex flex-col gap-4">
      <Aviso tipo="ok">Acesso criado. {nome.trim().split(' ')[0]} entra com este e-mail e a senha provisória e, no primeiro acesso, cria a própria senha.</Aviso>
      <dl className="painel-tom p-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-corpo">
        <dt className="text-apoio">E-mail</dt><dd className="font-medium break-all">{email.trim().toLowerCase()}</dd>
        <dt className="text-apoio">Senha provisória</dt><dd className="font-medium tabular-nums select-all">{senha}</dd>
      </dl>
      <div className="flex flex-wrap gap-2">
        <Botao type="button" variante="linha" onClick={copiar}>{copiado ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}{copiado ? 'Mensagem copiada' : 'Copiar mensagem'}</Botao>
        {zap && <a href={zap} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-2 rounded font-medium h-10 px-4 text-corpo bg-folha border border-controle hover:border-cafe/60"><MessageCircle className="w-4 h-4" />Enviar no WhatsApp</a>}
        {onFechar && <Botao type="button" onClick={onFechar}>Concluir</Botao>}
      </div>
    </div>
  )
}

/** Botão "Nova senha": volta o acesso para a senha padrão e obriga a pessoa a criar outra no próximo login.
 *  Também cria o acesso de fichas antigas que ainda não têm login. */
export function TrocarSenha({ role, nome, email, telefone, rotulo = 'Nova senha', aoConcluir }: { role: 'paciente' | 'equipe'; nome: string; email: string; telefone?: string | null; rotulo?: string; aoConcluir?: () => void }) {
  const [aberto, setAberto] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const [feito, setFeito] = useState(false)
  const abrir = () => { setErro(''); setFeito(false); setAberto(true) }
  async function salvar() {
    setSalvando(true); setErro('')
    try { await convidar({ role, full_name: nome, email, senha: SENHA_PADRAO, redefinir: true }); setFeito(true); aoConcluir?.() }
    catch (e) { setErro((e as Error).message) }
    setSalvando(false)
  }
  if (!aberto) return <Botao tamanho="sm" variante="linha" onClick={abrir}><KeyRound className="w-4 h-4" strokeWidth={1.8} />{rotulo}</Botao>
  return (
    <div className="w-full cartao p-4 flex flex-col gap-3">
      {feito ? <AcessoPronto role={role} nome={nome} email={email} senha={SENHA_PADRAO} telefone={telefone} onFechar={() => setAberto(false)} /> : <>
        <p className="text-corpo">A senha de {nome.trim().split(' ')[0]} volta a ser a senha padrão (<span className="font-medium">{SENHA_PADRAO}</span>). A senha atual deixa de valer e, no próximo acesso, o sistema pede uma nova.</p>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <div className="flex gap-2">
          <Botao tamanho="sm" disabled={salvando} onClick={salvar}>{salvando ? 'Salvando' : 'Confirmar'}</Botao>
          <Botao tamanho="sm" variante="linha" onClick={() => setAberto(false)}>Cancelar</Botao>
        </div>
      </>}
    </div>
  )
}
