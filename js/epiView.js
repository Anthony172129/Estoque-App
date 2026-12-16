/**
 * Módulo SMS (EPIs) — Exclusivo para Admin, Almoxarife e Técnico de Segurança.
 * Top Tabs: Catálogo | Kits | Saídas | Gastos (totalmente isolado do estoque de materiais).
 */

import { ICONS } from './icons.js';
import {
  saveEpi,
  deleteEpi,
  registrarEntradaEpi,
  saveEpiKit,
  deleteEpiKit,
  criarNotaSaidaEpi,
  atualizarNotaSaidaEpi,
  apagarNotaSaidaEpi,
  uploadNotaFoto,
  uploadMultiplasFotos,
  updateCatalogFoto,
  atualizarAssinaturaNota,
  listEpiHistory,
} from './dataService.js';
import {
  escapeHtml,
  normalizeSearchText,
  formatNumber,
  formatCurrency,
  formatDateTime,
  toLocalDateTimeInput,
  compareByDateTimeDesc,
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

const EPI_TABS = ['catalogo', 'kits', 'saidas', 'gastos'];

export function handleEpiShortcut(key, ctx) {
  const state = (ctx && ctx.state) || {};
  const activeTab = state.epiSubTab || 'catalogo';
  if (key === 'F2') {
    if (activeTab === 'kits') {
      openEpiKitModal(null, ctx);
    } else if (activeTab === 'saidas') {
      openSaidaEpiFormModal({}, ctx);
    } else {
      openEpiModal(null, ctx);
    }
    return true;
  }
  if (key === 'F3') {
    if (activeTab === 'catalogo') {
      const epi = (state.epis || []).find((e) => e.id === state.selectedEpiId);
      if (epi) {
        openEpiModal(epi, ctx);
      } else {
        showToast('Selecione um EPI da lista para editar com F3.', 'info');
      }
      return true;
    }
    if (activeTab === 'kits') {
      const kit = (state.epiKits || []).find((k) => k.id === state.selectedKitId);
      if (kit) openEpiKitModal(kit, ctx);
      else showToast('Selecione um Kit para editar com F3.', 'info');
      return true;
    }
    if (activeTab === 'saidas') {
      const nota = (state.epiSaidas || []).find((n) => n.id === state.selectedEpiNotaId);
      if (nota) openSaidaEpiFormModal({ existingNota: nota }, ctx);
      else showToast('Selecione uma saída de EPI para editar com F3.', 'info');
      return true;
    }
    return false;
  }
  if (key === 'Delete') {
    if (activeTab === 'catalogo') {
      const epi = (state.epis || []).find((e) => e.id === state.selectedEpiId);
      if (epi) {
        handleDeleteEpi(epi, ctx);
      } else {
        showToast('Selecione um EPI da lista para excluir com Delete.', 'info');
      }
      return true;
    }
    if (activeTab === 'kits') {
      const kit = (state.epiKits || []).find((k) => k.id === state.selectedKitId);
      if (kit) handleDeleteEpiKit(kit, ctx);
      else showToast('Selecione um Kit para excluir com Delete.', 'info');
      return true;
    }
    if (activeTab === 'saidas') {
      const nota = (state.epiSaidas || []).find((n) => n.id === state.selectedEpiNotaId);
      if (nota) handleDeleteNotaEpi(nota, ctx);
      else showToast('Selecione uma saída de EPI para excluir com Delete.', 'info');
      return true;
    }
    return false;
  }
  return false;
}

function formatEpiNotaNumero(numero) {
  return `EPI #${String(numero || 0).padStart(4, '0')}`;
}

function buildEpiNotaPreview(itens) {
  if (!Array.isArray(itens) || itens.length === 0) return 'Sem itens';
  const parts = itens
    .slice(0, 2)
    .map((i) => {
      const epi = i.epi || {};
      const nomeComMarca = `${epi.nome || 'EPI'}${epi.marca ? ` • ${epi.marca}` : ''}`;
      return `${formatNumber(i.quantidade)} ${epi.unidade || 'un'} ${nomeComMarca}`;
    })
    .join(', ');
  const extra = itens.length - 2;
  return extra > 0 ? `${parts} +${extra}` : parts;
}

export function renderEpiView(container, ctx, slideDirection = null) {
  closeRowActionMenu();
  const { state, onRefresh } = ctx;
  const activeTab = state.epiSubTab || 'catalogo'; // 'catalogo' | 'kits' | 'saidas' | 'gastos'
  container.classList.toggle('main-content--wide', activeTab === 'catalogo');

  const epis = state.epis || [];
  const entradas = state.epiEntradas || [];
  const kits = state.epiKits || [];
  const saidas = state.epiSaidas || [];

  let actionsHtml = '';
  if (activeTab === 'kits') {
    actionsHtml = `
      <button type="button" class="btn btn--primary" id="btn-novo-kit">
        <span class="btn__icon">${ICONS.plus}</span>
        <span>Novo Kit</span>
        <kbd class="kbd-hint hide-sm">F2</kbd>
      </button>
    `;
  } else if (activeTab === 'gastos') {
    actionsHtml = `
      <button type="button" class="btn btn--success" id="btn-gastos-entrada-epi">
        <span class="btn__icon">${ICONS.arrowDownLeft}</span>
        <span>Registrar Entrada</span>
      </button>
      <button type="button" class="btn btn--secondary" id="btn-refresh-epi-gastos">
        <span class="btn__icon">${ICONS.refresh}</span>
        <span class="hide-sm">Atualizar</span>
      </button>
    `;
  }

  container.innerHTML = `
    <section class="page">
      <div class="page-header page-header--stacked">
        <h1 class="page-title">SMS</h1>
        ${actionsHtml ? `<div class="page-actions">${actionsHtml}</div>` : ''}
      </div>

      ${
        !state.epiSchemaReady
          ? `
        <div class="demo-banner" style="border-radius: var(--radius-md); border: 1px solid var(--border);">
          <div class="demo-banner__text">
            <span class="demo-banner__dot"></span>
            <span>Execute o SQL <code>supabase/migration_epi_relatorio_assinatura.sql</code> no Supabase para ativar o módulo de SMS.</span>
          </div>
        </div>
      `
          : !state.epiPrecosFotosReady
          ? `
        <div class="demo-banner" style="border-radius: var(--radius-md); border: 1px solid var(--border);">
          <div class="demo-banner__text">
            <span class="demo-banner__dot"></span>
            <span>Execute o SQL <code>supabase/migration_sms_precos_fotos.sql</code> no Supabase para salvar preços, histórico de gastos e múltiplas fotos nas entradas.</span>
          </div>
        </div>
      `
          : !state.epiItemFotoObsReady
          ? `
        <div class="demo-banner" style="border-radius: var(--radius-md); border: 1px solid var(--border);">
          <div class="demo-banner__text">
            <span class="demo-banner__dot"></span>
            <span>Execute o SQL <code>supabase/migration_foto_material_item_obs.sql</code> no Supabase para salvar Foto do EPI e Observações por item nas notas.</span>
          </div>
        </div>
      `
          : ''
      }

      <div class="top-tabs" role="tablist" aria-label="Áreas de SMS">
        <button
          type="button"
          role="tab"
          class="top-tab ${activeTab === 'catalogo' ? 'top-tab--active' : ''}"
          data-epi-tab="catalogo"
          aria-selected="${activeTab === 'catalogo'}"
        >
          Catálogo <span class="count-pill">${epis.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          class="top-tab ${activeTab === 'kits' ? 'top-tab--active' : ''}"
          data-epi-tab="kits"
          aria-selected="${activeTab === 'kits'}"
        >
          Kits <span class="count-pill">${kits.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          class="top-tab ${activeTab === 'saidas' ? 'top-tab--active' : ''}"
          data-epi-tab="saidas"
          aria-selected="${activeTab === 'saidas'}"
        >
          Saídas <span class="count-pill">${saidas.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          class="top-tab ${activeTab === 'gastos' ? 'top-tab--active' : ''}"
          data-epi-tab="gastos"
          aria-selected="${activeTab === 'gastos'}"
        >
          Gastos <span class="count-pill">${entradas.length}</span>
        </button>
      </div>

      <div id="epi-tab-content">
        ${
          activeTab === 'catalogo'
            ? renderCatalogoMarkup(state)
            : activeTab === 'kits'
            ? renderKitsMarkup(state)
            : activeTab === 'gastos'
            ? renderGastosMarkup(state)
            : renderEpiSaidasMarkup(state)
        }
      </div>
    </section>
  `;

  const tabContent = container.querySelector('#epi-tab-content');
  if (slideDirection) {
    applyTabSlideAnimation(tabContent, slideDirection);
    const activeTabBtn = container.querySelector('.top-tab--active');
    if (activeTabBtn && typeof activeTabBtn.scrollIntoView === 'function') {
      activeTabBtn.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
    }
  }

  bindSwipeTabs(tabContent, {
    tabs: EPI_TABS,
    currentTab: activeTab,
    onChangeTab: (nextTab, dir) => {
      hideChartTooltip();
      state.epiSubTab = nextTab;
      renderEpiView(container, ctx, dir);
    },
  });

  container.querySelectorAll('[data-epi-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextTab = btn.dataset.epiTab;
      if (nextTab === activeTab) return;
      hideChartTooltip();
      const oldIdx = EPI_TABS.indexOf(activeTab);
      const newIdx = EPI_TABS.indexOf(nextTab);
      const dir = newIdx > oldIdx ? 'left' : 'right';
      state.epiSubTab = nextTab;
      renderEpiView(container, ctx, dir);
    });
  });

  if (activeTab === 'catalogo') {
    if (!state.expandedEpiCatIds) state.expandedEpiCatIds = new Set();

    bindCategorySidebarEvents(container, {
      escopo: 'epi',
      state,
      expandedCategoryIds: state.expandedEpiCatIds,
      onFilterChange: (catId, subId, skipRender = false) => {
        state.filters.epiCategoriaId = catId || 'all';
        state.filters.epiSubcategoriaId = subId || null;
        if (!skipRender) renderEpiView(container, ctx);
      },
      onRerender: () => renderEpiView(container, ctx),
      onRefresh: (silent = false) => onRefresh(silent),
    });

    const clearCatBtn = document.getElementById('btn-clear-epi-cat-filter');
    if (clearCatBtn) {
      clearCatBtn.addEventListener('click', () => {
        state.filters.epiCategoriaId = 'all';
        state.filters.epiSubcategoriaId = null;
        renderEpiView(container, ctx);
      });
    }

    document
      .getElementById('btn-novo-epi')
      .addEventListener('click', () => openEpiModal(null, ctx));
    document
      .getElementById('btn-entrada-epi')
      .addEventListener('click', () => openEntradaEpiModal('', ctx));

    const search = document.getElementById('filter-epi-search');
    if (search) {
      search.addEventListener('input', (e) => {
        state.filters.epiSearch = e.target.value;
        renderEpiView(container, ctx);
        const restored = document.getElementById('filter-epi-search');
        if (restored) {
          restored.focus();
          restored.setSelectionRange(restored.value.length, restored.value.length);
        }
      });
    }

    const statusSel = document.getElementById('filter-epi-status');
    if (statusSel) {
      statusSel.addEventListener('change', (e) => {
        state.filters.epiStatus = e.target.value;
        renderEpiView(container, ctx);
      });
    }

    const selectEpiRow = (epiId) => {
      state.selectedEpiId = epiId;
      container.querySelectorAll('tr[data-epi-row]').forEach((r) => {
        r.classList.toggle('is-selected', r.dataset.epiRow === epiId);
      });
    };

    // Botão 3 pontos vertical (Configurações do Item — apenas Editar e Excluir)
    container.querySelectorAll('[data-epi-menu]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const epiId = btn.dataset.epiMenu;
        const epi = (state.epis || []).find((it) => it.id === epiId);
        if (!epi) return;
        selectEpiRow(epi.id);
        openRowActionMenu({
          anchorEl: btn,
          items: [
            {
              label: 'Editar',
              icon: ICONS.edit,
              shortcut: 'F3',
              onClick: () => openEpiModal(epi, ctx),
            },
            { divider: true },
            {
              label: 'Excluir',
              icon: ICONS.trash,
              shortcut: 'Del',
              danger: true,
              onClick: () => handleDeleteEpi(epi, ctx),
            },
          ],
        });
      });
    });

    // Clique simples seleciona a linha (F3 editar / Delete excluir) e 2 cliques abre edição
    container.querySelectorAll('tr[data-epi-row]').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (e.target && e.target.closest('button, a, input, select')) return;
        selectEpiRow(row.dataset.epiRow);
      });
      bindDoubleClickEdit(row, () => {
        const epi = (state.epis || []).find((e) => e.id === row.dataset.epiRow);
        if (epi) openEpiModal(epi, ctx);
      });
    });
  } else if (activeTab === 'kits') {
    document
      .getElementById('btn-novo-kit')
      .addEventListener('click', () => openEpiKitModal(null, ctx));

    const selectKitCard = (kitId) => {
      state.selectedKitId = kitId;
      container.querySelectorAll('[data-kit-card]').forEach((c) => {
        c.classList.toggle('is-selected', c.dataset.kitCard === kitId);
      });
    };

    container.querySelectorAll('[data-kit-use]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const kit = (state.epiKits || []).find((k) => k.id === btn.dataset.kitUse);
        if (kit) openSaidaEpiFormModal({ preselectedKit: kit }, ctx);
      });
    });

    container.querySelectorAll('[data-kit-menu]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const kit = (state.epiKits || []).find((k) => k.id === btn.dataset.kitMenu);
        if (!kit) return;
        selectKitCard(kit.id);
        openRowActionMenu({
          anchorEl: btn,
          items: [
            {
              label: 'Editar',
              icon: ICONS.edit,
              shortcut: 'F3',
              onClick: () => openEpiKitModal(kit, ctx),
            },
            { divider: true },
            {
              label: 'Excluir',
              icon: ICONS.trash,
              shortcut: 'Del',
              danger: true,
              onClick: () => handleDeleteEpiKit(kit, ctx),
            },
          ],
        });
      });
    });

    // Clique seleciona e 2 cliques no card do Kit abre a edição
    container.querySelectorAll('[data-kit-card]').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target && e.target.closest('button, a, input, select')) return;
        selectKitCard(card.dataset.kitCard);
      });
      bindDoubleClickEdit(card, () => {
        const kit = (state.epiKits || []).find((k) => k.id === card.dataset.kitCard);
        if (kit) openEpiKitModal(kit, ctx);
      });
    });
  } else if (activeTab === 'gastos') {
    document
      .getElementById('btn-gastos-entrada-epi')
      .addEventListener('click', () => openEntradaEpiModal('', ctx));
    document
      .getElementById('btn-refresh-epi-gastos')
      .addEventListener('click', () => onRefresh());

    container.querySelectorAll('[data-view-epi-entrada-fotos]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ent = (state.epiEntradas || []).find(
          (item) => item.id === btn.dataset.viewEpiEntradaFotos
        );
        if (ent) {
          const nome = (ent.epi && ent.epi.nome) || 'Entrada de EPI';
          openPhotosLightboxModal(
            ent.fotos_urls || [],
            `Fotos — ${nome} (${formatDateTime(ent.data_entrada)})`
          );
        }
      });
    });

    bindGastosChartTooltips(container);
  } else {
    document
      .getElementById('btn-nova-saida-epi')
      .addEventListener('click', () => openSaidaEpiFormModal({}, ctx));
    document
      .getElementById('btn-refresh-epi')
      .addEventListener('click', () => onRefresh());

    const search = document.getElementById('filter-epi-saidas-search');
    if (search) {
      search.addEventListener('input', (e) => {
        state.filters.epiSaidasSearch = e.target.value;
        renderEpiView(container, ctx);
        const restored = document.getElementById('filter-epi-saidas-search');
        if (restored) {
          restored.focus();
          restored.setSelectionRange(restored.value.length, restored.value.length);
        }
      });
    }

    const selectEpiNotaCard = (notaId) => {
      state.selectedEpiNotaId = notaId;
      container.querySelectorAll('[data-epi-nota-card]').forEach((c) => {
        c.classList.toggle('is-selected', c.dataset.epiNotaCard === notaId);
      });
    };

    container.querySelectorAll('[data-toggle-epi-nota]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.toggleEpiNota;
        selectEpiNotaCard(id);
        const card = container.querySelector(`[data-epi-nota-card="${CSS.escape(id)}"]`);
        const expanded = state.expandedEpiNotaIds.has(id);
        if (expanded) state.expandedEpiNotaIds.delete(id);
        else state.expandedEpiNotaIds.add(id);
        if (card) card.classList.toggle('nota-card--expanded', !expanded);
        btn.setAttribute('aria-expanded', !expanded ? 'true' : 'false');
      });
    });

    container.querySelectorAll('[data-open-epi-nota]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nota = (state.epiSaidas || []).find(
          (n) => n.id === btn.dataset.openEpiNota
        );
        if (nota) openNotaEpiModal(nota, ctx);
      });
    });

    // Botão padronizado 3 pontos verticais (Opções da Saída de EPI)
    container.querySelectorAll('[data-epi-nota-menu]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const nota = (state.epiSaidas || []).find(
          (n) => n.id === btn.dataset.epiNotaMenu
        );
        if (!nota) return;
        selectEpiNotaCard(nota.id);
        openRowActionMenu({
          anchorEl: btn,
          items: [
            {
              label: 'Abrir nota completa',
              icon: ICONS.receipt,
              onClick: () => openNotaEpiModal(nota, ctx),
            },
            {
              label: nota.foto_assinatura_url ? 'Ver / trocar foto' : 'Anexar foto',
              icon: ICONS.camera,
              onClick: () => openEpiFotoAssinaturaModal(nota, ctx),
            },
            {
              label: 'Editar',
              icon: ICONS.edit,
              shortcut: 'F3',
              onClick: () => openSaidaEpiFormModal({ existingNota: nota }, ctx),
            },
            { divider: true },
            {
              label: 'Excluir / Estornar',
              icon: ICONS.trash,
              shortcut: 'Del',
              danger: true,
              onClick: () => handleDeleteNotaEpi(nota, ctx),
            },
          ],
        });
      });
    });

    // Clique seleciona e 2 cliques no cabeçalho da nota de saída de EPI abre edição
    container.querySelectorAll('[data-epi-nota-card]').forEach((card) => {
      const header = card.querySelector('.nota-card__header');
      header.addEventListener('click', (e) => {
        if (e.target && e.target.closest('button, a, input, select')) return;
        selectEpiNotaCard(card.dataset.epiNotaCard);
      });
      bindDoubleClickEdit(
        header,
        () => {
          const nota = (state.epiSaidas || []).find(
            (n) => n.id === card.dataset.epiNotaCard
          );
          if (nota) openSaidaEpiFormModal({ existingNota: nota }, ctx);
        },
        { allowSelectors: ['.nota-card__toggle'] }
      );
    });
  }
}

// ============================================================================
// TAB 1: CATÁLOGO DE EPIS
// ============================================================================

function renderCatalogoMarkup(state) {
  const epiCats = getCategoriasByEscopo(state, 'epi');
  const query = normalizeSearchText(state.filters.epiSearch || '');
  const statusFilter = state.filters.epiStatus || 'all';
  const activeCatId = state.filters.epiCategoriaId || 'all';
  const activeSubId = state.filters.epiSubcategoriaId || null;

  const byCat = filterItemsByCategoria(
    state.epis || [],
    epiCats,
    activeCatId,
    activeSubId
  );

  const filtered = byCat.filter((e) => {
    const qty = Number(e.quantidade_atual) || 0;
    const min = Number(e.estoque_minimo) || 0;
    if (statusFilter === 'low' && !(qty > 0 && min > 0 && qty <= min)) return false;
    if (statusFilter === 'zero' && qty > 0) return false;
    if (statusFilter === 'alert' && !(qty <= 0 || (min > 0 && qty <= min))) return false;
    if (!query) return true;
    const resolvedCat = resolveItemCategoria(e, epiCats);
    const resolvedSub = resolveItemSubcategoria(e, epiCats);
    return normalizeSearchText(
      `${e.codigo || ''} ${e.codigo_barras || ''} ${e.ca || ''} ${e.nome} ${
        e.marca || ''
      } ${(resolvedCat && resolvedCat.nome) || e.categoria || ''} ${
        (resolvedSub && resolvedSub.nome) || e.subcategoria || ''
      } ${e.tamanho || ''} ${e.localizacao || ''}`
    ).includes(query);
  });

  let activeCatLabel = '';
  if (activeCatId === 'uncategorized') {
    activeCatLabel = 'Sem categoria';
  } else if (activeCatId && activeCatId !== 'all') {
    const cat = epiCats.find((c) => c.id === activeCatId);
    if (cat) {
      const sub = activeSubId
        ? (cat.subcategorias || []).find((s) => s.id === activeSubId)
        : null;
      activeCatLabel = sub ? `${cat.nome} › ${sub.nome}` : cat.nome;
    }
  }

  return `
    <div class="catalog-with-sidebar">
      ${renderCategorySidebarMarkup({
        escopo: 'epi',
        categorias: epiCats,
        items: state.epis || [],
        activeCategoriaId: activeCatId,
        activeSubcategoriaId: activeSubId,
        expandedCategoryIds: state.expandedEpiCatIds || new Set(),
        schemaReady: state.categoriasSchemaReady !== false,
      })}

      <div class="panel catalog-with-sidebar__main">
        <div class="panel-actions-bar">
          <button type="button" class="btn btn--secondary" id="btn-novo-epi">
            <span class="btn__icon">${ICONS.plus}</span>
            <span>Novo EPI</span>
            <kbd class="kbd-hint hide-sm">F2</kbd>
          </button>
          <button type="button" class="btn btn--success" id="btn-entrada-epi">
            <span class="btn__icon">${ICONS.arrowDownLeft}</span>
            <span>Registrar Entrada</span>
          </button>
        </div>

        ${
          activeCatLabel
            ? `
          <div class="cat-active-bar">
            <span class="cat-active-bar__pill">
              <span class="cat-active-bar__icon">${ICONS.folder}</span>
              <span>Filtro: <strong>${escapeHtml(activeCatLabel)}</strong></span>
              <button type="button" class="cat-active-bar__clear" id="btn-clear-epi-cat-filter" title="Mostrar todos os itens" aria-label="Limpar filtro de categoria">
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
              id="filter-epi-search"
              class="input input--search"
              placeholder="Buscar EPI por nome, marca, categoria, CA, código ou código de barras..."
              value="${escapeHtml(state.filters.epiSearch || '')}"
            />
          </div>
          <select id="filter-epi-status" class="input select-compact" aria-label="Filtrar situação">
            <option value="all" ${statusFilter === 'all' ? 'selected' : ''}>Todas as situações</option>
            <option value="alert" ${statusFilter === 'alert' ? 'selected' : ''}>Em alerta</option>
            <option value="low" ${statusFilter === 'low' ? 'selected' : ''}>Estoque baixo</option>
            <option value="zero" ${statusFilter === 'zero' ? 'selected' : ''}>Zerados</option>
          </select>
        </div>

        ${
          filtered.length === 0
            ? `
          <div class="empty-state">
            <div class="empty-state__icon">${ICONS.epi}</div>
            <h3>Nenhum EPI encontrado</h3>
            <p>${
              (state.epis || []).length === 0
                ? 'Clique em "Novo EPI" para registrar os equipamentos de proteção disponíveis no almoxarifado.'
                : 'Nenhum EPI corresponde ao filtro atual.'
            }</p>
          </div>
        `
            : `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>CA / Código</th>
                  <th>EPI</th>
                  <th>Categoria</th>
                  <th>Tamanho</th>
                  <th>Preço Unit.</th>
                  <th>Saldo</th>
                  <th>Situação</th>
                  <th class="col-actions">Ações</th>
                </tr>
              </thead>
              <tbody>
                ${filtered
                  .map(
                    (e) => `
                  <tr class="dblclick-row ${
                    state.selectedEpiId === e.id ? 'is-selected' : ''
                  }" data-epi-row="${escapeHtml(
                      e.id
                    )}" title="Clique para selecionar (F3 editar / Del excluir) ou 2 cliques para editar">
                    <td class="mono text-nowrap">
                      <div>${escapeHtml(e.ca || '—')}</div>
                      ${
                        e.codigo
                          ? `<div class="cell-secondary">${escapeHtml(e.codigo)}</div>`
                          : ''
                      }
                    </td>
                    <td>
                      <div class="cell-primary name-with-badge">
                        <span>${escapeHtml(e.nome)}</span>
                        ${renderMarcaInline(e.marca)}
                      </div>
                      ${
                        e.localizacao
                          ? `<div class="cell-secondary">Local: ${escapeHtml(
                              e.localizacao
                            )}</div>`
                          : ''
                      }
                    </td>
                    <td>${renderCategoriaSubcategoriaCell(e, epiCats, '—')}</td>
                    <td>${escapeHtml(e.tamanho || '—')}</td>
                    <td class="mono text-nowrap">
                      ${
                        Number(e.valor_unitario) > 0
                          ? escapeHtml(formatCurrency(e.valor_unitario))
                          : '<span class="cell-secondary">—</span>'
                      }
                    </td>
                    <td class="mono text-nowrap">
                      <strong>${escapeHtml(formatNumber(e.quantidade_atual))}</strong>
                      <span class="unit-label">${escapeHtml(e.unidade || 'un')}</span>
                    </td>
                    <td>${renderStockStatusBadge(e)}</td>
                    <td class="col-actions">
                      <div class="row-actions">
                        <button
                          type="button"
                          class="icon-btn item-more-btn"
                          data-epi-menu="${escapeHtml(e.id)}"
                          title="Configurações do item"
                          aria-label="Configurações do EPI ${escapeHtml(e.nome)}"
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
      </div>
    </div>
  `;
}

// ============================================================================
// TAB 2: KITS PRÉ-PRONTOS DE EPI
// ============================================================================

function resolveKitVariedMatches(variedItem, epis, epiCats) {
  if (!variedItem || !variedItem.categoria_id) return [];
  const matches = filterItemsByCategoria(
    epis || [],
    epiCats || [],
    variedItem.categoria_id,
    variedItem.subcategoria_id || null
  );
  return matches.sort((a, b) =>
    `${a.nome || ''} ${a.tamanho || ''}`.localeCompare(
      `${b.nome || ''} ${b.tamanho || ''}`,
      'pt-BR',
      { numeric: true }
    )
  );
}

function getKitVariedLabels(variedItem, epiCats) {
  const cat = (epiCats || []).find((c) => c.id === variedItem.categoria_id) || null;
  const sub =
    cat && variedItem.subcategoria_id
      ? (cat.subcategorias || []).find((s) => s.id === variedItem.subcategoria_id) || null
      : null;
  return {
    catName: (cat && cat.nome) || variedItem.categoria_nome || 'Categoria removida',
    subName: (sub && sub.nome) || variedItem.subcategoria_nome || '',
  };
}

function renderKitsMarkup(state) {
  const kits = state.epiKits || [];
  const epiCats = getCategoriasByEscopo(state, 'epi');
  const allEpis = state.epis || [];

  if (kits.length === 0) {
    return `
      <div class="panel">
        <div class="empty-state">
          <div class="empty-state__icon">${ICONS.kit}</div>
          <h3>Nenhum Kit de EPI criado</h3>
          <p>Crie modelos prontos (ex: Kit Admissão, Kit Soldador) combinando itens fixos e itens variados por categoria/subcategoria.</p>
        </div>
      </div>
    `;
  }

  return `
    <div class="kits-grid">
      ${kits
        .map((kit) => {
          const itens = kit.itens || [];
          const fixos = itens.filter((i) => i.tipo !== 'variado');
          const variados = itens.filter((i) => i.tipo === 'variado');

          const fixedOk = fixos.every(
            (i) => i.epi && Number(i.epi.quantidade_atual) >= Number(i.quantidade)
          );
          const variedOk = variados.every((i) => {
            const matches = resolveKitVariedMatches(i, allEpis, epiCats);
            return matches.some((e) => Number(e.quantidade_atual) >= Number(i.quantidade));
          });
          const hasAllStock = itens.length > 0 && fixedOk && variedOk;

          return `
            <article class="panel panel--padded kit-card dblclick-card ${
              state.selectedKitId === kit.id ? 'is-selected' : ''
            }" data-kit-card="${escapeHtml(
              kit.id
            )}" title="Clique para selecionar (F3 editar / Del excluir) ou 2 cliques para editar">
              <div class="kit-card__head">
                <div>
                  <h2 class="kit-card__title">${escapeHtml(kit.nome)}</h2>
                  ${
                    kit.descricao
                      ? `<p class="kit-card__desc">${escapeHtml(kit.descricao)}</p>`
                      : ''
                  }
                </div>
                <span class="status-pill ${
                  hasAllStock ? 'status-pill--ok' : 'status-pill--warning'
                }">
                  ${hasAllStock ? 'Estoque OK' : 'Falta item'}
                </span>
              </div>

              ${
                fixos.length > 0
                  ? `
                <div class="kit-card__group">
                  <span class="kit-card__group-label">Itens Fixos (${fixos.length})</span>
                  <ul class="kit-card__items">
                    ${fixos
                      .map((i) => {
                        const epi = i.epi || {};
                        const ok =
                          epi.id && Number(epi.quantidade_atual) >= Number(i.quantidade);
                        return `
                          <li>
                            <span class="cell-primary name-with-badge">
                              <span>${escapeHtml(epi.nome || 'EPI removido')}${
                          epi.tamanho ? ` (${escapeHtml(epi.tamanho)})` : ''
                        }</span>
                              ${renderMarcaInline(epi.marca)}
                            </span>
                            <span class="mono ${ok ? 'cell-secondary' : 'text-danger'}">
                              ${escapeHtml(formatNumber(i.quantidade))} ${escapeHtml(
                          epi.unidade || 'un'
                        )}
                            </span>
                          </li>
                        `;
                      })
                      .join('')}
                  </ul>
                </div>
              `
                  : ''
              }

              ${
                variados.length > 0
                  ? `
                <div class="kit-card__group">
                  <span class="kit-card__group-label">Itens Variados — escolha na saída (${variados.length})</span>
                  <ul class="kit-card__items">
                    ${variados
                      .map((i) => {
                        const { catName, subName } = getKitVariedLabels(i, epiCats);
                        const matches = resolveKitVariedMatches(i, allEpis, epiCats);
                        const inStockCount = matches.filter(
                          (e) => Number(e.quantidade_atual) >= Number(i.quantidade)
                        ).length;
                        const ok = inStockCount > 0;
                        return `
                          <li>
                            <span class="cell-primary name-with-badge">
                              <span class="tag">${escapeHtml(catName)}</span>
                              ${
                                subName
                                  ? `<span class="tag tag--sub">${escapeHtml(subName)}</span>`
                                  : ''
                              }
                              <span class="cell-secondary" style="font-size: 11.5px;">
                                (${inStockCount} ${inStockCount === 1 ? 'opção' : 'opções'} em estoque)
                              </span>
                            </span>
                            <span class="mono ${ok ? 'cell-secondary' : 'text-danger'}">
                              ${escapeHtml(formatNumber(i.quantidade))} un
                            </span>
                          </li>
                        `;
                      })
                      .join('')}
                  </ul>
                </div>
              `
                  : ''
              }

              <div class="kit-card__footer">
                <button type="button" class="btn btn--primary btn--sm" data-kit-use="${escapeHtml(
                  kit.id
                )}" ${itens.length === 0 ? 'disabled' : ''}>
                  <span class="btn__icon">${ICONS.saidas}</span>
                  <span>Registrar Saída do Kit</span>
                </button>
                <div class="row-actions">
                  <button
                    type="button"
                    class="icon-btn item-more-btn"
                    data-kit-menu="${escapeHtml(kit.id)}"
                    title="Opções do kit"
                    aria-label="Opções do kit ${escapeHtml(kit.nome)}"
                    aria-haspopup="menu"
                    aria-expanded="false"
                  >
                    ${ICONS.moreVertical}
                  </button>
                </div>
              </div>
            </article>
          `;
        })
        .join('')}
    </div>
  `;
}

// ============================================================================
// TAB 3: SAÍDAS EXCLUSIVAS DE EPI
// ============================================================================

function renderEpiSaidasMarkup(state) {
  const query = (state.filters.epiSaidasSearch || '').trim().toLowerCase();
  const filtered = (state.epiSaidas || [])
    .filter((nota) => {
      if (!query) return true;
      const funcName = (nota.funcionario && nota.funcionario.nome) || '';
      const funcCargo = (nota.funcionario && nota.funcionario.cargo) || '';
      const kitName = nota.kit_nome || '';
      const obs = nota.observacao || '';
      const itensText = (nota.itens || [])
        .map(
          (i) =>
            `${(i.epi && i.epi.nome) || ''} ${(i.epi && i.epi.marca) || ''} ${
              (i.epi && i.epi.ca) || ''
            }`
        )
        .join(' ');
      return `${formatEpiNotaNumero(nota.numero)} ${funcName} ${funcCargo} ${kitName} ${obs} ${itensText}`
        .toLowerCase()
        .includes(query);
    })
    .sort((a, b) => compareByDateTimeDesc(a, b, 'data_saida'));

  return `
    <div class="panel">
      <div class="panel-actions-bar">
        <button type="button" class="btn btn--primary" id="btn-nova-saida-epi">
          <span class="btn__icon">${ICONS.plus}</span>
          <span>Registrar Saída de EPI</span>
          <kbd class="kbd-hint hide-sm">F2</kbd>
        </button>
        <button type="button" class="btn btn--secondary" id="btn-refresh-epi" title="Atualizar lista">
          <span class="btn__icon">${ICONS.refresh}</span>
          <span>Atualizar</span>
        </button>
      </div>

      <div class="toolbar">
        <div class="search-box">
          <span class="search-box__icon">${ICONS.search}</span>
          <input
            type="search"
            id="filter-epi-saidas-search"
            class="input input--search"
            placeholder="Buscar saída de EPI por colaborador, cargo, kit, EPI ou nº da nota..."
            value="${escapeHtml(state.filters.epiSaidasSearch || '')}"
          />
        </div>
      </div>

      ${
        filtered.length === 0
          ? `
        <div class="empty-state">
          <div class="empty-state__icon">${ICONS.receipt}</div>
          <h3>Nenhuma saída de EPI registrada</h3>
          <p>Lance uma saída avulsa clicando em "Registrar Saída de EPI" ou use um Kit pronto na aba Kits.</p>
        </div>
      `
          : `
        <div class="notas-list">
          ${filtered
            .map((nota) => {
              const func = nota.funcionario || {};
              const autor = nota.registrado_por_profile || {};
              const itens = nota.itens || [];
              const isExpanded = state.expandedEpiNotaIds.has(nota.id);
              const isSelected = state.selectedEpiNotaId === nota.id;
              const itemCountLabel =
                itens.length === 1 ? '1 EPI' : `${itens.length} EPIs`;
              return `
                <article class="nota-card ${
                  isExpanded ? 'nota-card--expanded' : ''
                } ${isSelected ? 'is-selected' : ''}" data-epi-nota-card="${escapeHtml(
                nota.id
              )}">
                  <div class="nota-card__header" title="Clique para selecionar (F3 editar / Del excluir) ou 2 cliques para editar">
                    <button
                      type="button"
                      class="nota-card__toggle"
                      data-toggle-epi-nota="${escapeHtml(nota.id)}"
                      aria-expanded="${isExpanded ? 'true' : 'false'}"
                    >
                      <span class="nota-card__chevron">${ICONS.chevronRight}</span>
                      <span class="nota-num mono">${escapeHtml(
                        formatEpiNotaNumero(nota.numero)
                      )}</span>
                      <div class="nota-card__summary">
                        <div class="nota-card__title-row">
                          <span class="cell-primary">${escapeHtml(
                            func.nome || 'Colaborador'
                          )}</span>
                          ${
                            func.cargo
                              ? `<span class="cargo-inline">${escapeHtml(func.cargo)}</span>`
                              : ''
                          }
                          <span class="nota-count-pill mono">${escapeHtml(
                            itemCountLabel
                          )}</span>
                          ${
                            nota.kit_nome
                              ? `<span class="tag">Kit: ${escapeHtml(
                                  nota.kit_nome
                                )}</span>`
                              : ''
                          }
                          ${
                            nota.foto_assinatura_url
                              ? `<span class="status-pill status-pill--ok">Com foto</span>`
                              : ''
                          }
                        </div>
                        <div class="nota-card__preview">${escapeHtml(
                          buildEpiNotaPreview(itens)
                        )}</div>
                      </div>
                    </button>

                    <div class="nota-card__right">
                      <span class="nota-card__date mono">${escapeHtml(
                        formatDateTime(nota.data_saida)
                      )}</span>
                      <div class="row-actions">
                        <button
                          type="button"
                          class="icon-btn item-more-btn"
                          data-epi-nota-menu="${escapeHtml(nota.id)}"
                          title="Opções da saída de EPI"
                          aria-label="Opções da saída ${escapeHtml(
                            formatEpiNotaNumero(nota.numero)
                          )}"
                          aria-haspopup="menu"
                          aria-expanded="false"
                        >
                          ${ICONS.moreVertical}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div class="nota-card__collapse">
                    <div class="nota-card__collapse-inner">
                      <div class="nota-card__body">
                        <div class="nota-mini-table-wrap">
                          <table class="nota-mini-table">
                            <thead>
                              <tr>
                                <th>#</th>
                                <th>CA</th>
                                <th>EPI</th>
                                <th class="text-right">Quantidade</th>
                              </tr>
                            </thead>
                            <tbody>
                              ${itens
                                .map((item, idx) => {
                                  const epi = item.epi || {};
                                  return `
                                    <tr>
                                      <td class="mono cell-secondary">${idx + 1}</td>
                                      <td class="mono cell-secondary">${escapeHtml(
                                        epi.ca || '—'
                                      )}</td>
                                      <td class="cell-primary">
                                        <span class="name-with-badge">
                                          <span>${escapeHtml(epi.nome || 'EPI')}${
                                    epi.tamanho ? ` (${escapeHtml(epi.tamanho)})` : ''
                                  }</span>
                                          ${renderMarcaInline(epi.marca)}
                                        </span>
                                      </td>
                                      <td class="mono text-right text-nowrap">
                                        <span class="qty-chip qty-chip--out">-${escapeHtml(
                                          formatNumber(item.quantidade)
                                        )} ${escapeHtml(epi.unidade || 'un')}</span>
                                      </td>
                                    </tr>
                                  `;
                                })
                                .join('')}
                            </tbody>
                          </table>
                        </div>
                        <div class="nota-card__meta">
                          <div class="nota-card__meta-info">
                            <span><strong>Registrado por:</strong> ${escapeHtml(
                              autor.nome || '—'
                            )}</span>
                            ${
                              nota.observacao
                                ? `<span><strong>Obs.:</strong> ${escapeHtml(
                                    nota.observacao
                                  )}</span>`
                                : ''
                            }
                          </div>
                          <button type="button" class="btn btn--xs btn--secondary" data-open-epi-nota="${escapeHtml(
                            nota.id
                          )}">Abrir Nota Completa</button>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              `;
            })
            .join('')}
        </div>
      `
      }
    </div>
  `;
}

// ============================================================================
// TAB 4: GASTOS COM EPIS (GRÁFICO MULTI-COR POR FAIXA DE PREÇO + HISTÓRICO)
// ============================================================================

const PRICE_SEGMENT_COLORS = [
  '#2563EB', // 1º preço: Azul
  '#059669', // 2º preço: Verde esmeralda
  '#D97706', // 3º preço: Âmbar
  '#DC2626', // 4º preço: Coral / Vermelho
  '#0891B2', // 5º preço: Ciano
  '#4F46E5', // 6º preço: Índigo
];

function getPriceSegmentColor(index) {
  return PRICE_SEGMENT_COLORS[index % PRICE_SEGMENT_COLORS.length];
}

function getOrCreateChartTooltip() {
  let el = document.getElementById('sms-chart-tooltip');
  if (!el) {
    el = document.createElement('div');
    el.id = 'sms-chart-tooltip';
    el.className = 'chart-tooltip';
    el.setAttribute('role', 'tooltip');
    el.setAttribute('aria-hidden', 'true');
    document.body.appendChild(el);
  }
  return el;
}

function hideChartTooltip() {
  const el = document.getElementById('sms-chart-tooltip');
  if (el) {
    el.classList.remove('chart-tooltip--visible');
    el.setAttribute('aria-hidden', 'true');
  }
}

let activeTooltipScrollCleanup = null;

function bindGastosChartTooltips(container) {
  hideChartTooltip();
  if (activeTooltipScrollCleanup) {
    activeTooltipScrollCleanup();
    activeTooltipScrollCleanup = null;
  }

  const tooltip = getOrCreateChartTooltip();
  const triggers = container.querySelectorAll('[data-chart-segment]');
  if (triggers.length === 0) return;

  const positionTooltip = (anchorX, anchorY) => {
    const pad = 12;
    const rect = tooltip.getBoundingClientRect();
    let left = anchorX - rect.width / 2;
    let top = anchorY - rect.height - 12;

    if (left < pad) left = pad;
    if (left + rect.width > window.innerWidth - pad) {
      left = Math.max(pad, window.innerWidth - rect.width - pad);
    }
    if (top < pad) {
      top = anchorY + 18;
    }
    if (top + rect.height > window.innerHeight - pad) {
      top = Math.max(pad, window.innerHeight - rect.height - pad);
    }

    tooltip.style.left = `${Math.round(left)}px`;
    tooltip.style.top = `${Math.round(top)}px`;
  };

  const showForTarget = (target, clientX, clientY) => {
    const nome = target.dataset.segNome || 'EPI';
    const preco = target.dataset.segPreco || 'R$ 0,00';
    const qtd = target.dataset.segQtd || '0';
    const totalAteAqui = target.dataset.segTotalAcumulado || 'R$ 0,00';
    const gastoFaixa = target.dataset.segGastoFaixa || '';
    const cor = target.dataset.segCor || PRICE_SEGMENT_COLORS[0];
    const faixaNum = Number(target.dataset.segFaixaNum) || 1;
    const isMulti = target.dataset.segIsMulti === '1';

    tooltip.innerHTML = `
      <div class="chart-tooltip__head">
        <span class="chart-tooltip__dot" style="background: ${escapeHtml(cor)};"></span>
        <strong class="chart-tooltip__title">${escapeHtml(nome)}</strong>
        ${
          isMulti
            ? `<span class="chart-tooltip__step mono">${faixaNum}º preço</span>`
            : ''
        }
      </div>
      <div class="chart-tooltip__rows">
        <div class="chart-tooltip__row">
          <span>Preço:</span>
          <strong class="mono">${escapeHtml(preco)}</strong>
        </div>
        <div class="chart-tooltip__row">
          <span>Quantidade:</span>
          <strong class="mono">${escapeHtml(qtd)}</strong>
        </div>
        <div class="chart-tooltip__row chart-tooltip__row--total">
          <span>Valor Total Gasto:</span>
          <strong class="mono">${escapeHtml(totalAteAqui)}</strong>
        </div>
      </div>
      ${
        faixaNum > 1 && gastoFaixa
          ? `<div class="chart-tooltip__foot">Nesta faixa de preço: <strong class="mono">${escapeHtml(
              gastoFaixa
            )}</strong></div>`
          : ''
      }
    `;

    tooltip.classList.add('chart-tooltip--visible');
    tooltip.setAttribute('aria-hidden', 'false');

    if (typeof clientX === 'number' && typeof clientY === 'number') {
      positionTooltip(clientX, clientY);
    } else {
      const r = target.getBoundingClientRect();
      positionTooltip(r.left + r.width / 2, r.top);
    }
  };

  triggers.forEach((el) => {
    el.addEventListener('mouseenter', (e) => {
      showForTarget(el, e.clientX, e.clientY);
    });
    el.addEventListener('mousemove', (e) => {
      if (tooltip.classList.contains('chart-tooltip--visible')) {
        positionTooltip(e.clientX, e.clientY);
      }
    });
    el.addEventListener('mouseleave', () => {
      hideChartTooltip();
    });
    el.addEventListener('focus', () => {
      showForTarget(el);
    });
    el.addEventListener('blur', () => {
      hideChartTooltip();
    });
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      showForTarget(el);
    });
  });

  const handleOutside = (e) => {
    if (!e.target.closest || !e.target.closest('[data-chart-segment]')) {
      hideChartTooltip();
    }
  };
  const handleScroll = () => hideChartTooltip();

  document.addEventListener('click', handleOutside);
  window.addEventListener('scroll', handleScroll, true);

  activeTooltipScrollCleanup = () => {
    document.removeEventListener('click', handleOutside);
    window.removeEventListener('scroll', handleScroll, true);
    hideChartTooltip();
  };
}

function renderGastosMarkup(state) {
  const epis = state.epis || [];
  const entradas = state.epiEntradas || [];

  // Agrupa entradas por EPI em ordem cronológica para separar cada mudança de preço em um segmento colorido
  const byEpi = new Map();
  epis.forEach((e) => {
    byEpi.set(e.id, {
      id: e.id,
      nome: e.nome,
      marca: e.marca || '',
      tamanho: e.tamanho || '',
      unidade: e.unidade || 'un',
      valorAtual: Number(e.valor_unitario) || 0,
      totalGasto: 0,
      totalQtd: 0,
      comprasCount: 0,
      precos: new Set(),
      entries: [],
      segments: [],
    });
  });

  entradas.forEach((ent) => {
    const qty = Number(ent.quantidade) || 0;
    const unit = Number(ent.valor_unitario) || 0;
    const total =
      ent.valor_total !== undefined && ent.valor_total !== null
        ? Number(ent.valor_total)
        : Number((qty * unit).toFixed(2));

    let bucket = byEpi.get(ent.epi_id);
    if (!bucket) {
      const e = ent.epi || {};
      bucket = {
        id: ent.epi_id,
        nome: e.nome || 'EPI removido',
        marca: e.marca || '',
        tamanho: e.tamanho || '',
        unidade: e.unidade || 'un',
        valorAtual: unit,
        totalGasto: 0,
        totalQtd: 0,
        comprasCount: 0,
        precos: new Set(),
        entries: [],
        segments: [],
      };
      byEpi.set(ent.epi_id, bucket);
    }

    bucket.totalGasto = Number((bucket.totalGasto + total).toFixed(2));
    bucket.totalQtd = Number((bucket.totalQtd + qty).toFixed(2));
    bucket.comprasCount += 1;
    if (unit > 0) bucket.precos.add(unit.toFixed(2));
    bucket.entries.push({
      qty,
      unit,
      total,
      date: ent.data_entrada || ent.created_at || '',
      createdAt: ent.created_at || ent.data_entrada || '',
      isInitial:
        String(ent.fornecedor || '').toLowerCase() === 'estoque inicial' ||
        String(ent.observacao || '').toLowerCase().includes('saldo inicial'),
    });
  });

  // Compara por minuto da data_entrada (precisão do datetime-local) e desempata por created_at real
  const toMinuteBucket = (iso) => {
    const ms = new Date(iso).getTime();
    return Number.isFinite(ms) ? Math.floor(ms / 60000) : 0;
  };
  const compareChrono = (a, b) => {
    const minDiff = toMinuteBucket(a.date) - toMinuteBucket(b.date);
    if (minDiff !== 0) return minDiff;
    if (a.isInitial !== b.isInitial) return a.isInitial ? -1 : 1;
    const cA = new Date(a.createdAt).getTime() || 0;
    const cB = new Date(b.createdAt).getTime() || 0;
    if (cA !== cB) return cA - cB;
    return (new Date(a.date).getTime() || 0) - (new Date(b.date).getTime() || 0);
  };

  // Constrói segmentos cronológicos de preço (Azul = preço inicial; cada alteração inicia nova cor após a anterior)
  byEpi.forEach((bucket) => {
    const chrono = [...bucket.entries].filter((e) => e.total > 0).sort(compareChrono);

    let runningTotal = 0;
    chrono.forEach((entry) => {
      const unitKey = entry.unit.toFixed(2);
      const lastSeg = bucket.segments[bucket.segments.length - 1];
      runningTotal = Number((runningTotal + entry.total).toFixed(2));

      if (lastSeg && lastSeg.unitKey === unitKey) {
        lastSeg.qty = Number((lastSeg.qty + entry.qty).toFixed(2));
        lastSeg.segmentTotal = Number((lastSeg.segmentTotal + entry.total).toFixed(2));
        lastSeg.cumulativeTotal = runningTotal;
        lastSeg.compras += 1;
        lastSeg.lastDate = entry.date;
      } else {
        const idx = bucket.segments.length;
        bucket.segments.push({
          index: idx,
          unitKey,
          unitPrice: entry.unit,
          qty: entry.qty,
          segmentTotal: entry.total,
          cumulativeTotal: runningTotal,
          compras: 1,
          color: getPriceSegmentColor(idx),
          firstDate: entry.date,
          lastDate: entry.date,
        });
      }
    });
  });

  const rows = Array.from(byEpi.values()).sort(
    (a, b) => b.totalGasto - a.totalGasto || a.nome.localeCompare(b.nome, 'pt-BR')
  );

  const totalInvestido = rows.reduce((acc, r) => acc + r.totalGasto, 0);
  const maxGasto = rows.reduce((max, r) => Math.max(max, r.totalGasto), 0);
  const maiorItem = rows.find((r) => r.totalGasto > 0) || null;
  const comprasComValor = entradas.filter((e) => Number(e.valor_total) > 0).length;

  return `
    <div class="metrics-strip">
      <div class="metric-card">
        <span class="metric-card__label">Total Investido em EPIs</span>
        <strong class="metric-card__value mono">${escapeHtml(
          formatCurrency(totalInvestido)
        )}</strong>
      </div>
      <div class="metric-card">
        <span class="metric-card__label">Entradas Registradas</span>
        <strong class="metric-card__value mono">${entradas.length}</strong>
      </div>
      <div class="metric-card">
        <span class="metric-card__label">Compras com Valor</span>
        <strong class="metric-card__value mono">${comprasComValor}</strong>
      </div>
      <div class="metric-card">
        <span class="metric-card__label">Maior Investimento</span>
        <strong class="metric-card__value metric-card__value--sm">
          ${maiorItem ? escapeHtml(maiorItem.nome) : '—'}
        </strong>
        ${
          maiorItem
            ? `<span class="cell-secondary mono">${escapeHtml(
                formatCurrency(maiorItem.totalGasto)
              )}</span>`
            : ''
        }
      </div>
    </div>

    <div class="panel panel--padded">
      <div class="section-head">
        <h2>Investimento Acumulado por EPI</h2>
        <p>Cada mudança de preço adiciona uma nova cor na barra. Passe o mouse (ou toque) sobre cada cor para ver preço, quantidade e total gasto até aquele momento.</p>
      </div>

      ${
        rows.length === 0
          ? `
        <div class="empty-state">
          <div class="empty-state__icon">${ICONS.relatorio}</div>
          <h3>Sem dados para o gráfico</h3>
          <p>Cadastre EPIs e registre entradas com valor unitário para visualizar o gráfico de gastos.</p>
        </div>
      `
          : `
        <div class="chart-list" role="list" aria-label="Gráfico de gastos por EPI">
          ${rows
            .map((r) => {
              const displayName = `${r.nome}${r.tamanho ? ` (${r.tamanho})` : ''}`;
              const share =
                totalInvestido > 0
                  ? ((r.totalGasto / totalInvestido) * 100).toFixed(1)
                  : '0.0';
              const hasSegments = r.segments.length > 0 && maxGasto > 0;
              const isMultiPrice = r.segments.length > 1;
              return `
                <div class="chart-row" role="listitem">
                  <div class="chart-row__head">
                    <div class="chart-row__name">
                      <span class="cell-primary">${escapeHtml(displayName)}</span>
                      ${renderMarcaInline(r.marca)}
                      ${
                        isMultiPrice
                          ? `<span class="tag">${r.segments.length} faixas de preço</span>`
                          : ''
                      }
                    </div>
                    <strong class="chart-row__value mono">${escapeHtml(
                      formatCurrency(r.totalGasto)
                    )}</strong>
                  </div>

                  <div class="chart-bar-track chart-bar-track--segmented">
                    ${
                      hasSegments
                        ? r.segments
                            .map((seg, idx) => {
                              const rawPct = (seg.segmentTotal / maxGasto) * 100;
                              const widthPct = Math.max(rawPct, 2.2);
                              const qtdLabel = `${formatNumber(seg.qty)} ${r.unidade}`;
                              return `
                                <button
                                  type="button"
                                  class="chart-segment"
                                  style="width: ${widthPct.toFixed(2)}%; background: ${escapeHtml(
                                seg.color
                              )};"
                                  data-chart-segment="1"
                                  data-seg-nome="${escapeHtml(displayName)}"
                                  data-seg-preco="${escapeHtml(formatCurrency(seg.unitPrice))}"
                                  data-seg-qtd="${escapeHtml(qtdLabel)}"
                                  data-seg-total-acumulado="${escapeHtml(
                                    formatCurrency(seg.cumulativeTotal)
                                  )}"
                                  data-seg-gasto-faixa="${escapeHtml(
                                    formatCurrency(seg.segmentTotal)
                                  )}"
                                  data-seg-cor="${escapeHtml(seg.color)}"
                                  data-seg-faixa-num="${idx + 1}"
                                  data-seg-is-multi="${isMultiPrice ? '1' : '0'}"
                                  aria-label="${escapeHtml(
                                    `${displayName} — Preço: ${formatCurrency(
                                      seg.unitPrice
                                    )}, Quantidade: ${qtdLabel}, Valor Total Gasto: ${formatCurrency(
                                      seg.cumulativeTotal
                                    )}`
                                  )}"
                                ></button>
                              `;
                            })
                            .join('')
                        : ''
                    }
                  </div>

                  ${
                    r.segments.length > 0
                      ? `
                    <div class="chart-legend">
                      ${r.segments
                        .map((seg, idx) => {
                          const qtdLabel = `${formatNumber(seg.qty)} ${r.unidade}`;
                          return `
                            <button
                              type="button"
                              class="chart-legend__item"
                              data-chart-segment="1"
                              data-seg-nome="${escapeHtml(displayName)}"
                              data-seg-preco="${escapeHtml(formatCurrency(seg.unitPrice))}"
                              data-seg-qtd="${escapeHtml(qtdLabel)}"
                              data-seg-total-acumulado="${escapeHtml(
                                formatCurrency(seg.cumulativeTotal)
                              )}"
                              data-seg-gasto-faixa="${escapeHtml(
                                formatCurrency(seg.segmentTotal)
                              )}"
                              data-seg-cor="${escapeHtml(seg.color)}"
                              data-seg-faixa-num="${idx + 1}"
                              data-seg-is-multi="${isMultiPrice ? '1' : '0'}"
                            >
                              <span class="chart-legend__dot" style="background: ${escapeHtml(
                                seg.color
                              )};"></span>
                              <span class="mono">${escapeHtml(
                                formatCurrency(seg.unitPrice)
                              )}</span>
                              <span class="cell-secondary">(${escapeHtml(qtdLabel)})</span>
                            </button>
                          `;
                        })
                        .join('')}
                    </div>
                  `
                      : ''
                  }

                  <div class="chart-row__meta">
                    <span>${escapeHtml(formatNumber(r.totalQtd))} ${escapeHtml(
                r.unidade
              )} comprados em ${r.comprasCount} ${
                r.comprasCount === 1 ? 'entrada' : 'entradas'
              }</span>
                    <span class="mono">
                      ${
                        r.valorAtual > 0
                          ? `Último preço: ${escapeHtml(formatCurrency(r.valorAtual))}`
                          : 'Sem preço informado'
                      }${totalInvestido > 0 ? ` • ${share}%` : ''}
                    </span>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `
      }
    </div>

    <div class="panel">
      <div class="toolbar">
        <strong style="font-size: 14px;">Histórico de Entradas / Compras de EPI (${entradas.length})</strong>
      </div>
      ${
        entradas.length === 0
          ? `
        <div class="empty-state">
          <div class="empty-state__icon">${ICONS.arrowDownLeft}</div>
          <h3>Nenhuma entrada de EPI registrada</h3>
          <p>Clique em "Registrar Entrada" para lançar uma compra com preço e fotos.</p>
        </div>
      `
          : `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Data / Hora</th>
                <th>EPI</th>
                <th>Qtd.</th>
                <th>Valor Unit.</th>
                <th>Total Compra</th>
                <th>Fornecedor / Obs.</th>
                <th>Fotos</th>
              </tr>
            </thead>
            <tbody>
              ${entradas
                .map((ent) => {
                  const epi = ent.epi || {};
                  const fotos = Array.isArray(ent.fotos_urls) ? ent.fotos_urls : [];
                  return `
                    <tr>
                      <td class="mono text-nowrap">${escapeHtml(
                        formatDateTime(ent.data_entrada)
                      )}</td>
                      <td>
                        <div class="cell-primary name-with-badge">
                          <span>${escapeHtml(epi.nome || 'EPI removido')}${
                    epi.tamanho ? ` (${escapeHtml(epi.tamanho)})` : ''
                  }</span>
                          ${renderMarcaInline(epi.marca)}
                        </div>
                        ${
                          epi.ca
                            ? `<div class="cell-secondary mono">${escapeHtml(epi.ca)}</div>`
                            : ''
                        }
                      </td>
                      <td class="mono text-nowrap">
                        <span class="qty-chip qty-chip--in">+${escapeHtml(
                          formatNumber(ent.quantidade)
                        )} ${escapeHtml(epi.unidade || 'un')}</span>
                      </td>
                      <td class="mono text-nowrap">${escapeHtml(
                        formatCurrency(ent.valor_unitario)
                      )}</td>
                      <td class="mono text-nowrap"><strong>${escapeHtml(
                        formatCurrency(ent.valor_total)
                      )}</strong></td>
                      <td>
                        <div>${escapeHtml(ent.fornecedor || '—')}</div>
                        ${
                          ent.observacao
                            ? `<div class="cell-secondary">${escapeHtml(ent.observacao)}</div>`
                            : ''
                        }
                      </td>
                      <td class="text-nowrap">
                        ${
                          fotos.length > 0
                            ? `
                          <button
                            type="button"
                            class="btn btn--xs btn--soft-neutral"
                            data-view-epi-entrada-fotos="${escapeHtml(ent.id)}"
                            title="Ver fotos anexadas"
                          >
                            <span class="btn__icon">${ICONS.images}</span>
                            <span>${fotos.length}</span>
                          </button>
                        `
                            : '<span class="cell-secondary">—</span>'
                        }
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

// ============================================================================
// MODAIS DO MÓDULO EPI
// ============================================================================

function buildEpiHistoryFromState(epiId, state) {
  if (!epiId || !state) return [];
  const events = [];

  (state.epiEntradas || [])
    .filter((ent) => ent.epi_id === epiId)
    .forEach((ent) => {
      events.push({
        id: `epi-ent-${ent.id}`,
        tipo: 'entrada',
        data: ent.data_entrada || ent.created_at,
        quantidade: Number(ent.quantidade) || 0,
        valor_unitario: Number(ent.valor_unitario) || 0,
        valor_total: Number(ent.valor_total) || 0,
        fornecedor: ent.fornecedor || null,
        nota_id: null,
        nota_numero: null,
        kit_nome: null,
        funcionario: null,
        registrado_por_nome:
          (ent.registrado_por_profile && ent.registrado_por_profile.nome) || null,
        observacao: ent.observacao || null,
        nota_observacao: null,
        fotos_urls: Array.isArray(ent.fotos_urls) ? ent.fotos_urls : [],
      });
    });

  (state.epiSaidas || []).forEach((nota) => {
    (nota.itens || [])
      .filter((item) => item.epi_id === epiId)
      .forEach((item) => {
        events.push({
          id: `epi-saida-item-${item.id}`,
          tipo: 'saida',
          data: nota.data_saida || nota.created_at,
          quantidade: Number(item.quantidade) || 0,
          valor_unitario: null,
          valor_total: null,
          fornecedor: null,
          nota_id: nota.id,
          nota_numero: nota.numero,
          kit_nome: nota.kit_nome || null,
          funcionario: nota.funcionario || null,
          registrado_por_nome:
            (nota.registrado_por_profile && nota.registrado_por_profile.nome) || null,
          observacao: item.observacao || null,
          nota_observacao: nota.observacao || null,
          fotos_urls: item.foto_url ? [item.foto_url] : [],
        });
      });
  });

  return events.sort((a, b) => compareByDateTimeDesc(a, b, 'data'));
}

function openEpiModal(existing, ctx, initialTab = 'dados') {
  const isEdit = Boolean(existing);
  const unidades = ['un', 'par', 'cx', 'pct', 'jg'];
  const initialFotoUrl = existing && existing.foto_url ? existing.foto_url : null;
  const epiTabs = ['dados', 'historico'];
  let activeTab = epiTabs.includes(initialTab) ? initialTab : 'dados';
  let historyFilter = 'all';
  let historyEvents = isEdit ? buildEpiHistoryFromState(existing.id, ctx.state) : [];
  const epiCats = getCategoriasByEscopo(ctx.state, 'epi');
  const prefillCatObj =
    !isEdit &&
    ctx.state.filters &&
    ctx.state.filters.epiCategoriaId &&
    ctx.state.filters.epiCategoriaId !== 'all' &&
    ctx.state.filters.epiCategoriaId !== 'uncategorized'
      ? {
          categoria_id: ctx.state.filters.epiCategoriaId,
          subcategoria_id: ctx.state.filters.epiSubcategoriaId || null,
        }
      : null;

  openModal({
    title: isEdit
      ? `${existing.nome}${existing.tamanho ? ` (${existing.tamanho})` : ''}`
      : 'Novo EPI',
    subtitle: isEdit
      ? `${existing.marca ? `${existing.marca} • ` : ''}${
          existing.categoria
            ? `${existing.categoria}${existing.subcategoria ? ` › ${existing.subcategoria}` : ''} • `
            : ''
        }${existing.ca || 'Sem CA'}${existing.codigo ? ` • ${existing.codigo}` : ''} • Saldo atual: ${formatNumber(existing.quantidade_atual)} ${existing.unidade || 'un'}`
      : 'Cadastre um novo equipamento de proteção no catálogo de SMS.',
    size: 'full',
    bodyHtml: `
      <div class="fullscreen-form" id="epi-modal-shell">
        <div class="top-tabs top-tabs--modal" role="tablist" aria-label="Seções do EPI">
          <button
            type="button"
            role="tab"
            class="top-tab ${activeTab === 'dados' ? 'top-tab--active' : ''}"
            data-epi-modal-tab="dados"
            aria-selected="${activeTab === 'dados'}"
          >
            Dados
          </button>
          <button
            type="button"
            role="tab"
            class="top-tab ${activeTab === 'historico' ? 'top-tab--active' : ''}"
            data-epi-modal-tab="historico"
            aria-selected="${activeTab === 'historico'}"
          >
            Histórico
            <span class="count-pill" id="epi-hist-count">${historyEvents.length}</span>
          </button>
        </div>

        <div id="epi-modal-tab-content" class="modal-tab-content">
          <div id="epi-panel-dados" class="modal-tab-pane" ${
            activeTab !== 'dados' ? 'hidden' : ''
          }>
            <form id="epi-form" class="form-stack modal-tab-form">
              <div class="catalog-form-grid">
                <div class="form-stack">
                  <div class="form-row form-row--3">
                    <div class="field">
                      <label for="epi-ca" class="field__label">CA (Certificado de Aprovação)</label>
                      <input type="text" id="epi-ca" class="input mono" placeholder="Ex: CA 31469" value="${escapeHtml(
                        existing ? existing.ca || '' : ''
                      )}" />
                    </div>
                    <div class="field">
                      <label for="epi-codigo" class="field__label">Código Interno</label>
                      <input type="text" id="epi-codigo" class="input mono" placeholder="Ex: EPI-001" value="${escapeHtml(
                        existing ? existing.codigo || '' : ''
                      )}" />
                    </div>
                    <div class="field">
                      <label for="epi-codigo-barras" class="field__label">Código de Barras</label>
                      <input type="text" id="epi-codigo-barras" class="input mono" placeholder="Ex: 7891234567890" value="${escapeHtml(
                        existing ? existing.codigo_barras || '' : ''
                      )}" />
                    </div>
                  </div>

                  <div class="form-row form-row--3">
                    <div class="field">
                      <label for="epi-nome" class="field__label">Nome do EPI *</label>
                      <input type="text" id="epi-nome" class="input" placeholder="Ex: Capacete de Segurança" value="${escapeHtml(
                        existing ? existing.nome : ''
                      )}" required />
                    </div>
                    <div class="field">
                      <label for="epi-marca" class="field__label">Marca</label>
                      <input type="text" id="epi-marca" class="input" placeholder="Ex: 3M, Danny, Marluvas" value="${escapeHtml(
                        existing ? existing.marca || '' : ''
                      )}" />
                    </div>
                    <div class="field">
                      <label for="epi-tamanho" class="field__label">Tamanho / Modelo</label>
                      <input type="text" id="epi-tamanho" class="input" placeholder="Ex: G, 42, Único" value="${escapeHtml(
                        existing ? existing.tamanho || '' : ''
                      )}" />
                    </div>
                  </div>

                  ${renderCategoriaSubcategoriaFieldsMarkup({
                    prefix: 'epi',
                    categorias: epiCats,
                    existing: existing || prefillCatObj,
                  })}

                  <div class="form-row form-row--3">
                    <div class="field">
                      <label for="epi-unidade" class="field__label">Unidade *</label>
                      <select id="epi-unidade" class="input">
                        ${unidades
                          .map(
                            (u) =>
                              `<option value="${u}" ${
                                existing && existing.unidade === u ? 'selected' : ''
                              }>${u}</option>`
                          )
                          .join('')}
                      </select>
                    </div>
                    <div class="field">
                      <label for="epi-valor" class="field__label">Valor Unitário (R$)</label>
                      <input type="number" id="epi-valor" class="input mono" step="0.01" min="0" placeholder="0,00" value="${
                        existing && Number(existing.valor_unitario) > 0
                          ? Number(existing.valor_unitario).toFixed(2)
                          : ''
                      }" />
                    </div>
                    <div class="field">
                      <label for="epi-minimo" class="field__label">Estoque Mínimo</label>
                      <input type="number" id="epi-minimo" class="input mono" step="any" min="0" value="${
                        existing ? Number(existing.estoque_minimo) : 0
                      }" />
                    </div>
                  </div>

                  <div class="form-row">
                    ${
                      !isEdit
                        ? `
                      <div class="field">
                        <label for="epi-inicial" class="field__label">Estoque Inicial</label>
                        <input type="number" id="epi-inicial" class="input mono" step="any" min="0" value="0" />
                      </div>
                    `
                        : `
                      <div class="field">
                        <label for="epi-qtd-atual" class="field__label">Quantidade em Estoque *</label>
                        <input
                          type="number"
                          id="epi-qtd-atual"
                          class="input mono"
                          step="any"
                          min="0"
                          value="${Number(existing.quantidade_atual) || 0}"
                          required
                        />
                      </div>
                    `
                    }
                    <div class="field">
                      <label for="epi-local" class="field__label">Localização</label>
                      <input type="text" id="epi-local" class="input" placeholder="Ex: Armário EPI 1" value="${escapeHtml(
                        existing ? existing.localizacao || '' : ''
                      )}" />
                    </div>
                  </div>

                  ${
                    !isEdit
                      ? `<div id="epi-inicial-total" class="calc-total-bar" style="display: none;">
                          <span>Investimento inicial estimado</span>
                          <strong class="mono" id="epi-inicial-total-val">R$ 0,00</strong>
                        </div>`
                      : ''
                  }

                  <div class="field">
                    <label for="epi-obs" class="field__label">Observação</label>
                    <textarea id="epi-obs" class="input textarea" rows="3">${escapeHtml(
                      existing ? existing.observacao || '' : ''
                    )}</textarea>
                  </div>
                </div>

                <div class="material-inspector">
                  <div class="material-inspector__section-head">
                    <span class="field__label">Foto do EPI (opcional)</span>
                  </div>
                  <div class="material-inspector__photo-stage" id="epi-photo-stage"></div>
                  <div class="material-inspector__photo-actions">
                    <label class="btn btn--secondary btn--sm">
                      <span class="btn__icon">${ICONS.camera}</span>
                      <span id="epi-photo-btn-text">${initialFotoUrl ? 'Trocar Foto' : 'Selecionar Foto'}</span>
                      <input type="file" id="epi-photo-input" accept="image/*" hidden />
                    </label>
                    <button type="button" class="btn btn--ghost btn--sm" id="epi-photo-remove" style="display: ${
                      initialFotoUrl ? 'inline-flex' : 'none'
                    };">
                      Remover Foto
                    </button>
                  </div>
                  <span class="field__hint">Esta foto aparece automaticamente ao selecionar o EPI nas Saídas de SMS.</span>
                </div>
              </div>

              <div id="epi-feedback" class="form-feedback"></div>
              <div class="modal__footer">
                <button type="button" class="btn btn--secondary" id="epi-cancel">Cancelar</button>
                <button type="submit" class="btn btn--primary" id="epi-submit">${
                  isEdit ? 'Salvar Alterações' : 'Cadastrar EPI'
                }</button>
              </div>
            </form>
          </div>

          <div id="epi-panel-historico" class="modal-tab-pane" ${
            activeTab !== 'historico' ? 'hidden' : ''
          }>
            <div id="epi-history-body" class="material-history-wrap"></div>
            <div class="modal__footer modal__footer--split">
              <div class="row-actions" style="flex-wrap: wrap;">
                ${
                  isEdit
                    ? `
                  <button type="button" class="btn btn--success btn--sm" id="epi-hist-entrada">
                    <span class="btn__icon">${ICONS.arrowDownLeft}</span>
                    <span>Registrar Entrada</span>
                  </button>
                  <button
                    type="button"
                    class="btn btn--secondary btn--sm"
                    id="epi-hist-saida"
                    ${Number(existing.quantidade_atual) <= 0 ? 'disabled' : ''}
                  >
                    <span class="btn__icon">${ICONS.saidas}</span>
                    <span>Registrar Saída</span>
                  </button>
                `
                    : ''
                }
              </div>
              <button type="button" class="btn btn--primary btn--sm" id="epi-hist-close">
                Fechar
              </button>
            </div>
          </div>
        </div>
      </div>
    `,
    onMount(modal) {
      let currentFotoUrl = initialFotoUrl;
      let pendingFile = null;
      let pendingPreviewUrl = null;
      let isMounted = true;

      const shellEl = modal.querySelector('#epi-modal-shell');
      const tabContentEl = modal.querySelector('#epi-modal-tab-content');
      const dadosPane = modal.querySelector('#epi-panel-dados');
      const historicoPane = modal.querySelector('#epi-panel-historico');
      const histCountEl = modal.querySelector('#epi-hist-count');
      const histBodyEl = modal.querySelector('#epi-history-body');
      const tabButtons = Array.from(modal.querySelectorAll('[data-epi-modal-tab]'));

      const renderHistoryPane = () => {
        if (!histBodyEl) return;
        if (histCountEl) histCountEl.textContent = String(historyEvents.length);

        if (!isEdit) {
          histBodyEl.innerHTML = `
            <div class="empty-state">
              <div class="empty-state__icon">${ICONS.epi}</div>
              <h3>Sem histórico ainda</h3>
              <p>Cadastre o EPI na aba <strong>Dados</strong> primeiro para acompanhar todas as entradas e saídas dele aqui.</p>
            </div>
          `;
          return;
        }

        const unit = existing.unidade || 'un';
        const entradasList = historyEvents.filter((ev) => ev.tipo === 'entrada');
        const saidasList = historyEvents.filter((ev) => ev.tipo === 'saida');
        const totalEntradasQtd = entradasList.reduce((acc, ev) => acc + (Number(ev.quantidade) || 0), 0);
        const totalSaidasQtd = saidasList.reduce((acc, ev) => acc + (Number(ev.quantidade) || 0), 0);

        const filteredEvents = historyEvents.filter((ev) => {
          if (historyFilter === 'entrada') return ev.tipo === 'entrada';
          if (historyFilter === 'saida') return ev.tipo === 'saida';
          return true;
        });

        histBodyEl.innerHTML = `
          <div class="material-history-stats">
            <div class="material-history-stat">
              <span class="material-history-stat__label">Saldo Atual</span>
              <strong class="material-history-stat__value mono">${escapeHtml(
                formatNumber(existing.quantidade_atual)
              )} <span class="unit-label">${escapeHtml(unit)}</span></strong>
            </div>
            <div class="material-history-stat material-history-stat--in">
              <span class="material-history-stat__label">Total de Entradas (${entradasList.length})</span>
              <strong class="material-history-stat__value mono">+${escapeHtml(
                formatNumber(totalEntradasQtd)
              )} <span class="unit-label">${escapeHtml(unit)}</span></strong>
            </div>
            <div class="material-history-stat material-history-stat--out">
              <span class="material-history-stat__label">Total de Saídas (${saidasList.length})</span>
              <strong class="material-history-stat__value mono">-${escapeHtml(
                formatNumber(totalSaidasQtd)
              )} <span class="unit-label">${escapeHtml(unit)}</span></strong>
            </div>
          </div>

          <div class="material-history-toolbar">
            <div class="segmented" role="tablist" aria-label="Filtrar movimentações do EPI">
              <button
                type="button"
                class="segmented__btn ${historyFilter === 'all' ? 'segmented__btn--active' : ''}"
                data-epi-hist-filter="all"
              >
                Todos <span class="count-pill">${historyEvents.length}</span>
              </button>
              <button
                type="button"
                class="segmented__btn ${historyFilter === 'entrada' ? 'segmented__btn--active' : ''}"
                data-epi-hist-filter="entrada"
              >
                Entradas <span class="count-pill">${entradasList.length}</span>
              </button>
              <button
                type="button"
                class="segmented__btn ${historyFilter === 'saida' ? 'segmented__btn--active' : ''}"
                data-epi-hist-filter="saida"
              >
                Saídas <span class="count-pill">${saidasList.length}</span>
              </button>
            </div>
          </div>

          ${
            filteredEvents.length === 0
              ? `
            <div class="empty-state">
              <div class="empty-state__icon">${ICONS.receipt}</div>
              <h3>Nenhuma movimentação registrada</h3>
              <p>${
                historyEvents.length === 0
                  ? 'Quando houver entradas ou saídas deste EPI, todas as datas e detalhes aparecerão aqui.'
                  : 'Nenhuma movimentação corresponde ao filtro selecionado.'
              }</p>
            </div>
          `
              : `
            <div class="panel">
              <div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Tipo</th>
                      <th>Data / Hora</th>
                      <th>Quantidade</th>
                      <th>Colaborador / Origem</th>
                      <th>Observação / Fotos</th>
                      <th>Registrado por</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${filteredEvents
                      .map((ev) => {
                        const isEntrada = ev.tipo === 'entrada';
                        const func = ev.funcionario || null;
                        const obsText = [ev.observacao, ev.nota_observacao]
                          .filter(Boolean)
                          .join(' • ');
                        const fotos = Array.isArray(ev.fotos_urls) ? ev.fotos_urls : [];

                        return `
                          <tr>
                            <td class="text-nowrap">
                              <span class="status-pill ${
                                isEntrada ? 'status-pill--ok' : 'status-pill--danger'
                              }">
                                ${isEntrada ? 'Entrada' : 'Saída'}
                              </span>
                            </td>
                            <td class="mono text-nowrap">${escapeHtml(formatDateTime(ev.data))}</td>
                            <td class="mono text-nowrap">
                              <span class="qty-chip ${
                                isEntrada ? 'qty-chip--in' : 'qty-chip--out'
                              }">${isEntrada ? '+' : '-'}${escapeHtml(
                          formatNumber(ev.quantidade)
                        )} ${escapeHtml(unit)}</span>
                              ${
                                isEntrada && Number(ev.valor_unitario) > 0
                                  ? `<div class="cell-secondary">${escapeHtml(
                                      formatCurrency(ev.valor_unitario)
                                    )}/un</div>`
                                  : ''
                              }
                            </td>
                            <td>
                              ${
                                isEntrada
                                  ? `<div class="cell-primary">${escapeHtml(
                                      ev.fornecedor || 'Entrada de EPI'
                                    )}</div>`
                                  : `
                                    <div class="hist-origin-row">
                                      <span class="cell-primary">${escapeHtml(
                                        (func && func.nome) || 'Colaborador não informado'
                                      )}</span>
                                      ${
                                        func && func.cargo
                                          ? `<span class="cargo-inline">${escapeHtml(func.cargo)}</span>`
                                          : ''
                                      }
                                    </div>
                                    <div class="row-actions" style="margin-top: 4px; flex-wrap: wrap;">
                                      ${
                                        ev.nota_id
                                          ? `<button type="button" class="btn btn--xs btn--soft-neutral" data-epi-hist-open-nota="${escapeHtml(
                                              ev.nota_id
                                            )}">
                                              <span class="btn__icon">${ICONS.receipt}</span>
                                              <span>${escapeHtml(formatEpiNotaNumero(ev.nota_numero))}</span>
                                            </button>`
                                          : ''
                                      }
                                      ${
                                        ev.kit_nome
                                          ? `<span class="tag">Kit: ${escapeHtml(ev.kit_nome)}</span>`
                                          : ''
                                      }
                                    </div>
                                  `
                              }
                            </td>
                            <td class="cell-obs">
                              ${obsText ? `<div>${escapeHtml(obsText)}</div>` : '<span class="cell-secondary">—</span>'}
                              ${
                                fotos.length > 0
                                  ? `<button type="button" class="btn btn--xs btn--soft-neutral" data-epi-hist-view-fotos="${escapeHtml(
                                      ev.id
                                    )}" style="margin-top: 4px;">
                                      <span class="btn__icon">${ICONS.images}</span>
                                      <span>${fotos.length} ${fotos.length === 1 ? 'foto' : 'fotos'}</span>
                                    </button>`
                                  : ''
                              }
                            </td>
                            <td class="cell-secondary text-nowrap">${escapeHtml(
                              ev.registrado_por_nome || '—'
                            )}</td>
                          </tr>
                        `;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>
            </div>
          `
          }
        `;

        histBodyEl.querySelectorAll('[data-epi-hist-filter]').forEach((btn) => {
          btn.addEventListener('click', () => {
            historyFilter = btn.dataset.epiHistFilter;
            renderHistoryPane();
          });
        });

        histBodyEl.querySelectorAll('[data-epi-hist-open-nota]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const nota = (ctx.state.epiSaidas || []).find(
              (n) => n.id === btn.dataset.epiHistOpenNota
            );
            if (nota) {
              isMounted = false;
              if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
              openNotaEpiModal(nota, ctx);
            } else {
              showToast('Nota fora da janela recente carregada.', 'info');
            }
          });
        });

        histBodyEl.querySelectorAll('[data-epi-hist-view-fotos]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const ev = historyEvents.find((item) => item.id === btn.dataset.epiHistViewFotos);
            if (ev && ev.fotos_urls && ev.fotos_urls.length > 0) {
              openPhotosLightboxModal(
                ev.fotos_urls,
                `Fotos — ${existing.nome} (${formatDateTime(ev.data)})`
              );
            }
          });
        });
      };

      const switchTab = (nextTab, direction = null) => {
        if (!epiTabs.includes(nextTab) || nextTab === activeTab) return;
        const oldIdx = epiTabs.indexOf(activeTab);
        const newIdx = epiTabs.indexOf(nextTab);
        const slideDir = direction || (newIdx > oldIdx ? 'left' : 'right');
        activeTab = nextTab;

        tabButtons.forEach((btn) => {
          const isActive = btn.dataset.epiModalTab === activeTab;
          btn.classList.toggle('top-tab--active', isActive);
          btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
        });

        dadosPane.hidden = activeTab !== 'dados';
        historicoPane.hidden = activeTab !== 'historico';
        applyTabSlideAnimation(activeTab === 'dados' ? dadosPane : historicoPane, slideDir);
      };

      tabButtons.forEach((btn) => {
        btn.addEventListener('click', () => switchTab(btn.dataset.epiModalTab));
      });

      bindSwipeTabs(tabContentEl, {
        tabs: epiTabs,
        getCurrentTab: () => activeTab,
        allowInsideModal: true,
        onChangeTab: (nextTab, dir) => switchTab(nextTab, dir),
      });

      renderHistoryPane();

      if (isEdit) {
        listEpiHistory(existing.id)
          .then((freshEvents) => {
            if (!isMounted || !document.body.contains(shellEl)) return;
            historyEvents = freshEvents;
            renderHistoryPane();
          })
          .catch(() => {
            // Mantém o histórico já montado da memória caso falhe
          });
      }

      const histEntradaBtn = modal.querySelector('#epi-hist-entrada');
      if (histEntradaBtn) {
        histEntradaBtn.addEventListener('click', () => {
          isMounted = false;
          if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
          openEntradaEpiModal(existing.id, ctx);
        });
      }
      const histSaidaBtn = modal.querySelector('#epi-hist-saida');
      if (histSaidaBtn) {
        histSaidaBtn.addEventListener('click', () => {
          isMounted = false;
          if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
          openSaidaEpiFormModal({ preselectedEpiId: existing.id }, ctx);
        });
      }
      const histCloseBtn = modal.querySelector('#epi-hist-close');
      if (histCloseBtn) {
        histCloseBtn.addEventListener('click', () => {
          isMounted = false;
          if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
          closeModal();
        });
      }

      const photoStage = modal.querySelector('#epi-photo-stage');
      const photoInput = modal.querySelector('#epi-photo-input');
      const photoBtnText = modal.querySelector('#epi-photo-btn-text');
      const photoRemoveBtn = modal.querySelector('#epi-photo-remove');

      const renderPhotoStage = () => {
        const displayUrl = pendingPreviewUrl || currentFotoUrl;
        if (displayUrl) {
          photoStage.innerHTML = `
            <a href="${escapeHtml(displayUrl)}" target="_blank" rel="noopener" class="material-inspector__photo-link">
              <img src="${escapeHtml(displayUrl)}" alt="Foto do EPI" class="material-inspector__photo-img" />
            </a>
          `;
          photoBtnText.textContent = 'Trocar Foto';
          photoRemoveBtn.style.display = 'inline-flex';
        } else {
          photoStage.innerHTML = `
            <div class="material-inspector__photo-empty">
              <span class="material-inspector__photo-icon">${ICONS.camera}</span>
              <strong>Sem foto cadastrada</strong>
              <span>Toque abaixo para escolher uma foto da galeria ou câmera.</span>
            </div>
          `;
          photoBtnText.textContent = 'Selecionar Foto';
          photoRemoveBtn.style.display = 'none';
        }
      };
      renderPhotoStage();

      photoInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
        pendingFile = file;
        pendingPreviewUrl = URL.createObjectURL(file);
        photoInput.value = '';
        renderPhotoStage();
      });

      photoRemoveBtn.addEventListener('click', () => {
        if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
        pendingFile = null;
        pendingPreviewUrl = null;
        currentFotoUrl = null;
        renderPhotoStage();
      });

      modal.querySelector('#epi-cancel').addEventListener('click', () => {
        isMounted = false;
        if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
        closeModal();
      });

      if (!isEdit) {
        const valorEl = modal.querySelector('#epi-valor');
        const inicialEl = modal.querySelector('#epi-inicial');
        const totalBar = modal.querySelector('#epi-inicial-total');
        const totalVal = modal.querySelector('#epi-inicial-total-val');
        const syncTotal = () => {
          const qty = Number(inicialEl.value) || 0;
          const unit = Number(valorEl.value) || 0;
          if (qty > 0 && unit > 0) {
            totalBar.style.display = 'flex';
            totalVal.textContent = formatCurrency(qty * unit);
          } else {
            totalBar.style.display = 'none';
          }
        };
        valorEl.addEventListener('input', syncTotal);
        inicialEl.addEventListener('input', syncTotal);
      }

      const readEpiCategoriaFields = bindCategoriaSubcategoriaFields(modal, {
        prefix: 'epi',
        categorias: epiCats,
      });

      modal.querySelector('#epi-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fb = modal.querySelector('#epi-feedback');
        const btn = modal.querySelector('#epi-submit');
        fb.className = 'form-feedback';
        fb.textContent = '';
        btn.disabled = true;
        btn.textContent = pendingFile ? 'Enviando foto...' : 'Salvando...';
        try {
          let finalFotoUrl = currentFotoUrl;
          if (pendingFile) {
            finalFotoUrl = await uploadNotaFoto(
              existing ? existing.id : 'novo',
              pendingFile,
              'catalogo-epi'
            );
          }
          btn.textContent = 'Salvando...';
          const inicialEl = modal.querySelector('#epi-inicial');
          const qtdAtualEl = modal.querySelector('#epi-qtd-atual');
          const catData = readEpiCategoriaFields(null);
          await saveEpi(
            {
              ca: modal.querySelector('#epi-ca').value,
              codigo: modal.querySelector('#epi-codigo').value,
              codigo_barras: modal.querySelector('#epi-codigo-barras').value,
              nome: modal.querySelector('#epi-nome').value,
              marca: modal.querySelector('#epi-marca').value,
              categoria: catData.categoria,
              categoria_id: catData.categoria_id,
              subcategoria: catData.subcategoria,
              subcategoria_id: catData.subcategoria_id,
              tamanho: modal.querySelector('#epi-tamanho').value,
              unidade: modal.querySelector('#epi-unidade').value,
              valor_unitario: modal.querySelector('#epi-valor').value,
              estoque_minimo: modal.querySelector('#epi-minimo').value,
              estoque_inicial: inicialEl ? inicialEl.value : 0,
              quantidade_atual: qtdAtualEl ? qtdAtualEl.value : undefined,
              localizacao: modal.querySelector('#epi-local').value,
              observacao: modal.querySelector('#epi-obs').value,
              foto_url: finalFotoUrl,
            },
            existing ? existing.id : null
          );
          isMounted = false;
          if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
          closeModal();
          showToast(isEdit ? 'EPI atualizado!' : 'EPI cadastrado no catálogo!', 'success');
          await ctx.onRefresh(true);
        } catch (err) {
          fb.className = 'form-feedback form-feedback--error';
          fb.textContent = err.message || 'Erro ao salvar EPI.';
          btn.disabled = false;
          btn.textContent = isEdit ? 'Salvar Alterações' : 'Cadastrar EPI';
        }
      });
    },
  });
}

function filterEpisList(epis, rawQuery) {
  const q = normalizeSearchText(rawQuery);
  if (!q) return epis.slice(0, 40);

  const scored = [];
  for (const e of epis) {
    const codeNorm = normalizeSearchText(e.codigo);
    const barcodeNorm = normalizeSearchText(e.codigo_barras);
    const caNorm = normalizeSearchText(e.ca);
    const nameNorm = normalizeSearchText(e.nome);
    const marcaNorm = normalizeSearchText(e.marca);
    const tamNorm = normalizeSearchText(e.tamanho);

    let score = 0;
    if (
      (barcodeNorm && barcodeNorm === q) ||
      (codeNorm && codeNorm === q) ||
      (caNorm && caNorm === q)
    ) {
      score = 100;
    } else if (
      (barcodeNorm && barcodeNorm.startsWith(q)) ||
      (codeNorm && codeNorm.startsWith(q)) ||
      (caNorm && caNorm.startsWith(q))
    ) {
      score = 80;
    } else if (nameNorm.startsWith(q)) {
      score = 65;
    } else if (
      nameNorm.includes(q) ||
      codeNorm.includes(q) ||
      barcodeNorm.includes(q) ||
      caNorm.includes(q) ||
      marcaNorm.includes(q) ||
      tamNorm.includes(q)
    ) {
      score = 40;
    }
    if (score > 0) scored.push({ e, score });
  }

  scored.sort((a, b) =>
    b.score !== a.score ? b.score - a.score : a.e.nome.localeCompare(b.e.nome, 'pt-BR')
  );
  return scored.slice(0, 35).map((entry) => entry.e);
}

function openEntradaEpiModal(preselectedEpiId, ctx) {
  const epis = ctx.state.epis || [];
  if (epis.length === 0) {
    showToast('Cadastre pelo menos um EPI no Catálogo primeiro.', 'warning');
    return;
  }

  const epiById = new Map(epis.map((e) => [e.id, e]));
  const defaultDateInput = toLocalDateTimeInput();
  let itemSeq = 0;
  let entradaFornecedor = '';
  let entradaObservacao = '';
  const selectedFiles = [];
  const itemsState = [];
  let activeItemUid = null;
  let editingQtyUid = null;
  let editingPriceUid = null;

  openModal({
    title: 'Entrada de EPI',
    subtitle: '',
    size: 'full',
    bodyHtml: `
      <form id="epi-ent-form" class="saida-pdv-form" data-custom-enter-zone="1" novalidate>
        <!-- TOP NAV FIXA -->
        <nav class="saida-topnav" aria-label="Ações da Entrada de EPI">
          <div class="saida-topnav__left">
            <button type="button" class="saida-topnav__btn" id="epient-nav-voltar" title="Voltar (Esc)">
              <span class="btn__icon">${ICONS.arrowLeft}</span>
              <span>Voltar</span>
            </button>

            <button type="button" class="saida-topnav__btn" id="epient-nav-obs" title="Observação da entrada (F4)">
              <span class="btn__icon">${ICONS.note}</span>
              <span>Observação</span>
              <span class="saida-topnav__dot" id="epient-obs-dot" hidden></span>
              <kbd class="kbd-hint hide-sm">F4</kbd>
            </button>

            <div class="saida-topnav__colab-group">
              <button type="button" class="saida-topnav__btn" id="epient-nav-forn" title="Informar Fornecedor / NF (F5)">
                <span class="btn__icon">${ICONS.truck}</span>
                <span>Fornecedor</span>
                <kbd class="kbd-hint hide-sm">F5</kbd>
              </button>
              <div class="saida-topnav__colab-name" id="epient-selected-forn" aria-live="polite"></div>
            </div>

            <label class="saida-topnav__btn" id="epient-nav-fotos-label" title="Anexar fotos da entrada / NF">
              <span class="btn__icon">${ICONS.camera}</span>
              <span>Fotos</span>
              <span class="count-pill" id="epient-fotos-count" hidden>0</span>
              <input type="file" id="epient-fotos-input" accept="image/*" multiple hidden />
            </label>
          </div>

          <div class="saida-topnav__right">
            <div class="saida-config-anchor">
              <button
                type="button"
                class="icon-btn saida-topnav__more"
                id="epient-nav-config"
                aria-label="Configurações da entrada de EPI"
                aria-haspopup="true"
                aria-expanded="false"
                title="Configurações"
              >
                ${ICONS.moreVertical}
              </button>

              <div class="saida-config-menu" id="epient-config-menu" hidden>
                <div class="saida-config-menu__section">
                  <label for="epient-data" class="field__label">Data / Hora da Entrada</label>
                  <input
                    type="datetime-local"
                    id="epient-data"
                    class="input"
                    value="${escapeHtml(defaultDateInput)}"
                  />
                </div>
                <div class="saida-config-menu__divider"></div>
                <div class="saida-config-menu__section">
                  <span class="field__label">Atalhos rápidos</span>
                  <ul class="saida-shortcuts-list">
                    <li><span>Focar busca de EPI</span><kbd class="kbd-hint">Ctrl+Enter</kbd></li>
                    <li><span>Selecionar / Avançar / Add</span><kbd class="kbd-hint">Enter</kbd></li>
                    <li><span>Observação</span><kbd class="kbd-hint">F4</kbd></li>
                    <li><span>Fornecedor / NF</span><kbd class="kbd-hint">F5</kbd></li>
                    <li><span>Finalizar entrada</span><kbd class="kbd-hint">F2</kbd></li>
                  </ul>
                </div>
                <div class="saida-config-menu__divider"></div>
                <button type="button" class="saida-config-menu__action saida-config-menu__action--danger" id="epient-config-clear">
                  <span class="btn__icon">${ICONS.trash}</span>
                  <span>Limpar itens da entrada</span>
                </button>
              </div>
            </div>
          </div>
        </nav>

        <!-- BOX FIXA: ADICIONAR EPI -->
        <div class="saida-addbar">
          <div class="saida-addbar__row">
            <div class="saida-addbar__search-wrap">
              <span class="search-box__icon">${ICONS.search}</span>
              <input
                type="text"
                id="epient-item-search"
                class="input input--search saida-addbar__search-input"
                placeholder="Adicionar EPI (código interno, CA, código de barras ou nome)..."
                autocomplete="off"
                spellcheck="false"
                data-custom-enter="1"
              />
              <kbd class="kbd-hint saida-addbar__kbd hide-sm">Ctrl+Enter</kbd>
              <div class="saida-ac-dropdown" id="epient-ac-dropdown" role="listbox" hidden></div>
            </div>

            <div class="saida-addbar__qty-wrap">
              <input
                type="number"
                id="epient-item-qty"
                class="input mono saida-addbar__qty-input"
                step="any"
                min="0.01"
                placeholder="Qtd."
                aria-label="Quantidade de entrada"
                data-custom-enter="1"
              />
              <span class="saida-addbar__unit mono" id="epient-item-unit">un</span>
            </div>

            <div class="saida-addbar__price-wrap">
              <span class="saida-addbar__price-prefix">R$</span>
              <input
                type="number"
                id="epient-item-price"
                class="input mono saida-addbar__price-input"
                step="0.01"
                min="0"
                placeholder="0,00"
                aria-label="Valor unitário em reais"
                title="Valor unitário (opcional)"
                data-custom-enter="1"
              />
            </div>

            <button
              type="button"
              class="btn btn--success saida-addbar__confirm"
              id="epient-item-confirm"
              title="Adicionar EPI à entrada (Enter)"
            >
              <span class="btn__icon">${ICONS.plus}</span>
              <span class="hide-sm">Adicionar</span>
            </button>
          </div>
          <div class="saida-addbar__status" id="epient-addbar-hint" aria-live="polite"></div>
        </div>

        <!-- ÁREA PRINCIPAL: LISTA DE EPIS (ESQUERDA) + DETALHES / FOTOS (DIREITA) -->
        <div class="saida-workspace">
          <div class="saida-items-pane">
            <div class="saida-items-pane__head">
              <span class="field__label">EPIs da Entrada</span>
              <div class="row-actions">
                <span class="entrada-total-pill mono" id="epient-total-pill" hidden>R$ 0,00</span>
                <span class="saida-items__count" id="epient-items-count">0 EPIs</span>
              </div>
            </div>
            <div class="saida-clean-list" id="epient-items-list"></div>
          </div>

          <aside class="nota-split__right saida-inspector-pane" aria-label="Detalhes e fotos da entrada de EPI">
            <div class="material-inspector" id="epient-inspector">
              <div class="material-inspector__head">
                <div>
                  <span class="material-inspector__eyebrow" id="epient-insp-eyebrow">Nenhum EPI selecionado</span>
                  <h3 class="material-inspector__title" id="epient-insp-title">Adicione um EPI acima</h3>
                </div>
                <span class="tag" id="epient-insp-ca" style="display: none;"></span>
              </div>

              <div class="entrada-saldo-card" id="epient-insp-saldo" style="display: none;"></div>
              <div class="material-inspector__meta" id="epient-insp-meta" style="display: none;"></div>

              <div class="material-inspector__section">
                <div class="material-inspector__section-head">
                  <span class="field__label">Foto do EPI (Catálogo)</span>
                </div>
                <div class="material-inspector__photo-stage" id="epient-insp-photo-stage">
                  <div class="material-inspector__photo-empty">
                    <span class="material-inspector__photo-icon">${ICONS.epi}</span>
                    <strong>Nenhum EPI selecionado</strong>
                    <span>Adicione um EPI acima para ver a foto e o novo saldo no catálogo.</span>
                  </div>
                </div>
              </div>

              <div class="material-inspector__section">
                <div class="material-inspector__section-head">
                  <span class="field__label">Fotos da Entrada / Nota Fiscal</span>
                  <label class="btn btn--secondary btn--xs" style="cursor: pointer;">
                    <span class="btn__icon">${ICONS.images}</span>
                    <span>Anexar</span>
                    <input type="file" id="epient-fotos-input-side" accept="image/*" multiple hidden />
                  </label>
                </div>
                <div class="photo-thumbs" id="epient-thumbs"></div>
                <span class="field__hint" id="epient-thumbs-empty">Nenhuma foto anexada. Toque em "Anexar" ou "Fotos" na barra superior.</span>
              </div>
            </div>
          </aside>
        </div>

        <div id="epient-feedback" class="form-feedback saida-pdv-feedback"></div>

        <!-- RODAPÉ FIXO -->
        <div class="modal__footer saida-pdv-footer">
          <div class="saida-pdv-footer__hints hide-sm">
            <span><kbd class="kbd-hint">Ctrl+Enter</kbd> Buscar EPI</span>
            <span><kbd class="kbd-hint">F4</kbd> Observação</span>
            <span><kbd class="kbd-hint">F5</kbd> Fornecedor</span>
            <span><kbd class="kbd-hint">F2</kbd> Finalizar</span>
          </div>
          <button type="submit" class="btn btn--success" id="epient-submit">
            <span id="epient-submit-label">Finalizar Entrada</span>
            <kbd class="kbd-hint hide-sm">F2</kbd>
          </button>
        </div>

        <!-- SUB-OVERLAY: FORNECEDOR / NF (F5) -->
        <div class="saida-suboverlay saida-suboverlay--center" id="epient-forn-overlay" hidden>
          <div class="saida-suboverlay__card saida-suboverlay__card--sm" role="dialog" aria-modal="true" aria-label="Fornecedor ou Nota Fiscal">
            <div class="saida-suboverlay__head">
              <div>
                <h3 class="saida-suboverlay__title">Fornecedor / Nota Fiscal</h3>
                <p class="saida-suboverlay__sub">Informe a origem ou o número da NF desta compra</p>
              </div>
              <button type="button" class="icon-btn" id="epient-forn-close" aria-label="Fechar fornecedor">
                ${ICONS.close}
              </button>
            </div>
            <div class="saida-suboverlay__body">
              <input
                type="text"
                id="epient-forn-input"
                class="input"
                placeholder="Ex: SegurMax — NF 2210"
                autocomplete="off"
                data-custom-enter="1"
              />
            </div>
            <div class="saida-suboverlay__foot">
              <button type="button" class="btn btn--ghost btn--sm" id="epient-forn-clear">Limpar</button>
              <button type="button" class="btn btn--primary btn--sm" id="epient-forn-save">Concluir</button>
            </div>
          </div>
        </div>

        <!-- SUB-OVERLAY: OBSERVAÇÃO DA ENTRADA (F4) -->
        <div class="saida-suboverlay saida-suboverlay--center" id="epient-obs-overlay" hidden>
          <div class="saida-suboverlay__card saida-suboverlay__card--sm" role="dialog" aria-modal="true" aria-label="Observação da Entrada">
            <div class="saida-suboverlay__head">
              <div>
                <h3 class="saida-suboverlay__title">Observação da Entrada</h3>
                <p class="saida-suboverlay__sub">Reposição, lote, validade ou anotações gerais</p>
              </div>
              <button type="button" class="icon-btn" id="epient-obs-close" aria-label="Fechar observação">
                ${ICONS.close}
              </button>
            </div>
            <div class="saida-suboverlay__body">
              <textarea
                id="epient-obs-input"
                class="input textarea"
                rows="4"
                placeholder="Ex: Compra mensal SMS, lote 2026..."
                data-custom-enter="1"
              ></textarea>
            </div>
            <div class="saida-suboverlay__foot">
              <button type="button" class="btn btn--ghost btn--sm" id="epient-obs-clear">Limpar</button>
              <button type="button" class="btn btn--primary btn--sm" id="epient-obs-save">Concluir</button>
            </div>
          </div>
        </div>
      </form>
    `,
    onMount(modal) {
      modal.dataset.f2Submit = '1';
      modal.classList.add('modal--saida-pdv');

      const form = modal.querySelector('#epi-ent-form');
      const voltarBtn = modal.querySelector('#epient-nav-voltar');
      const obsNavBtn = modal.querySelector('#epient-nav-obs');
      const obsDotEl = modal.querySelector('#epient-obs-dot');
      const fornNavBtn = modal.querySelector('#epient-nav-forn');
      const selectedFornEl = modal.querySelector('#epient-selected-forn');
      const fotosCountEl = modal.querySelector('#epient-fotos-count');
      const fotosNavLabel = modal.querySelector('#epient-nav-fotos-label');
      const fotosInputTop = modal.querySelector('#epient-fotos-input');
      const fotosInputSide = modal.querySelector('#epient-fotos-input-side');
      const thumbsEl = modal.querySelector('#epient-thumbs');
      const thumbsEmptyEl = modal.querySelector('#epient-thumbs-empty');
      const configNavBtn = modal.querySelector('#epient-nav-config');
      const configMenu = modal.querySelector('#epient-config-menu');
      const configClearBtn = modal.querySelector('#epient-config-clear');
      const dataInput = modal.querySelector('#epient-data');

      const searchInput = modal.querySelector('#epient-item-search');
      const acDropdown = modal.querySelector('#epient-ac-dropdown');
      const qtyInput = modal.querySelector('#epient-item-qty');
      const priceInput = modal.querySelector('#epient-item-price');
      const unitLabelEl = modal.querySelector('#epient-item-unit');
      const confirmItemBtn = modal.querySelector('#epient-item-confirm');
      const addbarHintEl = modal.querySelector('#epient-addbar-hint');

      const listEl = modal.querySelector('#epient-items-list');
      const countEl = modal.querySelector('#epient-items-count');
      const totalPillEl = modal.querySelector('#epient-total-pill');
      const submitBtn = modal.querySelector('#epient-submit');
      const submitLabelEl = modal.querySelector('#epient-submit-label');
      const feedback = modal.querySelector('#epient-feedback');

      const fornOverlay = modal.querySelector('#epient-forn-overlay');
      const fornCloseBtn = modal.querySelector('#epient-forn-close');
      const fornInput = modal.querySelector('#epient-forn-input');
      const fornClearBtn = modal.querySelector('#epient-forn-clear');
      const fornSaveBtn = modal.querySelector('#epient-forn-save');

      const obsOverlay = modal.querySelector('#epient-obs-overlay');
      const obsCloseBtn = modal.querySelector('#epient-obs-close');
      const obsInput = modal.querySelector('#epient-obs-input');
      const obsClearBtn = modal.querySelector('#epient-obs-clear');
      const obsSaveBtn = modal.querySelector('#epient-obs-save');

      const inspEyebrow = modal.querySelector('#epient-insp-eyebrow');
      const inspTitle = modal.querySelector('#epient-insp-title');
      const inspCa = modal.querySelector('#epient-insp-ca');
      const inspSaldo = modal.querySelector('#epient-insp-saldo');
      const inspMeta = modal.querySelector('#epient-insp-meta');
      const inspPhotoStage = modal.querySelector('#epient-insp-photo-stage');

      let selectedEpi = null;
      let acResults = [];
      let acActiveIdx = 0;
      let acOpen = false;

      const revokeAllFiles = () => {
        selectedFiles.forEach((f) => URL.revokeObjectURL(f.previewUrl));
      };

      const focusItemSearch = (selectAll = true) => {
        requestAnimationFrame(() => {
          searchInput.focus();
          if (selectAll && typeof searchInput.select === 'function') {
            searchInput.select();
          }
        });
      };

      const getAddedQtyForEpi = (epiId) =>
        itemsState.reduce(
          (acc, item) =>
            item.epi_id === epiId ? Number((acc + item.quantidade).toFixed(2)) : acc,
          0
        );

      const setAddbarHint = (text = '', isError = false) => {
        addbarHintEl.textContent = text;
        addbarHintEl.className = isError
          ? 'saida-addbar__status saida-addbar__status--error'
          : 'saida-addbar__status';
      };

      const renderTopNavState = () => {
        const hasObs = Boolean(entradaObservacao && entradaObservacao.trim());
        obsDotEl.hidden = !hasObs;
        obsNavBtn.classList.toggle('saida-topnav__btn--filled', hasObs);

        const hasForn = Boolean(entradaFornecedor && entradaFornecedor.trim());
        fornNavBtn.classList.toggle('saida-topnav__btn--filled', hasForn);
        selectedFornEl.innerHTML = hasForn
          ? `<span class="saida-colab-chip"><span class="saida-colab-chip__name">${escapeHtml(
              entradaFornecedor
            )}</span></span>`
          : '';

        fotosCountEl.textContent = String(selectedFiles.length);
        fotosCountEl.hidden = selectedFiles.length === 0;
        fotosNavLabel.classList.toggle('saida-topnav__btn--filled', selectedFiles.length > 0);
      };

      const renderThumbs = () => {
        renderTopNavState();
        if (selectedFiles.length === 0) {
          thumbsEl.innerHTML = '';
          thumbsEmptyEl.style.display = 'block';
          return;
        }
        thumbsEmptyEl.style.display = 'none';
        thumbsEl.innerHTML = selectedFiles
          .map(
            (item, idx) => `
          <div class="photo-thumb">
            <img src="${item.previewUrl}" alt="Foto ${idx + 1}" />
            <button type="button" class="photo-thumb__remove" data-remove-thumb="${idx}" aria-label="Remover foto">
              ${ICONS.close}
            </button>
          </div>
        `
          )
          .join('');
        thumbsEl.querySelectorAll('[data-remove-thumb]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const idx = Number(btn.dataset.removeThumb);
            if (selectedFiles[idx]) {
              URL.revokeObjectURL(selectedFiles[idx].previewUrl);
              selectedFiles.splice(idx, 1);
              renderThumbs();
            }
          });
        });
      };

      const handleFilesAdded = (fileList) => {
        Array.from(fileList || []).forEach((file) => {
          if (file.type && file.type.startsWith('image/')) {
            selectedFiles.push({ file, previewUrl: URL.createObjectURL(file) });
          }
        });
        renderThumbs();
      };

      fotosInputTop.addEventListener('change', () => {
        handleFilesAdded(fotosInputTop.files);
        fotosInputTop.value = '';
      });
      fotosInputSide.addEventListener('change', () => {
        handleFilesAdded(fotosInputSide.files);
        fotosInputSide.value = '';
      });

      const setConfigMenuOpen = (open) => {
        configMenu.hidden = !open;
        configNavBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        configNavBtn.classList.toggle('saida-topnav__more--open', open);
      };

      configNavBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        setConfigMenuOpen(configMenu.hidden);
      });
      modal.addEventListener('click', (e) => {
        if (!configMenu.hidden && !e.target.closest('.saida-config-anchor')) {
          setConfigMenuOpen(false);
        }
      });
      configClearBtn.addEventListener('click', () => {
        setConfigMenuOpen(false);
        itemsState.length = 0;
        activeItemUid = null;
        editingQtyUid = null;
        editingPriceUid = null;
        renderItemsAndInspector();
        focusItemSearch(false);
      });

      // ---- FORNECEDOR OVERLAY (F5) ----

      const openFornOverlay = () => {
        setConfigMenuOpen(false);
        if (!obsOverlay.hidden) closeObsOverlay(true, false);
        fornInput.value = entradaFornecedor;
        fornOverlay.hidden = false;
        requestAnimationFrame(() => {
          fornInput.focus();
          fornInput.select();
        });
      };

      const closeFornOverlay = (save = true, returnFocus = true) => {
        if (save) {
          entradaFornecedor = fornInput.value.trim();
          renderTopNavState();
        }
        fornOverlay.hidden = true;
        if (returnFocus) focusItemSearch(false);
      };

      fornNavBtn.addEventListener('click', () => openFornOverlay());
      fornCloseBtn.addEventListener('click', () => closeFornOverlay(true, true));
      fornSaveBtn.addEventListener('click', () => closeFornOverlay(true, true));
      fornClearBtn.addEventListener('click', () => {
        fornInput.value = '';
        entradaFornecedor = '';
        renderTopNavState();
        fornInput.focus();
      });
      fornOverlay.addEventListener('click', (e) => {
        if (e.target === fornOverlay) closeFornOverlay(true, true);
      });
      fornInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          closeFornOverlay(true, true);
        }
      });

      // ---- OBSERVAÇÃO OVERLAY (F4) ----

      const openObsOverlay = () => {
        setConfigMenuOpen(false);
        if (!fornOverlay.hidden) closeFornOverlay(true, false);
        obsInput.value = entradaObservacao;
        obsOverlay.hidden = false;
        requestAnimationFrame(() => {
          obsInput.focus();
          obsInput.setSelectionRange(obsInput.value.length, obsInput.value.length);
        });
      };

      const closeObsOverlay = (save = true, returnFocus = true) => {
        if (save) {
          entradaObservacao = obsInput.value.trim();
          renderTopNavState();
        }
        obsOverlay.hidden = true;
        if (returnFocus) focusItemSearch(false);
      };

      obsNavBtn.addEventListener('click', () => openObsOverlay());
      obsCloseBtn.addEventListener('click', () => closeObsOverlay(true, true));
      obsSaveBtn.addEventListener('click', () => closeObsOverlay(true, true));
      obsClearBtn.addEventListener('click', () => {
        obsInput.value = '';
        entradaObservacao = '';
        renderTopNavState();
        obsInput.focus();
      });
      obsOverlay.addEventListener('click', (e) => {
        if (e.target === obsOverlay) closeObsOverlay(true, true);
      });

      // ---- AUTOCOMPLETE EPIS ----

      const closeAutocomplete = () => {
        acOpen = false;
        acDropdown.hidden = true;
      };

      const renderAutocomplete = () => {
        const raw = searchInput.value;
        acResults = filterEpisList(epis, raw);
        if (acActiveIdx >= acResults.length) acActiveIdx = 0;
        if (acActiveIdx < 0) acActiveIdx = 0;

        if (acResults.length === 0) {
          acDropdown.innerHTML = `<div class="saida-ac-empty">Nenhum EPI encontrado para "${escapeHtml(
            raw
          )}".</div>`;
          acDropdown.hidden = false;
          acOpen = true;
          return;
        }

        acDropdown.innerHTML = acResults
          .map((e, idx) => {
            const codes = [
              e.ca ? e.ca : null,
              e.codigo ? `Cód: ${e.codigo}` : null,
              e.codigo_barras ? `EAN: ${e.codigo_barras}` : null,
            ]
              .filter(Boolean)
              .join(' • ');
            return `
              <button
                type="button"
                role="option"
                class="saida-ac-option ${idx === acActiveIdx ? 'saida-ac-option--active' : ''}"
                data-ac-idx="${idx}"
              >
                <div class="saida-ac-option__main">
                  <span class="cell-primary name-with-badge">
                    <span>${escapeHtml(e.nome)}${
              e.tamanho ? ` (${escapeHtml(e.tamanho)})` : ''
            }</span>
                    ${renderMarcaInline(e.marca)}
                  </span>
                  ${
                    codes
                      ? `<span class="cell-secondary mono saida-ac-option__codes">${escapeHtml(
                          codes
                        )}</span>`
                      : ''
                  }
                </div>
                <span class="mono saida-ac-option__stock">
                  Saldo: ${escapeHtml(formatNumber(e.quantidade_atual))} ${escapeHtml(
              e.unidade || 'un'
            )}
                </span>
              </button>
            `;
          })
          .join('');

        acDropdown.hidden = false;
        acOpen = true;

        acDropdown.querySelectorAll('[data-ac-idx]').forEach((btn) => {
          btn.addEventListener('mousedown', (ev) => {
            ev.preventDefault();
            const chosen = acResults[Number(btn.dataset.acIdx)];
            if (chosen) chooseEpiForQty(chosen);
          });
        });

        const activeOpt = acDropdown.querySelector('.saida-ac-option--active');
        if (activeOpt && typeof activeOpt.scrollIntoView === 'function') {
          activeOpt.scrollIntoView({ block: 'nearest' });
        }
      };

      const chooseEpiForQty = (epi) => {
        selectedEpi = epi;
        searchInput.value = `${epi.nome}${epi.tamanho ? ` (${epi.tamanho})` : ''}`;
        unitLabelEl.textContent = epi.unidade || 'un';
        priceInput.value =
          Number(epi.valor_unitario) > 0 ? Number(epi.valor_unitario).toFixed(2) : '';
        closeAutocomplete();
        setAddbarHint(
          `Selecionado: ${epi.nome}${epi.marca ? ` (${epi.marca})` : ''} — Saldo atual: ${formatNumber(
            epi.quantidade_atual
          )} ${epi.unidade || 'un'}`
        );
        if (!qtyInput.value) qtyInput.value = '1';
        qtyInput.focus();
        qtyInput.select();
      };

      const commitCurrentItem = () => {
        if (!selectedEpi) {
          const matches = filterEpisList(epis, searchInput.value);
          if (searchInput.value.trim() && matches.length > 0) {
            selectedEpi = matches[0];
          }
        }
        if (!selectedEpi) {
          setAddbarHint('Selecione um EPI antes de adicionar.', true);
          focusItemSearch(false);
          return;
        }

        const qty = Number(qtyInput.value);
        if (!Number.isFinite(qty) || qty <= 0) {
          setAddbarHint('Informe uma quantidade válida maior que zero.', true);
          qtyInput.focus();
          qtyInput.select();
          return;
        }

        const unitPrice = Math.max(0, Number(Number(priceInput.value || 0).toFixed(2)) || 0);

        itemSeq += 1;
        const newUid = String(itemSeq);
        itemsState.push({
          uid: newUid,
          epi_id: selectedEpi.id,
          quantidade: Number(qty.toFixed(2)),
          valor_unitario: unitPrice,
        });

        activeItemUid = newUid;
        selectedEpi = null;
        searchInput.value = '';
        qtyInput.value = '';
        priceInput.value = '';
        unitLabelEl.textContent = 'un';
        closeAutocomplete();
        setAddbarHint('');
        feedback.className = 'form-feedback saida-pdv-feedback';
        feedback.textContent = '';

        renderItemsAndInspector();
        focusItemSearch(false);
      };

      searchInput.addEventListener('input', () => {
        selectedEpi = null;
        unitLabelEl.textContent = 'un';
        setAddbarHint('');
        acActiveIdx = 0;
        if (searchInput.value.trim().length > 0) {
          renderAutocomplete();
        } else {
          closeAutocomplete();
        }
      });
      searchInput.addEventListener('focus', () => {
        if (!selectedEpi && searchInput.value.trim().length > 0) {
          renderAutocomplete();
        }
      });
      searchInput.addEventListener('blur', () => {
        setTimeout(() => closeAutocomplete(), 120);
      });
      searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (!acOpen) {
            acActiveIdx = 0;
            renderAutocomplete();
          } else if (acResults.length > 0) {
            acActiveIdx = (acActiveIdx + 1) % acResults.length;
            renderAutocomplete();
          }
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          if (acOpen && acResults.length > 0) {
            acActiveIdx = (acActiveIdx - 1 + acResults.length) % acResults.length;
            renderAutocomplete();
          }
        } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          const expectedLabel = selectedEpi
            ? `${selectedEpi.nome}${selectedEpi.tamanho ? ` (${selectedEpi.tamanho})` : ''}`
            : '';
          if (selectedEpi && searchInput.value.trim() === expectedLabel) {
            if (!qtyInput.value) qtyInput.value = '1';
            qtyInput.focus();
            qtyInput.select();
            return;
          }
          const raw = searchInput.value.trim();
          if (!raw) {
            acActiveIdx = 0;
            renderAutocomplete();
            return;
          }
          const matches = acOpen ? acResults : filterEpisList(epis, raw);
          const chosen = matches[acActiveIdx] || matches[0];
          if (chosen) {
            chooseEpiForQty(chosen);
          } else {
            setAddbarHint(`Nenhum EPI encontrado para "${raw}".`, true);
          }
        }
      });

      qtyInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          priceInput.focus();
          priceInput.select();
        }
      });

      priceInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          commitCurrentItem();
        }
      });

      confirmItemBtn.addEventListener('click', () => commitCurrentItem());

      // ---- INSPECTOR & LISTA LIMPA ----

      const renderInspector = () => {
        const activeItem = itemsState.find((i) => i.uid === activeItemUid) || null;
        if (!activeItem) {
          inspEyebrow.textContent = 'Nenhum EPI selecionado';
          inspTitle.textContent = 'Adicione um EPI acima';
          inspCa.style.display = 'none';
          inspSaldo.style.display = 'none';
          inspMeta.style.display = 'none';
          inspPhotoStage.innerHTML = `
            <div class="material-inspector__photo-empty">
              <span class="material-inspector__photo-icon">${ICONS.epi}</span>
              <strong>Nenhum EPI selecionado</strong>
              <span>Adicione um EPI na barra acima para ver a foto e o novo saldo em estoque.</span>
            </div>
          `;
          return;
        }

        const itemIdx = itemsState.indexOf(activeItem);
        const epi = epiById.get(activeItem.epi_id) || null;
        inspEyebrow.textContent = `Item #${itemIdx + 1} da Entrada`;
        if (epi) {
          inspTitle.innerHTML = `<span class="name-with-badge"><span>${escapeHtml(
            `${epi.nome}${epi.tamanho ? ` (${epi.tamanho})` : ''}`
          )}</span>${renderMarcaInline(epi.marca)}</span>`;
          if (epi.ca) {
            inspCa.textContent = epi.ca;
            inspCa.style.display = 'inline-flex';
          } else {
            inspCa.style.display = 'none';
          }

          const atual = Number(epi.quantidade_atual) || 0;
          const totalEntradaEpi = getAddedQtyForEpi(epi.id);
          const novoSaldo = Number((atual + totalEntradaEpi).toFixed(2));
          const unit = epi.unidade || 'un';
          inspSaldo.innerHTML = `
            <span class="cell-secondary">Saldo: <strong class="mono">${escapeHtml(
              formatNumber(atual)
            )} ${escapeHtml(unit)}</strong></span>
            <span class="entrada-saldo-card__delta mono">+${escapeHtml(
              formatNumber(totalEntradaEpi)
            )} → ${escapeHtml(formatNumber(novoSaldo))} ${escapeHtml(unit)}</span>
          `;
          inspSaldo.style.display = 'flex';

          const chips = [
            epi.codigo ? `Código: ${epi.codigo}` : null,
            epi.codigo_barras ? `EAN: ${epi.codigo_barras}` : null,
            epi.localizacao ? `Local: ${epi.localizacao}` : null,
          ].filter(Boolean);
          inspMeta.innerHTML = chips
            .map((c) => `<span class="material-inspector__chip">${escapeHtml(c)}</span>`)
            .join('');
          inspMeta.style.display = chips.length > 0 ? 'flex' : 'none';

          if (epi.foto_url) {
            inspPhotoStage.innerHTML = `
              <a href="${escapeHtml(epi.foto_url)}" target="_blank" rel="noopener" class="material-inspector__photo-link">
                <img src="${escapeHtml(epi.foto_url)}" alt="Foto do EPI" class="material-inspector__photo-img" />
              </a>
            `;
          } else {
            inspPhotoStage.innerHTML = `
              <div class="material-inspector__photo-empty">
                <span class="material-inspector__photo-icon">${ICONS.camera}</span>
                <strong>Sem foto no catálogo</strong>
                <span>Você pode cadastrar uma foto fixa editando este EPI no Catálogo.</span>
              </div>
            `;
          }
        }
      };

      const renderItemsAndInspector = () => {
        const total = itemsState.length;
        countEl.textContent = total === 1 ? '1 EPI' : `${total} EPIs`;
        const grandTotal = itemsState.reduce(
          (acc, i) => acc + (Number(i.quantidade) || 0) * (Number(i.valor_unitario) || 0),
          0
        );
        if (grandTotal > 0) {
          totalPillEl.textContent = formatCurrency(grandTotal);
          totalPillEl.hidden = false;
        } else {
          totalPillEl.hidden = true;
        }

        if (!submitBtn.dataset.submitting) {
          submitLabelEl.textContent =
            total === 0 ? 'Finalizar Entrada' : `Finalizar Entrada (${total})`;
        }

        if (total === 0) {
          activeItemUid = null;
          listEl.innerHTML = `
            <div class="saida-clean-empty">
              <p>Nenhum EPI adicionado ainda.</p>
              <span>Digite o nome, CA, código interno ou código de barras acima e pressione <strong>Enter</strong>.</span>
            </div>
          `;
          renderInspector();
          return;
        }

        if (!itemsState.some((i) => i.uid === activeItemUid)) {
          activeItemUid = itemsState[itemsState.length - 1].uid;
        }

        listEl.innerHTML = itemsState
          .map((item, idx) => {
            const epi = epiById.get(item.epi_id) || {};
            const isActive = item.uid === activeItemUid;
            const isEditingQty = item.uid === editingQtyUid;
            const isEditingPrice = item.uid === editingPriceUid;
            const unit = epi.unidade || 'un';
            const subtotal = (Number(item.quantidade) || 0) * (Number(item.valor_unitario) || 0);
            return `
              <div
                class="saida-clean-row ${isActive ? 'saida-clean-row--active' : ''}"
                data-item-uid="${escapeHtml(item.uid)}"
              >
                <div class="saida-clean-row__name">
                  <span class="saida-clean-row__num mono">${idx + 1}</span>
                  <span class="cell-primary name-with-badge">
                    <span>${escapeHtml(epi.nome || 'EPI removido')}${
              epi.tamanho ? ` (${escapeHtml(epi.tamanho)})` : ''
            }</span>
                    ${renderMarcaInline(epi.marca)}
                  </span>
                </div>

                <div class="saida-clean-row__right">
                  ${
                    isEditingQty
                      ? `
                    <input
                      type="number"
                      class="input mono saida-clean-row__qty-edit"
                      data-qty-edit-uid="${escapeHtml(item.uid)}"
                      step="any"
                      min="0.01"
                      value="${escapeHtml(String(item.quantidade))}"
                      data-custom-enter="1"
                    />
                  `
                      : `
                    <button
                      type="button"
                      class="saida-clean-row__qty saida-clean-row__qty--in mono"
                      data-start-qty-edit="${escapeHtml(item.uid)}"
                      title="Clique para alterar a quantidade"
                    >
                      +${escapeHtml(formatNumber(item.quantidade))} ${escapeHtml(unit)}
                    </button>
                  `
                  }
                  ${
                    isEditingPrice
                      ? `
                    <input
                      type="number"
                      class="input mono saida-clean-row__qty-edit"
                      data-price-edit-uid="${escapeHtml(item.uid)}"
                      step="0.01"
                      min="0"
                      value="${escapeHtml(
                        Number(item.valor_unitario) > 0
                          ? Number(item.valor_unitario).toFixed(2)
                          : ''
                      )}"
                      placeholder="R$ 0,00"
                      data-custom-enter="1"
                    />
                  `
                      : `
                    <button
                      type="button"
                      class="saida-clean-row__price mono"
                      data-start-price-edit="${escapeHtml(item.uid)}"
                      title="Clique para alterar o valor unitário"
                    >
                      ${
                        Number(item.valor_unitario) > 0
                          ? escapeHtml(formatCurrency(item.valor_unitario))
                          : 'R$ —'
                      }
                    </button>
                  `
                  }
                  ${
                    subtotal > 0
                      ? `<span class="saida-clean-row__subtotal mono hide-sm">${escapeHtml(
                          formatCurrency(subtotal)
                        )}</span>`
                      : ''
                  }
                  <button
                    type="button"
                    class="icon-btn icon-btn--danger saida-clean-row__remove"
                    data-remove-uid="${escapeHtml(item.uid)}"
                    title="Remover EPI"
                    aria-label="Remover EPI"
                  >
                    ${ICONS.close}
                  </button>
                </div>
              </div>
            `;
          })
          .join('');

        listEl.querySelectorAll('.saida-clean-row').forEach((row) => {
          row.addEventListener('click', (e) => {
            if (
              e.target.closest('[data-remove-uid]') ||
              e.target.closest('[data-qty-edit-uid]') ||
              e.target.closest('[data-price-edit-uid]')
            ) {
              return;
            }
            activeItemUid = row.dataset.itemUid;
            renderItemsAndInspector();
          });
        });

        listEl.querySelectorAll('[data-start-qty-edit]').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const uid = btn.dataset.startQtyEdit;
            activeItemUid = uid;
            editingQtyUid = uid;
            editingPriceUid = null;
            renderItemsAndInspector();
            const editInput = listEl.querySelector(`[data-qty-edit-uid="${uid}"]`);
            if (editInput) {
              editInput.focus();
              editInput.select();
            }
          });
        });

        listEl.querySelectorAll('[data-qty-edit-uid]').forEach((input) => {
          const commitInlineQty = () => {
            const uid = input.dataset.qtyEditUid;
            const item = itemsState.find((i) => i.uid === uid);
            const nextVal = Number(input.value);
            if (item && Number.isFinite(nextVal) && nextVal > 0) {
              item.quantidade = Number(nextVal.toFixed(2));
            }
            editingQtyUid = null;
            renderItemsAndInspector();
          };
          input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitInlineQty();
              focusItemSearch(false);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              editingQtyUid = null;
              renderItemsAndInspector();
              focusItemSearch(false);
            }
          });
          input.addEventListener('blur', commitInlineQty);
        });

        listEl.querySelectorAll('[data-start-price-edit]').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const uid = btn.dataset.startPriceEdit;
            activeItemUid = uid;
            editingPriceUid = uid;
            editingQtyUid = null;
            renderItemsAndInspector();
            const editInput = listEl.querySelector(`[data-price-edit-uid="${uid}"]`);
            if (editInput) {
              editInput.focus();
              editInput.select();
            }
          });
        });

        listEl.querySelectorAll('[data-price-edit-uid]').forEach((input) => {
          const commitInlinePrice = () => {
            const uid = input.dataset.priceEditUid;
            const item = itemsState.find((i) => i.uid === uid);
            const nextVal = Number(input.value);
            if (item && Number.isFinite(nextVal) && nextVal >= 0) {
              item.valor_unitario = Number(nextVal.toFixed(2));
            }
            editingPriceUid = null;
            renderItemsAndInspector();
          };
          input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitInlinePrice();
              focusItemSearch(false);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              editingPriceUid = null;
              renderItemsAndInspector();
              focusItemSearch(false);
            }
          });
          input.addEventListener('blur', commitInlinePrice);
        });

        listEl.querySelectorAll('[data-remove-uid]').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const uid = btn.dataset.removeUid;
            const idx = itemsState.findIndex((i) => i.uid === uid);
            if (idx === -1) return;
            itemsState.splice(idx, 1);
            if (editingQtyUid === uid) editingQtyUid = null;
            if (editingPriceUid === uid) editingPriceUid = null;
            if (activeItemUid === uid) {
              activeItemUid = itemsState[idx]
                ? itemsState[idx].uid
                : itemsState[idx - 1]
                ? itemsState[idx - 1].uid
                : null;
            }
            renderItemsAndInspector();
          });
        });

        renderInspector();
      };

      // ---- FINALIZAR ENTRADA DE EPI ----

      const handleSubmitEntradaEpi = async () => {
        if (submitBtn.dataset.submitting) return;
        feedback.className = 'form-feedback saida-pdv-feedback';
        feedback.textContent = '';

        if (selectedEpi && Number(qtyInput.value) > 0) {
          const prevLen = itemsState.length;
          commitCurrentItem();
          if (itemsState.length === prevLen) return;
        }

        if (itemsState.length === 0) {
          feedback.className = 'form-feedback form-feedback--error saida-pdv-feedback';
          feedback.textContent = 'Adicione pelo menos um EPI antes de finalizar a entrada.';
          focusItemSearch(false);
          return;
        }

        const rawDate = dataInput ? dataInput.value : defaultDateInput;
        const resolvedDataEntrada =
          rawDate === defaultDateInput ? new Date().toISOString() : rawDate;

        submitBtn.disabled = true;
        submitBtn.dataset.submitting = '1';
        submitLabelEl.textContent =
          selectedFiles.length > 0
            ? `Enviando ${selectedFiles.length} ${selectedFiles.length === 1 ? 'foto' : 'fotos'}...`
            : 'Salvando...';

        try {
          const fotosUrls =
            selectedFiles.length > 0
              ? await uploadMultiplasFotos(
                  itemsState[0].epi_id,
                  selectedFiles.map((s) => s.file),
                  'epi-entrada'
                )
              : [];

          submitLabelEl.textContent = 'Salvando...';

          for (const item of itemsState) {
            await registrarEntradaEpi({
              epi_id: item.epi_id,
              quantidade: item.quantidade,
              valor_unitario: item.valor_unitario,
              fornecedor: entradaFornecedor || null,
              observacao: entradaObservacao || null,
              data_entrada: resolvedDataEntrada,
              fotos_urls: fotosUrls,
            });
          }

          revokeAllFiles();
          closeModal();
          showToast(
            itemsState.length === 1
              ? 'Entrada de EPI registrada e estoque atualizado!'
              : `Entrada de ${itemsState.length} EPIs registrada e estoque atualizado!`,
            'success'
          );
          await ctx.onRefresh(true);
        } catch (err) {
          feedback.className = 'form-feedback form-feedback--error saida-pdv-feedback';
          feedback.textContent = err.message || 'Erro ao registrar entrada de EPI.';
          submitBtn.disabled = false;
          delete submitBtn.dataset.submitting;
          renderItemsAndInspector();
        }
      };

      form.addEventListener('submit', (e) => {
        e.preventDefault();
        handleSubmitEntradaEpi();
      });

      voltarBtn.addEventListener('click', () => {
        revokeAllFiles();
        closeModal();
      });

      // ---- ATALHOS DE TECLADO ----

      const handleEntradaEpiKeydown = (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          e.stopImmediatePropagation();
          setConfigMenuOpen(false);
          if (!obsOverlay.hidden) closeObsOverlay(true, false);
          if (!fornOverlay.hidden) closeFornOverlay(true, false);
          focusItemSearch(true);
          return;
        }

        if (e.ctrlKey || e.altKey || e.metaKey) return;

        if (e.key === 'F5') {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (fornOverlay.hidden) openFornOverlay();
          else closeFornOverlay(true, true);
          return;
        }

        if (e.key === 'F4') {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (obsOverlay.hidden) openObsOverlay();
          else closeObsOverlay(true, true);
          return;
        }

        if (e.key === 'F2') {
          e.preventDefault();
          e.stopImmediatePropagation();
          setConfigMenuOpen(false);
          if (!obsOverlay.hidden) closeObsOverlay(true, false);
          if (!fornOverlay.hidden) closeFornOverlay(true, false);
          handleSubmitEntradaEpi();
          return;
        }

        if (e.key === 'Escape') {
          if (!configMenu.hidden) {
            e.preventDefault();
            e.stopImmediatePropagation();
            setConfigMenuOpen(false);
            return;
          }
          if (!fornOverlay.hidden) {
            e.preventDefault();
            e.stopImmediatePropagation();
            closeFornOverlay(true, true);
            return;
          }
          if (!obsOverlay.hidden) {
            e.preventDefault();
            e.stopImmediatePropagation();
            closeObsOverlay(true, true);
            return;
          }
          if (acOpen) {
            e.preventDefault();
            e.stopImmediatePropagation();
            closeAutocomplete();
            return;
          }
        }
      };

      document.addEventListener('keydown', handleEntradaEpiKeydown, true);

      renderTopNavState();
      renderThumbs();
      renderItemsAndInspector();

      let initialFocusTimer = null;
      if (preselectedEpiId && epiById.has(preselectedEpiId)) {
        chooseEpiForQty(epiById.get(preselectedEpiId));
      } else {
        focusItemSearch(false);
        initialFocusTimer = setTimeout(() => {
          if (
            document.body.contains(searchInput) &&
            fornOverlay.hidden &&
            obsOverlay.hidden &&
            document.activeElement !== searchInput &&
            !modal.contains(document.activeElement)
          ) {
            searchInput.focus();
          }
        }, 80);
      }

      return () => {
        if (initialFocusTimer) clearTimeout(initialFocusTimer);
        document.removeEventListener('keydown', handleEntradaEpiKeydown, true);
        revokeAllFiles();
      };
    },
  });
}

function handleDeleteEpi(epi, ctx) {
  openModal({
    title: 'Apagar EPI do Catálogo?',
    size: 'sm',
    bodyHtml: `
      <p class="confirm-text">Deseja apagar <strong>${escapeHtml(
        epi.nome
      )}</strong> do catálogo de EPIs?</p>
      <div id="epi-del-fb" class="form-feedback"></div>
      <div class="modal__footer">
        <button type="button" class="btn btn--secondary" id="epi-del-cancel">Cancelar</button>
        <button type="button" class="btn btn--danger" id="epi-del-confirm">Sim, Apagar</button>
      </div>
    `,
    onMount(modal) {
      const cancelBtn = modal.querySelector('#epi-del-cancel');
      cancelBtn.addEventListener('click', () => closeModal());
      setTimeout(() => cancelBtn.focus(), 40);
      modal.querySelector('#epi-del-confirm').addEventListener('click', async () => {
        const btn = modal.querySelector('#epi-del-confirm');
        const fb = modal.querySelector('#epi-del-fb');
        btn.disabled = true;
        btn.textContent = 'Apagando...';
        try {
          await deleteEpi(epi.id);
          closeModal();
          showToast(`EPI "${epi.nome}" apagado.`, 'success');
          await ctx.onRefresh(true);
        } catch (err) {
          fb.className = 'form-feedback form-feedback--error';
          fb.textContent = err.message || 'Não foi possível apagar o EPI.';
          btn.disabled = false;
          btn.textContent = 'Sim, Apagar';
        }
      });
    },
  });
}

function openEpiKitModal(existing, ctx) {
  const epis = ctx.state.epis || [];
  const epiCats = getCategoriasByEscopo(ctx.state, 'epi');
  if (epis.length === 0 && epiCats.length === 0) {
    showToast('Cadastre EPIs ou Categorias no Catálogo antes de montar um Kit.', 'warning');
    return;
  }
  const isEdit = Boolean(existing);

  const buildEpiOptions = (selectedId = '') => `
    <option value="">Selecione o EPI fixo...</option>
    ${epis
      .map(
        (e) => `
      <option value="${escapeHtml(e.id)}" ${selectedId === e.id ? 'selected' : ''}>
        ${escapeHtml(e.nome)}${e.marca ? ` • ${escapeHtml(e.marca)}` : ''}${
          e.tamanho ? ` (${escapeHtml(e.tamanho)})` : ''
        } [${escapeHtml(e.unidade || 'un')}]
      </option>
    `
      )
      .join('')}
  `;

  const buildCatOptions = (selectedCatId = '') => `
    <option value="">Selecione a Categoria...</option>
    ${epiCats
      .map(
        (c) => `
      <option value="${escapeHtml(c.id)}" ${selectedCatId === c.id ? 'selected' : ''}>
        ${escapeHtml(c.nome)}
      </option>
    `
      )
      .join('')}
  `;

  const buildSubOptions = (catId, selectedSubId = '') => {
    const cat = epiCats.find((c) => c.id === catId);
    const subs = cat ? cat.subcategorias || [] : [];
    if (!cat) {
      return '<option value="">Todas as subcategorias</option>';
    }
    if (subs.length === 0) {
      return '<option value="">Sem subcategorias</option>';
    }
    return `
      <option value="">Todas as subcategorias</option>
      ${subs
        .map(
          (s) => `
        <option value="${escapeHtml(s.id)}" ${selectedSubId === s.id ? 'selected' : ''}>
          ${escapeHtml(s.nome)}
        </option>
      `
        )
        .join('')}
    `;
  };

  openModal({
    title: isEdit ? 'Editar Kit de EPI' : 'Novo Kit de EPI',
    subtitle: 'Combine Itens Fixos (tamanho único) e Itens Variados (por Categoria e Subcategoria, escolhidos na saída).',
    size: 'full',
    bodyHtml: `
      <form id="kit-form" class="form-stack fullscreen-form">
        <div class="form-row">
          <div class="field">
            <label for="kit-nome" class="field__label">Nome do Kit *</label>
            <input type="text" id="kit-nome" class="input" placeholder="Ex: Kit Admissão - Obra" value="${escapeHtml(
              existing ? existing.nome : ''
            )}" required />
          </div>
          <div class="field">
            <label for="kit-desc" class="field__label">Descrição / Cargo indicado</label>
            <input type="text" id="kit-desc" class="input" placeholder="Ex: EPIs obrigatórios para novos colaboradores" value="${escapeHtml(
              existing ? existing.descricao || '' : ''
            )}" />
          </div>
        </div>

        <!-- ITENS FIXOS -->
        <div class="saida-items">
          <div class="saida-items__head">
            <div>
              <span class="field__label">Itens Fixos</span>
              <span class="cell-secondary" style="display:block;font-size:12px;">
                EPIs que não variam de tamanho de pessoa para pessoa (ex: Capacete, Óculos, Protetor Auricular).
              </span>
            </div>
            <span class="saida-items__count" id="kit-fixos-count">0 fixos</span>
          </div>
          <div class="saida-items__list" id="kit-fixos-list"></div>
          <button type="button" class="btn btn--secondary btn--add-item" id="btn-add-kit-fixo">
            <span class="btn__icon">${ICONS.plus}</span>
            <span>Adicionar Item Fixo</span>
          </button>
        </div>

        <!-- ITENS VARIADOS (CATEGORIA + SUBCATEGORIA) -->
        <div class="saida-items">
          <div class="saida-items__head">
            <div>
              <span class="field__label">Itens Variados (por Categoria / Subcategoria)</span>
              <span class="cell-secondary" style="display:block;font-size:12px;">
                EPIs que variam de tamanho de pessoa para pessoa (ex: Bota, Luva, Uniforme). Na saída, você escolhe o tamanho exato dentro da categoria.
              </span>
            </div>
            <span class="saida-items__count" id="kit-variados-count">0 variados</span>
          </div>
          ${
            epiCats.length === 0
              ? `<p class="cell-secondary" style="margin:0;font-size:12.5px;">Cadastre categorias na aba <strong>Catálogo</strong> de SMS para usar itens variados nos kits.</p>`
              : ''
          }
          <div class="saida-items__list" id="kit-variados-list"></div>
          <button type="button" class="btn btn--secondary btn--add-item" id="btn-add-kit-variado" ${
            epiCats.length === 0 ? 'disabled' : ''
          }>
            <span class="btn__icon">${ICONS.plus}</span>
            <span>Adicionar Item Variado</span>
          </button>
        </div>

        <div id="kit-fb" class="form-feedback"></div>
        <div class="modal__footer">
          <button type="button" class="btn btn--secondary" id="kit-cancel">Cancelar</button>
          <button type="submit" class="btn btn--primary" id="kit-submit">${
            isEdit ? 'Salvar Kit' : 'Criar Kit'
          }</button>
        </div>
      </form>
    `,
    onMount(modal) {
      modal.querySelector('#kit-cancel').addEventListener('click', () => closeModal());
      const fixosListEl = modal.querySelector('#kit-fixos-list');
      const fixosCountEl = modal.querySelector('#kit-fixos-count');
      const variadosListEl = modal.querySelector('#kit-variados-list');
      const variadosCountEl = modal.querySelector('#kit-variados-count');

      const refreshCounts = () => {
        const fixoRows = Array.from(fixosListEl.querySelectorAll('.kit-fixo-row'));
        fixosCountEl.textContent =
          fixoRows.length === 1 ? '1 item fixo' : `${fixoRows.length} itens fixos`;
        fixoRows.forEach((r, idx) => {
          r.querySelector('.saida-item-row__index').textContent = `#${idx + 1}`;
        });

        const varRows = Array.from(variadosListEl.querySelectorAll('.kit-variado-row'));
        variadosCountEl.textContent =
          varRows.length === 1 ? '1 item variado' : `${varRows.length} itens variados`;
        varRows.forEach((r, idx) => {
          r.querySelector('.saida-item-row__index').textContent = `#${idx + 1}`;
        });
      };

      const addFixoRow = (epiId = '', qty = '1') => {
        const row = document.createElement('div');
        row.className = 'saida-item-row kit-fixo-row';
        row.innerHTML = `
          <div class="saida-item-row__controls">
            <span class="saida-item-row__index mono">#1</span>
            <select class="input saida-item-material" required>${buildEpiOptions(epiId)}</select>
            <input type="number" class="input mono saida-item-qty" step="any" min="0.01" placeholder="Qtd." value="${escapeHtml(
              qty
            )}" required />
            <button type="button" class="icon-btn icon-btn--danger saida-item-row__remove" title="Remover">${
              ICONS.close
            }</button>
          </div>
        `;
        row.querySelector('.saida-item-row__remove').addEventListener('click', () => {
          row.remove();
          refreshCounts();
        });
        fixosListEl.appendChild(row);
        refreshCounts();
      };

      const addVariadoRow = (catId = '', subId = '', qty = '1') => {
        const row = document.createElement('div');
        row.className = 'saida-item-row kit-variado-row';
        const hasCat = Boolean(catId && epiCats.some((c) => c.id === catId));
        const catObj = hasCat ? epiCats.find((c) => c.id === catId) : null;
        const hasSubs = Boolean(catObj && (catObj.subcategorias || []).length > 0);
        row.innerHTML = `
          <div class="kit-variado-row__controls">
            <span class="saida-item-row__index mono">#1</span>
            <select class="input kit-var-cat" aria-label="Categoria do item variado" required>
              ${buildCatOptions(catId)}
            </select>
            <select class="input kit-var-sub" aria-label="Subcategoria (opcional)" ${
              !hasSubs ? 'disabled' : ''
            }>
              ${buildSubOptions(catId, subId)}
            </select>
            <input type="number" class="input mono saida-item-qty kit-var-qty" step="any" min="0.01" placeholder="Qtd." value="${escapeHtml(
              qty
            )}" required />
            <button type="button" class="icon-btn icon-btn--danger saida-item-row__remove" title="Remover">${
              ICONS.close
            }</button>
          </div>
        `;
        const catSel = row.querySelector('.kit-var-cat');
        const subSel = row.querySelector('.kit-var-sub');
        catSel.addEventListener('change', () => {
          const cid = catSel.value;
          const cat = epiCats.find((c) => c.id === cid);
          const subs = cat ? cat.subcategorias || [] : [];
          subSel.innerHTML = buildSubOptions(cid, '');
          subSel.disabled = subs.length === 0;
        });
        row.querySelector('.saida-item-row__remove').addEventListener('click', () => {
          row.remove();
          refreshCounts();
        });
        variadosListEl.appendChild(row);
        refreshCounts();
      };

      if (isEdit && Array.isArray(existing.itens) && existing.itens.length > 0) {
        existing.itens.forEach((i) => {
          if (i.tipo === 'variado') {
            addVariadoRow(i.categoria_id || '', i.subcategoria_id || '', String(i.quantidade));
          } else {
            addFixoRow(i.epi_id || '', String(i.quantidade));
          }
        });
      } else if (epis.length > 0) {
        addFixoRow('', '1');
      }

      modal
        .querySelector('#btn-add-kit-fixo')
        .addEventListener('click', () => addFixoRow('', '1'));
      modal
        .querySelector('#btn-add-kit-variado')
        .addEventListener('click', () => addVariadoRow('', '', '1'));

      modal.querySelector('#kit-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fb = modal.querySelector('#kit-fb');
        const btn = modal.querySelector('#kit-submit');
        fb.className = 'form-feedback';
        fb.textContent = '';

        const fixoRows = Array.from(fixosListEl.querySelectorAll('.kit-fixo-row'));
        const varRows = Array.from(variadosListEl.querySelectorAll('.kit-variado-row'));
        const itens = [];

        fixoRows.forEach((r) => {
          itens.push({
            tipo: 'fixo',
            epi_id: r.querySelector('.saida-item-material').value,
            quantidade: Number(r.querySelector('.saida-item-qty').value),
          });
        });

        varRows.forEach((r) => {
          const catId = r.querySelector('.kit-var-cat').value;
          const subId = r.querySelector('.kit-var-sub').value || null;
          const cat = epiCats.find((c) => c.id === catId) || null;
          const sub =
            cat && subId
              ? (cat.subcategorias || []).find((s) => s.id === subId) || null
              : null;
          itens.push({
            tipo: 'variado',
            categoria_id: catId,
            subcategoria_id: subId,
            categoria_nome: cat ? cat.nome : null,
            subcategoria_nome: sub ? sub.nome : null,
            quantidade: Number(r.querySelector('.kit-var-qty').value),
          });
        });

        if (itens.length === 0) {
          fb.className = 'form-feedback form-feedback--error';
          fb.textContent = 'Adicione pelo menos 1 item (fixo ou variado) ao Kit.';
          return;
        }

        btn.disabled = true;
        btn.textContent = 'Salvando...';
        try {
          await saveEpiKit(
            {
              nome: modal.querySelector('#kit-nome').value,
              descricao: modal.querySelector('#kit-desc').value,
              itens,
            },
            existing ? existing.id : null
          );
          closeModal();
          showToast(isEdit ? 'Kit atualizado!' : 'Kit de EPI criado!', 'success');
          await ctx.onRefresh(true);
        } catch (err) {
          fb.className = 'form-feedback form-feedback--error';
          fb.textContent = err.message || 'Erro ao salvar kit.';
          btn.disabled = false;
          btn.textContent = isEdit ? 'Salvar Kit' : 'Criar Kit';
        }
      });
    },
  });
}

function handleDeleteEpiKit(kit, ctx) {
  openModal({
    title: 'Apagar Kit de EPI?',
    size: 'sm',
    bodyHtml: `
      <p class="confirm-text">Deseja apagar o modelo <strong>${escapeHtml(
        kit.nome
      )}</strong>? Saídas anteriores já registradas não serão afetadas.</p>
      <div class="modal__footer">
        <button type="button" class="btn btn--secondary" id="kit-del-cancel">Cancelar</button>
        <button type="button" class="btn btn--danger" id="kit-del-confirm">Sim, Apagar</button>
      </div>
    `,
    onMount(modal) {
      modal.querySelector('#kit-del-cancel').addEventListener('click', () => closeModal());
      modal.querySelector('#kit-del-confirm').addEventListener('click', async () => {
        const btn = modal.querySelector('#kit-del-confirm');
        btn.disabled = true;
        try {
          await deleteEpiKit(kit.id);
          closeModal();
          showToast(`Kit "${kit.nome}" removido.`, 'success');
          await ctx.onRefresh(true);
        } catch (err) {
          closeModal();
          showToast(err.message || 'Erro ao remover kit.', 'error');
        }
      });
    },
  });
}

function openSaidaEpiFormModal(
  { preselectedEpiId = '', preselectedKit = null, existingNota = null },
  ctx
) {
  const { state } = ctx;
  const isEdit = Boolean(existingNota);
  const funcionarios = state.funcionarios.filter(
    (f) => f.ativo || (isEdit && f.id === existingNota.funcionario_id)
  );
  if (funcionarios.length === 0) {
    showToast('Cadastre pelo menos um colaborador ativo primeiro.', 'warning');
    return;
  }

  const epiCats = getCategoriasByEscopo(state.categorias, 'epi');
  const existingIds = new Set(
    isEdit ? (existingNota.itens || []).map((i) => i.epi_id) : []
  );
  const kitIds = new Set(
    preselectedKit
      ? (preselectedKit.itens || [])
          .filter((i) => i.tipo !== 'variado' && i.epi_id)
          .map((i) => i.epi_id)
      : []
  );
  const availableEpis = (state.epis || []).filter(
    (e) => Number(e.quantidade_atual) > 0 || existingIds.has(e.id) || kitIds.has(e.id)
  );

  if (availableEpis.length === 0) {
    showToast('Cadastre EPIs com saldo disponível no Catálogo primeiro.', 'warning');
    return;
  }

  const epiById = new Map(availableEpis.map((e) => [e.id, e]));
  const funcById = new Map(funcionarios.map((f) => [f.id, f]));
  const kits = state.epiKits || [];
  let itemSeq = 0;
  let slotSeq = 0;

  const origByEpi = new Map();
  if (isEdit) {
    (existingNota.itens || []).forEach((i) => {
      origByEpi.set(
        i.epi_id,
        Number(((origByEpi.get(i.epi_id) || 0) + Number(i.quantidade)).toFixed(2))
      );
    });
  }
  const getMax = (epiId) => {
    const e = epiById.get(epiId);
    return e
      ? Number((Number(e.quantidade_atual) + (origByEpi.get(epiId) || 0)).toFixed(2))
      : 0;
  };

  let chosenKitId = preselectedKit ? preselectedKit.id : null;
  let chosenKitNome = preselectedKit ? preselectedKit.nome : null;
  const initialDateValue = isEdit
    ? toLocalDateTimeInput(new Date(existingNota.data_saida))
    : toLocalDateTimeInput();
  let selectedFuncionarioId = isEdit ? existingNota.funcionario_id || '' : '';
  let notaObservacao = isEdit
    ? existingNota.observacao || ''
    : preselectedKit
    ? `Entrega do ${preselectedKit.nome}`
    : '';

  const itemsState = [];
  const variedSlotsState = [];

  const loadKitIntoState = (kit) => {
    (kit.itens || []).forEach((item) => {
      if (item.tipo === 'variado') {
        slotSeq += 1;
        variedSlotsState.push({
          slotId: String(slotSeq),
          categoria_id: item.categoria_id || null,
          subcategoria_id: item.subcategoria_id || null,
          categoria_nome: item.categoria_nome || null,
          subcategoria_nome: item.subcategoria_nome || null,
          quantidade: Number(item.quantidade) || 1,
          chosenUid: null,
          chosenEpiId: null,
        });
      } else if (item.epi_id) {
        if (!epiById.has(item.epi_id)) {
          const fullEpi = (state.epis || []).find((e) => e.id === item.epi_id);
          if (fullEpi) epiById.set(fullEpi.id, fullEpi);
        }
        itemSeq += 1;
        itemsState.push({
          uid: String(itemSeq),
          epi_id: item.epi_id,
          quantidade: Number(item.quantidade) || 1,
          observacao: '',
          foto_url: null,
          pendingFile: null,
          pendingPreviewUrl: null,
          saveAsCatalogFoto: false,
        });
      }
    });
  };

  if (isEdit && Array.isArray(existingNota.itens)) {
    existingNota.itens.forEach((item) => {
      itemSeq += 1;
      itemsState.push({
        uid: String(itemSeq),
        epi_id: item.epi_id,
        quantidade: Number(item.quantidade) || 0,
        observacao: item.observacao || '',
        foto_url: item.foto_url || null,
        pendingFile: null,
        pendingPreviewUrl: null,
        saveAsCatalogFoto: false,
      });
    });
  } else if (preselectedKit && Array.isArray(preselectedKit.itens)) {
    loadKitIntoState(preselectedKit);
  }

  let activeItemUid = itemsState.length > 0 ? itemsState[0].uid : null;
  let editingQtyUid = null;

  openModal({
    title: isEdit ? `Saída ${formatEpiNotaNumero(existingNota.numero)}` : 'Saída de EPI',
    subtitle: '',
    size: 'full',
    bodyHtml: `
      <form id="epi-saida-form" class="saida-pdv-form" data-custom-enter-zone="1" novalidate>
        <!-- TOP NAV FIXA -->
        <nav class="saida-topnav" aria-label="Ações da Saída de EPI">
          <div class="saida-topnav__left">
            <button type="button" class="saida-topnav__btn" id="es-nav-voltar" title="Voltar (Esc)">
              <span class="btn__icon">${ICONS.arrowLeft}</span>
              <span>Voltar</span>
            </button>

            <button type="button" class="saida-topnav__btn" id="es-nav-obs" title="Observação da nota (F4)">
              <span class="btn__icon">${ICONS.note}</span>
              <span>Observação</span>
              <span class="saida-topnav__dot" id="es-obs-dot" hidden></span>
              <kbd class="kbd-hint hide-sm">F4</kbd>
            </button>

            <div class="saida-topnav__colab-group">
              <button type="button" class="saida-topnav__btn" id="es-nav-colab" title="Selecionar Colaborador Responsável (F5)">
                <span class="btn__icon">${ICONS.user}</span>
                <span>Colaborador</span>
                <kbd class="kbd-hint hide-sm">F5</kbd>
              </button>
              <div class="saida-topnav__colab-name" id="es-selected-colab" aria-live="polite"></div>
            </div>

            ${
              !isEdit && kits.length > 0
                ? `
              <div class="saida-topnav__colab-group">
                <button type="button" class="saida-topnav__btn" id="es-nav-kit" title="Carregar Kit de EPI (F6)">
                  <span class="btn__icon">${ICONS.kit}</span>
                  <span>Kit</span>
                  <kbd class="kbd-hint hide-sm">F6</kbd>
                </button>
                <div class="saida-topnav__colab-name" id="es-selected-kit"></div>
              </div>
            `
                : ''
            }
          </div>

          <div class="saida-topnav__right">
            <div class="saida-config-anchor">
              <button
                type="button"
                class="icon-btn saida-topnav__more"
                id="es-nav-config"
                aria-label="Configurações da saída de EPI"
                aria-haspopup="true"
                aria-expanded="false"
                title="Configurações"
              >
                ${ICONS.moreVertical}
              </button>

              <div class="saida-config-menu" id="es-config-menu" hidden>
                <div class="saida-config-menu__section">
                  <label for="es-data" class="field__label">Data / Hora da Saída</label>
                  <input
                    type="datetime-local"
                    id="es-data"
                    class="input"
                    value="${escapeHtml(initialDateValue)}"
                  />
                </div>
                <div class="saida-config-menu__divider"></div>
                <div class="saida-config-menu__section">
                  <span class="field__label">Atalhos rápidos</span>
                  <ul class="saida-shortcuts-list">
                    <li><span>Focar busca de EPI</span><kbd class="kbd-hint">Ctrl+Enter</kbd></li>
                    <li><span>Selecionar / Adicionar</span><kbd class="kbd-hint">Enter</kbd></li>
                    <li><span>Observação</span><kbd class="kbd-hint">F4</kbd></li>
                    <li><span>Colaborador</span><kbd class="kbd-hint">F5</kbd></li>
                    ${
                      !isEdit && kits.length > 0
                        ? '<li><span>Carregar Kit</span><kbd class="kbd-hint">F6</kbd></li>'
                        : ''
                    }
                    <li><span>Finalizar nota</span><kbd class="kbd-hint">F2</kbd></li>
                  </ul>
                </div>
                <div class="saida-config-menu__divider"></div>
                <button type="button" class="saida-config-menu__action saida-config-menu__action--danger" id="es-config-clear">
                  <span class="btn__icon">${ICONS.trash}</span>
                  <span>Limpar EPIs da nota</span>
                </button>
              </div>
            </div>
          </div>
        </nav>

        <!-- BOX FIXA: ADICIONAR EPI -->
        <div class="saida-addbar">
          <div class="saida-addbar__row">
            <div class="saida-addbar__search-wrap">
              <span class="search-box__icon">${ICONS.search}</span>
              <input
                type="text"
                id="es-item-search"
                class="input input--search saida-addbar__search-input"
                placeholder="Adicionar EPI (código interno, CA, código de barras ou nome)..."
                autocomplete="off"
                spellcheck="false"
                data-custom-enter="1"
              />
              <kbd class="kbd-hint saida-addbar__kbd hide-sm">Ctrl+Enter</kbd>
              <div class="saida-ac-dropdown" id="es-ac-dropdown" role="listbox" hidden></div>
            </div>

            <div class="saida-addbar__qty-wrap">
              <input
                type="number"
                id="es-item-qty"
                class="input mono saida-addbar__qty-input"
                step="any"
                min="0.01"
                placeholder="Qtd."
                aria-label="Quantidade do EPI"
                data-custom-enter="1"
              />
              <span class="saida-addbar__unit mono" id="es-item-unit">un</span>
            </div>

            <button
              type="button"
              class="btn btn--primary saida-addbar__confirm"
              id="es-item-confirm"
              title="Adicionar EPI à nota (Enter)"
            >
              <span class="btn__icon">${ICONS.plus}</span>
              <span class="hide-sm">Adicionar</span>
            </button>
          </div>
          <div class="saida-addbar__status" id="es-addbar-hint" aria-live="polite"></div>
        </div>

        <!-- ÁREA PRINCIPAL: LISTA DE EPIS (ESQUERDA) + FOTO/OBS (DIREITA) -->
        <div class="saida-workspace">
          <div class="saida-items-pane">
            <div class="saida-items-pane__head">
              <span class="field__label">EPIs da Saída</span>
              <span class="saida-items__count" id="es-count">0 EPIs</span>
            </div>
            <div class="kit-variados-box" id="es-kit-variados-box" hidden></div>
            <div class="saida-clean-list" id="es-list"></div>
          </div>

          <aside class="nota-split__right saida-inspector-pane" aria-label="Foto e observações do EPI selecionado">
            <div class="material-inspector" id="es-inspector">
              <div class="material-inspector__head">
                <div>
                  <span class="material-inspector__eyebrow" id="es-insp-eyebrow">Nenhum EPI selecionado</span>
                  <h3 class="material-inspector__title" id="es-insp-title">Adicione um EPI acima</h3>
                </div>
                <span class="tag" id="es-insp-ca" style="display: none;"></span>
              </div>

              <div class="material-inspector__meta" id="es-insp-meta" style="display: none;"></div>

              <div class="material-inspector__section">
                <div class="material-inspector__section-head">
                  <span class="field__label">Foto do EPI</span>
                  <span class="status-pill status-pill--muted" id="es-insp-photo-source" style="display: none;"></span>
                </div>
                <div class="material-inspector__photo-stage" id="es-insp-photo-stage"></div>
                <div class="material-inspector__photo-actions">
                  <label class="btn btn--secondary btn--sm" id="es-insp-photo-upload-label">
                    <span class="btn__icon">${ICONS.camera}</span>
                    <span id="es-insp-photo-btn-text">Adicionar Foto</span>
                    <input type="file" id="es-insp-photo-input" accept="image/*" hidden />
                  </label>
                  <button type="button" class="btn btn--ghost btn--sm" id="es-insp-photo-remove" style="display: none;">
                    Remover Foto
                  </button>
                </div>
                <label class="checkbox-inline" id="es-insp-catalog-wrap" style="display: none;">
                  <input type="checkbox" id="es-insp-save-catalog" />
                  <span>Salvar também como foto padrão deste EPI no Catálogo</span>
                </label>
              </div>

              <div class="material-inspector__catalog-obs" id="es-insp-catalog-obs" style="display: none;"></div>

              <div class="material-inspector__section material-inspector__section--grow">
                <label for="es-insp-item-obs" class="field__label">Observações quanto ao EPI</label>
                <textarea
                  id="es-insp-item-obs"
                  class="input textarea material-inspector__textarea"
                  rows="4"
                  placeholder="Ex: Numeração entregue, estado de conservação, validade do CA..."
                  disabled
                ></textarea>
              </div>
            </div>
          </aside>
        </div>

        <div id="es-fb" class="form-feedback saida-pdv-feedback"></div>

        <!-- RODAPÉ FIXO -->
        <div class="modal__footer saida-pdv-footer">
          <div class="saida-pdv-footer__hints hide-sm">
            <span><kbd class="kbd-hint">Ctrl+Enter</kbd> Buscar EPI</span>
            <span><kbd class="kbd-hint">F4</kbd> Observação</span>
            <span><kbd class="kbd-hint">F5</kbd> Colaborador</span>
            <span><kbd class="kbd-hint">F2</kbd> Finalizar</span>
          </div>
          <button type="submit" class="btn btn--primary" id="es-submit">
            <span id="es-submit-label">${isEdit ? 'Salvar Alterações' : 'Finalizar Saída'}</span>
            <kbd class="kbd-hint hide-sm">F2</kbd>
          </button>
        </div>

        <!-- SUB-OVERLAY: PESQUISA DE COLABORADOR (F5) -->
        <div class="saida-suboverlay" id="es-colab-overlay" hidden>
          <div class="saida-suboverlay__card" role="dialog" aria-modal="true" aria-label="Selecionar Colaborador">
            <div class="saida-suboverlay__head">
              <div>
                <h3 class="saida-suboverlay__title">Selecionar Colaborador</h3>
                <p class="saida-suboverlay__sub">Digite para filtrar por nome, cargo, matrícula ou setor</p>
              </div>
              <button type="button" class="icon-btn" id="es-colab-close" aria-label="Fechar busca de colaborador">
                ${ICONS.close}
              </button>
            </div>
            <div class="saida-suboverlay__search">
              <div class="search-box" style="max-width: none;">
                <span class="search-box__icon">${ICONS.search}</span>
                <input
                  type="text"
                  id="es-colab-search"
                  class="input input--search"
                  placeholder="Buscar colaborador..."
                  autocomplete="off"
                  data-custom-enter="1"
                />
              </div>
            </div>
            <div class="saida-colab-list" id="es-colab-list" role="listbox"></div>
          </div>
        </div>

        <!-- SUB-OVERLAY: OBSERVAÇÃO DA NOTA (F4) -->
        <div class="saida-suboverlay saida-suboverlay--center" id="es-obs-overlay" hidden>
          <div class="saida-suboverlay__card saida-suboverlay__card--sm" role="dialog" aria-modal="true" aria-label="Observação da Saída de EPI">
            <div class="saida-suboverlay__head">
              <div>
                <h3 class="saida-suboverlay__title">Observação da Saída</h3>
                <p class="saida-suboverlay__sub">Admissão, substituição por desgaste ou motivo</p>
              </div>
              <button type="button" class="icon-btn" id="es-obs-close" aria-label="Fechar observação">
                ${ICONS.close}
              </button>
            </div>
            <div class="saida-suboverlay__body">
              <textarea
                id="es-obs-input"
                class="input textarea"
                rows="4"
                placeholder="Ex: Admissão, substituição por desgaste..."
                data-custom-enter="1"
              >${escapeHtml(notaObservacao)}</textarea>
            </div>
            <div class="saida-suboverlay__foot">
              <button type="button" class="btn btn--ghost btn--sm" id="es-obs-clear">Limpar</button>
              <button type="button" class="btn btn--primary btn--sm" id="es-obs-save">Concluir</button>
            </div>
          </div>
        </div>

        ${
          !isEdit && kits.length > 0
            ? `
          <!-- SUB-OVERLAY: CARREGAR KIT DE EPI (F6) -->
          <div class="saida-suboverlay" id="es-kit-overlay" hidden>
            <div class="saida-suboverlay__card saida-suboverlay__card--sm" role="dialog" aria-modal="true" aria-label="Selecionar Kit de EPI">
              <div class="saida-suboverlay__head">
                <div>
                  <h3 class="saida-suboverlay__title">Carregar Kit de EPI</h3>
                  <p class="saida-suboverlay__sub">Escolha um modelo pronto para preencher os EPIs automaticamente</p>
                </div>
                <button type="button" class="icon-btn" id="es-kit-close" aria-label="Fechar kits">
                  ${ICONS.close}
                </button>
              </div>
              <div class="saida-colab-list" id="es-kit-list" role="listbox">
                ${kits
                  .map(
                    (k) => `
                  <button type="button" class="saida-colab-option" data-pick-kit="${escapeHtml(
                    k.id
                  )}" role="option">
                    <div class="saida-colab-option__main">
                      <span class="cell-primary">${escapeHtml(k.nome)}</span>
                      ${
                        k.descricao
                          ? `<span class="cell-secondary">${escapeHtml(k.descricao)}</span>`
                          : ''
                      }
                    </div>
                    <span class="nota-count-pill mono">${(k.itens || []).length} EPIs</span>
                  </button>
                `
                  )
                  .join('')}
              </div>
            </div>
          </div>
        `
            : ''
        }
      </form>
    `,
    onMount(modal) {
      modal.dataset.f2Submit = '1';
      modal.classList.add('modal--saida-pdv');

      const form = modal.querySelector('#epi-saida-form');
      const voltarBtn = modal.querySelector('#es-nav-voltar');
      const obsNavBtn = modal.querySelector('#es-nav-obs');
      const obsDotEl = modal.querySelector('#es-obs-dot');
      const colabNavBtn = modal.querySelector('#es-nav-colab');
      const selectedColabEl = modal.querySelector('#es-selected-colab');
      const kitNavBtn = modal.querySelector('#es-nav-kit');
      const selectedKitEl = modal.querySelector('#es-selected-kit');
      const kitOverlay = modal.querySelector('#es-kit-overlay');
      const kitCloseBtn = modal.querySelector('#es-kit-close');
      const configNavBtn = modal.querySelector('#es-nav-config');
      const configMenu = modal.querySelector('#es-config-menu');
      const configClearBtn = modal.querySelector('#es-config-clear');
      const dataInput = modal.querySelector('#es-data');

      const searchInput = modal.querySelector('#es-item-search');
      const acDropdown = modal.querySelector('#es-ac-dropdown');
      const qtyInput = modal.querySelector('#es-item-qty');
      const unitLabelEl = modal.querySelector('#es-item-unit');
      const confirmItemBtn = modal.querySelector('#es-item-confirm');
      const addbarHintEl = modal.querySelector('#es-addbar-hint');

      const listEl = modal.querySelector('#es-list');
      const kitVariadosBox = modal.querySelector('#es-kit-variados-box');
      const countEl = modal.querySelector('#es-count');
      const submitBtn = modal.querySelector('#es-submit');
      const submitLabelEl = modal.querySelector('#es-submit-label');
      const feedback = modal.querySelector('#es-fb');

      const colabOverlay = modal.querySelector('#es-colab-overlay');
      const colabCloseBtn = modal.querySelector('#es-colab-close');
      const colabSearchInput = modal.querySelector('#es-colab-search');
      const colabListEl = modal.querySelector('#es-colab-list');

      const obsOverlay = modal.querySelector('#es-obs-overlay');
      const obsCloseBtn = modal.querySelector('#es-obs-close');
      const obsInput = modal.querySelector('#es-obs-input');
      const obsClearBtn = modal.querySelector('#es-obs-clear');
      const obsSaveBtn = modal.querySelector('#es-obs-save');

      const inspEyebrow = modal.querySelector('#es-insp-eyebrow');
      const inspTitle = modal.querySelector('#es-insp-title');
      const inspCa = modal.querySelector('#es-insp-ca');
      const inspMeta = modal.querySelector('#es-insp-meta');
      const inspPhotoStage = modal.querySelector('#es-insp-photo-stage');
      const inspPhotoSource = modal.querySelector('#es-insp-photo-source');
      const inspPhotoInput = modal.querySelector('#es-insp-photo-input');
      const inspPhotoUploadLabel = modal.querySelector('#es-insp-photo-upload-label');
      const inspPhotoBtnText = modal.querySelector('#es-insp-photo-btn-text');
      const inspPhotoRemove = modal.querySelector('#es-insp-photo-remove');
      const inspCatalogWrap = modal.querySelector('#es-insp-catalog-wrap');
      const inspSaveCatalog = modal.querySelector('#es-insp-save-catalog');
      const inspCatalogObs = modal.querySelector('#es-insp-catalog-obs');
      const inspItemObs = modal.querySelector('#es-insp-item-obs');

      let selectedEpi = null;
      let acResults = [];
      let acActiveIdx = 0;
      let acOpen = false;

      let colabResults = [...funcionarios];
      let colabActiveIdx = 0;

      const revokeAllPreviews = () => {
        itemsState.forEach((item) => {
          if (item.pendingPreviewUrl) URL.revokeObjectURL(item.pendingPreviewUrl);
        });
      };

      const focusItemSearch = (selectAll = true) => {
        requestAnimationFrame(() => {
          searchInput.focus();
          if (selectAll && typeof searchInput.select === 'function') {
            searchInput.select();
          }
        });
      };

      const getRequestedQtyForEpi = (epiId, excludeUid = null) =>
        itemsState.reduce((acc, item) => {
          if (item.epi_id === epiId && item.uid !== excludeUid) {
            return Number((acc + (Number(item.quantidade) || 0)).toFixed(2));
          }
          return acc;
        }, 0);

      const getRemainingAvailableForEpi = (epiId, excludeUid = null) => {
        const maxAvail = getMax(epiId);
        const used = getRequestedQtyForEpi(epiId, excludeUid);
        return Number(Math.max(0, maxAvail - used).toFixed(2));
      };

      const setAddbarHint = (text = '', isError = false) => {
        addbarHintEl.textContent = text;
        addbarHintEl.className = isError
          ? 'saida-addbar__status saida-addbar__status--error'
          : 'saida-addbar__status';
      };

      // ---- TOP NAV STATE ----

      const renderTopNavState = () => {
        const hasObs = Boolean(notaObservacao && notaObservacao.trim());
        obsDotEl.hidden = !hasObs;
        obsNavBtn.classList.toggle('saida-topnav__btn--filled', hasObs);

        const func = selectedFuncionarioId ? funcById.get(selectedFuncionarioId) : null;
        if (func) {
          colabNavBtn.classList.add('saida-topnav__btn--filled');
          selectedColabEl.innerHTML = `
            <span class="saida-colab-chip">
              <span class="saida-colab-chip__name">${escapeHtml(func.nome)}</span>
              ${func.cargo ? `<span class="cargo-inline">${escapeHtml(func.cargo)}</span>` : ''}
            </span>
          `;
        } else {
          colabNavBtn.classList.remove('saida-topnav__btn--filled');
          selectedColabEl.innerHTML = '';
        }

        if (kitNavBtn && selectedKitEl) {
          kitNavBtn.classList.toggle('saida-topnav__btn--filled', Boolean(chosenKitNome));
          selectedKitEl.innerHTML = chosenKitNome
            ? `<span class="tag">${escapeHtml(chosenKitNome)}</span>`
            : '';
        }
      };

      // ---- CONFIG MENU ----

      const setConfigMenuOpen = (open) => {
        configMenu.hidden = !open;
        configNavBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        configNavBtn.classList.toggle('saida-topnav__more--open', open);
      };

      configNavBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        setConfigMenuOpen(configMenu.hidden);
      });
      modal.addEventListener('click', (e) => {
        if (!configMenu.hidden && !e.target.closest('.saida-config-anchor')) {
          setConfigMenuOpen(false);
        }
      });
      configClearBtn.addEventListener('click', () => {
        setConfigMenuOpen(false);
        revokeAllPreviews();
        itemsState.length = 0;
        variedSlotsState.length = 0;
        chosenKitId = null;
        chosenKitNome = null;
        activeItemUid = null;
        editingQtyUid = null;
        renderTopNavState();
        renderItemsAndInspector();
        focusItemSearch(false);
      });

      // ---- KIT OVERLAY (F6) ----

      const closeKitOverlay = (returnFocus = false) => {
        if (kitOverlay) kitOverlay.hidden = true;
        if (returnFocus) focusItemSearch(false);
      };

      const openKitOverlay = () => {
        if (!kitOverlay) return;
        setConfigMenuOpen(false);
        if (!obsOverlay.hidden) closeObsOverlay(true, false);
        if (!colabOverlay.hidden) closeColabOverlay(false);
        kitOverlay.hidden = false;
      };

      if (kitNavBtn && kitOverlay) {
        kitNavBtn.addEventListener('click', () => openKitOverlay());
        if (kitCloseBtn) kitCloseBtn.addEventListener('click', () => closeKitOverlay(true));
        kitOverlay.addEventListener('click', (e) => {
          if (e.target === kitOverlay) closeKitOverlay(true);
        });
        kitOverlay.querySelectorAll('[data-pick-kit]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const kit = kits.find((k) => k.id === btn.dataset.pickKit);
            if (!kit) return;
            chosenKitId = kit.id;
            chosenKitNome = kit.nome;
            if (!notaObservacao) notaObservacao = `Entrega do ${kit.nome}`;
            revokeAllPreviews();
            itemsState.length = 0;
            variedSlotsState.length = 0;
            loadKitIntoState(kit);
            activeItemUid = itemsState.length > 0 ? itemsState[0].uid : null;
            renderTopNavState();
            renderItemsAndInspector();
            closeKitOverlay(true);
          });
        });
      }

      // ---- COLABORADOR PICKER (F5) ----

      const renderColabList = () => {
        const normQ = normalizeSearchText(colabSearchInput.value);
        colabResults = funcionarios.filter((f) => {
          if (!normQ) return true;
          const haystack = normalizeSearchText(
            `${f.nome || ''} ${f.cargo || ''} ${f.matricula || ''} ${f.setor || ''}`
          );
          return haystack.includes(normQ);
        });

        if (colabActiveIdx >= colabResults.length) colabActiveIdx = 0;
        if (colabActiveIdx < 0) colabActiveIdx = 0;

        if (colabResults.length === 0) {
          colabListEl.innerHTML = `<div class="saida-colab-empty">Nenhum colaborador encontrado para "${escapeHtml(
            colabSearchInput.value
          )}".</div>`;
          return;
        }

        colabListEl.innerHTML = colabResults
          .map((f, idx) => {
            const isSelected = f.id === selectedFuncionarioId;
            const isActive = idx === colabActiveIdx;
            const meta = [f.matricula, f.setor].filter(Boolean).join(' • ');
            return `
              <button
                type="button"
                role="option"
                class="saida-colab-option ${isActive ? 'saida-colab-option--active' : ''} ${
              isSelected ? 'saida-colab-option--selected' : ''
            }"
                data-colab-idx="${idx}"
                aria-selected="${isSelected ? 'true' : 'false'}"
              >
                <div class="saida-colab-option__main">
                  <span class="cell-primary">${escapeHtml(f.nome)}${
              !f.ativo ? ' [Inativo]' : ''
            }</span>
                  ${f.cargo ? `<span class="cargo-inline">${escapeHtml(f.cargo)}</span>` : ''}
                </div>
                <div class="saida-colab-option__right">
                  ${meta ? `<span class="cell-secondary mono">${escapeHtml(meta)}</span>` : ''}
                  ${
                    isSelected
                      ? '<span class="status-pill status-pill--ok">Selecionado</span>'
                      : ''
                  }
                </div>
              </button>
            `;
          })
          .join('');

        colabListEl.querySelectorAll('[data-colab-idx]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const chosen = colabResults[Number(btn.dataset.colabIdx)];
            if (chosen) selectColaborador(chosen.id);
          });
        });

        const activeOpt = colabListEl.querySelector('.saida-colab-option--active');
        if (activeOpt && typeof activeOpt.scrollIntoView === 'function') {
          activeOpt.scrollIntoView({ block: 'nearest' });
        }
      };

      const selectColaborador = (funcId) => {
        selectedFuncionarioId = funcId;
        renderTopNavState();
        closeColabOverlay();
        feedback.className = 'form-feedback saida-pdv-feedback';
        feedback.textContent = '';
        focusItemSearch(false);
      };

      const openColabOverlay = () => {
        setConfigMenuOpen(false);
        if (!obsOverlay.hidden) closeObsOverlay(true, false);
        if (kitOverlay && !kitOverlay.hidden) closeKitOverlay(false);
        colabOverlay.hidden = false;
        colabSearchInput.value = '';
        const preIdx = funcionarios.findIndex((f) => f.id === selectedFuncionarioId);
        colabActiveIdx = preIdx >= 0 ? preIdx : 0;
        renderColabList();
        requestAnimationFrame(() => colabSearchInput.focus());
      };

      const closeColabOverlay = (returnFocus = false) => {
        colabOverlay.hidden = true;
        if (returnFocus) focusItemSearch(false);
      };

      colabNavBtn.addEventListener('click', () => openColabOverlay());
      colabCloseBtn.addEventListener('click', () => closeColabOverlay(true));
      colabOverlay.addEventListener('click', (e) => {
        if (e.target === colabOverlay) closeColabOverlay(true);
      });
      colabSearchInput.addEventListener('input', () => {
        colabActiveIdx = 0;
        renderColabList();
      });
      colabSearchInput.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (colabResults.length > 0) {
            colabActiveIdx = (colabActiveIdx + 1) % colabResults.length;
            renderColabList();
          }
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          if (colabResults.length > 0) {
            colabActiveIdx = (colabActiveIdx - 1 + colabResults.length) % colabResults.length;
            renderColabList();
          }
        } else if (e.key === 'Enter') {
          e.preventDefault();
          const chosen = colabResults[colabActiveIdx] || colabResults[0];
          if (chosen) selectColaborador(chosen.id);
        }
      });

      // ---- OBSERVAÇÃO OVERLAY (F4) ----

      const openObsOverlay = () => {
        setConfigMenuOpen(false);
        if (!colabOverlay.hidden) closeColabOverlay(false);
        if (kitOverlay && !kitOverlay.hidden) closeKitOverlay(false);
        obsInput.value = notaObservacao;
        obsOverlay.hidden = false;
        requestAnimationFrame(() => {
          obsInput.focus();
          obsInput.setSelectionRange(obsInput.value.length, obsInput.value.length);
        });
      };

      const closeObsOverlay = (save = true, returnFocus = true) => {
        if (save) {
          notaObservacao = obsInput.value.trim();
          renderTopNavState();
        }
        obsOverlay.hidden = true;
        if (returnFocus) focusItemSearch(false);
      };

      obsNavBtn.addEventListener('click', () => openObsOverlay());
      obsCloseBtn.addEventListener('click', () => closeObsOverlay(true, true));
      obsSaveBtn.addEventListener('click', () => closeObsOverlay(true, true));
      obsClearBtn.addEventListener('click', () => {
        obsInput.value = '';
        notaObservacao = '';
        renderTopNavState();
        obsInput.focus();
      });
      obsOverlay.addEventListener('click', (e) => {
        if (e.target === obsOverlay) closeObsOverlay(true, true);
      });

      // ---- AUTOCOMPLETE EPIS ----

      const closeAutocomplete = () => {
        acOpen = false;
        acDropdown.hidden = true;
      };

      const renderAutocomplete = () => {
        const raw = searchInput.value;
        acResults = filterEpisList(availableEpis, raw);
        if (acActiveIdx >= acResults.length) acActiveIdx = 0;
        if (acActiveIdx < 0) acActiveIdx = 0;

        if (acResults.length === 0) {
          acDropdown.innerHTML = `<div class="saida-ac-empty">Nenhum EPI encontrado para "${escapeHtml(
            raw
          )}".</div>`;
          acDropdown.hidden = false;
          acOpen = true;
          return;
        }

        acDropdown.innerHTML = acResults
          .map((e, idx) => {
            const rem = getRemainingAvailableForEpi(e.id);
            const codes = [
              e.ca ? e.ca : null,
              e.codigo ? `Cód: ${e.codigo}` : null,
              e.codigo_barras ? `EAN: ${e.codigo_barras}` : null,
            ]
              .filter(Boolean)
              .join(' • ');
            return `
              <button
                type="button"
                role="option"
                class="saida-ac-option ${idx === acActiveIdx ? 'saida-ac-option--active' : ''}"
                data-ac-idx="${idx}"
              >
                <div class="saida-ac-option__main">
                  <span class="cell-primary name-with-badge">
                    <span>${escapeHtml(e.nome)}${
              e.tamanho ? ` (${escapeHtml(e.tamanho)})` : ''
            }</span>
                    ${renderMarcaInline(e.marca)}
                  </span>
                  ${
                    codes
                      ? `<span class="cell-secondary mono saida-ac-option__codes">${escapeHtml(
                          codes
                        )}</span>`
                      : ''
                  }
                </div>
                <span class="mono saida-ac-option__stock ${rem <= 0 ? 'text-danger' : ''}">
                  Disp.: ${escapeHtml(formatNumber(rem))} ${escapeHtml(e.unidade || 'un')}
                </span>
              </button>
            `;
          })
          .join('');

        acDropdown.hidden = false;
        acOpen = true;

        acDropdown.querySelectorAll('[data-ac-idx]').forEach((btn) => {
          btn.addEventListener('mousedown', (ev) => {
            ev.preventDefault();
            const chosen = acResults[Number(btn.dataset.acIdx)];
            if (chosen) chooseEpiForQty(chosen);
          });
        });

        const activeOpt = acDropdown.querySelector('.saida-ac-option--active');
        if (activeOpt && typeof activeOpt.scrollIntoView === 'function') {
          activeOpt.scrollIntoView({ block: 'nearest' });
        }
      };

      const chooseEpiForQty = (epi) => {
        selectedEpi = epi;
        searchInput.value = `${epi.nome}${epi.tamanho ? ` (${epi.tamanho})` : ''}`;
        unitLabelEl.textContent = epi.unidade || 'un';
        closeAutocomplete();

        const rem = getRemainingAvailableForEpi(epi.id);
        setAddbarHint(
          `Selecionado: ${epi.nome}${epi.marca ? ` (${epi.marca})` : ''} — Disponível: ${formatNumber(
            rem
          )} ${epi.unidade || 'un'}`,
          rem <= 0
        );

        if (!qtyInput.value) qtyInput.value = '1';
        qtyInput.focus();
        qtyInput.select();
      };

      const commitCurrentItem = () => {
        if (!selectedEpi) {
          const matches = filterEpisList(availableEpis, searchInput.value);
          if (searchInput.value.trim() && matches.length > 0) {
            selectedEpi = matches[0];
          }
        }
        if (!selectedEpi) {
          setAddbarHint('Selecione um EPI antes de adicionar.', true);
          focusItemSearch(false);
          return;
        }

        const qty = Number(qtyInput.value);
        if (!Number.isFinite(qty) || qty <= 0) {
          setAddbarHint('Informe uma quantidade válida maior que zero.', true);
          qtyInput.focus();
          qtyInput.select();
          return;
        }

        const rem = getRemainingAvailableForEpi(selectedEpi.id);
        if (qty > rem) {
          setAddbarHint(
            `Quantidade excede o saldo disponível (${formatNumber(rem)} ${
              selectedEpi.unidade || 'un'
            }).`,
            true
          );
          qtyInput.focus();
          qtyInput.select();
          return;
        }

        itemSeq += 1;
        const newUid = String(itemSeq);
        itemsState.push({
          uid: newUid,
          epi_id: selectedEpi.id,
          quantidade: Number(qty.toFixed(2)),
          observacao: '',
          foto_url: null,
          pendingFile: null,
          pendingPreviewUrl: null,
          saveAsCatalogFoto: false,
        });

        activeItemUid = newUid;
        selectedEpi = null;
        searchInput.value = '';
        qtyInput.value = '';
        unitLabelEl.textContent = 'un';
        closeAutocomplete();
        setAddbarHint('');
        feedback.className = 'form-feedback saida-pdv-feedback';
        feedback.textContent = '';

        renderItemsAndInspector();
        focusItemSearch(false);
      };

      searchInput.addEventListener('input', () => {
        selectedEpi = null;
        unitLabelEl.textContent = 'un';
        setAddbarHint('');
        acActiveIdx = 0;
        if (searchInput.value.trim().length > 0) {
          renderAutocomplete();
        } else {
          closeAutocomplete();
        }
      });
      searchInput.addEventListener('focus', () => {
        if (!selectedEpi && searchInput.value.trim().length > 0) {
          renderAutocomplete();
        }
      });
      searchInput.addEventListener('blur', () => {
        setTimeout(() => closeAutocomplete(), 120);
      });
      searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (!acOpen) {
            acActiveIdx = 0;
            renderAutocomplete();
          } else if (acResults.length > 0) {
            acActiveIdx = (acActiveIdx + 1) % acResults.length;
            renderAutocomplete();
          }
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          if (acOpen && acResults.length > 0) {
            acActiveIdx = (acActiveIdx - 1 + acResults.length) % acResults.length;
            renderAutocomplete();
          }
        } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          const expectedLabel = selectedEpi
            ? `${selectedEpi.nome}${selectedEpi.tamanho ? ` (${selectedEpi.tamanho})` : ''}`
            : '';
          if (selectedEpi && searchInput.value.trim() === expectedLabel) {
            if (!qtyInput.value) qtyInput.value = '1';
            qtyInput.focus();
            qtyInput.select();
            return;
          }
          const raw = searchInput.value.trim();
          if (!raw) {
            acActiveIdx = 0;
            renderAutocomplete();
            return;
          }
          const matches = acOpen ? acResults : filterEpisList(availableEpis, raw);
          const chosen = matches[acActiveIdx] || matches[0];
          if (chosen) {
            chooseEpiForQty(chosen);
          } else {
            setAddbarHint(`Nenhum EPI encontrado para "${raw}".`, true);
          }
        }
      });

      qtyInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          commitCurrentItem();
        }
      });
      confirmItemBtn.addEventListener('click', () => commitCurrentItem());

      // ---- INSPECTOR (DIREITA) ----

      const renderInspector = () => {
        const activeItem = itemsState.find((i) => i.uid === activeItemUid) || null;
        if (!activeItem) {
          inspEyebrow.textContent = 'Nenhum EPI selecionado';
          inspTitle.textContent = 'Adicione um EPI acima';
          inspCa.style.display = 'none';
          inspMeta.style.display = 'none';
          inspPhotoStage.innerHTML = `
            <div class="material-inspector__photo-empty">
              <span class="material-inspector__photo-icon">${ICONS.camera}</span>
              <strong>Nenhuma foto anexada</strong>
              <span>Adicione um EPI na barra acima para visualizar ou anexar foto e observações.</span>
            </div>
          `;
          inspPhotoSource.style.display = 'none';
          inspPhotoUploadLabel.style.display = 'none';
          inspPhotoRemove.style.display = 'none';
          inspCatalogWrap.style.display = 'none';
          inspCatalogObs.style.display = 'none';
          inspItemObs.value = '';
          inspItemObs.disabled = true;
          return;
        }

        const itemIdx = itemsState.indexOf(activeItem);
        const epi = epiById.get(activeItem.epi_id) || null;
        inspEyebrow.textContent = `Item #${itemIdx + 1} selecionado`;
        inspPhotoUploadLabel.style.display = 'inline-flex';
        inspItemObs.disabled = false;

        if (epi) {
          inspTitle.innerHTML = `<span class="name-with-badge"><span>${escapeHtml(
            `${epi.nome}${epi.tamanho ? ` (${epi.tamanho})` : ''}`
          )}</span>${renderMarcaInline(epi.marca)}</span>`;
          if (epi.ca) {
            inspCa.textContent = epi.ca;
            inspCa.style.display = 'inline-flex';
          } else {
            inspCa.style.display = 'none';
          }
          const chips = [
            epi.codigo ? `Código: ${epi.codigo}` : null,
            epi.codigo_barras ? `EAN: ${epi.codigo_barras}` : null,
            `Disponível: ${formatNumber(getMax(epi.id))} ${epi.unidade || 'un'}`,
            epi.localizacao ? `Local: ${epi.localizacao}` : null,
          ].filter(Boolean);
          inspMeta.innerHTML = chips
            .map((c) => `<span class="material-inspector__chip">${escapeHtml(c)}</span>`)
            .join('');
          inspMeta.style.display = 'flex';
        } else {
          inspTitle.textContent = 'EPI não encontrado';
          inspCa.style.display = 'none';
          inspMeta.style.display = 'none';
        }

        const itemPhoto = activeItem.pendingPreviewUrl || activeItem.foto_url || null;
        const catalogPhoto = epi && epi.foto_url ? epi.foto_url : null;
        const displayPhoto = itemPhoto || catalogPhoto;

        if (displayPhoto) {
          inspPhotoStage.innerHTML = `
            <a href="${escapeHtml(displayPhoto)}" target="_blank" rel="noopener" class="material-inspector__photo-link">
              <img src="${escapeHtml(displayPhoto)}" alt="Foto do EPI" class="material-inspector__photo-img" />
            </a>
          `;
          inspPhotoSource.textContent = itemPhoto ? 'Foto deste item' : 'Foto do catálogo';
          inspPhotoSource.className = itemPhoto
            ? 'status-pill status-pill--ok'
            : 'status-pill status-pill--info';
          inspPhotoSource.style.display = 'inline-flex';
          inspPhotoBtnText.textContent = 'Trocar Foto';
        } else {
          inspPhotoStage.innerHTML = `
            <div class="material-inspector__photo-empty">
              <span class="material-inspector__photo-icon">${ICONS.camera}</span>
              <strong>EPI sem foto cadastrada</strong>
              <span>Toque em "Adicionar Foto" para anexar uma imagem do EPI ou da entrega.</span>
            </div>
          `;
          inspPhotoSource.style.display = 'none';
          inspPhotoBtnText.textContent = 'Adicionar Foto';
        }

        inspPhotoRemove.style.display = itemPhoto ? 'inline-flex' : 'none';
        if (activeItem.pendingFile && epi) {
          inspCatalogWrap.style.display = 'flex';
          inspSaveCatalog.checked = Boolean(activeItem.saveAsCatalogFoto);
        } else {
          inspCatalogWrap.style.display = 'none';
        }

        if (epi && epi.observacao) {
          inspCatalogObs.innerHTML = `
            <span class="receipt__meta-label">Observação do cadastro do EPI</span>
            <p>${escapeHtml(epi.observacao)}</p>
          `;
          inspCatalogObs.style.display = 'block';
        } else {
          inspCatalogObs.style.display = 'none';
        }

        if (inspItemObs.value !== (activeItem.observacao || '')) {
          inspItemObs.value = activeItem.observacao || '';
        }
      };

      // ---- ITENS VARIADOS DO KIT (TAMANHO / MODELO POR CATEGORIA) ----

      const renderVariedSlots = () => {
        if (!kitVariadosBox) return;
        if (variedSlotsState.length === 0) {
          kitVariadosBox.hidden = true;
          kitVariadosBox.innerHTML = '';
          return;
        }

        const pendingCount = variedSlotsState.filter((s) => !s.chosenUid).length;
        kitVariadosBox.hidden = false;
        kitVariadosBox.innerHTML = `
          <div class="kit-variados-box__head">
            <span class="field__label">Itens Variados do Kit (escolha o tamanho/modelo)</span>
            <span class="status-pill ${pendingCount > 0 ? 'status-pill--warn' : 'status-pill--ok'}">
              ${
                pendingCount > 0
                  ? `${pendingCount} pendente${pendingCount === 1 ? '' : 's'}`
                  : 'Todos escolhidos'
              }
            </span>
          </div>
          <div class="kit-variados-box__list">
            ${variedSlotsState
              .map((slot) => {
                const { catName, subName } = getKitVariedLabels(slot, epiCats);
                const labelText = subName ? `${catName} › ${subName}` : catName;
                const chosenItem = slot.chosenUid
                  ? itemsState.find((i) => i.uid === slot.chosenUid)
                  : null;
                const chosenEpi = chosenItem ? epiById.get(chosenItem.epi_id) : null;
                const matches = resolveKitVariedMatches(slot, state.epis || [], epiCats);

                return `
                  <div class="kit-variado-slot ${
                    chosenItem ? 'kit-variado-slot--done' : 'kit-variado-slot--pending'
                  }">
                    <div class="kit-variado-slot__top">
                      <div class="kit-variado-slot__info">
                        <strong>${escapeHtml(labelText)}</strong>
                        <span class="mono cell-secondary">Qtd. sugerida: ${escapeHtml(
                          formatNumber(slot.quantidade)
                        )}</span>
                      </div>
                      ${
                        chosenItem && chosenEpi
                          ? `
                        <div class="kit-variado-slot__chosen">
                          <span class="status-pill status-pill--ok">${escapeHtml(
                            chosenEpi.nome
                          )}${chosenEpi.tamanho ? ` (${escapeHtml(chosenEpi.tamanho)})` : ''}</span>
                          <button type="button" class="btn btn--ghost btn--sm" data-change-varied="${escapeHtml(
                            slot.slotId
                          )}">
                            Trocar
                          </button>
                        </div>
                      `
                          : ''
                      }
                    </div>
                    ${
                      !chosenItem
                        ? matches.length > 0
                          ? `
                        <div class="kit-variado-slot__options">
                          ${matches
                            .map((epi) => {
                              const rem = getRemainingAvailableForEpi(epi.id);
                              const disabled = rem < slot.quantidade;
                              return `
                                <button
                                  type="button"
                                  class="kit-variado-option ${
                                    disabled ? 'kit-variado-option--disabled' : ''
                                  }"
                                  data-pick-varied-slot="${escapeHtml(slot.slotId)}"
                                  data-pick-varied-epi="${escapeHtml(epi.id)}"
                                  ${disabled ? 'disabled' : ''}
                                  title="${escapeHtml(epi.nome)}${
                                epi.marca ? ` • ${epi.marca}` : ''
                              } — Disponível: ${formatNumber(rem)} ${epi.unidade || 'un'}"
                                >
                                  <span class="kit-variado-option__name">${escapeHtml(epi.nome)}${
                                epi.tamanho ? ` <strong>(${escapeHtml(epi.tamanho)})</strong>` : ''
                              }</span>
                                  <span class="mono kit-variado-option__stock">${escapeHtml(
                                    formatNumber(rem)
                                  )} ${escapeHtml(epi.unidade || 'un')}</span>
                                </button>
                              `;
                            })
                            .join('')}
                        </div>
                      `
                          : `
                        <div class="cell-secondary" style="font-size: 0.78rem;">
                          Nenhum EPI encontrado nesta categoria/subcategoria no Catálogo.
                        </div>
                      `
                        : ''
                    }
                  </div>
                `;
              })
              .join('')}
          </div>
        `;

        kitVariadosBox.querySelectorAll('[data-pick-varied-slot]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const slot = variedSlotsState.find((s) => s.slotId === btn.dataset.pickVariedSlot);
            const epiId = btn.dataset.pickVariedEpi;
            if (!slot || !epiId) return;
            const fullEpi =
              epiById.get(epiId) || (state.epis || []).find((e) => e.id === epiId);
            if (!fullEpi) return;
            if (!epiById.has(fullEpi.id)) epiById.set(fullEpi.id, fullEpi);

            const rem = getRemainingAvailableForEpi(fullEpi.id);
            if (rem < slot.quantidade) {
              setAddbarHint(
                `Saldo insuficiente para "${fullEpi.nome}" (${formatNumber(rem)} disponível).`,
                true
              );
              return;
            }

            itemSeq += 1;
            const newUid = String(itemSeq);
            itemsState.push({
              uid: newUid,
              epi_id: fullEpi.id,
              quantidade: Number(slot.quantidade) || 1,
              observacao: '',
              foto_url: null,
              pendingFile: null,
              pendingPreviewUrl: null,
              saveAsCatalogFoto: false,
            });
            slot.chosenUid = newUid;
            slot.chosenEpiId = fullEpi.id;
            activeItemUid = newUid;
            setAddbarHint('');
            feedback.className = 'form-feedback saida-pdv-feedback';
            feedback.textContent = '';
            renderItemsAndInspector();
          });
        });

        kitVariadosBox.querySelectorAll('[data-change-varied]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const slot = variedSlotsState.find((s) => s.slotId === btn.dataset.changeVaried);
            if (!slot) return;
            if (slot.chosenUid) {
              const idx = itemsState.findIndex((i) => i.uid === slot.chosenUid);
              if (idx !== -1) {
                const removed = itemsState[idx];
                if (removed.pendingPreviewUrl) URL.revokeObjectURL(removed.pendingPreviewUrl);
                itemsState.splice(idx, 1);
                if (activeItemUid === slot.chosenUid) {
                  activeItemUid = itemsState.length > 0 ? itemsState[0].uid : null;
                }
              }
            }
            slot.chosenUid = null;
            slot.chosenEpiId = null;
            renderItemsAndInspector();
          });
        });
      };

      // ---- LISTA LIMPA DE EPIS ----

      const renderItemsAndInspector = () => {
        renderVariedSlots();
        const total = itemsState.length;
        countEl.textContent = total === 1 ? '1 EPI' : `${total} EPIs`;
        if (!submitBtn.dataset.submitting) {
          if (isEdit) {
            submitLabelEl.textContent =
              total === 0 ? 'Salvar Alterações' : `Salvar Saída (${total})`;
          } else {
            submitLabelEl.textContent =
              total === 0 ? 'Finalizar Saída' : `Finalizar Saída (${total})`;
          }
        }

        if (total === 0) {
          activeItemUid = null;
          listEl.innerHTML = `
            <div class="saida-clean-empty">
              <p>Nenhum EPI adicionado ainda.</p>
              <span>${
                variedSlotsState.length > 0
                  ? 'Selecione acima o tamanho/modelo dos itens variados do kit ou digite um EPI na barra de busca.'
                  : 'Digite o nome, CA, código interno ou código de barras acima e pressione <strong>Enter</strong>.'
              }</span>
            </div>
          `;
          renderInspector();
          return;
        }

        if (!itemsState.some((i) => i.uid === activeItemUid)) {
          activeItemUid = itemsState[itemsState.length - 1].uid;
        }

        listEl.innerHTML = itemsState
          .map((item, idx) => {
            const epi = epiById.get(item.epi_id) || {};
            const isActive = item.uid === activeItemUid;
            const isEditingQty = item.uid === editingQtyUid;
            const unit = epi.unidade || 'un';
            return `
              <div
                class="saida-clean-row ${isActive ? 'saida-clean-row--active' : ''}"
                data-item-uid="${escapeHtml(item.uid)}"
              >
                <div class="saida-clean-row__name">
                  <span class="saida-clean-row__num mono">${idx + 1}</span>
                  <span class="cell-primary name-with-badge">
                    <span>${escapeHtml(epi.nome || 'EPI removido')}${
              epi.tamanho ? ` (${escapeHtml(epi.tamanho)})` : ''
            }</span>
                    ${renderMarcaInline(epi.marca)}
                  </span>
                </div>

                <div class="saida-clean-row__right">
                  ${
                    isEditingQty
                      ? `
                    <input
                      type="number"
                      class="input mono saida-clean-row__qty-edit"
                      data-qty-edit-uid="${escapeHtml(item.uid)}"
                      step="any"
                      min="0.01"
                      value="${escapeHtml(String(item.quantidade))}"
                      data-custom-enter="1"
                    />
                  `
                      : `
                    <button
                      type="button"
                      class="saida-clean-row__qty mono"
                      data-start-qty-edit="${escapeHtml(item.uid)}"
                      title="Clique para alterar a quantidade"
                    >
                      ${escapeHtml(formatNumber(item.quantidade))} ${escapeHtml(unit)}
                    </button>
                  `
                  }
                  <button
                    type="button"
                    class="icon-btn icon-btn--danger saida-clean-row__remove"
                    data-remove-uid="${escapeHtml(item.uid)}"
                    title="Remover EPI"
                    aria-label="Remover EPI"
                  >
                    ${ICONS.close}
                  </button>
                </div>
              </div>
            `;
          })
          .join('');

        listEl.querySelectorAll('.saida-clean-row').forEach((row) => {
          row.addEventListener('click', (e) => {
            if (e.target.closest('[data-remove-uid]') || e.target.closest('[data-qty-edit-uid]')) {
              return;
            }
            activeItemUid = row.dataset.itemUid;
            renderItemsAndInspector();
          });
        });

        listEl.querySelectorAll('[data-start-qty-edit]').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const uid = btn.dataset.startQtyEdit;
            activeItemUid = uid;
            editingQtyUid = uid;
            renderItemsAndInspector();
            const editInput = listEl.querySelector(`[data-qty-edit-uid="${uid}"]`);
            if (editInput) {
              editInput.focus();
              editInput.select();
            }
          });
        });

        listEl.querySelectorAll('[data-qty-edit-uid]').forEach((input) => {
          const commitInlineQty = () => {
            const uid = input.dataset.qtyEditUid;
            const item = itemsState.find((i) => i.uid === uid);
            const nextVal = Number(input.value);
            if (item && Number.isFinite(nextVal) && nextVal > 0) {
              const maxRem = getRemainingAvailableForEpi(item.epi_id, item.uid);
              if (nextVal <= maxRem) {
                item.quantidade = Number(nextVal.toFixed(2));
                setAddbarHint('');
              } else {
                const epi = epiById.get(item.epi_id);
                setAddbarHint(
                  `Máximo disponível para "${(epi && epi.nome) || 'EPI'}": ${formatNumber(
                    maxRem
                  )} ${(epi && epi.unidade) || 'un'}.`,
                  true
                );
              }
            }
            editingQtyUid = null;
            renderItemsAndInspector();
          };
          input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitInlineQty();
              focusItemSearch(false);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              editingQtyUid = null;
              renderItemsAndInspector();
              focusItemSearch(false);
            }
          });
          input.addEventListener('blur', commitInlineQty);
        });

        listEl.querySelectorAll('[data-remove-uid]').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const uid = btn.dataset.removeUid;
            const idx = itemsState.findIndex((i) => i.uid === uid);
            if (idx === -1) return;
            const removed = itemsState[idx];
            if (removed.pendingPreviewUrl) URL.revokeObjectURL(removed.pendingPreviewUrl);
            itemsState.splice(idx, 1);
            variedSlotsState.forEach((slot) => {
              if (slot.chosenUid === uid) {
                slot.chosenUid = null;
                slot.chosenEpiId = null;
              }
            });
            if (editingQtyUid === uid) editingQtyUid = null;
            if (activeItemUid === uid) {
              activeItemUid = itemsState[idx]
                ? itemsState[idx].uid
                : itemsState[idx - 1]
                ? itemsState[idx - 1].uid
                : null;
            }
            renderItemsAndInspector();
          });
        });

        renderInspector();
      };

      // ---- INSPECTOR EVENTS ----

      inspItemObs.addEventListener('input', () => {
        const activeItem = itemsState.find((i) => i.uid === activeItemUid);
        if (activeItem) activeItem.observacao = inspItemObs.value;
      });

      inspPhotoInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        const activeItem = itemsState.find((i) => i.uid === activeItemUid);
        if (!file || !activeItem) return;
        if (activeItem.pendingPreviewUrl) URL.revokeObjectURL(activeItem.pendingPreviewUrl);
        activeItem.pendingFile = file;
        activeItem.pendingPreviewUrl = URL.createObjectURL(file);
        const epi = epiById.get(activeItem.epi_id);
        activeItem.saveAsCatalogFoto = Boolean(epi && !epi.foto_url);
        inspPhotoInput.value = '';
        renderInspector();
      });

      inspPhotoRemove.addEventListener('click', () => {
        const activeItem = itemsState.find((i) => i.uid === activeItemUid);
        if (!activeItem) return;
        if (activeItem.pendingPreviewUrl) URL.revokeObjectURL(activeItem.pendingPreviewUrl);
        activeItem.pendingFile = null;
        activeItem.pendingPreviewUrl = null;
        activeItem.foto_url = null;
        activeItem.saveAsCatalogFoto = false;
        renderInspector();
      });

      inspSaveCatalog.addEventListener('change', () => {
        const activeItem = itemsState.find((i) => i.uid === activeItemUid);
        if (activeItem) activeItem.saveAsCatalogFoto = inspSaveCatalog.checked;
      });

      // ---- FINALIZAR SAÍDA DE EPI ----

      const handleSubmitSaidaEpi = async () => {
        if (submitBtn.dataset.submitting) return;
        feedback.className = 'form-feedback saida-pdv-feedback';
        feedback.textContent = '';

        if (selectedEpi && Number(qtyInput.value) > 0) {
          const prevLen = itemsState.length;
          commitCurrentItem();
          if (itemsState.length === prevLen) return;
        }

        const pendingVaried = variedSlotsState.filter((s) => !s.chosenUid);
        if (pendingVaried.length > 0) {
          const firstLabels = getKitVariedLabels(pendingVaried[0], epiCats);
          const firstLabel = firstLabels.subName
            ? `${firstLabels.catName} › ${firstLabels.subName}`
            : firstLabels.catName;
          feedback.className = 'form-feedback form-feedback--error saida-pdv-feedback';
          feedback.textContent = `Selecione o tamanho/modelo do item variado "${firstLabel}" do kit antes de finalizar.`;
          if (kitVariadosBox) kitVariadosBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          return;
        }

        if (itemsState.length === 0) {
          feedback.className = 'form-feedback form-feedback--error saida-pdv-feedback';
          feedback.textContent = 'Adicione pelo menos um EPI na nota antes de finalizar.';
          focusItemSearch(false);
          return;
        }

        if (!selectedFuncionarioId) {
          feedback.className = 'form-feedback form-feedback--error saida-pdv-feedback';
          feedback.textContent = 'Selecione o colaborador responsável pela retirada (F5).';
          openColabOverlay();
          return;
        }

        const totals = new Map();
        for (let i = 0; i < itemsState.length; i += 1) {
          const item = itemsState[i];
          if (!item.epi_id || !Number.isFinite(item.quantidade) || item.quantidade <= 0) {
            feedback.className = 'form-feedback form-feedback--error saida-pdv-feedback';
            feedback.textContent = `Verifique a quantidade do item #${i + 1}.`;
            return;
          }
          totals.set(item.epi_id, (totals.get(item.epi_id) || 0) + item.quantidade);
        }

        for (const [epiId, totalQty] of totals.entries()) {
          const epi = epiById.get(epiId);
          const maxAvail = getMax(epiId);
          if (epi && totalQty > maxAvail) {
            feedback.className = 'form-feedback form-feedback--error saida-pdv-feedback';
            feedback.textContent = `Estoque insuficiente para "${epi.nome}". Solicitado: ${formatNumber(
              totalQty
            )} ${epi.unidade}, máximo disponível: ${formatNumber(maxAvail)} ${epi.unidade}.`;
            return;
          }
        }

        const rawDataSaida = dataInput ? dataInput.value : initialDateValue;
        const data_saida =
          rawDataSaida === initialDateValue
            ? isEdit
              ? existingNota.data_saida
              : new Date().toISOString()
            : rawDataSaida;

        submitBtn.disabled = true;
        submitBtn.dataset.submitting = '1';
        const hasPendingPhotos = itemsState.some((i) => Boolean(i.pendingFile));
        submitLabelEl.textContent = hasPendingPhotos ? 'Enviando fotos...' : 'Salvando...';

        try {
          const itens = [];
          for (let i = 0; i < itemsState.length; i += 1) {
            const item = itemsState[i];
            let finalFotoUrl = item.foto_url;
            if (item.pendingFile) {
              finalFotoUrl = await uploadNotaFoto(
                `${item.epi_id}_${i + 1}`,
                item.pendingFile,
                'item-epi'
              );
              if (item.saveAsCatalogFoto && finalFotoUrl) {
                await updateCatalogFoto('epis', item.epi_id, finalFotoUrl);
              }
            }
            itens.push({
              epi_id: item.epi_id,
              quantidade: item.quantidade,
              observacao: item.observacao || null,
              foto_url: finalFotoUrl,
            });
          }

          submitLabelEl.textContent = 'Salvando...';
          if (isEdit) {
            await atualizarNotaSaidaEpi(existingNota.id, {
              funcionario_id: selectedFuncionarioId,
              itens,
              observacao: notaObservacao || null,
              data_saida,
            });
            showToast('Saída de EPI atualizada!', 'success');
          } else {
            await criarNotaSaidaEpi({
              funcionario_id: selectedFuncionarioId,
              itens,
              kit_id: chosenKitId,
              kit_nome: chosenKitNome,
              observacao: notaObservacao || null,
              data_saida,
            });
            state.epiSubTab = 'saidas';
            showToast('Saída de EPI registrada e estoque atualizado!', 'success');
          }
          revokeAllPreviews();
          closeModal();
          await ctx.onRefresh(true);
        } catch (err) {
          feedback.className = 'form-feedback form-feedback--error saida-pdv-feedback';
          feedback.textContent = err.message || 'Erro ao registrar saída de EPI.';
          submitBtn.disabled = false;
          delete submitBtn.dataset.submitting;
          renderItemsAndInspector();
        }
      };

      form.addEventListener('submit', (e) => {
        e.preventDefault();
        handleSubmitSaidaEpi();
      });

      voltarBtn.addEventListener('click', () => {
        revokeAllPreviews();
        closeModal();
      });

      // ---- ATALHOS DE TECLADO ----

      const handleSaidaEpiKeydown = (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          e.stopImmediatePropagation();
          setConfigMenuOpen(false);
          if (!obsOverlay.hidden) closeObsOverlay(true, false);
          if (!colabOverlay.hidden) closeColabOverlay(false);
          if (kitOverlay && !kitOverlay.hidden) closeKitOverlay(false);
          focusItemSearch(true);
          return;
        }

        if (e.ctrlKey || e.altKey || e.metaKey) return;

        if (e.key === 'F5') {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (colabOverlay.hidden) openColabOverlay();
          else closeColabOverlay(true);
          return;
        }

        if (e.key === 'F4') {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (obsOverlay.hidden) openObsOverlay();
          else closeObsOverlay(true, true);
          return;
        }

        if (e.key === 'F6' && kitOverlay) {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (kitOverlay.hidden) openKitOverlay();
          else closeKitOverlay(true);
          return;
        }

        if (e.key === 'F2') {
          e.preventDefault();
          e.stopImmediatePropagation();
          setConfigMenuOpen(false);
          if (!obsOverlay.hidden) closeObsOverlay(true, false);
          if (!colabOverlay.hidden) closeColabOverlay(false);
          if (kitOverlay && !kitOverlay.hidden) closeKitOverlay(false);
          handleSubmitSaidaEpi();
          return;
        }

        if (e.key === 'Escape') {
          if (!configMenu.hidden) {
            e.preventDefault();
            e.stopImmediatePropagation();
            setConfigMenuOpen(false);
            return;
          }
          if (!colabOverlay.hidden) {
            e.preventDefault();
            e.stopImmediatePropagation();
            closeColabOverlay(true);
            return;
          }
          if (!obsOverlay.hidden) {
            e.preventDefault();
            e.stopImmediatePropagation();
            closeObsOverlay(true, true);
            return;
          }
          if (kitOverlay && !kitOverlay.hidden) {
            e.preventDefault();
            e.stopImmediatePropagation();
            closeKitOverlay(true);
            return;
          }
          if (acOpen) {
            e.preventDefault();
            e.stopImmediatePropagation();
            closeAutocomplete();
            return;
          }
        }
      };

      document.addEventListener('keydown', handleSaidaEpiKeydown, true);

      renderTopNavState();
      renderItemsAndInspector();

      let initialFocusTimer = null;
      if (preselectedEpiId && epiById.has(preselectedEpiId)) {
        chooseEpiForQty(epiById.get(preselectedEpiId));
      } else {
        focusItemSearch(false);
        initialFocusTimer = setTimeout(() => {
          if (
            document.body.contains(searchInput) &&
            colabOverlay.hidden &&
            obsOverlay.hidden &&
            (!kitOverlay || kitOverlay.hidden) &&
            document.activeElement !== searchInput &&
            !modal.contains(document.activeElement)
          ) {
            searchInput.focus();
          }
        }, 80);
      }

      return () => {
        if (initialFocusTimer) clearTimeout(initialFocusTimer);
        document.removeEventListener('keydown', handleSaidaEpiKeydown, true);
        revokeAllPreviews();
      };
    },
  });
}

function renderReadonlyEpiInspectorHtml(item, idx, catalogEpi = null) {
  const epi = { ...(catalogEpi || {}), ...((item && item.epi) || {}) };
  const itemFoto = item && item.foto_url ? item.foto_url : null;
  const catalogFoto = epi && epi.foto_url ? epi.foto_url : null;
  const displayPhoto = itemFoto || catalogFoto;
  const chips = [
    epi.codigo ? `Código: ${epi.codigo}` : null,
    epi.tamanho ? `Tam.: ${epi.tamanho}` : null,
    epi.localizacao ? `Local: ${epi.localizacao}` : null,
    item && item.quantidade !== undefined
      ? `Saída: ${formatNumber(item.quantidade)} ${epi.unidade || 'un'}`
      : null,
  ].filter(Boolean);

  return `
    <div class="material-inspector__head">
      <div>
        <span class="material-inspector__eyebrow">Item #${idx + 1} da Nota</span>
        <h3 class="material-inspector__title">
          <span class="name-with-badge">
            <span>${escapeHtml(epi.nome || 'EPI')}</span>
            ${renderMarcaInline(epi.marca)}
          </span>
        </h3>
      </div>
      ${epi.ca ? `<span class="tag">${escapeHtml(epi.ca)}</span>` : ''}
    </div>
    ${
      chips.length > 0
        ? `<div class="material-inspector__meta">${chips
            .map((c) => `<span class="material-inspector__chip">${escapeHtml(c)}</span>`)
            .join('')}</div>`
        : ''
    }
    <div class="material-inspector__section">
      <div class="material-inspector__section-head">
        <span class="field__label">Foto do EPI</span>
        ${
          displayPhoto
            ? `<span class="status-pill ${
                itemFoto ? 'status-pill--ok' : 'status-pill--info'
              }">${itemFoto ? 'Foto deste item' : 'Foto do catálogo'}</span>`
            : ''
        }
      </div>
      <div class="material-inspector__photo-stage">
        ${
          displayPhoto
            ? `
          <a href="${escapeHtml(displayPhoto)}" target="_blank" rel="noopener" class="material-inspector__photo-link">
            <img src="${escapeHtml(displayPhoto)}" alt="Foto do EPI" class="material-inspector__photo-img" />
          </a>
        `
            : `
          <div class="material-inspector__photo-empty">
            <span class="material-inspector__photo-icon">${ICONS.camera}</span>
            <strong>Sem foto registrada</strong>
            <span>Clique em "Editar" para anexar uma foto deste EPI.</span>
          </div>
        `
        }
      </div>
    </div>
    <div class="material-inspector__section">
      <span class="field__label">Observações quanto ao EPI</span>
      ${
        item && item.observacao
          ? `<div class="material-inspector__obs-box"><p>${escapeHtml(item.observacao)}</p></div>`
          : `<div class="material-inspector__obs-empty">Nenhuma observação específica registrada para este EPI nesta nota.</div>`
      }
    </div>
    ${
      epi.observacao
        ? `
      <div class="material-inspector__catalog-obs">
        <span class="receipt__meta-label">Observação do cadastro do EPI</span>
        <p>${escapeHtml(epi.observacao)}</p>
      </div>
    `
        : ''
    }
  `;
}

function openNotaEpiModal(nota, ctx) {
  const func = nota.funcionario || {};
  const autor = nota.registrado_por_profile || {};
  const itens = nota.itens || [];
  const epiById = new Map(((ctx && ctx.state && ctx.state.epis) || []).map((e) => [e.id, e]));

  openModal({
    title: `Nota ${formatEpiNotaNumero(nota.numero)}`,
    subtitle: `Emitida em ${formatDateTime(nota.data_saida)} • Clique em um EPI à esquerda para ver foto e observações à direita.`,
    size: 'full',
    bodyHtml: `
      <div class="nota-split-form">
        <div class="nota-split-layout">
          <div class="nota-split__left">
            <div class="receipt" id="printable-receipt">
              <div class="receipt__head">
                <div>
                  <div class="receipt__brand">SEGURANÇA DO TRABALHO • FICHA DE ENTREGA DE EPI</div>
                  <div class="receipt__number mono">${escapeHtml(
                    formatEpiNotaNumero(nota.numero)
                  )}</div>
                </div>
                ${
                  nota.kit_nome
                    ? `<span class="tag">Kit: ${escapeHtml(nota.kit_nome)}</span>`
                    : `<span class="status-pill status-pill--ok">Confirmada</span>`
                }
              </div>

              <div class="receipt__meta-grid">
                <div class="receipt__meta-box">
                  <span class="receipt__meta-label">Colaborador</span>
                  <strong>${escapeHtml(func.nome || '—')}</strong>
                  <span class="cell-secondary">${escapeHtml(
                    [func.matricula, func.cargo, func.setor].filter(Boolean).join(' • ') || '—'
                  )}</span>
                </div>
                <div class="receipt__meta-box">
                  <span class="receipt__meta-label">Data / Responsável</span>
                  <strong class="mono">${escapeHtml(formatDateTime(nota.data_saida))}</strong>
                  <span class="cell-secondary">Registrado por: ${escapeHtml(
                    autor.nome || '—'
                  )}</span>
                </div>
              </div>

              <div class="receipt__divider"></div>

              <div class="receipt__table-wrap">
                <table class="receipt__table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>CA</th>
                      <th>EPI</th>
                      <th class="text-right">Quantidade</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${itens
                      .map((item, idx) => {
                        const catEpi = epiById.get(item.epi_id) || null;
                        const epi = { ...(catEpi || {}), ...(item.epi || {}) };
                        const hasPhoto = Boolean(item.foto_url || epi.foto_url);
                        const hasObs = Boolean(item.observacao);
                        return `
                          <tr
                            class="receipt__row--clickable ${
                              idx === 0 ? 'receipt__row--active' : ''
                            }"
                            data-epi-receipt-idx="${idx}"
                          >
                            <td class="mono cell-secondary">${String(idx + 1).padStart(2, '0')}</td>
                            <td class="mono cell-secondary">${escapeHtml(epi.ca || '—')}</td>
                            <td>
                              <div class="cell-primary name-with-badge">
                                <span>${escapeHtml(epi.nome || 'EPI')}${
                          epi.tamanho ? ` (${escapeHtml(epi.tamanho)})` : ''
                        }</span>
                                ${renderMarcaInline(epi.marca)}
                              </div>
                              ${
                                hasPhoto || hasObs
                                  ? `<div class="receipt__item-badges">
                                      ${
                                        hasPhoto
                                          ? '<span class="item-mini-badge item-mini-badge--photo">Foto</span>'
                                          : ''
                                      }
                                      ${
                                        hasObs
                                          ? '<span class="item-mini-badge item-mini-badge--obs">Obs.</span>'
                                          : ''
                                      }
                                    </div>`
                                  : ''
                              }
                            </td>
                            <td class="mono text-right text-nowrap">
                              <strong>${escapeHtml(formatNumber(item.quantidade))}</strong>
                              <span class="unit-label">${escapeHtml(epi.unidade || 'un')}</span>
                            </td>
                          </tr>
                        `;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>

              ${
                nota.observacao
                  ? `
                <div class="receipt__obs">
                  <span class="receipt__meta-label">Observação Geral</span>
                  <p>${escapeHtml(nota.observacao)}</p>
                </div>
              `
                  : ''
              }
            </div>
          </div>

          <aside class="nota-split__right" aria-label="Foto e observações do EPI selecionado">
            <div class="material-inspector" id="epi-nota-inspector">
              ${
                itens.length > 0
                  ? renderReadonlyEpiInspectorHtml(itens[0], 0, epiById.get(itens[0].epi_id))
                  : '<div class="material-inspector__obs-empty">Sem EPIs nesta nota.</div>'
              }
              ${
                nota.foto_assinatura_url
                  ? `
                <div class="material-inspector__section">
                  <span class="field__label">Foto da Nota Assinada</span>
                  <a href="${escapeHtml(
                    nota.foto_assinatura_url
                  )}" target="_blank" rel="noopener" class="material-inspector__photo-link">
                    <img src="${escapeHtml(
                      nota.foto_assinatura_url
                    )}" alt="Foto da nota de EPI assinada" class="receipt__photo-img" />
                  </a>
                </div>
              `
                  : ''
              }
            </div>
          </aside>
        </div>

        <div class="modal__footer modal__footer--split nota-split__footer">
          <div class="row-actions">
            <button type="button" class="btn btn--secondary btn--sm" id="epi-nota-photo">
              <span class="btn__icon">${ICONS.camera}</span>
              <span>${nota.foto_assinatura_url ? 'Trocar Foto' : 'Anexar Foto'}</span>
            </button>
            <button type="button" class="btn btn--secondary btn--sm" id="epi-nota-edit">
              <span class="btn__icon">${ICONS.edit}</span>
              <span>Editar</span>
            </button>
            <button type="button" class="btn btn--danger btn--sm" id="epi-nota-del">
              <span class="btn__icon">${ICONS.trash}</span>
              <span>Apagar</span>
            </button>
          </div>
          <div class="row-actions">
            <button type="button" class="btn btn--secondary btn--sm" id="epi-nota-print">
              <span class="btn__icon">${ICONS.printer}</span>
              <span class="hide-sm">Imprimir</span>
            </button>
            <button type="button" class="btn btn--primary btn--sm" id="epi-nota-close">Fechar</button>
          </div>
        </div>
      </div>
    `,
    onMount(modal) {
      const inspectorEl = modal.querySelector('#epi-nota-inspector');
      const signedPhotoHtml = nota.foto_assinatura_url
        ? `
          <div class="material-inspector__section">
            <span class="field__label">Foto da Nota Assinada</span>
            <a href="${escapeHtml(
              nota.foto_assinatura_url
            )}" target="_blank" rel="noopener" class="material-inspector__photo-link">
              <img src="${escapeHtml(
                nota.foto_assinatura_url
              )}" alt="Foto da nota de EPI assinada" class="receipt__photo-img" />
            </a>
          </div>
        `
        : '';

      const clickableRows = Array.from(modal.querySelectorAll('[data-epi-receipt-idx]'));
      clickableRows.forEach((tr) => {
        tr.addEventListener('click', () => {
          const idx = Number(tr.dataset.epiReceiptIdx);
          const item = itens[idx];
          if (!item || !inspectorEl) return;
          clickableRows.forEach((r) => r.classList.toggle('receipt__row--active', r === tr));
          inspectorEl.innerHTML =
            renderReadonlyEpiInspectorHtml(item, idx, epiById.get(item.epi_id)) +
            signedPhotoHtml;
        });
      });

      modal.querySelector('#epi-nota-close').addEventListener('click', () => closeModal());
      modal.querySelector('#epi-nota-print').addEventListener('click', () => window.print());
      modal
        .querySelector('#epi-nota-photo')
        .addEventListener('click', () => openEpiFotoAssinaturaModal(nota, ctx));
      modal
        .querySelector('#epi-nota-edit')
        .addEventListener('click', () => openSaidaEpiFormModal({ existingNota: nota }, ctx));
      modal
        .querySelector('#epi-nota-del')
        .addEventListener('click', () => handleDeleteNotaEpi(nota, ctx));
    },
  });
}

function openEpiFotoAssinaturaModal(nota, ctx) {
  openModal({
    title: `Foto — ${formatEpiNotaNumero(nota.numero)}`,
    size: 'sm',
    bodyHtml: `
      <form id="epi-foto-form" class="form-stack">
        ${
          nota.foto_assinatura_url
            ? `<img src="${escapeHtml(nota.foto_assinatura_url)}" alt="Foto atual" class="receipt__photo-img" />`
            : ''
        }
        <div class="field">
          <label for="epi-foto-input" class="field__label">Escolher foto da galeria</label>
          <input type="file" id="epi-foto-input" class="input input--file" accept="image/*" required />
        </div>
        <div id="epi-foto-fb" class="form-feedback"></div>
        <div class="modal__footer">
          <button type="button" class="btn btn--secondary" id="epi-foto-cancel">Cancelar</button>
          <button type="submit" class="btn btn--primary" id="epi-foto-save">Salvar Foto</button>
        </div>
      </form>
    `,
    onMount(modal) {
      modal.querySelector('#epi-foto-cancel').addEventListener('click', () => closeModal());
      modal.querySelector('#epi-foto-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const file = modal.querySelector('#epi-foto-input').files[0];
        const fb = modal.querySelector('#epi-foto-fb');
        const btn = modal.querySelector('#epi-foto-save');
        if (!file) return;
        btn.disabled = true;
        btn.textContent = 'Enviando...';
        try {
          const url = await uploadNotaFoto(nota.id, file, 'epi');
          await atualizarAssinaturaNota(
            nota.id,
            { assinada: true, foto_assinatura_url: url },
            'epi_saidas'
          );
          closeModal();
          showToast('Foto anexada à nota de EPI!', 'success');
          await ctx.onRefresh(true);
        } catch (err) {
          fb.className = 'form-feedback form-feedback--error';
          fb.textContent = err.message || 'Erro ao enviar foto.';
          btn.disabled = false;
          btn.textContent = 'Salvar Foto';
        }
      });
    },
  });
}

function handleDeleteNotaEpi(nota, ctx) {
  openModal({
    title: `Apagar ${formatEpiNotaNumero(nota.numero)}?`,
    size: 'sm',
    bodyHtml: `
      <p class="confirm-text">Ao apagar esta nota de EPI, todos os itens dela serão devolvidos ao estoque do Catálogo de EPIs.</p>
      <div class="modal__footer">
        <button type="button" class="btn btn--secondary" id="ed-cancel">Cancelar</button>
        <button type="button" class="btn btn--danger" id="ed-confirm">Sim, Apagar e Estornar</button>
      </div>
    `,
    onMount(modal) {
      modal.querySelector('#ed-cancel').addEventListener('click', () => closeModal());
      modal.querySelector('#ed-confirm').addEventListener('click', async () => {
        const btn = modal.querySelector('#ed-confirm');
        btn.disabled = true;
        btn.textContent = 'Estornando...';
        try {
          await apagarNotaSaidaEpi(nota.id);
          ctx.state.expandedEpiNotaIds.delete(nota.id);
          closeModal();
          showToast('Nota de EPI apagada e itens estornados!', 'success');
          await ctx.onRefresh(true);
        } catch (err) {
          closeModal();
          showToast(err.message || 'Erro ao apagar nota de EPI.', 'error');
        }
      });
    },
  });
}
