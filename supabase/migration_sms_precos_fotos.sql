-- ============================================================================
-- MIGRAÇÃO: PREÇOS DE EPI + FOTOS MÚLTIPLAS NAS ENTRADAS (SMS E ESTOQUE)
-- ============================================================================
-- Instruções:
-- 1. Acesse o painel do Supabase -> SQL Editor -> New query
-- 2. Cole todo este código e clique em "Run"
-- 3. Confirme "Success. No rows returned" em verde
-- ============================================================================

-- 1. Preço unitário de referência no catálogo de EPIs
alter table public.epis
  add column if not exists valor_unitario numeric(12, 2) not null default 0 check (valor_unitario >= 0);

-- 2. Preço unitário, valor total histórico (qtd * preço na data da compra) e fotos múltiplas em epi_entradas
alter table public.epi_entradas
  add column if not exists valor_unitario numeric(12, 2) not null default 0 check (valor_unitario >= 0),
  add column if not exists valor_total numeric(12, 2) not null default 0 check (valor_total >= 0),
  add column if not exists fotos_urls jsonb not null default '[]'::jsonb;

-- 3. Fotos múltiplas nas entradas de materiais (public.movimentacoes)
alter table public.movimentacoes
  add column if not exists fotos_urls jsonb not null default '[]'::jsonb;

-- 4. Atualiza RPC registrar_entrada_epi para salvar preço da compra, valor total histórico e fotos
drop function if exists public.registrar_entrada_epi(uuid, numeric, text, text, timestamptz);

create or replace function public.registrar_entrada_epi(
  p_epi_id uuid,
  p_quantidade numeric,
  p_valor_unitario numeric default 0,
  p_fornecedor text default null,
  p_observacao text default null,
  p_data_entrada timestamptz default now(),
  p_fotos_urls jsonb default '[]'::jsonb
)
returns public.epi_entradas
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_epi public.epis;
  v_unit numeric(12, 2);
  v_total numeric(12, 2);
  v_fotos jsonb;
  v_entrada public.epi_entradas;
begin
  v_user_id := auth.uid();
  if v_user_id is null or not public.can_access_epi() then
    raise exception 'Sem permissão para movimentar EPIs.';
  end if;

  if p_quantidade is null or p_quantidade <= 0 then
    raise exception 'A quantidade deve ser maior que zero.';
  end if;

  select * into v_epi from public.epis where id = p_epi_id for update;
  if not found then
    raise exception 'EPI não encontrado.';
  end if;

  v_unit := greatest(0, round(coalesce(p_valor_unitario, v_epi.valor_unitario, 0)::numeric, 2));
  v_total := round((p_quantidade * v_unit)::numeric, 2);
  v_fotos := case
    when p_fotos_urls is not null and jsonb_typeof(p_fotos_urls) = 'array' then p_fotos_urls
    else '[]'::jsonb
  end;

  update public.epis
  set
    quantidade_atual = quantidade_atual + p_quantidade,
    valor_unitario = case when v_unit > 0 then v_unit else valor_unitario end
  where id = p_epi_id;

  insert into public.epi_entradas (
    epi_id,
    quantidade,
    valor_unitario,
    valor_total,
    fornecedor,
    observacao,
    fotos_urls,
    registrado_por,
    data_entrada
  )
  values (
    p_epi_id,
    p_quantidade,
    v_unit,
    v_total,
    nullif(trim(coalesce(p_fornecedor, '')), ''),
    nullif(trim(coalesce(p_observacao, '')), ''),
    v_fotos,
    v_user_id,
    coalesce(p_data_entrada, now())
  )
  returning * into v_entrada;

  return v_entrada;
end;
$$;

-- 5. Atualiza RPC registrar_movimentacao para aceitar fotos múltiplas nas entradas de Estoque
drop function if exists public.registrar_movimentacao(text, uuid, numeric, uuid, text, text, timestamptz);

create or replace function public.registrar_movimentacao(
  p_tipo text,
  p_material_id uuid,
  p_quantidade numeric,
  p_funcionario_id uuid default null,
  p_fornecedor text default null,
  p_observacao text default null,
  p_data_movimentacao timestamptz default now(),
  p_fotos_urls jsonb default '[]'::jsonb
)
returns public.movimentacoes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_material public.materiais;
  v_nova_qtd numeric(12, 2);
  v_fotos jsonb;
  v_mov public.movimentacoes;
begin
  v_user_id := auth.uid();
  if v_user_id is null then raise exception 'Usuário não autenticado.'; end if;
  if p_tipo not in ('entrada', 'saida') then raise exception 'Tipo inválido.'; end if;
  if p_quantidade is null or p_quantidade <= 0 then raise exception 'A quantidade deve ser maior que zero.'; end if;
  if p_tipo = 'saida' and p_funcionario_id is null then raise exception 'Selecione o colaborador responsável pela retirada.'; end if;

  select * into v_material from public.materiais where id = p_material_id for update;
  if not found then raise exception 'Material não encontrado.'; end if;

  if p_tipo = 'saida' then
    if v_material.quantidade_atual < p_quantidade then
      raise exception 'Estoque insuficiente para "%". Disponível: % %.',
        v_material.nome, v_material.quantidade_atual, v_material.unidade;
    end if;
    v_nova_qtd := v_material.quantidade_atual - p_quantidade;
  else
    v_nova_qtd := v_material.quantidade_atual + p_quantidade;
  end if;

  v_fotos := case
    when p_fotos_urls is not null and jsonb_typeof(p_fotos_urls) = 'array' then p_fotos_urls
    else '[]'::jsonb
  end;

  update public.materiais set quantidade_atual = v_nova_qtd where id = p_material_id;

  insert into public.movimentacoes (
    tipo, material_id, quantidade, funcionario_id, fornecedor, observacao, fotos_urls, registrado_por, data_movimentacao
  ) values (
    p_tipo,
    p_material_id,
    p_quantidade,
    case when p_tipo = 'saida' then p_funcionario_id else null end,
    case when p_tipo = 'entrada' then nullif(trim(coalesce(p_fornecedor, '')), '') else null end,
    nullif(trim(coalesce(p_observacao, '')), ''),
    v_fotos,
    v_user_id,
    coalesce(p_data_movimentacao, now())
  )
  returning * into v_mov;

  return v_mov;
end;
$$;

grant execute on function public.registrar_entrada_epi(uuid, numeric, numeric, text, text, timestamptz, jsonb) to authenticated;
grant execute on function public.registrar_movimentacao(text, uuid, numeric, uuid, text, text, timestamptz, jsonb) to authenticated;

notify pgrst, 'reload schema';
