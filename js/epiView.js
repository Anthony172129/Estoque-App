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
} from './ui.js';

const EPI_TABS = ['catalogo', 'kits', 'saidas', 'gastos'];

export function handleEpiShortcut(key, ctx) {
  const activeTab = (ctx && ctx.state && ctx.state.epiSubTab) || 'catalogo';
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
    openEntradaEpiModal('', ctx);
    return true;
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
  const { state, onRefresh } = ctx;
  const activeTab = state.epiSubTab || 'catalogo'; // 'catalogo' | 'kits' | 'saidas' | 'gastos'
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
        <kbd class="kbd-hint hide-sm">F3</kbd>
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

    container.querySelectorAll('[data-epi-entrada]').forEach((btn) => {
      btn.addEventListener('click', () =>
        openEntradaEpiModal(btn.dataset.epiEntrada, ctx)
      );
    });
    container.querySelectorAll('[data-epi-saida]').forEach((btn) => {
      btn.addEventListener('click', () =>
        openSaidaEpiFormModal({ preselectedEpiId: btn.dataset.epiSaida }, ctx)
      );
    });
    container.querySelectorAll('[data-epi-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const epi = (state.epis || []).find((e) => e.id === btn.dataset.epiEdit);
        if (epi) openEpiModal(epi, ctx);
      });
    });
    container.querySelectorAll('[data-epi-delete]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const epi = (state.epis || []).find((e) => e.id === btn.dataset.epiDelete);
        if (epi) handleDeleteEpi(epi, ctx);
      });
    });

    // 2 cliques na linha do EPI abre o modo de edição
    container.querySelectorAll('tr[data-epi-row]').forEach((row) => {
      bindDoubleClickEdit(row, () => {
        const epi = (state.epis || []).find((e) => e.id === row.dataset.epiRow);
        if (epi) openEpiModal(epi, ctx);
      });
    });
  } else if (activeTab === 'kits') {
    document
      .getElementById('btn-novo-kit')
      .addEventListener('click', () => openEpiKitModal(null, ctx));

    container.querySelectorAll('[data-kit-use]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kit = (state.epiKits || []).find((k) => k.id === btn.dataset.kitUse);
        if (kit) openSaidaEpiFormModal({ preselectedKit: kit }, ctx);
      });
    });
    container.querySelectorAll('[data-kit-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kit = (state.epiKits || []).find((k) => k.id === btn.dataset.kitEdit);
        if (kit) openEpiKitModal(kit, ctx);
      });
    });
    container.querySelectorAll('[data-kit-delete]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kit = (state.epiKits || []).find((k) => k.id === btn.dataset.kitDelete);
        if (kit) handleDeleteEpiKit(kit, ctx);
      });
    });

    // 2 cliques no card do Kit abre a edição
    container.querySelectorAll('[data-kit-card]').forEach((card) => {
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

    container.querySelectorAll('[data-toggle-epi-nota]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.toggleEpiNota;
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

    container.querySelectorAll('[data-edit-epi-nota]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nota = (state.epiSaidas || []).find(
          (n) => n.id === btn.dataset.editEpiNota
        );
        if (nota) openSaidaEpiFormModal({ existingNota: nota }, ctx);
      });
    });

    container.querySelectorAll('[data-delete-epi-nota]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nota = (state.epiSaidas || []).find(
          (n) => n.id === btn.dataset.deleteEpiNota
        );
        if (nota) handleDeleteNotaEpi(nota, ctx);
      });
    });

    container.querySelectorAll('[data-photo-epi-nota]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nota = (state.epiSaidas || []).find(
          (n) => n.id === btn.dataset.photoEpiNota
        );
        if (nota) openEpiFotoAssinaturaModal(nota, ctx);
      });
    });

    // 2 cliques no cabeçalho da nota de saída de EPI abre edição
    container.querySelectorAll('[data-epi-nota-card]').forEach((card) => {
      const header = card.querySelector('.nota-card__header');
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
  const query = (state.filters.epiSearch || '').trim().toLowerCase();
  const statusFilter = state.filters.epiStatus || 'all';
  const filtered = (state.epis || []).filter((e) => {
    const qty = Number(e.quantidade_atual) || 0;
    const min = Number(e.estoque_minimo) || 0;
    if (statusFilter === 'low' && !(qty > 0 && min > 0 && qty <= min)) return false;
    if (statusFilter === 'zero' && qty > 0) return false;
    if (statusFilter === 'alert' && !(qty <= 0 || (min > 0 && qty <= min))) return false;
    if (!query) return true;
    return `${e.codigo || ''} ${e.ca || ''} ${e.nome} ${e.marca || ''} ${e.tamanho || ''} ${
      e.localizacao || ''
    }`
      .toLowerCase()
      .includes(query);
  });

  return `
    <div class="panel">
      <div class="panel-actions-bar">
        <button type="button" class="btn btn--secondary" id="btn-novo-epi">
          <span class="btn__icon">${ICONS.plus}</span>
          <span>Novo EPI</span>
          <kbd class="kbd-hint hide-sm">F2</kbd>
        </button>
        <button type="button" class="btn btn--success" id="btn-entrada-epi">
          <span class="btn__icon">${ICONS.arrowDownLeft}</span>
          <span>Registrar Entrada</span>
          <kbd class="kbd-hint hide-sm">F3</kbd>
        </button>
      </div>

      <div class="toolbar">
        <div class="search-box">
          <span class="search-box__icon">${ICONS.search}</span>
          <input
            type="search"
            id="filter-epi-search"
            class="input input--search"
            placeholder="Buscar EPI por nome, marca, CA, código, tamanho ou localização..."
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
          <h3>Nenhum EPI cadastrado</h3>
          <p>Clique em "Novo EPI" para registrar os equipamentos de proteção disponíveis no almoxarifado.</p>
        </div>
      `
          : `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>CA / Código</th>
                <th>EPI</th>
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
                <tr class="dblclick-row" data-epi-row="${escapeHtml(
                  e.id
                )}" title="Dê 2 cliques para editar">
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
                      <button type="button" class="btn btn--xs btn--soft-success" data-epi-entrada="${escapeHtml(
                        e.id
                      )}">+ Entrada</button>
                      <button type="button" class="btn btn--xs btn--soft-neutral" data-epi-saida="${escapeHtml(
                        e.id
                      )}" ${Number(e.quantidade_atual) <= 0 ? 'disabled' : ''}>Saída</button>
                      <button type="button" class="icon-btn" data-epi-edit="${escapeHtml(
                        e.id
                      )}" title="Editar EPI">${ICONS.edit}</button>
                      <button type="button" class="icon-btn icon-btn--danger" data-epi-delete="${escapeHtml(
                        e.id
                      )}" title="Apagar EPI">${ICONS.trash}</button>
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
  `;
}

// ============================================================================
// TAB 2: KITS PRÉ-PRONTOS DE EPI
// ============================================================================

function renderKitsMarkup(state) {
  const kits = state.epiKits || [];
  if (kits.length === 0) {
    return `
      <div class="panel">
        <div class="empty-state">
          <div class="empty-state__icon">${ICONS.kit}</div>
          <h3>Nenhum Kit de EPI criado</h3>
          <p>Crie modelos prontos (ex: Kit Admissão, Kit Soldador) para registrar a saída de todos os EPIs de uma vez.</p>
        </div>
      </div>
    `;
  }

  return `
    <div class="kits-grid">
      ${kits
        .map((kit) => {
          const itens = kit.itens || [];
          const hasAllStock =
            itens.length > 0 &&
            itens.every(
              (i) => i.epi && Number(i.epi.quantidade_atual) >= Number(i.quantidade)
            );
          return `
            <article class="panel panel--padded kit-card dblclick-card" data-kit-card="${escapeHtml(
              kit.id
            )}" title="Dê 2 cliques para editar o Kit">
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

              <ul class="kit-card__items">
                ${itens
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

              <div class="kit-card__footer">
                <button type="button" class="btn btn--primary btn--sm" data-kit-use="${escapeHtml(
                  kit.id
                )}" ${itens.length === 0 ? 'disabled' : ''}>
                  <span class="btn__icon">${ICONS.saidas}</span>
                  <span>Registrar Saída do Kit</span>
                </button>
                <div class="row-actions">
                  <button type="button" class="icon-btn" data-kit-edit="${escapeHtml(
                    kit.id
                  )}" title="Editar Kit">${ICONS.edit}</button>
                  <button type="button" class="icon-btn icon-btn--danger" data-kit-delete="${escapeHtml(
                    kit.id
                  )}" title="Apagar Kit">${ICONS.trash}</button>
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
              const itemCountLabel =
                itens.length === 1 ? '1 EPI' : `${itens.length} EPIs`;
              return `
                <article class="nota-card ${
                  isExpanded ? 'nota-card--expanded' : ''
                }" data-epi-nota-card="${escapeHtml(nota.id)}">
                  <div class="nota-card__header" title="Dê 2 cliques para editar">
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
                        <button type="button" class="icon-btn" data-photo-epi-nota="${escapeHtml(
                          nota.id
                        )}" title="Foto / Assinatura da nota">${ICONS.camera}</button>
                        <button type="button" class="btn btn--xs btn--soft-neutral" data-open-epi-nota="${escapeHtml(
                          nota.id
                        )}">
                          <span class="btn__icon">${ICONS.receipt}</span>
                          <span class="hide-sm">Nota</span>
                        </button>
                        <button type="button" class="icon-btn" data-edit-epi-nota="${escapeHtml(
                          nota.id
                        )}" title="Editar saída de EPI">${ICONS.edit}</button>
                        <button type="button" class="icon-btn icon-btn--danger" data-delete-epi-nota="${escapeHtml(
                          nota.id
                        )}" title="Apagar e estornar EPIs">${ICONS.trash}</button>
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

  openModal({
    title: isEdit
      ? `${existing.nome}${existing.tamanho ? ` (${existing.tamanho})` : ''}`
      : 'Novo EPI',
    subtitle: isEdit
      ? `${existing.marca ? `${existing.marca} • ` : ''}${existing.ca || 'Sem CA'}${existing.codigo ? ` • ${existing.codigo}` : ''} • Saldo atual: ${formatNumber(existing.quantidade_atual)} ${existing.unidade || 'un'}`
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
                  <div class="form-row">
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
          await saveEpi(
            {
              ca: modal.querySelector('#epi-ca').value,
              codigo: modal.querySelector('#epi-codigo').value,
              nome: modal.querySelector('#epi-nome').value,
              marca: modal.querySelector('#epi-marca').value,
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

function openEntradaEpiModal(preselectedEpiId, ctx) {
  const epis = ctx.state.epis || [];
  if (epis.length === 0) {
    showToast('Cadastre pelo menos um EPI no Catálogo primeiro.', 'warning');
    return;
  }
  const preselectedObj = epis.find((e) => e.id === preselectedEpiId) || null;
  const initialUnitPrice =
    preselectedObj && Number(preselectedObj.valor_unitario) > 0
      ? Number(preselectedObj.valor_unitario).toFixed(2)
      : '';
  const defaultDateInput = toLocalDateTimeInput();

  openModal({
    title: 'Registrar Entrada de EPI',
    subtitle: 'O saldo e o histórico de gastos de SMS serão atualizados automaticamente.',
    size: 'full',
    bodyHtml: `
      <form id="epi-ent-form" class="form-stack fullscreen-form">
        <div class="field">
          <label for="epi-ent-item" class="field__label">EPI *</label>
          <select id="epi-ent-item" class="input" required>
            <option value="">Selecione o EPI...</option>
            ${epis
              .map(
                (e) => `
              <option value="${escapeHtml(e.id)}" ${
                  preselectedEpiId === e.id ? 'selected' : ''
                }>
                ${escapeHtml(e.nome)}${e.marca ? ` • ${escapeHtml(e.marca)}` : ''}${
                  e.tamanho ? ` (${escapeHtml(e.tamanho)})` : ''
                } — Saldo: ${escapeHtml(
                  formatNumber(e.quantidade_atual)
                )} ${escapeHtml(e.unidade || 'un')}
              </option>
            `
              )
              .join('')}
          </select>
        </div>
        <div class="form-row form-row--3">
          <div class="field">
            <label for="epi-ent-qty" class="field__label">Quantidade *</label>
            <input type="number" id="epi-ent-qty" class="input mono" step="any" min="0.01" placeholder="Ex: 100" required />
          </div>
          <div class="field">
            <label for="epi-ent-valor" class="field__label">Valor Unitário (R$)</label>
            <input type="number" id="epi-ent-valor" class="input mono" step="0.01" min="0" placeholder="Ex: 5.00" value="${escapeHtml(
              initialUnitPrice
            )}" />
          </div>
          <div class="field">
            <label for="epi-ent-data" class="field__label">Data / Hora</label>
            <input type="datetime-local" id="epi-ent-data" class="input" value="${defaultDateInput}" required />
          </div>
        </div>

        <div class="calc-total-bar">
          <span>Valor total desta compra</span>
          <strong class="mono" id="epi-ent-total-val">R$ 0,00</strong>
        </div>

        <div class="field">
          <label for="epi-ent-forn" class="field__label">Fornecedor / NF</label>
          <input type="text" id="epi-ent-forn" class="input" placeholder="Ex: SegurMax — NF 2210" />
        </div>
        <div class="field">
          <label for="epi-ent-obs" class="field__label">Observação</label>
          <textarea id="epi-ent-obs" class="input textarea" rows="2"></textarea>
        </div>

        <div class="field">
          <label for="epi-ent-fotos" class="field__label">Fotos da Entrada / Nota Fiscal (uma ou mais da galeria)</label>
          <input
            type="file"
            id="epi-ent-fotos"
            class="input input--file"
            accept="image/*"
            multiple
          />
          <span class="field__hint">Toque para selecionar uma ou várias imagens da galeria do celular.</span>
          <div class="photo-thumbs" id="epi-ent-thumbs"></div>
        </div>

        <div id="epi-ent-fb" class="form-feedback"></div>
        <div class="modal__footer">
          <button type="button" class="btn btn--secondary" id="epi-ent-cancel">Cancelar</button>
          <button type="submit" class="btn btn--success" id="epi-ent-submit">Confirmar Entrada</button>
        </div>
      </form>
    `,
    onMount(modal) {
      modal.querySelector('#epi-ent-cancel').addEventListener('click', () => closeModal());
      const itemSel = modal.querySelector('#epi-ent-item');
      const qtyInput = modal.querySelector('#epi-ent-qty');
      const valorInput = modal.querySelector('#epi-ent-valor');
      const totalValEl = modal.querySelector('#epi-ent-total-val');
      const fotosInput = modal.querySelector('#epi-ent-fotos');
      const thumbsEl = modal.querySelector('#epi-ent-thumbs');

      const selectedFiles = [];

      const updateTotal = () => {
        const qty = Number(qtyInput.value) || 0;
        const unit = Number(valorInput.value) || 0;
        totalValEl.textContent = formatCurrency(qty * unit);
      };

      itemSel.addEventListener('change', () => {
        const chosen = epis.find((e) => e.id === itemSel.value);
        if (chosen && Number(chosen.valor_unitario) > 0) {
          valorInput.value = Number(chosen.valor_unitario).toFixed(2);
        } else if (chosen) {
          valorInput.value = '';
        }
        updateTotal();
      });
      qtyInput.addEventListener('input', updateTotal);
      valorInput.addEventListener('input', updateTotal);
      updateTotal();

      const renderThumbs = () => {
        if (selectedFiles.length === 0) {
          thumbsEl.innerHTML = '';
          return;
        }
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

      fotosInput.addEventListener('change', () => {
        const files = Array.from(fotosInput.files || []);
        files.forEach((file) => {
          if (file.type && file.type.startsWith('image/')) {
            selectedFiles.push({ file, previewUrl: URL.createObjectURL(file) });
          }
        });
        fotosInput.value = '';
        renderThumbs();
      });

      modal.querySelector('#epi-ent-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fb = modal.querySelector('#epi-ent-fb');
        const btn = modal.querySelector('#epi-ent-submit');
        fb.className = 'form-feedback';
        fb.textContent = '';
        btn.disabled = true;
        btn.textContent =
          selectedFiles.length > 0
            ? `Enviando ${selectedFiles.length} ${
                selectedFiles.length === 1 ? 'foto' : 'fotos'
              }...`
            : 'Salvando...';
        try {
          const epiId = itemSel.value;
          const fotosUrls =
            selectedFiles.length > 0
              ? await uploadMultiplasFotos(
                  epiId,
                  selectedFiles.map((s) => s.file),
                  'epi-entrada'
                )
              : [];

          const rawDateVal = modal.querySelector('#epi-ent-data').value;
          const resolvedDataEntrada =
            rawDateVal === defaultDateInput ? new Date().toISOString() : rawDateVal;

          await registrarEntradaEpi({
            epi_id: epiId,
            quantidade: Number(qtyInput.value),
            valor_unitario: Number(valorInput.value) || 0,
            fornecedor: modal.querySelector('#epi-ent-forn').value,
            observacao: modal.querySelector('#epi-ent-obs').value,
            data_entrada: resolvedDataEntrada,
            fotos_urls: fotosUrls,
          });
          selectedFiles.forEach((s) => URL.revokeObjectURL(s.previewUrl));
          closeModal();
          showToast('Entrada de EPI registrada!', 'success');
          await ctx.onRefresh(true);
        } catch (err) {
          fb.className = 'form-feedback form-feedback--error';
          fb.textContent = err.message || 'Erro ao registrar entrada de EPI.';
          btn.disabled = false;
          btn.textContent = 'Confirmar Entrada';
        }
      });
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
      modal.querySelector('#epi-del-cancel').addEventListener('click', () => closeModal());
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
  if (epis.length === 0) {
    showToast('Cadastre os EPIs no Catálogo antes de montar um Kit.', 'warning');
    return;
  }
  const isEdit = Boolean(existing);

  const buildOptions = (selectedId = '') => `
    <option value="">Selecione o EPI...</option>
    ${epis
      .map(
        (e) => `
      <option value="${escapeHtml(e.id)}" ${selectedId === e.id ? 'selected' : ''}>
        ${escapeHtml(e.nome)}${e.marca ? ` • ${escapeHtml(e.marca)}` : ''}${
          e.tamanho ? ` (${escapeHtml(e.tamanho)})` : ''
        } [${escapeHtml(
          e.unidade || 'un'
        )}]
      </option>
    `
      )
      .join('')}
  `;

  openModal({
    title: isEdit ? 'Editar Kit de EPI' : 'Novo Kit de EPI',
    subtitle: 'Monte um modelo pronto com os EPIs que costumam ser entregues juntos.',
    size: 'full',
    bodyHtml: `
      <form id="kit-form" class="form-stack fullscreen-form">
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

        <div class="saida-items">
          <div class="saida-items__head">
            <span class="field__label">EPIs do Kit *</span>
            <span class="saida-items__count" id="kit-count">1 item</span>
          </div>
          <div class="saida-items__list" id="kit-items-list"></div>
          <button type="button" class="btn btn--secondary btn--add-item" id="btn-add-kit-item">
            <span class="btn__icon">${ICONS.plus}</span>
            <span>Adicionar EPI ao Kit</span>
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
      const listEl = modal.querySelector('#kit-items-list');
      const countEl = modal.querySelector('#kit-count');

      const refreshIndices = () => {
        const rows = Array.from(listEl.querySelectorAll('.saida-item-row'));
        countEl.textContent = rows.length === 1 ? '1 EPI' : `${rows.length} EPIs`;
        rows.forEach((r, idx) => {
          r.querySelector('.saida-item-row__index').textContent = `#${idx + 1}`;
          r.querySelector('.saida-item-row__remove').disabled = rows.length <= 1;
        });
      };

      const addRow = (epiId = '', qty = '1') => {
        const row = document.createElement('div');
        row.className = 'saida-item-row';
        row.innerHTML = `
          <div class="saida-item-row__controls">
            <span class="saida-item-row__index mono">#1</span>
            <select class="input saida-item-material" required>${buildOptions(epiId)}</select>
            <input type="number" class="input mono saida-item-qty" step="any" min="0.01" placeholder="Qtd." value="${escapeHtml(
              qty
            )}" required />
            <button type="button" class="icon-btn icon-btn--danger saida-item-row__remove" title="Remover">${
              ICONS.close
            }</button>
          </div>
        `;
        row.querySelector('.saida-item-row__remove').addEventListener('click', () => {
          if (listEl.querySelectorAll('.saida-item-row').length <= 1) return;
          row.remove();
          refreshIndices();
        });
        listEl.appendChild(row);
        refreshIndices();
      };

      if (isEdit && Array.isArray(existing.itens) && existing.itens.length > 0) {
        existing.itens.forEach((i) => addRow(i.epi_id, String(i.quantidade)));
      } else {
        addRow('', '1');
      }

      modal
        .querySelector('#btn-add-kit-item')
        .addEventListener('click', () => addRow('', '1'));

      modal.querySelector('#kit-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fb = modal.querySelector('#kit-fb');
        const btn = modal.querySelector('#kit-submit');
        fb.className = 'form-feedback';
        fb.textContent = '';

        const rows = Array.from(listEl.querySelectorAll('.saida-item-row'));
        const itens = rows.map((r) => ({
          epi_id: r.querySelector('.saida-item-material').value,
          quantidade: Number(r.querySelector('.saida-item-qty').value),
        }));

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

  const existingIds = new Set(
    isEdit ? (existingNota.itens || []).map((i) => i.epi_id) : []
  );
  const kitIds = new Set(
    preselectedKit ? (preselectedKit.itens || []).map((i) => i.epi_id) : []
  );
  const availableEpis = (state.epis || []).filter(
    (e) => Number(e.quantidade_atual) > 0 || existingIds.has(e.id) || kitIds.has(e.id)
  );

  if (availableEpis.length === 0) {
    showToast('Cadastre EPIs com saldo disponível no Catálogo primeiro.', 'warning');
    return;
  }

  const epiById = new Map(availableEpis.map((e) => [e.id, e]));
  const origByEpi = new Map();
  if (isEdit) {
    (existingNota.itens || []).forEach((i) => {
      origByEpi.set(i.epi_id, (origByEpi.get(i.epi_id) || 0) + Number(i.quantidade));
    });
  }
  const getMax = (epiId) => {
    const e = epiById.get(epiId);
    return e ? Number((Number(e.quantidade_atual) + (origByEpi.get(epiId) || 0)).toFixed(2)) : 0;
  };

  const buildOptions = (selectedId = '') => `
    <option value="">Selecione o EPI...</option>
    ${availableEpis
      .map(
        (e) => `
      <option value="${escapeHtml(e.id)}" ${selectedId === e.id ? 'selected' : ''}>
        ${escapeHtml(e.nome)}${e.marca ? ` • ${escapeHtml(e.marca)}` : ''}${
          e.tamanho ? ` (${escapeHtml(e.tamanho)})` : ''
        } — Disp.: ${escapeHtml(
          formatNumber(getMax(e.id))
        )} ${escapeHtml(e.unidade || 'un')}
      </option>
    `
      )
      .join('')}
  `;

  const kits = state.epiKits || [];
  let chosenKitId = preselectedKit ? preselectedKit.id : null;
  let chosenKitNome = preselectedKit ? preselectedKit.nome : null;
  const initialDateValue = isEdit
    ? toLocalDateTimeInput(new Date(existingNota.data_saida))
    : toLocalDateTimeInput();

  openModal({
    title: isEdit
      ? `Editar ${formatEpiNotaNumero(existingNota.numero)}`
      : preselectedKit
      ? `Saída de EPI — ${preselectedKit.nome}`
      : 'Registrar Saída de EPI',
    subtitle: 'Adicione os EPIs à esquerda e confira ou anexe foto e observações de cada item à direita.',
    size: 'full',
    bodyHtml: `
      <form id="epi-saida-form" class="nota-split-form">
        <div class="nota-split-layout">
          <div class="nota-split__left">
            <div class="form-row">
              <div class="field">
                <label for="es-func" class="field__label">Colaborador *</label>
                <select id="es-func" class="input" required>
                  <option value="">Selecione quem recebeu...</option>
                  ${funcionarios
                    .map(
                      (f) => `
                    <option value="${escapeHtml(f.id)}" ${
                        isEdit && existingNota.funcionario_id === f.id ? 'selected' : ''
                      }>
                      ${escapeHtml(f.nome)}${f.cargo ? ` (${escapeHtml(f.cargo)})` : ''}
                    </option>
                  `
                    )
                    .join('')}
                </select>
              </div>
              <div class="field">
                <label for="es-data" class="field__label">Data / Hora</label>
                <input type="datetime-local" id="es-data" class="input" value="${escapeHtml(
                  initialDateValue
                )}" required />
              </div>
            </div>

            ${
              !isEdit && kits.length > 0
                ? `
              <div class="field">
                <label for="es-kit-load" class="field__label">Carregar Kit pré-pronto (opcional)</label>
                <select id="es-kit-load" class="input">
                  <option value="">Selecionar manualmente...</option>
                  ${kits
                    .map(
                      (k) => `
                    <option value="${escapeHtml(k.id)}" ${
                        preselectedKit && preselectedKit.id === k.id ? 'selected' : ''
                      }>${escapeHtml(k.nome)} (${(k.itens || []).length} EPIs)</option>
                  `
                    )
                    .join('')}
                </select>
              </div>
            `
                : ''
            }

            <div class="saida-items">
              <div class="saida-items__head">
                <span class="field__label">EPIs da Saída *</span>
                <span class="saida-items__count" id="es-count">1 EPI</span>
              </div>
              <div class="saida-items__list" id="es-list"></div>
              <button type="button" class="btn btn--secondary btn--add-item" id="es-add-item">
                <span class="btn__icon">${ICONS.plus}</span>
                <span>Adicionar outro EPI</span>
              </button>
            </div>

            <div class="field">
              <label for="es-obs" class="field__label">Motivo / Observação Geral da Nota</label>
              <textarea id="es-obs" class="input textarea" rows="2" placeholder="Ex: Admissão, substituição por desgaste...">${escapeHtml(
                isEdit
                  ? existingNota.observacao || ''
                  : preselectedKit
                  ? `Entrega do ${preselectedKit.nome}`
                  : ''
              )}</textarea>
            </div>
          </div>

          <aside class="nota-split__right" aria-label="Foto e observações do EPI selecionado">
            <div class="material-inspector" id="es-inspector">
              <div class="material-inspector__head">
                <div>
                  <span class="material-inspector__eyebrow" id="es-insp-eyebrow">Item #1 selecionado</span>
                  <h3 class="material-inspector__title" id="es-insp-title">Selecione um EPI</h3>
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
                  <label class="btn btn--secondary btn--sm">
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
                  placeholder="Ex: Numeração entregue, estado de conservação, validade do CA, substituição..."
                ></textarea>
              </div>
            </div>
          </aside>
        </div>

        <div id="es-fb" class="form-feedback"></div>
        <div class="modal__footer nota-split__footer">
          <button type="button" class="btn btn--secondary" id="es-cancel">Cancelar</button>
          <button type="submit" class="btn btn--primary" id="es-submit">${
            isEdit ? 'Salvar Alterações' : 'Confirmar Saída de EPI'
          }</button>
        </div>
      </form>
    `,
    onMount(modal) {
      let rowSeq = 0;
      const rowMeta = new Map();
      let activeRowId = null;

      const revokeAllPreviews = () => {
        rowMeta.forEach((meta) => {
          if (meta.pendingPreviewUrl) URL.revokeObjectURL(meta.pendingPreviewUrl);
        });
      };

      modal.querySelector('#es-cancel').addEventListener('click', () => {
        revokeAllPreviews();
        closeModal();
      });

      const listEl = modal.querySelector('#es-list');
      const countEl = modal.querySelector('#es-count');
      const submitBtn = modal.querySelector('#es-submit');

      const inspEyebrow = modal.querySelector('#es-insp-eyebrow');
      const inspTitle = modal.querySelector('#es-insp-title');
      const inspCa = modal.querySelector('#es-insp-ca');
      const inspMeta = modal.querySelector('#es-insp-meta');
      const inspPhotoStage = modal.querySelector('#es-insp-photo-stage');
      const inspPhotoSource = modal.querySelector('#es-insp-photo-source');
      const inspPhotoInput = modal.querySelector('#es-insp-photo-input');
      const inspPhotoBtnText = modal.querySelector('#es-insp-photo-btn-text');
      const inspPhotoRemove = modal.querySelector('#es-insp-photo-remove');
      const inspCatalogWrap = modal.querySelector('#es-insp-catalog-wrap');
      const inspSaveCatalog = modal.querySelector('#es-insp-save-catalog');
      const inspCatalogObs = modal.querySelector('#es-insp-catalog-obs');
      const inspItemObs = modal.querySelector('#es-insp-item-obs');

      const getActiveRowEl = () =>
        activeRowId
          ? listEl.querySelector(`.saida-item-row[data-row-id="${activeRowId}"]`)
          : null;

      const renderInspector = () => {
        const rows = Array.from(listEl.querySelectorAll('.saida-item-row'));
        if (rows.length === 0) return;

        let activeRow = getActiveRowEl();
        if (!activeRow) {
          activeRow = rows[0];
          activeRowId = activeRow.dataset.rowId;
        }
        rows.forEach((r) =>
          r.classList.toggle('saida-item-row--active', r.dataset.rowId === activeRowId)
        );

        const rowIndex = rows.indexOf(activeRow);
        const epiId = activeRow.querySelector('.saida-item-material').value;
        const epi = epiById.get(epiId) || null;
        const meta = rowMeta.get(activeRowId) || {
          observacao: '',
          foto_url: null,
          pendingFile: null,
          pendingPreviewUrl: null,
          saveAsCatalogFoto: false,
        };

        inspEyebrow.textContent = `Item #${rowIndex + 1} selecionado`;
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
            `Disponível: ${formatNumber(getMax(epi.id))} ${epi.unidade || 'un'}`,
            epi.localizacao ? `Local: ${epi.localizacao}` : null,
          ].filter(Boolean);
          inspMeta.innerHTML = chips
            .map((c) => `<span class="material-inspector__chip">${escapeHtml(c)}</span>`)
            .join('');
          inspMeta.style.display = 'flex';
        } else {
          inspTitle.textContent = 'Selecione um EPI à esquerda';
          inspCa.style.display = 'none';
          inspMeta.style.display = 'none';
        }

        const itemPhoto = meta.pendingPreviewUrl || meta.foto_url || null;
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
              <strong>${epi ? 'EPI sem foto cadastrada' : 'Nenhuma foto selecionada'}</strong>
              <span>Toque em "Adicionar Foto" para anexar uma imagem do EPI ou da entrega.</span>
            </div>
          `;
          inspPhotoSource.style.display = 'none';
          inspPhotoBtnText.textContent = 'Adicionar Foto';
        }

        inspPhotoRemove.style.display = itemPhoto ? 'inline-flex' : 'none';
        if (meta.pendingFile && epi) {
          inspCatalogWrap.style.display = 'flex';
          inspSaveCatalog.checked = Boolean(meta.saveAsCatalogFoto);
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

        if (inspItemObs.value !== (meta.observacao || '')) {
          inspItemObs.value = meta.observacao || '';
        }
      };

      const updateValidation = () => {
        const rows = Array.from(listEl.querySelectorAll('.saida-item-row'));
        countEl.textContent = rows.length === 1 ? '1 EPI' : `${rows.length} EPIs`;
        const totals = new Map();
        rows.forEach((r) => {
          const id = r.querySelector('.saida-item-material').value;
          const q = Number(r.querySelector('.saida-item-qty').value);
          if (id && Number.isFinite(q) && q > 0) totals.set(id, (totals.get(id) || 0) + q);
        });
        rows.forEach((r, idx) => {
          r.querySelector('.saida-item-row__index').textContent = `#${idx + 1}`;
          r.querySelector('.saida-item-row__remove').disabled = rows.length <= 1;
          const id = r.querySelector('.saida-item-material').value;
          const hint = r.querySelector('.saida-item-row__hint');
          const badgesEl = r.querySelector('.saida-item-row__badges');
          const epi = epiById.get(id);
          const meta = rowMeta.get(r.dataset.rowId) || {};

          if (badgesEl) {
            const pills = [];
            if (meta.pendingPreviewUrl || meta.foto_url) {
              pills.push('<span class="item-mini-badge item-mini-badge--photo">Foto</span>');
            } else if (epi && epi.foto_url) {
              pills.push('<span class="item-mini-badge">Foto cat.</span>');
            }
            if (meta.observacao && meta.observacao.trim()) {
              pills.push('<span class="item-mini-badge item-mini-badge--obs">Obs.</span>');
            }
            badgesEl.innerHTML = pills.join('');
          }

          if (!epi) {
            hint.textContent = '';
            hint.className = 'saida-item-row__hint';
            return;
          }
          const maxA = getMax(id);
          const req = totals.get(id) || 0;
          if (req > maxA) {
            hint.textContent = `Excede o estoque! Solicitado: ${formatNumber(req)} ${
              epi.unidade
            } (disponível: ${formatNumber(maxA)} ${epi.unidade})`;
            hint.className = 'saida-item-row__hint saida-item-row__hint--error';
          } else {
            hint.textContent = `Disponível: ${formatNumber(maxA)} ${epi.unidade}`;
            hint.className = 'saida-item-row__hint';
          }
        });

        renderInspector();
      };

      const setActiveRow = (id) => {
        if (!id) return;
        activeRowId = id;
        renderInspector();
      };

      inspItemObs.addEventListener('input', () => {
        if (!activeRowId) return;
        const meta = rowMeta.get(activeRowId);
        if (!meta) return;
        meta.observacao = inspItemObs.value;
        updateValidation();
      });

      inspPhotoInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file || !activeRowId) return;
        const meta = rowMeta.get(activeRowId);
        if (!meta) return;
        if (meta.pendingPreviewUrl) URL.revokeObjectURL(meta.pendingPreviewUrl);
        meta.pendingFile = file;
        meta.pendingPreviewUrl = URL.createObjectURL(file);

        const activeRow = getActiveRowEl();
        const epiId = activeRow ? activeRow.querySelector('.saida-item-material').value : '';
        const epi = epiById.get(epiId);
        meta.saveAsCatalogFoto = Boolean(epi && !epi.foto_url);

        inspPhotoInput.value = '';
        updateValidation();
      });

      inspPhotoRemove.addEventListener('click', () => {
        if (!activeRowId) return;
        const meta = rowMeta.get(activeRowId);
        if (!meta) return;
        if (meta.pendingPreviewUrl) URL.revokeObjectURL(meta.pendingPreviewUrl);
        meta.pendingFile = null;
        meta.pendingPreviewUrl = null;
        meta.foto_url = null;
        meta.saveAsCatalogFoto = false;
        updateValidation();
      });

      inspSaveCatalog.addEventListener('change', () => {
        if (!activeRowId) return;
        const meta = rowMeta.get(activeRowId);
        if (meta) meta.saveAsCatalogFoto = inspSaveCatalog.checked;
      });

      const addRow = (
        epiId = '',
        qty = '1',
        focusSelect = false,
        initialItemObs = '',
        initialItemFoto = null
      ) => {
        rowSeq += 1;
        const idStr = String(rowSeq);
        rowMeta.set(idStr, {
          observacao: initialItemObs || '',
          foto_url: initialItemFoto || null,
          pendingFile: null,
          pendingPreviewUrl: null,
          saveAsCatalogFoto: false,
        });

        const row = document.createElement('div');
        row.className = 'saida-item-row saida-item-row--selectable';
        row.dataset.rowId = idStr;
        row.innerHTML = `
          <div class="saida-item-row__controls">
            <span class="saida-item-row__index mono">#1</span>
            <select class="input saida-item-material" required>${buildOptions(epiId)}</select>
            <input type="number" class="input mono saida-item-qty" step="any" min="0.01" placeholder="Qtd." value="${escapeHtml(
              qty
            )}" required />
            <button type="button" class="icon-btn icon-btn--danger saida-item-row__remove" title="Remover">${
              ICONS.close
            }</button>
          </div>
          <div class="saida-item-row__foot">
            <div class="saida-item-row__hint"></div>
            <div class="saida-item-row__badges"></div>
          </div>
        `;
        row.addEventListener('click', (e) => {
          if (e.target.closest('.saida-item-row__remove')) return;
          setActiveRow(idStr);
        });
        row.addEventListener('focusin', () => setActiveRow(idStr));
        row.querySelector('.saida-item-material').addEventListener('change', () => {
          setActiveRow(idStr);
          updateValidation();
        });
        row.querySelector('.saida-item-qty').addEventListener('input', updateValidation);
        row.querySelector('.saida-item-row__remove').addEventListener('click', () => {
          if (listEl.querySelectorAll('.saida-item-row').length <= 1) return;
          const meta = rowMeta.get(idStr);
          if (meta && meta.pendingPreviewUrl) URL.revokeObjectURL(meta.pendingPreviewUrl);
          rowMeta.delete(idStr);
          row.remove();
          if (activeRowId === idStr) {
            const first = listEl.querySelector('.saida-item-row');
            activeRowId = first ? first.dataset.rowId : null;
          }
          updateValidation();
        });
        listEl.appendChild(row);
        if (!activeRowId || focusSelect) activeRowId = idStr;
        updateValidation();
        if (focusSelect) row.querySelector('.saida-item-material').focus();
      };

      if (isEdit) {
        (existingNota.itens || []).forEach((i) =>
          addRow(i.epi_id, String(i.quantidade), false, i.observacao || '', i.foto_url || null)
        );
      } else if (preselectedKit && (preselectedKit.itens || []).length > 0) {
        preselectedKit.itens.forEach((i) => addRow(i.epi_id, String(i.quantidade), false));
      } else {
        addRow(preselectedEpiId, '1', false);
      }

      const kitSelect = modal.querySelector('#es-kit-load');
      if (kitSelect) {
        kitSelect.addEventListener('change', (e) => {
          const kit = kits.find((k) => k.id === e.target.value);
          if (!kit) {
            chosenKitId = null;
            chosenKitNome = null;
            return;
          }
          chosenKitId = kit.id;
          chosenKitNome = kit.nome;
          revokeAllPreviews();
          rowMeta.clear();
          activeRowId = null;
          listEl.innerHTML = '';
          (kit.itens || []).forEach((i) => addRow(i.epi_id, String(i.quantidade), false));
        });
      }

      modal
        .querySelector('#es-add-item')
        .addEventListener('click', () => addRow('', '1', true));

      modal.querySelector('#epi-saida-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fb = modal.querySelector('#es-fb');
        fb.className = 'form-feedback';
        fb.textContent = '';

        const funcionario_id = modal.querySelector('#es-func').value;
        const rawDataSaida = modal.querySelector('#es-data').value;
        const data_saida =
          rawDataSaida === initialDateValue
            ? isEdit
              ? existingNota.data_saida
              : new Date().toISOString()
            : rawDataSaida;
        const observacao = modal.querySelector('#es-obs').value;
        const rawItens = Array.from(listEl.querySelectorAll('.saida-item-row')).map((r) => {
          const meta = rowMeta.get(r.dataset.rowId) || {};
          return {
            epi_id: r.querySelector('.saida-item-material').value,
            quantidade: Number(r.querySelector('.saida-item-qty').value),
            observacao: meta.observacao || null,
            foto_url: meta.foto_url || null,
            pendingFile: meta.pendingFile || null,
            saveAsCatalogFoto: Boolean(meta.saveAsCatalogFoto),
          };
        });

        submitBtn.disabled = true;
        const hasPendingPhotos = rawItens.some((i) => Boolean(i.pendingFile));
        submitBtn.textContent = hasPendingPhotos ? 'Enviando fotos...' : 'Salvando...';
        try {
          const itens = [];
          for (let i = 0; i < rawItens.length; i += 1) {
            const item = rawItens[i];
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
              observacao: item.observacao,
              foto_url: finalFotoUrl,
            });
          }

          submitBtn.textContent = 'Salvando...';
          if (isEdit) {
            await atualizarNotaSaidaEpi(existingNota.id, {
              funcionario_id,
              itens,
              observacao,
              data_saida,
            });
            showToast('Saída de EPI atualizada!', 'success');
          } else {
            await criarNotaSaidaEpi({
              funcionario_id,
              itens,
              kit_id: chosenKitId,
              kit_nome: chosenKitNome,
              observacao,
              data_saida,
            });
            state.epiSubTab = 'saidas';
            showToast('Saída de EPI registrada e estoque atualizado!', 'success');
          }
          revokeAllPreviews();
          closeModal();
          await ctx.onRefresh(true);
        } catch (err) {
          fb.className = 'form-feedback form-feedback--error';
          fb.textContent = err.message || 'Erro ao registrar saída de EPI.';
          submitBtn.disabled = false;
          submitBtn.textContent = isEdit ? 'Salvar Alterações' : 'Confirmar Saída de EPI';
        }
      });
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
