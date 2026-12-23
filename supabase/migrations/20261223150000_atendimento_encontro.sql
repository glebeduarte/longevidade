-- Cada evolução escrita em Atendimento conta como um encontro do programa e marca a etapa como realizada,
-- inclusive com data retroativa. A etapa é sugerida pela data e pode ser trocada no painel.

alter table public.encounters add column if not exists extra boolean not null default false;
alter table public.clinical_notes
  add column if not exists encounter_id uuid references public.encounters(id) on delete set null,
  -- auto: ainda sem etapa (escolher pela data); etapa: encontro da agenda; extra: consulta fora da agenda; fora: não conta no programa
  add column if not exists etapa text not null default 'auto' check (etapa in ('auto', 'etapa', 'extra', 'fora')),
  add column if not exists marcou boolean not null default false; -- esta evolução é que marcou o encontro
create index if not exists clinical_notes_encounter on public.clinical_notes (encounter_id);

-- Matrícula em andamento da paciente
create or replace function public.matricula_atual(p_pid uuid) returns public.enrollments
language sql stable security definer set search_path = public as $$
  select * from public.enrollments where patient_id = p_pid and status in ('ativa', 'pausada') order by created_at desc limit 1
$$;
revoke execute on function public.matricula_atual(uuid) from public, anon, authenticated;

create or replace function public.dia_encontro(e public.encounters) returns date
language sql stable set search_path = public as $$
  select case when e.done_at is not null then (e.done_at at time zone 'America/Fortaleza')::date
              when e.status = 'agendado' and e.scheduled_at is not null then (e.scheduled_at at time zone 'America/Fortaleza')::date
              else e.target_date end
$$;
revoke execute on function public.dia_encontro(public.encounters) from public, anon, authenticated;

-- Etapa mais provável para uma data
create or replace function public.calcular_etapa(p_pid uuid, p_data date, out etapa text, out encounter_id uuid)
language plpgsql stable security definer set search_path = public as $$
declare m public.enrollments; alvo uuid; dist int;
begin
  etapa := 'auto'; encounter_id := null;
  m := public.matricula_atual(p_pid);
  if m.id is null then return; end if;

  -- mesmo dia de um encontro já feito: complementa aquele encontro
  select e.id into alvo from public.encounters e
    where e.enrollment_id = m.id and e.kind <> 'parceiro' and e.status <> 'cancelado' and e.done_at is not null and public.dia_encontro(e) = p_data
    order by e.number limit 1;
  if alvo is not null then etapa := 'etapa'; encounter_id := alvo; return; end if;

  -- antes do início: só a consulta de entrada, se nada foi feito ainda
  if p_data < m.start_date then
    if p_data >= m.start_date - 90 and not exists (select 1 from public.encounters e where e.enrollment_id = m.id and e.kind <> 'parceiro' and e.done_at is not null) then
      select e.id into alvo from public.encounters e
        where e.enrollment_id = m.id and e.kind = 'inicial' and e.status <> 'cancelado' order by e.number limit 1;
    end if;
    if alvo is not null then etapa := 'etapa'; encounter_id := alvo; else etapa := 'fora'; end if;
    return;
  end if;

  -- a etapa em aberto mais próxima, até 45 dias de distância; mais longe que isso é consulta extra
  select e.id, abs(public.dia_encontro(e) - p_data) into alvo, dist from public.encounters e
    where e.enrollment_id = m.id and e.kind <> 'parceiro' and e.status <> 'cancelado' and e.status <> 'realizado' and e.done_at is null
    order by abs(public.dia_encontro(e) - p_data), e.target_date limit 1;
  if alvo is not null and dist <= 45 then etapa := 'etapa'; encounter_id := alvo; else etapa := 'extra'; end if;
end $$;
revoke execute on function public.calcular_etapa(uuid, date) from public, anon, authenticated;

-- Usada pelo painel para deixar a etapa pré-escolhida
create or replace function public.etapa_sugerida(p_pid uuid, p_data date) returns table (etapa text, encounter_id uuid)
language sql stable security definer set search_path = public as $$
  select c.etapa, c.encounter_id from public.calcular_etapa(p_pid, p_data) c where public.has_perm('view_clinical')
$$;
revoke execute on function public.etapa_sugerida(uuid, date) from public, anon;
grant execute on function public.etapa_sugerida(uuid, date) to authenticated;

-- Marca o encontro como feito na data da evolução. Consulta com matriz (Diabetes) guarda a data,
-- mas só fica "realizada" quando os itens obrigatórios da matriz são preenchidos.
create or replace function public.marcar_encontro(p_enc uuid, p_data date) returns boolean
language plpgsql security definer set search_path = public as $$
declare e public.encounters; quando timestamptz := (p_data + time '12:00') at time zone 'America/Fortaleza';
begin
  select * into e from public.encounters where id = p_enc for update;
  if e.status = 'realizado' or e.done_at is not null then return false; end if;
  if e.matriz is not null and cardinality(public.pendencias_consulta(p_enc)) > 0 then
    update public.encounters set done_at = quando where id = p_enc;
  else
    update public.encounters set status = 'realizado', done_at = quando where id = p_enc;
  end if;
  return true;
end $$;
revoke execute on function public.marcar_encontro(uuid, date) from public, anon, authenticated;

create or replace function public.vincular_evolucao() returns trigger
language plpgsql security definer set search_path = public as $$
declare m public.enrollments; e public.encounters; s record;
begin
  if tg_op = 'UPDATE' then
    -- encontro apagado (a chave estrangeira limpa o vínculo): volta a ficar sem etapa
    if new.encounter_id is null and old.encounter_id is not null and new.etapa = old.etapa then
      new.etapa := 'auto'; new.marcou := false; return new;
    end if;
    if new.encounter_id is not distinct from old.encounter_id and new.etapa = old.etapa and new.etapa <> 'auto' then return new; end if;
  end if;
  new.marcou := false;
  if new.kind <> 'evolucao' then new.etapa := 'fora'; new.encounter_id := null; return new; end if;

  if new.etapa = 'auto' then
    select * into s from public.calcular_etapa(new.patient_id, new.noted_at);
    new.etapa := s.etapa; new.encounter_id := s.encounter_id;
  end if;
  if new.etapa in ('auto', 'fora') then new.encounter_id := null; return new; end if;

  if new.etapa = 'extra' then
    m := public.matricula_atual(new.patient_id);
    if m.id is null then new.etapa := 'auto'; new.encounter_id := null; return new; end if;
    insert into public.encounters (enrollment_id, patient_id, number, kind, title, target_date, status, done_at, extra)
      values (m.id, new.patient_id, (select coalesce(max(number), 0) + 1 from public.encounters where enrollment_id = m.id), 'seguimento', 'Consulta extra',
              new.noted_at, 'realizado', (new.noted_at + time '12:00') at time zone 'America/Fortaleza', true)
      returning id into new.encounter_id;
    new.marcou := true;
    return new;
  end if;

  select * into e from public.encounters where id = new.encounter_id;
  if e.id is null or e.patient_id <> new.patient_id then raise exception 'Escolha a etapa do programa.'; end if;
  if e.status = 'cancelado' then raise exception 'Esta etapa foi cancelada. Escolha outra.'; end if;
  new.marcou := public.marcar_encontro(e.id, new.noted_at);
  return new;
end $$;
revoke execute on function public.vincular_evolucao() from public, anon, authenticated;
drop trigger if exists evolucao_etapa on public.clinical_notes;
create trigger evolucao_etapa before insert or update of etapa, encounter_id on public.clinical_notes
  for each row execute function public.vincular_evolucao();

-- Ao trocar a etapa (ou apagar a evolução), o encontro anterior volta ao que era, se foi esta evolução que o marcou.
create or replace function public.desvincular_evolucao() returns trigger
language plpgsql security definer set search_path = public as $$
declare outra uuid;
begin
  if not old.marcou or old.encounter_id is null then return null; end if;
  if tg_op = 'UPDATE' and new.encounter_id is not distinct from old.encounter_id then return null; end if;
  select id into outra from public.clinical_notes where encounter_id = old.encounter_id and id <> old.id order by created_at limit 1;
  if outra is not null then
    update public.clinical_notes set marcou = true where id = outra;
  else
    delete from public.encounters where id = old.encounter_id and extra;
    update public.encounters set done_at = null,
      status = (case when scheduled_at is not null then 'agendado' else 'previsto' end)::public.status_encontro
    where id = old.encounter_id;
  end if;
  return null;
end $$;
revoke execute on function public.desvincular_evolucao() from public, anon, authenticated;
drop trigger if exists evolucao_etapa_desfaz on public.clinical_notes;
create trigger evolucao_etapa_desfaz after delete or update of etapa, encounter_id on public.clinical_notes
  for each row execute function public.desvincular_evolucao();

-- Liga as evoluções ainda sem etapa. Começa pelas que coincidem melhor com a agenda.
create or replace function public.vincular_atendimentos(p_pid uuid) returns int
language plpgsql security definer set search_path = public as $$
declare m public.enrollments; n record; q int := 0;
begin
  m := public.matricula_atual(p_pid);
  if m.id is null then return 0; end if;
  for n in
    select c.id from public.clinical_notes c
    where c.patient_id = p_pid and c.kind = 'evolucao' and c.etapa = 'auto' and c.encounter_id is null
    order by (select min(abs(public.dia_encontro(e) - c.noted_at)) from public.encounters e
              where e.enrollment_id = m.id and e.kind <> 'parceiro' and e.status <> 'cancelado'), c.noted_at, c.created_at
  loop
    update public.clinical_notes set etapa = 'auto' where id = n.id;
    q := q + 1;
  end loop;
  return q;
end $$;
revoke execute on function public.vincular_atendimentos(uuid) from public, anon, authenticated;

-- Evolução escrita antes da matrícula: liga quando o programa começa. Adiado para o fim da transação,
-- depois que a agenda de encontros foi gerada.
create or replace function public.vincular_na_matricula() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'ativa' then perform public.vincular_atendimentos(new.patient_id); end if;
  return null;
end $$;
revoke execute on function public.vincular_na_matricula() from public, anon, authenticated;
drop trigger if exists enrollments_vincular on public.enrollments;
create constraint trigger enrollments_vincular after insert or update of status on public.enrollments
  deferrable initially deferred for each row execute function public.vincular_na_matricula();

-- Evoluções que já existem
do $$
declare p record;
begin
  update public.clinical_notes set etapa = 'fora' where kind <> 'evolucao';
  for p in select distinct patient_id from public.clinical_notes where kind = 'evolucao' loop
    perform public.vincular_atendimentos(p.patient_id);
  end loop;
end $$;
