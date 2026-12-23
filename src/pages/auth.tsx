import { useState, type FormEvent, type ReactNode } from 'react'
import { SENHA_PADRAO } from '../lib/senha'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthProvider'
import { Aviso, Borboleta, Botao, Campo, Marca, Titulo } from '../components/ui'

function Moldura({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-screen grid grid-rows-[auto_1fr] lg:grid-rows-1 lg:grid-cols-[1.05fr_1fr]">
      <section className="relative overflow-hidden bg-cafe text-creme px-5 sm:px-10 lg:px-16 py-5 lg:py-14 flex flex-col">
        <img src="/dra-bartira.jpg" alt="" className="absolute inset-0 w-full h-full object-cover object-[55%_35%] hidden lg:block" />
        <div className="absolute inset-0 hidden lg:block bg-gradient-to-t from-cafe via-cafe/70 to-cafe/45" />
        <div className="relative"><Marca claro /></div>
        <div className="relative mt-auto hidden lg:block max-w-md">
          <p className="text-corpo text-areia">Climatério e longevidade feminina</p>
          <p className="font-display text-[48px] leading-[1.04] mt-4">Seu corpo mudou.<br />Te ajudo a entender e cuidar dele.</p>
          <span className="block w-10 h-px bg-areia/60 mt-8" />
          <p className="mt-6 text-corpo text-areia/80 leading-relaxed">Dra. Bartira Rebouças · Endocrinologista · CRM-RN 5297 · RQE 2986</p>
        </div>
      </section>
      <section className="flex items-center px-5 sm:px-10 py-10 lg:py-16 bg-fundo">
        <div className="w-full max-w-[380px] mx-auto flex flex-col gap-6">
          <img src="/marca/logo-escuro.png" alt="Dra. Bartira Rebouças, Endocrinologista" className="w-56 self-center max-lg:hidden" />
          {children}
        </div>
      </section>
    </main>
  )
}

export function destino(role?: string) {
  return role === 'paciente' ? '/app' : '/painel'
}

export function Entrar() {
  const { session, profile, loading, refresh } = useAuth()
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(false)

  // Quem abre pelo ícone do celular já logado não vê o formulário piscar
  if (loading) return <main className="min-h-screen grid place-items-center"><Borboleta className="w-10 h-7 text-cobre animate-pulse" /></main>
  // Com login feito, vai sempre para a área interna (app ou painel), nunca para o site público
  if (session && profile?.active) return <Navigate to={destino(profile.role)} replace />
  const semAcesso = !!session && !carregando

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro(''); setCarregando(true)
    const { error } = await supabase.auth.signInWithPassword({ email, password: senha })
    if (error) setErro('E-mail ou senha não conferem. Confira e tente de novo.')
    else await refresh() // com o perfil carregado, o redirecionamento acima leva para a área interna
    setCarregando(false)
  }

  return (
    <Moldura>
      <Titulo sub="Área da paciente e da equipe">Entrar</Titulo>
      <form onSubmit={enviar} className="flex flex-col gap-6">
        <Campo id="email" label="E-mail" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} />
        <Campo id="senha" label="Senha" type="password" autoComplete="current-password" required value={senha} onChange={e => setSenha(e.target.value)} />
        {erro ? <Aviso tipo="erro">{erro}</Aviso> : semAcesso && <Aviso tipo="erro">Não conseguimos abrir o seu acesso. Tente de novo ou fale com a equipe da Dra. Bartira.</Aviso>}
        <Botao type="submit" disabled={carregando}>{carregando ? 'Entrando' : 'Entrar'}</Botao>
      </form>
      <div className="flex items-center justify-between border-t border-borda pt-5">
        <Link to="/esqueci" className="text-corpo text-apoio hover:text-texto underline-offset-4 hover:underline">Esqueci minha senha</Link>
        <span className="text-meta text-apoio/80">Acesso liberado pela equipe</span>
      </div>
    </Moldura>
  )
}

export function Esqueci() {
  const [email, setEmail] = useState('')
  const [enviado, setEnviado] = useState(false)
  const [erro, setErro] = useState('')

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro('')
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `https://bartirareboucas.com.br/definir-senha` })
    if (error) setErro('Não foi possível enviar agora. Tente de novo em alguns minutos.')
    else setEnviado(true)
  }

  return (
    <Moldura>
      <Titulo>Esqueci minha senha</Titulo>
      {enviado ? (
        <Aviso>Se este e-mail tiver cadastro, você vai receber um link para criar uma nova senha.</Aviso>
      ) : (
        <form onSubmit={enviar} className="flex flex-col gap-6">
          <Campo id="email" label="E-mail" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} />
          {erro && <Aviso tipo="erro">{erro}</Aviso>}
          <Botao type="submit">Enviar link</Botao>
        </form>
      )}
      <Link to="/entrar" className="text-corpo text-apoio underline underline-offset-4">Voltar para entrar</Link>
    </Moldura>
  )
}

export function DefinirSenha() {
  const { session, profile, refresh } = useAuth()
  const nav = useNavigate()
  const [senha, setSenha] = useState('')
  const [conf, setConf] = useState('')
  const [erro, setErro] = useState('')
  const obrigatoria = !!session?.user.user_metadata?.trocar_senha

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (senha.length < 6) return setErro('A senha precisa ter pelo menos 6 caracteres.')
    if (senha === SENHA_PADRAO) return setErro('Escolha uma senha diferente da senha padrão.')
    if (senha !== conf) return setErro('As duas senhas não são iguais.')
    const { error } = await supabase.auth.updateUser({ password: senha, data: { trocar_senha: false } })
    if (error) return setErro('Não foi possível salvar a senha. Tente de novo.')
    await refresh()
    nav(destino(profile?.role), { replace: true })
  }

  if (!session) {
    return (
      <Moldura>
        <Titulo>Link expirado</Titulo>
        <Aviso>Este link não vale mais. Peça um novo para criar sua senha.</Aviso>
        <Link to="/esqueci" className="text-corpo underline underline-offset-4">Pedir novo link</Link>
      </Moldura>
    )
  }

  return (
    <Moldura>
      <Titulo>Crie sua senha</Titulo>
      {obrigatoria && <Aviso>Você entrou com a senha provisória. Crie agora a sua senha pessoal para continuar. Ela vale para as próximas vezes.</Aviso>}
      <form onSubmit={enviar} className="flex flex-col gap-6">
        <Campo id="senha" label="Nova senha" type="password" autoComplete="new-password" required value={senha} onChange={e => setSenha(e.target.value)} />
        <Campo id="conf" label="Repita a senha" type="password" autoComplete="new-password" required value={conf} onChange={e => setConf(e.target.value)} />
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <Botao type="submit">Salvar senha</Botao>
      </form>
    </Moldura>
  )
}

export function Consentimento() {
  const { session, refresh } = useAuth()
  const [termo, setTermo] = useState<{ id: string; version: string; body: string } | null>(null)
  const [aceito, setAceito] = useState(false)
  const [erro, setErro] = useState('')
  const [carregou, setCarregou] = useState(false)

  if (!carregou) {
    setCarregou(true)
    supabase.from('consent_terms').select('id, version, body').not('published_at', 'is', null)
      .order('published_at', { ascending: false }).limit(1).maybeSingle()
      .then(({ data }) => setTermo(data))
  }

  async function confirmar() {
    if (!termo || !session) return
    const { error } = await supabase.from('consents').insert({ user_id: session.user.id, term_id: termo.id, user_agent: navigator.userAgent })
    if (error) return setErro('Não foi possível registrar o aceite. Tente de novo.')
    await refresh()
  }

  return (
    <main className="min-h-screen px-6 py-10">
      <div className="max-w-2xl mx-auto flex flex-col gap-8">
        <Marca />
        <Titulo rotulo={termo ? `Termo de consentimento · versão ${termo.version}` : 'Termo'} sub="Leia com calma. Ele explica como seus dados são cuidados durante o programa.">Antes de começar</Titulo>
        <div className="cartao whitespace-pre-line leading-relaxed text-[15px] max-h-[52vh] overflow-y-auto p-6 md:p-8">
          {termo?.body ?? 'Carregando o termo.'}
        </div>
        <label className="flex gap-3 items-start text-corpo">
          <input type="checkbox" className="mt-1 w-5 h-5 accent-cafe" checked={aceito} onChange={e => setAceito(e.target.checked)} />
          Li e aceito o termo de consentimento para tratamento dos meus dados.
        </label>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <Botao disabled={!aceito || !termo} onClick={confirmar}>Continuar</Botao>
      </div>
    </main>
  )
}
