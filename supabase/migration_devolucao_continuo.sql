-- ============================================================================
-- MIGRAÇÃO: DEVOLUÇÃO PARCIAL/TOTAL E ABA "CONTÍNUO" NAS NOTAS DE SAÍDA
-- ============================================================================
-- Instruções:
-- 1. Acesse o painel do Supabase -> SQL Editor -> New query
-- 2. Cole todo este código e clique em "Run"
-- 3. Confirme que aparece "Success. No rows returned" em verde
-- ============================================================================

-- 1. Novas colunas em public.saidas (Contínuo e metadados da Devolução)
alter table public.saidas
  add column if not exists continua boolean not null default false,
  add column if not exists continua_em timestamptz,
  add column if not exists devolucao_registrada_em timestamptz,
  add column if not exists devolucao_observacao text;

create index if not exists idx_saidas_continua_data
  on public.saidas (continua, data_saida desc);

-- 2. Quantidade devolvida por item em public.saida_itens
alter table public.saida_itens
  add column if not exists quantidade_devolvida numeric(12, 2) not null default 0 check (quantidade_devolvida >= 0);

-- 3. Nova RPC atômica para registrar devolução parcial ou total e repor o estoque
create or replace function public.registrar_devolucao_nota_saida(
  p_saida_id uuid,
  p_itens jsonb,
  p_observacao text default null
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
  v_entry record;
  v_item public.saida_itens;
  v_material public.materiais;
  v_nova_qtd numeric(12, 2);
  v_delta numeric(12, 2);
  v_tem_devolucao boolean := false;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Usuário não autenticado.';
  end if;

  select * into v_saida from public.saidas where id = p_saida_id for update;
  if not found then
    raise exception 'Nota de saída não encontrada.';
  end if;

  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Informe os itens para registrar a devolução.';
  end if;

  for v_entry in
    select
      (elem ->> 'item_id')::uuid as item_id,
      round(coalesce((elem ->> 'quantidade_devolvida')::numeric, 0), 2) as quantidade_devolvida
    from jsonb_array_elements(p_itens) as elem
  loop
    select * into v_item
    from public.saida_itens
    where id = v_entry.item_id and saida_id = p_saida_id
    for update;

    if not found then
      raise exception 'Item da nota não encontrado.';
    end if;

    v_nova_qtd := v_entry.quantidade_devolvida;
    if v_nova_qtd < 0 then
      raise exception 'A quantidade devolvida não pode ser negativa.';
    end if;
    if v_nova_qtd > v_item.quantidade then
      raise exception 'A quantidade devolvida (%) não pode ser maior que a quantidade de saída (%).',
        v_nova_qtd, v_item.quantidade;
    end if;

    v_delta := round((v_nova_qtd - coalesce(v_item.quantidade_devolvida, 0))::numeric, 2);

    if v_delta <> 0 then
      select * into v_material from public.materiais where id = v_item.material_id for update;
      if found then
        if v_delta < 0 and v_material.quantidade_atual < abs(v_delta) then
          raise exception 'Estoque insuficiente para reduzir a devolução de "%". Saldo atual: % %.',
            v_material.nome, v_material.quantidade_atual, v_material.unidade;
        end if;

        update public.materiais
        set quantidade_atual = quantidade_atual + v_delta
        where id = v_item.material_id;
      end if;
    end if;

    update public.saida_itens
    set quantidade_devolvida = v_nova_qtd
    where id = v_item.id;
  end loop;

  select exists (
    select 1 from public.saida_itens
    where saida_id = p_saida_id and coalesce(quantidade_devolvida, 0) > 0
  ) into v_tem_devolucao;

  update public.saidas
  set
    devolucao_registrada_em = case when v_tem_devolucao then now() else null end,
    devolucao_observacao = v_obs
  where id = p_saida_id;

  return p_saida_id;
end;
$$;

-- 4. Atualiza atualizar_nota_saida para respeitar quantidades já devolvidas no cálculo de estoque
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

  -- Considera o líquido que ainda estava fora do estoque (quantidade - quantidade_devolvida)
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
    select (elem ->> 'material_id')::uuid as material_id, (elem ->> 'quantidade')::numeric(12, 2) as quantidade
    from jsonb_array_elements(p_itens) as elem
  loop
    insert into public.saida_itens (saida_id, material_id, quantidade, quantidade_devolvida, ordem)
    values (p_saida_id, v_item.material_id, v_item.quantidade, 0, v_ordem);
    v_ordem := v_ordem + 1;
  end loop;

  return p_saida_id;
end;
$$;

-- 5. Atualiza apagar_nota_saida para estornar somente o saldo que ainda não havia sido devolvido
create or replace function public.apagar_nota_saida(p_saida_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_saida public.saidas;
  v_devolucao record;
begin
  if not public.is_admin() then
    raise exception 'Apenas o Admin do app pode apagar/estornar notas de saída.';
  end if;

  select * into v_saida from public.saidas where id = p_saida_id for update;
  if not found then
    raise exception 'Nota de saída não encontrada.';
  end if;

  for v_devolucao in
    select
      material_id,
      sum(greatest(0, quantidade - coalesce(quantidade_devolvida, 0))) as total_pendente
    from public.saida_itens
    where saida_id = p_saida_id
    group by material_id
    order by material_id
  loop
    if v_devolucao.total_pendente > 0 then
      perform 1 from public.materiais where id = v_devolucao.material_id for update;
      update public.materiais
      set quantidade_atual = quantidade_atual + v_devolucao.total_pendente
      where id = v_devolucao.material_id;
    end if;
  end loop;

  delete from public.saidas where id = p_saida_id;
end;
$$;

grant execute on function public.registrar_devolucao_nota_saida(uuid, jsonb, text) to authenticated;
grant execute on function public.atualizar_nota_saida(uuid, uuid, jsonb, text, timestamptz) to authenticated;
grant execute on function public.apagar_nota_saida(uuid) to authenticated;

notify pgrst, 'reload schema';
