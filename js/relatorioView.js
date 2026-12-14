/**
 * Módulo Relatório — Indicadores consolidados de Saídas, Entradas e EPIs.
 */

import { ICONS } from './icons.js';
import { hasPermission } from './roles.js';
import {
  escapeHtml,
  formatNumber,
  formatDateTime,
  compareByDateTimeDesc,
  renderMarcaInline,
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

export function renderRelatorioView(container, { state, onRefresh, onNavigate }) {
  const notas = state.saidas || [];
  const entradas = (state.movimentacoes || []).filter((m) => m.tipo === 'entrada');
  const todayStr = toLocalDateKey(new Date());

  const notasHojeList = notas.filter((n) => toLocalDateKey(n.data_saida) === todayStr);
  const entradasHojeList = entradas.filter(
    (e) => toLocalDateKey(e.data_movimentacao) === todayStr
  );

  const totalItensSaidas = notas.reduce(
    (acc, n) => acc + (Array.isArray(n.itens) ? n.itens.length : 0),
    0
  );
  const notasAssinadas = notas.filter((n) => n.assinada && !n.continua).length;
  const notasContinuas = notas.filter((n) => n.assinada && n.continua).length;
  const notasNaoAssinadas = notas.filter((n) => !n.assinada).length;
  const notasComDevolucao = notas.filter((n) =>
    (n.itens || []).some((i) => (Number(i.quantidade_devolvida) || 0) > 0)
  ).length;
  const notasComFoto = notas.filter((n) => Boolean(n.foto_assinatura_url)).length;

  const canSeeEpi = hasPermission(state.user.cargo, 'accessEpi');
  const epiSaidas = state.epiSaidas || [];
  const epiSaidasHoje = epiSaidas.filter(
    (n) => toLocalDateKey(n.data_saida) === todayStr
  ).length;
  const episTotal = (state.epis || []).length;
  const epiKitsTotal = (state.epiKits || []).length;

  container.innerHTML = `
    <section class="page">
      <div class="page-header page-header--stacked">
        <h1 class="page-title">Relatório</h1>
        <div class="page-actions">
          <button type="button" class="btn btn--secondary" id="btn-refresh-relatorio">
            <span class="btn__icon">${ICONS.refresh}</span>
            <span>Atualizar</span>
          </button>
        </div>
      </div>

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
              <span class="cell-secondary">Notas Assinadas (concluídas)</span>
              <strong class="mono status-pill status-pill--ok">${notasAssinadas}</strong>
            </div>
            <div class="report-row">
              <span class="cell-secondary">Notas em Contínuo (tempo indeterminado)</span>
              <strong class="mono status-pill status-pill--info">${notasContinuas}</strong>
            </div>
            <div class="report-row">
              <span class="cell-secondary">Notas com devolução registrada</span>
              <strong class="mono">${notasComDevolucao}</strong>
            </div>
            <div class="report-row">
              <span class="cell-secondary">Notas com foto anexada</span>
              <strong class="mono">${notasComFoto}</strong>
            </div>
            <div class="report-row">
              <span class="cell-secondary">Total de entradas registradas</span>
              <strong class="mono">${entradas.length}</strong>
            </div>
          </div>
          <div style="margin-top: 14px;">
            <button type="button" class="btn btn--secondary btn--sm" id="btn-rel-ir-saidas">
              Ver Notas de Saída
            </button>
          </div>
        </div>

        ${
          canSeeEpi
            ? `
          <div class="panel panel--padded">
            <div class="section-head">
              <h2>Resumo de SMS (EPIs)</h2>
            </div>
            <div class="report-list">
              <div class="report-row">
                <span class="cell-secondary">Saídas de EPI hoje</span>
                <strong class="mono">${epiSaidasHoje}</strong>
              </div>
              <div class="report-row">
                <span class="cell-secondary">Total de notas de EPI</span>
                <strong class="mono">${epiSaidas.length}</strong>
              </div>
              <div class="report-row">
                <span class="cell-secondary">EPIs no Catálogo</span>
                <strong class="mono">${episTotal}</strong>
              </div>
              <div class="report-row">
                <span class="cell-secondary">Kits pré-prontos</span>
                <strong class="mono">${epiKitsTotal}</strong>
              </div>
            </div>
            <div style="margin-top: 14px;">
              <button type="button" class="btn btn--secondary btn--sm" id="btn-rel-ir-epi">
                Abrir Área de SMS
              </button>
            </div>
          </div>
        `
            : `
          <div class="panel panel--padded">
            <div class="section-head">
              <h2>Estoque de Materiais</h2>
            </div>
            <div class="report-list">
              <div class="report-row">
                <span class="cell-secondary">Materiais cadastrados</span>
                <strong class="mono">${state.materiais.length}</strong>
              </div>
              <div class="report-row">
                <span class="cell-secondary">Colaboradores ativos</span>
                <strong class="mono">${state.funcionarios.filter((f) => f.ativo).length}</strong>
              </div>
            </div>
            <div style="margin-top: 14px;">
              <button type="button" class="btn btn--secondary btn--sm" id="btn-rel-ir-estoque">
                Abrir Estoque
              </button>
            </div>
          </div>
        `
        }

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
              <p>As entradas e notas de saída lançadas hoje aparecerão aqui.</p>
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
                      signed: n.assinada,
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
                      <td class="mono text-nowrap">${escapeHtml(
                        formatDateTime(row.date)
                      )}</td>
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
    </section>
  `;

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
