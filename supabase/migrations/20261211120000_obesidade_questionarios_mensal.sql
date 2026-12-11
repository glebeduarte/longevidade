-- Obesidade, etapa 4: roteiro de questionários do programa (documento "Programa Obesidade: questionários do app", 11/12/2026).
-- Check-in mensal de 15 perguntas, entrada em dois blocos, IPAQ curto, STOP-Bang com itens automáticos,
-- alertas por escore, sugestões de liberação, avaliação completa no fim (e aos 12 meses na trilha de 24),
-- lembrete 3 dias depois.

-- 1. Liberação com data (bloco 2 da entrada abre no dia 3) e origem do envio
alter table public.questionnaire_assignments
  add column if not exists available_from date not null default current_date,
  add column if not exists origin text;

-- 2. Avaliação: a inicial (anamnese) e a completa (só medidas, no fim)
alter table public.intake_forms add column if not exists kind text not null default 'inicial' check (kind in ('inicial', 'completa'));

-- 3. Consentimento LGPD: já coberto pelo termo versionado aceito no primeiro acesso (consent_terms/consents).

-- 4. IPAQ curto (texto do roteiro do programa; conferir com o texto oficial do CELAFISCS)
insert into public.questionnaires (slug, name, domain, instructions, scored, sort, active, source) values
  ('ipaq', 'Atividade física na última semana', 'Atividade física',
   'Pense na última semana. Conte só as atividades feitas por pelo menos 10 minutos seguidos. Se não fez, responda 0.', false, 9, true,
   'IPAQ curto, versão 8 (Matsudo et al., 2001). Classificação CELAFISCS. Texto do roteiro do programa: conferir com o texto oficial do CELAFISCS.')
on conflict (slug) do nothing;

insert into public.questions (questionnaire_id, position, text, kind, options, scored)
select q.id, v.p, v.t, 'numero', '[]'::jsonb, false from public.questionnaires q, (values
  (1, 'Em quantos dias você caminhou (no trabalho, em casa, para se deslocar, por lazer ou exercício)?'),
  (2, 'Nesses dias, quantos minutos no total você caminhou por dia?'),
  (3, 'Em quantos dias você fez atividades moderadas, que fazem respirar um pouco mais forte que o normal, como pedalar em ritmo leve, nadar, dançar, hidroginástica, carregar pesos leves ou faxina pesada? Não inclua caminhada.'),
  (4, 'Nesses dias, quantos minutos no total por dia?'),
  (5, 'Em quantos dias você fez atividades vigorosas, que fazem respirar muito mais forte que o normal, como correr, pedalar rápido, ginástica aeróbica, futebol, musculação intensa ou carregar pesos elevados?'),
  (6, 'Nesses dias, quantos minutos no total por dia?'),
  (7, 'Quantos minutos você passa sentado(a) em um dia de semana (trabalho, estudo, TV, celular, transporte)?'),
  (8, 'E em um dia de fim de semana, quantos minutos sentado(a)?')
) v(p, t) where q.slug = 'ipaq'
on conflict do nothing;

-- Instrumentos sem autorização ou fora do roteiro ficam desligados (ECAP só entra com a autorização dos autores)
update public.questionnaires set active = false where slug in ('mmrc', 'tfeq21');

-- 5. Escore: mantém a regra geral e acrescenta IPAQ (classificação CELAFISCS) e a regra extra do STOP-Bang
create or replace function public.score_response() returns trigger
language plpgsql security definer set search_path = public as $$
declare q record; v numeric; total numeric := 0; has_score boolean; b record; qs text; cog boolean := false;
  a jsonb; dc numeric; mc numeric; dm numeric; mm numeric; dv numeric; mv numeric; dias numeric; mins numeric; stop numeric; p5 numeric; p7 numeric; p8 numeric;
  peso numeric; alt numeric; pesc numeric; nasc date; sexo text; auto jsonb;
begin
  select scored, slug into has_score, qs from public.questionnaires where id = new.questionnaire_id;
  -- STOP-Bang: itens 5 a 8 (IMC, idade, pescoço, sexo) vêm do cadastro e das medidas quando a paciente não respondeu
  if qs = 'stopbang' then
    select value into peso from public.measurements where patient_id = new.patient_id and code = 'peso' order by measured_at desc, created_at desc limit 1;
    select value into alt from public.measurements where patient_id = new.patient_id and code = 'altura' order by measured_at desc, created_at desc limit 1;
    select value into pesc from public.measurements where patient_id = new.patient_id and code = 'pescoco' order by measured_at desc, created_at desc limit 1;
    select birth_date into nasc from public.patients where id = new.patient_id;
    select coalesce((select sex from public.risk_factors where patient_id = new.patient_id), 'F') into sexo;
    auto := '{}';
    for q in select id, position from public.questions where questionnaire_id = new.questionnaire_id and position between 5 and 8 loop
      if new.answers ? q.id::text then continue; end if;
      v := case q.position
        when 5 then case when peso > 0 and alt > 0 then (peso / power(alt / 100.0, 2) > 35)::int end
        when 6 then case when nasc is not null then (extract(year from age(nasc)) > 50)::int end
        when 7 then case when pesc > 0 then (pesc > case when sexo = 'M' then 43 else 41 end)::int end
        when 8 then (sexo = 'M')::int end;
      if v is not null then
        new.answers := new.answers || jsonb_build_object(q.id::text, v);
        auto := auto || jsonb_build_object(q.position::text, v);
      end if;
    end loop;
    if auto <> '{}' then new.answers := new.answers || jsonb_build_object('_auto', auto); end if;
  end if;
  for q in select * from public.questions where questionnaire_id = new.questionnaire_id order by position loop
    v := nullif(new.answers ->> q.id::text, '')::numeric;
    if v is not null and q.scored then total := total + v; end if;
    if v is not null and q.alert_if_gt is not null and v > q.alert_if_gt then
      new.flagged := true;
      if new.alert_message is null then
        new.alert_kind := coalesce(q.alert_kind, 'ideacao');
        new.alert_message := q.alert_message;
      end if;
      if q.alert_kind = 'cognitivo' then cog := true; end if;
    end if;
  end loop;
  if has_score then
    new.score := round(total, 2);
    select label, level into b from public.scoring_bands
      where questionnaire_id = new.questionnaire_id and total between min_score and max_score order by min_score limit 1;
    new.band_label := b.label; new.band_level := b.level;
  end if;
  if qs = 'brainfog' then
    if cog then new.band_label := 'Alerta para avaliação cognitiva'; new.band_level := 'atencao';
    else new.band_label := 'Sem sinais de alerta na triagem'; new.band_level := null; end if;
  end if;
  if qs = 'stopbang' then
    select coalesce(sum(nullif(new.answers ->> id::text, '')::numeric) filter (where position <= 4), 0),
           max(nullif(new.answers ->> id::text, '')::numeric) filter (where position = 5),
           max(nullif(new.answers ->> id::text, '')::numeric) filter (where position = 7),
           max(nullif(new.answers ->> id::text, '')::numeric) filter (where position = 8)
      into stop, p5, p7, p8 from public.questions where questionnaire_id = new.questionnaire_id;
    if new.score < 5 and stop >= 2 and (coalesce(p5, 0) + coalesce(p7, 0) + coalesce(p8, 0)) > 0 then
      new.band_label := 'Alto risco (2 ou mais STOP com IMC, pescoço ou sexo)'; new.band_level := 'ruim';
    end if;
  end if;
  if qs = 'ipaq' then
    select jsonb_object_agg(position::text, coalesce(nullif(new.answers ->> id::text, '')::numeric, 0)) into a
      from public.questions where questionnaire_id = new.questionnaire_id;
    dc := (a ->> '1')::numeric; mc := (a ->> '2')::numeric; dm := (a ->> '3')::numeric; mm := (a ->> '4')::numeric; dv := (a ->> '5')::numeric; mv := (a ->> '6')::numeric;
    -- só contam dias com sessões de 10 minutos ou mais
    if mc < 10 then dc := 0; end if; if mm < 10 then dm := 0; end if; if mv < 10 then dv := 0; end if;
    dias := least(dc + dm + dv, 7);
    mins := dc * mc + dm * mm + dv * mv;
    new.score := mins;
    if (dv >= 5 and mv >= 30) or (dv >= 3 and mv >= 20 and ((dm >= 5 and mm >= 30) or (dc >= 5 and mc >= 30))) then
      new.band_label := 'Muito ativo'; new.band_level := 'otimo';
    elsif (dv >= 3 and mv >= 20) or (dm >= 5 and mm >= 30) or (dc >= 5 and mc >= 30) or (dias >= 5 and mins >= 150) then
      new.band_label := 'Ativo'; new.band_level := 'otimo';
    elsif mins = 0 then
      new.band_label := 'Sedentário'; new.band_level := 'ruim';
    elsif dias >= 5 or mins >= 150 then
      new.band_label := 'Irregularmente ativo A'; new.band_level := 'atencao';
    else
      new.band_label := 'Irregularmente ativo B'; new.band_level := 'atencao';
    end if;
  end if;
  return new;
end $$;

-- 6. Alertas por escore no programa de Obesidade
create or replace function public.e_obesidade(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.enrollments e join public.programs p on p.id = e.program_id join public.program_lines l on l.id = p.line_id
                 where e.patient_id = pid and l.slug = 'obesidade' and e.status in ('rascunho', 'aguardando', 'ativa', 'pausada'))
$$;

create or replace function public.alertas_escore() returns trigger
language plpgsql security definer set search_path = public as $$
declare qs text; msg text;
begin
  if not public.e_obesidade(new.patient_id) or new.score is null then return new; end if;
  select slug into qs from public.questionnaires where id = new.questionnaire_id;
  msg := case
    when qs = 'ecap' and new.score >= 27 then 'ECAP ' || new.score || ': compulsão alimentar grave. Avaliar na próxima revisão.'
    when qs = 'phq9' and new.score >= 15 then 'PHQ-9 ' || new.score || ': sintomas depressivos moderadamente graves ou graves.'
    when qs = 'gad7' and new.score >= 15 then 'GAD-7 ' || new.score || ': ansiedade grave.'
    when qs = 'stopbang' and new.score >= 5 then 'STOP-Bang ' || new.score || ': alto risco de apneia. Considerar polissonografia.'
  end;
  if msg is not null then
    insert into public.clinical_alerts (patient_id, kind, source_response_id, message) values (new.patient_id, 'risco', new.id, msg);
  end if;
  return new;
end $$;
create trigger responses_alertas_escore after insert on public.questionnaire_responses for each row execute function public.alertas_escore();
revoke execute on function public.alertas_escore() from anon, authenticated, public;

-- 7. Sugestões de liberação (a médica decide; nada é enviado sozinho)
create table public.questionnaire_suggestions (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  slugs text[] not null,
  reason text not null,
  source_checkin uuid references public.checkins(id) on delete set null,
  status text not null default 'pendente' check (status in ('pendente', 'liberada', 'descartada')),
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.questionnaire_suggestions (status, created_at);
alter table public.questionnaire_suggestions enable row level security;
create policy sugestoes_select on public.questionnaire_suggestions for select to authenticated
  using (public.can_see_patient(patient_id) and public.my_role() <> 'paciente');

create or replace function public.decidir_sugestao(p_id uuid, p_liberar boolean) returns void
language plpgsql security definer set search_path = public as $$
declare s record;
begin
  if not public.has_perm('manage_patients') then raise exception 'sem permissão'; end if;
  select * into s from public.questionnaire_suggestions where id = p_id and status = 'pendente' for update;
  if s is null then return; end if;
  update public.questionnaire_suggestions set status = case when p_liberar then 'liberada' else 'descartada' end, decided_by = auth.uid(), decided_at = now() where id = p_id;
  if p_liberar then
    insert into public.questionnaire_assignments (patient_id, questionnaire_id, assigned_by, origin)
    select s.patient_id, q.id, auth.uid(), 'sugestao' from public.questionnaires q
    where q.slug = any(s.slugs) and q.active
      and not exists (select 1 from public.questionnaire_assignments a where a.patient_id = s.patient_id and a.questionnaire_id = q.id and a.status = 'pendente');
  end if;
end $$;
revoke execute on function public.decidir_sugestao(uuid, boolean) from anon, public;
grant execute on function public.decidir_sugestao(uuid, boolean) to authenticated;

-- 8. Check-in: alertas das duas versões da Obesidade (semanal, já em uso, e mensal), sugestões e medidas
create or replace function public.alertas_checkin_obesidade() returns trigger
language plpgsql security definer set search_path = public as $$
declare a jsonb := new.answers; phq2 int; dia date := coalesce(new.submitted_at, now())::date;
begin
  if new.status <> 'respondido' or (tg_op = 'UPDATE' and old.status = 'respondido') then return new; end if;
  if a ->> 'versao' = 'obesidade-1' then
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
  end if;
  if a ->> 'versao' <> 'obesidade-mensal-1' then return new; end if;

  -- Imediato: vômitos ou dor abdominal intensos
  if a #>> '{sintomas,Vômitos}' = 'intenso' or a #>> '{sintomas,Dor abdominal}' = 'intenso' then
    insert into public.clinical_alerts (patient_id, kind, message)
    values (new.patient_id, 'urgente', 'Check-in: ' ||
      concat_ws(' e ', case when a #>> '{sintomas,Vômitos}' = 'intenso' then 'vômitos intensos' end, case when a #>> '{sintomas,Dor abdominal}' = 'intenso' then 'dor abdominal intensa' end) ||
      '. A paciente foi orientada a procurar atendimento ou falar com a clínica hoje.');
  end if;
  -- Sugestões de liberação
  phq2 := coalesce((a ->> 'phq2_1')::int, 0) + coalesce((a ->> 'phq2_2')::int, 0);
  if phq2 >= 3 then
    insert into public.questionnaire_suggestions (patient_id, slugs, reason, source_checkin) values (new.patient_id, '{phq9,gad7}', 'PHQ-2 de ' || phq2 || ' no check-in', new.id);
  end if;
  if a ->> 'compulsao' = 'semanal' then
    insert into public.questionnaire_suggestions (patient_id, slugs, reason, source_checkin) values (new.patient_id, '{ecap}', 'Compulsão 1 vez por semana ou mais no check-in', new.id);
  end if;
  if (a ->> 'ronco')::boolean then
    insert into public.questionnaire_suggestions (patient_id, slugs, reason, source_checkin) values (new.patient_id, '{stopbang}', 'Ronco ou acorda cansado(a), relatado no check-in', new.id);
  end if;
  if nullif(a ->> 'contar', '') is not null then
    insert into public.clinical_alerts (patient_id, kind, message) values (new.patient_id, 'contato', 'Recado no check-in: ' || left(a ->> 'contar', 300));
  end if;
  -- Peso e cintura informados entram nas medidas
  if (a ->> 'peso') ~ '^[0-9]+([.][0-9]+)?$' then
    insert into public.measurements (patient_id, code, value, measured_at, note) values (new.patient_id, 'peso', (a ->> 'peso')::numeric, dia, 'Informado pela paciente no check-in');
  end if;
  if (a ->> 'cintura') ~ '^[0-9]+([.][0-9]+)?$' then
    insert into public.measurements (patient_id, code, value, measured_at, note) values (new.patient_id, 'cintura', (a ->> 'cintura')::numeric, dia, 'Informado pela paciente no check-in');
  end if;
  return new;
end $$;

-- 9. Medidas informadas pela paciente na avaliação
create or replace function public.registrar_medidas_paciente(p_form uuid, p_medidas jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare f record; k text;
begin
  select * into f from public.intake_forms where id = p_form;
  if f is null or not (public.is_my_patient(f.patient_id) or public.has_perm('manage_patients')) then raise exception 'sem acesso'; end if;
  foreach k in array array['peso', 'altura', 'cintura', 'pescoco'] loop
    if (p_medidas ->> k) ~ '^[0-9]+([.][0-9]+)?$' then
      delete from public.measurements where patient_id = f.patient_id and code = k and measured_at = current_date and note = 'Informado pela paciente na avaliação';
      insert into public.measurements (patient_id, code, value, note)
      values (f.patient_id, k, case when k = 'altura' and (p_medidas ->> k)::numeric < 3 then (p_medidas ->> k)::numeric * 100 else (p_medidas ->> k)::numeric end,
              'Informado pela paciente na avaliação');
    end if;
  end loop;
  update public.intake_forms set answers = answers || jsonb_build_object('medidas', p_medidas), updated_at = now(),
    status = case when kind = 'completa' then 'enviada' else status end,
    submitted_at = case when kind = 'completa' then now() else submitted_at end
  where id = p_form;
end $$;
revoke execute on function public.registrar_medidas_paciente(uuid, jsonb) from anon, public;
grant execute on function public.registrar_medidas_paciente(uuid, jsonb) to authenticated;

-- 10. Programa: check-in mensal e entrada em dois blocos
update public.program_lines set modules = (modules - 'bateria_inicial')
  || '{"checkin_versao": "obesidade-mensal-1", "bloco1": ["phq9","gad7","ecap"], "bloco2": ["stopbang","ipaq"], "tema": "obesidade"}'::jsonb
where slug = 'obesidade';
update public.programs set schedule = schedule || '{"checkin_cada_dias": 28}'::jsonb
where line_id = (select id from public.program_lines where slug = 'obesidade');

-- Envia os dois blocos (o segundo abre dois dias depois)
create or replace function public.enviar_blocos(p_pid uuid, p_md jsonb, p_origem text) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.questionnaire_assignments (patient_id, questionnaire_id, available_from, origin)
  select p_pid, q.id, current_date + case when q.slug in (select jsonb_array_elements_text(coalesce(p_md -> 'bloco2', '[]'))) then 2 else 0 end, p_origem
  from public.questionnaires q
  where q.active and (q.slug in (select jsonb_array_elements_text(coalesce(p_md -> 'bloco1', '[]')))
                   or q.slug in (select jsonb_array_elements_text(coalesce(p_md -> 'bloco2', '[]'))))
    and not exists (select 1 from public.questionnaire_assignments a where a.patient_id = p_pid and a.questionnaire_id = q.id and a.status = 'pendente');
end $$;
revoke execute on function public.enviar_blocos(uuid, jsonb, text) from anon, authenticated, public;

create or replace function public.preparar_avaliacao() returns trigger
language plpgsql security definer set search_path = public as $$
declare md jsonb;
begin
  select l.modules into md from public.programs p join public.program_lines l on l.id = p.line_id where p.id = new.program_id;
  if not coalesce((md ->> 'avaliacao_inicial')::boolean, false) then return new; end if;
  if exists (select 1 from public.intake_forms where patient_id = new.patient_id and status = 'em_andamento') then return new; end if;
  insert into public.intake_forms (patient_id, enrollment_id, kind) values (new.patient_id, new.id, 'inicial');
  perform public.enviar_blocos(new.patient_id, md, 'entrada');
  perform public.email_paciente(new.patient_id, 'avaliacao_inicial', 'Sua avaliação inicial',
    'Bem-vindo(a) ao Programa Obesidade. As perguntas da avaliação ajudam a Dra. Bartira a conhecer você e a acompanhar sua evolução. Leva cerca de 15 minutos e você pode parar e continuar depois.');
  return new;
end $$;

-- 11. Agenda: check-in a cada 28 dias desde a entrada quando a trilha define "checkin_cada_dias"
create or replace function public.planejar_trilha(p_eid uuid, p_desde date) returns void
language plpgsql security definer set search_path = public as $$
declare
  e record; prog record; s jsonb; loc public.local_atendimento;
  n int; w int; m int; d date; fa date; q date; i int := 0; passo int;
begin
  select * into e from public.enrollments where id = p_eid;
  select * into prog from public.programs where id = e.program_id;
  s := prog.schedule;
  if s is null then return; end if;
  select location into loc from public.patients where id = e.patient_id;
  fa := coalesce(e.active_end_date, (e.start_date + make_interval(months => prog.active_months))::date);

  delete from public.encounters where enrollment_id = p_eid and status = 'previsto' and target_date >= p_desde and kind <> 'parceiro';
  delete from public.checkins where enrollment_id = p_eid and status = 'aberto' and due_date >= p_desde;
  select coalesce(max(number), 0) into n from public.encounters where enrollment_id = p_eid;

  for w in select jsonb_array_elements_text(s -> 'consultas_semanas')::int loop
    d := e.start_date + w * 7;
    if d >= p_desde and d < fa then
      n := n + 1;
      insert into public.encounters (enrollment_id, patient_id, number, kind, title, target_date, location)
      values (p_eid, e.patient_id, n, (case when w = 0 then 'inicial' else 'seguimento' end)::public.tipo_encontro,
              case when w = 0 then 'Consulta de entrada' else 'Consulta da fase ativa' end, d, loc);
    end if;
  end loop;
  if fa >= p_desde and fa < e.end_date then
    n := n + 1;
    insert into public.encounters (enrollment_id, patient_id, number, kind, title, target_date, location)
    values (p_eid, e.patient_id, n, 'reavaliacao', 'Reavaliação e início da manutenção', fa, loc);
  end if;
  loop
    i := i + 1;
    d := (fa + make_interval(months => i * coalesce((s ->> 'manutencao_cada_meses')::int, 3)))::date;
    exit when d >= e.end_date;
    if d >= p_desde then
      n := n + 1;
      insert into public.encounters (enrollment_id, patient_id, number, kind, title, target_date, location)
      values (p_eid, e.patient_id, n, 'seguimento', 'Consulta de manutenção', d, loc);
    end if;
  end loop;
  if e.end_date >= p_desde then
    n := n + 1;
    insert into public.encounters (enrollment_id, patient_id, number, kind, title, target_date, location)
    values (p_eid, e.patient_id, n, 'final', 'Reavaliação e encerramento', e.end_date, loc);
  end if;
  for m in select jsonb_array_elements_text(s -> 'reavaliacoes_meses')::int loop
    d := (e.start_date + make_interval(months => m))::date;
    if d >= p_desde and d < e.end_date then
      update public.encounters set kind = 'reavaliacao', title = title || ' com reavaliação'
      where id = (select id from public.encounters
                  where enrollment_id = p_eid and status = 'previsto' and kind = 'seguimento' and target_date >= p_desde
                  order by abs(target_date - d) limit 1);
    end if;
  end loop;

  passo := (s ->> 'checkin_cada_dias')::int;
  if passo is not null then
    d := e.start_date;
    while d <= e.end_date loop
      if d >= p_desde then insert into public.checkins (enrollment_id, patient_id, due_date) values (p_eid, e.patient_id, d); end if;
      d := d + passo;
    end loop;
    return;
  end if;
  q := (fa + make_interval(months => coalesce((s ->> 'quinzenal_meses')::int, 0)))::date;
  d := public.quinta_desde(greatest(e.start_date + 5, p_desde));
  while d <= e.end_date loop
    insert into public.checkins (enrollment_id, patient_id, due_date) values (p_eid, e.patient_id, d);
    if d < fa then d := d + 7;
    elsif d < q then d := d + 14;
    else d := public.quinta_desde((d + interval '1 month')::date - 3);
    end if;
  end loop;
end $$;

-- 12. Rotina diária: perdido após 7 dias, lembrete 3 dias depois, avaliação completa 2 semanas antes do fim
--     (e do mês 12 na trilha de 24 meses), ausência repetida
create or replace function public.verificar_ausencias() returns int
language plpgsql security definer set search_path = public as $$
declare e record; ult text[]; n int := 0; ref uuid; alvo date; md jsonb;
begin
  update public.checkins c set status = 'perdido'
  from public.enrollments m join public.programs p on p.id = m.program_id join public.program_lines l on l.id = p.line_id
  where m.id = c.enrollment_id and l.modules ? 'checkin_versao' and c.status = 'aberto' and c.due_date < current_date - 7;

  -- lembretes 3 dias depois, sem resposta
  insert into public.email_outbox (to_email, subject, body, kind, patient_id)
  select p.email, 'Seu check-in está esperando', 'Seu check-in do mês ainda está aberto no app. São cerca de 3 minutos.', 'checkin_lembrete_3d', p.id
  from public.checkins c join public.patients p on p.id = c.patient_id
  where c.status = 'aberto' and c.due_date = current_date - 3 and p.status = 'ativa' and public.e_obesidade(p.id);
  insert into public.email_outbox (to_email, subject, body, kind, patient_id)
  select distinct on (p.id) p.email, 'Questionário esperando sua resposta', 'Você tem um questionário aberto no app. Pode responder com calma; as respostas vão para a Dra. Bartira.', 'questionario_lembrete_3d', p.id
  from public.questionnaire_assignments a join public.patients p on p.id = a.patient_id
  where a.status = 'pendente' and a.available_from = current_date - 3 and p.status = 'ativa' and public.e_obesidade(p.id);

  for e in
    select m.id, m.patient_id, m.start_date, m.end_date, p.duration_months, l.modules from public.enrollments m
      join public.programs p on p.id = m.program_id join public.program_lines l on l.id = p.line_id
    where m.status = 'ativa' and l.modules ? 'checkin_versao'
  loop
    -- avaliação completa
    foreach alvo in array array[e.end_date] || case when e.duration_months >= 24 then array[(e.start_date + interval '12 months')::date] else array[]::date[] end loop
      if current_date >= alvo - 14 and current_date <= alvo
         and not exists (select 1 from public.enrollment_events where enrollment_id = e.id and kind = 'avaliacao_completa' and detail ->> 'alvo' = alvo::text) then
        insert into public.intake_forms (patient_id, enrollment_id, kind) values (e.patient_id, e.id, 'completa');
        perform public.enviar_blocos(e.patient_id, e.modules, 'avaliacao_completa');
        perform public.email_paciente(e.patient_id, 'avaliacao_completa', 'Sua avaliação de acompanhamento',
          'Chegou a hora de repetir as medidas e os questionários da avaliação. As respostas ajudam a Dra. Bartira a comparar com o início.');
        insert into public.enrollment_events (enrollment_id, patient_id, kind, detail, author) values (e.id, e.patient_id, 'avaliacao_completa', jsonb_build_object('alvo', alvo), null);
        n := n + 1;
      end if;
    end loop;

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

-- 13. Refaz a agenda futura das matrículas de Obesidade em andamento para o check-in mensal
do $$
declare r record;
begin
  for r in select m.id from public.enrollments m join public.programs p on p.id = m.program_id join public.program_lines l on l.id = p.line_id
           where l.slug = 'obesidade' and m.status = 'ativa' loop
    perform public.planejar_trilha(r.id, (now() at time zone 'America/Fortaleza')::date);
  end loop;
end $$;

-- 14. Correção: o aviso à médica lia a coluna "name", que não existe em patients (é full_name).
--     Também passa a avisar na hora o item 9 do PHQ-9 (pensamentos de morte ou de se ferir).
create or replace function public.avisar_alerta() returns trigger
language plpgsql security definer set search_path = public as $$
declare nome text;
begin
  if new.kind::text in ('urgente', 'reacao', 'ideacao') then
    select split_part(full_name, ' ', 1) into nome from public.patients where id = new.patient_id and email not like '%@teste.longevidade';
    if nome is null then return new; end if;
    perform public.email_interno('email_medica', 'alerta',
      case new.kind::text when 'urgente' then 'Alerta urgente de paciente' when 'ideacao' then 'Alerta de humor: avaliar hoje' else 'Possível reação adversa' end,
      'A paciente ' || nome || ' marcou um sinal que pede atenção hoje. Abra o painel, em Hoje, para ver os detalhes.');
  end if;
  return new;
end $$;
