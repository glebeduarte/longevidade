-- Vários programas no app. "program_lines" são os programas (Longevidade, Obesidade);
-- "programs" continuam sendo os planos ou trilhas de cada um.

create table public.program_lines (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  description text,
  modules jsonb not null default '{}',
  sort int not null default 0,
  active boolean not null default true
);
alter table public.program_lines enable row level security;
create policy lines_select on public.program_lines for select to authenticated using (true);
create policy lines_write on public.program_lines for all to authenticated
  using (public.is_medica()) with check (public.is_medica());

insert into public.program_lines (slug, name, description, sort, modules) values
  ('longevidade', 'Longevidade', 'Climatério, menopausa e longevidade feminina', 1,
   '{"menopausa": true, "checkin": true, "calculos": ["prevent","frax","tev","preensao","gail","fib4","ckd","calcio"], "questionarios_ocultos": []}'),
  ('obesidade', 'Obesidade', 'Acompanhamento de adultos com obesidade ou sobrepeso com comorbidades', 2,
   '{"menopausa": false, "checkin": false, "calculos": ["prevent","fib4","ckd","preensao"], "questionarios_ocultos": ["menod","brainfog"]}');

alter table public.programs
  add column line_id uuid references public.program_lines(id),
  add column active_months int,
  add column schedule jsonb,
  add column description text,
  add column sort int not null default 0;

update public.programs set line_id = (select id from public.program_lines where slug = 'longevidade'),
  sort = case slug when 'essencial' then 1 when 'completo' then 2 else 3 end;

-- Trilhas da Obesidade (esboço da Dra. Bartira, v1.0 de 17/11/2026).
-- consultas_semanas: consultas da fase ativa, em semanas desde o início (a do fim da fase ativa é automática).
-- manutencao_cada_meses: consultas na manutenção. reavaliacoes_meses: além do fim da fase ativa e do encerramento.
-- quinzenal_meses: meses de check-in quinzenal no começo da manutenção; depois, mensal.
insert into public.programs (slug, name, duration_months, encounters, price_cents, line_id, active_months, sort, description, schedule)
select v.slug, v.name, v.dur, v.enc, 0, l.id, v.ativa, v.sort, v.descr, v.sched::jsonb
from public.program_lines l, (values
  ('obesidade-a', 'Trilha A · Sobrepeso', 10, 5, 4, 1, 'IMC 25 a 29,9 sem complicações ou com fator de risco leve',
   '{"consultas_semanas":[0,4],"manutencao_cada_meses":3,"reavaliacoes_meses":[],"quinzenal_meses":2}'),
  ('obesidade-b', 'Trilha B · Obesidade moderada', 12, 8, 6, 2, 'Obesidade grau I ou sobrepeso com complicação',
   '{"consultas_semanas":[0,5,10,15,20],"manutencao_cada_meses":3,"reavaliacoes_meses":[3],"quinzenal_meses":3}'),
  ('obesidade-c', 'Trilha C · Obesidade grave ou complexa', 24, 15, 12, 3, 'Obesidade grau II a III, múltiplas complicações, reganho ou limitação funcional',
   '{"consultas_semanas":[0,4,8,12,16,20,24,31,38,45],"manutencao_cada_meses":3,"reavaliacoes_meses":[3,6,9,15,18,21],"quinzenal_meses":6}')
) as v(slug, name, dur, enc, ativa, sort, descr, sched)
where l.slug = 'obesidade';

alter table public.programs alter column line_id set not null;

-- Matrícula: fim da fase ativa (data de transição para a manutenção) e observações
alter table public.enrollments
  add column active_end_date date,
  add column notes text;

-- Uma matrícula em aberto por paciente
create unique index enrollments_uma_aberta on public.enrollments (patient_id)
  where status in ('rascunho', 'aguardando', 'ativa', 'pausada');

-- Histórico de mudanças da matrícula
create table public.enrollment_events (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.enrollments(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  kind text not null,
  detail jsonb not null default '{}',
  reason text,
  author uuid references public.profiles(id) default auth.uid(),
  at timestamptz not null default now()
);
create index on public.enrollment_events (enrollment_id, at);
alter table public.enrollment_events enable row level security;
create policy enroll_events_select on public.enrollment_events for select to authenticated
  using (public.can_see_patient(patient_id) and public.my_role() <> 'paciente');

-- Primeira quinta-feira a partir de uma data
create or replace function public.quinta_desde(d date) returns date
language sql immutable as $$ select d + ((4 - extract(isodow from d)::int + 7) % 7) $$;

-- Agenda de uma matrícula por trilha: refaz a partir de "desde" o que ainda não aconteceu
create or replace function public.planejar_trilha(p_eid uuid, p_desde date) returns void
language plpgsql security definer set search_path = public as $$
declare
  e record; prog record; s jsonb; loc public.local_atendimento;
  n int; w int; m int; d date; fa date; q date; i int := 0;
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

  -- consultas da fase ativa
  for w in select jsonb_array_elements_text(s -> 'consultas_semanas')::int loop
    d := e.start_date + w * 7;
    if d >= p_desde and d < fa then
      n := n + 1;
      insert into public.encounters (enrollment_id, patient_id, number, kind, title, target_date, location)
      values (p_eid, e.patient_id, n, (case when w = 0 then 'inicial' else 'seguimento' end)::public.tipo_encontro,
              case when w = 0 then 'Consulta de entrada' else 'Consulta da fase ativa' end, d, loc);
    end if;
  end loop;
  -- fim da fase ativa: consulta com reavaliação
  if fa >= p_desde and fa < e.end_date then
    n := n + 1;
    insert into public.encounters (enrollment_id, patient_id, number, kind, title, target_date, location)
    values (p_eid, e.patient_id, n, 'reavaliacao', 'Reavaliação e início da manutenção', fa, loc);
  end if;
  -- manutenção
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
  -- encerramento
  if e.end_date >= p_desde then
    n := n + 1;
    insert into public.encounters (enrollment_id, patient_id, number, kind, title, target_date, location)
    values (p_eid, e.patient_id, n, 'final', 'Reavaliação e encerramento', e.end_date, loc);
  end if;
  -- reavaliações intermediárias: marca a consulta prevista mais próxima de cada mês indicado
  for m in select jsonb_array_elements_text(s -> 'reavaliacoes_meses')::int loop
    d := (e.start_date + make_interval(months => m))::date;
    if d >= p_desde and d < e.end_date then
      update public.encounters set kind = 'reavaliacao', title = title || ' com reavaliação'
      where id = (select id from public.encounters
                  where enrollment_id = p_eid and status = 'previsto' and kind = 'seguimento' and target_date >= p_desde
                  order by abs(target_date - d) limit 1);
    end if;
  end loop;

  -- check-ins: semanal na fase ativa, quinzenal no começo da manutenção, mensal depois (sempre às quintas)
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

-- Gera a agenda ao matricular: Longevidade como antes; trilhas só quando a matrícula fica ativa
create or replace function public.gerar_programa() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  prog record; n int; i int; d date; titulo text; tipo public.tipo_encontro; loc public.local_atendimento;
begin
  select * into prog from public.programs where id = new.program_id;
  if prog.schedule is not null then
    if new.status = 'ativa' then perform public.planejar_trilha(new.id, new.start_date); end if;
    return new;
  end if;
  if new.status <> 'ativa' then return new; end if;
  select location into loc from public.patients where id = new.patient_id;
  n := prog.encounters;
  for i in 1..n loop
    d := new.start_date + ((new.end_date - new.start_date) * (i - 1) / greatest(n - 1, 1));
    tipo := case when i = 1 then 'inicial' when i = n then 'final' else 'seguimento' end;
    titulo := case when i = 1 then 'Encontro inicial' when i = n then 'Encontro de encerramento' else 'Encontro de seguimento ' || (i - 1) end;
    insert into public.encounters (enrollment_id, patient_id, number, kind, title, target_date, location, status, scheduled_at)
    values (new.id, new.patient_id, i, tipo, titulo, d, loc, case when i = 1 then 'agendado'::public.status_encontro else 'previsto'::public.status_encontro end,
            case when i = 1 then (new.start_date::timestamp + time '09:00') at time zone 'America/Sao_Paulo' end);
  end loop;
  if prog.slug = 'completo' then
    insert into public.encounters (enrollment_id, patient_id, number, kind, title, target_date, status) values
      (new.id, new.patient_id, n + 1, 'parceiro', 'Consulta com cardiologista parceiro', new.start_date + 30, 'previsto'),
      (new.id, new.patient_id, n + 2, 'parceiro', 'Consulta com nutricionista parceira', new.start_date + 21, 'previsto');
  end if;
  d := public.quinta_desde(new.start_date + 5);
  while d <= new.end_date loop
    insert into public.checkins (enrollment_id, patient_id, due_date) values (new.id, new.patient_id, d);
    d := d + 7;
  end loop;
  return new;
end $$;

-- Registra a criação no histórico
create or replace function public.registrar_matricula() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.enrollment_events (enrollment_id, patient_id, kind, detail)
  values (new.id, new.patient_id, 'criada', jsonb_build_object('programa', new.program_id, 'status', new.status, 'inicio', new.start_date));
  return new;
end $$;
create trigger enrollments_historico after insert on public.enrollments for each row execute function public.registrar_matricula();

-- Mudanças decididas pela médica ou pela equipe, sempre com motivo registrado.
-- Ações: ativar, trilha, antecipar_manutencao, prolongar_ativa, voltar_ativa, pausar, retomar, prazo
create or replace function public.mudar_matricula(p_id uuid, p_acao text, p_motivo text, p_trilha uuid default null, p_data date default null)
returns void language plpgsql security definer set search_path = public as $$
declare e record; prog record; hoje date := (now() at time zone 'America/Fortaleza')::date; manut int; novo date;
begin
  if not public.has_perm('manage_patients') then raise exception 'sem permissão'; end if;
  if coalesce(trim(p_motivo), '') = '' and p_acao <> 'ativar' then raise exception 'informe o motivo'; end if;
  select * into e from public.enrollments where id = p_id for update;
  if not found then raise exception 'matrícula não encontrada'; end if;
  select * into prog from public.programs where id = coalesce(p_trilha, e.program_id);
  if prog.schedule is null then raise exception 'ação disponível só para programas com trilha'; end if;
  manut := prog.duration_months - prog.active_months;

  if p_acao = 'ativar' then
    if e.status not in ('rascunho', 'aguardando') then raise exception 'matrícula já iniciada'; end if;
    novo := coalesce(p_data, hoje);
    update public.enrollments set status = 'ativa', program_id = prog.id, start_date = novo,
      active_end_date = (novo + make_interval(months => prog.active_months))::date,
      end_date = (novo + make_interval(months => prog.duration_months))::date where id = p_id;
    perform public.planejar_trilha(p_id, novo);
  elsif p_acao = 'trilha' then
    if e.status in ('concluida', 'cancelada') then raise exception 'matrícula encerrada'; end if;
    update public.enrollments set program_id = prog.id,
      active_end_date = (start_date + make_interval(months => prog.active_months))::date,
      end_date = (start_date + make_interval(months => prog.duration_months))::date where id = p_id;
    if e.status = 'ativa' then perform public.planejar_trilha(p_id, hoje); end if;
  elsif p_acao = 'antecipar_manutencao' then
    novo := coalesce(p_data, hoje);
    update public.enrollments set active_end_date = novo,
      end_date = (novo + make_interval(months => manut))::date where id = p_id;
    perform public.planejar_trilha(p_id, hoje);
  elsif p_acao in ('prolongar_ativa', 'voltar_ativa') then
    if p_data is null or p_data <= hoje then raise exception 'informe a nova data de fim da fase ativa'; end if;
    update public.enrollments set active_end_date = p_data,
      end_date = (p_data + make_interval(months => manut))::date where id = p_id;
    perform public.planejar_trilha(p_id, hoje);
  elsif p_acao = 'pausar' then
    if e.status <> 'ativa' then raise exception 'só matrícula ativa pode ser pausada'; end if;
    update public.enrollments set status = 'pausada' where id = p_id;
    delete from public.checkins where enrollment_id = p_id and status = 'aberto' and due_date >= hoje;
  elsif p_acao = 'retomar' then
    if e.status <> 'pausada' then raise exception 'matrícula não está pausada'; end if;
    update public.enrollments set status = 'ativa', end_date = coalesce(p_data, end_date) where id = p_id;
    perform public.planejar_trilha(p_id, hoje);
  elsif p_acao = 'prazo' then
    if p_data is null then raise exception 'informe a nova data de término'; end if;
    update public.enrollments set end_date = p_data where id = p_id;
    perform public.planejar_trilha(p_id, hoje);
  else
    raise exception 'ação desconhecida';
  end if;

  insert into public.enrollment_events (enrollment_id, patient_id, kind, detail, reason)
  select p_id, e.patient_id, p_acao,
    jsonb_build_object('antes', jsonb_build_object('programa', e.program_id, 'status', e.status, 'fim_ativa', e.active_end_date, 'fim', e.end_date),
                       'depois', jsonb_build_object('programa', n.program_id, 'status', n.status, 'fim_ativa', n.active_end_date, 'fim', n.end_date)),
    nullif(trim(p_motivo), '')
  from public.enrollments n where n.id = p_id;
end $$;
revoke execute on function public.mudar_matricula(uuid, text, text, uuid, date) from anon, public;
grant execute on function public.mudar_matricula(uuid, text, text, uuid, date) to authenticated;
revoke execute on function public.planejar_trilha(uuid, date), public.registrar_matricula() from anon, authenticated, public;

-- Encerramento pelo painel também entra no histórico
create policy enroll_events_insert on public.enrollment_events for insert to authenticated
  with check (public.has_perm('manage_patients'));
