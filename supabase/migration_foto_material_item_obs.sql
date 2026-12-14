-- ============================================================================
-- MIGRAÇÃO: FOTO DO MATERIAL/EPI E FOTO + OBSERVAÇÕES POR ITEM NAS NOTAS
-- ============================================================================
-- Instruções:
-- 1. Acesse o painel do Supabase -> SQL Editor -> New query
-- 2. Cole todo este código e clique em "Run"
-- 3. Confirme que aparece "Success. No rows returned" em verde
-- ============================================================================

-- 1. Foto padrão do catálogo em Materiais e EPIs
alter table public.materiais
  add column if not exists foto_url text;

alter table public.epis
  add column if not exists foto_url text;

-- 2. Foto e observação específica por item nas Notas de Saída (Materiais e EPIs)
alter table public.saida_itens
  add column if not exists observacao text,
  add column if not exists foto_url text;

alter table public.epi_saida_itens
  add column if not exists observacao text,
  add column if not exists foto_url text;

-- 3. Atualiza criar_nota_saida para salvar observacao e foto_url por item
create or replace function public.criar_nota_saida(
  p_funcionario_id uuid,
  p_itens jsonb,
  p_observacao text default null,
  p_data_saida timestamptz default now()
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_saida_id uuid;
  v_obs text := nullif(trim(coalesce(p_observacao, '')), '');
  v_data timestamptz := coalesce(p_data_saida, now());
  v_item record;
  v_check record;
  v_material public.materiais;
  v_ordem integer := 0;
begin
  v_user_id := auth.uid();
  if v_user_id is null then raise exception 'Usuário não autenticado.'; end if;
  if p_funcionario_id is null then raise exception 'Selecione o colaborador responsável pela retirada.'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Adicione pelo menos um item na nota de saída.';
  end if;

  for v_item in
    select (elem ->> 'material_id')::uuid as material_id, (elem ->> 'quantidade')::numeric(12, 2) as quantidade
    from jsonb_array_elements(p_itens) as elem
  loop
    if v_item.material_id is null then raise exception 'Selecione o material em todos os itens.'; end if;
    if v_item.quantidade is null or v_item.quantidade <= 0 then raise exception 'Todas as quantidades devem ser maiores que zero.'; end if;
  end loop;

  for v_check in
    select (elem ->> 'material_id')::uuid as material_id, sum((elem ->> 'quantidade')::numeric(12, 2)) as total_qtd
    from jsonb_array_elements(p_itens) as elem
    group by 1 order by 1
  loop
    select * into v_material from public.materiais where id = v_check.material_id for update;
    if not found then raise exception 'Um dos materiais selecionados não foi encontrado.'; end if;
    if v_material.quantidade_atual < v_check.total_qtd then
      raise exception 'Estoque insuficiente para "%". Solicitado: % %, disponível: % %.',
        v_material.nome, v_check.total_qtd, v_material.unidade, v_material.quantidade_atual, v_material.unidade;
    end if;
    update public.materiais set quantidade_atual = quantidade_atual - v_check.total_qtd where id = v_check.material_id;
  end loop;

  insert into public.saidas (funcionario_id, observacao, registrado_por, data_saida)
  values (p_funcionario_id, v_obs, v_user_id, v_data)
  returning id into v_saida_id;

  for v_item in
    select
      (elem ->> 'material_id')::uuid as material_id,
      (elem ->> 'quantidade')::numeric(12, 2) as quantidade,
      nullif(trim(coalesce(elem ->> 'observacao', '')), '') as observacao,
      nullif(trim(coalesce(elem ->> 'foto_url', '')), '') as foto_url
    from jsonb_array_elements(p_itens) as elem
  loop
    insert into public.saida_itens (saida_id, material_id, quantidade, quantidade_devolvida, observacao, foto_url, ordem)
    values (v_saida_id, v_item.material_id, v_item.quantidade, 0, v_item.observacao, v_item.foto_url, v_ordem);
    v_ordem := v_ordem + 1;
  end loop;

  return v_saida_id;
end;
$$;

-- 4. Atualiza atualizar_nota_saida para preservar devoluções no cálculo de estoque e salvar foto/obs por item
create or replace function public.atualizar_nota_saida(
  p_saida_id uuid,
  p_funcionario_id uuid,
  p_itens jsonb,
  p_observacao text default null,
  p_data_saida timestamptz default now()
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_saida public.saidas;
  v_obs text := nullif(trim(coalesce(p_observacao, '')), '');
  v_data timestamptz := coalesce(p_data_saida, now());
  v_item record;
  v_diff record;
  v_material public.materiais;
  v_ordem integer := 0;
begin
  v_user_id := auth.uid();
  if v_user_id is null then raise exception 'Usuário não autenticado.'; end if;
  if p_funcionario_id is null then raise exception 'Selecione o colaborador responsável pela retirada.'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'A nota de saída deve conter pelo menos um item.';
  end if;

  select * into v_saida from public.saidas where id = p_saida_id for update;
  if not found then raise exception 'Nota de saída não encontrada.'; end if;

  for v_item in
    select (elem ->> 'material_id')::uuid as material_id, (elem ->> 'quantidade')::numeric(12, 2) as quantidade
    from jsonb_array_elements(p_itens) as elem
  loop
    if v_item.material_id is null then raise exception 'Selecione o material em todos os itens.'; end if;
    if v_item.quantidade is null or v_item.quantidade <= 0 then raise exception 'Todas as quantidades devem ser maiores que zero.'; end if;
  end loop;

  for v_diff in
    with antigo as (
      select material_id, sum(greatest(0, quantidade - coalesce(quantidade_devolvida, 0))) as qtd
      from public.saida_itens
      where saida_id = p_saida_id
      group by material_id
    ),
    novo as (
      select (elem ->> 'material_id')::uuid as material_id, sum((elem ->> 'quantidade')::numeric(12, 2)) as qtd
      from jsonb_array_elements(p_itens) as elem
      group by 1
    )
    select coalesce(n.material_id, a.material_id) as material_id, coalesce(n.qtd, 0) - coalesce(a.qtd, 0) as delta_saida
    from antigo a
    full outer join novo n on n.material_id = a.material_id
    order by 1
  loop
    if v_diff.delta_saida <> 0 then
      select * into v_material from public.materiais where id = v_diff.material_id for update;
      if not found then raise exception 'Um dos materiais selecionados não foi encontrado.'; end if;
      if v_diff.delta_saida > 0 and v_material.quantidade_atual < v_diff.delta_saida then
        raise exception 'Estoque insuficiente para "%". Faltam % % (disponível: % %).',
          v_material.nome, (v_diff.delta_saida - v_material.quantidade_atual), v_material.unidade, v_material.quantidade_atual, v_material.unidade;
      end if;
      update public.materiais set quantidade_atual = quantidade_atual - v_diff.delta_saida where id = v_diff.material_id;
    end if;
  end loop;

  update public.saidas
  set
    funcionario_id = p_funcionario_id,
    observacao = v_obs,
    data_saida = v_data,
    devolucao_registrada_em = null,
    devolucao_observacao = null
  where id = p_saida_id;

  delete from public.saida_itens where saida_id = p_saida_id;

  for v_item in
    select
      (elem ->> 'material_id')::uuid as material_id,
      (elem ->> 'quantidade')::numeric(12, 2) as quantidade,
      nullif(trim(coalesce(elem ->> 'observacao', '')), '') as observacao,
      nullif(trim(coalesce(elem ->> 'foto_url', '')), '') as foto_url
    from jsonb_array_elements(p_itens) as elem
  loop
    insert into public.saida_itens (saida_id, material_id, quantidade, quantidade_devolvida, observacao, foto_url, ordem)
    values (p_saida_id, v_item.material_id, v_item.quantidade, 0, v_item.observacao, v_item.foto_url, v_ordem);
    v_ordem := v_ordem + 1;
  end loop;

  return p_saida_id;
end;
$$;

-- 5. Atualiza criar_nota_saida_epi para salvar observacao e foto_url por item
create or replace function public.criar_nota_saida_epi(
  p_funcionario_id uuid,
  p_itens jsonb,
  p_kit_id uuid default null,
  p_kit_nome text default null,
  p_observacao text default null,
  p_data_saida timestamptz default now()
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_saida_id uuid;
  v_obs text := nullif(trim(coalesce(p_observacao, '')), '');
  v_kit_nome text := nullif(trim(coalesce(p_kit_nome, '')), '');
  v_data timestamptz := coalesce(p_data_saida, now());
  v_item record;
  v_check record;
  v_epi public.epis;
  v_ordem integer := 0;
begin
  v_user_id := auth.uid();
  if v_user_id is null or not public.can_access_epi() then
    raise exception 'Sem permissão para registrar saídas de EPI.';
  end if;

  if p_funcionario_id is null then
    raise exception 'Selecione o colaborador que recebeu os EPIs.';
  end if;

  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Adicione pelo menos um EPI na saída.';
  end if;

  for v_item in
    select (elem ->> 'epi_id')::uuid as epi_id, (elem ->> 'quantidade')::numeric(12, 2) as quantidade
    from jsonb_array_elements(p_itens) as elem
  loop
    if v_item.epi_id is null then raise exception 'Selecione o EPI em todos os itens.'; end if;
    if v_item.quantidade is null or v_item.quantidade <= 0 then raise exception 'Todas as quantidades devem ser maiores que zero.'; end if;
  end loop;

  for v_check in
    select (elem ->> 'epi_id')::uuid as epi_id, sum((elem ->> 'quantidade')::numeric(12, 2)) as total_qtd
    from jsonb_array_elements(p_itens) as elem
    group by 1 order by 1
  loop
    select * into v_epi from public.epis where id = v_check.epi_id for update;
    if not found then raise exception 'Um dos EPIs selecionados não foi encontrado.'; end if;
    if v_epi.quantidade_atual < v_check.total_qtd then
      raise exception 'Estoque de EPI insuficiente para "%". Solicitado: % %, disponível: % %.',
        v_epi.nome, v_check.total_qtd, v_epi.unidade, v_epi.quantidade_atual, v_epi.unidade;
    end if;
    update public.epis set quantidade_atual = quantidade_atual - v_check.total_qtd where id = v_check.epi_id;
  end loop;

  insert into public.epi_saidas (funcionario_id, kit_id, kit_nome, observacao, registrado_por, data_saida)
  values (p_funcionario_id, p_kit_id, v_kit_nome, v_obs, v_user_id, v_data)
  returning id into v_saida_id;

  for v_item in
    select
      (elem ->> 'epi_id')::uuid as epi_id,
      (elem ->> 'quantidade')::numeric(12, 2) as quantidade,
      nullif(trim(coalesce(elem ->> 'observacao', '')), '') as observacao,
      nullif(trim(coalesce(elem ->> 'foto_url', '')), '') as foto_url
    from jsonb_array_elements(p_itens) as elem
  loop
    insert into public.epi_saida_itens (epi_saida_id, epi_id, quantidade, observacao, foto_url, ordem)
    values (v_saida_id, v_item.epi_id, v_item.quantidade, v_item.observacao, v_item.foto_url, v_ordem);
    v_ordem := v_ordem + 1;
  end loop;

  return v_saida_id;
end;
$$;

-- 6. Atualiza atualizar_nota_saida_epi para salvar observacao e foto_url por item
create or replace function public.atualizar_nota_saida_epi(
  p_epi_saida_id uuid,
  p_funcionario_id uuid,
  p_itens jsonb,
  p_observacao text default null,
  p_data_saida timestamptz default now()
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_saida public.epi_saidas;
  v_obs text := nullif(trim(coalesce(p_observacao, '')), '');
  v_data timestamptz := coalesce(p_data_saida, now());
  v_item record;
  v_diff record;
  v_epi public.epis;
  v_ordem integer := 0;
begin
  v_user_id := auth.uid();
  if v_user_id is null or not public.can_access_epi() then
    raise exception 'Sem permissão para editar saídas de EPI.';
  end if;

  if p_funcionario_id is null then raise exception 'Selecione o colaborador.'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'A nota de EPI deve conter pelo menos um item.';
  end if;

  select * into v_saida from public.epi_saidas where id = p_epi_saida_id for update;
  if not found then raise exception 'Nota de saída de EPI não encontrada.'; end if;

  for v_item in
    select (elem ->> 'epi_id')::uuid as epi_id, (elem ->> 'quantidade')::numeric(12, 2) as quantidade
    from jsonb_array_elements(p_itens) as elem
  loop
    if v_item.epi_id is null then raise exception 'Selecione o EPI em todos os itens.'; end if;
    if v_item.quantidade is null or v_item.quantidade <= 0 then raise exception 'Todas as quantidades devem ser maiores que zero.'; end if;
  end loop;

  for v_diff in
    with antigo as (
      select epi_id, sum(quantidade) as qtd from public.epi_saida_itens where epi_saida_id = p_epi_saida_id group by epi_id
    ),
    novo as (
      select (elem ->> 'epi_id')::uuid as epi_id, sum((elem ->> 'quantidade')::numeric(12, 2)) as qtd
      from jsonb_array_elements(p_itens) as elem group by 1
    )
    select coalesce(n.epi_id, a.epi_id) as epi_id, coalesce(n.qtd, 0) - coalesce(a.qtd, 0) as delta_saida
    from antigo a full outer join novo n on n.epi_id = a.epi_id order by 1
  loop
    if v_diff.delta_saida <> 0 then
      select * into v_epi from public.epis where id = v_diff.epi_id for update;
      if not found then raise exception 'Um dos EPIs selecionados não foi encontrado.'; end if;
      if v_diff.delta_saida > 0 and v_epi.quantidade_atual < v_diff.delta_saida then
        raise exception 'Estoque de EPI insuficiente para "%". Faltam % % (disponível: % %).',
          v_epi.nome, (v_diff.delta_saida - v_epi.quantidade_atual), v_epi.unidade, v_epi.quantidade_atual, v_epi.unidade;
      end if;
      update public.epis set quantidade_atual = quantidade_atual - v_diff.delta_saida where id = v_diff.epi_id;
    end if;
  end loop;

  update public.epi_saidas
  set funcionario_id = p_funcionario_id, observacao = v_obs, data_saida = v_data
  where id = p_epi_saida_id;

  delete from public.epi_saida_itens where epi_saida_id = p_epi_saida_id;

  for v_item in
    select
      (elem ->> 'epi_id')::uuid as epi_id,
      (elem ->> 'quantidade')::numeric(12, 2) as quantidade,
      nullif(trim(coalesce(elem ->> 'observacao', '')), '') as observacao,
      nullif(trim(coalesce(elem ->> 'foto_url', '')), '') as foto_url
    from jsonb_array_elements(p_itens) as elem
  loop
    insert into public.epi_saida_itens (epi_saida_id, epi_id, quantidade, observacao, foto_url, ordem)
    values (p_epi_saida_id, v_item.epi_id, v_item.quantidade, v_item.observacao, v_item.foto_url, v_ordem);
    v_ordem := v_ordem + 1;
  end loop;

  return p_epi_saida_id;
end;
$$;

grant execute on function public.criar_nota_saida(uuid, jsonb, text, timestamptz) to authenticated;
grant execute on function public.atualizar_nota_saida(uuid, uuid, jsonb, text, timestamptz) to authenticated;
grant execute on function public.criar_nota_saida_epi(uuid, jsonb, uuid, text, text, timestamptz) to authenticated;
grant execute on function public.atualizar_nota_saida_epi(uuid, uuid, jsonb, text, timestamptz) to authenticated;
