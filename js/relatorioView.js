/**
 * Módulo Relatórios — Top Tab: Materiais | EPIs | Tubos.
 */

import { ICONS } from './icons.js';
import { hasPermission } from './roles.js';
import {
  getCategoriasByEscopo,
  resolveItemCategoria,
  resolveItemSubcategoria,
  renderCategoriaSubcategoriaCell,
} from './categoriasUi.js';
import {
  escapeHtml,
  normalizeSearchText,
  formatNumber,
  formatCurrency,
  formatDateTime,
  compareByDateTimeDesc,
  renderMarcaInline,
  renderStockStatusBadge,
  bindSwipeTabs,
  applyTabSlideAnimation,
} from './ui.js';

function formatNotaNumero(numero) {
  return `#${String(numero || 0).padStart(4, '0')}`;
}

function toLocalDateKey(value) {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function isTuboMaterial(mat, matCategorias) {
  if (!mat) return false;
  const cat = resolveItemCategoria(mat, matCategorias);
  const sub = resolveItemSubcategoria(mat, matCategorias);
  const text = normalizeSearchText(
    `${mat.nome || ''} ${mat.categoria || ''} ${mat.localizacao || ''} ${
      cat ? cat.nome : ''
    } ${sub ? sub.nome : ''}`
  );
  return text.includes('tubo');
}

export function renderRelatorioView(container, ctx, slideDirection = null) {
  const { state, onRefresh, onNavigate } = ctx;
  const validTabs = ['materiais', 'epis', 'tubos'];
  const activeTab = validTabs.includes(state.relatorioSubTab)
    ? state.relatorioSubTab
    : 'materiais';

  const todayStr = toLocalDateKey(new Date());
  const matCategorias = getCategoriasByEscopo(state.categorias, 'material');
  const tubosList = (state.materiais || []).filter((m) => isTuboMaterial(m, matCategorias));

  let bodyMarkup = '';
  if (activeTab === 'epis') {
    bodyMarkup = renderRelatorioEpisMarkup(state, todayStr);
  } else if (activeTab === 'tubos') {
    bodyMarkup = renderRelatorioTubosMarkup(state, todayStr, matCategorias, tubosList);
  } else {
    bodyMarkup = renderRelatorioMateriaisMarkup(state, todayStr);
  }

  container.innerHTML = `
    <section class="page">
      <div class="page-header page-header--stacked">
        <h1 class="page-title">Relatórios</h1>
        <div class="page-actions">
          <button type="button" class="btn btn--secondary" id="btn-refresh-relatorio">
            <span class="btn__icon">${ICONS.refresh}</span>
            <span>Atualizar</span>
          </button>
        </div>
      </div>

      <div class="top-tabs" role="tablist" aria-label="Categorias de Relatórios">
        <button
          type="button"
          role="tab"
          class="top-tab ${activeTab === 'materiais' ? 'top-tab--active' : ''}"
          data-relatorio-tab="materiais"
          aria-selected="${activeTab === 'materiais'}"
        >
          Materiais
        </button>
        <button
          type="button"
          role="tab"
          class="top-tab ${activeTab === 'epis' ? 'top-tab--active' : ''}"
          data-relatorio-tab="epis"
          aria-selected="${activeTab === 'epis'}"
        >
          EPIs
        </button>
        <button
          type="button"
          role="tab"
          class="top-tab ${activeTab === 'tubos' ? 'top-tab--active' : ''}"
          data-relatorio-tab="tubos"
          aria-selected="${activeTab === 'tubos'}"
        >
          Tubos
          <span class="count-pill">${tubosList.length}</span>
        </button>
      </div>

      <div id="relatorio-panel-body">
        ${bodyMarkup}
      </div>
    </section>
  `;

  const switchRelatorioTab = (nextTab, dir = null) => {
    if (!nextTab || nextTab === state.relatorioSubTab) return;
    state.relatorioSubTab = nextTab;
    renderRelatorioView(container, ctx, dir);
  };

  container.querySelectorAll('[data-relatorio-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextTab = btn.dataset.relatorioTab;
      if (nextTab === activeTab) return;
      const oldIdx = validTabs.indexOf(activeTab);
      const newIdx = validTabs.indexOf(nextTab);
      const dir = newIdx > oldIdx ? 'left' : 'right';
      switchRelatorioTab(nextTab, dir);
    });
  });

  const panel = document.getElementById('relatorio-panel-body');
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
    onChangeTab: (nextTab, dir) => switchRelatorioTab(nextTab, dir),
  });

  document
    .getElementById('btn-refresh-relatorio')
    .addEventListener('click', () => onRefresh());

  const goSaidas = document.getElementById('btn-rel-ir-saidas');
  if (goSaidas) goSaidas.addEventListener('click', () => onNavigate('saidas'));

  const goEpi = document.getElementById('btn-rel-ir-epi');
  if (goEpi) goEpi.addEventListener('click', () => onNavigate('epi'));

  const goEstoque = document.getElementById('btn-rel-ir-estoque');
  if (goEstoque) goEstoque.addEventListener('click', () => onNavigate('estoque'));
}

// ============================================================================
// ABA 1: MATERIAIS
// ============================================================================

function renderRelatorioMateriaisMarkup(state, todayStr) {
  const notas = state.saidas || [];
  const entradas = (state.movimentacoes || []).filter((m) => m.tipo === 'entrada');
  const materiais = state.materiais || [];

  const notasHojeList = notas.filter((n) => toLocalDateKey(n.data_saida) === todayStr);
  const entradasHojeList = entradas.filter(
    (e) => toLocalDateKey(e.data_movimentacao) === todayStr
  );

  const totalItensSaidas = notas.reduce(
    (acc, n) => acc + (Array.isArray(n.itens) ? n.itens.length : 0),
    0
  );
  const notasNaoAssinadas = notas.filter((n) => !n.assinada && !n.finalizada).length;
  const notasAssinadas = notas.filter((n) => n.assinada && !n.continua && !n.finalizada).length;
  const notasContinuas = notas.filter((n) => n.assinada && n.continua && !n.finalizada).length;
  const notasFinalizadas = notas.filter((n) => Boolean(n.finalizada)).length;
  const notasComDevolucao = notas.filter((n) =>
    (n.itens || []).some((i) => (Number(i.quantidade_devolvida) || 0) > 0)
  ).length;
  const notasComFoto = notas.filter((n) => Boolean(n.foto_assinatura_url)).length;

  const matBaixo = materiais.filter(
    (m) => Number(m.quantidade_atual) > 0 && Number(m.quantidade_atual) <= Number(m.quantidade_minima || 0)
  ).length;
  const matZerado = materiais.filter((m) => Number(m.quantidade_atual) <= 0).length;
  const colabAtivos = (state.funcionarios || []).filter((f) => f.ativo).length;

  return `
    <div class="metrics-strip">
      <div class="metric-card">
        <span class="metric-card__label">Notas de Hoje</span>
        <strong class="metric-card__value mono">${notasHojeList.length}</strong>
      </div>
      <div class="metric-card">
        <span class="metric-card__label">Total de Notas</span>
        <strong class="metric-card__value mono">${notas.length}</strong>
      </div>
      <div class="metric-card">
        <span class="metric-card__label">Itens nas Saídas</span>
        <strong class="metric-card__value mono">${totalItensSaidas}</strong>
      </div>
      <div class="metric-card">
        <span class="metric-card__label">Entradas de Hoje</span>
        <strong class="metric-card__value mono">${entradasHojeList.length}</strong>
      </div>
    </div>

    <div class="settings-grid">
      <div class="panel panel--padded">
        <div class="section-head">
          <h2>Situação das Notas de Saída</h2>
        </div>
        <div class="report-list">
          <div class="report-row">
            <span class="cell-secondary">Notas não Assinadas (em aberto)</span>
            <strong class="mono status-pill status-pill--warning">${notasNaoAssinadas}</strong>
          </div>
          <div class="report-row">
            <span class="cell-secondary">Notas Assinadas</span>
            <strong class="mono status-pill status-pill--ok">${notasAssinadas}</strong>
          </div>
          <div class="report-row">
            <span class="cell-secondary">Notas em Contínuo</span>
            <strong class="mono status-pill status-pill--info">${notasContinuas}</strong>
          </div>
          <div class="report-row">
            <span class="cell-secondary">Notas Finalizadas</span>
            <strong class="mono status-pill status-pill--muted">${notasFinalizadas}</strong>
          </div>
          <div class="report-row">
            <span class="cell-secondary">Notas com devolução registrada</span>
            <strong class="mono">${notasComDevolucao}</strong>
          </div>
          <div class="report-row">
            <span class="cell-secondary">Notas com foto anexada</span>
            <strong class="mono">${notasComFoto}</strong>
          </div>
        </div>
        <div style="margin-top: 14px;">
          <button type="button" class="btn btn--secondary btn--sm" id="btn-rel-ir-saidas">
            Ver Notas de Saída
          </button>
        </div>
      </div>

      <div class="panel panel--padded">
        <div class="section-head">
          <h2>Resumo do Estoque de Materiais</h2>
        </div>
        <div class="report-list">
          <div class="report-row">
            <span class="cell-secondary">Materiais cadastrados</span>
            <strong class="mono">${materiais.length}</strong>
          </div>
          <div class="report-row">
            <span class="cell-secondary">Itens em estoque baixo</span>
            <strong class="mono status-pill status-pill--warning">${matBaixo}</strong>
          </div>
          <div class="report-row">
            <span class="cell-secondary">Itens zerados</span>
            <strong class="mono status-pill status-pill--danger">${matZerado}</strong>
          </div>
          <div class="report-row">
            <span class="cell-secondary">Total de entradas registradas</span>
            <strong class="mono">${entradas.length}</strong>
          </div>
          <div class="report-row">
            <span class="cell-secondary">Colaboradores ativos</span>
            <strong class="mono">${colabAtivos}</strong>
          </div>
        </div>
        <div style="margin-top: 14px;">
          <button type="button" class="btn btn--secondary btn--sm" id="btn-rel-ir-estoque">
            Abrir Estoque
          </button>
        </div>
      </div>

      <div class="panel settings-span-2">
        <div class="toolbar">
          <strong style="font-size: 14px;">Movimentações de Hoje (${
            notasHojeList.length + entradasHojeList.length
          })</strong>
        </div>
        ${
          notasHojeList.length === 0 && entradasHojeList.length === 0
            ? `
          <div class="empty-state">
            <div class="empty-state__icon">${ICONS.relatorio}</div>
            <h3>Sem movimentações hoje</h3>
            <p>As entradas e notas de saída de materiais lançadas hoje aparecerão aqui.</p>
          </div>
        `
            : `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Hora</th>
                  <th>Tipo</th>
                  <th>Descrição</th>
                  <th>Responsável / Detalhe</th>
                </tr>
              </thead>
              <tbody>
                ${[
                  ...notasHojeList.map((n) => ({
                    date: n.data_saida,
                    created_at: n.created_at,
                    numero: n.numero,
                    kind: 'saida',
                    title: `Nota ${formatNotaNumero(n.numero)} (${(n.itens || []).length} ${
                      (n.itens || []).length === 1 ? 'item' : 'itens'
                    })`,
                    marca: null,
                    detail: (n.funcionario && n.funcionario.nome) || '—',
                  })),
                  ...entradasHojeList.map((e) => ({
                    date: e.data_movimentacao,
                    created_at: e.created_at,
                    numero: 0,
                    kind: 'entrada',
                    title: `+${formatNumber(e.quantidade)} ${
                      (e.material && e.material.unidade) || 'un'
                    } ${(e.material && e.material.nome) || 'Material'}`,
                    marca: (e.material && e.material.marca) || null,
                    detail: e.fornecedor || 'Entrada no estoque',
                  })),
                ]
                  .sort((a, b) => compareByDateTimeDesc(a, b, 'date'))
                  .map(
                    (row) => `
                  <tr>
                    <td class="mono text-nowrap">${escapeHtml(formatDateTime(row.date))}</td>
                    <td>
                      <span class="qty-chip ${
                        row.kind === 'entrada' ? 'qty-chip--in' : 'qty-chip--out'
                      }">
                        ${row.kind === 'entrada' ? 'Entrada' : 'Saída'}
                      </span>
                    </td>
                    <td class="cell-primary">
                      <span class="name-with-badge">
                        <span>${escapeHtml(row.title)}</span>
                        ${renderMarcaInline(row.marca)}
                      </span>
                    </td>
                    <td class="cell-secondary">${escapeHtml(row.detail)}</td>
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
// ABA 2: EPIS (SMS)
// ============================================================================

function renderRelatorioEpisMarkup(state, todayStr) {
  const canSeeEpi = hasPermission(state.user.cargo, 'accessEpi');
  const epis = state.epis || [];
  const epiSaidas = state.epiSaidas || [];
  const epiEntradas = state.epiEntradas || [];
  const epiKits = state.epiKits || [];

  const saidasHoje = epiSaidas.filter((n) => toLocalDateKey(n.data_saida) === todayStr);
  const entradasHoje = epiEntradas.filter(
    (e) => toLocalDateKey(e.data_entrada) === todayStr
  );

  const episBaixo = epis.filter(
    (e) => Number(e.quantidade_atual) > 0 && Number(e.quantidade_atual) <= Number(e.quantidade_minima || 0)
  ).length;
  const episZerado = epis.filter((e) => Number(e.quantidade_atual) <= 0).length;

  const totalUnidadesEntregues = epiSaidas.reduce(
    (acc, nota) =>
      acc + (nota.itens || []).reduce((s, it) => s + (Number(it.quantidade) || 0), 0),
    0
  );

  const totalGastoAcumulado = epiEntradas.reduce((acc, ent) => {
    const val =
      ent.valor_total !== undefined && ent.valor_total !== null
        ? Number(ent.valor_total) || 0
        : (Number(ent.quantidade) || 0) * (Number(ent.valor_unitario) || 0);
    return acc + val;
  }, 0);

  const gastoHoje = entradasHoje.reduce((acc, ent) => {
    const val =
      ent.valor_total !== undefined && ent.valor_total !== null
        ? Number(ent.valor_total) || 0
        : (Number(ent.quantidade) || 0) * (Number(ent.valor_unitario) || 0);
    return acc + val;
  }, 0);

  return `
    <div class="metrics-strip">
      <div class="metric-card">
        <span class="metric-card__label">Saídas de EPI Hoje</span>
        <strong class="metric-card__value mono">${saidasHoje.length}</strong>
      </div>
      <div class="metric-card">
        <span class="metric-card__label">Total de Notas de EPI</span>
        <strong class="metric-card__value mono">${epiSaidas.length}</strong>
      </div>
      <div class="metric-card">
        <span class="metric-card__label">EPIs no Catálogo</span>
        <strong class="metric-card__value mono">${epis.length}</strong>
      </div>
      <div class="metric-card">
        <span class="metric-card__label">Entradas de EPI Hoje</span>
        <strong class="metric-card__value mono">${entradasHoje.length}</strong>
      </div>
    </div>

    <div class="settings-grid">
      <div class="panel panel--padded">
        <div class="section-head">
          <h2>Resumo de SMS (EPIs)</h2>
        </div>
        <div class="report-list">
          <div class="report-row">
            <span class="cell-secondary">EPIs em estoque baixo</span>
            <strong class="mono status-pill status-pill--warning">${episBaixo}</strong>
          </div>
          <div class="report-row">
            <span class="cell-secondary">EPIs zerados</span>
            <strong class="mono status-pill status-pill--danger">${episZerado}</strong>
          </div>
          <div class="report-row">
            <span class="cell-secondary">Kits pré-prontos</span>
            <strong class="mono">${epiKits.length}</strong>
          </div>
          <div class="report-row">
            <span class="cell-secondary">Total de unidades entregues</span>
            <strong class="mono">${escapeHtml(formatNumber(totalUnidadesEntregues))}</strong>
          </div>
        </div>
        ${
          canSeeEpi
            ? `
          <div style="margin-top: 14px;">
            <button type="button" class="btn btn--secondary btn--sm" id="btn-rel-ir-epi">
              Abrir Área de SMS
            </button>
          </div>
        `
            : ''
        }
      </div>

      <div class="panel panel--padded">
        <div class="section-head">
          <h2>Investimento em EPIs</h2>
        </div>
        <div class="report-list">
          <div class="report-row">
            <span class="cell-secondary">Total gasto acumulado (Entradas)</span>
            <strong class="mono">${escapeHtml(formatCurrency(totalGastoAcumulado))}</strong>
          </div>
          <div class="report-row">
            <span class="cell-secondary">Gasto hoje</span>
            <strong class="mono">${escapeHtml(formatCurrency(gastoHoje))}</strong>
          </div>
          <div class="report-row">
            <span class="cell-secondary">Total de entradas registradas</span>
            <strong class="mono">${epiEntradas.length}</strong>
          </div>
        </div>
      </div>

      <div class="panel settings-span-2">
        <div class="toolbar">
          <strong style="font-size: 14px;">Movimentações de EPI Hoje (${
            saidasHoje.length + entradasHoje.length
          })</strong>
        </div>
        ${
          !canSeeEpi
            ? `
          <div class="empty-state">
            <div class="empty-state__icon">${ICONS.epi}</div>
            <h3>Relatório detalhado de EPIs restrito ao SMS</h3>
            <p>Apenas Almoxarife, Técnico de Segurança e Admin possuem acesso completo às movimentações de EPIs.</p>
          </div>
        `
            : saidasHoje.length === 0 && entradasHoje.length === 0
            ? `
          <div class="empty-state">
            <div class="empty-state__icon">${ICONS.epi}</div>
            <h3>Sem movimentações de EPI hoje</h3>
            <p>As entregas e entradas de EPIs lançadas hoje aparecerão aqui.</p>
          </div>
        `
            : `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Hora</th>
                  <th>Tipo</th>
                  <th>Descrição</th>
                  <th>Responsável / Detalhe</th>
                </tr>
              </thead>
              <tbody>
                ${[
                  ...saidasHoje.map((n) => ({
                    date: n.data_saida,
                    created_at: n.created_at,
                    numero: n.numero,
                    kind: 'saida',
                    title: `EPI ${formatNotaNumero(n.numero)} (${(n.itens || []).length} ${
                      (n.itens || []).length === 1 ? 'EPI' : 'EPIs'
                    })${n.kit_nome ? ` • ${n.kit_nome}` : ''}`,
                    marca: null,
                    detail: (n.funcionario && n.funcionario.nome) || '—',
                  })),
                  ...entradasHoje.map((e) => ({
                    date: e.data_entrada,
                    created_at: e.created_at,
                    numero: 0,
                    kind: 'entrada',
                    title: `+${formatNumber(e.quantidade)} ${
                      (e.epi && e.epi.unidade) || 'un'
                    } ${(e.epi && e.epi.nome) || 'EPI'}${
                      e.epi && e.epi.tamanho ? ` (${e.epi.tamanho})` : ''
                    }`,
                    marca: (e.epi && e.epi.marca) || null,
                    detail: e.fornecedor || 'Entrada de EPI',
                  })),
                ]
                  .sort((a, b) => compareByDateTimeDesc(a, b, 'date'))
                  .map(
                    (row) => `
                  <tr>
                    <td class="mono text-nowrap">${escapeHtml(formatDateTime(row.date))}</td>
                    <td>
                      <span class="qty-chip ${
                        row.kind === 'entrada' ? 'qty-chip--in' : 'qty-chip--out'
                      }">
                        ${row.kind === 'entrada' ? 'Entrada' : 'Saída'}
                      </span>
                    </td>
                    <td class="cell-primary">
                      <span class="name-with-badge">
                        <span>${escapeHtml(row.title)}</span>
                        ${renderMarcaInline(row.marca)}
                      </span>
                    </td>
                    <td class="cell-secondary">${escapeHtml(row.detail)}</td>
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
// ABA 3: TUBOS
// ============================================================================

function renderRelatorioTubosMarkup(state, todayStr, matCategorias, tubosList) {
  const tuboIds = new Set(tubosList.map((m) => m.id));
  const saldoTotal = tubosList.reduce((acc, m) => acc + (Number(m.quantidade_atual) || 0), 0);
  const tubosBaixo = tubosList.filter(
    (m) => Number(m.quantidade_atual) > 0 && Number(m.quantidade_atual) <= Number(m.quantidade_minima || 0)
  ).length;
  const tubosZerado = tubosList.filter((m) => Number(m.quantidade_atual) <= 0).length;

  const entradasTubos = (state.movimentacoes || []).filter(
    (e) => e.tipo === 'entrada' && tuboIds.has(e.material_id)
  );
  const entradasTubosHoje = entradasTubos.filter(
    (e) => toLocalDateKey(e.data_movimentacao) === todayStr
  );

  const saidasTubosEventos = [];
  (state.saidas || []).forEach((nota) => {
    const itensTubo = (nota.itens || []).filter((it) => tuboIds.has(it.material_id));
    if (itensTubo.length === 0) return;
    itensTubo.forEach((it) => {
      const mat = it.material || tubosList.find((m) => m.id === it.material_id) || {};
      saidasTubosEventos.push({
        date: nota.data_saida,
        created_at: nota.created_at,
        numero: nota.numero,
        kind: 'saida',
        title: `-${formatNumber(it.quantidade)} ${mat.unidade || 'un'} ${mat.nome || 'Item'}`,
        marca: mat.marca || null,
        detail: `${formatNotaNumero(nota.numero)} • ${
          (nota.funcionario && nota.funcionario.nome) || 'Colaborador'
        }`,
      });
    });
  });

  const saidasTubosHoje = saidasTubosEventos.filter(
    (ev) => toLocalDateKey(ev.date) === todayStr
  );

  const movsRecentes = [
    ...saidasTubosEventos,
    ...entradasTubos.map((e) => {
      const mat = e.material || tubosList.find((m) => m.id === e.material_id) || {};
      return {
        date: e.data_movimentacao,
        created_at: e.created_at,
        numero: 0,
        kind: 'entrada',
        title: `+${formatNumber(e.quantidade)} ${mat.unidade || 'un'} ${mat.nome || 'Item'}`,
        marca: mat.marca || null,
        detail: e.fornecedor || 'Entrada no estoque',
      };
    }),
  ]
    .sort((a, b) => compareByDateTimeDesc(a, b, 'date'))
    .slice(0, 30);

  return `
    <div class="metrics-strip">
      <div class="metric-card">
        <span class="metric-card__label">Itens de Tubos</span>
        <strong class="metric-card__value mono">${tubosList.length}</strong>
      </div>
      <div class="metric-card">
        <span class="metric-card__label">Saldo Total</span>
        <strong class="metric-card__value mono">${escapeHtml(formatNumber(saldoTotal))}</strong>
      </div>
      <div class="metric-card">
        <span class="metric-card__label">Saídas Hoje</span>
        <strong class="metric-card__value mono">${saidasTubosHoje.length}</strong>
      </div>
      <div class="metric-card">
        <span class="metric-card__label">Entradas Hoje</span>
        <strong class="metric-card__value mono">${entradasTubosHoje.length}</strong>
      </div>
    </div>

    <div class="settings-grid">
      <div class="panel panel--padded settings-span-2">
        <div class="section-head">
          <h2>Resumo — Tubos</h2>
        </div>
        <div class="report-list">
          <div class="report-row">
            <span class="cell-secondary">Itens em estoque baixo</span>
            <strong class="mono status-pill status-pill--warning">${tubosBaixo}</strong>
          </div>
          <div class="report-row">
            <span class="cell-secondary">Itens zerados</span>
            <strong class="mono status-pill status-pill--danger">${tubosZerado}</strong>
          </div>
          <div class="report-row">
            <span class="cell-secondary">Total de saídas registradas</span>
            <strong class="mono">${saidasTubosEventos.length}</strong>
          </div>
          <div class="report-row">
            <span class="cell-secondary">Total de entradas registradas</span>
            <strong class="mono">${entradasTubos.length}</strong>
          </div>
        </div>
      </div>

      <div class="panel settings-span-2">
        <div class="toolbar">
          <strong style="font-size: 14px;">Posição Atual — Tubos (${tubosList.length})</strong>
        </div>
        ${
          tubosList.length === 0
            ? `
          <div class="empty-state">
            <div class="empty-state__icon">${ICONS.estoque}</div>
            <h3>Nenhum item de Tubos encontrado</h3>
            <p>Itens cadastrados com categoria, subcategoria, área ou nome contendo "Tubos" aparecerão automaticamente neste relatório.</p>
          </div>
        `
            : `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Material</th>
                  <th>Categoria</th>
                  <th class="col-num">Disponível</th>
                  <th class="col-num hide-sm">Mínimo</th>
                  <th>Situação</th>
                </tr>
              </thead>
              <tbody>
                ${tubosList
                  .map(
                    (item) => `
                  <tr>
                    <td>
                      <div class="cell-primary name-with-badge">
                        <span>${escapeHtml(item.nome)}</span>
                        ${renderMarcaInline(item.marca)}
                      </div>
                      ${
                        item.codigo
                          ? `<div class="cell-secondary mono">Cód.: ${escapeHtml(
                              item.codigo
                            )}</div>`
                          : ''
                      }
                    </td>
                    <td>${renderCategoriaSubcategoriaCell(item, matCategorias)}</td>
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
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        `
        }
      </div>

      <div class="panel settings-span-2">
        <div class="toolbar">
          <strong style="font-size: 14px;">Movimentações Recentes de Tubos (${movsRecentes.length})</strong>
        </div>
        ${
          movsRecentes.length === 0
            ? `
          <div class="empty-state">
            <div class="empty-state__icon">${ICONS.relatorio}</div>
            <h3>Sem movimentações de Tubos</h3>
            <p>Entradas e saídas de itens da área de Tubos aparecerão aqui.</p>
          </div>
        `
            : `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Data / Hora</th>
                  <th>Tipo</th>
                  <th>Item / Quantidade</th>
                  <th>Origem / Destino</th>
                </tr>
              </thead>
              <tbody>
                ${movsRecentes
                  .map(
                    (row) => `
                  <tr>
                    <td class="mono text-nowrap">${escapeHtml(formatDateTime(row.date))}</td>
                    <td>
                      <span class="qty-chip ${
                        row.kind === 'entrada' ? 'qty-chip--in' : 'qty-chip--out'
                      }">
                        ${row.kind === 'entrada' ? 'Entrada' : 'Saída'}
                      </span>
                    </td>
                    <td class="cell-primary">
                      <span class="name-with-badge">
                        <span>${escapeHtml(row.title)}</span>
                        ${renderMarcaInline(row.marca)}
                      </span>
                    </td>
                    <td class="cell-secondary">${escapeHtml(row.detail)}</td>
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
