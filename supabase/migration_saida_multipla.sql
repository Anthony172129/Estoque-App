-- ============================================================================
-- MIGRAÇÃO OPCIONAL: SAÍDA COM MÚLTIPLOS ITENS EM TRANSAÇÃO ATÔMICA
-- ============================================================================
-- Cole no SQL Editor do Supabase e clique em "Run".
-- Adiciona o campo `grupo_id` em `movimentacoes` e a função `registrar_saida_multipla`
-- para descontar vários materiais de uma só vez com validação atômica (tudo ou nada).
-- ============================================================================

alter table public.movimentacoes
  add column if not exists grupo_id uuid;

create index if not exists idx_movimentacoes_grupo
  on public.movimentacoes (grupo_id)
  where grupo_id is not null;

create or replace function public.registrar_saida_multipla(
  p_funcionario_id uuid,
  p_itens jsonb,
  p_observacao text default null,
  p_data_movimentacao timestamptz default now()
)
returns setof public.movimentacoes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_grupo_id uuid := gen_random_uuid();
  v_data timestamptz := coalesce(p_data_movimentacao, now());
  v_obs text := nullif(trim(coalesce(p_observacao, '')), '');
  v_item record;
  v_check record;
  v_material public.materiais;
  v_mov public.movimentacoes;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Usuário não autenticado.';
  end if;

  if p_funcionario_id is null then
    raise exception 'Selecione o funcionário responsável pela retirada.';
  end if;

  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Adicione pelo menos um item na saída.';
  end if;

  -- Valida cada linha do JSON recebido
  for v_item in
    select
      (elem ->> 'material_id')::uuid as material_id,
      (elem ->> 'quantidade')::numeric(12, 2) as quantidade
    from jsonb_array_elements(p_itens) as elem
  loop
    if v_item.material_id is null then
      raise exception 'Selecione o material em todos os itens.';
    end if;
    if v_item.quantidade is null or v_item.quantidade <= 0 then
      raise exception 'Todas as quantidades devem ser maiores que zero.';
    end if;
  end loop;

  -- Trava os materiais em ordem determinística e valida o saldo somado por material
  for v_check in
    select
      (elem ->> 'material_id')::uuid as material_id,
      sum((elem ->> 'quantidade')::numeric(12, 2)) as total_qtd
    from jsonb_array_elements(p_itens) as elem
    group by 1
    order by 1
  loop
    select * into v_material
    from public.materiais
    where id = v_check.material_id
    for update;

    if not found then
      raise exception 'Um dos materiais selecionados não foi encontrado.';
    end if;

    if v_material.quantidade_atual < v_check.total_qtd then
      raise exception 'Estoque insuficiente para "%". Solicitado: % %, disponível: % %.',
        v_material.nome, v_check.total_qtd, v_material.unidade,
        v_material.quantidade_atual, v_material.unidade;
    end if;

    update public.materiais
    set quantidade_atual = quantidade_atual - v_check.total_qtd
    where id = v_check.material_id;
  end loop;

  -- Insere os registros de saída agrupados pelo mesmo grupo_id
  for v_item in
    select
      (elem ->> 'material_id')::uuid as material_id,
      (elem ->> 'quantidade')::numeric(12, 2) as quantidade
    from jsonb_array_elements(p_itens) as elem
  loop
    insert into public.movimentacoes (
      tipo,
      material_id,
      quantidade,
      funcionario_id,
      fornecedor,
      observacao,
      registrado_por,
      data_movimentacao,
      grupo_id
    )
    values (
      'saida',
      v_item.material_id,
      v_item.quantidade,
      p_funcionario_id,
      null,
      v_obs,
      v_user_id,
      v_data,
      v_grupo_id
    )
    returning * into v_mov;

    return next v_mov;
  end loop;

  return;
end;
$$;

grant execute on function public.registrar_saida_multipla(uuid, jsonb, text, timestamptz) to authenticated;
