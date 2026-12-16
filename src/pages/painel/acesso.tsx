// Cadastro direto com senha: sem convite, sem link por e-mail.
// A médica ou a equipe define a senha (já vem uma sugestão simples) e passa à pessoa, de preferência pelo WhatsApp.
import { useState } from 'react'
import { Check, Copy, KeyRound, MessageCircle } from 'lucide-react'
import { Aviso, Botao, Campo } from '../../components/ui'
import { convidar } from './painel'

/** Senha fácil de digitar no celular: só minúsculas e números, sem letras parecidas. */
export function senhaSugerida() {
  const n = String(Math.floor(1000 + Math.random() * 9000))
  return `bartira${n}`
}

export function mensagemAcesso(nome: string, email: string, senha: string) {
  const primeiro = nome.trim().split(' ')[0]
  return [
    `Olá, ${primeiro}! Seu acesso ao app da Dra. Bartira Rebouças está pronto.`,
    '',
    `Entre em: ${location.origin}/entrar`,
    `E-mail: ${email.trim().toLowerCase()}`,
    `Senha: ${senha}`,
    '',
    'Se quiser, depois você troca a senha em "Esqueci minha senha".',
  ].join('\n')
}

/** Mostra o e-mail e a senha recém-criados, com botão para copiar a mensagem pronta. */
export function AcessoPronto({ nome, email, senha, telefone, onFechar }: { nome: string; email: string; senha: string; telefone?: string | null; onFechar?: () => void }) {
  const [copiado, setCopiado] = useState(false)
  const texto = mensagemAcesso(nome, email, senha)
  const tel = (telefone ?? '').replace(/\D/g, '')
  const zap = tel.length >= 10 ? `https://wa.me/${tel.length <= 11 ? '55' + tel : tel}?text=${encodeURIComponent(texto)}` : null
  async function copiar() {
    try { await navigator.clipboard.writeText(texto); setCopiado(true); setTimeout(() => setCopiado(false), 1800) } catch { /* sem área de transferência */ }
  }
  return (
    <div className="flex flex-col gap-4">
      <Aviso tipo="ok">Acesso criado. {nome.trim().split(' ')[0]} já pode entrar com este e-mail e esta senha.</Aviso>
      <dl className="painel-tom p-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-corpo">
        <dt className="text-apoio">E-mail</dt><dd className="font-medium break-all">{email.trim().toLowerCase()}</dd>
        <dt className="text-apoio">Senha</dt><dd className="font-medium tabular-nums select-all">{senha}</dd>
      </dl>
      <div className="flex flex-wrap gap-2">
        <Botao type="button" variante="linha" onClick={copiar}>{copiado ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}{copiado ? 'Mensagem copiada' : 'Copiar mensagem'}</Botao>
        {zap && <a href={zap} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-2 rounded font-medium h-10 px-4 text-corpo bg-folha border border-controle hover:border-cafe/60"><MessageCircle className="w-4 h-4" />Enviar no WhatsApp</a>}
        {onFechar && <Botao type="button" onClick={onFechar}>Concluir</Botao>}
      </div>
    </div>
  )
}

/** Botão "Nova senha": abre um campo com sugestão e grava na hora. Serve para quem esqueceu e para fichas sem acesso. */
export function TrocarSenha({ role, nome, email, telefone, rotulo = 'Nova senha', aoConcluir }: { role: 'paciente' | 'equipe'; nome: string; email: string; telefone?: string | null; rotulo?: string; aoConcluir?: () => void }) {
  const [aberto, setAberto] = useState(false)
  const [senha, setSenha] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const [feito, setFeito] = useState(false)
  const abrir = () => { setSenha(senhaSugerida()); setErro(''); setFeito(false); setAberto(true) }
  async function salvar() {
    if (senha.length < 6) return setErro('A senha precisa ter pelo menos 6 caracteres.')
    setSalvando(true); setErro('')
    try { await convidar({ role, full_name: nome, email, senha, redefinir: true }); setFeito(true); aoConcluir?.() }
    catch (e) { setErro((e as Error).message) }
    setSalvando(false)
  }
  if (!aberto) return <Botao tamanho="sm" variante="linha" onClick={abrir}><KeyRound className="w-4 h-4" strokeWidth={1.8} />{rotulo}</Botao>
  return (
    <div className="w-full cartao p-4 flex flex-col gap-3">
      {feito ? <AcessoPronto nome={nome} email={email} senha={senha} telefone={telefone} onFechar={() => setAberto(false)} /> : <>
        <Campo id={`nova-senha-${email}`} label="Nova senha" type="text" autoComplete="off" minLength={6} value={senha} onChange={e => setSenha(e.target.value)}
          dica="A senha anterior deixa de valer. Passe a nova à pessoa." />
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <div className="flex gap-2">
          <Botao tamanho="sm" disabled={salvando} onClick={salvar}>{salvando ? 'Salvando' : 'Salvar senha'}</Botao>
          <Botao tamanho="sm" variante="linha" onClick={() => setAberto(false)}>Cancelar</Botao>
        </div>
      </>}
    </div>
  )
}
