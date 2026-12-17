/**
 * Estoque-App — Estoque de Tubos (100% separado de Materiais)
 * Mesmas funções do Estoque de Materiais: catálogo com categorias/subcategorias próprias,
 * cadastro/edição em tela cheia (Dados + Histórico), entradas, saídas, fotos e estornos.
 */

import { ICONS } from './icons.js';
import { hasPermission } from './roles.js';
import {
  saveTubo,
  deleteTubo,
  registrarTuboMovimentacao,
  estornarTuboMovimentacao,
  listTuboHistory,
  uploadNotaFoto,
  uploadMultiplasFotos,
  updateCatalogFoto,
} from './dataService.js';
import {
  getCategoriasByEscopo,
  resolveItemCategoria,
  resolveItemSubcategoria,
  filterItemsByCategoria,
  renderCategoriaSubcategoriaCell,
  renderCategorySidebarMarkup,
  bindCategorySidebarEvents,
  renderCategoriaSubcategoriaFieldsMarkup,
  bindCategoriaSubcategoriaFields,
} from './categoriasUi.js';
import {
  escapeHtml,
  normalizeSearchText,
  formatNumber,
  formatDateTime,
  toLocalDateTimeInput,
  renderStockStatusBadge,
  renderMarcaInline,
  showToast,
  openModal,
  closeModal,
  bindDoubleClickEdit,
  openPhotosLightboxModal,
  bindSwipeTabs,
  applyTabSlideAnimation,
  openRowActionMenu,
  closeRowActionMenu,
} from './ui.js';

const UNIT_SUGGESTIONS = [
  'Unidade',
  'Barra',
  'Metro',
  'Metros',
  'Peça',
  'Pacote',
  'Caixa',
  'KG',
  'Litro',
  'Rolo',
];

function filterTubosAutocomplete(list, rawQuery) {
  const q = normalizeSearchText(rawQuery);
  if (!q) return list.slice(0, 30);
  const scored = [];
  for (const t of list) {
    const code = normalizeSearchText(t.codigo || '');
    const barcode = normalizeSearchText(t.codigo_barras || '');
    const nome = normalizeSearchText(t.nome || '');
    const marca = normalizeSearchText(t.marca || '');
    let score = 0;
    if (barcode && barcode === q) score = 100;
    else if (code && code === q) score = 95;
    else if (nome === q) score = 90;
    else if (barcode && barcode.startsWith(q)) score = 80;
    else if (code && code.startsWith(q)) score = 75;
    else if (nome.startsWith(q)) score = 70;
    else if (
      nome.includes(q) ||
      marca.includes(q) ||
      code.includes(q) ||
      barcode.includes(q)
    ) {
      score = 40;
    }
    if (score > 0) scored.push({ t, score });
  }
  scored.sort((a, b) => b.score - a.score || (a.t.nome || '').localeCompare(b.t.nome || '', 'pt-BR'));
  return scored.slice(0, 25).map((x) => x.t);
}

export function renderTubosEstoqueSection(hostEl, ctx, slideDirection = null) {
  closeRowActionMenu();
  const { state, onRerender, onRefresh } = ctx;
  const subTabs = ['itens', 'entradas', 'saidas'];
  const activeSub = subTabs.includes(state.tubosSubTab) ? state.tubosSubTab : 'itens';
  const isItensTab = activeSub === 'itens';

  const tubos = state.tubos || [];
  const allMovs = state.tuboMovimentacoes || [];
  const entradas = allMovs.filter((m) => m.tipo === 'entrada');
  const saidas = allMovs.filter((m) => m.tipo === 'saida');
  const tuboCats = getCategoriasByEscopo(state, 'tubo');

  const totalAlertas = tubos.filter(
    (t) =>
      Number(t.quantidade_atual) <= 0 ||
      (Number(t.estoque_minimo) > 0 &&
        Number(t.quantidade_atual) <= Number(t.estoque_minimo))
  ).length;

  const panelActionsHtml = `
    <div class="panel-actions-bar">
      <button type="button" class="btn btn--secondary" id="btn-novo-tubo">
        <span class="btn__icon">${ICONS.plus}</span>
        <span>Novo Tubo</span>
        <kbd class="kbd-hint hide-sm">F2</kbd>
      </button>
      <button type="button" class="btn btn--success" id="btn-nova-entrada-tubo">
        <span class="btn__icon">${ICONS.arrowDownLeft}</span>
        <span>Registrar Entrada</span>
      </button>
      <button type="button" class="btn btn--primary" id="btn-nova-saida-tubo">
        <span class="btn__icon">${ICONS.arrowUpRight}</span>
        <span>Registrar Saída</span>
      </button>
    </div>
  `;

  hostEl.innerHTML = `
    ${
      !state.tubosSchemaReady
        ? `
      <div class="demo-banner" style="border-radius: var(--radius-md); border: 1px solid var(--border); margin-bottom: 12px;">
        <div class="demo-banner__text">
          <span class="demo-banner__dot"></span>
          <span>Execute o SQL <code>supabase/migration_estoque_tubos.sql</code> no Supabase para ativar o Estoque de Tubos separado.</span>
        </div>
      </div>
    `
        : ''
    }

    <div class="subtabs-bar">
      <div class="segmented" role="tablist" aria-label="Seções do Estoque de Tubos">
        <button
          type="button"
          role="tab"
          data-tubos-subtab="itens"
          class="segmented__btn ${activeSub === 'itens' ? 'segmented__btn--active' : ''}"
          aria-selected="${activeSub === 'itens'}"
        >
          Tubos em Estoque <span class="count-pill">${tubos.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          data-tubos-subtab="entradas"
          class="segmented__btn ${activeSub === 'entradas' ? 'segmented__btn--active' : ''}"
          aria-selected="${activeSub === 'entradas'}"
        >
          Histórico de Entradas <span class="count-pill">${entradas.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          data-tubos-subtab="saidas"
          class="segmented__btn ${activeSub === 'saidas' ? 'segmented__btn--active' : ''}"
          aria-selected="${activeSub === 'saidas'}"
        >
          Histórico de Saídas <span class="count-pill">${saidas.length}</span>
        </button>
      </div>
      ${
        totalAlertas > 0
          ? `<span class="alert-inline">${ICONS.alert} ${totalAlertas} ${
              totalAlertas === 1 ? 'item precisa' : 'itens precisam'
            } de reposição</span>`
          : ''
      }
    </div>

    <div id="tubos-sub-host">
      ${
        isItensTab
          ? `
        <div class="catalog-with-sidebar">
          ${renderCategorySidebarMarkup({
            escopo: 'tubo',
            categorias: tuboCats,
            items: tubos,
            activeCategoriaId: state.filters.tubosCategoriaId || 'all',
            activeSubcategoriaId: state.filters.tubosSubcategoriaId || null,
            expandedCategoryIds: state.expandedTuboCatIds,
            schemaReady: state.categoriasSchemaReady,
          })}
          <div class="panel catalog-with-sidebar__main" id="tubos-panel-body">
            ${panelActionsHtml}
            ${renderTubosTableMarkup(state, tuboCats)}
          </div>
        </div>
      `
          : `
        <div class="panel" id="tubos-panel-body">
          ${panelActionsHtml}
          ${renderTubosMovsTableMarkup(
            state,
            activeSub === 'entradas' ? entradas : saidas,
            activeSub === 'entradas' ? 'entrada' : 'saida'
          )}
        </div>
      `
      }
    </div>
  `;

  const subHost = hostEl.querySelector('#tubos-sub-host');
  if (slideDirection) {
    applyTabSlideAnimation(subHost, slideDirection);
  }
  bindSwipeTabs(subHost, {
    tabs: subTabs,
    currentTab: activeSub,
    onChangeTab: (nextSub, dir) => {
      state.tubosSubTab = nextSub;
      renderTubosEstoqueSection(hostEl, ctx, dir);
    },
  });

  hostEl.querySelector('#btn-novo-tubo').addEventListener('click', () => {
    openTuboModal(null, ctx);
  });
  hostEl.querySelector('#btn-nova-entrada-tubo').addEventListener('click', () => {
    openTuboMovModal('entrada', ctx);
  });
  hostEl.querySelector('#btn-nova-saida-tubo').addEventListener('click', () => {
    openTuboMovModal('saida', ctx);
  });

  hostEl.querySelectorAll('[data-tubos-subtab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.tubosSubtab;
      if (next === activeSub) return;
      const dir = subTabs.indexOf(next) > subTabs.indexOf(activeSub) ? 'left' : 'right';
      state.tubosSubTab = next;
      onRerender(dir);
    });
  });

  if (isItensTab) {
    bindCategorySidebarEvents(hostEl, {
      escopo: 'tubo',
      state,
      expandedCategoryIds: state.expandedTuboCatIds,
      onFilterChange: (catId, subId, skipRender = false) => {
        state.filters.tubosCategoriaId = catId || 'all';
        state.filters.tubosSubcategoriaId = subId || null;
        if (!skipRender) onRerender();
      },
      onRerender: () => onRerender(),
      onRefresh: (silent = false) => onRefresh(silent),
    });

    const clearCatBtn = hostEl.querySelector('#btn-clear-tubos-cat-filter');
    if (clearCatBtn) {
      clearCatBtn.addEventListener('click', () => {
        state.filters.tubosCategoriaId = 'all';
        state.filters.tubosSubcategoriaId = null;
        onRerender();
      });
    }

    const search = hostEl.querySelector('#filter-tubos-search');
    if (search) {
      search.addEventListener('input', (e) => {
        state.filters.tubosSearch = e.target.value;
        const pos = e.target.selectionStart;
        onRerender();
        const restored = document.getElementById('filter-tubos-search');
        if (restored) {
          restored.focus();
          restored.setSelectionRange(pos, pos);
        }
      });
    }

    const statusSel = hostEl.querySelector('#filter-tubos-status');
    if (statusSel) {
      statusSel.addEventListener('change', (e) => {
        state.filters.tubosStatus = e.target.value;
        onRerender();
      });
    }

    const canDelete = hasPermission(state.user.cargo, 'deleteRecords');
    const selectRow = (tuboId) => {
      state.selectedTuboId = tuboId;
      hostEl.querySelectorAll('tr[data-tubo-row]').forEach((r) => {
        r.classList.toggle('is-selected', r.dataset.tuboRow === tuboId);
      });
    };

    hostEl.querySelectorAll('[data-tubo-menu]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const tubo = tubos.find((t) => t.id === btn.dataset.tuboMenu);
        if (!tubo) return;
        selectRow(tubo.id);
        openRowActionMenu({
          anchorEl: btn,
          items: [
            {
              label: 'Editar',
              icon: ICONS.edit,
              shortcut: 'F3',
              onClick: () => openTuboModal(tubo, ctx, 'dados'),
            },
            {
              label: 'Histórico',
              icon: ICONS.receipt,
              onClick: () => openTuboModal(tubo, ctx, 'historico'),
            },
            ...(canDelete
              ? [
                  { divider: true },
                  {
                    label: 'Excluir',
                    icon: ICONS.trash,
                    shortcut: 'Del',
                    danger: true,
                    onClick: () => handleDeleteTubo(tubo, ctx),
                  },
                ]
              : []),
          ],
        });
      });
    });

    hostEl.querySelectorAll('tr[data-tubo-row]').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (e.target && e.target.closest('button, a, input, select')) return;
        selectRow(row.dataset.tuboRow);
      });
      bindDoubleClickEdit(row, () => {
        const tubo = tubos.find((t) => t.id === row.dataset.tuboRow);
        if (tubo) openTuboModal(tubo, ctx, 'dados');
      });
    });
  } else {
    const search = hostEl.querySelector('#filter-tubos-mov-search');
    if (search) {
      search.addEventListener('input', (e) => {
        state.filters.tubosMovSearch = e.target.value;
        const pos = e.target.selectionStart;
        onRerender();
        const restored = document.getElementById('filter-tubos-mov-search');
        if (restored) {
          restored.focus();
          restored.setSelectionRange(pos, pos);
        }
      });
    }

    hostEl.querySelectorAll('[data-estornar-tubo-mov]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const movId = btn.dataset.estornarTuboMov;
        const tipoLabel = btn.dataset.estornarTuboTipo === 'saida' ? 'saída' : 'entrada';
        confirmEstornarTuboMov(movId, tipoLabel, ctx);
      });
    });

    hostEl.querySelectorAll('[data-view-tubo-mov-fotos]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mov = allMovs.find((m) => m.id === btn.dataset.viewTuboMovFotos);
        if (mov) {
          const nome = (mov.tubo && mov.tubo.nome) || 'Movimentação';
          openPhotosLightboxModal(
            mov.fotos_urls || [],
            `Fotos — ${nome} (${formatDateTime(mov.data_movimentacao)})`
          );
        }
      });
    });
  }
}

function renderTubosTableMarkup(state, tuboCats = []) {
  const query = normalizeSearchText(state.filters.tubosSearch || '');
  const statusFilter = state.filters.tubosStatus || 'all';
  const activeCatId = state.filters.tubosCategoriaId || 'all';
  const activeSubId = state.filters.tubosSubcategoriaId || null;

  const byCat = filterItemsByCategoria(
    state.tubos || [],
    tuboCats,
    activeCatId,
    activeSubId
  );

  const filtered = byCat.filter((t) => {
    const qty = Number(t.quantidade_atual) || 0;
    const min = Number(t.estoque_minimo) || 0;
    if (statusFilter === 'low' && !(qty > 0 && min > 0 && qty <= min)) return false;
    if (statusFilter === 'zero' && qty > 0) return false;
    if (statusFilter === 'alert' && !(qty <= 0 || (min > 0 && qty <= min))) return false;
    if (!query) return true;
    const resolvedCat = resolveItemCategoria(t, tuboCats);
    const resolvedSub = resolveItemSubcategoria(t, tuboCats);
    return normalizeSearchText(
      `${t.codigo || ''} ${t.codigo_barras || ''} ${t.nome || ''} ${t.marca || ''} ${
        (resolvedCat && resolvedCat.nome) || t.categoria || ''
      } ${(resolvedSub && resolvedSub.nome) || t.subcategoria || ''} ${t.localizacao || ''}`
    ).includes(query);
  });

  let activeCatLabel = '';
  if (activeCatId === 'uncategorized') {
    activeCatLabel = 'Sem categoria';
  } else if (activeCatId && activeCatId !== 'all') {
    const cat = tuboCats.find((c) => c.id === activeCatId);
    if (cat) {
      const sub = activeSubId
        ? (cat.subcategorias || []).find((s) => s.id === activeSubId)
        : null;
      activeCatLabel = sub ? `${cat.nome} › ${sub.nome}` : cat.nome;
    }
  }

  return `
    ${
      activeCatLabel
        ? `
      <div class="cat-active-bar">
        <span class="cat-active-bar__pill">
          <span class="cat-active-bar__icon">${ICONS.folder}</span>
          <span>Filtro: <strong>${escapeHtml(activeCatLabel)}</strong></span>
          <button type="button" class="cat-active-bar__clear" id="btn-clear-tubos-cat-filter" title="Mostrar todos os itens" aria-label="Limpar filtro de categoria">
            ${ICONS.close}
          </button>
        </span>
      </div>
    `
        : ''
    }

    <div class="toolbar">
      <div class="search-box">
        <span class="search-box__icon">${ICONS.search}</span>
        <input
          type="search"
          id="filter-tubos-search"
          class="input input--search"
          placeholder="Buscar por código, código de barras, nome, marca ou categoria..."
          value="${escapeHtml(state.filters.tubosSearch || '')}"
        />
      </div>
      <select id="filter-tubos-status" class="input select-compact" aria-label="Filtrar por situação do estoque de tubos">
        <option value="all" ${statusFilter === 'all' ? 'selected' : ''}>Todas as situações</option>
        <option value="alert" ${statusFilter === 'alert' ? 'selected' : ''}>Em alerta (Baixo ou Zerado)</option>
        <option value="low" ${statusFilter === 'low' ? 'selected' : ''}>Apenas Estoque baixo</option>
        <option value="zero" ${statusFilter === 'zero' ? 'selected' : ''}>Apenas Zerados</option>
      </select>
    </div>

    ${
      filtered.length === 0
        ? `
      <div class="empty-state">
        <div class="empty-state__icon">${ICONS.estoque}</div>
        <h3>Nenhum tubo encontrado</h3>
        <p>${
          (state.tubos || []).length === 0
            ? 'Cadastre o primeiro item clicando em "Novo Tubo".'
            : 'Nenhum item corresponde ao filtro atual.'
        }</p>
      </div>
    `
        : `
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Código</th>
              <th>Tubo / Item</th>
              <th>Categoria</th>
              <th>Saldo Atual</th>
              <th>Mínimo</th>
              <th>Situação</th>
              <th class="col-actions">Ações</th>
            </tr>
          </thead>
          <tbody>
            ${filtered
              .map(
                (t) => `
              <tr class="dblclick-row ${
                state.selectedTuboId === t.id ? 'is-selected' : ''
              }" data-tubo-row="${escapeHtml(
                  t.id
                )}" title="Clique para selecionar (F3 editar / Del excluir) ou 2 cliques para editar">
                <td class="mono text-nowrap">${escapeHtml(t.codigo || '—')}</td>
                <td>
                  <div class="cell-primary name-with-badge">
                    <span>${escapeHtml(t.nome)}</span>
                    ${renderMarcaInline(t.marca)}
                  </div>
                  ${
                    t.localizacao
                      ? `<div class="cell-secondary">Local: ${escapeHtml(t.localizacao)}</div>`
                      : ''
                  }
                </td>
                <td>${renderCategoriaSubcategoriaCell(t, tuboCats, 'Geral')}</td>
                <td class="mono text-nowrap">
                  <strong>${escapeHtml(formatNumber(t.quantidade_atual))}</strong>
                  <span class="unit-label">${escapeHtml(t.unidade || 'un')}</span>
                </td>
                <td class="mono text-nowrap cell-secondary">${escapeHtml(
                  formatNumber(t.estoque_minimo)
                )} ${escapeHtml(t.unidade || 'un')}</td>
                <td>${renderStockStatusBadge(t)}</td>
                <td class="col-actions">
                  <div class="row-actions">
                    <button
                      type="button"
                      class="icon-btn item-more-btn"
                      data-tubo-menu="${escapeHtml(t.id)}"
                      title="Configurações do item"
                      aria-label="Configurações do item ${escapeHtml(t.nome)}"
                      aria-haspopup="menu"
                      aria-expanded="false"
                    >
                      ${ICONS.moreVertical}
                    </button>
                  </div>
                </td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `
    }
  `;
}

function renderTubosMovsTableMarkup(state, list, tipo) {
  const isEntrada = tipo === 'entrada';
  const query = normalizeSearchText(state.filters.tubosMovSearch || '');
  const canReverse = hasPermission(state.user.cargo, 'reverseMovements');

  const filtered = (list || []).filter((m) => {
    if (!query) return true;
    const tName = (m.tubo && m.tubo.nome) || '';
    const tMarca = (m.tubo && m.tubo.marca) || '';
    const tCode = (m.tubo && m.tubo.codigo) || '';
    const partner = isEntrada
      ? m.fornecedor || ''
      : `${(m.funcionario && m.funcionario.nome) || ''} ${(m.funcionario && m.funcionario.cargo) || ''}`;
    const obs = m.observacao || '';
    return normalizeSearchText(`${tName} ${tMarca} ${tCode} ${partner} ${obs}`).includes(query);
  });

  return `
    <div class="toolbar">
      <div class="search-box">
        <span class="search-box__icon">${ICONS.search}</span>
        <input
          type="search"
          id="filter-tubos-mov-search"
          class="input input--search"
          placeholder="Buscar ${isEntrada ? 'entrada' : 'saída'} por item, código, ${
            isEntrada ? 'fornecedor' : 'colaborador'
          } ou observação..."
          value="${escapeHtml(state.filters.tubosMovSearch || '')}"
        />
      </div>
    </div>

    ${
      filtered.length === 0
        ? `
      <div class="empty-state">
        <div class="empty-state__icon">${isEntrada ? ICONS.arrowDownLeft : ICONS.arrowUpRight}</div>
        <h3>Nenhuma ${isEntrada ? 'entrada' : 'saída'} registrada</h3>
        <p>Clique em "${isEntrada ? 'Registrar Entrada' : 'Registrar Saída'}" para lançar movimentações no Estoque de Tubos.</p>
      </div>
    `
        : `
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Data / Hora</th>
              <th>Item</th>
              <th>Quantidade</th>
              <th>${isEntrada ? 'Fornecedor / Obs.' : 'Colaborador / Obs.'}</th>
              <th class="hide-sm">Registrado por</th>
              <th class="col-actions">Ações</th>
            </tr>
          </thead>
          <tbody>
            ${filtered
              .map((m) => {
                const t = m.tubo || {};
                const fotos = Array.isArray(m.fotos_urls) ? m.fotos_urls : [];
                const partnerText = isEntrada
                  ? m.fornecedor || '—'
                  : m.funcionario
                  ? `${m.funcionario.nome}${m.funcionario.cargo ? ` (${m.funcionario.cargo})` : ''}`
                  : '—';
                return `
                  <tr>
                    <td class="mono text-nowrap">${escapeHtml(
                      formatDateTime(m.data_movimentacao)
                    )}</td>
                    <td>
                      <div class="cell-primary name-with-badge">
                        <span>${escapeHtml(t.nome || 'Item removido')}</span>
                        ${renderMarcaInline(t.marca)}
                      </div>
                      ${
                        t.codigo
                          ? `<div class="cell-secondary mono">${escapeHtml(t.codigo)}</div>`
                          : ''
                      }
                    </td>
                    <td class="mono text-nowrap">
                      <span class="qty-chip ${isEntrada ? 'qty-chip--in' : 'qty-chip--out'}">
                        ${isEntrada ? '+' : '-'}${escapeHtml(formatNumber(m.quantidade))} ${escapeHtml(
                  t.unidade || 'un'
                )}
                      </span>
                    </td>
                    <td>
                      <div class="cell-primary">${escapeHtml(partnerText)}</div>
                      ${
                        m.observacao
                          ? `<div class="cell-secondary">${escapeHtml(m.observacao)}</div>`
                          : ''
                      }
                    </td>
                    <td class="hide-sm cell-secondary">
                      ${escapeHtml(
                        (m.registrado_por_profile && m.registrado_por_profile.nome) || '—'
                      )}
                    </td>
                    <td class="col-actions">
                      <div class="row-actions">
                        ${
                          fotos.length > 0
                            ? `
                          <button
                            type="button"
                            class="btn btn--xs btn--secondary"
                            data-view-tubo-mov-fotos="${escapeHtml(m.id)}"
                            title="Ver fotos anexadas"
                          >
                            <span class="btn__icon">${ICONS.images}</span>
                            <span>${fotos.length}</span>
                          </button>
                        `
                            : ''
                        }
                        ${
                          canReverse
                            ? `
                          <button
                            type="button"
                            class="icon-btn icon-btn--danger"
                            data-estornar-tubo-mov="${escapeHtml(m.id)}"
                            data-estornar-tubo-tipo="${escapeHtml(tipo)}"
                            title="Estornar ${isEntrada ? 'entrada' : 'saída'}"
                            aria-label="Estornar ${isEntrada ? 'entrada' : 'saída'}"
                          >
                            ${ICONS.undo}
                          </button>
                        `
                            : ''
                        }
                      </div>
                    </td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    `
    }
  `;
}

// ============================================================================
// MODAL: NOVO / EDITAR TUBO (TELA CHEIA — TOP TAB DADOS + HISTÓRICO)
// ============================================================================

export function openTuboModal(existing = null, ctx, initialTab = 'dados') {
  const { state, onRefresh } = ctx;
  const isEdit = Boolean(existing);
  const tuboCats = getCategoriasByEscopo(state, 'tubo');
  const tabs = ['dados', 'historico'];
  let activeTab = isEdit && tabs.includes(initialTab) ? initialTab : 'dados';
  let historyRecords = null;
  let historyFilter = 'all';
  let currentFotoUrl = existing ? existing.foto_url || null : null;
  let pendingFotoFile = null;
  let pendingFotoPreview = null;

  openModal({
    title: isEdit ? existing.nome : 'Novo Tubo',
    subtitle: isEdit
      ? `${[existing.codigo, existing.marca, existing.localizacao].filter(Boolean).join(' • ') || 'Estoque de Tubos'}`
      : 'Cadastre um novo item exclusivo do Estoque de Tubos.',
    size: 'full',
    bodyHtml: `
      <div class="fullscreen-form" id="tubo-modal-shell">
        ${
          isEdit
            ? `
          <div class="top-tabs top-tabs--modal" role="tablist" aria-label="Seções do Tubo">
            <button
              type="button"
              role="tab"
              class="top-tab ${activeTab === 'dados' ? 'top-tab--active' : ''}"
              data-tubo-tab="dados"
              aria-selected="${activeTab === 'dados'}"
            >
              Dados
            </button>
            <button
              type="button"
              role="tab"
              class="top-tab ${activeTab === 'historico' ? 'top-tab--active' : ''}"
              data-tubo-tab="historico"
              aria-selected="${activeTab === 'historico'}"
            >
              Histórico
            </button>
          </div>
        `
            : ''
        }

        <div id="tubo-tab-content" class="modal-tab-content">
          <div id="tubo-panel-dados" class="modal-tab-pane" ${
            activeTab !== 'dados' ? 'hidden' : ''
          }>
            <form id="tubo-form" class="form-stack modal-tab-form" novalidate>
              <div class="form-row">
                <div class="field">
                  <label for="tubo-codigo" class="field__label">Código Interno</label>
                  <input
                    type="text"
                    id="tubo-codigo"
                    class="input mono"
                    placeholder="Ex: TUB-001"
                    value="${escapeHtml(existing ? existing.codigo || '' : '')}"
                  />
                </div>
                <div class="field">
                  <label for="tubo-barcode" class="field__label">Código de Barras (EAN)</label>
                  <input
                    type="text"
                    id="tubo-barcode"
                    class="input mono"
                    placeholder="Opcional"
                    value="${escapeHtml(existing ? existing.codigo_barras || '' : '')}"
                  />
                </div>
              </div>

              <div class="form-row">
                <div class="field">
                  <label for="tubo-nome" class="field__label">Nome do Tubo / Item *</label>
                  <input
                    type="text"
                    id="tubo-nome"
                    class="input"
                    placeholder="Ex: Tubo PVC Esgoto 100mm 6m"
                    value="${escapeHtml(existing ? existing.nome || '' : '')}"
                    required
                  />
                </div>
                <div class="field">
                  <label for="tubo-marca" class="field__label">Marca</label>
                  <input
                    type="text"
                    id="tubo-marca"
                    class="input"
                    placeholder="Ex: Tigre, Amanco, Krona"
                    value="${escapeHtml(existing ? existing.marca || '' : '')}"
                  />
                </div>
              </div>

              ${renderCategoriaSubcategoriaFieldsMarkup({
                prefix: 'tubo',
                categorias: tuboCats,
                existing,
              })}

              <div class="form-row form-row--3">
                <div class="field">
                  <label for="tubo-unidade" class="field__label">Unidade *</label>
                  <input
                    type="text"
                    id="tubo-unidade"
                    class="input"
                    list="tubo-unit-list"
                    placeholder="Ex: Barra, Metro, Unidade"
                    value="${escapeHtml(existing ? existing.unidade || 'Unidade' : 'Unidade')}"
                    required
                  />
                  <datalist id="tubo-unit-list">
                    ${UNIT_SUGGESTIONS.map((u) => `<option value="${escapeHtml(u)}"></option>`).join('')}
                  </datalist>
                </div>

                <div class="field">
                  <label for="tubo-qtd" class="field__label">${
                    isEdit ? 'Quantidade Atual *' : 'Quantidade Inicial *'
                  }</label>
                  <input
                    type="number"
                    id="tubo-qtd"
                    class="input mono"
                    step="any"
                    min="0"
                    value="${escapeHtml(String(existing ? Number(existing.quantidade_atual) || 0 : 0))}"
                    required
                  />
                </div>

                <div class="field">
                  <label for="tubo-min" class="field__label">Estoque Mínimo</label>
                  <input
                    type="number"
                    id="tubo-min"
                    class="input mono"
                    step="any"
                    min="0"
                    value="${escapeHtml(String(existing ? Number(existing.estoque_minimo) || 0 : 0))}"
                  />
                </div>
              </div>

              <div class="field">
                <label for="tubo-local" class="field__label">Localização</label>
                <input
                  type="text"
                  id="tubo-local"
                  class="input"
                  placeholder="Ex: Pátio Externo - Baia 3"
                  value="${escapeHtml(existing ? existing.localizacao || '' : '')}"
                />
              </div>

              <div class="field">
                <span class="field__label">Foto do Item (opcional)</span>
                <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
                  <div id="tubo-foto-preview"></div>
                  <label class="btn btn--secondary btn--sm">
                    <span class="btn__icon">${ICONS.camera}</span>
                    <span id="tubo-foto-btn-txt">${currentFotoUrl ? 'Trocar Foto' : 'Adicionar Foto'}</span>
                    <input type="file" id="tubo-foto-input" accept="image/*" hidden />
                  </label>
                  <button type="button" class="btn btn--ghost btn--sm" id="tubo-foto-remove" ${
                    currentFotoUrl ? '' : 'hidden'
                  }>Remover Foto</button>
                </div>
              </div>

              <div class="field">
                <label for="tubo-obs" class="field__label">Observações</label>
                <textarea
                  id="tubo-obs"
                  class="input textarea"
                  rows="3"
                  placeholder="Diâmetro nominal, classe de pressão, especificações..."
                >${escapeHtml(existing ? existing.observacao || '' : '')}</textarea>
              </div>

              <div id="tubo-fb" class="form-feedback"></div>

              <div class="modal__footer">
                <button type="button" class="btn btn--secondary" id="tubo-cancel">Cancelar</button>
                <button type="submit" class="btn btn--primary" id="tubo-submit">
                  ${isEdit ? 'Salvar Alterações' : 'Cadastrar Tubo'}
                </button>
              </div>
            </form>
          </div>

          ${
            isEdit
              ? `
            <div id="tubo-panel-historico" class="modal-tab-pane" ${
              activeTab !== 'historico' ? 'hidden' : ''
            }>
              <div id="tubo-history-body" class="material-history-view"></div>
              <div class="modal__footer">
                <button type="button" class="btn btn--secondary" id="tubo-hist-close">Fechar</button>
              </div>
            </div>
          `
              : ''
          }
        </div>
      </div>
    `,
    onMount(modal) {
      const dadosPane = modal.querySelector('#tubo-panel-dados');
      const histPane = modal.querySelector('#tubo-panel-historico');
      const tabContent = modal.querySelector('#tubo-tab-content');
      const histBody = modal.querySelector('#tubo-history-body');
      const fotoPreview = modal.querySelector('#tubo-foto-preview');
      const fotoInput = modal.querySelector('#tubo-foto-input');
      const fotoBtnTxt = modal.querySelector('#tubo-foto-btn-txt');
      const fotoRemove = modal.querySelector('#tubo-foto-remove');

      const readCatValues = bindCategoriaSubcategoriaFields(modal, {
        prefix: 'tubo',
        categorias: tuboCats,
      });

      const renderPhotoPreview = () => {
        const src = pendingFotoPreview || currentFotoUrl;
        if (src) {
          fotoPreview.innerHTML = `<img src="${escapeHtml(
            src
          )}" alt="Foto do tubo" style="width:68px;height:68px;object-fit:cover;border-radius:8px;border:1px solid var(--border);" />`;
          fotoBtnTxt.textContent = 'Trocar Foto';
          fotoRemove.hidden = false;
        } else {
          fotoPreview.innerHTML = '';
          fotoBtnTxt.textContent = 'Adicionar Foto';
          fotoRemove.hidden = true;
        }
      };
      renderPhotoPreview();

      fotoInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        if (pendingFotoPreview) URL.revokeObjectURL(pendingFotoPreview);
        pendingFotoFile = file;
        pendingFotoPreview = URL.createObjectURL(file);
        fotoInput.value = '';
        renderPhotoPreview();
      });
      fotoRemove.addEventListener('click', () => {
        if (pendingFotoPreview) URL.revokeObjectURL(pendingFotoPreview);
        pendingFotoFile = null;
        pendingFotoPreview = null;
        currentFotoUrl = null;
        renderPhotoPreview();
      });

      const loadAndRenderHistory = async () => {
        if (!histBody || !isEdit) return;
        if (historyRecords === null) {
          histBody.innerHTML = `<div class="empty-state"><p>Carregando histórico...</p></div>`;
          try {
            historyRecords = await listTuboHistory(existing.id);
          } catch (err) {
            histBody.innerHTML = `<div class="empty-state"><p>${escapeHtml(
              err.message || 'Erro ao carregar histórico.'
            )}</p></div>`;
            return;
          }
        }

        const entradas = historyRecords.filter((r) => r.tipo === 'entrada');
        const saidas = historyRecords.filter((r) => r.tipo === 'saida');
        const totalIn = entradas.reduce((acc, r) => acc + r.quantidade, 0);
        const totalOut = saidas.reduce((acc, r) => acc + r.quantidade, 0);
        const filtered =
          historyFilter === 'entrada'
            ? entradas
            : historyFilter === 'saida'
            ? saidas
            : historyRecords;

        histBody.innerHTML = `
          <div class="material-history-stats">
            <div class="material-history-stat">
              <span class="material-history-stat__label">Saldo Atual</span>
              <strong class="material-history-stat__val mono">${escapeHtml(
                formatNumber(existing.quantidade_atual)
              )} ${escapeHtml(existing.unidade || 'un')}</strong>
            </div>
            <div class="material-history-stat">
              <span class="material-history-stat__label">Total Entradas</span>
              <strong class="material-history-stat__val mono">+${escapeHtml(
                formatNumber(totalIn)
              )}</strong>
            </div>
            <div class="material-history-stat">
              <span class="material-history-stat__label">Total Saídas</span>
              <strong class="material-history-stat__val mono">-${escapeHtml(
                formatNumber(totalOut)
              )}</strong>
            </div>
          </div>

          <div class="material-history-filters">
            <button type="button" class="btn btn--xs ${
              historyFilter === 'all' ? 'btn--primary' : 'btn--secondary'
            }" data-tubo-hf="all">Tudo (${historyRecords.length})</button>
            <button type="button" class="btn btn--xs ${
              historyFilter === 'entrada' ? 'btn--primary' : 'btn--secondary'
            }" data-tubo-hf="entrada">Entradas (${entradas.length})</button>
            <button type="button" class="btn btn--xs ${
              historyFilter === 'saida' ? 'btn--primary' : 'btn--secondary'
            }" data-tubo-hf="saida">Saídas (${saidas.length})</button>
          </div>

          ${
            filtered.length === 0
              ? `
            <div class="empty-state">
              <div class="empty-state__icon">${ICONS.receipt}</div>
              <h3>Sem movimentações registradas</h3>
              <p>Entradas e saídas deste item aparecerão aqui.</p>
            </div>
          `
              : `
            <div class="table-wrap">
              <table class="data-table data-table--compact">
                <thead>
                  <tr>
                    <th>Data / Hora</th>
                    <th>Tipo</th>
                    <th>Quantidade</th>
                    <th>Detalhe / Observação</th>
                    <th class="hide-sm">Registrado por</th>
                  </tr>
                </thead>
                <tbody>
                  ${filtered
                    .map(
                      (r) => `
                    <tr>
                      <td class="mono text-nowrap">${escapeHtml(formatDateTime(r.data))}</td>
                      <td>
                        <span class="qty-chip ${
                          r.tipo === 'entrada' ? 'qty-chip--in' : 'qty-chip--out'
                        }">
                          ${r.tipo === 'entrada' ? 'Entrada' : 'Saída'}
                        </span>
                      </td>
                      <td class="mono text-nowrap">${r.tipo === 'entrada' ? '+' : '-'}${escapeHtml(
                        formatNumber(r.quantidade)
                      )} ${escapeHtml(existing.unidade || 'un')}</td>
                      <td>
                        <div class="cell-primary">${escapeHtml(r.detalhe)}</div>
                        ${
                          r.observacao
                            ? `<div class="cell-secondary">${escapeHtml(r.observacao)}</div>`
                            : ''
                        }
                      </td>
                      <td class="hide-sm cell-secondary">${escapeHtml(r.autor || '—')}</td>
                    </tr>
                  `
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          `
          }
        `;

        histBody.querySelectorAll('[data-tubo-hf]').forEach((b) => {
          b.addEventListener('click', () => {
            historyFilter = b.dataset.tuboHf;
            loadAndRenderHistory();
          });
        });
      };

      const switchTab = (next, dir = null) => {
        if (!isEdit || next === activeTab) return;
        activeTab = next;
        modal.querySelectorAll('[data-tubo-tab]').forEach((b) => {
          const on = b.dataset.tuboTab === activeTab;
          b.classList.toggle('top-tab--active', on);
          b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        if (dadosPane) dadosPane.hidden = activeTab !== 'dados';
        if (histPane) histPane.hidden = activeTab !== 'historico';
        if (dir && tabContent) applyTabSlideAnimation(tabContent, dir);
        if (activeTab === 'historico') loadAndRenderHistory();
      };

      if (isEdit) {
        modal.querySelectorAll('[data-tubo-tab]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const next = btn.dataset.tuboTab;
            const dir = tabs.indexOf(next) > tabs.indexOf(activeTab) ? 'left' : 'right';
            switchTab(next, dir);
          });
        });
        bindSwipeTabs(tabContent, {
          tabs,
          getCurrentTab: () => activeTab,
          allowInsideModal: true,
          onChangeTab: (next, dir) => switchTab(next, dir),
        });
        const histClose = modal.querySelector('#tubo-hist-close');
        if (histClose) histClose.addEventListener('click', closeModal);
        if (activeTab === 'historico') loadAndRenderHistory();
      }

      modal.querySelector('#tubo-cancel').addEventListener('click', () => {
        if (pendingFotoPreview) URL.revokeObjectURL(pendingFotoPreview);
        closeModal();
      });

      modal.querySelector('#tubo-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fb = modal.querySelector('#tubo-fb');
        const btn = modal.querySelector('#tubo-submit');
        fb.className = 'form-feedback';
        fb.textContent = '';

        btn.disabled = true;
        btn.textContent = pendingFotoFile ? 'Enviando foto...' : 'Salvando...';

        try {
          let finalFoto = currentFotoUrl;
          if (pendingFotoFile) {
            finalFoto = await uploadNotaFoto(
              existing ? existing.id : 'novo-tubo',
              pendingFotoFile,
              'tubo'
            );
          }

          const catValues = readCatValues('Geral');
          await saveTubo(
            {
              codigo: modal.querySelector('#tubo-codigo').value,
              codigo_barras: modal.querySelector('#tubo-barcode').value,
              nome: modal.querySelector('#tubo-nome').value,
              marca: modal.querySelector('#tubo-marca').value,
              categoria: catValues.categoria || 'Geral',
              categoria_id: catValues.categoria_id,
              subcategoria: catValues.subcategoria,
              subcategoria_id: catValues.subcategoria_id,
              unidade: modal.querySelector('#tubo-unidade').value || 'Unidade',
              quantidade_atual: modal.querySelector('#tubo-qtd').value,
              estoque_minimo: modal.querySelector('#tubo-min').value,
              localizacao: modal.querySelector('#tubo-local').value,
              observacao: modal.querySelector('#tubo-obs').value,
              foto_url: finalFoto,
            },
            isEdit ? existing.id : null
          );
          if (pendingFotoPreview) URL.revokeObjectURL(pendingFotoPreview);
          closeModal();
          showToast(
            isEdit ? 'Item de tubo atualizado!' : 'Item de tubo cadastrado com sucesso!',
            'success'
          );
          await onRefresh(true);
        } catch (err) {
          fb.className = 'form-feedback form-feedback--error';
          fb.textContent = err.message || 'Erro ao salvar item de tubo.';
          btn.disabled = false;
          btn.textContent = isEdit ? 'Salvar Alterações' : 'Cadastrar Tubo';
        }
      });
    },
  });
}

// ============================================================================
// MODAL PDV: ENTRADA / SAÍDA DE TUBOS (MESMO FLUXO RÁPIDO DE MATERIAIS)
// ============================================================================

export function openTuboMovModal(tipo, ctx) {
  const { state, onRefresh } = ctx;
  const isEntrada = tipo === 'entrada';
  const allTubos = state.tubos || [];
  const availableTubos = isEntrada
    ? allTubos
    : allTubos.filter((t) => Number(t.quantidade_atual) > 0);

  if (availableTubos.length === 0) {
    showToast(
      isEntrada
        ? 'Cadastre pelo menos um item na aba Tubos primeiro.'
        : 'Não há itens de Tubos com saldo disponível para saída.',
      'warning'
    );
    return;
  }

  const funcionarios = (state.funcionarios || []).filter((f) => f.ativo);
  const tuboById = new Map(availableTubos.map((t) => [t.id, t]));
  const funcById = new Map(funcionarios.map((f) => [f.id, f]));
  let itemSeq = 0;

  const initialDateValue = toLocalDateTimeInput();
  let fornecedorVal = '';
  let selectedFuncId = '';
  let notaObservacao = '';
  const pendingSharedPhotos = [];
  const itemsState = [];
  let activeItemUid = null;
  let editingQtyUid = null;

  openModal({
    title: isEntrada ? 'Entrada — Tubos' : 'Saída — Tubos',
    subtitle: '',
    size: 'full',
    bodyHtml: `
      <form id="tubo-mov-form" class="saida-pdv-form" data-custom-enter-zone="1" novalidate>
        <nav class="saida-topnav" aria-label="Ações de movimentação de Tubos">
          <div class="saida-topnav__left">
            <button type="button" class="saida-topnav__btn" id="tm-nav-voltar" title="Voltar (Esc)">
              <span class="btn__icon">${ICONS.arrowLeft}</span>
              <span>Voltar</span>
            </button>

            <button type="button" class="saida-topnav__btn" id="tm-nav-obs" title="Observação (F4)">
              <span class="btn__icon">${ICONS.note}</span>
              <span>Observação</span>
              <span class="saida-topnav__dot" id="tm-obs-dot" hidden></span>
              <kbd class="kbd-hint hide-sm">F4</kbd>
            </button>

            <div class="saida-topnav__colab-group">
              <button type="button" class="saida-topnav__btn" id="tm-nav-partner" title="${
                isEntrada ? 'Fornecedor / Origem (F5)' : 'Colaborador (F5)'
              }">
                <span class="btn__icon">${isEntrada ? ICONS.truck : ICONS.user}</span>
                <span>${isEntrada ? 'Fornecedor' : 'Colaborador'}</span>
                <kbd class="kbd-hint hide-sm">F5</kbd>
              </button>
              <div class="saida-topnav__colab-name" id="tm-selected-partner"></div>
            </div>

            ${
              isEntrada
                ? `
              <label class="saida-topnav__btn" title="Anexar fotos da nota/entrega">
                <span class="btn__icon">${ICONS.camera}</span>
                <span>Fotos <span id="tm-fotos-count"></span></span>
                <input type="file" id="tm-fotos-input" accept="image/*" multiple hidden />
              </label>
            `
                : ''
            }
          </div>

          <div class="saida-topnav__right">
            <div class="saida-config-anchor">
              <button type="button" class="icon-btn saida-topnav__more" id="tm-nav-config" aria-label="Configurações" title="Configurações">
                ${ICONS.moreVertical}
              </button>
              <div class="saida-config-menu" id="tm-config-menu" hidden>
                <div class="saida-config-menu__section">
                  <label for="tm-data" class="field__label">Data / Hora</label>
                  <input type="datetime-local" id="tm-data" class="input" value="${escapeHtml(
                    initialDateValue
                  )}" />
                </div>
                <div class="saida-config-menu__divider"></div>
                <button type="button" class="saida-config-menu__action saida-config-menu__action--danger" id="tm-config-clear">
                  <span class="btn__icon">${ICONS.trash}</span>
                  <span>Limpar itens</span>
                </button>
              </div>
            </div>
          </div>
        </nav>

        <div class="saida-addbar">
          <div class="saida-addbar__row">
            <div class="saida-addbar__search-wrap">
              <span class="search-box__icon">${ICONS.search}</span>
              <input
                type="text"
                id="tm-item-search"
                class="input input--search saida-addbar__search-input"
                placeholder="Adicionar tubo (código interno, código de barras ou nome)..."
                autocomplete="off"
                spellcheck="false"
                data-custom-enter="1"
              />
              <kbd class="kbd-hint saida-addbar__kbd hide-sm">Ctrl+Enter</kbd>
              <div class="saida-ac-dropdown" id="tm-ac-dropdown" role="listbox" hidden></div>
            </div>

            <div class="saida-addbar__qty-wrap">
              <input
                type="number"
                id="tm-item-qty"
                class="input mono saida-addbar__qty-input"
                step="any"
                min="0.01"
                placeholder="Qtd."
                aria-label="Quantidade"
                data-custom-enter="1"
              />
              <span class="saida-addbar__unit mono" id="tm-item-unit">un</span>
            </div>

            <button type="button" class="btn btn--primary saida-addbar__confirm" id="tm-item-confirm">
              <span class="btn__icon">${ICONS.plus}</span>
              <span class="hide-sm">Adicionar</span>
            </button>
          </div>
          <div class="saida-addbar__status" id="tm-addbar-hint" aria-live="polite"></div>
        </div>

        <div class="saida-workspace">
          <div class="saida-items-pane">
            <div class="saida-items-pane__head">
              <span class="field__label">Itens da ${isEntrada ? 'Entrada' : 'Saída'} (Tubos)</span>
              <span class="saida-items__count" id="tm-count">0 itens</span>
            </div>
            <div class="saida-clean-list" id="tm-list"></div>
          </div>

          <aside class="nota-split__right saida-inspector-pane">
            <div class="material-inspector">
              <div class="material-inspector__head">
                <div>
                  <span class="material-inspector__eyebrow" id="tm-insp-eyebrow">Nenhum item selecionado</span>
                  <h3 class="material-inspector__title" id="tm-insp-title">Adicione um item acima</h3>
                </div>
              </div>
              <div class="material-inspector__meta" id="tm-insp-meta" style="display:none;"></div>
              <div class="material-inspector__section">
                <div class="material-inspector__section-head">
                  <span class="field__label">Foto do Item</span>
                </div>
                <div class="material-inspector__photo-stage" id="tm-insp-photo-stage"></div>
                <div class="material-inspector__photo-actions">
                  <label class="btn btn--secondary btn--sm" id="tm-insp-photo-label" style="display:none;">
                    <span class="btn__icon">${ICONS.camera}</span>
                    <span>Foto do Catálogo</span>
                    <input type="file" id="tm-insp-photo-input" accept="image/*" hidden />
                  </label>
                </div>
              </div>
              <div class="material-inspector__section material-inspector__section--grow">
                <label for="tm-insp-item-obs" class="field__label">Observação do item</label>
                <textarea id="tm-insp-item-obs" class="input textarea material-inspector__textarea" rows="4" placeholder="Observação específica deste item..." disabled></textarea>
              </div>
            </div>
          </aside>
        </div>

        <div id="tm-fb" class="form-feedback saida-pdv-feedback"></div>

        <div class="modal__footer saida-pdv-footer">
          <div class="saida-pdv-footer__hints hide-sm">
            <span><kbd class="kbd-hint">Ctrl+Enter</kbd> Buscar</span>
            <span><kbd class="kbd-hint">F4</kbd> Observação</span>
            <span><kbd class="kbd-hint">F5</kbd> ${isEntrada ? 'Fornecedor' : 'Colaborador'}</span>
            <span><kbd class="kbd-hint">F2</kbd> Finalizar</span>
          </div>
          <button type="submit" class="btn ${isEntrada ? 'btn--success' : 'btn--primary'}" id="tm-submit">
            <span id="tm-submit-label">${isEntrada ? 'Finalizar Entrada' : 'Finalizar Saída'}</span>
            <kbd class="kbd-hint hide-sm">F2</kbd>
          </button>
        </div>

        <!-- SUB-OVERLAY: OBSERVAÇÃO (F4) -->
        <div class="saida-suboverlay saida-suboverlay--center" id="tm-obs-overlay" hidden>
          <div class="saida-suboverlay__card saida-suboverlay__card--sm">
            <div class="saida-suboverlay__head">
              <div><h3 class="saida-suboverlay__title">Observação Geral</h3></div>
              <button type="button" class="icon-btn" id="tm-obs-close">${ICONS.close}</button>
            </div>
            <div class="saida-suboverlay__body">
              <textarea id="tm-obs-input" class="input textarea" rows="4" placeholder="Ex: NF 1234, Frente B..." data-custom-enter="1"></textarea>
            </div>
            <div class="saida-suboverlay__foot">
              <button type="button" class="btn btn--ghost btn--sm" id="tm-obs-clear">Limpar</button>
              <button type="button" class="btn btn--primary btn--sm" id="tm-obs-save">Concluir</button>
            </div>
          </div>
        </div>

        <!-- SUB-OVERLAY: FORNECEDOR OU COLABORADOR (F5) -->
        <div class="saida-suboverlay saida-suboverlay--center" id="tm-partner-overlay" hidden>
          <div class="saida-suboverlay__card saida-suboverlay__card--sm">
            <div class="saida-suboverlay__head">
              <div><h3 class="saida-suboverlay__title">${
                isEntrada ? 'Fornecedor / Origem' : 'Selecionar Colaborador'
              }</h3></div>
              <button type="button" class="icon-btn" id="tm-partner-close">${ICONS.close}</button>
            </div>
            ${
              isEntrada
                ? `
              <div class="saida-suboverlay__body">
                <input type="text" id="tm-forn-input" class="input" placeholder="Ex: Distribuidora Tigre, NF 4521..." data-custom-enter="1" />
              </div>
              <div class="saida-suboverlay__foot">
                <button type="button" class="btn btn--primary btn--sm" id="tm-forn-save">Concluir</button>
              </div>
            `
                : `
              <div class="saida-suboverlay__search">
                <div class="search-box" style="max-width:none;">
                  <span class="search-box__icon">${ICONS.search}</span>
                  <input type="text" id="tm-colab-search" class="input input--search" placeholder="Buscar colaborador..." autocomplete="off" data-custom-enter="1" />
                </div>
              </div>
              <div class="saida-colab-list" id="tm-colab-list" role="listbox"></div>
            `
            }
          </div>
        </div>
      </form>
    `,
    onMount(modal) {
      modal.dataset.f2Submit = '1';
      modal.classList.add('modal--saida-pdv');

      const form = modal.querySelector('#tubo-mov-form');
      const voltarBtn = modal.querySelector('#tm-nav-voltar');
      const obsNavBtn = modal.querySelector('#tm-nav-obs');
      const obsDotEl = modal.querySelector('#tm-obs-dot');
      const partnerNavBtn = modal.querySelector('#tm-nav-partner');
      const selectedPartnerEl = modal.querySelector('#tm-selected-partner');
      const fotosInput = modal.querySelector('#tm-fotos-input');
      const fotosCountEl = modal.querySelector('#tm-fotos-count');
      const configNavBtn = modal.querySelector('#tm-nav-config');
      const configMenu = modal.querySelector('#tm-config-menu');
      const configClearBtn = modal.querySelector('#tm-config-clear');
      const dataInput = modal.querySelector('#tm-data');

      const searchInput = modal.querySelector('#tm-item-search');
      const acDropdown = modal.querySelector('#tm-ac-dropdown');
      const qtyInput = modal.querySelector('#tm-item-qty');
      const unitLabelEl = modal.querySelector('#tm-item-unit');
      const confirmItemBtn = modal.querySelector('#tm-item-confirm');
      const addbarHintEl = modal.querySelector('#tm-addbar-hint');

      const listEl = modal.querySelector('#tm-list');
      const countEl = modal.querySelector('#tm-count');
      const submitBtn = modal.querySelector('#tm-submit');
      const submitLabelEl = modal.querySelector('#tm-submit-label');
      const feedback = modal.querySelector('#tm-fb');

      const obsOverlay = modal.querySelector('#tm-obs-overlay');
      const obsInput = modal.querySelector('#tm-obs-input');
      const partnerOverlay = modal.querySelector('#tm-partner-overlay');

      const inspEyebrow = modal.querySelector('#tm-insp-eyebrow');
      const inspTitle = modal.querySelector('#tm-insp-title');
      const inspMeta = modal.querySelector('#tm-insp-meta');
      const inspPhotoStage = modal.querySelector('#tm-insp-photo-stage');
      const inspPhotoLabel = modal.querySelector('#tm-insp-photo-label');
      const inspPhotoInput = modal.querySelector('#tm-insp-photo-input');
      const inspItemObs = modal.querySelector('#tm-insp-item-obs');

      let selectedTubo = null;
      let acResults = [];
      let acActiveIdx = 0;
      let acOpen = false;

      const focusSearch = (selectAll = false) => {
        requestAnimationFrame(() => {
          searchInput.focus();
          if (selectAll && typeof searchInput.select === 'function') searchInput.select();
        });
      };

      const setHint = (text = '', isError = false) => {
        addbarHintEl.textContent = text;
        addbarHintEl.className = isError
          ? 'saida-addbar__status saida-addbar__status--error'
          : 'saida-addbar__status';
      };

      const getRemainingForSaida = (tuboId, excludeUid = null) => {
        const t = tuboById.get(tuboId);
        if (!t) return 0;
        const used = itemsState.reduce(
          (acc, it) => (it.tubo_id === tuboId && it.uid !== excludeUid ? acc + it.quantidade : acc),
          0
        );
        return Number(Math.max(0, Number(t.quantidade_atual) - used).toFixed(2));
      };

      const renderTopNav = () => {
        const hasObs = Boolean(notaObservacao.trim());
        obsDotEl.hidden = !hasObs;
        obsNavBtn.classList.toggle('saida-topnav__btn--filled', hasObs);

        if (isEntrada) {
          partnerNavBtn.classList.toggle('saida-topnav__btn--filled', Boolean(fornecedorVal));
          selectedPartnerEl.innerHTML = fornecedorVal
            ? `<span class="tag">${escapeHtml(fornecedorVal)}</span>`
            : '';
          if (fotosCountEl) {
            fotosCountEl.textContent =
              pendingSharedPhotos.length > 0 ? `(${pendingSharedPhotos.length})` : '';
          }
        } else {
          const func = selectedFuncId ? funcById.get(selectedFuncId) : null;
          partnerNavBtn.classList.toggle('saida-topnav__btn--filled', Boolean(func));
          selectedPartnerEl.innerHTML = func
            ? `<span class="saida-colab-chip"><span class="saida-colab-chip__name">${escapeHtml(
                func.nome
              )}</span>${func.cargo ? `<span class="cargo-inline">${escapeHtml(func.cargo)}</span>` : ''}</span>`
            : '';
        }
      };

      if (fotosInput) {
        fotosInput.addEventListener('change', (e) => {
          const files = Array.from(e.target.files || []);
          files.forEach((f) => pendingSharedPhotos.push(f));
          fotosInput.value = '';
          renderTopNav();
          showToast(`${pendingSharedPhotos.length} foto(s) pronta(s) para envio.`, 'info');
        });
      }

      configNavBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        configMenu.hidden = !configMenu.hidden;
      });
      modal.addEventListener('click', (e) => {
        if (!configMenu.hidden && !e.target.closest('.saida-config-anchor')) {
          configMenu.hidden = true;
        }
      });
      configClearBtn.addEventListener('click', () => {
        configMenu.hidden = true;
        itemsState.length = 0;
        activeItemUid = null;
        renderListAndInspector();
        focusSearch(false);
      });

      // Observação overlay (F4)
      const openObs = () => {
        configMenu.hidden = true;
        partnerOverlay.hidden = true;
        obsInput.value = notaObservacao;
        obsOverlay.hidden = false;
        requestAnimationFrame(() => obsInput.focus());
      };
      const closeObs = (save = true) => {
        if (save) notaObservacao = obsInput.value.trim();
        obsOverlay.hidden = true;
        renderTopNav();
        focusSearch(false);
      };
      obsNavBtn.addEventListener('click', openObs);
      modal.querySelector('#tm-obs-close').addEventListener('click', () => closeObs(true));
      modal.querySelector('#tm-obs-save').addEventListener('click', () => closeObs(true));
      modal.querySelector('#tm-obs-clear').addEventListener('click', () => {
        obsInput.value = '';
        notaObservacao = '';
        renderTopNav();
      });

      // Partner overlay (F5)
      const openPartner = () => {
        configMenu.hidden = true;
        obsOverlay.hidden = true;
        partnerOverlay.hidden = false;
        if (isEntrada) {
          const inp = modal.querySelector('#tm-forn-input');
          inp.value = fornecedorVal;
          requestAnimationFrame(() => inp.focus());
        } else {
          const inp = modal.querySelector('#tm-colab-search');
          inp.value = '';
          renderColabList();
          requestAnimationFrame(() => inp.focus());
        }
      };
      const closePartner = () => {
        partnerOverlay.hidden = true;
        renderTopNav();
        focusSearch(false);
      };
      partnerNavBtn.addEventListener('click', openPartner);
      modal.querySelector('#tm-partner-close').addEventListener('click', closePartner);

      const renderColabList = () => {
        if (isEntrada) return;
        const colabSearch = modal.querySelector('#tm-colab-search');
        const colabListEl = modal.querySelector('#tm-colab-list');
        const q = normalizeSearchText(colabSearch.value);
        const matches = funcionarios.filter((f) =>
          normalizeSearchText(`${f.nome} ${f.cargo || ''} ${f.matricula || ''}`).includes(q)
        );
        colabListEl.innerHTML =
          matches.length === 0
            ? `<div class="saida-colab-empty">Nenhum colaborador encontrado.</div>`
            : matches
                .map(
                  (f) => `
              <button type="button" class="saida-colab-option ${
                f.id === selectedFuncId ? 'saida-colab-option--selected' : ''
              }" data-pick-colab="${escapeHtml(f.id)}">
                <div class="saida-colab-option__main">
                  <span class="cell-primary">${escapeHtml(f.nome)}</span>
                  ${f.cargo ? `<span class="cargo-inline">${escapeHtml(f.cargo)}</span>` : ''}
                </div>
              </button>
            `
                )
                .join('');
        colabListEl.querySelectorAll('[data-pick-colab]').forEach((b) => {
          b.addEventListener('click', () => {
            selectedFuncId = b.dataset.pickColab;
            closePartner();
          });
        });
      };

      if (isEntrada) {
        const fornInp = modal.querySelector('#tm-forn-input');
        const saveForn = () => {
          fornecedorVal = fornInp.value.trim();
          closePartner();
        };
        modal.querySelector('#tm-forn-save').addEventListener('click', saveForn);
        fornInp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            saveForn();
          }
        });
      } else {
        const colabSearch = modal.querySelector('#tm-colab-search');
        colabSearch.addEventListener('input', renderColabList);
        colabSearch.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            const first = modal.querySelector('[data-pick-colab]');
            if (first) first.click();
          }
        });
      }

      // Autocomplete
      const closeAc = () => {
        acOpen = false;
        acDropdown.hidden = true;
      };
      const renderAc = () => {
        acResults = filterTubosAutocomplete(availableTubos, searchInput.value);
        if (acActiveIdx >= acResults.length) acActiveIdx = 0;
        if (acResults.length === 0) {
          acDropdown.innerHTML = `<div class="saida-ac-empty">Nenhum tubo encontrado.</div>`;
          acDropdown.hidden = false;
          acOpen = true;
          return;
        }
        acDropdown.innerHTML = acResults
          .map((t, idx) => {
            const avail = isEntrada ? Number(t.quantidade_atual) : getRemainingForSaida(t.id);
            const codes = [t.codigo ? `Cód: ${t.codigo}` : null, t.codigo_barras ? `EAN: ${t.codigo_barras}` : null]
              .filter(Boolean)
              .join(' • ');
            return `
              <button type="button" class="saida-ac-option ${
                idx === acActiveIdx ? 'saida-ac-option--active' : ''
              }" data-ac-idx="${idx}">
                <div class="saida-ac-option__main">
                  <span class="cell-primary name-with-badge">
                    <span>${escapeHtml(t.nome)}</span>
                    ${renderMarcaInline(t.marca)}
                  </span>
                  ${codes ? `<span class="cell-secondary mono saida-ac-option__codes">${escapeHtml(codes)}</span>` : ''}
                </div>
                <span class="mono saida-ac-option__stock">
                  Saldo: ${escapeHtml(formatNumber(avail))} ${escapeHtml(t.unidade || 'un')}
                </span>
              </button>
            `;
          })
          .join('');
        acDropdown.hidden = false;
        acOpen = true;
        acDropdown.querySelectorAll('[data-ac-idx]').forEach((b) => {
          b.addEventListener('mousedown', (ev) => {
            ev.preventDefault();
            const chosen = acResults[Number(b.dataset.acIdx)];
            if (chosen) chooseTubo(chosen);
          });
        });
      };

      const chooseTubo = (tubo) => {
        selectedTubo = tubo;
        searchInput.value = tubo.nome;
        unitLabelEl.textContent = tubo.unidade || 'un';
        closeAc();
        const avail = isEntrada ? Number(tubo.quantidade_atual) : getRemainingForSaida(tubo.id);
        setHint(`Selecionado: ${tubo.nome} — Saldo: ${formatNumber(avail)} ${tubo.unidade || 'un'}`);
        if (!qtyInput.value) qtyInput.value = '1';
        qtyInput.focus();
        qtyInput.select();
      };

      const commitItem = () => {
        if (!selectedTubo && searchInput.value.trim()) {
          const matches = filterTubosAutocomplete(availableTubos, searchInput.value);
          if (matches.length > 0) selectedTubo = matches[0];
        }
        if (!selectedTubo) {
          setHint('Selecione um item de tubo antes de adicionar.', true);
          focusSearch(false);
          return;
        }
        const qty = Number(qtyInput.value);
        if (!Number.isFinite(qty) || qty <= 0) {
          setHint('Informe uma quantidade maior que zero.', true);
          qtyInput.focus();
          return;
        }
        if (!isEntrada) {
          const rem = getRemainingForSaida(selectedTubo.id);
          if (qty > rem) {
            setHint(`Saldo insuficiente. Disponível: ${formatNumber(rem)} ${selectedTubo.unidade || 'un'}.`, true);
            qtyInput.focus();
            return;
          }
        }
        itemSeq += 1;
        const uid = String(itemSeq);
        itemsState.push({
          uid,
          tubo_id: selectedTubo.id,
          quantidade: Number(qty.toFixed(2)),
          observacao: '',
        });
        activeItemUid = uid;
        selectedTubo = null;
        searchInput.value = '';
        qtyInput.value = '';
        unitLabelEl.textContent = 'un';
        closeAc();
        setHint('');
        renderListAndInspector();
        focusSearch(false);
      };

      searchInput.addEventListener('input', () => {
        selectedTubo = null;
        acActiveIdx = 0;
        if (searchInput.value.trim()) renderAc();
        else closeAc();
      });
      searchInput.addEventListener('blur', () => setTimeout(closeAc, 120));
      searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (!acOpen) renderAc();
          else if (acResults.length > 0) {
            acActiveIdx = (acActiveIdx + 1) % acResults.length;
            renderAc();
          }
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          if (acOpen && acResults.length > 0) {
            acActiveIdx = (acActiveIdx - 1 + acResults.length) % acResults.length;
            renderAc();
          }
        } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          if (selectedTubo && searchInput.value.trim() === selectedTubo.nome) {
            qtyInput.focus();
            qtyInput.select();
            return;
          }
          const matches = acOpen ? acResults : filterTubosAutocomplete(availableTubos, searchInput.value);
          const chosen = matches[acActiveIdx] || matches[0];
          if (chosen) chooseTubo(chosen);
        }
      });
      qtyInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          commitItem();
        }
      });
      confirmItemBtn.addEventListener('click', commitItem);

      const renderInspector = () => {
        const active = itemsState.find((i) => i.uid === activeItemUid) || null;
        if (!active) {
          inspEyebrow.textContent = 'Nenhum item selecionado';
          inspTitle.textContent = 'Adicione um item acima';
          inspMeta.style.display = 'none';
          inspPhotoLabel.style.display = 'none';
          inspPhotoStage.innerHTML = `<div class="material-inspector__photo-empty"><span class="material-inspector__photo-icon">${ICONS.camera}</span><strong>Sem item selecionado</strong></div>`;
          inspItemObs.value = '';
          inspItemObs.disabled = true;
          return;
        }
        const tubo = tuboById.get(active.tubo_id);
        inspEyebrow.textContent = `Item #${itemsState.indexOf(active) + 1}`;
        inspTitle.textContent = tubo ? tubo.nome : 'Item';
        inspPhotoLabel.style.display = 'inline-flex';
        inspItemObs.disabled = false;
        inspItemObs.value = active.observacao || '';
        if (tubo) {
          const chips = [
            tubo.codigo ? `Cód.: ${tubo.codigo}` : null,
            `Saldo atual: ${formatNumber(tubo.quantidade_atual)} ${tubo.unidade || 'un'}`,
            tubo.localizacao ? `Local: ${tubo.localizacao}` : null,
          ].filter(Boolean);
          inspMeta.innerHTML = chips
            .map((c) => `<span class="material-inspector__chip">${escapeHtml(c)}</span>`)
            .join('');
          inspMeta.style.display = 'flex';
          inspPhotoStage.innerHTML = tubo.foto_url
            ? `<a href="${escapeHtml(tubo.foto_url)}" target="_blank" rel="noopener" class="material-inspector__photo-link"><img src="${escapeHtml(
                tubo.foto_url
              )}" alt="Foto" class="material-inspector__photo-img" /></a>`
            : `<div class="material-inspector__photo-empty"><span class="material-inspector__photo-icon">${ICONS.camera}</span><strong>Sem foto cadastrada</strong></div>`;
        }
      };

      inspItemObs.addEventListener('input', () => {
        const active = itemsState.find((i) => i.uid === activeItemUid);
        if (active) active.observacao = inspItemObs.value;
      });
      inspPhotoInput.addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        const active = itemsState.find((i) => i.uid === activeItemUid);
        if (!file || !active) return;
        try {
          const url = await uploadNotaFoto(active.tubo_id, file, 'tubo');
          await updateCatalogFoto('tubos', active.tubo_id, url);
          const t = tuboById.get(active.tubo_id);
          if (t) t.foto_url = url;
          renderInspector();
          showToast('Foto salva no catálogo de Tubos!', 'success');
        } catch (err) {
          showToast(err.message || 'Erro ao enviar foto.', 'error');
        }
        inspPhotoInput.value = '';
      });

      const renderListAndInspector = () => {
        const total = itemsState.length;
        countEl.textContent = total === 1 ? '1 item' : `${total} itens`;
        if (!submitBtn.dataset.submitting) {
          const baseLbl = isEntrada ? 'Finalizar Entrada' : 'Finalizar Saída';
          submitLabelEl.textContent = total === 0 ? baseLbl : `${baseLbl} (${total})`;
        }
        if (total === 0) {
          activeItemUid = null;
          listEl.innerHTML = `<div class="saida-clean-empty"><p>Nenhum item adicionado ainda.</p><span>Digite o nome ou código acima e pressione <strong>Enter</strong>.</span></div>`;
          renderInspector();
          return;
        }
        if (!itemsState.some((i) => i.uid === activeItemUid)) {
          activeItemUid = itemsState[itemsState.length - 1].uid;
        }
        listEl.innerHTML = itemsState
          .map((item, idx) => {
            const t = tuboById.get(item.tubo_id) || {};
            const isActive = item.uid === activeItemUid;
            const isEditing = item.uid === editingQtyUid;
            return `
              <div class="saida-clean-row ${isActive ? 'saida-clean-row--active' : ''}" data-item-uid="${escapeHtml(
              item.uid
            )}">
                <div class="saida-clean-row__name">
                  <span class="saida-clean-row__num mono">${idx + 1}</span>
                  <span class="cell-primary name-with-badge">
                    <span>${escapeHtml(t.nome || 'Item')}</span>
                    ${renderMarcaInline(t.marca)}
                  </span>
                </div>
                <div class="saida-clean-row__right">
                  ${
                    isEditing
                      ? `<input type="number" class="input mono saida-clean-row__qty-edit" data-qty-edit="${escapeHtml(
                          item.uid
                        )}" step="any" min="0.01" value="${escapeHtml(String(item.quantidade))}" data-custom-enter="1" />`
                      : `<button type="button" class="saida-clean-row__qty mono" data-start-qty="${escapeHtml(
                          item.uid
                        )}">${escapeHtml(formatNumber(item.quantidade))} ${escapeHtml(
                          t.unidade || 'un'
                        )}</button>`
                  }
                  <button type="button" class="icon-btn icon-btn--danger" data-rem-uid="${escapeHtml(
                    item.uid
                  )}">${ICONS.close}</button>
                </div>
              </div>
            `;
          })
          .join('');

        listEl.querySelectorAll('.saida-clean-row').forEach((r) => {
          r.addEventListener('click', (e) => {
            if (e.target.closest('[data-rem-uid]') || e.target.closest('[data-qty-edit]')) return;
            activeItemUid = r.dataset.itemUid;
            renderListAndInspector();
          });
        });
        listEl.querySelectorAll('[data-start-qty]').forEach((b) => {
          b.addEventListener('click', (e) => {
            e.stopPropagation();
            editingQtyUid = b.dataset.startQty;
            renderListAndInspector();
            const inp = listEl.querySelector(`[data-qty-edit="${editingQtyUid}"]`);
            if (inp) {
              inp.focus();
              inp.select();
            }
          });
        });
        listEl.querySelectorAll('[data-qty-edit]').forEach((inp) => {
          const done = () => {
            const it = itemsState.find((x) => x.uid === inp.dataset.qtyEdit);
            const v = Number(inp.value);
            if (it && Number.isFinite(v) && v > 0) {
              if (isEntrada || v <= getRemainingForSaida(it.tubo_id, it.uid)) {
                it.quantidade = Number(v.toFixed(2));
              }
            }
            editingQtyUid = null;
            renderListAndInspector();
          };
          inp.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              done();
              focusSearch(false);
            }
          });
          inp.addEventListener('blur', done);
        });
        listEl.querySelectorAll('[data-rem-uid]').forEach((b) => {
          b.addEventListener('click', (e) => {
            e.stopPropagation();
            const idx = itemsState.findIndex((i) => i.uid === b.dataset.remUid);
            if (idx !== -1) itemsState.splice(idx, 1);
            renderListAndInspector();
          });
        });
        renderInspector();
      };

      const handleSubmit = async () => {
        if (submitBtn.dataset.submitting) return;
        feedback.className = 'form-feedback saida-pdv-feedback';
        feedback.textContent = '';

        if (selectedTubo && Number(qtyInput.value) > 0) {
          const prev = itemsState.length;
          commitItem();
          if (itemsState.length === prev) return;
        }
        if (itemsState.length === 0) {
          feedback.className = 'form-feedback form-feedback--error saida-pdv-feedback';
          feedback.textContent = 'Adicione pelo menos um item antes de finalizar.';
          focusSearch(false);
          return;
        }

        submitBtn.disabled = true;
        submitBtn.dataset.submitting = '1';
        submitLabelEl.textContent = 'Salvando...';

        try {
          let sharedPhotoUrls = [];
          if (isEntrada && pendingSharedPhotos.length > 0) {
            sharedPhotoUrls = await uploadMultiplasFotos('entrada-tubos', pendingSharedPhotos);
          }

          const rawDate = dataInput.value;
          const movDate =
            rawDate === initialDateValue ? new Date().toISOString() : rawDate;

          for (const item of itemsState) {
            const combinedObs = [notaObservacao, item.observacao].filter(Boolean).join(' — ');
            await registrarTuboMovimentacao({
              tipo,
              tubo_id: item.tubo_id,
              quantidade: item.quantidade,
              funcionario_id: isEntrada ? null : selectedFuncId || null,
              fornecedor: isEntrada ? fornecedorVal || null : null,
              observacao: combinedObs || null,
              data_movimentacao: movDate,
              fotos_urls: sharedPhotoUrls,
            });
          }

          closeModal();
          showToast(
            isEntrada
              ? 'Entrada de Tubos registrada com sucesso!'
              : 'Saída de Tubos registrada com sucesso!',
            'success'
          );
          await onRefresh(true);
        } catch (err) {
          feedback.className = 'form-feedback form-feedback--error saida-pdv-feedback';
          feedback.textContent = err.message || 'Erro ao registrar movimentação.';
          submitBtn.disabled = false;
          delete submitBtn.dataset.submitting;
          renderListAndInspector();
        }
      };

      form.addEventListener('submit', (e) => {
        e.preventDefault();
        handleSubmit();
      });
      voltarBtn.addEventListener('click', closeModal);

      const onKey = (e) => {
        if (!document.body.contains(modal)) {
          document.removeEventListener('keydown', onKey);
          return;
        }
        if (e.key === 'F2') {
          e.preventDefault();
          handleSubmit();
        } else if (e.key === 'F4') {
          e.preventDefault();
          openObs();
        } else if (e.key === 'F5') {
          e.preventDefault();
          openPartner();
        } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          focusSearch(true);
        }
      };
      document.addEventListener('keydown', onKey);

      renderTopNav();
      renderListAndInspector();
      focusSearch(false);
    },
  });
}

// ============================================================================
// EXCLUSÃO E ESTORNO DE TUBOS + ATALHOS DE TECLADO
// ============================================================================

export function handleDeleteTubo(tubo, ctx) {
  openModal({
    title: 'Excluir item de Tubos?',
    subtitle: 'Esta ação remove o item permanentemente do Estoque de Tubos.',
    size: 'sm',
    bodyHtml: `
      <p class="confirm-text">
        Deseja excluir <strong>${escapeHtml(tubo.nome)}</strong> do Estoque de Tubos?
      </p>
      <div id="del-tubo-fb" class="form-feedback"></div>
      <div class="modal__footer">
        <button type="button" class="btn btn--secondary" id="del-tubo-cancel">Cancelar</button>
        <button type="button" class="btn btn--danger" id="del-tubo-confirm">Excluir</button>
      </div>
    `,
    onMount(modal) {
      modal.querySelector('#del-tubo-cancel').addEventListener('click', closeModal);
      modal.querySelector('#del-tubo-confirm').addEventListener('click', async () => {
        const btn = modal.querySelector('#del-tubo-confirm');
        const fb = modal.querySelector('#del-tubo-fb');
        btn.disabled = true;
        btn.textContent = 'Excluindo...';
        try {
          await deleteTubo(tubo.id);
          closeModal();
          showToast('Item removido do Estoque de Tubos.', 'success');
          await ctx.onRefresh(true);
        } catch (err) {
          fb.className = 'form-feedback form-feedback--error';
          fb.textContent = err.message || 'Erro ao excluir item.';
          btn.disabled = false;
          btn.textContent = 'Excluir';
        }
      });
    },
  });
}

function confirmEstornarTuboMov(movId, tipoLabel, ctx) {
  openModal({
    title: `Estornar ${tipoLabel} de Tubos?`,
    subtitle: 'Esta ação reverte a quantidade movimentada no saldo atual do item.',
    size: 'sm',
    bodyHtml: `
      <p class="confirm-text">
        Tem certeza que deseja estornar esta <strong>${escapeHtml(tipoLabel)}</strong>?
      </p>
      <div id="est-tubo-fb" class="form-feedback"></div>
      <div class="modal__footer">
        <button type="button" class="btn btn--secondary" id="est-tubo-cancel">Cancelar</button>
        <button type="button" class="btn btn--danger" id="est-tubo-confirm">Sim, Estornar</button>
      </div>
    `,
    onMount(modal) {
      modal.querySelector('#est-tubo-cancel').addEventListener('click', closeModal);
      modal.querySelector('#est-tubo-confirm').addEventListener('click', async () => {
        const btn = modal.querySelector('#est-tubo-confirm');
        const fb = modal.querySelector('#est-tubo-fb');
        btn.disabled = true;
        btn.textContent = 'Estornando...';
        try {
          await estornarTuboMovimentacao(movId);
          closeModal();
          showToast('Movimentação de tubo estornada.', 'success');
          await ctx.onRefresh(true);
        } catch (err) {
          fb.className = 'form-feedback form-feedback--error';
          fb.textContent = err.message || 'Erro ao estornar.';
          btn.disabled = false;
          btn.textContent = 'Sim, Estornar';
        }
      });
    },
  });
}

export function handleTubosShortcut(key, ctx) {
  const { state } = ctx;
  if (key === 'F2') {
    openTuboModal(null, ctx);
    return true;
  }
  if (key === 'F3') {
    const tubo = (state.tubos || []).find((t) => t.id === state.selectedTuboId);
    if (tubo) {
      openTuboModal(tubo, ctx, 'dados');
    } else {
      showToast('Selecione um item da lista de Tubos para editar com F3.', 'info');
    }
    return true;
  }
  if (key === 'Delete') {
    const tubo = (state.tubos || []).find((t) => t.id === state.selectedTuboId);
    if (!tubo) {
      showToast('Selecione um item da lista de Tubos para excluir com Delete.', 'info');
      return true;
    }
    if (!hasPermission(state.user.cargo, 'deleteRecords')) {
      showToast('Seu cargo não tem permissão para excluir itens.', 'warning');
      return true;
    }
    handleDeleteTubo(tubo, ctx);
    return true;
  }
  return false;
}
