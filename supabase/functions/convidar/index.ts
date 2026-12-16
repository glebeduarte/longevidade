// Cria o acesso de paciente ou membro da equipe.
// Caminho usado pelo painel: cadastro direto com a senha padrão (sem e-mail, sem link). O acesso nasce marcado com
// trocar_senha, e o app obriga a pessoa a criar a própria senha no primeiro login.
// O convite por e-mail continua aqui só por compatibilidade.
// Médica cadastra qualquer perfil. Equipe com permissão de cadastro cadastra só pacientes.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4'
import { enviar, montar } from '../_shared/email.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

type Body = {
  email: string
  full_name: string
  role: 'paciente' | 'equipe'
  redirect_to: string
  patient?: { phone?: string; birth_date?: string; location?: 'equilibre' | 'spinel' }
  perms?: Record<string, boolean | string | null>
  /** Cadastro direto: cria o acesso já confirmado, com esta senha, sem e-mail de convite. */
  senha?: string
  /** Troca a senha de quem já tem cadastro (ou cria o acesso, se ainda não houver). Exige senha. */
  redefinir?: boolean
  /** Reenvio: a pessoa já existe. Gera um link novo (convite ou criação de senha) e manda o e-mail de novo, sem recadastrar. */
  reenviar?: boolean
}

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const url = Deno.env.get('SUPABASE_URL')!
    const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    })
    const { data: u } = await caller.auth.getUser()
    if (!u.user) return json({ erro: 'Entre novamente.' }, 401)

    const b = (await req.json()) as Body
    const email = b.email?.trim().toLowerCase()
    if (!email || !b.full_name?.trim()) return json({ erro: 'Informe nome e e-mail.' }, 400)

    const { data: isMedica } = await caller.rpc('is_medica')
    const { data: canManage } = await caller.rpc('has_perm', { p: 'manage_patients' })
    if (b.role === 'equipe' && !isMedica) return json({ erro: 'Só a médica convida a equipe.' }, 403)
    if (b.role === 'paciente' && !canManage) return json({ erro: 'Você não tem permissão para cadastrar pacientes.' }, 403)

    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

    if (b.senha !== undefined && b.senha.length < 6) return json({ erro: 'A senha precisa ter pelo menos 6 caracteres.' }, 400)

    if (b.redefinir) {
      if (!b.senha) return json({ erro: 'Informe a nova senha.' }, 400)
      // Acha o acesso pelo e-mail: ficha da paciente ou perfil
      let uid: string | null = null
      if (b.role === 'paciente') {
        const { data } = await admin.from('patients').select('user_id').ilike('email', email).not('user_id', 'is', null).limit(1)
        uid = data?.[0]?.user_id ?? null
      }
      if (!uid) {
        const { data } = await admin.from('profiles').select('id, role').ilike('email', email).limit(1)
        if (data?.[0] && b.role === 'paciente' && data[0].role !== 'paciente') return json({ erro: 'Este e-mail pertence à equipe.' }, 403)
        uid = data?.[0]?.id ?? null
      }
      if (uid) {
        const { error } = await admin.auth.admin.updateUserById(uid, { password: b.senha, email_confirm: true, user_metadata: { trocar_senha: true } })
        if (error) return json({ erro: 'Não foi possível trocar a senha.' }, 400)
        return json({ ok: true })
      }
      if (b.role !== 'paciente') return json({ erro: 'Acesso não encontrado.' }, 404)
      // Ainda não existe acesso (ficha antiga sem login): cria agora com a senha
      const { error } = await admin.auth.admin.createUser({
        email, password: b.senha, email_confirm: true, user_metadata: { full_name: b.full_name.trim(), trocar_senha: true },
      })
      if (error) return json({ erro: 'Não foi possível criar o acesso.' }, 400)
      return json({ ok: true })
    }

    if (b.role === 'paciente' && !b.reenviar) {
      // Nova tentativa depois de uma falha: reaproveita a ficha ativa com o mesmo e-mail em vez de criar outra
      const { data: ja } = await admin.from('patients').select('id').ilike('email', email).eq('status', 'ativa').limit(1)
      if (ja?.length) b.reenviar = true
    }
    if (b.role === 'paciente' && !b.reenviar) {
      const { error } = await admin.from('patients').insert({
        full_name: b.full_name.trim(), email, created_by: u.user.id,
        phone: b.patient?.phone || null, birth_date: b.patient?.birth_date || null, location: b.patient?.location || null,
      })
      if (error) return json({ erro: 'Não foi possível cadastrar a paciente.' }, 400)
    }

    let inv: { user: { id: string } | null }
    if (b.senha) {
      const { data, error } = await admin.auth.admin.createUser({
        email, password: b.senha, email_confirm: true, user_metadata: { full_name: b.full_name.trim(), trocar_senha: true },
      })
      if (error || !data.user) {
        const existe = /already|registered|exists/i.test(error?.message ?? '')
        if (existe && b.role === 'paciente') {
          // Ficha antiga com convite pendente: o acesso já existe, então só define a senha e confirma
          const { data: pr } = await admin.from('profiles').select('id, role').ilike('email', email).limit(1)
          if (!pr?.[0] || pr[0].role !== 'paciente') return json({ erro: 'Já existe um acesso com este e-mail.' }, 400)
          const { error: e2 } = await admin.auth.admin.updateUserById(pr[0].id, { password: b.senha, email_confirm: true, user_metadata: { trocar_senha: true } })
          if (e2) return json({ erro: 'Não foi possível criar o acesso.' }, 400)
          await admin.from('patients').update({ user_id: pr[0].id }).ilike('email', email).is('user_id', null)
          return json({ ok: true })
        }
        return json({ erro: existe ? 'Já existe um acesso com este e-mail.' : 'Não foi possível criar o acesso.' }, 400)
      }
      inv = data
    } else {
      // Gera o link de convite e envia com o modelo visual próprio, pelo Resend
      let { data, error: invErr } = await admin.auth.admin.generateLink({
        type: 'invite', email, options: { data: { full_name: b.full_name.trim() }, redirectTo: b.redirect_to },
      })
      // Já existe acesso com este e-mail: no reenvio, manda um link para criar a senha
      if (b.reenviar && invErr) {
        const r = await admin.auth.admin.generateLink({ type: 'recovery', email, options: { redirectTo: b.redirect_to } })
        data = r.data as typeof data; invErr = r.error
      }
      if (invErr || !data.user) return json({ erro: invErr?.message?.includes('already') ? 'Já existe um acesso com este e-mail.' : 'Não foi possível gerar o convite. Confira o e-mail.' }, 400)
      const nome = b.full_name.trim().split(' ')[0]
      const p = (t: string) => `<p style="margin:0 0 14px">${t}</p>`
      const html = b.role === 'paciente'
        ? montar({
            rotulo: 'Programa Longevidade', titulo: `${nome}, seu acesso está pronto`, rodape: 'paciente',
            previa: 'Crie sua senha para entrar no app do programa.',
            corpo: p('A Dra. Bartira Rebouças liberou o seu acesso ao app do programa Longevidade.') +
              p('No app você encontra o seu plano de cuidado, faz o check-in da semana, responde os questionários antes dos encontros e acompanha a sua evolução.') +
              p('Toque no botão abaixo para criar sua senha. Depois, você pode instalar o app na tela inicial do celular.'),
            destaque: 'O link vale por 24 horas. Se ele expirar, peça um novo à equipe.',
            botao: ['Criar minha senha', data.properties.action_link],
          })
        : montar({
            rotulo: 'Equipe', titulo: `${nome}, seu acesso à equipe está pronto`, rodape: 'interno',
            corpo: p('A Dra. Bartira Rebouças convidou você para usar o painel do programa Longevidade.') +
              p('Toque no botão abaixo para criar sua senha. O link vale por 24 horas.'),
            botao: ['Criar minha senha', data.properties.action_link],
          })
      const env = await enviar(email, b.role === 'paciente' ? 'Seu acesso ao programa Longevidade' : 'Convite para a equipe Longevidade', html)
      if (!env.ok) return json({ erro: 'O acesso foi criado, mas o e-mail de convite não saiu. Tente reenviar em instantes.' }, 502)
      inv = data
    }

    if (b.reenviar) return json({ ok: true })
    if (b.role === 'equipe') {
      await admin.from('profiles').update({ role: 'equipe', full_name: b.full_name.trim() }).eq('id', inv.user!.id)
      const p = b.perms ?? {}
      await admin.from('team_permissions').upsert({
        user_id: inv.user!.id,
        can_manage_patients: !!p.can_manage_patients,
        can_upload_measurements: !!p.can_upload_measurements,
        can_answer_checkins: !!p.can_answer_checkins,
        can_view_clinical: !!p.can_view_clinical,
        is_partner: !!p.is_partner,
        partner_specialty: (p.partner_specialty as string) || null,
      })
    }
    return json({ ok: true })
  } catch (_e) {
    return json({ erro: 'Erro inesperado.' }, 500)
  }
})
