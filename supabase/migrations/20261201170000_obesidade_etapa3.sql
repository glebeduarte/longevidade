-- Etapa 3 da Obesidade: metas compartilhadas, testes físicos, FLI e KFRE, conteúdos por fase,
-- ocultar o gráfico de peso, Mapa em saúde anexado no início e no encerramento.

-- 1. Novos registros na aba de cálculos: FLI, KFRE (resultado externo) e testes físicos
alter table public.risk_assessments drop constraint risk_assessments_kind_check;
alter table public.risk_assessments add constraint risk_assessments_kind_check
  check (kind in ('prevent', 'frax', 'tev', 'preensao', 'calcio', 'gail', 'fib4', 'ckd',
                  'fli', 'kfre', 'sl30', 'flex', 'equilibrio', 'tc6m', 'resp'));

insert into public.indicator_catalog (code, name, unit, grp, kind, core, sort, bands)
values ('rac', 'Relação albumina/creatinina urinária', 'mg/g', 'rins', 'exame', false, 60, '[]')
on conflict (code) do nothing;

update public.program_lines set modules = modules || jsonb_build_object(
  'calculos', '["prevent","fib4","fli","ckd","kfre","preensao","sl30","flex","equilibrio","tc6m","resp"]'::jsonb,
  'metas', true, 'conteudo_por_fase', true)
where slug = 'obesidade';

-- 2. Metas compartilhadas: poucas, com as palavras da paciente, sem nota de adesão
create table public.goals (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  enrollment_id uuid references public.enrollments(id) on delete set null,
  descricao text not null,
  pilar text not null check (pilar in ('alimentacao', 'comportamento', 'movimento', 'sono', 'emocional', 'rotina')),
  dias int[] not null default '{}',
  valor_inicial text, alvo text, unidade text, prazo date,
  responsavel text, barreiras text, apoio text, revisao date,
  status text not null default 'ativa' check (status in ('ativa', 'pausada', 'concluida', 'substituida')),
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.goals (patient_id, status);
alter table public.goals enable row level security;
create policy goals_select on public.goals for select to authenticated using (public.can_see_patient(patient_id));
create policy goals_write on public.goals for all to authenticated
  using (public.has_perm('manage_patients') or public.has_perm('answer_checkins'))
  with check (public.has_perm('manage_patients') or public.has_perm('answer_checkins'));

create table public.goal_checks (
  goal_id uuid not null references public.goals(id) on delete cascade,
  day date not null,
  patient_id uuid not null references public.patients(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (goal_id, day)
);
alter table public.goal_checks enable row level security;
create policy goal_checks_select on public.goal_checks for select to authenticated using (public.can_see_patient(patient_id));

-- A paciente marca ou desmarca um dia; não há registro de "não feito"
create or replace function public.marcar_meta(p_goal uuid, p_dia date, p_feito boolean) returns void
language plpgsql security definer set search_path = public as $$
declare g record;
begin
  select * into g from public.goals where id = p_goal;
  if g is null or not public.is_my_patient(g.patient_id) then raise exception 'sem acesso'; end if;
  if p_dia > (now() at time zone 'America/Fortaleza')::date or p_dia < (now() at time zone 'America/Fortaleza')::date - 7 then raise exception 'dia fora da semana'; end if;
  if p_feito then
    insert into public.goal_checks (goal_id, day, patient_id) values (p_goal, p_dia, g.patient_id) on conflict do nothing;
  else
    delete from public.goal_checks where goal_id = p_goal and day = p_dia;
  end if;
end $$;
revoke execute on function public.marcar_meta(uuid, date, boolean) from anon, public;
grant execute on function public.marcar_meta(uuid, date, boolean) to authenticated;

-- No máximo três metas ativas por paciente
create or replace function public.limite_metas() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status = 'ativa' and (select count(*) from public.goals where patient_id = new.patient_id and status = 'ativa' and id <> new.id) >= 3 then
    raise exception 'limite de três metas ativas';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger goals_limite before insert or update on public.goals for each row execute function public.limite_metas();

-- 3. Conteúdos por programa e fase (texto curto, áudio ou vídeo)
alter table public.videos alter column url drop not null;
alter table public.videos
  add column if not exists line_id uuid references public.program_lines(id),
  add column if not exists fase text check (fase in ('mes1', 'meses2_3', 'final_ativa', 'manutencao', 'medicacao')),
  add column if not exists body text;

-- 4. Preferências da paciente na matrícula (hoje: ocultar o gráfico de peso só para ela)
create or replace function public.minha_preferencia(p_chave text, p_valor boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_chave not in ('ocultar_peso') then raise exception 'preferência desconhecida'; end if;
  update public.enrollments e set settings = e.settings || jsonb_build_object(p_chave, p_valor)
  where e.status = 'ativa' and public.is_my_patient(e.patient_id);
end $$;
revoke execute on function public.minha_preferencia(text, boolean) from anon, public;
grant execute on function public.minha_preferencia(text, boolean) to authenticated;

-- 5. Mapa em saúde anexado: início (depois da primeira consulta) e encerramento
create table public.health_map_files (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  enrollment_id uuid references public.enrollments(id) on delete set null,
  moment text not null check (moment in ('inicio', 'encerramento', 'outro')),
  file_path text not null,
  sent_at date not null default current_date,
  note text,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index on public.health_map_files (patient_id);
alter table public.health_map_files enable row level security;
create policy hmf_select on public.health_map_files for select to authenticated using (public.can_see_patient(patient_id));
create policy hmf_write on public.health_map_files for all to authenticated
  using (public.has_perm('manage_patients') or public.has_perm('view_clinical'))
  with check (public.has_perm('manage_patients') or public.has_perm('view_clinical'));

create or replace function public.avisar_mapa_anexado() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.email_paciente(new.patient_id, 'mapa_saude', 'Seu Mapa em saúde está no app',
    'A Dra. Bartira enviou o seu Mapa em saúde. Ele fica disponível no app, na área Evolução.');
  return new;
end $$;
create trigger health_map_files_aviso after insert on public.health_map_files for each row execute function public.avisar_mapa_anexado();
revoke execute on function public.avisar_mapa_anexado() from anon, authenticated, public;
