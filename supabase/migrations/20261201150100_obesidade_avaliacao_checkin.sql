-- Etapa 2 da Obesidade: avaliação inicial, instrumentos novos, check-in próprio, alertas com responsável e prazo,
-- ausência repetida nos check-ins.

-- 1. Instrumentos novos, desligados até a homologação da Dra. Bartira (texto oficial, pesos e versão).
insert into public.questionnaires (slug, name, domain, instructions, scored, sort, active, source) values
  ('ecap', 'Sobre episódios de comer', 'Alimentação', 'Não existem respostas certas ou erradas. Essas perguntas ajudam a equipe a cuidar de você por inteiro.', true, 30, false,
   'ECAP (Freitas et al., 2001). Itens e pesos oficiais pendentes de cadastro e homologação. ≤17 faixa inferior; 18 a 26 moderado; ≥27 grave.'),
  ('tfeq21', 'Sobre seu jeito de comer', 'Alimentação', 'Não existem respostas certas ou erradas. Essas perguntas ajudam a equipe a cuidar de você por inteiro.', false, 31, false,
   'TFEQ-R21 (Natacci e Ferreira Júnior, 2011). Três domínios de 0 a 100 sem total. Itens oficiais pendentes de cadastro e homologação.'),
  ('mmrc', 'Sobre falta de ar', 'Respiração', null, true, 32, false,
   'mMRC, grau 0 a 4 (ATS). Texto em português a homologar.')
on conflict (slug) do nothing;

insert into public.questions (questionnaire_id, position, text, kind, options, scored)
select id, 1, 'Qual frase descreve melhor a sua falta de ar?', 'escolha',
  '[{"label": "Só sinto falta de ar em exercícios intensos", "value": 0},
    {"label": "Sinto falta de ar quando ando depressa no plano ou subo uma ladeira leve", "value": 1},
    {"label": "Ando mais devagar que pessoas da minha idade por causa da falta de ar, ou preciso parar para respirar andando no meu passo", "value": 2},
    {"label": "Paro para respirar depois de andar uns 100 metros ou poucos minutos no plano", "value": 3},
    {"label": "A falta de ar me impede de sair de casa, ou sinto falta de ar ao me vestir", "value": 4}]'::jsonb, true
from public.questionnaires where slug = 'mmrc'
on conflict do nothing;

insert into public.scoring_bands (questionnaire_id, min_score, max_score, label, level)
select q.id, b.mi, b.ma, b.l, b.n::public.nivel_faixa from public.questionnaires q,
  (values (0, 0, 'Grau 0', 'bom'), (1, 1, 'Grau 1', 'normal'), (2, 2, 'Grau 2', 'atencao'), (3, 3, 'Grau 3', 'ruim'), (4, 4, 'Grau 4', 'ruim')) b(mi, ma, l, n)
where q.slug = 'mmrc' and not exists (select 1 from public.scoring_bands s where s.questionnaire_id = q.id);

-- 2. Programa de Obesidade: check-in ligado e bateria inicial (só entram os instrumentos ativos)
update public.program_lines set modules = modules
  || '{"checkin": true, "checkin_versao": "obesidade-1", "avaliacao_inicial": true}'::jsonb
  || '{"bateria_inicial": ["phq9","gad7","stopbang","atividade","mmrc","ecap","tfeq21"]}'::jsonb
where slug = 'obesidade';

-- 3. Combinados da matrícula (peso no check-in etc.)
alter table public.enrollments add column if not exists settings jsonb not null default '{}';

-- 4. Avaliação inicial: formulário próprio, sem escore, salvo por blocos
create table public.intake_forms (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  enrollment_id uuid references public.enrollments(id) on delete set null,
  answers jsonb not null default '{}',
  step int not null default 0,
  filled_by text not null default 'paciente' check (filled_by in ('paciente', 'familiar', 'equipe')),
  helper_name text,
  status text not null default 'em_andamento' check (status in ('em_andamento', 'enviada')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id)
);
create index on public.intake_forms (patient_id);
alter table public.intake_forms enable row level security;
create policy intake_select on public.intake_forms for select to authenticated
  using (public.is_my_patient(patient_id) or (public.can_see_patient(patient_id) and public.my_role() <> 'paciente'));
create policy intake_review on public.intake_forms for update to authenticated
  using (public.has_perm('manage_patients')) with check (public.has_perm('manage_patients'));

-- Salva um bloco; com p_enviar, fecha a avaliação. Comportamento compensatório gera tarefa prioritária.
create or replace function public.salvar_avaliacao(p_id uuid, p_answers jsonb, p_step int, p_quem text, p_ajudante text, p_enviar boolean)
returns void language plpgsql security definer set search_path = public as $$
declare f record;
begin
  select * into f from public.intake_forms where id = p_id for update;
  if f is null then raise exception 'avaliação não encontrada'; end if;
  if not (public.is_my_patient(f.patient_id) or public.has_perm('manage_patients')) then raise exception 'sem acesso'; end if;
  if f.status = 'enviada' then raise exception 'avaliação já enviada'; end if;
  update public.intake_forms set answers = f.answers || coalesce(p_answers, '{}'), step = greatest(f.step, coalesce(p_step, 0)),
    filled_by = case when public.my_role() = 'paciente' then coalesce(nullif(p_quem, ''), filled_by) else 'equipe' end,
    helper_name = nullif(trim(coalesce(p_ajudante, '')), ''), updated_at = now(),
    status = case when p_enviar then 'enviada' else status end,
    submitted_at = case when p_enviar then now() else submitted_at end
  where id = p_id;
  if p_enviar and coalesce((f.answers || coalesce(p_answers, '{}')) #>> '{alimentacao,compensacao}', '') = 'sim' then
    insert into public.clinical_alerts (patient_id, kind, message)
    values (f.patient_id, 'alimentar', 'Comportamento compensatório relatado na avaliação inicial (vômito provocado, jejum longo, laxante ou diurético). Avaliar o padrão alimentar. Não rotular diagnóstico.');
  end if;
end $$;
revoke execute on function public.salvar_avaliacao(uuid, jsonb, int, text, text, boolean) from anon, public;
grant execute on function public.salvar_avaliacao(uuid, jsonb, int, text, text, boolean) to authenticated;

-- Ao matricular em programa com avaliação inicial: cria o formulário e envia a bateria de instrumentos ativos
create or replace function public.preparar_avaliacao() returns trigger
language plpgsql security definer set search_path = public as $$
declare md jsonb;
begin
  select l.modules into md from public.programs p join public.program_lines l on l.id = p.line_id where p.id = new.program_id;
  if not coalesce((md ->> 'avaliacao_inicial')::boolean, false) then return new; end if;
  if exists (select 1 from public.intake_forms where patient_id = new.patient_id and status = 'em_andamento') then return new; end if;
  insert into public.intake_forms (patient_id, enrollment_id) values (new.patient_id, new.id);
  insert into public.questionnaire_assignments (patient_id, questionnaire_id)
  select new.patient_id, q.id from public.questionnaires q
  where q.active and q.slug in (select jsonb_array_elements_text(coalesce(md -> 'bateria_inicial', '[]')))
    and not exists (select 1 from public.questionnaire_assignments a where a.patient_id = new.patient_id and a.questionnaire_id = q.id and a.status = 'pendente');
  perform public.email_paciente(new.patient_id, 'avaliacao_inicial', 'Sua avaliação inicial',
    'A Dra. Bartira preparou a sua avaliação inicial no app. Você pode responder aos poucos: as respostas ficam salvas e dá para continuar depois.');
  return new;
end $$;
create trigger enrollments_avaliacao after insert on public.enrollments for each row execute function public.preparar_avaliacao();
revoke execute on function public.preparar_avaliacao() from anon, authenticated, public;

-- 5. Alertas com prioridade, responsável, prazo e ciência
alter table public.clinical_alerts
  add column if not exists priority text not null default 'normal' check (priority in ('maxima', 'alta', 'normal')),
  add column if not exists assigned_to uuid references public.profiles(id),
  add column if not exists due_at timestamptz,
  add column if not exists acknowledged_at timestamptz,
  add column if not exists acknowledged_by uuid references public.profiles(id);

create or replace function public.prazo_alerta() returns trigger
language plpgsql set search_path = public as $$
declare hoje date := (now() at time zone 'America/Fortaleza')::date;
begin
  if new.kind in ('ideacao', 'urgente') then
    new.priority := 'maxima';
    new.due_at := coalesce(new.due_at, ((hoje + time '18:00') at time zone 'America/Fortaleza'));
  elsif new.kind in ('alimentar', 'reacao', 'risco', 'cognitivo') then
    new.priority := case when new.priority = 'maxima' then 'maxima' else 'alta' end;
    new.due_at := coalesce(new.due_at, ((public.quinta_desde(hoje) + 1 + time '18:00') at time zone 'America/Fortaleza'));
  else
    new.due_at := coalesce(new.due_at, ((hoje + 3 + time '18:00') at time zone 'America/Fortaleza'));
  end if;
  return new;
end $$;
create trigger clinical_alerts_prazo before insert on public.clinical_alerts for each row execute function public.prazo_alerta();

-- A equipe com permissão de responder check-ins pode assumir e registrar ciência; resolver continua com a médica
create or replace function public.assumir_alerta(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_medica() or public.has_perm('answer_checkins')) then raise exception 'sem permissão'; end if;
  update public.clinical_alerts set acknowledged_at = coalesce(acknowledged_at, now()), acknowledged_by = coalesce(acknowledged_by, auth.uid()),
    assigned_to = auth.uid() where id = p_id and resolved_at is null;
end $$;
revoke execute on function public.assumir_alerta(uuid) from anon, public;
grant execute on function public.assumir_alerta(uuid) to authenticated;

-- 6. Check-in da Obesidade: mesmos alertas de antes e os próprios do programa
create or replace function public.alertas_checkin_obesidade() returns trigger
language plpgsql security definer set search_path = public as $$
declare a jsonb := new.answers;
begin
  if a ->> 'versao' <> 'obesidade-1' or new.status <> 'respondido' or (tg_op = 'UPDATE' and old.status = 'respondido') then return new; end if;
  if a #>> '{alimentar,compensacao}' = 'sim' then
    insert into public.clinical_alerts (patient_id, kind, message)
    values (new.patient_id, 'alimentar', 'Comportamento compensatório relatado no check-in (vômito provocado, jejum longo, laxante ou diurético). Avaliar na mesma semana. Não rotular diagnóstico.');
  end if;
  if a #>> '{contato,precisa}' = 'sim' or a #>> '{humor,conversar}' = 'sim' then
    insert into public.clinical_alerts (patient_id, kind, message)
    values (new.patient_id, 'contato', 'Pediu contato da equipe no check-in' ||
      coalesce(': ' || nullif(a #>> '{contato,motivo}', ''), '') || case when a #>> '{humor,estado}' = 'mal' then ' (humor: mal).' else '.' end);
  end if;
  return new;
end $$;
create trigger checkins_obesidade after insert or update of status on public.checkins for each row execute function public.alertas_checkin_obesidade();
revoke execute on function public.alertas_checkin_obesidade() from anon, authenticated, public;

-- 7. Ausência repetida (só programas com check-in próprio): 2 seguidos sem resposta, e-mail de acolhimento;
--    3 seguidos, tarefa de contato humano. Check-in sem resposta 3 dias depois do previsto vira "perdido".
create or replace function public.verificar_ausencias() returns int
language plpgsql security definer set search_path = public as $$
declare e record; ult text[]; n int := 0; ref uuid;
begin
  update public.checkins c set status = 'perdido'
  from public.enrollments m join public.programs p on p.id = m.program_id join public.program_lines l on l.id = p.line_id
  where m.id = c.enrollment_id and l.modules ? 'checkin_versao' and c.status = 'aberto' and c.due_date < current_date - 3;

  for e in
    select m.id, m.patient_id from public.enrollments m join public.programs p on p.id = m.program_id join public.program_lines l on l.id = p.line_id
    where m.status = 'ativa' and l.modules ? 'checkin_versao'
  loop
    select array_agg(status::text order by due_date desc), (array_agg(id order by due_date desc))[1] into ult, ref
    from (select id, status, due_date from public.checkins where enrollment_id = e.id and due_date < current_date and status <> 'aberto'
          order by due_date desc limit 3) x;
    if ult is null then continue; end if;
    if array_length(ult, 1) = 3 and ult = array['perdido', 'perdido', 'perdido']
       and not exists (select 1 from public.enrollment_events where enrollment_id = e.id and kind = 'ausencia_3' and detail ->> 'checkin' = ref::text) then
      insert into public.clinical_alerts (patient_id, kind, message)
      values (e.patient_id, 'ausencia', 'Três check-ins seguidos sem resposta. Fazer contato humano, sem tom de cobrança.');
      insert into public.enrollment_events (enrollment_id, patient_id, kind, detail, author) values (e.id, e.patient_id, 'ausencia_3', jsonb_build_object('checkin', ref), null);
      n := n + 1;
    elsif ult[1:2] = array['perdido', 'perdido']
       and not exists (select 1 from public.enrollment_events where enrollment_id = e.id and kind in ('ausencia_2', 'ausencia_3') and detail ->> 'checkin' = ref::text) then
      perform public.email_paciente(e.patient_id, 'checkin_ausencia', 'Como você está?',
        'Sentimos sua falta nos últimos check-ins. Está tudo bem? Se precisar de ajuda com o app ou quiser conversar com a equipe, entre em contato com a clínica.');
      insert into public.enrollment_events (enrollment_id, patient_id, kind, detail, author) values (e.id, e.patient_id, 'ausencia_2', jsonb_build_object('checkin', ref), null);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke execute on function public.verificar_ausencias() from anon, authenticated, public;

select cron.schedule('verificar-ausencias', '0 13 * * *', 'select public.verificar_ausencias()');
