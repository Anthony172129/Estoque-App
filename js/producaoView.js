/**
 * Estoque-App — Módulo Produção (Encarregados, Supervisores e Almoxarife)
 * Top Tabs: Requisições | Estoque (somente visualização: Materiais + EPIs) | Colaboradores
 */

import { ICONS } from './icons.js';
import { hasPermission, isAppAdmin } from './roles.js';
import {
  saveProducaoRequisicao,
  atualizarStatusProducaoRequisicao,
  deleteProducaoRequisicao,
  saveFuncionario,
} from './dataService.js';
import {
  getCategoriasByEscopo,
  filterItemsByCategoria,
  renderCategoriaSubcategoriaCell,
} from './categoriasUi.js';
import {
  escapeHtml,
  normalizeSearchText,
  formatNumber,
  formatDateTime,
  compareByDateTimeDesc,
  renderRoleBadge,
  renderStockStatusBadge,
  renderMarcaInline,
  showToast,
  openModal,
  closeModal,
  bindDoubleClickEdit,
  bindSwipeTabs,
  applyTabSlideAnimation,
  openRowActionMenu,
  closeRowActionMenu,
} from './ui.js';

const REQ_STATUS_META = {
  pendente: { label: 'Pendente', cls: 'status-pill--warning' },
  aprovada: { label: 'Aprovada', cls: 'status-pill--info' },
  atendida: { label: 'Atendida', cls: 'status-pill--ok' },
  cancelada: { label: 'Cancelada', cls: 'status-pill--danger' },
};

function formatReqNumero(numero) {
  if (numero === undefined || numero === null || numero === '') return '#----';
  return `#${String(numero).padStart(4, '0')}`;
}

export function renderProducaoView(container, ctx, slideDirection = null) {
  closeRowActionMenu();
  const { state } = ctx;
  const validTabs = ['requisicoes', 'estoque', 'colaboradores'];
  const activeTab = validTabs.includes(state.producaoSubTab)
    ? state.producaoSubTab
    : 'requisicoes';
  const canManageReq = hasPermission(state.user.cargo, 'manageRequisicoes');
  const canManageAllColab = hasPermission(state.user.cargo, 'editAllProducaoColaboradores');

  const pendentesCount = (state.requisicoes || []).filter(
    (r) => r.status === 'pendente'
  ).length;
  const visibleColabsCount = getVisibleProducaoColaboradores(state, canManageAllColab).length;

  let bodyMarkup = '';
  if (activeTab === 'requisicoes') {
    bodyMarkup = renderRequisicoesMarkup(state, canManageReq);
  } else if (activeTab === 'estoque') {
    bodyMarkup = renderEstoqueReadOnlyMarkup(state);
  } else {
    bodyMarkup = renderColaboradoresProducaoMarkup(state, canManageAllColab);
  }

  container.innerHTML = `
    <section class="page">
      <div class="page-header page-header--stacked">
        <h1 class="page-title">Produção</h1>
      </div>

      <div class="top-tabs" role="tablist" aria-label="Áreas de Produção">
        <button
          type="button"
          class="top-tab ${activeTab === 'requisicoes' ? 'top-tab--active' : ''}"
          data-producao-tab="requisicoes"
          role="tab"
          aria-selected="${activeTab === 'requisicoes'}"
        >
          Requisições
          <span class="count-pill ${pendentesCount > 0 ? 'count-pill--warn' : ''}">${
    pendentesCount > 0 ? pendentesCount : (state.requisicoes || []).length
  }</span>
        </button>
        <button
          type="button"
          class="top-tab ${activeTab === 'estoque' ? 'top-tab--active' : ''}"
          data-producao-tab="estoque"
          role="tab"
          aria-selected="${activeTab === 'estoque'}"
        >
          Estoque
          <span class="count-pill">${
            (state.materiais || []).length + (state.epis || []).length
          }</span>
        </button>
        <button
          type="button"
          class="top-tab ${activeTab === 'colaboradores' ? 'top-tab--active' : ''}"
          data-producao-tab="colaboradores"
          role="tab"
          aria-selected="${activeTab === 'colaboradores'}"
        >
          Colaboradores
          <span class="count-pill">${visibleColabsCount}</span>
        </button>
      </div>

      <div id="producao-panel-body">
        ${bodyMarkup}
      </div>
    </section>
  `;

  const switchProducaoTab = (nextTab, dir = null) => {
    if (!nextTab || nextTab === state.producaoSubTab) return;
    state.producaoSubTab = nextTab;
    renderProducaoView(container, ctx, dir);
  };

  container.querySelectorAll('[data-producao-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextTab = btn.dataset.producaoTab;
      if (nextTab === activeTab) return;
      const curIdx = validTabs.indexOf(activeTab);
      const nextIdx = validTabs.indexOf(nextTab);
      const dir = nextIdx > curIdx ? 'left' : 'right';
      switchProducaoTab(nextTab, dir);
    });
  });

  const panel = container.querySelector('#producao-panel-body');
  if (slideDirection) {
    applyTabSlideAnimation(panel, slideDirection);
    const activeTabBtn = container.querySelector('.top-tab--active');
    if (activeTabBtn && typeof activeTabBtn.scrollIntoView === 'function') {
      activeTabBtn.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
    }
  }
  bindSwipeTabs(panel, {
    tabs: validTabs,
    currentTab: activeTab,
    onChangeTab: (nextTab, dir) => switchProducaoTab(nextTab, dir),
  });

  if (activeTab === 'requisicoes') {
    bindRequisicoesEvents(container, ctx, canManageReq);
  } else if (activeTab === 'estoque') {
    bindEstoqueReadOnlyEvents(container, ctx);
  } else {
    bindColaboradoresProducaoEvents(container, ctx, canManageAllColab);
  }
}

export function handleProducaoShortcut(key, ctx) {
  const { state } = ctx;
  const activeTab = state.producaoSubTab || 'requisicoes';
  if (key === 'F2') {
    if (activeTab === 'requisicoes') {
      openRequisicaoModal(null, ctx);
      return true;
    }
    if (
      activeTab === 'colaboradores' &&
      hasPermission(state.user.cargo, 'editAllProducaoColaboradores') &&
      typeof ctx.onOpenColaborador === 'function'
    ) {
      ctx.onOpenColaborador(null, 'dados');
      return true;
    }
  }
  return false;
}

// ============================================================================
// ABA 1: REQUISIÇÕES (Pedidos de Ferramentas, Materiais, EPIs e Outros)
// ============================================================================

function getFilteredRequisicoes(state) {
  const q = normalizeSearchText(state.filters.reqSearch || '');
  const statusFilter = state.filters.reqStatus || 'all';

  return (state.requisicoes || [])
    .filter((req) => {
      if (statusFilter !== 'all' && req.status !== statusFilter) return false;
      if (!q) return true;
      const numStr = formatReqNumero(req.numero);
      const solNome =
        (req.solicitante_profile && req.solicitante_profile.nome) || req.solicitante_nome || '';
      const itensText = (req.itens || [])
        .map((i) => `${i.descricao || ''} ${i.observacao || ''}`)
        .join(' ');
      const hay = normalizeSearchText(
        `${numStr} ${solNome} ${req.frente_obra || ''} ${req.observacao || ''} ${
          req.resposta_almoxarifado || ''
        } ${itensText}`
      );
      return hay.includes(q);
    })
    .sort((a, b) => compareByDateTimeDesc(a, b, 'created_at'));
}

function renderRequisicoesMarkup(state, canManageReq) {
  const filtered = getFilteredRequisicoes(state);
  const schemaNotice = !state.requisicoesSchemaReady
    ? `
      <div class="demo-banner" style="border-radius: var(--radius-md); border: 1px solid var(--border); margin-bottom: 12px;">
        <div class="demo-banner__text">
          <span class="demo-banner__dot"></span>
          <span>Execute o SQL <code>supabase/migration_producao_kits_variados.sql</code> no Supabase para ativar as Requisições de Produção.</span>
        </div>
      </div>
    `
    : '';

  return `
    ${schemaNotice}
    <div class="panel">
      <div class="panel-actions-bar">
        <button type="button" class="btn btn--primary" id="btn-nova-req">
          <span class="btn__icon">${ICONS.plus}</span>
          <span>Nova Requisição</span>
          <kbd class="kbd-hint hide-sm">F2</kbd>
        </button>
        <button type="button" class="btn btn--secondary" id="btn-refresh-req">
          <span class="btn__icon">${ICONS.refresh}</span>
          <span>Atualizar</span>
        </button>
      </div>

      <div class="toolbar">
        <div class="search-box">
          <span class="search-box__icon">${ICONS.search}</span>
          <input
            type="search"
            id="req-search"
            class="input input--search"
            placeholder="Buscar por número, solicitante, frente ou item..."
            value="${escapeHtml(state.filters.reqSearch || '')}"
          />
        </div>

        <select id="req-status-filter" class="input select-compact" aria-label="Filtrar status da requisição">
          <option value="all" ${
            (state.filters.reqStatus || 'all') === 'all' ? 'selected' : ''
          }>Todos os status</option>
          <option value="pendente" ${
            state.filters.reqStatus === 'pendente' ? 'selected' : ''
          }>Pendentes</option>
          <option value="aprovada" ${
            state.filters.reqStatus === 'aprovada' ? 'selected' : ''
          }>Aprovadas</option>
          <option value="atendida" ${
            state.filters.reqStatus === 'atendida' ? 'selected' : ''
          }>Atendidas</option>
          <option value="cancelada" ${
            state.filters.reqStatus === 'cancelada' ? 'selected' : ''
          }>Canceladas</option>
        </select>
      </div>

      ${
        filtered.length === 0
          ? `
        <div class="empty-state">
          <div class="empty-state__icon">${ICONS.producao}</div>
          <h3>Nenhuma requisição encontrada</h3>
          <p>
            Crie uma nova requisição para solicitar ferramentas, materiais, EPIs ou outros itens ao almoxarifado.
          </p>
        </div>
      `
          : `
        <div class="notas-list">
          ${filtered.map((req) => renderRequisicaoCard(req, state, canManageReq)).join('')}
        </div>
      `
      }
    </div>
  `;
}

function renderRequisicaoCard(req, state, canManageReq) {
  const isExpanded = state.expandedReqIds.has(req.id);
  const statusMeta = REQ_STATUS_META[req.status] || REQ_STATUS_META.pendente;
  const solNome =
    (req.solicitante_profile && req.solicitante_profile.nome) ||
    req.solicitante_nome ||
    'Solicitante';
  const solCargo = req.solicitante_profile ? req.solicitante_profile.cargo : null;
  const itens = req.itens || [];
  const itemCountLabel = itens.length === 1 ? '1 item' : `${itens.length} itens`;
  const previewText = itens
    .slice(0, 3)
    .map((i) => `${formatNumber(i.quantidade)} ${i.unidade || 'un'} ${i.descricao}`)
    .join(' • ');
  const extraCount = itens.length > 3 ? ` +${itens.length - 3}` : '';

  const isOwner = req.solicitante_id && req.solicitante_id === state.user.id;
  const canEdit = (isOwner && req.status === 'pendente') || isAppAdmin(state.user.cargo);
  const canCancel =
    (isOwner && req.status === 'pendente') ||
    (canManageReq && (req.status === 'pendente' || req.status === 'aprovada'));
  const canDelete = (isOwner && req.status === 'pendente') || isAppAdmin(state.user.cargo);

  return `
    <article
      class="nota-card ${isExpanded ? 'nota-card--expanded' : ''}"
      data-req-id="${escapeHtml(req.id)}"
    >
      <div class="nota-card__header">
        <button
          type="button"
          class="nota-card__toggle"
          data-toggle-req="${escapeHtml(req.id)}"
          aria-expanded="${isExpanded ? 'true' : 'false'}"
          aria-label="Expandir ou recolher requisição ${escapeHtml(formatReqNumero(req.numero))}"
        >
          <span class="nota-card__chevron">${ICONS.chevronRight}</span>
          <span class="nota-num mono">${escapeHtml(formatReqNumero(req.numero))}</span>
          <div class="nota-card__summary">
            <div class="nota-card__title-row">
              <span class="cell-primary">${escapeHtml(solNome)}</span>
              ${solCargo ? renderRoleBadge(solCargo, { short: true }) : ''}
              <span class="status-pill ${statusMeta.cls}">${escapeHtml(statusMeta.label)}</span>
              ${
                req.prioridade === 'urgente'
                  ? '<span class="status-pill status-pill--danger">Urgente</span>'
                  : ''
              }
              <span class="nota-count-pill mono">${escapeHtml(itemCountLabel)}</span>
              ${
                req.frente_obra
                  ? `<span class="tag">${escapeHtml(req.frente_obra)}</span>`
                  : ''
              }
            </div>
            <div class="nota-card__sub">
              <span>${escapeHtml(formatDateTime(req.created_at))}</span>
              ${
                previewText
                  ? `<span class="nota-card__sep">•</span><span class="nota-card__preview">${escapeHtml(
                      previewText
                    )}${escapeHtml(extraCount)}</span>`
                  : ''
              }
            </div>
          </div>
        </button>

        <div class="nota-card__actions">
          ${
            canManageReq && req.status === 'pendente'
              ? `
            <button
              type="button"
              class="btn btn--secondary btn--xs"
              data-req-status-action="aprovada"
              data-req-action-id="${escapeHtml(req.id)}"
            >
              Aprovar
            </button>
          `
              : ''
          }
          ${
            canManageReq && (req.status === 'pendente' || req.status === 'aprovada')
              ? `
            <button
              type="button"
              class="btn btn--primary btn--xs"
              data-req-status-action="atendida"
              data-req-action-id="${escapeHtml(req.id)}"
            >
              Atender
            </button>
          `
              : ''
          }
          ${
            canEdit || canCancel || canDelete
              ? `
            <button
              type="button"
              class="icon-btn"
              data-req-options="${escapeHtml(req.id)}"
              aria-label="Opções da requisição"
              title="Opções"
            >
              ${ICONS.moreVertical}
            </button>
          `
              : ''
          }
        </div>
      </div>

      <div class="nota-card__collapse">
        <div class="nota-card__collapse-inner">
          <div class="nota-card__body">
            <div class="table-wrap">
              <table class="data-table data-table--compact">
                <thead>
                  <tr>
                    <th>Tipo</th>
                    <th>Item Solicitado</th>
                    <th class="col-num">Quantidade</th>
                    <th>Observação</th>
                  </tr>
                </thead>
                <tbody>
                  ${itens
                    .map((item) => {
                      const origemLabel =
                        item.origem === 'material'
                          ? 'Material'
                          : item.origem === 'epi'
                          ? 'EPI'
                          : 'Outro';
                      const origemCls =
                        item.origem === 'epi'
                          ? 'status-pill--info'
                          : item.origem === 'material'
                          ? 'status-pill--ok'
                          : 'status-pill--muted';
                      return `
                        <tr>
                          <td><span class="status-pill ${origemCls}">${origemLabel}</span></td>
                          <td class="cell-primary">${escapeHtml(item.descricao)}</td>
                          <td class="col-num mono">${escapeHtml(
                            formatNumber(item.quantidade)
                          )} <span class="unit-label">${escapeHtml(item.unidade || 'un')}</span></td>
                          <td class="cell-secondary">${escapeHtml(item.observacao || '—')}</td>
                        </tr>
                      `;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>

            ${
              req.observacao || req.resposta_almoxarifado
                ? `
              <div class="nota-card__foot">
                <div class="nota-card__foot-meta">
                  ${
                    req.observacao
                      ? `<span><strong>Obs. solicitante:</strong> ${escapeHtml(
                          req.observacao
                        )}</span>`
                      : ''
                  }
                  ${
                    req.resposta_almoxarifado
                      ? `<span><strong>Retorno:</strong> ${escapeHtml(
                          req.resposta_almoxarifado
                        )}${
                          req.atendido_por_profile
                            ? ` (${escapeHtml(req.atendido_por_profile.nome)})`
                            : ''
                        }</span>`
                      : ''
                  }
                </div>
              </div>
            `
                : ''
            }
          </div>
        </div>
      </div>
    </article>
  `;
}

function bindRequisicoesEvents(container, ctx, canManageReq) {
  const { state } = ctx;

  const btnNova = container.querySelector('#btn-nova-req');
  if (btnNova) btnNova.addEventListener('click', () => openRequisicaoModal(null, ctx));

  const btnRefresh = container.querySelector('#btn-refresh-req');
  if (btnRefresh) btnRefresh.addEventListener('click', () => ctx.onRefresh(true));

  const searchInput = container.querySelector('#req-search');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      state.filters.reqSearch = e.target.value;
      const pos = e.target.selectionStart;
      renderProducaoView(container, ctx);
      const next = container.querySelector('#req-search');
      if (next) {
        next.focus();
        next.setSelectionRange(pos, pos);
      }
    });
  }

  const statusSelect = container.querySelector('#req-status-filter');
  if (statusSelect) {
    statusSelect.addEventListener('change', (e) => {
      state.filters.reqStatus = e.target.value;
      renderProducaoView(container, ctx);
    });
  }

  container.querySelectorAll('[data-toggle-req]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.toggleReq;
      const card = container.querySelector(`[data-req-id="${CSS.escape(id)}"]`);
      const expanded = state.expandedReqIds.has(id);
      if (expanded) {
        state.expandedReqIds.delete(id);
      } else {
        state.expandedReqIds.add(id);
      }
      if (card) card.classList.toggle('nota-card--expanded', !expanded);
      btn.setAttribute('aria-expanded', !expanded ? 'true' : 'false');
    });
  });

  container.querySelectorAll('[data-req-status-action]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.dataset.reqActionId;
      const nextStatus = btn.dataset.reqStatusAction;
      const req = (state.requisicoes || []).find((r) => r.id === id);
      if (req) openRequisicaoStatusModal(req, nextStatus, ctx);
    });
  });

  container.querySelectorAll('[data-req-options]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.dataset.reqOptions;
      const req = (state.requisicoes || []).find((r) => r.id === id);
      if (!req) return;
      const isOwner = req.solicitante_id && req.solicitante_id === state.user.id;
      const canEdit = (isOwner && req.status === 'pendente') || isAppAdmin(state.user.cargo);
      const canCancel =
        (isOwner && req.status === 'pendente') ||
        (canManageReq && (req.status === 'pendente' || req.status === 'aprovada'));
      const canDelete = (isOwner && req.status === 'pendente') || isAppAdmin(state.user.cargo);

      const items = [];
      if (canEdit) {
        items.push({
          label: 'Editar',
          icon: ICONS.edit,
          onClick: () => openRequisicaoModal(req, ctx),
        });
      }
      if (canCancel) {
        items.push({
          label: 'Cancelar requisição',
          icon: ICONS.close,
          danger: true,
          onClick: () => openRequisicaoStatusModal(req, 'cancelada', ctx),
        });
      }
      if (canDelete) {
        items.push({
          label: 'Excluir',
          icon: ICONS.trash,
          danger: true,
          onClick: () => confirmDeleteRequisicao(req, ctx),
        });
      }
      openRowActionMenu({ anchorEl: btn, items });
    });
  });

  container.querySelectorAll('[data-req-id]').forEach((card) => {
    bindDoubleClickEdit(card, () => {
      const req = (state.requisicoes || []).find((r) => r.id === card.dataset.reqId);
      if (!req) return;
      const isOwner = req.solicitante_id && req.solicitante_id === state.user.id;
      if ((isOwner && req.status === 'pendente') || isAppAdmin(state.user.cargo)) {
        openRequisicaoModal(req, ctx);
      }
    });
  });
}

function openRequisicaoModal(existing, ctx) {
  const { state } = ctx;
  const isEdit = Boolean(existing);
  const materiais = state.materiais || [];
  const epis = state.epis || [];

  const rows =
    isEdit && Array.isArray(existing.itens) && existing.itens.length > 0
      ? existing.itens.map((i) => ({
          origem: i.origem || 'material',
          material_id: i.material_id || '',
          epi_id: i.epi_id || '',
          descricao: i.descricao || '',
          unidade: i.unidade || 'un',
          quantidade: Number(i.quantidade) || 1,
          observacao: i.observacao || '',
        }))
      : [
          {
            origem: materiais.length > 0 ? 'material' : 'outro',
            material_id: '',
            epi_id: '',
            descricao: '',
            unidade: 'un',
            quantidade: 1,
            observacao: '',
          },
        ];

  const matOptionsHtml = (selectedId) =>
    `<option value="">Selecione um material / ferramenta...</option>` +
    materiais
      .map(
        (m) => `
      <option value="${escapeHtml(m.id)}" ${m.id === selectedId ? 'selected' : ''}>
        ${escapeHtml(m.nome)}${m.marca ? ` — ${escapeHtml(m.marca)}` : ''} (Saldo: ${escapeHtml(
          formatNumber(m.quantidade_atual)
        )} ${escapeHtml(m.unidade || 'un')})
      </option>
    `
      )
      .join('');

  const epiOptionsHtml = (selectedId) =>
    `<option value="">Selecione um EPI...</option>` +
    epis
      .map(
        (e) => `
      <option value="${escapeHtml(e.id)}" ${e.id === selectedId ? 'selected' : ''}>
        ${escapeHtml(e.nome)}${e.tamanho ? ` (${escapeHtml(e.tamanho)})` : ''}${
          e.marca ? ` — ${escapeHtml(e.marca)}` : ''
        } (Saldo: ${escapeHtml(formatNumber(e.quantidade_atual))} ${escapeHtml(e.unidade || 'un')})
      </option>
    `
      )
      .join('');

  openModal({
    title: isEdit ? `Editar Requisição ${formatReqNumero(existing.numero)}` : 'Nova Requisição',
    subtitle: '',
    size: 'full',
    bodyHtml: `
      <form id="req-form" class="form-stack" novalidate>
        <div class="form-row">
          <div class="field">
            <label for="req-frente" class="field__label">Frente de Obra / Local</label>
            <input
              type="text"
              id="req-frente"
              class="input"
              placeholder="Ex: Frente A - Alvenaria, Galpão 2..."
              value="${escapeHtml(existing ? existing.frente_obra || '' : '')}"
            />
          </div>

          <div class="field">
            <label for="req-prioridade" class="field__label">Prioridade</label>
            <select id="req-prioridade" class="input">
              <option value="normal" ${
                !existing || existing.prioridade !== 'urgente' ? 'selected' : ''
              }>Normal</option>
              <option value="urgente" ${
                existing && existing.prioridade === 'urgente' ? 'selected' : ''
              }>Urgente</option>
            </select>
          </div>
        </div>

        <div class="field">
          <label for="req-obs" class="field__label">Observação geral</label>
          <textarea
            id="req-obs"
            class="input textarea"
            rows="2"
            placeholder="Ex: Precisamos para o início do turno de amanhã..."
          >${escapeHtml(existing ? existing.observacao || '' : '')}</textarea>
        </div>

        <div class="kit-section">
          <div class="saida-items__head">
            <div>
              <span class="field__label">Itens da Requisição *</span>
              <span class="cell-secondary" style="display: block; font-size: 0.78rem;">
                Escolha um item do Estoque de Materiais, do Estoque de EPIs ou digite livremente em "Outro".
              </span>
            </div>
            <span class="saida-items__count" id="req-items-count">1 item</span>
          </div>

          <div id="req-items-list" class="req-items-list"></div>

          <button type="button" class="btn btn--secondary btn--sm" id="btn-add-req-item">
            <span class="btn__icon">${ICONS.plus}</span>
            <span>Adicionar item</span>
          </button>
        </div>

        <div id="req-fb" class="form-feedback"></div>

        <div class="modal__footer">
          <button type="button" class="btn btn--secondary" id="req-cancel">Cancelar</button>
          <button type="submit" class="btn btn--primary" id="req-submit">
            ${isEdit ? 'Salvar Requisição' : 'Enviar Requisição'}
          </button>
        </div>
      </form>
    `,
    onMount(modal) {
      const form = modal.querySelector('#req-form');
      const listEl = modal.querySelector('#req-items-list');
      const countEl = modal.querySelector('#req-items-count');
      const btnAdd = modal.querySelector('#btn-add-req-item');
      const submitBtn = modal.querySelector('#req-submit');
      const fb = modal.querySelector('#req-fb');

      modal.querySelector('#req-cancel').addEventListener('click', closeModal);

      const syncRowDom = (rowEl, idx) => {
        const row = rows[idx];
        const matWrap = rowEl.querySelector('[data-wrap="material"]');
        const epiWrap = rowEl.querySelector('[data-wrap="epi"]');
        const outroWrap = rowEl.querySelector('[data-wrap="outro"]');
        const unitInput = rowEl.querySelector('[data-field="unidade"]');
        if (matWrap) matWrap.hidden = row.origem !== 'material';
        if (epiWrap) epiWrap.hidden = row.origem !== 'epi';
        if (outroWrap) outroWrap.hidden = row.origem !== 'outro';
        if (unitInput) unitInput.readOnly = row.origem !== 'outro';
      };

      const renderRows = () => {
        countEl.textContent = rows.length === 1 ? '1 item' : `${rows.length} itens`;
        listEl.innerHTML = rows
          .map(
            (r, idx) => `
          <div class="req-item-row" data-row-idx="${idx}">
            <div class="req-item-row__top">
              <span class="saida-item-row__badge mono">#${idx + 1}</span>
              <select class="input req-item-row__origem" data-field="origem" aria-label="Tipo do item">
                <option value="material" ${r.origem === 'material' ? 'selected' : ''}>Material / Ferramenta</option>
                <option value="epi" ${r.origem === 'epi' ? 'selected' : ''}>EPI (SMS)</option>
                <option value="outro" ${r.origem === 'outro' ? 'selected' : ''}>Outro (digitar)</option>
              </select>

              <div class="req-item-row__picker" data-wrap="material" ${
                r.origem !== 'material' ? 'hidden' : ''
              }>
                <select class="input" data-field="material_id">
                  ${matOptionsHtml(r.material_id)}
                </select>
              </div>

              <div class="req-item-row__picker" data-wrap="epi" ${
                r.origem !== 'epi' ? 'hidden' : ''
              }>
                <select class="input" data-field="epi_id">
                  ${epiOptionsHtml(r.epi_id)}
                </select>
              </div>

              <div class="req-item-row__picker" data-wrap="outro" ${
                r.origem !== 'outro' ? 'hidden' : ''
              }>
                <input
                  type="text"
                  class="input"
                  data-field="descricao"
                  placeholder="Descreva a ferramenta, material ou item..."
                  value="${escapeHtml(r.descricao)}"
                />
              </div>

              <input
                type="number"
                class="input mono req-item-row__qty"
                data-field="quantidade"
                step="any"
                min="0.01"
                placeholder="Qtd."
                value="${escapeHtml(String(r.quantidade))}"
              />

              <input
                type="text"
                class="input mono req-item-row__unit"
                data-field="unidade"
                placeholder="Un."
                value="${escapeHtml(r.unidade)}"
                ${r.origem !== 'outro' ? 'readonly' : ''}
              />

              <button
                type="button"
                class="icon-btn icon-btn--danger"
                data-remove-row="${idx}"
                title="Remover item"
                ${rows.length <= 1 ? 'disabled' : ''}
              >
                ${ICONS.close}
              </button>
            </div>
            <input
              type="text"
              class="input req-item-row__obs"
              data-field="observacao"
              placeholder="Observação do item (opcional, ex: tamanho, voltagem, medida)..."
              value="${escapeHtml(r.observacao)}"
            />
          </div>
        `
          )
          .join('');

        listEl.querySelectorAll('.req-item-row').forEach((rowEl) => {
          const idx = Number(rowEl.dataset.rowIdx);
          const origemSel = rowEl.querySelector('[data-field="origem"]');
          const matSel = rowEl.querySelector('[data-field="material_id"]');
          const epiSel = rowEl.querySelector('[data-field="epi_id"]');
          const descInp = rowEl.querySelector('[data-field="descricao"]');
          const qtyInp = rowEl.querySelector('[data-field="quantidade"]');
          const unitInp = rowEl.querySelector('[data-field="unidade"]');
          const obsInp = rowEl.querySelector('[data-field="observacao"]');
          const remBtn = rowEl.querySelector('[data-remove-row]');

          origemSel.addEventListener('change', () => {
            rows[idx].origem = origemSel.value;
            if (rows[idx].origem === 'material') {
              rows[idx].epi_id = '';
              const m = materiais.find((x) => x.id === rows[idx].material_id);
              rows[idx].descricao = m ? m.nome : '';
              rows[idx].unidade = m ? m.unidade || 'un' : 'un';
            } else if (rows[idx].origem === 'epi') {
              rows[idx].material_id = '';
              const ep = epis.find((x) => x.id === rows[idx].epi_id);
              rows[idx].descricao = ep
                ? `${ep.nome}${ep.tamanho ? ` (${ep.tamanho})` : ''}`
                : '';
              rows[idx].unidade = ep ? ep.unidade || 'un' : 'un';
            } else {
              rows[idx].material_id = '';
              rows[idx].epi_id = '';
              if (!rows[idx].unidade) rows[idx].unidade = 'un';
            }
            if (descInp) descInp.value = rows[idx].descricao;
            if (unitInp) unitInp.value = rows[idx].unidade;
            syncRowDom(rowEl, idx);
          });

          matSel.addEventListener('change', () => {
            rows[idx].material_id = matSel.value;
            const m = materiais.find((x) => x.id === matSel.value);
            rows[idx].descricao = m ? `${m.nome}${m.marca ? ` (${m.marca})` : ''}` : '';
            rows[idx].unidade = m ? m.unidade || 'un' : 'un';
            if (unitInp) unitInp.value = rows[idx].unidade;
          });

          epiSel.addEventListener('change', () => {
            rows[idx].epi_id = epiSel.value;
            const ep = epis.find((x) => x.id === epiSel.value);
            rows[idx].descricao = ep
              ? `${ep.nome}${ep.tamanho ? ` (${ep.tamanho})` : ''}`
              : '';
            rows[idx].unidade = ep ? ep.unidade || 'un' : 'un';
            if (unitInp) unitInp.value = rows[idx].unidade;
          });

          descInp.addEventListener('input', () => {
            rows[idx].descricao = descInp.value;
          });
          qtyInp.addEventListener('input', () => {
            rows[idx].quantidade = Number(qtyInp.value);
          });
          unitInp.addEventListener('input', () => {
            rows[idx].unidade = unitInp.value;
          });
          obsInp.addEventListener('input', () => {
            rows[idx].observacao = obsInp.value;
          });

          remBtn.addEventListener('click', () => {
            if (rows.length <= 1) return;
            rows.splice(idx, 1);
            renderRows();
          });
        });
      };

      renderRows();

      btnAdd.addEventListener('click', () => {
        rows.push({
          origem: materiais.length > 0 ? 'material' : 'outro',
          material_id: '',
          epi_id: '',
          descricao: '',
          unidade: 'un',
          quantidade: 1,
          observacao: '',
        });
        renderRows();
      });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        fb.className = 'form-feedback';
        fb.textContent = '';

        const itensPayload = [];
        for (let i = 0; i < rows.length; i += 1) {
          const r = rows[i];
          let desc = String(r.descricao || '').trim();
          let unit = String(r.unidade || 'un').trim() || 'un';
          if (r.origem === 'material') {
            if (!r.material_id) {
              fb.className = 'form-feedback form-feedback--error';
              fb.textContent = `Selecione o material no item #${i + 1}.`;
              return;
            }
            const m = materiais.find((x) => x.id === r.material_id);
            if (m && !desc) desc = m.nome;
            if (m) unit = m.unidade || unit;
          } else if (r.origem === 'epi') {
            if (!r.epi_id) {
              fb.className = 'form-feedback form-feedback--error';
              fb.textContent = `Selecione o EPI no item #${i + 1}.`;
              return;
            }
            const ep = epis.find((x) => x.id === r.epi_id);
            if (ep && !desc) desc = `${ep.nome}${ep.tamanho ? ` (${ep.tamanho})` : ''}`;
            if (ep) unit = ep.unidade || unit;
          } else if (!desc) {
            fb.className = 'form-feedback form-feedback--error';
            fb.textContent = `Informe a descrição do item #${i + 1}.`;
            return;
          }

          if (!Number.isFinite(r.quantidade) || r.quantidade <= 0) {
            fb.className = 'form-feedback form-feedback--error';
            fb.textContent = `Informe uma quantidade válida no item #${i + 1}.`;
            return;
          }

          itensPayload.push({
            origem: r.origem,
            material_id: r.origem === 'material' ? r.material_id : null,
            epi_id: r.origem === 'epi' ? r.epi_id : null,
            descricao: desc,
            unidade: unit,
            quantidade: Number(r.quantidade),
            observacao: r.observacao ? String(r.observacao).trim() : null,
          });
        }

        submitBtn.disabled = true;
        submitBtn.textContent = 'Salvando...';

        try {
          await saveProducaoRequisicao(
            {
              frente_obra: modal.querySelector('#req-frente').value.trim() || null,
              prioridade: modal.querySelector('#req-prioridade').value,
              observacao: modal.querySelector('#req-obs').value.trim() || null,
              itens: itensPayload,
            },
            isEdit ? existing.id : null
          );
          closeModal();
          showToast(
            isEdit ? 'Requisição atualizada!' : 'Requisição enviada com sucesso!',
            'success'
          );
          await ctx.onRefresh(true);
        } catch (err) {
          fb.className = 'form-feedback form-feedback--error';
          fb.textContent = err.message || 'Erro ao salvar requisição.';
          submitBtn.disabled = false;
          submitBtn.textContent = isEdit ? 'Salvar Requisição' : 'Enviar Requisição';
        }
      });
    },
  });
}

function openRequisicaoStatusModal(req, nextStatus, ctx) {
  const labels = {
    aprovada: {
      title: `Aprovar Requisição ${formatReqNumero(req.numero)}`,
      btn: 'Confirmar Aprovação',
      btnCls: 'btn--primary',
      placeholder: 'Ex: Aprovado para retirada no almoxarifado...',
    },
    atendida: {
      title: `Marcar Requisição ${formatReqNumero(req.numero)} como Atendida`,
      btn: 'Marcar como Atendida',
      btnCls: 'btn--primary',
      placeholder: 'Ex: Itens entregues e nota de saída gerada...',
    },
    cancelada: {
      title: `Cancelar Requisição ${formatReqNumero(req.numero)}`,
      btn: 'Cancelar Requisição',
      btnCls: 'btn--danger',
      placeholder: 'Motivo do cancelamento (opcional)...',
    },
  };
  const cfg = labels[nextStatus] || labels.aprovada;

  openModal({
    title: cfg.title,
    subtitle: '',
    size: 'sm',
    bodyHtml: `
      <form id="req-status-form" class="form-stack" novalidate>
        <div class="field">
          <label for="req-resp" class="field__label">Observação / Retorno (opcional)</label>
          <textarea
            id="req-resp"
            class="input textarea"
            rows="3"
            placeholder="${escapeHtml(cfg.placeholder)}"
          >${escapeHtml(req.resposta_almoxarifado || '')}</textarea>
        </div>
        <div id="req-status-fb" class="form-feedback"></div>
        <div class="modal__footer">
          <button type="button" class="btn btn--secondary" id="req-status-cancel">Voltar</button>
          <button type="submit" class="btn ${cfg.btnCls}" id="req-status-submit">${escapeHtml(
      cfg.btn
    )}</button>
        </div>
      </form>
    `,
    onMount(modal) {
      const form = modal.querySelector('#req-status-form');
      const btn = modal.querySelector('#req-status-submit');
      const fb = modal.querySelector('#req-status-fb');
      modal.querySelector('#req-status-cancel').addEventListener('click', closeModal);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        btn.disabled = true;
        btn.textContent = 'Salvando...';
        try {
          await atualizarStatusProducaoRequisicao(req.id, {
            status: nextStatus,
            resposta_almoxarifado: modal.querySelector('#req-resp').value.trim() || null,
          });
          closeModal();
          showToast('Status da requisição atualizado!', 'success');
          await ctx.onRefresh(true);
        } catch (err) {
          fb.className = 'form-feedback form-feedback--error';
          fb.textContent = err.message || 'Erro ao atualizar status.';
          btn.disabled = false;
          btn.textContent = cfg.btn;
        }
      });
    },
  });
}

function confirmDeleteRequisicao(req, ctx) {
  openModal({
    title: `Excluir Requisição ${formatReqNumero(req.numero)}`,
    subtitle: '',
    size: 'sm',
    bodyHtml: `
      <p class="confirm-text">
        Deseja excluir permanentemente a requisição <strong>${escapeHtml(
          formatReqNumero(req.numero)
        )}</strong>? Esta ação não pode ser desfeita.
      </p>
      <div id="req-del-fb" class="form-feedback"></div>
      <div class="modal__footer">
        <button type="button" class="btn btn--secondary" id="req-del-cancel">Cancelar</button>
        <button type="button" class="btn btn--danger" id="req-del-confirm">Excluir</button>
      </div>
    `,
    onMount(modal) {
      const btn = modal.querySelector('#req-del-confirm');
      const fb = modal.querySelector('#req-del-fb');
      modal.querySelector('#req-del-cancel').addEventListener('click', closeModal);
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        btn.textContent = 'Excluindo...';
        try {
          await deleteProducaoRequisicao(req.id);
          closeModal();
          showToast('Requisição excluída.', 'success');
          await ctx.onRefresh(true);
        } catch (err) {
          fb.className = 'form-feedback form-feedback--error';
          fb.textContent = err.message || 'Erro ao excluir requisição.';
          btn.disabled = false;
          btn.textContent = 'Excluir';
        }
      });
    },
  });
}

// ============================================================================
// ABA 2: ESTOQUE (SOMENTE VISUALIZAÇÃO — MATERIAIS + EPIS)
// ============================================================================

function renderEstoqueReadOnlyMarkup(state) {
  const estTab = state.producaoEstoqueSubTab || 'materiais';
  const isEpi = estTab === 'epis';
  const escopo = isEpi ? 'epi' : 'material';
  const categorias = getCategoriasByEscopo(state, escopo);
  const rawList = isEpi ? state.epis || [] : state.materiais || [];

  const q = normalizeSearchText(state.filters.prodEstoqueSearch || '');
  const statusFilter = state.filters.prodEstoqueStatus || 'all';
  const catFilter = state.filters.prodEstoqueCatId || 'all';
  const subFilter = state.filters.prodEstoqueSubId || null;

  let filtered = filterItemsByCategoria(rawList, categorias, catFilter, subFilter);
  filtered = filtered.filter((item) => {
    const cur = Number(item.quantidade_atual) || 0;
    const min = Number(item.quantidade_minima) || 0;
    if (statusFilter === 'zero' && cur > 0) return false;
    if (statusFilter === 'low' && !(cur > 0 && cur <= min)) return false;
    if (statusFilter === 'alert' && cur > min) return false;
    if (!q) return true;
    const hay = normalizeSearchText(
      `${item.codigo || ''} ${item.codigo_barras || ''} ${item.ca || ''} ${item.nome || ''} ${
        item.marca || ''
      } ${item.tamanho || ''} ${item.categoria || ''} ${item.localizacao || ''}`
    );
    return hay.includes(q);
  });

  const catOptions = [
    `<option value="all" ${catFilter === 'all' ? 'selected' : ''}>Todas as categorias</option>`,
  ];
  categorias.forEach((cat) => {
    const selectedCat = catFilter === cat.id && !subFilter;
    catOptions.push(
      `<option value="cat:${escapeHtml(cat.id)}" ${selectedCat ? 'selected' : ''}>${escapeHtml(
        cat.nome
      )}</option>`
    );
    (cat.subcategorias || []).forEach((sub) => {
      const selectedSub = catFilter === cat.id && subFilter === sub.id;
      catOptions.push(
        `<option value="sub:${escapeHtml(cat.id)}:${escapeHtml(sub.id)}" ${
          selectedSub ? 'selected' : ''
        }>↳ ${escapeHtml(cat.nome)} › ${escapeHtml(sub.nome)}</option>`
      );
    });
  });

  return `
    <div class="panel">
      <div class="panel-actions-bar producao-estoque-head">
        <div class="segmented-pills" role="tablist" aria-label="Tipo de Estoque">
          <button
            type="button"
            class="segmented-pill ${!isEpi ? 'segmented-pill--active' : ''}"
            data-prod-est-tab="materiais"
          >
            <span>Materiais</span>
            <span class="count-pill">${(state.materiais || []).length}</span>
          </button>
          <button
            type="button"
            class="segmented-pill ${isEpi ? 'segmented-pill--active' : ''}"
            data-prod-est-tab="epis"
          >
            <span>EPIs (SMS)</span>
            <span class="count-pill">${(state.epis || []).length}</span>
          </button>
        </div>

        <div class="producao-estoque-head__right">
          <span class="status-pill status-pill--muted">
            <span class="btn__icon" style="width:14px;height:14px;">${ICONS.eye}</span>
            <span>Somente visualização</span>
          </span>
          <button type="button" class="btn btn--secondary btn--sm" id="btn-refresh-prod-est">
            <span class="btn__icon">${ICONS.refresh}</span>
            <span>Atualizar</span>
          </button>
        </div>
      </div>

      <div class="toolbar">
        <div class="search-box">
          <span class="search-box__icon">${ICONS.search}</span>
          <input
            type="search"
            id="prod-est-search"
            class="input input--search"
            placeholder="${
              isEpi
                ? 'Buscar EPI por nome, marca, tamanho, CA ou código...'
                : 'Buscar material por nome, marca, código ou local...'
            }"
            value="${escapeHtml(state.filters.prodEstoqueSearch || '')}"
          />
        </div>

        <select id="prod-est-cat" class="input select-compact" aria-label="Filtrar por categoria">
          ${catOptions.join('')}
        </select>

        <select id="prod-est-status" class="input select-compact" aria-label="Filtrar por situação do estoque">
          <option value="all" ${statusFilter === 'all' ? 'selected' : ''}>Todas as situações</option>
          <option value="alert" ${statusFilter === 'alert' ? 'selected' : ''}>Em alerta (Baixo/Zerado)</option>
          <option value="low" ${statusFilter === 'low' ? 'selected' : ''}>Estoque baixo</option>
          <option value="zero" ${statusFilter === 'zero' ? 'selected' : ''}>Zerados</option>
        </select>
      </div>

      ${
        filtered.length === 0
          ? `
        <div class="empty-state">
          <div class="empty-state__icon">${isEpi ? ICONS.epi : ICONS.estoque}</div>
          <h3>Nenhum ${isEpi ? 'EPI' : 'material'} encontrado</h3>
          <p>
            ${
              isEpi && rawList.length === 0
                ? 'Nenhum EPI disponível para visualização (verifique se a migração SQL foi executada no Supabase).'
                : 'Ajuste os filtros ou a busca para visualizar os itens disponíveis.'
            }
          </p>
        </div>
      `
          : `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>${isEpi ? 'EPI / CA' : 'Material'}</th>
                <th>Categoria</th>
                <th class="hide-sm">Localização</th>
                <th class="col-num">Disponível</th>
                <th class="col-num hide-sm">Mínimo</th>
                <th>Situação</th>
              </tr>
            </thead>
            <tbody>
              ${filtered
                .map((item) => {
                  const subMeta = isEpi
                    ? [
                        item.tamanho ? `Tam.: ${item.tamanho}` : null,
                        item.ca ? `CA: ${item.ca}` : null,
                        item.codigo ? `Cód.: ${item.codigo}` : null,
                      ]
                        .filter(Boolean)
                        .join(' • ')
                    : [
                        item.codigo ? `Cód.: ${item.codigo}` : null,
                        item.codigo_barras ? `EAN: ${item.codigo_barras}` : null,
                      ]
                        .filter(Boolean)
                        .join(' • ');

                  return `
                    <tr>
                      <td>
                        <div class="cell-primary name-with-badge">
                          <span>${escapeHtml(item.nome)}</span>
                          ${renderMarcaInline(item.marca)}
                        </div>
                        ${
                          subMeta
                            ? `<div class="cell-secondary mono">${escapeHtml(subMeta)}</div>`
                            : ''
                        }
                      </td>
                      <td>${renderCategoriaSubcategoriaCell(item, categorias)}</td>
                      <td class="hide-sm cell-secondary">${escapeHtml(item.localizacao || '—')}</td>
                      <td class="col-num mono">
                        <strong>${escapeHtml(formatNumber(item.quantidade_atual))}</strong>
                        <span class="unit-label">${escapeHtml(item.unidade || 'un')}</span>
                      </td>
                      <td class="col-num mono hide-sm cell-secondary">
                        ${escapeHtml(formatNumber(item.quantidade_minima))}
                      </td>
                      <td>${renderStockStatusBadge(
                        item.quantidade_atual,
                        item.quantidade_minima
                      )}</td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      `
      }
    </div>
  `;
}

function bindEstoqueReadOnlyEvents(container, ctx) {
  const { state } = ctx;

  container.querySelectorAll('[data-prod-est-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.prodEstTab;
      if (next === state.producaoEstoqueSubTab) return;
      state.producaoEstoqueSubTab = next;
      state.filters.prodEstoqueCatId = 'all';
      state.filters.prodEstoqueSubId = null;
      renderProducaoView(container, ctx);
    });
  });

  const btnRefresh = container.querySelector('#btn-refresh-prod-est');
  if (btnRefresh) btnRefresh.addEventListener('click', () => ctx.onRefresh(true));

  const searchInput = container.querySelector('#prod-est-search');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      state.filters.prodEstoqueSearch = e.target.value;
      const pos = e.target.selectionStart;
      renderProducaoView(container, ctx);
      const next = container.querySelector('#prod-est-search');
      if (next) {
        next.focus();
        next.setSelectionRange(pos, pos);
      }
    });
  }

  const catSel = container.querySelector('#prod-est-cat');
  if (catSel) {
    catSel.addEventListener('change', (e) => {
      const val = e.target.value;
      if (val === 'all') {
        state.filters.prodEstoqueCatId = 'all';
        state.filters.prodEstoqueSubId = null;
      } else if (val.startsWith('cat:')) {
        state.filters.prodEstoqueCatId = val.slice(4);
        state.filters.prodEstoqueSubId = null;
      } else if (val.startsWith('sub:')) {
        const [, catId, subId] = val.split(':');
        state.filters.prodEstoqueCatId = catId;
        state.filters.prodEstoqueSubId = subId;
      }
      renderProducaoView(container, ctx);
    });
  }

  const statusSel = container.querySelector('#prod-est-status');
  if (statusSel) {
    statusSel.addEventListener('change', (e) => {
      state.filters.prodEstoqueStatus = e.target.value;
      renderProducaoView(container, ctx);
    });
  }
}

// ============================================================================
// ABA 3: COLABORADORES (SUPERVISOR = TODOS + EDIÇÃO | ENCARREGADO = SUA FRENTE / EMPRESTADOS)
// ============================================================================

function getVisibleProducaoColaboradores(state, canManageAllColab) {
  const all = state.funcionarios || [];
  if (canManageAllColab) return all;
  const uid = state.user ? state.user.id : null;
  if (!uid) return [];
  return all.filter(
    (f) => f.encarregado_id === uid || f.emprestado_para_id === uid
  );
}

function getProfileNameById(state, profileId) {
  if (!profileId) return null;
  const p = (state.profiles || []).find((x) => x.id === profileId);
  return p ? p.nome : null;
}

function renderColaboradoresProducaoMarkup(state, canManageAllColab) {
  const visible = getVisibleProducaoColaboradores(state, canManageAllColab);
  const q = normalizeSearchText(state.filters.prodColabSearch || '');
  const encFilter = state.filters.prodColabEncarregado || 'all';
  const uid = state.user ? state.user.id : null;

  const encarregadosList = (state.profiles || []).filter(
    (p) => p.cargo === 'encarregado' || p.cargo === 'supervisor'
  );

  const filtered = visible.filter((f) => {
    if (canManageAllColab && encFilter !== 'all') {
      if (encFilter === 'sem_encarregado') {
        if (f.encarregado_id) return false;
      } else if (f.encarregado_id !== encFilter && f.emprestado_para_id !== encFilter) {
        return false;
      }
    }
    if (!q) return true;
    const encNome = getProfileNameById(state, f.encarregado_id) || '';
    const empNome = getProfileNameById(state, f.emprestado_para_id) || '';
    const hay = normalizeSearchText(
      `${f.nome || ''} ${f.matricula || ''} ${f.cargo || ''} ${f.setor || ''} ${encNome} ${empNome}`
    );
    return hay.includes(q);
  });

  return `
    <div class="panel">
      <div class="panel-actions-bar">
        ${
          canManageAllColab
            ? `
          <button type="button" class="btn btn--primary" id="btn-prod-novo-colab">
            <span class="btn__icon">${ICONS.plus}</span>
            <span>Novo Colaborador</span>
            <kbd class="kbd-hint hide-sm">F2</kbd>
          </button>
        `
            : `
          <span class="status-pill status-pill--info">
            Colaboradores da sua frente e emprestados a você
          </span>
        `
        }
        <button type="button" class="btn btn--secondary" id="btn-prod-refresh-colab">
          <span class="btn__icon">${ICONS.refresh}</span>
          <span>Atualizar</span>
        </button>
      </div>

      <div class="toolbar">
        <div class="search-box">
          <span class="search-box__icon">${ICONS.search}</span>
          <input
            type="search"
            id="prod-colab-search"
            class="input input--search"
            placeholder="Buscar colaborador por nome, matrícula, cargo ou frente..."
            value="${escapeHtml(state.filters.prodColabSearch || '')}"
          />
        </div>

        ${
          canManageAllColab
            ? `
          <select id="prod-colab-enc-filter" class="input select-compact" aria-label="Filtrar por Encarregado">
            <option value="all" ${encFilter === 'all' ? 'selected' : ''}>Todas as frentes</option>
            <option value="sem_encarregado" ${
              encFilter === 'sem_encarregado' ? 'selected' : ''
            }>Sem encarregado vinculado</option>
            ${encarregadosList
              .map(
                (p) => `
              <option value="${escapeHtml(p.id)}" ${encFilter === p.id ? 'selected' : ''}>
                ${escapeHtml(p.nome)}
              </option>
            `
              )
              .join('')}
          </select>
        `
            : ''
        }
      </div>

      ${
        filtered.length === 0
          ? `
        <div class="empty-state">
          <div class="empty-state__icon">${ICONS.funcionarios}</div>
          <h3>Nenhum colaborador encontrado</h3>
          <p>
            ${
              canManageAllColab
                ? 'Cadastre colaboradores ou vincule-os a um Encarregado no formulário de edição.'
                : 'Você visualiza aqui os colaboradores vinculados à sua frente ou emprestados a você pelo Supervisor.'
            }
          </p>
        </div>
      `
          : `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Colaborador</th>
                <th>Cargo / Setor</th>
                <th>${canManageAllColab ? 'Frente / Empréstimo' : 'Vínculo'}</th>
                <th>Status</th>
                <th class="col-actions">Opções</th>
              </tr>
            </thead>
            <tbody>
              ${filtered
                .map((f) => {
                  const encNome = getProfileNameById(state, f.encarregado_id);
                  const empNome = getProfileNameById(state, f.emprestado_para_id);

                  let vinculoHtml = '<span class="cell-secondary">—</span>';
                  if (canManageAllColab) {
                    const parts = [];
                    if (encNome) {
                      parts.push(
                        `<span class="status-pill status-pill--info">Frente: ${escapeHtml(
                          encNome
                        )}</span>`
                      );
                    }
                    if (empNome) {
                      parts.push(
                        `<span class="status-pill status-pill--warning">Emprestado: ${escapeHtml(
                          empNome
                        )}</span>`
                      );
                    }
                    if (parts.length > 0) {
                      vinculoHtml = `<div class="inline-badges">${parts.join('')}</div>`;
                    }
                  } else {
                    const parts = [];
                    if (f.encarregado_id === uid) {
                      parts.push('<span class="status-pill status-pill--ok">Minha frente</span>');
                    }
                    if (f.emprestado_para_id === uid) {
                      parts.push(
                        `<span class="status-pill status-pill--warning">Emprestado${
                          encNome ? ` (de ${escapeHtml(encNome)})` : ''
                        }</span>`
                      );
                    }
                    if (parts.length > 0) {
                      vinculoHtml = `<div class="inline-badges">${parts.join('')}</div>`;
                    }
                  }

                  return `
                    <tr data-prod-colab-id="${escapeHtml(f.id)}">
                      <td>
                        <div class="cell-primary">${escapeHtml(f.nome)}</div>
                        ${
                          f.matricula
                            ? `<div class="cell-secondary mono">Mat.: ${escapeHtml(
                                f.matricula
                              )}</div>`
                            : ''
                        }
                      </td>
                      <td>
                        <div class="cell-primary">${escapeHtml(f.cargo || '—')}</div>
                        ${
                          f.setor
                            ? `<div class="cell-secondary">${escapeHtml(f.setor)}</div>`
                            : ''
                        }
                      </td>
                      <td>${vinculoHtml}</td>
                      <td>
                        <span class="status-pill ${
                          f.ativo ? 'status-pill--ok' : 'status-pill--muted'
                        }">
                          ${f.ativo ? 'Ativo' : 'Inativo'}
                        </span>
                      </td>
                      <td class="col-actions">
                        <button
                          type="button"
                          class="icon-btn"
                          data-prod-colab-options="${escapeHtml(f.id)}"
                          aria-label="Opções do colaborador"
                          title="Opções"
                        >
                          ${ICONS.moreVertical}
                        </button>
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
    </div>
  `;
}

function bindColaboradoresProducaoEvents(container, ctx, canManageAllColab) {
  const { state } = ctx;

  const btnNovo = container.querySelector('#btn-prod-novo-colab');
  if (btnNovo && typeof ctx.onOpenColaborador === 'function') {
    btnNovo.addEventListener('click', () => ctx.onOpenColaborador(null, 'dados'));
  }

  const btnRefresh = container.querySelector('#btn-prod-refresh-colab');
  if (btnRefresh) btnRefresh.addEventListener('click', () => ctx.onRefresh(true));

  const searchInput = container.querySelector('#prod-colab-search');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      state.filters.prodColabSearch = e.target.value;
      const pos = e.target.selectionStart;
      renderProducaoView(container, ctx);
      const next = container.querySelector('#prod-colab-search');
      if (next) {
        next.focus();
        next.setSelectionRange(pos, pos);
      }
    });
  }

  const encFilter = container.querySelector('#prod-colab-enc-filter');
  if (encFilter) {
    encFilter.addEventListener('change', (e) => {
      state.filters.prodColabEncarregado = e.target.value;
      renderProducaoView(container, ctx);
    });
  }

  container.querySelectorAll('[data-prod-colab-options]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.dataset.prodColabOptions;
      const func = (state.funcionarios || []).find((f) => f.id === id);
      if (!func) return;

      const items = [
        {
          label: 'Histórico',
          icon: ICONS.receipt,
          onClick: () =>
            typeof ctx.onOpenColaborador === 'function' &&
            ctx.onOpenColaborador(func, 'historico', { readOnly: !canManageAllColab }),
        },
      ];

      if (canManageAllColab) {
        items.push({
          label: 'Editar',
          icon: ICONS.edit,
          onClick: () =>
            typeof ctx.onOpenColaborador === 'function' && ctx.onOpenColaborador(func, 'dados'),
        });
        items.push({
          label: func.ativo ? 'Desativar' : 'Reativar',
          icon: func.ativo ? ICONS.close : ICONS.checkCircle,
          danger: func.ativo,
          onClick: async () => {
            try {
              await saveFuncionario(
                {
                  nome: func.nome,
                  matricula: func.matricula,
                  cargo: func.cargo,
                  setor: func.setor,
                  ativo: !func.ativo,
                  encarregado_id: func.encarregado_id || null,
                  emprestado_para_id: func.emprestado_para_id || null,
                },
                func.id
              );
              showToast(
                func.ativo ? 'Colaborador desativado.' : 'Colaborador reativado.',
                'success'
              );
              await ctx.onRefresh(true);
            } catch (err) {
              showToast(err.message || 'Erro ao atualizar colaborador.', 'error');
            }
          },
        });
      }

      openRowActionMenu({ anchorEl: btn, items });
    });
  });

  container.querySelectorAll('[data-prod-colab-id]').forEach((row) => {
    bindDoubleClickEdit(row, () => {
      const func = (state.funcionarios || []).find((f) => f.id === row.dataset.prodColabId);
      if (!func || typeof ctx.onOpenColaborador !== 'function') return;
      ctx.onOpenColaborador(func, canManageAllColab ? 'dados' : 'historico', {
        readOnly: !canManageAllColab,
      });
    });
  });
}
