-- Programa Diabetes, Etapa 1: programa e planos, agenda D0 a M12, perfil do diabetes,
-- classe nas medicações, exames novos e matriz de campos obrigatórios por consulta.
-- Base: "Plano de acompanhamento em diabetes: especificação para TI" (Dra. Bartira, 11/12/2026).

-- 1. Programa e planos ------------------------------------------------------------------
insert into public.program_lines (slug, name, description, sort, modules) values
  ('diabetes', 'Diabetes', 'Adultos com diabetes tipo 1 ou tipo 2, para iniciar ou ajustar o tratamento e acompanhar o controle', 3,
   '{"menopausa": false, "checkin": false, "calculos": ["prevent","fib4","ckd","preensao"], "questionarios_ocultos": ["menod","brainfog"],
     "tema": "diabetes", "matriz": true, "fases": {"ativa": "Ajuste", "manutencao": "Seguimento"}}');

-- consultas: lista explícita. dias ou meses desde o início; janela em dias; matriz = coluna da matriz de parâmetros.
-- No Plano Ajuste, o fechamento do mês 4 segue a coluna M3. Na manutenção, a semestral segue M6 e a anual, M12.
-- Check-ins: semanais até o fim da fase de ajuste (active_months), quinzenais por quinzenal_meses e mensais depois.
insert into public.programs (slug, name, duration_months, encounters, price_cents, line_id, active_months, sort, description, schedule)
select v.slug, v.name, v.dur, v.enc, 0, l.id, v.ativa, v.sort, v.descr, v.sched::jsonb
from public.program_lines l, (values
  ('diabetes-ajuste', 'Plano Ajuste', 4, 4, 4, 1, 'Iniciar ou mudar o tratamento: entrada, revisões no dia 15 e no dia 30, fechamento no mês 4',
   '{"consultas":[{"dias":0,"titulo":"Consulta de entrada","tipo":"inicial","matriz":"D0"},
                  {"dias":15,"janela":3,"titulo":"Revisão 1","tipo":"seguimento","matriz":"D15"},
                  {"dias":30,"janela":5,"titulo":"Revisão 2","tipo":"seguimento","matriz":"D30"},
                  {"meses":4,"titulo":"Fechamento do Plano Ajuste","tipo":"final","matriz":"M3"}],
     "quinzenal_meses":0}'),
  ('diabetes-anual', 'Plano Anual', 12, 7, 3, 2, 'Ajuste nos primeiros 30 dias e consultas trimestrais até o mês 12',
   '{"consultas":[{"dias":0,"titulo":"Consulta de entrada","tipo":"inicial","matriz":"D0"},
                  {"dias":15,"janela":3,"titulo":"Revisão 1","tipo":"seguimento","matriz":"D15"},
                  {"dias":30,"janela":5,"titulo":"Revisão 2","tipo":"seguimento","matriz":"D30"},
                  {"meses":3,"titulo":"Reavaliação de 3 meses","tipo":"reavaliacao","matriz":"M3"},
                  {"meses":6,"titulo":"Reavaliação de 6 meses","tipo":"reavaliacao","matriz":"M6"},
                  {"meses":9,"titulo":"Reavaliação de 9 meses","tipo":"seguimento","matriz":"M9"},
                  {"meses":12,"titulo":"Fechamento anual","tipo":"final","matriz":"M12"}],
     "quinzenal_meses":3}'),
  ('diabetes-manutencao', 'Manutenção anual', 12, 2, 0, 3, 'Depois de 12 meses, para quem está controlado: consulta semestral e pacote completo uma vez por ano',
   '{"consultas":[{"meses":6,"titulo":"Consulta semestral","tipo":"seguimento","matriz":"M6"},
                  {"meses":12,"titulo":"Consulta anual","tipo":"final","matriz":"M12"}],
     "quinzenal_meses":0}')
) as v(slug, name, dur, enc, ativa, sort, descr, sched)
where l.slug = 'diabetes';

create or replace function public.e_diabetes(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.enrollments e join public.programs p on p.id = e.program_id join public.program_lines l on l.id = p.line_id
                 where e.patient_id = pid and l.slug = 'diabetes' and e.status in ('rascunho', 'aguardando', 'ativa', 'pausada'))
$$;

-- 2. Consultas com coluna da matriz e janela ---------------------------------------------
alter table public.encounters
  add column if not exists matriz text check (matriz in ('D0','D15','D30','M3','M6','M9','M12')),
  add column if not exists janela_dias int;

create or replace function public.planejar_trilha(p_eid uuid, p_desde date) returns void
language plpgsql security definer set search_path = public as $$
declare
  e record; prog record; s jsonb; loc public.local_atendimento; c jsonb;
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

  if s ? 'consultas' then
    -- Lista explícita (Diabetes). Não repete coluna da matriz já agendada ou realizada nesta matrícula.
    for c in select * from jsonb_array_elements(s -> 'consultas') loop
      d := case when c ? 'meses' then (e.start_date + make_interval(months => (c ->> 'meses')::int))::date
                else e.start_date + coalesce((c ->> 'dias')::int, 0) end;
      if d >= p_desde and d <= e.end_date
         and not exists (select 1 from public.encounters x where x.enrollment_id = p_eid and x.matriz = c ->> 'matriz' and x.status <> 'cancelado') then
        n := n + 1;
        insert into public.encounters (enrollment_id, patient_id, number, kind, title, target_date, location, matriz, janela_dias)
        values (p_eid, e.patient_id, n, (c ->> 'tipo')::public.tipo_encontro, c ->> 'titulo', d, loc, c ->> 'matriz', (c ->> 'janela')::int);
      end if;
    end loop;
  else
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
  end if;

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
revoke execute on function public.planejar_trilha(uuid, date) from anon, authenticated, public;

-- 3. Perfil do diabetes (cada mudança é uma linha nova; o perfil atual é a última) --------
create table public.diabetes_profiles (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  tipo text not null check (tipo in ('dm1', 'dm2', 'outro')),
  ano_diagnostico int check (ano_diagnostico between 1920 and 2100),
  perfil text not null check (perfil in ('S', 'C')),
  sensor_modelo text,
  esquema text not null check (esquema in ('basal_bolus', 'basal', 'secretagogo', 'sem_hipoglicemiante')),
  categoria_risco text check (categoria_risco in ('baixo', 'intermediario', 'alto', 'muito_alto')),
  meta_flexivel boolean not null default false,
  contagem_carboidratos boolean not null default false,
  relacao_ic text,
  fator_sensibilidade text,
  motivo text,
  author uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index on public.diabetes_profiles (patient_id, created_at desc);
alter table public.diabetes_profiles enable row level security;
create policy dp_select on public.diabetes_profiles for select to authenticated using (public.can_see_patient(patient_id));
create policy dp_insert on public.diabetes_profiles for insert to authenticated with check (public.has_perm('view_clinical'));

-- 4. Medicações com classe e histórico de ajuste --------------------------------------------
alter table public.conducts
  add column if not exists drug_class text check (drug_class in (
    'metformina','sulfonilureia','glinida','isglt2','idpp4','glp1','tirzepatida','pioglitazona','acarbose',
    'insulina_basal','insulina_prandial','insulina_premisturada','bomba_insulina','estatina','anti_hipertensivo','antiagregante','outra')),
  add column if not exists replaces uuid references public.conducts(id),
  add column if not exists change_reason text;

-- Ajuste de dose ou horário: encerra a linha atual e abre outra ligada a ela, com o motivo.
create or replace function public.ajustar_conduta(p_id uuid, p_detalhe text, p_motivo text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c record; hoje date := (now() at time zone 'America/Fortaleza')::date; novo uuid;
begin
  if not public.has_perm('view_clinical') then raise exception 'sem permissão'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'informe o motivo'; end if;
  select * into c from public.conducts where id = p_id and active for update;
  if not found then raise exception 'conduta não encontrada ou já encerrada'; end if;
  update public.conducts set active = false, ended_at = hoje where id = p_id;
  insert into public.conducts (patient_id, kind, title, detail, drug_class, prescription_id, replaces, change_reason, created_by, started_at)
  values (c.patient_id, c.kind, c.title, nullif(trim(p_detalhe), ''), c.drug_class, c.prescription_id, c.id, trim(p_motivo), auth.uid(), hoje)
  returning id into novo;
  return novo;
end $$;
revoke execute on function public.ajustar_conduta(uuid, text, text) from anon, public;
grant execute on function public.ajustar_conduta(uuid, text, text) to authenticated;

-- 5. Exames e medidas novos -----------------------------------------------------------------
insert into public.indicator_catalog (code, name, unit, grp, kind, core, sort, bands) values
  ('ntprobnp', 'NT-proBNP', 'pg/mL', 'cardiovascular', 'exame', false, 74, '[{"max": 125, "level": "normal"}, {"max": null, "level": "atencao"}]'),
  ('potassio', 'Potássio', 'mEq/L', 'rins', 'exame', false, 62,
   '[{"max": 3.5, "level": "atencao"}, {"max": 5.0, "level": "normal"}, {"max": 5.5, "level": "atencao"}, {"max": null, "level": "ruim"}]'),
  ('anti_tpo', 'Anti-TPO', 'UI/mL', 'metabolismo', 'exame', false, 44, '[]'),
  ('antitransglutaminase', 'Antitransglutaminase IgA', 'U/mL', 'outros', 'exame', false, 110, '[]'),
  ('peptideo_c', 'Peptídeo C', 'ng/mL', 'metabolismo', 'exame', false, 36, '[]'),
  ('anti_gad', 'Anti-GAD', 'U/mL', 'metabolismo', 'exame', false, 37, '[]')
on conflict (code) do nothing;

alter table public.bioimpedance add column if not exists phase_angle numeric;

-- 6. Matriz de parâmetros por consulta ---------------------------------------------------------
-- colunas: "obr" = obrigatório, "ind" = se indicado pela médica; coluna ausente = não se aplica.
-- regra: ajusta o nível conforme o paciente (ver itens_da_consulta). indicadores: o que o painel procura para sugerir "feito".
create table public.matriz_itens (
  codigo text primary key,
  grupo text not null,
  rotulo text not null,
  ordem int not null,
  colunas jsonb not null,
  regra text,
  indicadores text[] not null default '{}',
  nota text
);
alter table public.matriz_itens enable row level security;
create policy mi_select on public.matriz_itens for select to authenticated using (public.my_role() <> 'paciente');
create policy mi_write on public.matriz_itens for all to authenticated using (public.is_medica()) with check (public.is_medica());

insert into public.matriz_itens (codigo, grupo, rotulo, ordem, colunas, regra, indicadores, nota) values
  ('peso', 'clinico', 'Peso, IMC e circunferência abdominal', 10, '{"D0":"obr","D15":"obr","D30":"obr","M3":"obr","M6":"obr","M9":"obr","M12":"obr"}', null, '{peso,cintura}', null),
  ('altura', 'clinico', 'Altura', 20, '{"D0":"obr","M12":"obr"}', null, '{altura}', null),
  ('pa_fc', 'clinico', 'Pressão arterial e frequência cardíaca', 30, '{"D0":"obr","D15":"obr","D30":"obr","M3":"obr","M6":"obr","M9":"obr","M12":"obr"}', null, '{pas,pad,fc}', 'Rastrear hipotensão postural (neuropatia autonômica).'),
  ('bioimpedancia', 'clinico', 'Bioimpedância: % de gordura, massa muscular esquelética, ângulo de fase', 40, '{"D0":"obr","M3":"obr","M6":"obr","M9":"ind","M12":"obr"}', null, '{bio}', 'A variação de massa muscular em relação à consulta anterior é calculada.'),
  ('preensao', 'clinico', 'Força de preensão palmar (melhor de 3 tentativas)', 50, '{"D0":"obr","M3":"ind","M6":"obr","M9":"ind","M12":"obr"}', 'forca_m3', '{preensao}', 'Baixa: < 27 kg em homens e < 16 kg em mulheres. No M3 é obrigatória com GLP-1 ou tirzepatida, ou perda de mais de 5% do peso.'),
  ('sarcf', 'clinico', 'Rastreio de sarcopenia (SARC-F)', 60, '{"D0":"obr","M12":"obr"}', 'encerramento', '{}', null),

  ('glicemias', 'glicemico', 'Relatório do sensor (perfil S) ou glicemias capilares (perfil C)', 110, '{"D0":"obr","D15":"obr","D30":"obr","M3":"obr","M6":"obr","M9":"obr","M12":"obr"}', null, '{}', null),
  ('hipoglicemias', 'glicemico', 'Hipoglicemias desde a última consulta (nível 1, 2 e 3)', 120, '{"D0":"obr","D15":"obr","D30":"obr","M3":"obr","M6":"obr","M9":"obr","M12":"obr"}', null, '{}', null),
  ('hba1c', 'glicemico', 'HbA1c', 130, '{"D0":"obr","M3":"obr","M6":"obr","M9":"obr","M12":"obr"}', null, '{hba1c}', null),
  ('glicemia_jejum', 'glicemico', 'Glicemia de jejum', 140, '{"D0":"obr","M3":"obr","M6":"obr","M9":"obr","M12":"obr"}', null, '{glicose}', null),
  ('medicacoes', 'glicemico', 'Medicações em uso, adesão e efeitos adversos', 150, '{"D0":"obr","D15":"obr","D30":"obr","M3":"obr","M6":"obr","M9":"obr","M12":"obr"}', null, '{}', null),
  ('tecnica_insulina', 'glicemico', 'Técnica de insulina, rodízio e lipo-hipertrofia', 160, '{"D0":"obr","D15":"obr","M6":"obr","M12":"obr"}', 'insulina', '{}', 'Só para quem usa insulina.'),

  ('lipidico', 'laboratorio', 'Perfil lipídico (CT, HDL, LDL, TG, não-HDL)', 210, '{"D0":"obr","M3":"ind","M6":"ind","M12":"obr"}', null, '{ct,hdl,ldl,tg}', null),
  ('lpa', 'laboratorio', 'Lipoproteína(a), uma vez na vida', 220, '{"D0":"obr"}', 'lpa_uma_vez', '{lpa}', null),
  ('ntprobnp', 'laboratorio', 'NT-proBNP (rastreio de insuficiência cardíaca)', 230, '{"D0":"obr","M12":"obr"}', null, '{ntprobnp}', null),
  ('creatinina', 'laboratorio', 'Creatinina com TFG (CKD-EPI 2021)', 240, '{"D0":"obr","M6":"ind","M12":"obr"}', null, '{creatinina}', null),
  ('rac', 'laboratorio', 'Relação albumina/creatinina em amostra isolada', 250, '{"D0":"obr","M6":"ind","M12":"obr"}', 'dm1_5anos', '{rac}', 'No tipo 1, a partir de 5 anos do diagnóstico.'),
  ('potassio', 'laboratorio', 'Potássio', 260, '{"D0":"obr","M3":"ind","M6":"ind","M12":"obr"}', null, '{potassio}', null),
  ('hepatico', 'laboratorio', 'TGO, TGP e GGT', 270, '{"D0":"obr","M12":"obr"}', null, '{tgo,tgp,ggt}', null),
  ('hemograma', 'laboratorio', 'Hemograma com plaquetas', 280, '{"D0":"obr","M12":"obr"}', null, '{hemoglobina,plaquetas}', null),
  ('b12', 'laboratorio', 'Vitamina B12 (em uso de metformina)', 290, '{"D0":"obr","M12":"obr"}', 'metformina', '{b12}', null),
  ('tsh', 'laboratorio', 'TSH (anual no tipo 1, com anti-TPO)', 300, '{"D0":"obr","M12":"ind"}', 'tsh_dm1', '{tsh}', null),
  ('urina1', 'laboratorio', 'Urina tipo 1', 310, '{"D0":"obr","M12":"obr"}', null, '{}', null),
  ('vitd_urico', 'laboratorio', '25-OH vitamina D e ácido úrico', 320, '{"D0":"ind","M12":"ind"}', null, '{vitd,acido_urico}', null),
  ('peptideo', 'laboratorio', 'Peptídeo C e anticorpos (anti-GAD), se dúvida sobre o tipo', 330, '{"D0":"ind"}', null, '{peptideo_c,anti_gad}', null),

  ('pes', 'complicacoes', 'Exame dos pés completo', 410, '{"D0":"obr","M6":"ind","M12":"obr"}', null, '{}', 'A frequência aumenta conforme a categoria de risco dos pés.'),
  ('mnsi', 'complicacoes', 'MNSI: questionário (paciente) e exame (médica)', 420, '{"D0":"obr","M12":"obr"}', null, '{}', null),
  ('dap', 'complicacoes', 'Doença arterial periférica: pulsos, claudicação, ITB', 430, '{"D0":"obr","M12":"obr"}', null, '{}', 'ITB se pulsos alterados, sintomas ou idade ≥ 50 anos.'),
  ('retina', 'complicacoes', 'Fundo de olho ou retinografia', 440, '{"D0":"obr","M12":"obr"}', 'dm1_5anos', '{}', 'A cada 2 anos se 2 exames seguidos normais e bom controle. No tipo 1, a partir de 5 anos do diagnóstico.'),
  ('ecg', 'complicacoes', 'Eletrocardiograma', 450, '{"D0":"obr","M12":"ind"}', null, '{}', null),
  ('densitometria', 'complicacoes', 'Densitometria óssea', 460, '{"D0":"ind","M12":"ind"}', null, '{}', 'Conforme risco de fratura.'),
  ('figado_imagem', 'complicacoes', 'Ultrassom ou elastografia hepática', 470, '{"D0":"ind","M12":"ind"}', null, '{}', 'Conforme FIB-4.'),
  ('vacinas', 'complicacoes', 'Vacinas: influenza, pneumococo, hepatite B, herpes-zóster, covid-19', 480, '{"D0":"obr","M12":"obr"}', null, '{}', null),
  ('saude_bucal', 'complicacoes', 'Saúde bucal (última ida ao dentista)', 490, '{"D0":"obr","M12":"obr"}', null, '{}', null),

  ('questionarios', 'questionarios', 'Questionários de início e fim: PAID-5, PHQ-9, GAD-7, MNSI A, Gold, STOP-Bang, IPAQ', 510, '{"D0":"obr"}', 'encerramento', '{}', 'Gold só para quem usa insulina ou sulfonilureia. STOP-Bang só na entrada.');

-- Registro do que foi feito em cada consulta
create table public.encounter_checks (
  encounter_id uuid not null references public.encounters(id) on delete cascade,
  codigo text not null references public.matriz_itens(codigo),
  situacao text not null check (situacao in ('feito', 'justificado')),
  justificativa text,
  author uuid references public.profiles(id) default auth.uid(),
  at timestamptz not null default now(),
  primary key (encounter_id, codigo),
  check (situacao = 'feito' or coalesce(trim(justificativa), '') <> '')
);
alter table public.encounter_checks enable row level security;
create policy ec_select on public.encounter_checks for select to authenticated
  using (public.has_perm('view_clinical') and exists (select 1 from public.encounters e where e.id = encounter_id and public.can_see_patient(e.patient_id)));

-- Itens da matriz de uma consulta, já ajustados ao paciente (uso interno; o painel chama itens_da_consulta)
create or replace function public.itens_matriz(p_enc uuid)
returns table (codigo text, grupo text, rotulo text, ordem int, nivel text, indicadores text[], nota text)
language plpgsql stable security definer set search_path = public as $$
declare
  enc record; pf record; col text;
  insulina boolean; metformina boolean; glp1 boolean; perda5 boolean := false; dm1 boolean; anos int; encerra boolean;
  p0 numeric; p1 numeric; it record; nv text;
begin
  select x.*, m.start_date into enc from public.encounters x join public.enrollments m on m.id = x.enrollment_id where x.id = p_enc;
  if not found or enc.matriz is null then return; end if;
  col := enc.matriz;
  encerra := enc.kind = 'final';
  select * into pf from public.diabetes_profiles where patient_id = enc.patient_id order by created_at desc limit 1;
  dm1 := coalesce(pf.tipo = 'dm1', false);
  anos := case when pf.ano_diagnostico is null then null else extract(year from enc.target_date)::int - pf.ano_diagnostico end;
  select bool_or(drug_class in ('insulina_basal','insulina_prandial','insulina_premisturada','bomba_insulina')),
         bool_or(drug_class = 'metformina'), bool_or(drug_class in ('glp1','tirzepatida'))
    into insulina, metformina, glp1
  from public.conducts where patient_id = enc.patient_id and kind = 'medicacao' and active;
  -- perda de peso: primeiro peso desde 30 dias antes do início contra o último até a consulta
  select value into p0 from public.measurements where patient_id = enc.patient_id and code = 'peso' and measured_at >= enc.start_date - 30 order by measured_at, created_at limit 1;
  select value into p1 from public.measurements where patient_id = enc.patient_id and code = 'peso' and measured_at <= greatest(enc.target_date, current_date) order by measured_at desc, created_at desc limit 1;
  if p0 > 0 and p1 is not null then perda5 := p1 <= p0 * 0.95; end if;

  for it in select * from public.matriz_itens order by ordem loop
    nv := it.colunas ->> col;
    if it.regra = 'encerramento' and encerra then nv := 'obr'; end if;
    if it.regra = 'insulina' and not coalesce(insulina, false) then nv := null; end if;
    if it.regra = 'metformina' and not coalesce(metformina, false) then nv := null; end if;
    if it.regra = 'forca_m3' and col = 'M3' and (coalesce(glp1, false) or perda5) then nv := 'obr'; end if;
    if it.regra = 'tsh_dm1' and col = 'M12' and dm1 then nv := 'obr'; end if;
    if it.regra = 'dm1_5anos' and dm1 and coalesce(anos, 0) < 5 and nv = 'obr' then nv := 'ind'; end if;
    if it.regra = 'lpa_uma_vez' and exists (select 1 from public.measurements where patient_id = enc.patient_id and code = 'lpa' and measured_at < enc.target_date - 60) then nv := null; end if;
    if nv is not null then
      codigo := it.codigo; grupo := it.grupo; rotulo := it.rotulo; ordem := it.ordem; nivel := nv; indicadores := it.indicadores; nota := it.nota;
      return next;
    end if;
  end loop;
end $$;
revoke execute on function public.itens_matriz(uuid) from anon, authenticated, public;

create or replace function public.itens_da_consulta(p_enc uuid)
returns table (codigo text, grupo text, rotulo text, ordem int, nivel text, indicadores text[], nota text)
language sql stable security definer set search_path = public as $$
  select * from public.itens_matriz(p_enc) where public.has_perm('view_clinical')
$$;
revoke execute on function public.itens_da_consulta(uuid) from anon, public;
grant execute on function public.itens_da_consulta(uuid) to authenticated;

-- Obrigatórios ainda sem registro
create or replace function public.pendencias_consulta(p_enc uuid) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(i.rotulo order by i.ordem), '{}')
  from public.itens_matriz(p_enc) i
  where i.nivel = 'obr' and not exists (select 1 from public.encounter_checks c where c.encounter_id = p_enc and c.codigo = i.codigo)
$$;
revoke execute on function public.pendencias_consulta(uuid) from anon, public;
grant execute on function public.pendencias_consulta(uuid) to authenticated;

-- Salva a matriz da consulta e, se pedido, conclui. p_itens: [{"codigo","situacao","justificativa"}];
-- situacao nula apaga o registro do item.
create or replace function public.salvar_matriz(p_enc uuid, p_itens jsonb, p_concluir boolean default false) returns text[]
language plpgsql security definer set search_path = public as $$
declare enc record; it jsonb; pend text[];
begin
  if not public.has_perm('view_clinical') then raise exception 'sem permissão'; end if;
  select * into enc from public.encounters where id = p_enc for update;
  if not found or enc.matriz is null then raise exception 'consulta sem matriz'; end if;
  for it in select * from jsonb_array_elements(coalesce(p_itens, '[]')) loop
    if coalesce(it ->> 'situacao', '') = '' then
      delete from public.encounter_checks where encounter_id = p_enc and codigo = it ->> 'codigo';
    else
      if it ->> 'situacao' = 'justificado' and coalesce(trim(it ->> 'justificativa'), '') = '' then
        raise exception 'informe a justificativa de %', (select rotulo from public.matriz_itens where codigo = it ->> 'codigo');
      end if;
      insert into public.encounter_checks (encounter_id, codigo, situacao, justificativa)
      values (p_enc, it ->> 'codigo', it ->> 'situacao', nullif(trim(it ->> 'justificativa'), ''))
      on conflict (encounter_id, codigo) do update set situacao = excluded.situacao, justificativa = excluded.justificativa, author = auth.uid(), at = now();
    end if;
  end loop;
  pend := public.pendencias_consulta(p_enc);
  if p_concluir then
    if cardinality(pend) > 0 then raise exception 'Faltam itens obrigatórios: %', array_to_string(pend, '; '); end if;
    update public.encounters set status = 'realizado', done_at = coalesce(done_at, now()) where id = p_enc;
  end if;
  return pend;
end $$;
revoke execute on function public.salvar_matriz(uuid, jsonb, boolean) from anon, public;
grant execute on function public.salvar_matriz(uuid, jsonb, boolean) to authenticated;

-- Consulta com matriz só fica "realizada" com os obrigatórios preenchidos ou justificados, por qualquer caminho.
create or replace function public.conferir_matriz() returns trigger
language plpgsql security definer set search_path = public as $$
declare pend text[];
begin
  if new.matriz is not null and new.status = 'realizado' and old.status is distinct from 'realizado' then
    pend := public.pendencias_consulta(new.id);
    if cardinality(pend) > 0 then raise exception 'Faltam itens obrigatórios: %', array_to_string(pend, '; '); end if;
  end if;
  return new;
end $$;
create trigger encounters_matriz before update of status on public.encounters for each row execute function public.conferir_matriz();
revoke execute on function public.conferir_matriz() from anon, authenticated, public;
