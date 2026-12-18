/**
 * Estoque-App — Aplicação Principal (SPA)
 * Controle de Entradas e Saídas de Materiais no Almoxarifado.
 */

import {
  getSupabaseConfig,
  saveLocalSupabaseConfig,
  clearLocalSupabaseConfig,
} from './config.js';
import {
  ROLES,
  ROLE_LIST,
  EMPLOYEE_ROLE_SUGGESTIONS,
  getRoleInfo,
  isAppAdmin,
  hasPermission,
} from './roles.js';
import {
  initTheme,
  getThemePreference,
  getSystemTheme,
  setThemePreference,
  onThemeChange,
} from './theme.js';
import { ICONS } from './icons.js';
import {
  initDataService,
  getMode,
  enableDemoMode,
  disableDemoMode,
  resetDemoData,
  getCurrentUser,
  onAuthChange,
  signIn,
  signUp,
  signOut,
  listProfiles,
  updateUserRole,
  listFuncionarios,
  saveFuncionario,
  listMateriais,
  saveMaterial,
  deleteMaterial,
  listMovimentacoes,
  registrarMovimentacao,
  listNotasSaida,
  criarNotaSaida,
  atualizarNotaSaida,
  registrarDevolucaoNotaSaida,
  atualizarStatusContinuoNota,
  atualizarStatusFinalizadaNota,
  apagarNotaSaida,
  estornarMovimentacao,
  uploadNotaFoto,
  uploadMultiplasFotos,
  updateCatalogFoto,
  atualizarAssinaturaNota,
  listEpiBundle,
  listEpisReadOnly,
  listProducaoRequisicoes,
  listTubosBundle,
  listMaterialHistory,
  listCategoriasBundle,
} from './dataService.js';
import { renderEpiView, handleEpiShortcut } from './epiView.js';
import { renderRelatorioView } from './relatorioView.js';
import { renderProducaoView, handleProducaoShortcut } from './producaoView.js';
import { renderTubosEstoqueSection, handleTubosShortcut } from './tubosView.js';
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
  compareByDateTimeDesc,
  getInitials,
  renderRoleBadge,
  renderStockStatusBadge,
  renderMarcaInline,
  showToast,
  openModal,
  closeModal,
  isModalOpen,
  bindDoubleClickEdit,
  openPhotosLightboxModal,
  bindSwipeTabs,
  applyTabSlideAnimation,
  openRowActionMenu,
  closeRowActionMenu,
} from './ui.js';

const SIDENAV_EXPANDED_KEY = 'estoque_app_sidenav_expanded';

function getTodayLocalDateKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getCurrentLocalMonthKey(date = new Date()) {
  return getTodayLocalDateKey(date).slice(0, 7);
}

const INITIAL_TODAY_KEY = getTodayLocalDateKey();
const INITIAL_MONTH_KEY = getCurrentLocalMonthKey();

const state = {
  user: null,
  authTab: 'login', // 'login' | 'signup'
  route: 'saidas', // 'saidas' | 'producao' | 'estoque' | 'epi' | 'funcionarios' | 'relatorio' | 'configuracoes'
  saidasSubTab: 'nao_assinadas', // 'nao_assinadas' | 'assinadas' | 'continuo' | 'finalizadas'
  producaoSubTab: 'requisicoes', // 'requisicoes' | 'estoque' | 'colaboradores'
  producaoEstoqueSubTab: 'materiais', // 'materiais' | 'epis'
  estoqueAreaTab: 'materiais', // 'materiais' | 'tubos'
  estoqueSubTab: 'materiais', // 'materiais' | 'entradas'
  tubosSubTab: 'itens', // 'itens' | 'entradas' | 'saidas'
  epiSubTab: 'catalogo', // 'catalogo' | 'kits' | 'saidas' | 'gastos'
  relatorioSubTab: 'materiais', // 'materiais' | 'epis' | 'tubos'
  sidenavExpanded: localStorage.getItem(SIDENAV_EXPANDED_KEY) === 'true',
  mobileNavOpen: false,
  loading: false,

  // PWA (App instalável — PC e Celular)
  deferredInstallPrompt: window.__deferredInstallPrompt || null,
  pwaInstalled:
    Boolean(window.__pwaInstalled) ||
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: window-controls-overlay)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    Boolean(window.navigator.standalone),

  // Dados em memória
  materiais: [],
  funcionarios: [],
  movimentacoes: [],
  saidas: [],
  saidasLegacyMode: false,
  assinaturaSupported: true,
  devolucaoContinuoSupported: true,
  finalizadaSupported: true,
  itemFotoObsSupported: true,
  expandedNotaIds: new Set(),
  epis: [],
  epiEntradas: [],
  epiKits: [],
  epiSaidas: [],
  epiSchemaReady: true,
  epiPrecosFotosReady: true,
  epiItemFotoObsReady: true,
  expandedEpiNotaIds: new Set(),
  tubos: [],
  tuboMovimentacoes: [],
  tubosSchemaReady: true,
  requisicoes: [],
  requisicoesSchemaReady: true,
  expandedReqIds: new Set(),
  categorias: [],
  categoriasSchemaReady: true,
  expandedMaterialCatIds: new Set(),
  expandedEpiCatIds: new Set(),
  expandedTuboCatIds: new Set(),
  selectedMaterialId: null,
  selectedEpiId: null,
  selectedTuboId: null,
  selectedNotaId: null,
  selectedFuncId: null,
  profiles: [],

  // Filtros
  filters: {
    saidasSearch: '',
    saidasFuncionario: 'all',
    saidasDateMode: 'all', // 'all' | 'today' | 'day' | 'month' | 'range'
    saidasDateValue: INITIAL_TODAY_KEY,
    saidasMonthValue: INITIAL_MONTH_KEY,
    saidasDateStart: INITIAL_TODAY_KEY,
    saidasDateEnd: INITIAL_TODAY_KEY,
    finalizadasDateMode: 'today', // Padrão sempre 'today' (dia atual) para Notas Finalizadas
    finalizadasDateValue: INITIAL_TODAY_KEY,
    finalizadasMonthValue: INITIAL_MONTH_KEY,
    finalizadasDateStart: INITIAL_TODAY_KEY,
    finalizadasDateEnd: INITIAL_TODAY_KEY,
    estoqueSearch: '',
    estoqueStatus: 'all',
    estoqueCategoriaId: 'all',
    estoqueSubcategoriaId: null,
    entradasSearch: '',
    tubosSearch: '',
    tubosStatus: 'all',
    tubosCategoriaId: 'all',
    tubosSubcategoriaId: null,
    tubosMovSearch: '',
    funcionariosSearch: '',
    funcionariosStatus: 'active',
    epiSearch: '',
    epiStatus: 'all',
    epiCategoriaId: 'all',
    epiSubcategoriaId: null,
    epiSaidasSearch: '',
    reqSearch: '',
    reqStatus: 'all',
    prodEstoqueSearch: '',
    prodEstoqueStatus: 'all',
    prodEstoqueCatId: 'all',
    prodEstoqueSubId: null,
    prodColabSearch: '',
    prodColabEncarregado: 'all',
  },
};

// ============================================================================
// INICIALIZAÇÃO, PWA (PC E CELULAR) E ROTEAMENTO
// ============================================================================

function getDevicePlatform() {
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    return 'ios';
  }
  if (/Android/i.test(ua)) {
    return 'android';
  }
  return 'pc';
}

function isRunningAsInstalledPwa() {
  return (
    Boolean(window.__pwaInstalled) ||
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: window-controls-overlay)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    Boolean(window.navigator.standalone)
  );
}

function syncSidenavInstallBtn() {
  const btn = document.getElementById('btn-sidenav-install-pwa');
  if (!btn) return;
  const canQuickInstall = !state.pwaInstalled && Boolean(state.deferredInstallPrompt);
  btn.hidden = !canQuickInstall;
}

async function triggerPwaInstall(onAfter = null) {
  const promptEvent = state.deferredInstallPrompt || window.__deferredInstallPrompt;
  if (!promptEvent) {
    openPwaInstallGuideModal();
    return;
  }

  state.deferredInstallPrompt = promptEvent;
  try {
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    if (outcome === 'accepted') {
      state.deferredInstallPrompt = null;
      window.__deferredInstallPrompt = null;
      syncSidenavInstallBtn();
      if (typeof onAfter === 'function') onAfter();
    }
  } catch {
    openPwaInstallGuideModal();
  }
}

function openPwaInstallGuideModal() {
  const platform = getDevicePlatform();
  openModal({
    title: 'Como instalar o Estoque-App',
    subtitle: 'Instale como aplicativo nativo no PC (Windows, Mac ou Linux) ou no celular.',
    size: 'md',
    bodyHtml: `
      <div class="pwa-guide-grid">
        <div class="pwa-guide-card ${platform === 'pc' ? 'pwa-guide-card--active' : ''}">
          <div class="pwa-guide-card__head">
            <span class="pwa-guide-card__icon">${ICONS.monitor}</span>
            <strong>Computador (PC / Mac / Linux)</strong>
          </div>
          <ol class="pwa-guide-list">
            <li>
              <strong>Google Chrome / Microsoft Edge / Brave:</strong> clique no ícone de
              <strong>instalar</strong> (monitor com seta) na extremidade direita da barra de endereço,
              ou abra o menu <code>⋮</code> → <strong>Salvar e compartilhar</strong> (ou <strong>Aplicativos</strong>) →
              <strong>Instalar Estoque-App</strong>.
            </li>
            <li>
              <strong>Safari (Mac):</strong> no menu superior, clique em <strong>Arquivo</strong> →
              <strong>Adicionar ao Dock</strong>.
            </li>
          </ol>
          <p class="cell-secondary">
            Após instalar, o Estoque-App abre em janela própria e ganha atalho na Área de Trabalho e no Menu Iniciar / Barra de Tarefas.
          </p>
        </div>

        <div class="pwa-guide-card ${platform !== 'pc' ? 'pwa-guide-card--active' : ''}">
          <div class="pwa-guide-card__head">
            <span class="pwa-guide-card__icon">${ICONS.smartphone}</span>
            <strong>Celular (Android / iPhone)</strong>
          </div>
          <ol class="pwa-guide-list">
            <li>
              <strong>Android (Chrome / Samsung Internet):</strong> abra o menu <code>⋮</code> do navegador
              e toque em <strong>Instalar aplicativo</strong> ou <strong>Adicionar à tela inicial</strong>.
            </li>
            <li>
              <strong>iPhone / iPad (Safari):</strong> toque no botão <strong>Compartilhar</strong>
              e escolha <strong>Adicionar à Tela de Início</strong>.
            </li>
          </ol>
        </div>
      </div>

      <div class="modal__footer">
        <button type="button" class="btn btn--primary" id="pwa-guide-close">Entendi</button>
      </div>
    `,
    onMount(modal) {
      modal.querySelector('#pwa-guide-close').addEventListener('click', () => closeModal());
    },
  });
}

function initPwaSupport() {
  if ('serviceWorker' in navigator) {
    const registerSw = () => {
      navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
        // Silencioso em ambientes que não suportam SW
      });
    };
    if (document.readyState === 'complete') {
      registerSw();
    } else {
      window.addEventListener('load', registerSw);
    }
  }

  // Aproveita o evento capturado cedo no index.html (muito comum no PC / Chrome / Edge)
  if (window.__deferredInstallPrompt && !state.deferredInstallPrompt) {
    state.deferredInstallPrompt = window.__deferredInstallPrompt;
  }
  state.pwaInstalled = isRunningAsInstalledPwa();

  const standaloneMq = window.matchMedia('(display-mode: standalone)');
  if (typeof standaloneMq.addEventListener === 'function') {
    standaloneMq.addEventListener('change', (ev) => {
      if (ev.matches) {
        state.pwaInstalled = true;
        state.deferredInstallPrompt = null;
        window.__deferredInstallPrompt = null;
        syncSidenavInstallBtn();
        if (state.user && state.route === 'configuracoes') renderMainView();
      }
    });
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
    window.__deferredInstallPrompt = e;
    syncSidenavInstallBtn();
    if (state.user && state.route === 'configuracoes') {
      renderMainView();
    }
  });

  window.addEventListener('appinstalled', () => {
    state.pwaInstalled = true;
    window.__pwaInstalled = true;
    state.deferredInstallPrompt = null;
    window.__deferredInstallPrompt = null;
    syncSidenavInstallBtn();
    const isPc = getDevicePlatform() === 'pc';
    showToast(
      isPc
        ? 'Estoque-App instalado no computador!'
        : 'Estoque-App instalado na tela inicial!',
      'success'
    );
    if (state.user && state.route === 'configuracoes') {
      renderMainView();
    }
  });
}

function parseRouteFromHash() {
  const hash = (window.location.hash || '').replace(/^#\/?/, '').trim();
  if (hash === 'colaboradores') return 'funcionarios';
  if (hash === 'sms') return 'epi';
  if (hash === 'relatorios') return 'relatorio';
  const valid = [
    'saidas',
    'producao',
    'estoque',
    'epi',
    'funcionarios',
    'relatorio',
    'configuracoes',
  ];
  return valid.includes(hash) ? hash : 'saidas';
}

function syncSideNavDom() {
  const shell = document.querySelector('.app-shell');
  if (!shell) return;

  shell.classList.toggle('app-shell--expanded', state.sidenavExpanded);
  shell.classList.toggle('app-shell--mobile-open', state.mobileNavOpen);

  const toggleBtn = document.getElementById('sidenav-toggle');
  if (toggleBtn) {
    const expanded = window.innerWidth < 768 ? state.mobileNavOpen : state.sidenavExpanded;
    toggleBtn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
    toggleBtn.setAttribute(
      'aria-label',
      expanded ? 'Recolher menu lateral' : 'Expandir menu lateral'
    );
    toggleBtn.setAttribute(
      'data-tooltip',
      expanded ? 'Recolher menu' : 'Expandir menu'
    );
  }
}

function navigateTo(route) {
  closeRowActionMenu();
  state.route = route;
  state.mobileNavOpen = false;
  if (window.location.hash !== `#${route}`) {
    window.location.hash = `#${route}`;
  }

  const shell = document.querySelector('.app-shell');
  if (shell && state.user) {
    syncSideNavDom();
    document.querySelectorAll('.sidenav__item[data-route]').forEach((btn) => {
      const isActive = btn.dataset.route === route;
      btn.classList.toggle('sidenav__item--active', isActive);
      btn.setAttribute('aria-current', isActive ? 'page' : 'false');
    });
    const mobileTitle = document.querySelector('.mobile-topbar__title');
    if (mobileTitle) mobileTitle.textContent = getRouteTitle(route);
    renderMainView();
    return;
  }

  renderApp();
}

function isEditableKeyboardTarget(target) {
  if (!target || typeof target !== 'object') return false;
  const tag = String(target.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return Boolean(target.isContentEditable);
}

function moveSelectedTableRow(selector, attrName, currentId, delta) {
  const rows = Array.from(document.querySelectorAll(selector));
  if (rows.length === 0) return null;
  let idx = rows.findIndex((r) => r.getAttribute(attrName) === currentId);
  if (idx === -1) {
    idx = delta > 0 ? 0 : rows.length - 1;
  } else {
    idx = Math.max(0, Math.min(rows.length - 1, idx + delta));
  }
  const nextRow = rows[idx];
  const nextId = nextRow.getAttribute(attrName);
  rows.forEach((r) => r.classList.toggle('is-selected', r === nextRow));
  nextRow.scrollIntoView({ block: 'nearest' });
  return nextId;
}

function initKeyboardShortcuts() {
  document.addEventListener('keydown', (e) => {
    if (!state.user) return;
    if (e.ctrlKey || e.altKey || e.metaKey) return;

    // Navegação por setas entre linhas selecionadas no catálogo (quando fora de inputs/modais)
    if (
      (e.key === 'ArrowDown' || e.key === 'ArrowUp') &&
      !isModalOpen() &&
      !isEditableKeyboardTarget(e.target)
    ) {
      const delta = e.key === 'ArrowDown' ? 1 : -1;
      if (
        state.route === 'estoque' &&
        state.estoqueAreaTab === 'tubos' &&
        state.tubosSubTab === 'itens'
      ) {
        const nextId = moveSelectedTableRow(
          'tr[data-tubo-row]',
          'data-tubo-row',
          state.selectedTuboId,
          delta
        );
        if (nextId) {
          e.preventDefault();
          state.selectedTuboId = nextId;
        }
        return;
      }
      if (
        state.route === 'estoque' &&
        state.estoqueAreaTab !== 'tubos' &&
        state.estoqueSubTab === 'materiais'
      ) {
        const nextId = moveSelectedTableRow(
          'tr[data-material-row]',
          'data-material-row',
          state.selectedMaterialId,
          delta
        );
        if (nextId) {
          e.preventDefault();
          state.selectedMaterialId = nextId;
        }
        return;
      }
      if (state.route === 'epi' && state.epiSubTab === 'catalogo') {
        const nextId = moveSelectedTableRow(
          'tr[data-epi-row]',
          'data-epi-row',
          state.selectedEpiId,
          delta
        );
        if (nextId) {
          e.preventDefault();
          state.selectedEpiId = nextId;
        }
        return;
      }
      if (state.route === 'funcionarios') {
        const nextId = moveSelectedTableRow(
          'tr[data-func-row]',
          'data-func-row',
          state.selectedFuncId,
          delta
        );
        if (nextId) {
          e.preventDefault();
          state.selectedFuncId = nextId;
        }
        return;
      }
      if (state.route === 'saidas') {
        const nextId = moveSelectedTableRow(
          '[data-nota-card]',
          'data-nota-card',
          state.selectedNotaId,
          delta
        );
        if (nextId) {
          e.preventDefault();
          state.selectedNotaId = nextId;
        }
        return;
      }
    }

    // Tecla Delete / Del: aciona Excluir (sempre com confirmação) no item selecionado
    if (e.key === 'Delete') {
      if (isModalOpen() || isEditableKeyboardTarget(e.target)) return;
      if (state.route === 'saidas') {
        const nota = state.saidas.find((n) => n.id === state.selectedNotaId);
        if (!nota) {
          showToast('Selecione uma nota para excluir/estornar com Delete.', 'info');
          return;
        }
        e.preventDefault();
        closeRowActionMenu();
        if (!hasPermission(state.user.cargo, 'reverseMovements')) {
          showToast('Seu cargo não tem permissão para apagar/estornar notas.', 'warning');
          return;
        }
        handleApagarNotaSaida(nota);
        return;
      }
      if (
        state.route === 'estoque' &&
        state.estoqueAreaTab === 'tubos' &&
        state.tubosSubTab === 'itens'
      ) {
        e.preventDefault();
        closeRowActionMenu();
        handleTubosShortcut('Delete', {
          state,
          onRefresh: (silent = false) => refreshDataAndRender(silent),
        });
        return;
      }
      if (
        state.route === 'estoque' &&
        state.estoqueAreaTab !== 'tubos' &&
        state.estoqueSubTab === 'materiais'
      ) {
        const mat = state.materiais.find((m) => m.id === state.selectedMaterialId);
        if (!mat) {
          showToast('Selecione um item da lista para excluir com Delete.', 'info');
          return;
        }
        e.preventDefault();
        closeRowActionMenu();
        if (!hasPermission(state.user.cargo, 'deleteRecords')) {
          showToast('Seu cargo não tem permissão para excluir materiais.', 'warning');
          return;
        }
        handleDeleteMaterial(mat);
        return;
      }
      if (state.route === 'epi' && hasPermission(state.user.cargo, 'accessEpi')) {
        e.preventDefault();
        closeRowActionMenu();
        handleEpiShortcut('Delete', {
          state,
          onRefresh: (silent = false) => refreshDataAndRender(silent),
        });
        return;
      }
      return;
    }

    if (e.key !== 'F2' && e.key !== 'F3') return;

    e.preventDefault();

    if (isModalOpen()) {
      const activeSaidaModal = document.querySelector('#modal-overlay .modal[data-f2-submit="1"]');
      if (activeSaidaModal) {
        // Nos formulários PDV (Saída/Entrada), F2 finaliza (tratado pelo próprio modal)
        return;
      }
      if (e.key === 'F2') {
        closeModal();
      }
      return;
    }

    closeRowActionMenu();

    switch (state.route) {
      case 'saidas':
        if (e.key === 'F2') {
          openMovimentacaoModal('saida');
        } else if (e.key === 'F3') {
          const nota = state.saidas.find((n) => n.id === state.selectedNotaId);
          if (nota && !nota.legacy) {
            openEditNotaSaida(nota);
          } else {
            showToast('Selecione uma nota da lista para editar com F3.', 'info');
          }
        }
        break;
      case 'estoque':
        if (state.estoqueAreaTab === 'tubos') {
          handleTubosShortcut(e.key, {
            state,
            onRefresh: (silent = false) => refreshDataAndRender(silent),
          });
        } else if (e.key === 'F2') {
          openMaterialModal();
        } else if (e.key === 'F3') {
          if (state.estoqueSubTab === 'materiais') {
            const mat = state.materiais.find((m) => m.id === state.selectedMaterialId);
            if (mat) {
              openMaterialModal(mat);
            } else {
              showToast('Selecione um material da lista para editar com F3.', 'info');
            }
          }
        }
        break;
      case 'funcionarios':
        if (e.key === 'F2') {
          openFuncionarioModal();
        } else if (e.key === 'F3') {
          const func = state.funcionarios.find((f) => f.id === state.selectedFuncId);
          if (func) {
            openFuncionarioModal(func, 'dados');
          } else {
            showToast('Selecione um colaborador da lista para editar com F3.', 'info');
          }
        }
        break;
      case 'epi':
        if (hasPermission(state.user.cargo, 'accessEpi')) {
          handleEpiShortcut(e.key, {
            state,
            onRefresh: (silent = false) => refreshDataAndRender(silent),
          });
        }
        break;
      case 'producao':
        if (hasPermission(state.user.cargo, 'accessProducao')) {
          handleProducaoShortcut(e.key, {
            state,
            onRefresh: (silent = false) => refreshDataAndRender(silent),
            onOpenColaborador: (func, tab, opts) => openFuncionarioModal(func, tab, opts),
          });
        }
        break;
      default:
        break;
    }
  });
}

async function bootstrap() {
  initTheme();
  initPwaSupport();
  initKeyboardShortcuts();
  onThemeChange(() => {
    if (state.user && state.route === 'configuracoes') {
      renderMainView();
    }
  });

  state.route = parseRouteFromHash();
  window.addEventListener('hashchange', () => {
    const next = parseRouteFromHash();
    if (next !== state.route) {
      state.route = next;
      state.mobileNavOpen = false;
      renderApp();
    }
  });

  try {
    initDataService();

    // Detecta retorno automático do link de verificação por e-mail do Supabase
    onAuthChange(async (event, profile) => {
      if (event === 'SIGNED_IN' && profile && !state.user) {
        state.user = profile;
        // Limpa tokens de verificação da URL mantendo o app em #saidas
        if (
          window.location.hash.includes('access_token=') ||
          window.location.search.includes('code=')
        ) {
          const cleanUrl = new URL('./', window.location.href).href + '#saidas';
          window.history.replaceState({}, document.title, cleanUrl);
        }
        try {
          await loadAllData();
          showToast('Conta verificada! Bem-vindo(a) ao Almoxarifado.', 'success');
        } catch (err) {
          showToast(err.message || 'Erro ao carregar dados.', 'error');
        }
        renderApp();
      }
    });

    state.user = await getCurrentUser();
    if (state.user) {
      await loadAllData();
    }
  } catch (err) {
    showToast(err.message || 'Erro ao inicializar o aplicativo.', 'error');
  }

  renderApp();
}

async function loadAllData() {
  state.loading = true;
  try {
    const canSeeEpi = state.user && hasPermission(state.user.cargo, 'accessEpi');
    const canSeeProducao = state.user && hasPermission(state.user.cargo, 'accessProducao');
    const [
      materiais,
      funcionarios,
      movimentacoes,
      notasResult,
      profiles,
      epiBundle,
      episReadOnly,
      catBundle,
      reqBundle,
      tubosBundle,
    ] = await Promise.all([
      listMateriais(),
      listFuncionarios(),
      listMovimentacoes('entrada'),
      listNotasSaida(),
      listProfiles(),
      canSeeEpi
        ? listEpiBundle()
        : Promise.resolve({
            epis: [],
            entradas: [],
            kits: [],
            saidas: [],
            schemaReady: true,
            precosFotosReady: true,
            itemFotoObsReady: true,
          }),
      !canSeeEpi && canSeeProducao ? listEpisReadOnly() : Promise.resolve([]),
      listCategoriasBundle(),
      canSeeProducao
        ? listProducaoRequisicoes()
        : Promise.resolve({ requisicoes: [], schemaReady: true }),
      listTubosBundle(),
    ]);
    state.materiais = materiais;
    state.funcionarios = funcionarios;
    state.movimentacoes = movimentacoes;
    state.saidas = notasResult.notas || [];
    state.saidasLegacyMode = Boolean(notasResult.legacyMode);
    state.assinaturaSupported = notasResult.assinaturaSupported !== false;
    state.devolucaoContinuoSupported = notasResult.devolucaoContinuoSupported !== false;
    state.finalizadaSupported = notasResult.finalizadaSupported !== false;
    state.itemFotoObsSupported = notasResult.itemFotoObsSupported !== false;
    state.profiles = profiles;
    state.epis = canSeeEpi ? epiBundle.epis || [] : episReadOnly || [];
    state.epiEntradas = epiBundle.entradas || [];
    state.epiKits = epiBundle.kits || [];
    state.epiSaidas = epiBundle.saidas || [];
    state.epiSchemaReady = epiBundle.schemaReady !== false;
    state.epiPrecosFotosReady = epiBundle.precosFotosReady !== false;
    state.epiItemFotoObsReady = epiBundle.itemFotoObsReady !== false;
    state.tubos = tubosBundle.tubos || [];
    state.tuboMovimentacoes = tubosBundle.movimentacoes || [];
    state.tubosSchemaReady = tubosBundle.schemaReady !== false;
    state.requisicoes = reqBundle.requisicoes || [];
    state.requisicoesSchemaReady = reqBundle.schemaReady !== false;
    state.categorias = catBundle.categorias || [];
    state.categoriasSchemaReady = catBundle.schemaReady !== false;

    // Atualiza o perfil atual caso o cargo tenha mudado no banco
    if (state.user) {
      const updated = profiles.find((p) => p.id === state.user.id);
      if (updated) {
        state.user = updated;
      }
    }
  } finally {
    state.loading = false;
  }
}

async function refreshDataAndRender(silent = false) {
  try {
    await loadAllData();
    renderApp();
    if (!silent) showToast('Dados atualizados.', 'success');
  } catch (err) {
    showToast(err.message || 'Erro ao atualizar dados.', 'error');
  }
}

// ============================================================================
// RENDERIZAÇÃO PRINCIPAL
// ============================================================================

function renderApp() {
  const root = document.getElementById('app');
  if (!root) return;

  if (!state.user) {
    renderAuthScreen(root);
    return;
  }

  const canSeeEpi = hasPermission(state.user.cargo, 'accessEpi');
  const canSeeProducao = hasPermission(state.user.cargo, 'accessProducao');
  if (state.route === 'epi' && !canSeeEpi) {
    state.route = 'saidas';
    window.location.hash = '#saidas';
  }
  if (state.route === 'producao' && !canSeeProducao) {
    state.route = 'saidas';
    window.location.hash = '#saidas';
  }

  const mode = getMode();
  const isExpanded = state.sidenavExpanded;

  root.innerHTML = `
    <div class="app-shell ${isExpanded ? 'app-shell--expanded' : ''} ${
    state.mobileNavOpen ? 'app-shell--mobile-open' : ''
  }">
      <div class="mobile-backdrop" id="mobile-backdrop" aria-hidden="true"></div>

      <aside class="sidenav" id="sidenav" aria-label="Navegação principal">
        <div class="sidenav__top">
          <button
            type="button"
            class="sidenav__toggle"
            id="sidenav-toggle"
            aria-label="${isExpanded ? 'Recolher menu lateral' : 'Expandir menu lateral'}"
            aria-expanded="${isExpanded ? 'true' : 'false'}"
            data-tooltip="${isExpanded ? 'Recolher menu' : 'Expandir menu'}"
          >
            <span class="sidenav__icon">${ICONS.menu}</span>
            <span class="sidenav__brand-text">Almoxarifado</span>
          </button>
        </div>

        <nav class="sidenav__nav">
          ${renderNavItem('saidas', 'Saídas', ICONS.saidas)}
          ${renderNavItem('estoque', 'Estoque', ICONS.estoque)}
          ${canSeeProducao ? renderNavItem('producao', 'Produção', ICONS.producao) : ''}
          ${canSeeEpi ? renderNavItem('epi', 'SMS', ICONS.epi) : ''}
          ${renderNavItem('funcionarios', 'Colaboradores', ICONS.funcionarios)}
          ${renderNavItem('relatorio', 'Relatórios', ICONS.relatorio)}
        </nav>

        <div class="sidenav__footer">
          <button
            type="button"
            class="sidenav__item sidenav__item--install"
            id="btn-sidenav-install-pwa"
            data-tooltip="${getDevicePlatform() === 'pc' ? 'Instalar no PC' : 'Instalar App'}"
            ${!state.pwaInstalled && state.deferredInstallPrompt ? '' : 'hidden'}
          >
            <span class="sidenav__icon">${ICONS.download}</span>
            <span class="sidenav__label">${
              getDevicePlatform() === 'pc' ? 'Instalar no PC' : 'Instalar App'
            }</span>
          </button>

          ${renderNavItem('configuracoes', 'Configurações', ICONS.configuracoes)}

          <div class="sidenav__divider"></div>

          <div class="sidenav__user" title="${escapeHtml(state.user.nome)} (${escapeHtml(
    getRoleInfo(state.user.cargo).label
  )})">
            <div class="avatar">${escapeHtml(getInitials(state.user.nome))}</div>
            <div class="sidenav__user-info">
              <span class="sidenav__user-name">${escapeHtml(state.user.nome)}</span>
              <span class="sidenav__user-role">${escapeHtml(
                getRoleInfo(state.user.cargo).shortLabel
              )}</span>
            </div>
            <button
              type="button"
              class="icon-btn sidenav__logout"
              id="btn-logout-sidebar"
              title="Sair da conta"
              aria-label="Sair da conta"
            >
              ${ICONS.logout}
            </button>
          </div>
        </div>
      </aside>

      <div class="app-workspace">
        <header class="mobile-topbar">
          <button
            type="button"
            class="icon-btn"
            id="mobile-menu-btn"
            aria-label="Abrir menu lateral"
          >
            ${ICONS.menu}
          </button>
          <span class="mobile-topbar__title">${escapeHtml(getRouteTitle(state.route))}</span>
          <span class="mobile-topbar__badge">${renderRoleBadge(state.user.cargo, {
            short: true,
          })}</span>
        </header>

        ${
          mode === 'demo'
            ? `
          <div class="demo-banner" role="region" aria-label="Aviso de modo demonstração">
            <div class="demo-banner__text">
              <span class="demo-banner__dot"></span>
              <span><strong>Modo Demonstração (Local)</strong> — Os dados ficam salvos apenas neste navegador até conectar o Supabase.</span>
            </div>
            <button type="button" class="btn btn--sm btn--ghost" id="btn-banner-connect">
              Conectar Supabase
            </button>
          </div>
        `
            : ''
        }

        <main class="main-content" id="main-content"></main>
      </div>
    </div>
  `;

  bindShellEvents();
  renderMainView();
}

function renderNavItem(routeId, label, iconSvg) {
  const active = state.route === routeId;
  return `
    <button
      type="button"
      class="sidenav__item ${active ? 'sidenav__item--active' : ''}"
      id="nav-${routeId}"
      data-route="${routeId}"
      data-tooltip="${escapeHtml(label)}"
      aria-current="${active ? 'page' : 'false'}"
    >
      <span class="sidenav__icon">${iconSvg}</span>
      <span class="sidenav__label">${escapeHtml(label)}</span>
    </button>
  `;
}

function getRouteTitle(route) {
  switch (route) {
    case 'saidas':
      return 'Saídas';
    case 'producao':
      return 'Produção';
    case 'estoque':
      return 'Estoque';
    case 'epi':
      return 'SMS';
    case 'funcionarios':
      return 'Colaboradores';
    case 'relatorio':
      return 'Relatórios';
    case 'configuracoes':
      return 'Configurações';
    default:
      return 'Almoxarifado';
  }
}

function bindShellEvents() {
  const toggleBtn = document.getElementById('sidenav-toggle');
  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      if (window.innerWidth < 768) {
        state.mobileNavOpen = !state.mobileNavOpen;
      } else {
        state.sidenavExpanded = !state.sidenavExpanded;
        localStorage.setItem(SIDENAV_EXPANDED_KEY, String(state.sidenavExpanded));
      }
      syncSideNavDom();
    });
  }

  const mobileBtn = document.getElementById('mobile-menu-btn');
  if (mobileBtn) {
    mobileBtn.addEventListener('click', () => {
      state.mobileNavOpen = true;
      syncSideNavDom();
    });
  }

  const backdrop = document.getElementById('mobile-backdrop');
  if (backdrop) {
    backdrop.addEventListener('click', () => {
      state.mobileNavOpen = false;
      syncSideNavDom();
    });
  }

  document.querySelectorAll('.sidenav__item[data-route]').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigateTo(btn.dataset.route);
    });
  });

  const sidenavInstallBtn = document.getElementById('btn-sidenav-install-pwa');
  if (sidenavInstallBtn) {
    sidenavInstallBtn.addEventListener('click', () => {
      triggerPwaInstall(() => {
        if (state.route === 'configuracoes') renderMainView();
      });
    });
  }

  const logoutBtn = document.getElementById('btn-logout-sidebar');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', handleLogout);
  }

  const bannerConnect = document.getElementById('btn-banner-connect');
  if (bannerConnect) {
    bannerConnect.addEventListener('click', openSupabaseConfigModal);
  }
}

async function handleLogout() {
  try {
    await signOut();
    state.user = null;
    state.materiais = [];
    state.funcionarios = [];
    state.movimentacoes = [];
    state.saidas = [];
    state.saidasLegacyMode = false;
    state.expandedNotaIds.clear();
    state.epis = [];
    state.epiEntradas = [];
    state.epiKits = [];
    state.epiSaidas = [];
    state.expandedEpiNotaIds.clear();
    state.tubos = [];
    state.tuboMovimentacoes = [];
    state.expandedTuboCatIds.clear();
    state.selectedTuboId = null;
    state.requisicoes = [];
    state.expandedReqIds.clear();
    state.categorias = [];
    state.expandedMaterialCatIds.clear();
    state.expandedEpiCatIds.clear();
    state.selectedMaterialId = null;
    state.selectedEpiId = null;
    state.profiles = [];
    closeRowActionMenu();
    showToast('Você saiu da sua conta.', 'info');
    renderApp();
  } catch (err) {
    showToast(err.message || 'Erro ao sair.', 'error');
  }
}

function renderMainView() {
  const container = document.getElementById('main-content');
  if (!container) return;

  closeRowActionMenu();
  const isWideCatalog =
    (state.route === 'estoque' &&
      ((state.estoqueAreaTab !== 'tubos' && state.estoqueSubTab === 'materiais') ||
        (state.estoqueAreaTab === 'tubos' && state.tubosSubTab === 'itens'))) ||
    (state.route === 'epi' && state.epiSubTab === 'catalogo');
  container.classList.toggle('main-content--wide', isWideCatalog);

  switch (state.route) {
    case 'saidas':
      renderSaidasView(container);
      break;
    case 'producao':
      if (hasPermission(state.user.cargo, 'accessProducao')) {
        renderProducaoView(container, {
          state,
          onRefresh: (silent = false) => refreshDataAndRender(silent),
          onOpenColaborador: (func, tab, opts) => openFuncionarioModal(func, tab, opts),
        });
      } else {
        renderSaidasView(container);
      }
      break;
    case 'estoque':
      renderEstoqueView(container);
      break;
    case 'epi':
      if (hasPermission(state.user.cargo, 'accessEpi')) {
        renderEpiView(container, {
          state,
          onRefresh: (silent = false) => refreshDataAndRender(silent),
        });
      } else {
        renderSaidasView(container);
      }
      break;
    case 'funcionarios':
      renderFuncionariosView(container);
      break;
    case 'relatorio':
      renderRelatorioView(container, {
        state,
        onRefresh: (silent = false) => refreshDataAndRender(silent),
        onNavigate: (r) => navigateTo(r),
      });
      break;
    case 'configuracoes':
      renderConfiguracoesView(container);
      break;
    default:
      renderSaidasView(container);
  }
}

// ============================================================================
// TELA DE AUTENTICAÇÃO (ENTRAR / CRIAR CONTA)
// ============================================================================

function renderAuthScreen(root) {
  const mode = getMode();
  const isSignup = state.authTab === 'signup';
  const unconfigured = mode === 'unconfigured';

  root.innerHTML = `
    <div class="auth-layout">
      <div class="auth-panel">
        <div class="auth-header">
          <div class="auth-logo">
            <span class="auth-logo__mark">${ICONS.estoque}</span>
            <div>
              <h1 class="auth-logo__title">Estoque-App</h1>
              <p class="auth-logo__subtitle">Controle de Entradas e Saídas do Almoxarifado</p>
            </div>
          </div>
        </div>

        ${
          unconfigured
            ? `
          <div class="setup-callout">
            <div class="setup-callout__head">
              <span class="setup-callout__icon">${ICONS.database}</span>
              <div>
                <strong>Banco de dados Supabase ainda não configurado</strong>
                <p>Informe a URL e a chave pública (anon) do seu Supabase ou teste agora no Modo Demonstração.</p>
              </div>
            </div>
            <div class="setup-callout__actions">
              <button type="button" class="btn btn--primary btn--sm" id="btn-auth-connect-sb">
                Conectar Supabase
              </button>
              <button type="button" class="btn btn--secondary btn--sm" id="btn-auth-start-demo">
                Testar Modo Demonstração
              </button>
            </div>
          </div>
        `
            : mode === 'demo'
            ? `
          <div class="setup-callout setup-callout--demo">
            <div class="setup-callout__head">
              <span class="setup-callout__icon">${ICONS.shield}</span>
              <div>
                <strong>Modo Demonstração ativo</strong>
                <p>Entre com <code>admin@gmail.com</code> / <code>123456</code> ou crie sua conta abaixo.</p>
              </div>
            </div>
            <div class="setup-callout__actions">
              <button type="button" class="btn btn--secondary btn--sm" id="btn-auth-connect-sb">
                Conectar Supabase real
              </button>
            </div>
          </div>
        `
            : ''
        }

        <div class="auth-tabs" role="tablist" aria-label="Acesso à conta">
          <button
            type="button"
            role="tab"
            id="tab-login"
            class="auth-tab ${!isSignup ? 'auth-tab--active' : ''}"
            aria-selected="${!isSignup}"
          >
            Entrar
          </button>
          <button
            type="button"
            role="tab"
            id="tab-signup"
            class="auth-tab ${isSignup ? 'auth-tab--active' : ''}"
            aria-selected="${isSignup}"
          >
            Criar Conta
          </button>
        </div>

        <form id="auth-form" class="form-stack" novalidate>
          ${
            isSignup
              ? `
            <div class="field">
              <label for="auth-nome" class="field__label">Nome</label>
              <input
                type="text"
                id="auth-nome"
                name="nome"
                class="input"
                placeholder="Seu nome completo"
                autocomplete="name"
                required
              />
            </div>
          `
              : ''
          }

          <div class="field">
            <label for="auth-email" class="field__label">Gmail</label>
            <input
              type="email"
              id="auth-email"
              name="email"
              class="input"
              placeholder="seunome@gmail.com"
              autocomplete="email"
              required
            />
          </div>

          <div class="field">
            <label for="auth-password" class="field__label">Senha</label>
            <div class="input-group">
              <input
                type="password"
                id="auth-password"
                name="password"
                class="input"
                placeholder="${isSignup ? 'Mínimo de 6 caracteres' : 'Digite sua senha'}"
                autocomplete="${isSignup ? 'new-password' : 'current-password'}"
                minlength="6"
                required
              />
              <button
                type="button"
                class="input-group__btn"
                id="toggle-password-visibility"
                aria-label="Mostrar ou ocultar senha"
              >
                ${ICONS.eye}
              </button>
            </div>
          </div>

          <div id="auth-feedback" class="form-feedback" aria-live="polite"></div>

          <button type="submit" class="btn btn--primary btn--full" id="auth-submit-btn">
            ${isSignup ? 'Criar Conta' : 'Entrar no Almoxarifado'}
          </button>
        </form>

        <p class="auth-footnote">
          ${
            isSignup
              ? 'O primeiro usuário cadastrado no Supabase recebe automaticamente o cargo <strong>Admin</strong>. Os demais cargos são atribuídos pelo Admin em Configurações.'
              : 'Tema sincronizado automaticamente com o padrão do seu dispositivo.'
          }
        </p>
      </div>
    </div>
  `;

  document.getElementById('tab-login').addEventListener('click', () => {
    state.authTab = 'login';
    renderAuthScreen(root);
  });
  document.getElementById('tab-signup').addEventListener('click', () => {
    state.authTab = 'signup';
    renderAuthScreen(root);
  });

  const connectBtn = document.getElementById('btn-auth-connect-sb');
  if (connectBtn) {
    connectBtn.addEventListener('click', openSupabaseConfigModal);
  }

  const demoBtn = document.getElementById('btn-auth-start-demo');
  if (demoBtn) {
    demoBtn.addEventListener('click', () => {
      enableDemoMode();
      showToast('Modo Demonstração ativado! Use admin@gmail.com / 123456 ou crie uma conta.', 'info');
      renderAuthScreen(root);
    });
  }

  const pwToggle = document.getElementById('toggle-password-visibility');
  const pwInput = document.getElementById('auth-password');
  if (pwToggle && pwInput) {
    pwToggle.addEventListener('click', () => {
      const showing = pwInput.type === 'text';
      pwInput.type = showing ? 'password' : 'text';
      pwToggle.innerHTML = showing ? ICONS.eye : ICONS.eyeOff;
    });
  }

  const form = document.getElementById('auth-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const feedback = document.getElementById('auth-feedback');
    const submitBtn = document.getElementById('auth-submit-btn');
    feedback.className = 'form-feedback';
    feedback.textContent = '';

    const email = document.getElementById('auth-email').value.trim();
    const password = document.getElementById('auth-password').value;
    const nomeEl = document.getElementById('auth-nome');
    const nome = nomeEl ? nomeEl.value.trim() : '';

    if (isSignup && !nome) {
      feedback.className = 'form-feedback form-feedback--error';
      feedback.textContent = 'Preencha seu nome.';
      return;
    }
    if (!email || !email.includes('@')) {
      feedback.className = 'form-feedback form-feedback--error';
      feedback.textContent = 'Informe um endereço de Gmail válido.';
      return;
    }
    if (!password || password.length < 6) {
      feedback.className = 'form-feedback form-feedback--error';
      feedback.textContent = 'A senha deve conter pelo menos 6 caracteres.';
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = isSignup ? 'Criando conta...' : 'Entrando...';

    try {
      const result = isSignup
        ? await signUp({ nome, email, password })
        : await signIn({ email, password });

      if (result.needsEmailConfirmation) {
        feedback.className = 'form-feedback form-feedback--success';
        feedback.textContent =
          'Conta criada! Verifique seu Gmail para confirmar o cadastro e depois faça login.';
        submitBtn.disabled = false;
        submitBtn.textContent = 'Criar Conta';
        return;
      }

      state.user = result.user;
      await loadAllData();
      showToast(`Bem-vindo(a), ${state.user.nome}!`, 'success');
      renderApp();
    } catch (err) {
      feedback.className = 'form-feedback form-feedback--error';
      feedback.textContent = err.message || 'Não foi possível concluir a operação.';
      submitBtn.disabled = false;
      submitBtn.textContent = isSignup ? 'Criar Conta' : 'Entrar no Almoxarifado';
    }
  });
}

// ============================================================================
// VIEW 1: SAÍDAS DE MATERIAIS
// ============================================================================

function formatNotaNumero(numero) {
  return `#${String(numero || 0).padStart(4, '0')}`;
}

function getNotaReturnSummary(nota) {
  const itens = Array.isArray(nota && nota.itens) ? nota.itens : [];
  let totalSaida = 0;
  let totalVolta = 0;
  let missingItemsCount = 0;

  itens.forEach((item) => {
    const saida = Number(item.quantidade) || 0;
    const volta = Math.min(saida, Math.max(0, Number(item.quantidade_devolvida) || 0));
    totalSaida += saida;
    totalVolta += volta;
    if (volta < saida) missingItemsCount += 1;
  });

  const hasAnyReturn = totalVolta > 0 || Boolean(nota && nota.devolucao_registrada_em);
  const isFullyReturned = itens.length > 0 && missingItemsCount === 0 && totalSaida > 0;
  const isPartialReturn = hasAnyReturn && !isFullyReturned;

  return {
    totalSaida: Number(totalSaida.toFixed(2)),
    totalVolta: Number(totalVolta.toFixed(2)),
    totalFalta: Number(Math.max(0, totalSaida - totalVolta).toFixed(2)),
    missingItemsCount,
    hasAnyReturn,
    isFullyReturned,
    isPartialReturn,
  };
}

function renderItemReturnStatusPill(item, isFinalizada = false) {
  const saida = Number(item.quantidade) || 0;
  const volta = Math.min(saida, Math.max(0, Number(item.quantidade_devolvida) || 0));
  const falta = Number(Math.max(0, saida - volta).toFixed(2));
  const unit = (item.material && item.material.unidade) || 'un';

  if (falta <= 0) {
    return '<span class="status-pill status-pill--ok">Devolvido</span>';
  }
  if (isFinalizada) {
    if (volta > 0) {
      return `<span class="status-pill status-pill--info">Consumido: ${escapeHtml(
        formatNumber(falta)
      )} ${escapeHtml(unit)}</span>`;
    }
    return `<span class="status-pill status-pill--muted">Consumido (${escapeHtml(
      formatNumber(saida)
    )} ${escapeHtml(unit)})</span>`;
  }
  if (volta > 0) {
    return `<span class="status-pill status-pill--warning">Falta: ${escapeHtml(
      formatNumber(falta)
    )} ${escapeHtml(unit)}</span>`;
  }
  return `<span class="status-pill status-pill--danger">Falta voltar (${escapeHtml(
    formatNumber(saida)
  )} ${escapeHtml(unit)})</span>`;
}

function buildNotaPreview(notaOrItens) {
  const isNota = notaOrItens && !Array.isArray(notaOrItens);
  const itens = isNota ? notaOrItens.itens || [] : notaOrItens || [];
  if (!Array.isArray(itens) || itens.length === 0) return 'Sem itens';

  const hasReturn =
    isNota &&
    (getNotaReturnSummary(notaOrItens).hasAnyReturn || Boolean(notaOrItens.finalizada));

  const names = itens
    .slice(0, 2)
    .map((i) => {
      const mat = i.material || {};
      const qty = formatNumber(i.quantidade);
      const nomeComMarca = `${mat.nome || 'Material'}${mat.marca ? ` • ${mat.marca}` : ''}`;
      if (hasReturn) {
        const volta = formatNumber(Number(i.quantidade_devolvida) || 0);
        return `${nomeComMarca} (Saída: ${qty} / Volta: ${volta})`;
      }
      return `${qty} ${mat.unidade || 'un'} ${nomeComMarca}`;
    })
    .join(', ');
  const extra = itens.length - 2;
  return extra > 0 ? `${names} +${extra}` : names;
}

function getSaidasDateFilterState(isFinalizadas) {
  return isFinalizadas
    ? {
        modeKey: 'finalizadasDateMode',
        dayKey: 'finalizadasDateValue',
        monthKey: 'finalizadasMonthValue',
        startKey: 'finalizadasDateStart',
        endKey: 'finalizadasDateEnd',
      }
    : {
        modeKey: 'saidasDateMode',
        dayKey: 'saidasDateValue',
        monthKey: 'saidasMonthValue',
        startKey: 'saidasDateStart',
        endKey: 'saidasDateEnd',
      };
}

function matchesSaidaDateFilter(nota, isFinalizadas) {
  const keys = getSaidasDateFilterState(isFinalizadas);
  const mode = state.filters[keys.modeKey] || (isFinalizadas ? 'today' : 'all');
  if (mode === 'all') return true;

  const rawDate = isFinalizadas ? nota.finalizada_em || nota.data_saida : nota.data_saida;
  const noteDay = getTodayLocalDateKey(rawDate);
  if (!noteDay) return false;

  if (mode === 'today') {
    return noteDay === getTodayLocalDateKey();
  }
  if (mode === 'day') {
    const targetDay = state.filters[keys.dayKey] || getTodayLocalDateKey();
    return noteDay === targetDay;
  }
  if (mode === 'month') {
    const targetMonth = state.filters[keys.monthKey] || getCurrentLocalMonthKey();
    return noteDay.startsWith(targetMonth);
  }
  if (mode === 'range') {
    const start = state.filters[keys.startKey] || '';
    const end = state.filters[keys.endKey] || '';
    if (start && noteDay < start) return false;
    if (end && noteDay > end) return false;
    return true;
  }
  return true;
}

function formatBrDateFromIsoKey(isoKey) {
  if (!isoKey || isoKey.length < 10) return '';
  const [y, m, d] = isoKey.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

function renderSaidasView(container, slideDirection = null) {
  closeRowActionMenu();
  const notas = state.saidas || [];
  const naoAssinadas = notas.filter((n) => !n.assinada && !n.finalizada);
  const assinadas = notas.filter(
    (n) => Boolean(n.assinada) && !n.continua && !n.finalizada
  );
  const continuas = notas.filter(
    (n) => Boolean(n.assinada) && Boolean(n.continua) && !n.finalizada
  );
  const finalizadas = notas.filter((n) => Boolean(n.finalizada));

  const validTabs = ['nao_assinadas', 'assinadas', 'continuo', 'finalizadas'];
  const activeTab = validTabs.includes(state.saidasSubTab)
    ? state.saidasSubTab
    : 'nao_assinadas';
  const isFinalizadasTab = activeTab === 'finalizadas';
  const baseList =
    activeTab === 'assinadas'
      ? assinadas
      : activeTab === 'continuo'
      ? continuas
      : isFinalizadasTab
      ? finalizadas
      : naoAssinadas;

  const dateKeys = getSaidasDateFilterState(isFinalizadasTab);
  const dateMode = state.filters[dateKeys.modeKey] || (isFinalizadasTab ? 'today' : 'all');
  const todayKey = getTodayLocalDateKey();
  const dateDayVal = state.filters[dateKeys.dayKey] || todayKey;
  const dateMonthVal = state.filters[dateKeys.monthKey] || getCurrentLocalMonthKey();
  const dateStartVal = state.filters[dateKeys.startKey] || todayKey;
  const dateEndVal = state.filters[dateKeys.endKey] || todayKey;

  const query = state.filters.saidasSearch.trim().toLowerCase();
  const funcFilter = state.filters.saidasFuncionario;

  const filtered = baseList
    .filter((nota) => {
      if (!matchesSaidaDateFilter(nota, isFinalizadasTab)) return false;
      if (funcFilter !== 'all' && nota.funcionario_id !== funcFilter) return false;
      if (!query) return true;
      const numStr = formatNotaNumero(nota.numero);
      const funcName = (nota.funcionario && nota.funcionario.nome) || '';
      const funcCargo = (nota.funcionario && nota.funcionario.cargo) || '';
      const obs = `${nota.observacao || ''} ${nota.devolucao_observacao || ''}`;
      const itensText = (nota.itens || [])
        .map(
          (i) =>
            `${(i.material && i.material.codigo) || ''} ${(i.material && i.material.nome) || ''} ${
              (i.material && i.material.marca) || ''
            }`
        )
        .join(' ');
      return `${numStr} ${nota.numero || ''} ${funcName} ${funcCargo} ${obs} ${itensText}`
        .toLowerCase()
        .includes(query);
    })
    .sort((a, b) =>
      compareByDateTimeDesc(
        a,
        b,
        isFinalizadasTab ? 'finalizada_em' : 'data_saida'
      )
    );

  const canDelete = hasPermission(state.user.cargo, 'reverseMovements');

  container.innerHTML = `
    <section class="page">
      <div class="page-header page-header--stacked">
        <h1 class="page-title">Saídas</h1>
      </div>

      ${
        state.saidasLegacyMode || !state.assinaturaSupported
          ? `
        <div class="demo-banner" style="border-radius: var(--radius-md); border: 1px solid var(--border);">
          <div class="demo-banner__text">
            <span class="demo-banner__dot"></span>
            <span>Execute o SQL <code>supabase/migration_epi_relatorio_assinatura.sql</code> no Supabase para ativar Assinatura e Foto nas notas.</span>
          </div>
        </div>
      `
          : !state.devolucaoContinuoSupported
          ? `
        <div class="demo-banner" style="border-radius: var(--radius-md); border: 1px solid var(--border);">
          <div class="demo-banner__text">
            <span class="demo-banner__dot"></span>
            <span>Execute o SQL <code>supabase/migration_devolucao_continuo.sql</code> no Supabase para ativar Devoluções e a aba Contínuo.</span>
          </div>
        </div>
      `
          : !state.finalizadaSupported
          ? `
        <div class="demo-banner" style="border-radius: var(--radius-md); border: 1px solid var(--border);">
          <div class="demo-banner__text">
            <span class="demo-banner__dot"></span>
            <span>Execute o SQL <code>supabase/migration_notas_finalizadas.sql</code> no Supabase para ativar a aba Finalizadas.</span>
          </div>
        </div>
      `
          : !state.itemFotoObsSupported
          ? `
        <div class="demo-banner" style="border-radius: var(--radius-md); border: 1px solid var(--border);">
          <div class="demo-banner__text">
            <span class="demo-banner__dot"></span>
            <span>Execute o SQL <code>supabase/migration_foto_material_item_obs.sql</code> no Supabase para salvar Foto do Material e Observações por item nas notas.</span>
          </div>
        </div>
      `
          : ''
      }

      <div class="top-tabs" role="tablist" aria-label="Status das Notas de Saída">
        <button
          type="button"
          role="tab"
          id="tab-notas-nao-assinadas"
          class="top-tab ${activeTab === 'nao_assinadas' ? 'top-tab--active' : ''}"
          data-saidas-tab="nao_assinadas"
          aria-selected="${activeTab === 'nao_assinadas'}"
        >
          Notas não Assinadas
          <span class="count-pill ${
            naoAssinadas.length > 0 ? 'count-pill--warn' : ''
          }">${naoAssinadas.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          id="tab-notas-assinadas"
          class="top-tab ${activeTab === 'assinadas' ? 'top-tab--active' : ''}"
          data-saidas-tab="assinadas"
          aria-selected="${activeTab === 'assinadas'}"
        >
          Notas Assinadas
          <span class="count-pill">${assinadas.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          id="tab-notas-continuo"
          class="top-tab ${activeTab === 'continuo' ? 'top-tab--active' : ''}"
          data-saidas-tab="continuo"
          aria-selected="${activeTab === 'continuo'}"
        >
          Contínuo
          <span class="count-pill ${
            continuas.length > 0 ? 'count-pill--info' : ''
          }">${continuas.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          id="tab-notas-finalizadas"
          class="top-tab ${activeTab === 'finalizadas' ? 'top-tab--active' : ''}"
          data-saidas-tab="finalizadas"
          aria-selected="${activeTab === 'finalizadas'}"
        >
          Finalizadas
          <span class="count-pill">${finalizadas.length}</span>
        </button>
      </div>

      <div class="panel" id="saidas-panel-body">
        <div class="panel-actions-bar">
          <button type="button" class="btn btn--primary" id="btn-nova-saida">
            <span class="btn__icon">${ICONS.plus}</span>
            <span>Registrar Saída</span>
            <kbd class="kbd-hint hide-sm">F2</kbd>
          </button>
          <button type="button" class="btn btn--secondary" id="btn-refresh-saidas" title="Atualizar lista">
            <span class="btn__icon">${ICONS.refresh}</span>
            <span>Atualizar</span>
          </button>
        </div>

        <div class="toolbar">
          <div class="search-box">
            <span class="search-box__icon">${ICONS.search}</span>
            <input
              type="search"
              id="filter-saidas-search"
              class="input input--search"
              placeholder="Buscar por nº da nota, material, código, colaborador, cargo ou observação..."
              value="${escapeHtml(state.filters.saidasSearch)}"
            />
          </div>
          <select id="filter-saidas-func" class="input select-compact" aria-label="Filtrar por colaborador">
            <option value="all">Todos os colaboradores</option>
            ${state.funcionarios
              .map(
                (f) => `
              <option value="${escapeHtml(f.id)}" ${
                  funcFilter === f.id ? 'selected' : ''
                }>
                ${escapeHtml(f.nome)}${f.cargo ? ` (${escapeHtml(f.cargo)})` : ''}
              </option>
            `
              )
              .join('')}
          </select>
        </div>

        <div class="saidas-date-bar" aria-label="Filtro por data">
          <div class="saidas-date-bar__controls">
            <span class="saidas-date-bar__label">
              <span class="btn__icon">${ICONS.calendar}</span>
              <span>Data:</span>
            </span>
            <select id="filter-saidas-date-mode" class="input select-compact" aria-label="Tipo de filtro de data">
              <option value="today" ${dateMode === 'today' ? 'selected' : ''}>Hoje (${escapeHtml(
                formatBrDateFromIsoKey(todayKey)
              )})</option>
              <option value="day" ${dateMode === 'day' ? 'selected' : ''}>Data específica</option>
              <option value="month" ${dateMode === 'month' ? 'selected' : ''}>Mês do ano</option>
              <option value="range" ${dateMode === 'range' ? 'selected' : ''}>Período (de/até)</option>
              <option value="all" ${dateMode === 'all' ? 'selected' : ''}>Todas as datas</option>
            </select>

            ${
              dateMode === 'day'
                ? `
              <input
                type="date"
                id="filter-saidas-date-day"
                class="input saidas-date-bar__input"
                value="${escapeHtml(dateDayVal)}"
                aria-label="Selecionar data específica"
              />
            `
                : ''
            }
            ${
              dateMode === 'month'
                ? `
              <input
                type="month"
                id="filter-saidas-date-month"
                class="input saidas-date-bar__input"
                value="${escapeHtml(dateMonthVal)}"
                aria-label="Selecionar mês do ano"
              />
            `
                : ''
            }
            ${
              dateMode === 'range'
                ? `
              <div class="saidas-date-bar__range">
                <input
                  type="date"
                  id="filter-saidas-date-start"
                  class="input saidas-date-bar__input"
                  value="${escapeHtml(dateStartVal)}"
                  aria-label="Data inicial"
                />
                <span class="cell-secondary">até</span>
                <input
                  type="date"
                  id="filter-saidas-date-end"
                  class="input saidas-date-bar__input"
                  value="${escapeHtml(dateEndVal)}"
                  aria-label="Data final"
                />
              </div>
            `
                : ''
            }
          </div>

          <div class="saidas-date-bar__quick">
            ${
              dateMode !== 'today'
                ? `<button type="button" class="btn btn--ghost btn--xs" id="btn-saidas-date-today">Hoje</button>`
                : ''
            }
            ${
              dateMode !== 'all'
                ? `<button type="button" class="btn btn--ghost btn--xs" id="btn-saidas-date-all">Ver todas</button>`
                : ''
            }
            <span class="cell-secondary mono saidas-date-bar__count">
              ${filtered.length} de ${baseList.length} ${baseList.length === 1 ? 'nota' : 'notas'}
            </span>
          </div>
        </div>

        ${
          filtered.length === 0
            ? `
          <div class="empty-state">
            <div class="empty-state__icon">${
              activeTab === 'continuo'
                ? ICONS.repeat
                : activeTab === 'finalizadas'
                ? ICONS.checkCircle
                : ICONS.receipt
            }</div>
            <h3>${
              activeTab === 'assinadas'
                ? 'Nenhuma nota assinada encontrada'
                : activeTab === 'continuo'
                ? 'Nenhuma nota em uso contínuo'
                : activeTab === 'finalizadas'
                ? 'Nenhuma nota finalizada'
                : 'Nenhuma nota pendente de assinatura'
            }</h3>
            <p>${
              baseList.length === 0
                ? activeTab === 'assinadas'
                  ? 'Quando uma nota for marcada como assinada, ela aparecerá aqui.'
                  : activeTab === 'continuo'
                  ? 'Clique em "Contínua" em uma nota assinada para movê-la para posse contínua (tempo indeterminado).'
                  : activeTab === 'finalizadas'
                  ? 'Notas com materiais devolvidos ou consumidos que forem finalizadas aparecerão aqui.'
                  : 'Todas as notas já foram assinadas ou ainda não há saídas registradas.'
                : 'Tente ajustar os filtros de busca.'
            }</p>
          </div>
        `
            : `
          <div class="notas-list" id="notas-list">
            ${filtered
              .map((nota) => {
                const func = nota.funcionario || {};
                const autor = nota.registrado_por_profile || {};
                const itens = nota.itens || [];
                const isExpanded = state.expandedNotaIds.has(nota.id);
                const isSelected = state.selectedNotaId === nota.id;
                const ret = getNotaReturnSummary(nota);
                const showReturnCols = ret.hasAnyReturn || Boolean(nota.finalizada);
                const itemCountLabel =
                  itens.length === 1 ? '1 item' : `${itens.length} itens`;
                return `
                  <article class="nota-card ${isExpanded ? 'nota-card--expanded' : ''} ${
                  isSelected ? 'is-selected' : ''
                }" data-nota-card="${escapeHtml(nota.id)}">
                    <div class="nota-card__header" title="Clique para selecionar (F3 editar / Del excluir) ou 2 cliques para editar">
                      <button
                        type="button"
                        class="nota-card__toggle"
                        data-toggle-nota="${escapeHtml(nota.id)}"
                        aria-expanded="${isExpanded ? 'true' : 'false'}"
                        aria-label="Expandir ou recolher itens da nota ${escapeHtml(
                          formatNotaNumero(nota.numero)
                        )}"
                      >
                        <span class="nota-card__chevron">${ICONS.chevronRight}</span>
                        <span class="nota-num mono">${escapeHtml(
                          formatNotaNumero(nota.numero)
                        )}</span>
                        <div class="nota-card__summary">
                          <div class="nota-card__title-row">
                            <span class="cell-primary">${escapeHtml(
                              func.nome || 'Colaborador não informado'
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
                              nota.finalizada
                                ? ret.isFullyReturned
                                  ? `<span class="status-pill status-pill--ok">Finalizada • Devolvido</span>`
                                  : ret.totalVolta > 0
                                  ? `<span class="status-pill status-pill--info">Finalizada • Parcial / Consumido</span>`
                                  : `<span class="status-pill status-pill--muted">Finalizada • Consumido</span>`
                                : `
                                  ${
                                    nota.continua
                                      ? `<span class="status-pill status-pill--info">Contínuo</span>`
                                      : ''
                                  }
                                  ${
                                    ret.isFullyReturned
                                      ? `<span class="status-pill status-pill--ok">Devolvido</span>`
                                      : ret.isPartialReturn
                                      ? `<span class="status-pill status-pill--warning">Parcial • Faltam ${
                                          ret.missingItemsCount
                                        } ${ret.missingItemsCount === 1 ? 'item' : 'itens'}</span>`
                                      : ''
                                  }
                                `
                            }
                            ${
                              nota.foto_assinatura_url
                                ? `<span class="status-pill status-pill--ok">Com foto</span>`
                                : ''
                            }
                          </div>
                          <div class="nota-card__preview">${escapeHtml(
                            buildNotaPreview(nota)
                          )}</div>
                        </div>
                      </button>

                      <div class="nota-card__right">
                        <span class="nota-card__date mono">${escapeHtml(
                          formatDateTime(nota.data_saida)
                        )}</span>
                        <div class="row-actions">
                          ${
                            !nota.assinada && !nota.finalizada
                              ? `
                            <button
                              type="button"
                              class="btn btn--xs btn--soft-success"
                              data-sign-nota="${escapeHtml(nota.id)}"
                              title="Marcar como assinada (opcionalmente anexar foto)"
                            >
                              <span class="btn__icon">${ICONS.checkCircle}</span>
                              <span>Assinar</span>
                            </button>
                          `
                              : ''
                          }
                          ${
                            nota.assinada && !nota.finalizada && !nota.legacy
                              ? `
                            <button
                              type="button"
                              class="btn btn--xs btn--soft-success"
                              data-devolver-nota="${escapeHtml(nota.id)}"
                              title="Informar itens devolvidos ou consumidos e finalizar a nota"
                            >
                              <span class="btn__icon">${ICONS.checkCircle}</span>
                              <span>Finalizar</span>
                            </button>
                          `
                              : ''
                          }
                          ${
                            nota.assinada && !nota.continua && !nota.finalizada && !nota.legacy
                              ? `
                            <button
                              type="button"
                              class="btn btn--xs btn--soft-info"
                              data-continua-nota="${escapeHtml(nota.id)}"
                              title="Enviar esta nota para a aba Contínuo (tempo indeterminado)"
                            >
                              <span class="btn__icon">${ICONS.repeat}</span>
                              <span>Contínua</span>
                            </button>
                          `
                              : ''
                          }
                          <button
                            type="button"
                            class="icon-btn item-more-btn"
                            data-nota-menu="${escapeHtml(nota.id)}"
                            title="Opções da nota"
                            aria-label="Opções da nota ${escapeHtml(
                              formatNotaNumero(nota.numero)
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
                                  <th>Código</th>
                                  <th>Material</th>
                                  <th class="text-right">${
                                    showReturnCols ? 'Saída / Volta' : 'Quantidade'
                                  }</th>
                                  ${showReturnCols ? '<th class="text-right">Situação</th>' : ''}
                                </tr>
                              </thead>
                              <tbody>
                                ${itens
                                  .map((item, idx) => {
                                    const mat = item.material || {};
                                    const volta = Number(item.quantidade_devolvida) || 0;
                                    const unit = mat.unidade || 'un';
                                    return `
                                      <tr>
                                        <td class="mono cell-secondary">${idx + 1}</td>
                                        <td class="mono cell-secondary">${escapeHtml(
                                          mat.codigo || '—'
                                        )}</td>
                                        <td class="cell-primary">
                                          <span class="name-with-badge">
                                            <span>${escapeHtml(
                                              mat.nome || 'Material removido'
                                            )}</span>
                                            ${renderMarcaInline(mat.marca)}
                                          </span>
                                        </td>
                                        <td class="mono text-right text-nowrap">
                                          ${
                                            showReturnCols
                                              ? `<span class="saida-volta-badge">Saída: <strong>${escapeHtml(
                                                  formatNumber(item.quantidade)
                                                )}</strong> / Volta: <strong>${escapeHtml(
                                                  formatNumber(volta)
                                                )}</strong> <span class="unit-label">${escapeHtml(
                                                  unit
                                                )}</span></span>`
                                              : `<span class="qty-chip qty-chip--out">-${escapeHtml(
                                                  formatNumber(item.quantidade)
                                                )} ${escapeHtml(unit)}</span>`
                                          }
                                        </td>
                                        ${
                                          showReturnCols
                                            ? `<td class="text-right text-nowrap">${renderItemReturnStatusPill(
                                                item,
                                                Boolean(nota.finalizada)
                                              )}</td>`
                                            : ''
                                        }
                                      </tr>
                                    `;
                                  })
                                  .join('')}
                              </tbody>
                            </table>
                          </div>

                          <div class="nota-card__meta">
                            <div class="nota-card__meta-info">
                              <span><strong>Colaborador:</strong> ${escapeHtml(
                                func.nome || '—'
                              )}${
                                func.cargo || func.setor
                                  ? ` (${escapeHtml(
                                      [func.cargo, func.setor].filter(Boolean).join(' • ')
                                    )})`
                                  : ''
                              }</span>
                              <span><strong>Registrado por:</strong> ${escapeHtml(
                                autor.nome || '—'
                              )}</span>
                              ${
                                nota.finalizada && nota.finalizada_em
                                  ? `<span><strong>Finalizada em:</strong> ${escapeHtml(
                                      formatDateTime(nota.finalizada_em)
                                    )}</span>`
                                  : ''
                              }
                              ${
                                nota.observacao
                                  ? `<span><strong>Obs.:</strong> ${escapeHtml(
                                      nota.observacao
                                    )}</span>`
                                  : ''
                              }
                              ${
                                nota.devolucao_observacao
                                  ? `<span><strong>Obs. Finalização:</strong> ${escapeHtml(
                                      nota.devolucao_observacao
                                    )}</span>`
                                  : ''
                              }
                            </div>
                            <button
                              type="button"
                              class="btn btn--xs btn--secondary"
                              data-open-nota="${escapeHtml(nota.id)}"
                            >
                              Abrir Nota Completa
                            </button>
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
    </section>
  `;

  const saidasPanel = document.getElementById('saidas-panel-body');
  if (slideDirection) {
    applyTabSlideAnimation(saidasPanel, slideDirection);
    const activeTabBtn = container.querySelector('.top-tab--active');
    if (activeTabBtn && typeof activeTabBtn.scrollIntoView === 'function') {
      activeTabBtn.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
    }
  }
  bindSwipeTabs(saidasPanel, {
    tabs: validTabs,
    currentTab: activeTab,
    onChangeTab: (nextTab, dir) => {
      state.saidasSubTab = nextTab;
      renderSaidasView(container, dir);
    },
  });

  document
    .getElementById('btn-refresh-saidas')
    .addEventListener('click', () => refreshDataAndRender());
  document
    .getElementById('btn-nova-saida')
    .addEventListener('click', () => openMovimentacaoModal('saida'));

  container.querySelectorAll('[data-saidas-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextTab = btn.dataset.saidasTab;
      if (nextTab === activeTab) return;
      const oldIdx = validTabs.indexOf(activeTab);
      const newIdx = validTabs.indexOf(nextTab);
      const dir = newIdx > oldIdx ? 'left' : 'right';
      state.saidasSubTab = nextTab;
      renderSaidasView(container, dir);
    });
  });

  const searchInput = document.getElementById('filter-saidas-search');
  searchInput.addEventListener('input', (e) => {
    state.filters.saidasSearch = e.target.value;
    renderSaidasView(container);
    const restored = document.getElementById('filter-saidas-search');
    if (restored) {
      restored.focus();
      restored.setSelectionRange(restored.value.length, restored.value.length);
    }
  });

  document.getElementById('filter-saidas-func').addEventListener('change', (e) => {
    state.filters.saidasFuncionario = e.target.value;
    renderSaidasView(container);
  });

  const dateModeSelect = document.getElementById('filter-saidas-date-mode');
  if (dateModeSelect) {
    dateModeSelect.addEventListener('change', (e) => {
      state.filters[dateKeys.modeKey] = e.target.value;
      renderSaidasView(container);
    });
  }
  const dateDayInput = document.getElementById('filter-saidas-date-day');
  if (dateDayInput) {
    dateDayInput.addEventListener('change', (e) => {
      state.filters[dateKeys.dayKey] = e.target.value || getTodayLocalDateKey();
      renderSaidasView(container);
    });
  }
  const dateMonthInput = document.getElementById('filter-saidas-date-month');
  if (dateMonthInput) {
    dateMonthInput.addEventListener('change', (e) => {
      state.filters[dateKeys.monthKey] = e.target.value || getCurrentLocalMonthKey();
      renderSaidasView(container);
    });
  }
  const dateStartInput = document.getElementById('filter-saidas-date-start');
  if (dateStartInput) {
    dateStartInput.addEventListener('change', (e) => {
      state.filters[dateKeys.startKey] = e.target.value;
      renderSaidasView(container);
    });
  }
  const dateEndInput = document.getElementById('filter-saidas-date-end');
  if (dateEndInput) {
    dateEndInput.addEventListener('change', (e) => {
      state.filters[dateKeys.endKey] = e.target.value;
      renderSaidasView(container);
    });
  }
  const btnDateToday = document.getElementById('btn-saidas-date-today');
  if (btnDateToday) {
    btnDateToday.addEventListener('click', () => {
      state.filters[dateKeys.modeKey] = 'today';
      renderSaidasView(container);
    });
  }
  const btnDateAll = document.getElementById('btn-saidas-date-all');
  if (btnDateAll) {
    btnDateAll.addEventListener('click', () => {
      state.filters[dateKeys.modeKey] = 'all';
      renderSaidasView(container);
    });
  }

  const selectNotaCard = (notaId) => {
    state.selectedNotaId = notaId;
    container.querySelectorAll('[data-nota-card]').forEach((c) => {
      c.classList.toggle('is-selected', c.dataset.notaCard === notaId);
    });
  };

  container.querySelectorAll('[data-toggle-nota]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.toggleNota;
      selectNotaCard(id);
      const card = container.querySelector(`[data-nota-card="${CSS.escape(id)}"]`);
      const expanded = state.expandedNotaIds.has(id);
      if (expanded) {
        state.expandedNotaIds.delete(id);
      } else {
        state.expandedNotaIds.add(id);
      }
      if (card) {
        card.classList.toggle('nota-card--expanded', !expanded);
      }
      btn.setAttribute('aria-expanded', !expanded ? 'true' : 'false');
    });
  });

  container.querySelectorAll('[data-sign-nota]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const nota = state.saidas.find((n) => n.id === btn.dataset.signNota);
      if (nota) openAssinarFotoModal(nota, { mode: 'sign' });
    });
  });

  container.querySelectorAll('[data-devolver-nota]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const nota = state.saidas.find((n) => n.id === btn.dataset.devolverNota);
      if (nota) openDevolucaoNotaModal(nota);
    });
  });

  container.querySelectorAll('[data-continua-nota]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const nota = state.saidas.find((n) => n.id === btn.dataset.continuaNota);
      if (nota) openConfirmarContinuaModal(nota, true);
    });
  });

  container.querySelectorAll('[data-open-nota]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nota = state.saidas.find((n) => n.id === btn.dataset.openNota);
      if (nota) openNotaSaidaModal(nota);
    });
  });

  // Botão padronizado 3 pontos verticais (Opções da Nota)
  container.querySelectorAll('[data-nota-menu]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const notaId = btn.dataset.notaMenu;
      const nota = state.saidas.find((n) => n.id === notaId);
      if (!nota) return;
      selectNotaCard(nota.id);
      openRowActionMenu({
        anchorEl: btn,
        items: [
          {
            label: 'Abrir nota completa',
            icon: ICONS.receipt,
            onClick: () => openNotaSaidaModal(nota),
          },
          {
            label: nota.foto_assinatura_url ? 'Ver / trocar foto' : 'Anexar foto',
            icon: ICONS.camera,
            onClick: () => openAssinarFotoModal(nota, { mode: 'photo' }),
          },
          ...(nota.finalizada && !nota.legacy
            ? [
                {
                  label: 'Editar devolução (o que voltou)',
                  icon: ICONS.edit,
                  shortcut: 'F3',
                  onClick: () => openDevolucaoNotaModal(nota),
                },
                {
                  label: 'Editar itens / colaborador',
                  icon: ICONS.receipt,
                  onClick: () => openEditNotaSaida(nota, { forceFullEdit: true }),
                },
                {
                  label: 'Reabrir para Assinadas',
                  icon: ICONS.repeat,
                  onClick: () => openConfirmarReabrirNotaModal(nota),
                },
              ]
            : [
                {
                  label: 'Editar',
                  icon: ICONS.edit,
                  shortcut: 'F3',
                  disabled: Boolean(nota.legacy),
                  onClick: () => openEditNotaSaida(nota),
                },
                ...(nota.continua && !nota.finalizada && !nota.legacy
                  ? [
                      {
                        label: 'Mover para Assinadas',
                        icon: ICONS.undo,
                        onClick: () => openConfirmarContinuaModal(nota, false),
                      },
                    ]
                  : []),
              ]),
          ...(canDelete
            ? [
                { divider: true },
                {
                  label: 'Excluir / Estornar',
                  icon: ICONS.trash,
                  shortcut: 'Del',
                  danger: true,
                  onClick: () => handleApagarNotaSaida(nota),
                },
              ]
            : []),
        ],
      });
    });
  });

  // Clique simples seleciona a nota e 2 cliques no cabeçalho abre edição
  container.querySelectorAll('[data-nota-card]').forEach((card) => {
    const header = card.querySelector('.nota-card__header');
    header.addEventListener('click', (e) => {
      if (e.target && e.target.closest('button, a, input, select')) return;
      selectNotaCard(card.dataset.notaCard);
    });
    bindDoubleClickEdit(
      header,
      () => {
        const nota = state.saidas.find((n) => n.id === card.dataset.notaCard);
        if (nota) openEditNotaSaida(nota);
      },
      { allowSelectors: ['.nota-card__toggle'] }
    );
  });
}

// ============================================================================
// VIEW 2: ESTOQUE E ENTRADAS
// ============================================================================

function renderEstoqueView(container, slideDirection = null) {
  closeRowActionMenu();
  const areaTabs = ['materiais', 'tubos'];
  const activeAreaTab = areaTabs.includes(state.estoqueAreaTab)
    ? state.estoqueAreaTab
    : 'materiais';
  const isTubosArea = activeAreaTab === 'tubos';

  const estoqueTabs = ['materiais', 'entradas'];
  const activeEstoqueTab = estoqueTabs.includes(state.estoqueSubTab)
    ? state.estoqueSubTab
    : 'materiais';
  const isMateriaisTab = activeEstoqueTab === 'materiais';

  const isWide = isTubosArea
    ? (state.tubosSubTab || 'itens') === 'itens'
    : isMateriaisTab;
  container.classList.toggle('main-content--wide', isWide);

  const topTabsHtml = `
    <div class="top-tabs" role="tablist" aria-label="Estoques">
      <button
        type="button"
        role="tab"
        class="top-tab ${!isTubosArea ? 'top-tab--active' : ''}"
        data-estoque-area-tab="materiais"
        aria-selected="${!isTubosArea}"
      >
        Materiais
        <span class="count-pill">${(state.materiais || []).length}</span>
      </button>
      <button
        type="button"
        role="tab"
        class="top-tab ${isTubosArea ? 'top-tab--active' : ''}"
        data-estoque-area-tab="tubos"
        aria-selected="${isTubosArea}"
      >
        Tubos
        <span class="count-pill">${(state.tubos || []).length}</span>
      </button>
    </div>
  `;

  if (isTubosArea) {
    container.innerHTML = `
      <section class="page">
        <div class="page-header page-header--stacked">
          <h1 class="page-title">Estoque</h1>
        </div>

        ${topTabsHtml}

        <div id="tubos-area-host"></div>
      </section>
    `;

    container.querySelectorAll('[data-estoque-area-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextArea = btn.dataset.estoqueAreaTab;
        if (nextArea === activeAreaTab) return;
        const dir =
          areaTabs.indexOf(nextArea) > areaTabs.indexOf(activeAreaTab) ? 'left' : 'right';
        state.estoqueAreaTab = nextArea;
        renderEstoqueView(container, dir);
      });
    });

    const tubosHost = document.getElementById('tubos-area-host');
    renderTubosEstoqueSection(
      tubosHost,
      {
        state,
        onRerender: (dir = null) => renderEstoqueView(container, dir),
        onRefresh: (silent = false) => refreshDataAndRender(silent),
      },
      slideDirection
    );
    return;
  }

  const entradas = state.movimentacoes.filter((m) => m.tipo === 'entrada');
  const materialCats = getCategoriasByEscopo(state, 'material');

  const totalItens = state.materiais.length;
  const totalAlertas = state.materiais.filter(
    (m) =>
      Number(m.quantidade_atual) <= 0 ||
      (Number(m.estoque_minimo) > 0 &&
        Number(m.quantidade_atual) <= Number(m.estoque_minimo))
  ).length;

  const panelActionsHtml = `
    <div class="panel-actions-bar">
      <button type="button" class="btn btn--secondary" id="btn-novo-material">
        <span class="btn__icon">${ICONS.plus}</span>
        <span>Novo Material</span>
        <kbd class="kbd-hint hide-sm">F2</kbd>
      </button>
      <button type="button" class="btn btn--success" id="btn-nova-entrada">
        <span class="btn__icon">${ICONS.arrowDownLeft}</span>
        <span>Registrar Entrada</span>
      </button>
    </div>
  `;

  container.innerHTML = `
    <section class="page">
      <div class="page-header page-header--stacked">
        <h1 class="page-title">Estoque</h1>
      </div>

      ${topTabsHtml}

      <div class="subtabs-bar">
        <div class="segmented" role="tablist" aria-label="Seções do Estoque">
          <button
            type="button"
            role="tab"
            id="subtab-materiais"
            class="segmented__btn ${isMateriaisTab ? 'segmented__btn--active' : ''}"
            aria-selected="${isMateriaisTab}"
          >
            Materiais em Estoque <span class="count-pill">${totalItens}</span>
          </button>
          <button
            type="button"
            role="tab"
            id="subtab-entradas"
            class="segmented__btn ${!isMateriaisTab ? 'segmented__btn--active' : ''}"
            aria-selected="${!isMateriaisTab}"
          >
            Histórico de Entradas <span class="count-pill">${entradas.length}</span>
          </button>
        </div>
        ${
          totalAlertas > 0
            ? `<span class="alert-inline">${ICONS.alert} ${totalAlertas} ${
                totalAlertas === 1 ? 'material precisa' : 'materiais precisam'
              } de reposição</span>`
            : ''
        }
      </div>

      <div id="estoque-tab-host">
        ${
          isMateriaisTab
            ? `
          <div class="catalog-with-sidebar">
            ${renderCategorySidebarMarkup({
              escopo: 'material',
              categorias: materialCats,
              items: state.materiais,
              activeCategoriaId: state.filters.estoqueCategoriaId || 'all',
              activeSubcategoriaId: state.filters.estoqueSubcategoriaId || null,
              expandedCategoryIds: state.expandedMaterialCatIds,
              schemaReady: state.categoriasSchemaReady,
            })}
            <div class="panel catalog-with-sidebar__main" id="estoque-panel-body">
              ${panelActionsHtml}
              ${renderMateriaisTableMarkup(materialCats)}
            </div>
          </div>
        `
            : `
          <div class="panel" id="estoque-panel-body">
            ${panelActionsHtml}
            ${renderEntradasTableMarkup(entradas)}
          </div>
        `
        }
      </div>
    </section>
  `;

  container.querySelectorAll('[data-estoque-area-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextArea = btn.dataset.estoqueAreaTab;
      if (nextArea === activeAreaTab) return;
      const dir =
        areaTabs.indexOf(nextArea) > areaTabs.indexOf(activeAreaTab) ? 'left' : 'right';
      state.estoqueAreaTab = nextArea;
      renderEstoqueView(container, dir);
    });
  });

  const estoqueHost = document.getElementById('estoque-tab-host');
  if (slideDirection) {
    applyTabSlideAnimation(estoqueHost, slideDirection);
  }
  bindSwipeTabs(estoqueHost, {
    tabs: estoqueTabs,
    currentTab: activeEstoqueTab,
    onChangeTab: (nextTab, dir) => {
      state.estoqueSubTab = nextTab;
      renderEstoqueView(container, dir);
    },
  });

  document
    .getElementById('btn-novo-material')
    .addEventListener('click', () => openMaterialModal());
  document
    .getElementById('btn-nova-entrada')
    .addEventListener('click', () => openMovimentacaoModal('entrada'));

  document.getElementById('subtab-materiais').addEventListener('click', () => {
    if (activeEstoqueTab === 'materiais') return;
    state.estoqueSubTab = 'materiais';
    renderEstoqueView(container, 'right');
  });
  document.getElementById('subtab-entradas').addEventListener('click', () => {
    if (activeEstoqueTab === 'entradas') return;
    state.estoqueSubTab = 'entradas';
    renderEstoqueView(container, 'left');
  });

  if (isMateriaisTab) {
    bindCategorySidebarEvents(container, {
      escopo: 'material',
      state,
      expandedCategoryIds: state.expandedMaterialCatIds,
      onFilterChange: (catId, subId, skipRender = false) => {
        state.filters.estoqueCategoriaId = catId || 'all';
        state.filters.estoqueSubcategoriaId = subId || null;
        if (!skipRender) renderEstoqueView(container);
      },
      onRerender: () => renderEstoqueView(container),
      onRefresh: (silent = false) => refreshDataAndRender(silent),
    });

    const clearCatBtn = document.getElementById('btn-clear-estoque-cat-filter');
    if (clearCatBtn) {
      clearCatBtn.addEventListener('click', () => {
        state.filters.estoqueCategoriaId = 'all';
        state.filters.estoqueSubcategoriaId = null;
        renderEstoqueView(container);
      });
    }

    const search = document.getElementById('filter-estoque-search');
    search.addEventListener('input', (e) => {
      state.filters.estoqueSearch = e.target.value;
      renderEstoqueView(container);
      const restored = document.getElementById('filter-estoque-search');
      if (restored) {
        restored.focus();
        restored.setSelectionRange(restored.value.length, restored.value.length);
      }
    });

    document.getElementById('filter-estoque-status').addEventListener('change', (e) => {
      state.filters.estoqueStatus = e.target.value;
      renderEstoqueView(container);
    });

    const canDelete = hasPermission(state.user.cargo, 'deleteRecords');
    const selectRow = (matId) => {
      state.selectedMaterialId = matId;
      container.querySelectorAll('tr[data-material-row]').forEach((r) => {
        r.classList.toggle('is-selected', r.dataset.materialRow === matId);
      });
    };

    // Botão 3 pontos vertical (Configurações do Item — apenas Editar e Excluir)
    container.querySelectorAll('[data-material-menu]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const matId = btn.dataset.materialMenu;
        const mat = state.materiais.find((m) => m.id === matId);
        if (!mat) return;
        selectRow(mat.id);
        openRowActionMenu({
          anchorEl: btn,
          items: [
            {
              label: 'Editar',
              icon: ICONS.edit,
              shortcut: 'F3',
              onClick: () => openMaterialModal(mat),
            },
            ...(canDelete
              ? [
                  { divider: true },
                  {
                    label: 'Excluir',
                    icon: ICONS.trash,
                    shortcut: 'Del',
                    danger: true,
                    onClick: () => handleDeleteMaterial(mat),
                  },
                ]
              : []),
          ],
        });
      });
    });

    // Clique simples seleciona a linha (para F3 editar / Delete excluir) e 2 cliques abre edição
    container.querySelectorAll('tr[data-material-row]').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (e.target && e.target.closest('button, a, input, select')) return;
        selectRow(row.dataset.materialRow);
      });
      bindDoubleClickEdit(row, () => {
        const mat = state.materiais.find((m) => m.id === row.dataset.materialRow);
        if (mat) openMaterialModal(mat);
      });
    });
  } else {
    const search = document.getElementById('filter-entradas-search');
    search.addEventListener('input', (e) => {
      state.filters.entradasSearch = e.target.value;
      renderEstoqueView(container);
      const restored = document.getElementById('filter-entradas-search');
      if (restored) {
        restored.focus();
        restored.setSelectionRange(restored.value.length, restored.value.length);
      }
    });

    container.querySelectorAll('[data-estornar-id]').forEach((btn) => {
      btn.addEventListener('click', () =>
        handleEstornar(btn.dataset.estornarId, 'entrada')
      );
    });

    container.querySelectorAll('[data-view-entrada-fotos]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ent = state.movimentacoes.find((m) => m.id === btn.dataset.viewEntradaFotos);
        if (ent) {
          const nome = (ent.material && ent.material.nome) || 'Entrada';
          openPhotosLightboxModal(
            ent.fotos_urls || [],
            `Fotos — ${nome} (${formatDateTime(ent.data_movimentacao)})`
          );
        }
      });
    });
  }
}

function renderMateriaisTableMarkup(materialCats = []) {
  const query = normalizeSearchText(state.filters.estoqueSearch || '');
  const statusFilter = state.filters.estoqueStatus;
  const activeCatId = state.filters.estoqueCategoriaId || 'all';
  const activeSubId = state.filters.estoqueSubcategoriaId || null;

  const byCat = filterItemsByCategoria(
    state.materiais,
    materialCats,
    activeCatId,
    activeSubId
  );

  const filtered = byCat.filter((m) => {
    const qty = Number(m.quantidade_atual) || 0;
    const min = Number(m.estoque_minimo) || 0;
    if (statusFilter === 'low' && !(qty > 0 && min > 0 && qty <= min)) return false;
    if (statusFilter === 'zero' && qty > 0) return false;
    if (statusFilter === 'alert' && !(qty <= 0 || (min > 0 && qty <= min))) return false;
    if (!query) return true;
    const resolvedCat = resolveItemCategoria(m, materialCats);
    const resolvedSub = resolveItemSubcategoria(m, materialCats);
    return normalizeSearchText(
      `${m.codigo || ''} ${m.codigo_barras || ''} ${m.nome} ${m.marca || ''} ${
        (resolvedCat && resolvedCat.nome) || m.categoria || ''
      } ${(resolvedSub && resolvedSub.nome) || m.subcategoria || ''} ${m.localizacao || ''}`
    ).includes(query);
  });

  // Chip de categoria/subcategoria ativa (se filtrado)
  let activeCatLabel = '';
  if (activeCatId === 'uncategorized') {
    activeCatLabel = 'Sem categoria';
  } else if (activeCatId && activeCatId !== 'all') {
    const cat = materialCats.find((c) => c.id === activeCatId);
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
          <button type="button" class="cat-active-bar__clear" id="btn-clear-estoque-cat-filter" title="Mostrar todos os itens" aria-label="Limpar filtro de categoria">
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
          id="filter-estoque-search"
          class="input input--search"
          placeholder="Buscar por código, código de barras, nome, marca ou categoria..."
          value="${escapeHtml(state.filters.estoqueSearch)}"
        />
      </div>
      <select id="filter-estoque-status" class="input select-compact" aria-label="Filtrar por situação do estoque">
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
        <h3>Nenhum material encontrado</h3>
        <p>${
          state.materiais.length === 0
            ? 'Cadastre o primeiro material clicando em "Novo Material".'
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
              <th>Material</th>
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
                (m) => `
              <tr class="dblclick-row ${
                state.selectedMaterialId === m.id ? 'is-selected' : ''
              }" data-material-row="${escapeHtml(
                  m.id
                )}" title="Clique para selecionar (F3 editar / Del excluir) ou 2 cliques para editar">
                <td class="mono text-nowrap">${escapeHtml(m.codigo || '—')}</td>
                <td>
                  <div class="cell-primary name-with-badge">
                    <span>${escapeHtml(m.nome)}</span>
                    ${renderMarcaInline(m.marca)}
                  </div>
                  ${
                    m.localizacao
                      ? `<div class="cell-secondary">Local: ${escapeHtml(
                          m.localizacao
                        )}</div>`
                      : ''
                  }
                </td>
                <td>${renderCategoriaSubcategoriaCell(m, materialCats, 'Geral')}</td>
                <td class="mono text-nowrap">
                  <strong>${escapeHtml(formatNumber(m.quantidade_atual))}</strong>
                  <span class="unit-label">${escapeHtml(m.unidade || 'un')}</span>
                </td>
                <td class="mono text-nowrap cell-secondary">${escapeHtml(
                  formatNumber(m.estoque_minimo)
                )} ${escapeHtml(m.unidade || 'un')}</td>
                <td>${renderStockStatusBadge(m)}</td>
                <td class="col-actions">
                  <div class="row-actions">
                    <button
                      type="button"
                      class="icon-btn item-more-btn"
                      data-material-menu="${escapeHtml(m.id)}"
                      title="Configurações do item"
                      aria-label="Configurações do item ${escapeHtml(m.nome)}"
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

function renderEntradasTableMarkup(entradas) {
  const query = state.filters.entradasSearch.trim().toLowerCase();
  const canReverse = hasPermission(state.user.cargo, 'reverseMovements');

  const filtered = entradas.filter((e) => {
    if (!query) return true;
    const matName = (e.material && e.material.nome) || '';
    const matMarca = (e.material && e.material.marca) || '';
    const matCode = (e.material && e.material.codigo) || '';
    const forn = e.fornecedor || '';
    const obs = e.observacao || '';
    return `${matName} ${matMarca} ${matCode} ${forn} ${obs}`.toLowerCase().includes(query);
  });

  return `
    <div class="toolbar">
      <div class="search-box">
        <span class="search-box__icon">${ICONS.search}</span>
        <input
          type="search"
          id="filter-entradas-search"
          class="input input--search"
          placeholder="Buscar por material, marca, fornecedor, NF ou observação..."
          value="${escapeHtml(state.filters.entradasSearch)}"
        />
      </div>
    </div>

    ${
      filtered.length === 0
        ? `
      <div class="empty-state">
        <div class="empty-state__icon">${ICONS.arrowDownLeft}</div>
        <h3>Nenhuma entrada registrada</h3>
        <p>Clique em "Registrar Entrada" para adicionar materiais ao estoque.</p>
      </div>
    `
        : `
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Data / Hora</th>
              <th>Material</th>
              <th>Qtd.</th>
              <th>Fornecedor / NF</th>
              <th>Observação</th>
              <th>Fotos</th>
              <th>Registrado por</th>
              ${canReverse ? '<th class="col-actions">Ações</th>' : ''}
            </tr>
          </thead>
          <tbody>
            ${filtered
              .map((e) => {
                const mat = e.material || {};
                const autor = e.registrado_por_profile || {};
                const fotos = Array.isArray(e.fotos_urls) ? e.fotos_urls : [];
                return `
                  <tr>
                    <td class="mono text-nowrap">${escapeHtml(
                      formatDateTime(e.data_movimentacao)
                    )}</td>
                    <td>
                      <div class="cell-primary name-with-badge">
                        <span>${escapeHtml(mat.nome || 'Material removido')}</span>
                        ${renderMarcaInline(mat.marca)}
                      </div>
                      ${
                        mat.codigo
                          ? `<div class="cell-secondary mono">${escapeHtml(
                              mat.codigo
                            )}</div>`
                          : ''
                      }
                    </td>
                    <td class="mono text-nowrap">
                      <span class="qty-chip qty-chip--in">+${escapeHtml(
                        formatNumber(e.quantidade)
                      )} ${escapeHtml(mat.unidade || 'un')}</span>
                    </td>
                    <td>${escapeHtml(e.fornecedor || '—')}</td>
                    <td class="cell-obs">${escapeHtml(e.observacao || '—')}</td>
                    <td class="text-nowrap">
                      ${
                        fotos.length > 0
                          ? `
                        <button
                          type="button"
                          class="btn btn--xs btn--soft-neutral"
                          data-view-entrada-fotos="${escapeHtml(e.id)}"
                          title="Ver fotos anexadas"
                        >
                          <span class="btn__icon">${ICONS.images}</span>
                          <span>${fotos.length}</span>
                        </button>
                      `
                          : '<span class="cell-secondary">—</span>'
                      }
                    </td>
                    <td class="cell-secondary">${escapeHtml(autor.nome || '—')}</td>
                    ${
                      canReverse
                        ? `
                      <td class="col-actions">
                        <button
                          type="button"
                          class="icon-btn icon-btn--danger"
                          data-estornar-id="${escapeHtml(e.id)}"
                          title="Estornar entrada"
                          aria-label="Estornar entrada"
                        >
                          ${ICONS.undo}
                        </button>
                      </td>
                    `
                        : ''
                    }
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
// VIEW 3: COLABORADORES
// ============================================================================

function renderFuncionariosView(container) {
  closeRowActionMenu();
  const query = state.filters.funcionariosSearch.trim().toLowerCase();
  const statusFilter = state.filters.funcionariosStatus;

  const saidaCountByFunc = {};
  (state.saidas || []).forEach((n) => {
    if (n.funcionario_id) {
      saidaCountByFunc[n.funcionario_id] = (saidaCountByFunc[n.funcionario_id] || 0) + 1;
    }
  });
  const epiCountByFunc = {};
  (state.epiSaidas || []).forEach((n) => {
    if (n.funcionario_id) {
      epiCountByFunc[n.funcionario_id] = (epiCountByFunc[n.funcionario_id] || 0) + 1;
    }
  });

  const filtered = state.funcionarios.filter((f) => {
    if (statusFilter === 'active' && !f.ativo) return false;
    if (statusFilter === 'inactive' && f.ativo) return false;
    if (!query) return true;
    return `${f.nome} ${f.matricula || ''} ${f.cargo || ''} ${f.setor || ''}`
      .toLowerCase()
      .includes(query);
  });

  container.innerHTML = `
    <section class="page">
      <div class="page-header page-header--stacked">
        <h1 class="page-title">Colaboradores</h1>
      </div>

      <div class="panel">
        <div class="panel-actions-bar">
          <button type="button" class="btn btn--primary" id="btn-novo-funcionario">
            <span class="btn__icon">${ICONS.plus}</span>
            <span>Novo Colaborador</span>
            <kbd class="kbd-hint hide-sm">F2</kbd>
          </button>
        </div>

        <div class="toolbar">
          <div class="search-box">
            <span class="search-box__icon">${ICONS.search}</span>
            <input
              type="search"
              id="filter-func-search"
              class="input input--search"
              placeholder="Buscar colaborador por nome, matrícula, cargo ou setor..."
              value="${escapeHtml(state.filters.funcionariosSearch)}"
            />
          </div>
          <select id="filter-func-status" class="input select-compact" aria-label="Filtrar por status">
            <option value="active" ${statusFilter === 'active' ? 'selected' : ''}>Apenas ativos</option>
            <option value="all" ${statusFilter === 'all' ? 'selected' : ''}>Todos</option>
            <option value="inactive" ${statusFilter === 'inactive' ? 'selected' : ''}>Inativos</option>
          </select>
        </div>

        ${
          filtered.length === 0
            ? `
          <div class="empty-state">
            <div class="empty-state__icon">${ICONS.funcionarios}</div>
            <h3>Nenhum colaborador encontrado</h3>
            <p>${
              state.funcionarios.length === 0
                ? 'Cadastre os colaboradores da empresa para selecioná-los ao registrar saídas.'
                : 'Tente ajustar o filtro ou a busca.'
            }</p>
          </div>
        `
            : `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Colaborador</th>
                  <th>Matrícula</th>
                  <th>Cargo / Função</th>
                  <th>Setor</th>
                  <th>Registros</th>
                  <th>Status</th>
                  <th class="col-actions">Ações</th>
                </tr>
              </thead>
              <tbody>
                ${filtered
                  .map((f) => {
                    const matCount = saidaCountByFunc[f.id] || 0;
                    const epiCount = epiCountByFunc[f.id] || 0;
                    const totalLinked = matCount + epiCount;
                    return `
                  <tr class="dblclick-row ${
                    state.selectedFuncId === f.id ? 'is-selected' : ''
                  }" data-func-row="${escapeHtml(
                      f.id
                    )}" title="Clique para selecionar (F3 editar) ou 2 cliques para abrir">
                    <td>
                      <div class="person-cell">
                        <span class="avatar avatar--sm">${escapeHtml(
                          getInitials(f.nome)
                        )}</span>
                        <span class="cell-primary">${escapeHtml(f.nome)}</span>
                      </div>
                    </td>
                    <td class="mono cell-secondary">${escapeHtml(f.matricula || '—')}</td>
                    <td>${escapeHtml(f.cargo || '—')}</td>
                    <td class="cell-secondary">${escapeHtml(f.setor || '—')}</td>
                    <td class="mono text-nowrap" title="${matCount} saídas de materiais • ${epiCount} saídas de EPI">
                      <strong>${totalLinked}</strong>
                      ${
                        epiCount > 0
                          ? `<span class="cell-secondary"> (${matCount} mat / ${epiCount} EPI)</span>`
                          : ''
                      }
                    </td>
                    <td>
                      <span class="status-pill ${
                        f.ativo ? 'status-pill--ok' : 'status-pill--muted'
                      }">
                        ${f.ativo ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td class="col-actions">
                      <div class="row-actions">
                        <button
                          type="button"
                          class="icon-btn item-more-btn"
                          data-func-menu="${escapeHtml(f.id)}"
                          title="Opções do colaborador"
                          aria-label="Opções de ${escapeHtml(f.nome)}"
                          aria-haspopup="menu"
                          aria-expanded="false"
                        >
                          ${ICONS.moreVertical}
                        </button>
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
      </div>
    </section>
  `;

  document
    .getElementById('btn-novo-funcionario')
    .addEventListener('click', () => openFuncionarioModal());

  const search = document.getElementById('filter-func-search');
  search.addEventListener('input', (e) => {
    state.filters.funcionariosSearch = e.target.value;
    renderFuncionariosView(container);
    const restored = document.getElementById('filter-func-search');
    if (restored) {
      restored.focus();
      restored.setSelectionRange(restored.value.length, restored.value.length);
    }
  });

  document.getElementById('filter-func-status').addEventListener('change', (e) => {
    state.filters.funcionariosStatus = e.target.value;
    renderFuncionariosView(container);
  });

  const selectFuncRow = (funcId) => {
    state.selectedFuncId = funcId;
    container.querySelectorAll('tr[data-func-row]').forEach((r) => {
      r.classList.toggle('is-selected', r.dataset.funcRow === funcId);
    });
  };

  // Botão padronizado 3 pontos verticais (Opções do Colaborador)
  container.querySelectorAll('[data-func-menu]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const func = state.funcionarios.find((f) => f.id === btn.dataset.funcMenu);
      if (!func) return;
      selectFuncRow(func.id);
      openRowActionMenu({
        anchorEl: btn,
        items: [
          {
            label: 'Histórico',
            icon: ICONS.receipt,
            onClick: () => openFuncionarioModal(func, 'historico'),
          },
          {
            label: 'Editar',
            icon: ICONS.edit,
            shortcut: 'F3',
            onClick: () => openFuncionarioModal(func, 'dados'),
          },
          { divider: true },
          {
            label: func.ativo ? 'Desativar colaborador' : 'Reativar colaborador',
            icon: ICONS.repeat,
            danger: Boolean(func.ativo),
            onClick: async () => {
              try {
                await saveFuncionario({ ...func, ativo: !func.ativo }, func.id);
                showToast(
                  `Colaborador ${!func.ativo ? 'reativado' : 'desativado'} com sucesso.`,
                  'success'
                );
                await refreshDataAndRender(true);
              } catch (err) {
                showToast(err.message || 'Erro ao atualizar colaborador.', 'error');
              }
            },
          },
        ],
      });
    });
  });

  // Clique simples seleciona a linha (F3 editar) e 2 cliques abre edição
  container.querySelectorAll('tr[data-func-row]').forEach((row) => {
    row.addEventListener('click', (e) => {
      if (e.target && e.target.closest('button, a, input, select')) return;
      selectFuncRow(row.dataset.funcRow);
    });
    bindDoubleClickEdit(row, () => {
      const func = state.funcionarios.find((f) => f.id === row.dataset.funcRow);
      if (func) openFuncionarioModal(func, 'dados');
    });
  });
}

// ============================================================================
// VIEW 4: CONFIGURAÇÕES (TEMA, CONTA, CARGOS/USUÁRIOS, SUPABASE)
// ============================================================================

function renderConfiguracoesView(container) {
  const themePref = getThemePreference();
  const detectedSystem = getSystemTheme() === 'dark' ? 'Escuro' : 'Claro';
  const currentRole = getRoleInfo(state.user.cargo);
  const userIsAdmin = isAppAdmin(state.user.cargo);
  const mode = getMode();
  const sbConfig = getSupabaseConfig();

  container.innerHTML = `
    <section class="page">
      <div class="page-header page-header--stacked">
        <h1 class="page-title">Configurações</h1>
      </div>

      <div class="settings-grid">
        <!-- Aparência / Tema -->
        <div class="panel panel--padded">
          <div class="section-head">
            <h2>Aparência</h2>
          </div>
          <div class="theme-options" role="radiogroup" aria-label="Tema do aplicativo">
            <button
              type="button"
              class="theme-card ${themePref === 'system' ? 'theme-card--active' : ''}"
              data-theme-choice="system"
              role="radio"
              aria-checked="${themePref === 'system'}"
            >
              <span class="theme-card__icon">${ICONS.monitor}</span>
              <span class="theme-card__title">Padrão do Dispositivo</span>
              <span class="theme-card__desc">Detectado: ${detectedSystem}</span>
            </button>

            <button
              type="button"
              class="theme-card ${themePref === 'light' ? 'theme-card--active' : ''}"
              data-theme-choice="light"
              role="radio"
              aria-checked="${themePref === 'light'}"
            >
              <span class="theme-card__icon">${ICONS.sun}</span>
              <span class="theme-card__title">Claro</span>
              <span class="theme-card__desc">Fundo branco de alta legibilidade</span>
            </button>

            <button
              type="button"
              class="theme-card ${themePref === 'dark' ? 'theme-card--active' : ''}"
              data-theme-choice="dark"
              role="radio"
              aria-checked="${themePref === 'dark'}"
            >
              <span class="theme-card__icon">${ICONS.moon}</span>
              <span class="theme-card__title">Escuro</span>
              <span class="theme-card__desc">Conforto visual em baixa luz</span>
            </button>
          </div>
        </div>

        <!-- Minha Conta -->
        <div class="panel panel--padded">
          <div class="section-head">
            <h2>Minha Conta</h2>
          </div>
          <div class="account-box">
            <div class="avatar avatar--lg">${escapeHtml(
              getInitials(state.user.nome)
            )}</div>
            <div class="account-box__details">
              <strong>${escapeHtml(state.user.nome)}</strong>
              <span class="cell-secondary">${escapeHtml(state.user.email)}</span>
              <div class="account-box__role">
                ${renderRoleBadge(state.user.cargo)}
                <span class="cell-secondary">${escapeHtml(currentRole.description)}</span>
              </div>
            </div>
            <button type="button" class="btn btn--secondary" id="btn-logout-settings">
              <span class="btn__icon">${ICONS.logout}</span>
              <span>Sair</span>
            </button>
          </div>
        </div>

        ${
          userIsAdmin
            ? `
        <!-- Gerenciamento de Usuários e Cargos (Apenas Admin) -->
        <div class="panel panel--padded settings-span-2">
          <div class="section-head">
            <h2>Usuários e Cargos do App</h2>
          </div>

          <div class="roles-catalog">
            ${ROLE_LIST.map(
              (r) => `
              <div class="role-item">
                <div class="role-item__head">
                  ${renderRoleBadge(r.id)}
                  ${
                    r.isAppAdmin
                      ? '<span class="admin-tag">ADM do App</span>'
                      : '<span class="company-tag">Cargo da empresa</span>'
                  }
                </div>
                <p class="role-item__desc">${escapeHtml(r.description)}</p>
              </div>
            `
            ).join('')}
          </div>

          <div class="subsection-divider"></div>

          <div class="section-head">
            <h3>Contas Cadastradas (${state.profiles.length})</h3>
          </div>

          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>Gmail</th>
                  <th>Cargo Atual</th>
                  <th>Atribuir Cargo</th>
                </tr>
              </thead>
              <tbody>
                ${state.profiles
                  .map((p) => {
                    const isSelf = p.id === state.user.id;
                    return `
                      <tr>
                        <td>
                          <span class="cell-primary">${escapeHtml(p.nome)}</span>
                          ${isSelf ? ' <span class="self-tag">Você</span>' : ''}
                        </td>
                        <td class="cell-secondary">${escapeHtml(p.email)}</td>
                        <td>${renderRoleBadge(p.cargo)}</td>
                        <td>
                          <select
                            class="input select-compact"
                            data-user-role-select="${escapeHtml(p.id)}"
                            aria-label="Cargo de ${escapeHtml(p.nome)}"
                            ${isSelf ? 'disabled title="Por segurança, altere seu próprio cargo por outro Admin ou via SQL"' : ''}
                          >
                            ${ROLE_LIST.map(
                              (r) => `
                              <option value="${r.id}" ${
                                p.cargo === r.id ? 'selected' : ''
                              }>
                                ${escapeHtml(
                                  r.isAppAdmin ? `${r.label} (ADM do App)` : r.label
                                )}
                              </option>
                            `
                            ).join('')}
                          </select>
                        </td>
                      </tr>
                    `;
                  })
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
        `
            : ''
        }

        <!-- Aplicativo Instalável (PC e Celular / PWA) -->
        <div class="panel panel--padded settings-span-2">
          <div class="section-head">
            <h2>Instalar Aplicativo (PC e Celular)</h2>
          </div>
          ${(() => {
            const platform = getDevicePlatform();
            const isPc = platform === 'pc';
            const deviceIcon = isPc ? ICONS.monitor : ICONS.smartphone;
            const titleText = state.pwaInstalled
              ? isPc
                ? 'App instalado neste computador'
                : 'App instalado neste dispositivo'
              : state.deferredInstallPrompt
              ? isPc
                ? 'Pronto para instalar neste computador'
                : 'Pronto para instalar neste celular'
              : isPc
              ? 'Instalar no computador (PC / Mac / Linux)'
              : 'Adicionar à tela inicial do celular';
            const descText = state.pwaInstalled
              ? 'Você já está usando o Estoque-App em modo aplicativo (janela própria).'
              : state.deferredInstallPrompt
              ? isPc
                ? 'Clique no botão ao lado para instalar o Estoque-App com ícone na Área de Trabalho e Menu Iniciar.'
                : 'Toque no botão ao lado para instalar com ícone na tela inicial.'
              : isPc
              ? 'No Chrome, Edge ou Brave, clique no ícone de instalar na barra de endereço ou abra o menu ⋮ → "Instalar Estoque-App". No Mac (Safari), use Arquivo → "Adicionar ao Dock".'
              : 'No Android (Chrome / Samsung Internet), abra o menu ⋮ do navegador e toque em "Instalar aplicativo" ou "Adicionar à tela inicial". No iPhone (Safari), toque em Compartilhar e "Adicionar à Tela de Início".';

            return `
              <div class="pwa-install-box">
                <div class="pwa-install-box__info">
                  <span class="pwa-install-box__icon">${deviceIcon}</span>
                  <div>
                    <strong>${titleText}</strong>
                    <p class="cell-secondary">${descText}</p>
                  </div>
                </div>
                <div class="page-actions">
                  ${
                    state.pwaInstalled
                      ? '<span class="status-pill status-pill--ok">Instalado</span>'
                      : state.deferredInstallPrompt
                      ? `
                        <button type="button" class="btn btn--primary btn--sm" id="btn-install-pwa">
                          <span class="btn__icon">${ICONS.download}</span>
                          <span>${isPc ? 'Instalar no PC' : 'Instalar App'}</span>
                        </button>
                      `
                      : `
                        <button type="button" class="btn btn--secondary btn--sm" id="btn-install-pwa-guide">
                          <span class="btn__icon">${deviceIcon}</span>
                          <span>Como instalar</span>
                        </button>
                      `
                  }
                </div>
              </div>
            `;
          })()}
        </div>

        ${
          userIsAdmin
            ? `
        <!-- Conexão Supabase (Apenas Admin) -->
        <div class="panel panel--padded settings-span-2">
          <div class="section-head">
            <h2>Conexão com Supabase</h2>
          </div>

          <div class="db-status-bar">
            <div>
              <div class="db-status-bar__title">
                <span class="status-dot ${
                  mode === 'supabase' ? 'status-dot--ok' : 'status-dot--demo'
                }"></span>
                <strong>${
                  mode === 'supabase'
                    ? 'Conectado ao Supabase (Produção)'
                    : 'Modo Demonstração (Armazenamento Local)'
                }</strong>
              </div>
              <p class="cell-secondary">
                ${
                  mode === 'supabase'
                    ? `Projeto: ${escapeHtml(sbConfig.url)} (origem: ${
                        sbConfig.source === 'file' ? 'js/config.js' : 'navegador local'
                      })`
                    : 'Configure js/config.js ou clique em "Configurar Supabase" para conectar seu banco de dados real.'
                }
              </p>
            </div>
            <div class="page-actions">
              ${
                mode === 'demo'
                  ? `<button type="button" class="btn btn--secondary btn--sm" id="btn-reset-demo">Restaurar dados demo</button>`
                  : ''
              }
              <button type="button" class="btn btn--primary btn--sm" id="btn-settings-sb">
                Configurar Supabase
              </button>
            </div>
          </div>
        </div>
        `
            : ''
        }
      </div>
    </section>
  `;

  container.querySelectorAll('[data-theme-choice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const choice = btn.dataset.themeChoice;
      setThemePreference(choice);
      const label =
        choice === 'system'
          ? 'Padrão do Dispositivo'
          : choice === 'light'
          ? 'Claro'
          : 'Escuro';
      showToast(`Tema alterado para: ${label}.`, 'success');
      renderConfiguracoesView(container);
    });
  });

  document
    .getElementById('btn-logout-settings')
    .addEventListener('click', handleLogout);

  container.querySelectorAll('[data-user-role-select]').forEach((select) => {
    select.addEventListener('change', async (e) => {
      const userId = select.dataset.userRoleSelect;
      const newCargo = e.target.value;
      select.disabled = true;
      try {
        await updateUserRole(userId, newCargo);
        showToast(
          `Cargo atualizado para ${getRoleInfo(newCargo).label}.`,
          'success'
        );
        await refreshDataAndRender(true);
      } catch (err) {
        showToast(err.message || 'Erro ao alterar cargo.', 'error');
        renderConfiguracoesView(container);
      }
    });
  });

  const installBtn = document.getElementById('btn-install-pwa');
  if (installBtn) {
    installBtn.addEventListener('click', () => {
      triggerPwaInstall(() => renderConfiguracoesView(container));
    });
  }

  const installGuideBtn = document.getElementById('btn-install-pwa-guide');
  if (installGuideBtn) {
    installGuideBtn.addEventListener('click', () => {
      openPwaInstallGuideModal();
    });
  }

  const settingsSbBtn = document.getElementById('btn-settings-sb');
  if (settingsSbBtn) {
    settingsSbBtn.addEventListener('click', openSupabaseConfigModal);
  }

  const resetDemoBtn = document.getElementById('btn-reset-demo');
  if (resetDemoBtn) {
    resetDemoBtn.addEventListener('click', async () => {
      resetDemoData();
      showToast('Dados de demonstração restaurados.', 'info');
      await refreshDataAndRender(true);
    });
  }
}

// ============================================================================
// MODAIS: MOVIMENTAÇÃO (SAÍDA / ENTRADA), MATERIAL, COLABORADOR, SUPABASE
// ============================================================================

function openMovimentacaoModal(tipo, preselectedMaterialId = '') {
  const isSaida = tipo === 'saida';
  const activeFuncionarios = state.funcionarios.filter((f) => f.ativo);
  const availableMateriais = isSaida
    ? state.materiais.filter((m) => Number(m.quantidade_atual) > 0)
    : state.materiais;

  if (state.materiais.length === 0) {
    showToast('Cadastre pelo menos um material em Estoque primeiro.', 'warning');
    navigateTo('estoque');
    return;
  }
  if (isSaida && activeFuncionarios.length === 0) {
    showToast('Cadastre pelo menos um colaborador ativo antes de registrar uma saída.', 'warning');
    navigateTo('funcionarios');
    return;
  }

  if (isSaida) {
    openSaidaFormModal({
      availableMateriais,
      activeFuncionarios,
      preselectedMaterialId,
      existingNota: null,
    });
    return;
  }

  openEntradaFormModal({
    availableMateriais,
    preselectedMaterialId,
  });
}

function openEntradaFormModal({ availableMateriais, preselectedMaterialId = '' }) {
  const materialById = new Map(availableMateriais.map((m) => [m.id, m]));
  const defaultDateValue = toLocalDateTimeInput();
  let itemSeq = 0;
  let entradaFornecedor = '';
  let entradaObservacao = '';
  const selectedFiles = [];
  const itemsState = [];
  let activeItemUid = null;
  let editingQtyUid = null;

  openModal({
    title: 'Entrada',
    subtitle: '',
    size: 'full',
    bodyHtml: `
      <form id="entrada-form" class="saida-pdv-form" data-custom-enter-zone="1" novalidate>
        <!-- TOP NAV FIXA -->
        <nav class="saida-topnav" aria-label="Ações da Entrada">
          <div class="saida-topnav__left">
            <button type="button" class="saida-topnav__btn" id="ent-nav-voltar" title="Voltar (Esc)">
              <span class="btn__icon">${ICONS.arrowLeft}</span>
              <span>Voltar</span>
            </button>

            <button type="button" class="saida-topnav__btn" id="ent-nav-obs" title="Observação da entrada (F4)">
              <span class="btn__icon">${ICONS.note}</span>
              <span>Observação</span>
              <span class="saida-topnav__dot" id="ent-obs-dot" hidden></span>
              <kbd class="kbd-hint hide-sm">F4</kbd>
            </button>

            <div class="saida-topnav__colab-group">
              <button type="button" class="saida-topnav__btn" id="ent-nav-forn" title="Informar Fornecedor / NF (F5)">
                <span class="btn__icon">${ICONS.truck}</span>
                <span>Fornecedor</span>
                <kbd class="kbd-hint hide-sm">F5</kbd>
              </button>
              <div class="saida-topnav__colab-name" id="ent-selected-forn" aria-live="polite"></div>
            </div>

            <label class="saida-topnav__btn" id="ent-nav-fotos-label" title="Anexar fotos da entrada / NF">
              <span class="btn__icon">${ICONS.camera}</span>
              <span>Fotos</span>
              <span class="count-pill" id="ent-fotos-count" hidden>0</span>
              <input type="file" id="ent-fotos-input" accept="image/*" multiple hidden />
            </label>
          </div>

          <div class="saida-topnav__right">
            <div class="saida-config-anchor">
              <button
                type="button"
                class="icon-btn saida-topnav__more"
                id="ent-nav-config"
                aria-label="Configurações da entrada"
                aria-haspopup="true"
                aria-expanded="false"
                title="Configurações"
              >
                ${ICONS.moreVertical}
              </button>

              <div class="saida-config-menu" id="ent-config-menu" hidden>
                <div class="saida-config-menu__section">
                  <label for="ent-data" class="field__label">Data / Hora da Entrada</label>
                  <input
                    type="datetime-local"
                    id="ent-data"
                    class="input"
                    value="${escapeHtml(defaultDateValue)}"
                  />
                </div>
                <div class="saida-config-menu__divider"></div>
                <div class="saida-config-menu__section">
                  <span class="field__label">Atalhos rápidos</span>
                  <ul class="saida-shortcuts-list">
                    <li><span>Focar busca de item</span><kbd class="kbd-hint">Ctrl+Enter</kbd></li>
                    <li><span>Selecionar / Adicionar</span><kbd class="kbd-hint">Enter</kbd></li>
                    <li><span>Observação</span><kbd class="kbd-hint">F4</kbd></li>
                    <li><span>Fornecedor / NF</span><kbd class="kbd-hint">F5</kbd></li>
                    <li><span>Finalizar entrada</span><kbd class="kbd-hint">F2</kbd></li>
                  </ul>
                </div>
                <div class="saida-config-menu__divider"></div>
                <button type="button" class="saida-config-menu__action saida-config-menu__action--danger" id="ent-config-clear">
                  <span class="btn__icon">${ICONS.trash}</span>
                  <span>Limpar itens da entrada</span>
                </button>
              </div>
            </div>
          </div>
        </nav>

        <!-- BOX FIXA: ADICIONAR ITEM -->
        <div class="saida-addbar">
          <div class="saida-addbar__row">
            <div class="saida-addbar__search-wrap">
              <span class="search-box__icon">${ICONS.search}</span>
              <input
                type="text"
                id="ent-item-search"
                class="input input--search saida-addbar__search-input"
                placeholder="Adicionar item (código interno, código de barras ou nome)..."
                autocomplete="off"
                spellcheck="false"
                data-custom-enter="1"
              />
              <kbd class="kbd-hint saida-addbar__kbd hide-sm">Ctrl+Enter</kbd>
              <div class="saida-ac-dropdown" id="ent-ac-dropdown" role="listbox" hidden></div>
            </div>

            <div class="saida-addbar__qty-wrap">
              <input
                type="number"
                id="ent-item-qty"
                class="input mono saida-addbar__qty-input"
                step="any"
                min="0.01"
                placeholder="Qtd."
                aria-label="Quantidade de entrada"
                data-custom-enter="1"
              />
              <span class="saida-addbar__unit mono" id="ent-item-unit">un</span>
            </div>

            <button
              type="button"
              class="btn btn--success saida-addbar__confirm"
              id="ent-item-confirm"
              title="Adicionar item à entrada (Enter)"
            >
              <span class="btn__icon">${ICONS.plus}</span>
              <span class="hide-sm">Adicionar</span>
            </button>
          </div>
          <div class="saida-addbar__status" id="ent-addbar-hint" aria-live="polite"></div>
        </div>

        <!-- ÁREA PRINCIPAL: LISTA DE ITENS (ESQUERDA) + DETALHES / FOTOS (DIREITA) -->
        <div class="saida-workspace">
          <div class="saida-items-pane">
            <div class="saida-items-pane__head">
              <span class="field__label">Itens da Entrada</span>
              <span class="saida-items__count" id="ent-items-count">0 itens</span>
            </div>
            <div class="saida-clean-list" id="ent-items-list"></div>
          </div>

          <aside class="nota-split__right saida-inspector-pane" aria-label="Detalhes e fotos da entrada">
            <div class="material-inspector" id="ent-inspector">
              <div class="material-inspector__head">
                <div>
                  <span class="material-inspector__eyebrow" id="ent-insp-eyebrow">Nenhum item selecionado</span>
                  <h3 class="material-inspector__title" id="ent-insp-title">Adicione um item acima</h3>
                </div>
                <span class="tag" id="ent-insp-cat" style="display: none;"></span>
              </div>

              <div class="entrada-saldo-card" id="ent-insp-saldo" style="display: none;"></div>
              <div class="material-inspector__meta" id="ent-insp-meta" style="display: none;"></div>

              <div class="material-inspector__section">
                <div class="material-inspector__section-head">
                  <span class="field__label">Foto do Material (Catálogo)</span>
                </div>
                <div class="material-inspector__photo-stage" id="ent-insp-photo-stage">
                  <div class="material-inspector__photo-empty">
                    <span class="material-inspector__photo-icon">${ICONS.estoque}</span>
                    <strong>Nenhum material selecionado</strong>
                    <span>Adicione um material acima para visualizar os dados e o novo saldo.</span>
                  </div>
                </div>
              </div>

              <div class="material-inspector__section">
                <div class="material-inspector__section-head">
                  <span class="field__label">Fotos da Entrada / Nota Fiscal</span>
                  <label class="btn btn--secondary btn--xs" style="cursor: pointer;">
                    <span class="btn__icon">${ICONS.images}</span>
                    <span>Anexar</span>
                    <input type="file" id="ent-fotos-input-side" accept="image/*" multiple hidden />
                  </label>
                </div>
                <div class="photo-thumbs" id="ent-thumbs"></div>
                <span class="field__hint" id="ent-thumbs-empty">Nenhuma foto anexada. Toque em "Anexar" ou "Fotos" na barra superior.</span>
              </div>
            </div>
          </aside>
        </div>

        <div id="ent-feedback" class="form-feedback saida-pdv-feedback"></div>

        <!-- RODAPÉ FIXO -->
        <div class="modal__footer saida-pdv-footer">
          <div class="saida-pdv-footer__hints hide-sm">
            <span><kbd class="kbd-hint">Ctrl+Enter</kbd> Buscar item</span>
            <span><kbd class="kbd-hint">F4</kbd> Observação</span>
            <span><kbd class="kbd-hint">F5</kbd> Fornecedor</span>
            <span><kbd class="kbd-hint">F2</kbd> Finalizar</span>
          </div>
          <button type="submit" class="btn btn--success" id="ent-submit">
            <span id="ent-submit-label">Finalizar Entrada</span>
            <kbd class="kbd-hint hide-sm">F2</kbd>
          </button>
        </div>

        <!-- SUB-OVERLAY: FORNECEDOR / NF (F5) -->
        <div class="saida-suboverlay saida-suboverlay--center" id="ent-forn-overlay" hidden>
          <div class="saida-suboverlay__card saida-suboverlay__card--sm" role="dialog" aria-modal="true" aria-label="Fornecedor ou Nota Fiscal">
            <div class="saida-suboverlay__head">
              <div>
                <h3 class="saida-suboverlay__title">Fornecedor / Nota Fiscal</h3>
                <p class="saida-suboverlay__sub">Informe a origem ou o número da NF desta entrada</p>
              </div>
              <button type="button" class="icon-btn" id="ent-forn-close" aria-label="Fechar fornecedor">
                ${ICONS.close}
              </button>
            </div>
            <div class="saida-suboverlay__body">
              <input
                type="text"
                id="ent-forn-input"
                class="input"
                placeholder="Ex: Distribuidora Silva — NF 1042"
                autocomplete="off"
                data-custom-enter="1"
              />
            </div>
            <div class="saida-suboverlay__foot">
              <button type="button" class="btn btn--ghost btn--sm" id="ent-forn-clear">Limpar</button>
              <button type="button" class="btn btn--primary btn--sm" id="ent-forn-save">Concluir</button>
            </div>
          </div>
        </div>

        <!-- SUB-OVERLAY: OBSERVAÇÃO DA ENTRADA (F4) -->
        <div class="saida-suboverlay saida-suboverlay--center" id="ent-obs-overlay" hidden>
          <div class="saida-suboverlay__card saida-suboverlay__card--sm" role="dialog" aria-modal="true" aria-label="Observação da Entrada">
            <div class="saida-suboverlay__head">
              <div>
                <h3 class="saida-suboverlay__title">Observação da Entrada</h3>
                <p class="saida-suboverlay__sub">Compra mensal, reposição, devolução ou detalhes</p>
              </div>
              <button type="button" class="icon-btn" id="ent-obs-close" aria-label="Fechar observação">
                ${ICONS.close}
              </button>
            </div>
            <div class="saida-suboverlay__body">
              <textarea
                id="ent-obs-input"
                class="input textarea"
                rows="4"
                placeholder="Ex: Compra mensal, reposição de estoque..."
                data-custom-enter="1"
              ></textarea>
            </div>
            <div class="saida-suboverlay__foot">
              <button type="button" class="btn btn--ghost btn--sm" id="ent-obs-clear">Limpar</button>
              <button type="button" class="btn btn--primary btn--sm" id="ent-obs-save">Concluir</button>
            </div>
          </div>
        </div>
      </form>
    `,
    onMount(modal) {
      modal.dataset.f2Submit = '1';
      modal.classList.add('modal--saida-pdv');

      const form = modal.querySelector('#entrada-form');
      const voltarBtn = modal.querySelector('#ent-nav-voltar');
      const obsNavBtn = modal.querySelector('#ent-nav-obs');
      const obsDotEl = modal.querySelector('#ent-obs-dot');
      const fornNavBtn = modal.querySelector('#ent-nav-forn');
      const selectedFornEl = modal.querySelector('#ent-selected-forn');
      const fotosCountEl = modal.querySelector('#ent-fotos-count');
      const fotosNavLabel = modal.querySelector('#ent-nav-fotos-label');
      const fotosInputTop = modal.querySelector('#ent-fotos-input');
      const fotosInputSide = modal.querySelector('#ent-fotos-input-side');
      const thumbsEl = modal.querySelector('#ent-thumbs');
      const thumbsEmptyEl = modal.querySelector('#ent-thumbs-empty');
      const configNavBtn = modal.querySelector('#ent-nav-config');
      const configMenu = modal.querySelector('#ent-config-menu');
      const configClearBtn = modal.querySelector('#ent-config-clear');
      const dataInput = modal.querySelector('#ent-data');

      const searchInput = modal.querySelector('#ent-item-search');
      const acDropdown = modal.querySelector('#ent-ac-dropdown');
      const qtyInput = modal.querySelector('#ent-item-qty');
      const unitLabelEl = modal.querySelector('#ent-item-unit');
      const confirmItemBtn = modal.querySelector('#ent-item-confirm');
      const addbarHintEl = modal.querySelector('#ent-addbar-hint');

      const listEl = modal.querySelector('#ent-items-list');
      const countEl = modal.querySelector('#ent-items-count');
      const submitBtn = modal.querySelector('#ent-submit');
      const submitLabelEl = modal.querySelector('#ent-submit-label');
      const feedback = modal.querySelector('#ent-feedback');

      const fornOverlay = modal.querySelector('#ent-forn-overlay');
      const fornCloseBtn = modal.querySelector('#ent-forn-close');
      const fornInput = modal.querySelector('#ent-forn-input');
      const fornClearBtn = modal.querySelector('#ent-forn-clear');
      const fornSaveBtn = modal.querySelector('#ent-forn-save');

      const obsOverlay = modal.querySelector('#ent-obs-overlay');
      const obsCloseBtn = modal.querySelector('#ent-obs-close');
      const obsInput = modal.querySelector('#ent-obs-input');
      const obsClearBtn = modal.querySelector('#ent-obs-clear');
      const obsSaveBtn = modal.querySelector('#ent-obs-save');

      const inspEyebrow = modal.querySelector('#ent-insp-eyebrow');
      const inspTitle = modal.querySelector('#ent-insp-title');
      const inspCat = modal.querySelector('#ent-insp-cat');
      const inspSaldo = modal.querySelector('#ent-insp-saldo');
      const inspMeta = modal.querySelector('#ent-insp-meta');
      const inspPhotoStage = modal.querySelector('#ent-insp-photo-stage');

      let selectedMaterial = null;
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

      const getAddedQtyForMat = (matId) =>
        itemsState.reduce(
          (acc, item) =>
            item.material_id === matId ? Number((acc + item.quantidade).toFixed(2)) : acc,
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

      // ---- AUTOCOMPLETE MATERIAIS ----

      const filterMaterials = (rawQuery) => {
        const q = normalizeSearchText(rawQuery);
        if (!q) return availableMateriais.slice(0, 40);

        const scored = [];
        for (const m of availableMateriais) {
          const codeNorm = normalizeSearchText(m.codigo);
          const barcodeNorm = normalizeSearchText(m.codigo_barras);
          const nameNorm = normalizeSearchText(m.nome);
          const marcaNorm = normalizeSearchText(m.marca);

          let score = 0;
          if ((barcodeNorm && barcodeNorm === q) || (codeNorm && codeNorm === q)) {
            score = 100;
          } else if (
            (barcodeNorm && barcodeNorm.startsWith(q)) ||
            (codeNorm && codeNorm.startsWith(q))
          ) {
            score = 80;
          } else if (nameNorm.startsWith(q)) {
            score = 65;
          } else if (
            nameNorm.includes(q) ||
            codeNorm.includes(q) ||
            barcodeNorm.includes(q) ||
            marcaNorm.includes(q)
          ) {
            score = 40;
          }
          if (score > 0) scored.push({ m, score });
        }

        scored.sort((a, b) =>
          b.score !== a.score ? b.score - a.score : a.m.nome.localeCompare(b.m.nome, 'pt-BR')
        );
        return scored.slice(0, 35).map((e) => e.m);
      };

      const closeAutocomplete = () => {
        acOpen = false;
        acDropdown.hidden = true;
      };

      const renderAutocomplete = () => {
        const raw = searchInput.value;
        acResults = filterMaterials(raw);
        if (acActiveIdx >= acResults.length) acActiveIdx = 0;
        if (acActiveIdx < 0) acActiveIdx = 0;

        if (acResults.length === 0) {
          acDropdown.innerHTML = `<div class="saida-ac-empty">Nenhum material encontrado para "${escapeHtml(
            raw
          )}".</div>`;
          acDropdown.hidden = false;
          acOpen = true;
          return;
        }

        acDropdown.innerHTML = acResults
          .map((m, idx) => {
            const codes = [
              m.codigo ? `Cód: ${m.codigo}` : null,
              m.codigo_barras ? `EAN: ${m.codigo_barras}` : null,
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
                    <span>${escapeHtml(m.nome)}</span>
                    ${renderMarcaInline(m.marca)}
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
                  Saldo: ${escapeHtml(formatNumber(m.quantidade_atual))} ${escapeHtml(
              m.unidade || 'un'
            )}
                </span>
              </button>
            `;
          })
          .join('');

        acDropdown.hidden = false;
        acOpen = true;

        acDropdown.querySelectorAll('[data-ac-idx]').forEach((btn) => {
          btn.addEventListener('mousedown', (e) => {
            e.preventDefault();
            const mat = acResults[Number(btn.dataset.acIdx)];
            if (mat) chooseMaterialForQty(mat);
          });
        });

        const activeOpt = acDropdown.querySelector('.saida-ac-option--active');
        if (activeOpt && typeof activeOpt.scrollIntoView === 'function') {
          activeOpt.scrollIntoView({ block: 'nearest' });
        }
      };

      const chooseMaterialForQty = (mat) => {
        selectedMaterial = mat;
        searchInput.value = mat.nome;
        unitLabelEl.textContent = mat.unidade || 'un';
        closeAutocomplete();
        setAddbarHint(
          `Selecionado: ${mat.nome}${mat.marca ? ` (${mat.marca})` : ''} — Saldo atual: ${formatNumber(
            mat.quantidade_atual
          )} ${mat.unidade || 'un'}`
        );
        if (!qtyInput.value) qtyInput.value = '1';
        qtyInput.focus();
        qtyInput.select();
      };

      const commitCurrentItem = () => {
        if (!selectedMaterial) {
          const matches = filterMaterials(searchInput.value);
          if (searchInput.value.trim() && matches.length > 0) {
            selectedMaterial = matches[0];
          }
        }
        if (!selectedMaterial) {
          setAddbarHint('Selecione um material antes de adicionar.', true);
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

        itemSeq += 1;
        const newUid = String(itemSeq);
        itemsState.push({
          uid: newUid,
          material_id: selectedMaterial.id,
          quantidade: Number(qty.toFixed(2)),
        });

        activeItemUid = newUid;
        selectedMaterial = null;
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
        selectedMaterial = null;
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
        if (!selectedMaterial && searchInput.value.trim().length > 0) {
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
          if (selectedMaterial && searchInput.value.trim() === selectedMaterial.nome) {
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
          const matches = acOpen ? acResults : filterMaterials(raw);
          const chosen = matches[acActiveIdx] || matches[0];
          if (chosen) {
            chooseMaterialForQty(chosen);
          } else {
            setAddbarHint(`Nenhum material encontrado para "${raw}".`, true);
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

      // ---- INSPECTOR & LISTA LIMPA ----

      const renderInspector = () => {
        const activeItem = itemsState.find((i) => i.uid === activeItemUid) || null;
        if (!activeItem) {
          inspEyebrow.textContent = 'Nenhum item selecionado';
          inspTitle.textContent = 'Adicione um item acima';
          inspCat.style.display = 'none';
          inspSaldo.style.display = 'none';
          inspMeta.style.display = 'none';
          inspPhotoStage.innerHTML = `
            <div class="material-inspector__photo-empty">
              <span class="material-inspector__photo-icon">${ICONS.estoque}</span>
              <strong>Nenhum material selecionado</strong>
              <span>Adicione um item na barra acima para ver a foto e o novo saldo em estoque.</span>
            </div>
          `;
          return;
        }

        const itemIdx = itemsState.indexOf(activeItem);
        const mat = materialById.get(activeItem.material_id) || null;
        inspEyebrow.textContent = `Item #${itemIdx + 1} da Entrada`;
        if (mat) {
          inspTitle.innerHTML = `<span class="name-with-badge"><span>${escapeHtml(
            mat.nome
          )}</span>${renderMarcaInline(mat.marca)}</span>`;
          inspCat.textContent = mat.categoria || 'Geral';
          inspCat.style.display = 'inline-flex';

          const atual = Number(mat.quantidade_atual) || 0;
          const totalEntradaMat = getAddedQtyForMat(mat.id);
          const novoSaldo = Number((atual + totalEntradaMat).toFixed(2));
          const unit = mat.unidade || 'un';
          inspSaldo.innerHTML = `
            <span class="cell-secondary">Saldo: <strong class="mono">${escapeHtml(
              formatNumber(atual)
            )} ${escapeHtml(unit)}</strong></span>
            <span class="entrada-saldo-card__delta mono">+${escapeHtml(
              formatNumber(totalEntradaMat)
            )} → ${escapeHtml(formatNumber(novoSaldo))} ${escapeHtml(unit)}</span>
          `;
          inspSaldo.style.display = 'flex';

          const chips = [
            mat.codigo ? `Código: ${mat.codigo}` : null,
            mat.codigo_barras ? `EAN: ${mat.codigo_barras}` : null,
            mat.localizacao ? `Local: ${mat.localizacao}` : null,
          ].filter(Boolean);
          inspMeta.innerHTML = chips
            .map((c) => `<span class="material-inspector__chip">${escapeHtml(c)}</span>`)
            .join('');
          inspMeta.style.display = chips.length > 0 ? 'flex' : 'none';

          if (mat.foto_url) {
            inspPhotoStage.innerHTML = `
              <a href="${escapeHtml(mat.foto_url)}" target="_blank" rel="noopener" class="material-inspector__photo-link">
                <img src="${escapeHtml(mat.foto_url)}" alt="Foto do material" class="material-inspector__photo-img" />
              </a>
            `;
          } else {
            inspPhotoStage.innerHTML = `
              <div class="material-inspector__photo-empty">
                <span class="material-inspector__photo-icon">${ICONS.camera}</span>
                <strong>Sem foto no catálogo</strong>
                <span>Você pode cadastrar uma foto fixa editando este material em Estoque.</span>
              </div>
            `;
          }
        }
      };

      const renderItemsAndInspector = () => {
        const total = itemsState.length;
        countEl.textContent = total === 1 ? '1 item' : `${total} itens`;
        if (!submitBtn.dataset.submitting) {
          submitLabelEl.textContent =
            total === 0 ? 'Finalizar Entrada' : `Finalizar Entrada (${total})`;
        }

        if (total === 0) {
          activeItemUid = null;
          listEl.innerHTML = `
            <div class="saida-clean-empty">
              <p>Nenhum item adicionado ainda.</p>
              <span>Digite o nome, código interno ou código de barras acima e pressione <strong>Enter</strong>.</span>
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
            const mat = materialById.get(item.material_id) || {};
            const isActive = item.uid === activeItemUid;
            const isEditingQty = item.uid === editingQtyUid;
            const unit = mat.unidade || 'un';
            return `
              <div
                class="saida-clean-row ${isActive ? 'saida-clean-row--active' : ''}"
                data-item-uid="${escapeHtml(item.uid)}"
              >
                <div class="saida-clean-row__name">
                  <span class="saida-clean-row__num mono">${idx + 1}</span>
                  <span class="cell-primary name-with-badge">
                    <span>${escapeHtml(mat.nome || 'Material removido')}</span>
                    ${renderMarcaInline(mat.marca)}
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
                  <button
                    type="button"
                    class="icon-btn icon-btn--danger saida-clean-row__remove"
                    data-remove-uid="${escapeHtml(item.uid)}"
                    title="Remover item"
                    aria-label="Remover item"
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

        listEl.querySelectorAll('[data-remove-uid]').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const uid = btn.dataset.removeUid;
            const idx = itemsState.findIndex((i) => i.uid === uid);
            if (idx === -1) return;
            itemsState.splice(idx, 1);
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

      // ---- FINALIZAR ENTRADA ----

      const handleSubmitEntrada = async () => {
        if (submitBtn.dataset.submitting) return;
        feedback.className = 'form-feedback saida-pdv-feedback';
        feedback.textContent = '';

        if (selectedMaterial && Number(qtyInput.value) > 0) {
          const prevLen = itemsState.length;
          commitCurrentItem();
          if (itemsState.length === prevLen) return;
        }

        if (itemsState.length === 0) {
          feedback.className = 'form-feedback form-feedback--error saida-pdv-feedback';
          feedback.textContent = 'Adicione pelo menos um material antes de finalizar a entrada.';
          focusItemSearch(false);
          return;
        }

        const rawDate = dataInput ? dataInput.value : defaultDateValue;
        const data_movimentacao =
          rawDate === defaultDateValue ? new Date().toISOString() : rawDate;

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
                  itemsState[0].material_id,
                  selectedFiles.map((s) => s.file),
                  'mat-entrada'
                )
              : [];

          submitLabelEl.textContent = 'Salvando...';

          for (const item of itemsState) {
            await registrarMovimentacao({
              tipo: 'entrada',
              material_id: item.material_id,
              quantidade: item.quantidade,
              fornecedor: entradaFornecedor || null,
              observacao: entradaObservacao || null,
              data_movimentacao,
              fotos_urls: fotosUrls,
            });
          }

          revokeAllFiles();
          closeModal();
          showToast(
            itemsState.length === 1
              ? 'Entrada registrada e estoque atualizado!'
              : `Entrada (${itemsState.length} itens) registrada e estoque atualizado!`,
            'success'
          );
          await refreshDataAndRender(true);
        } catch (err) {
          feedback.className = 'form-feedback form-feedback--error saida-pdv-feedback';
          feedback.textContent = err.message || 'Erro ao registrar entrada.';
          submitBtn.disabled = false;
          delete submitBtn.dataset.submitting;
          renderItemsAndInspector();
        }
      };

      form.addEventListener('submit', (e) => {
        e.preventDefault();
        handleSubmitEntrada();
      });

      voltarBtn.addEventListener('click', () => {
        revokeAllFiles();
        closeModal();
      });

      // ---- ATALHOS DE TECLADO ----

      const handleEntradaKeydown = (e) => {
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
          handleSubmitEntrada();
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

      document.addEventListener('keydown', handleEntradaKeydown, true);

      renderTopNavState();
      renderThumbs();
      renderItemsAndInspector();

      let initialFocusTimer = null;
      if (preselectedMaterialId && materialById.has(preselectedMaterialId)) {
        chooseMaterialForQty(materialById.get(preselectedMaterialId));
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
        document.removeEventListener('keydown', handleEntradaKeydown, true);
        revokeAllFiles();
      };
    },
  });
}

function openEditNotaSaida(nota, options = {}) {
  if (!nota) return;
  if (nota.legacy) {
    showToast(
      'Execute o SQL supabase/migration_notas_saida.sql no Supabase para editar notas.',
      'warning'
    );
    return;
  }

  // Em notas já finalizadas (aba Finalizadas), editar abre o ajuste de devolução (o que voltou ou não)
  if (nota.finalizada && !(options && options.forceFullEdit)) {
    openDevolucaoNotaModal(nota);
    return;
  }

  // Inclui funcionários ativos + o funcionário original da nota (caso tenha sido desativado depois)
  const funcionariosList = state.funcionarios.filter(
    (f) => f.ativo || f.id === nota.funcionario_id
  );

  // Inclui materiais com saldo > 0 + materiais já presentes na nota (mesmo que saldo atual seja 0)
  const existingMatIds = new Set((nota.itens || []).map((i) => i.material_id));
  const availableMateriais = state.materiais.filter(
    (m) => Number(m.quantidade_atual) > 0 || existingMatIds.has(m.id)
  );

  openSaidaFormModal({
    availableMateriais,
    activeFuncionarios: funcionariosList,
    preselectedMaterialId: '',
    existingNota: nota,
  });
}

function openSaidaFormModal({
  availableMateriais,
  activeFuncionarios,
  preselectedMaterialId = '',
  existingNota = null,
}) {
  const isEdit = Boolean(existingNota);
  const materialById = new Map(availableMateriais.map((m) => [m.id, m]));
  const funcById = new Map(activeFuncionarios.map((f) => [f.id, f]));
  let itemSeq = 0;

  // Quantidade original desta nota por material (para calcular saldo máximo real durante edição)
  const originalQtyByMat = new Map();
  if (isEdit && Array.isArray(existingNota.itens)) {
    existingNota.itens.forEach((item) => {
      originalQtyByMat.set(
        item.material_id,
        Number(
          ((originalQtyByMat.get(item.material_id) || 0) + Number(item.quantidade)).toFixed(2)
        )
      );
    });
  }

  const getMaxAvailableForMat = (matId) => {
    const mat = materialById.get(matId);
    if (!mat) return 0;
    const base = Number(mat.quantidade_atual) || 0;
    const orig = originalQtyByMat.get(matId) || 0;
    return Number((base + orig).toFixed(2));
  };

  const initialDateValue = isEdit
    ? toLocalDateTimeInput(new Date(existingNota.data_saida))
    : toLocalDateTimeInput();
  let selectedFuncionarioId = isEdit ? existingNota.funcionario_id || '' : '';
  let notaObservacao = isEdit ? existingNota.observacao || '' : '';

  const itemsState = [];
  if (isEdit && Array.isArray(existingNota.itens) && existingNota.itens.length > 0) {
    existingNota.itens.forEach((item) => {
      itemSeq += 1;
      itemsState.push({
        uid: String(itemSeq),
        material_id: item.material_id,
        quantidade: Number(item.quantidade) || 0,
        observacao: item.observacao || '',
        foto_url: item.foto_url || null,
        pendingFile: null,
        pendingPreviewUrl: null,
        saveAsCatalogFoto: false,
      });
    });
  }

  let activeItemUid = itemsState.length > 0 ? itemsState[0].uid : null;
  let editingQtyUid = null;

  openModal({
    title: isEdit ? `Saída ${formatNotaNumero(existingNota.numero)}` : 'Saída',
    subtitle: '',
    size: 'full',
    bodyHtml: `
      <form id="saida-form" class="saida-pdv-form" data-custom-enter-zone="1" novalidate>
        <!-- TOP NAV FIXA -->
        <nav class="saida-topnav" aria-label="Ações da Saída">
          <div class="saida-topnav__left">
            <button type="button" class="saida-topnav__btn" id="saida-nav-voltar" title="Voltar (Esc)">
              <span class="btn__icon">${ICONS.arrowLeft}</span>
              <span>Voltar</span>
            </button>

            <button type="button" class="saida-topnav__btn" id="saida-nav-obs" title="Observação da nota (F4)">
              <span class="btn__icon">${ICONS.note}</span>
              <span>Observação</span>
              <span class="saida-topnav__dot" id="saida-obs-dot" hidden></span>
              <kbd class="kbd-hint hide-sm">F4</kbd>
            </button>

            <div class="saida-topnav__colab-group">
              <button type="button" class="saida-topnav__btn" id="saida-nav-colab" title="Selecionar Colaborador Responsável (F5)">
                <span class="btn__icon">${ICONS.user}</span>
                <span>Colaborador</span>
                <kbd class="kbd-hint hide-sm">F5</kbd>
              </button>
              <div class="saida-topnav__colab-name" id="saida-selected-colab" aria-live="polite"></div>
            </div>
          </div>

          <div class="saida-topnav__right">
            <div class="saida-config-anchor">
              <button
                type="button"
                class="icon-btn saida-topnav__more"
                id="saida-nav-config"
                aria-label="Configurações da saída"
                aria-haspopup="true"
                aria-expanded="false"
                title="Configurações"
              >
                ${ICONS.moreVertical}
              </button>

              <div class="saida-config-menu" id="saida-config-menu" hidden>
                <div class="saida-config-menu__section">
                  <label for="saida-data" class="field__label">Data / Hora da Saída</label>
                  <input
                    type="datetime-local"
                    id="saida-data"
                    class="input"
                    value="${escapeHtml(initialDateValue)}"
                  />
                </div>
                <div class="saida-config-menu__divider"></div>
                <div class="saida-config-menu__section">
                  <span class="field__label">Atalhos rápidos</span>
                  <ul class="saida-shortcuts-list">
                    <li><span>Focar busca de item</span><kbd class="kbd-hint">Ctrl+Enter</kbd></li>
                    <li><span>Selecionar / Adicionar</span><kbd class="kbd-hint">Enter</kbd></li>
                    <li><span>Observação</span><kbd class="kbd-hint">F4</kbd></li>
                    <li><span>Colaborador</span><kbd class="kbd-hint">F5</kbd></li>
                    <li><span>Finalizar nota</span><kbd class="kbd-hint">F2</kbd></li>
                  </ul>
                </div>
                <div class="saida-config-menu__divider"></div>
                <button type="button" class="saida-config-menu__action saida-config-menu__action--danger" id="saida-config-clear">
                  <span class="btn__icon">${ICONS.trash}</span>
                  <span>Limpar itens da nota</span>
                </button>
              </div>
            </div>
          </div>
        </nav>

        <!-- BOX FIXA: ADICIONAR ITEM -->
        <div class="saida-addbar">
          ${
            availableMateriais.length === 0
              ? '<div class="form-feedback form-feedback--error" style="margin: 0;">Todos os materiais estão com saldo zerado. Registre uma entrada em Estoque primeiro.</div>'
              : `
            <div class="saida-addbar__row">
              <div class="saida-addbar__search-wrap">
                <span class="search-box__icon">${ICONS.search}</span>
                <input
                  type="text"
                  id="saida-item-search"
                  class="input input--search saida-addbar__search-input"
                  placeholder="Adicionar item (código interno, código de barras ou nome)..."
                  autocomplete="off"
                  spellcheck="false"
                  data-custom-enter="1"
                />
                <kbd class="kbd-hint saida-addbar__kbd hide-sm">Ctrl+Enter</kbd>
                <div class="saida-ac-dropdown" id="saida-ac-dropdown" role="listbox" hidden></div>
              </div>

              <div class="saida-addbar__qty-wrap">
                <input
                  type="number"
                  id="saida-item-qty"
                  class="input mono saida-addbar__qty-input"
                  step="any"
                  min="0.01"
                  placeholder="Qtd."
                  aria-label="Quantidade do item"
                  data-custom-enter="1"
                />
                <span class="saida-addbar__unit mono" id="saida-item-unit">un</span>
              </div>

              <button
                type="button"
                class="btn btn--primary saida-addbar__confirm"
                id="saida-item-confirm"
                title="Adicionar item à nota (Enter)"
              >
                <span class="btn__icon">${ICONS.plus}</span>
                <span class="hide-sm">Adicionar</span>
              </button>
            </div>
            <div class="saida-addbar__status" id="saida-addbar-hint" aria-live="polite"></div>
          `
          }
        </div>

        <!-- ÁREA PRINCIPAL: LISTA DE ITENS (ESQUERDA) + FOTO/OBS DO ITEM (DIREITA) -->
        <div class="saida-workspace">
          <div class="saida-items-pane">
            <div class="saida-items-pane__head">
              <span class="field__label">Itens da Nota</span>
              <span class="saida-items__count" id="saida-items-count">0 itens</span>
            </div>

            <div class="saida-clean-list" id="saida-items-list"></div>
          </div>

          <aside class="nota-split__right saida-inspector-pane" aria-label="Foto e observações do material selecionado">
            <div class="material-inspector" id="saida-material-inspector">
              <div class="material-inspector__head">
                <div>
                  <span class="material-inspector__eyebrow" id="insp-item-eyebrow">Nenhum item selecionado</span>
                  <h3 class="material-inspector__title" id="insp-item-title">Adicione um item acima</h3>
                </div>
                <span class="tag" id="insp-item-cat" style="display: none;"></span>
              </div>

              <div class="material-inspector__meta" id="insp-item-meta" style="display: none;"></div>

              <div class="material-inspector__section">
                <div class="material-inspector__section-head">
                  <span class="field__label">Foto do Material</span>
                  <span class="status-pill status-pill--muted" id="insp-photo-source" style="display: none;"></span>
                </div>
                <div class="material-inspector__photo-stage" id="insp-photo-stage">
                  <div class="material-inspector__photo-empty">
                    <span class="material-inspector__photo-icon">${ICONS.camera}</span>
                    <strong>Nenhuma foto anexada</strong>
                    <span>Adicione um item à nota para visualizar ou anexar uma foto.</span>
                  </div>
                </div>
                <div class="material-inspector__photo-actions">
                  <label class="btn btn--secondary btn--sm" id="insp-photo-upload-label">
                    <span class="btn__icon">${ICONS.camera}</span>
                    <span id="insp-photo-upload-text">Adicionar Foto</span>
                    <input type="file" id="insp-photo-input" accept="image/*" hidden />
                  </label>
                  <button type="button" class="btn btn--ghost btn--sm" id="insp-photo-remove" style="display: none;">
                    Remover Foto
                  </button>
                </div>
                <label class="checkbox-inline" id="insp-catalog-foto-wrap" style="display: none;">
                  <input type="checkbox" id="insp-save-catalog-foto" />
                  <span>Salvar também como foto padrão deste material no Estoque</span>
                </label>
              </div>

              <div class="material-inspector__catalog-obs" id="insp-catalog-obs" style="display: none;"></div>

              <div class="material-inspector__section material-inspector__section--grow">
                <label for="insp-item-obs" class="field__label">Observações quanto ao Material</label>
                <textarea
                  id="insp-item-obs"
                  class="input textarea material-inspector__textarea"
                  rows="4"
                  placeholder="Ex: Estado da ferramenta na retirada, número de série, acessórios entregues..."
                  disabled
                ></textarea>
              </div>
            </div>
          </aside>
        </div>

        <div id="saida-feedback" class="form-feedback saida-pdv-feedback"></div>

        <!-- RODAPÉ FIXO -->
        <div class="modal__footer saida-pdv-footer">
          <div class="saida-pdv-footer__hints hide-sm">
            <span><kbd class="kbd-hint">Ctrl+Enter</kbd> Buscar item</span>
            <span><kbd class="kbd-hint">F4</kbd> Observação</span>
            <span><kbd class="kbd-hint">F5</kbd> Colaborador</span>
            <span><kbd class="kbd-hint">F2</kbd> Finalizar</span>
          </div>
          <button
            type="submit"
            class="btn btn--primary"
            id="saida-submit"
            ${availableMateriais.length === 0 ? 'disabled' : ''}
          >
            <span id="saida-submit-label">${isEdit ? 'Salvar Alterações' : 'Finalizar Saída'}</span>
            <kbd class="kbd-hint hide-sm">F2</kbd>
          </button>
        </div>

        <!-- SUB-OVERLAY: PESQUISA DE COLABORADOR (F5) -->
        <div class="saida-suboverlay" id="saida-colab-overlay" hidden>
          <div class="saida-suboverlay__card" role="dialog" aria-modal="true" aria-label="Selecionar Colaborador">
            <div class="saida-suboverlay__head">
              <div>
                <h3 class="saida-suboverlay__title">Selecionar Colaborador</h3>
                <p class="saida-suboverlay__sub">Digite para filtrar por nome, cargo, matrícula ou setor</p>
              </div>
              <button type="button" class="icon-btn" id="saida-colab-close" aria-label="Fechar busca de colaborador">
                ${ICONS.close}
              </button>
            </div>
            <div class="saida-suboverlay__search">
              <div class="search-box" style="max-width: none;">
                <span class="search-box__icon">${ICONS.search}</span>
                <input
                  type="text"
                  id="saida-colab-search"
                  class="input input--search"
                  placeholder="Buscar colaborador..."
                  autocomplete="off"
                  data-custom-enter="1"
                />
              </div>
            </div>
            <div class="saida-colab-list" id="saida-colab-list" role="listbox"></div>
          </div>
        </div>

        <!-- SUB-OVERLAY: OBSERVAÇÃO DA NOTA (F4) -->
        <div class="saida-suboverlay" id="saida-obs-overlay" hidden>
          <div class="saida-suboverlay__card saida-suboverlay__card--sm" role="dialog" aria-modal="true" aria-label="Observação da Saída">
            <div class="saida-suboverlay__head">
              <div>
                <h3 class="saida-suboverlay__title">Observação da Saída</h3>
                <p class="saida-suboverlay__sub">Destino, obra, OS ou anotação geral desta nota</p>
              </div>
              <button type="button" class="icon-btn" id="saida-obs-close" aria-label="Fechar observação">
                ${ICONS.close}
              </button>
            </div>
            <div class="saida-suboverlay__body">
              <textarea
                id="saida-obs-input"
                class="input textarea"
                rows="4"
                placeholder="Ex: Manutenção linha 2, obra galpão norte, OS 450..."
                data-custom-enter="1"
              >${escapeHtml(notaObservacao)}</textarea>
            </div>
            <div class="saida-suboverlay__foot">
              <button type="button" class="btn btn--ghost btn--sm" id="saida-obs-clear">Limpar</button>
              <button type="button" class="btn btn--primary btn--sm" id="saida-obs-save">Concluir</button>
            </div>
          </div>
        </div>

        <!-- SUB-OVERLAY: DESTINO DA NOTA AO FINALIZAR (NÃO ASSINADAS / ASSINADAS / CONTÍNUAS) -->
        <div class="saida-suboverlay saida-suboverlay--center" id="saida-destino-overlay" hidden>
          <div class="saida-suboverlay__card saida-suboverlay__card--sm" role="dialog" aria-modal="true" aria-label="Escolher destino da nota">
            <div class="saida-suboverlay__head">
              <div>
                <h3 class="saida-suboverlay__title">Para onde enviar esta nota?</h3>
                <p class="saida-suboverlay__sub" id="saida-destino-summary">Selecione o tipo da nota para concluir</p>
              </div>
              <button type="button" class="icon-btn" id="saida-destino-close" aria-label="Voltar para a nota">
                ${ICONS.close}
              </button>
            </div>

            <div class="saida-destino-options" id="saida-destino-options" role="listbox">
              <button type="button" class="saida-destino-btn saida-destino-btn--warning" data-destino="nao_assinadas" role="option">
                <span class="saida-destino-btn__icon">${ICONS.receipt}</span>
                <span class="saida-destino-btn__content">
                  <strong>Não assinadas</strong>
                  <span>Pedido em aberto aguardando assinatura</span>
                </span>
                <kbd class="kbd-hint hide-sm">1</kbd>
              </button>

              <button type="button" class="saida-destino-btn saida-destino-btn--ok" data-destino="assinadas" role="option">
                <span class="saida-destino-btn__icon">${ICONS.checkCircle}</span>
                <span class="saida-destino-btn__content">
                  <strong>Assinadas</strong>
                  <span>Nota já assinada e concluída</span>
                </span>
                <kbd class="kbd-hint hide-sm">2</kbd>
              </button>

              <button type="button" class="saida-destino-btn saida-destino-btn--info" data-destino="continuo" role="option">
                <span class="saida-destino-btn__icon">${ICONS.repeat}</span>
                <span class="saida-destino-btn__content">
                  <strong>Contínuas</strong>
                  <span>Ferramentas/materiais por tempo indeterminado</span>
                </span>
                <kbd class="kbd-hint hide-sm">3</kbd>
              </button>
            </div>

            <div id="saida-destino-feedback" class="form-feedback saida-destino-feedback"></div>

            <div class="saida-suboverlay__foot">
              <span class="saida-destino-status" id="saida-destino-status"></span>
              <button type="button" class="btn btn--secondary btn--sm" id="saida-destino-cancel">Voltar</button>
            </div>
          </div>
        </div>
      </form>
    `,
    onMount(modal) {
      modal.dataset.f2Submit = '1';
      modal.classList.add('modal--saida-pdv');

      const form = modal.querySelector('#saida-form');
      const voltarBtn = modal.querySelector('#saida-nav-voltar');
      const obsNavBtn = modal.querySelector('#saida-nav-obs');
      const obsDotEl = modal.querySelector('#saida-obs-dot');
      const colabNavBtn = modal.querySelector('#saida-nav-colab');
      const selectedColabEl = modal.querySelector('#saida-selected-colab');
      const configNavBtn = modal.querySelector('#saida-nav-config');
      const configMenu = modal.querySelector('#saida-config-menu');
      const configClearBtn = modal.querySelector('#saida-config-clear');
      const dataInput = modal.querySelector('#saida-data');

      const searchInput = modal.querySelector('#saida-item-search');
      const acDropdown = modal.querySelector('#saida-ac-dropdown');
      const qtyInput = modal.querySelector('#saida-item-qty');
      const unitLabelEl = modal.querySelector('#saida-item-unit');
      const confirmItemBtn = modal.querySelector('#saida-item-confirm');
      const addbarHintEl = modal.querySelector('#saida-addbar-hint');

      const listEl = modal.querySelector('#saida-items-list');
      const countEl = modal.querySelector('#saida-items-count');
      const submitBtn = modal.querySelector('#saida-submit');
      const submitLabelEl = modal.querySelector('#saida-submit-label');
      const feedback = modal.querySelector('#saida-feedback');

      const colabOverlay = modal.querySelector('#saida-colab-overlay');
      const colabCloseBtn = modal.querySelector('#saida-colab-close');
      const colabSearchInput = modal.querySelector('#saida-colab-search');
      const colabListEl = modal.querySelector('#saida-colab-list');

      const obsOverlay = modal.querySelector('#saida-obs-overlay');
      const obsCloseBtn = modal.querySelector('#saida-obs-close');
      const obsInput = modal.querySelector('#saida-obs-input');
      const obsClearBtn = modal.querySelector('#saida-obs-clear');
      const obsSaveBtn = modal.querySelector('#saida-obs-save');

      const destinoOverlay = modal.querySelector('#saida-destino-overlay');
      const destinoCloseBtn = modal.querySelector('#saida-destino-close');
      const destinoCancelBtn = modal.querySelector('#saida-destino-cancel');
      const destinoSummaryEl = modal.querySelector('#saida-destino-summary');
      const destinoOptionsEl = modal.querySelector('#saida-destino-options');
      const destinoFeedback = modal.querySelector('#saida-destino-feedback');
      const destinoStatusEl = modal.querySelector('#saida-destino-status');
      const destinoButtons = Array.from(destinoOptionsEl.querySelectorAll('[data-destino]'));

      const inspEyebrow = modal.querySelector('#insp-item-eyebrow');
      const inspTitle = modal.querySelector('#insp-item-title');
      const inspCat = modal.querySelector('#insp-item-cat');
      const inspMeta = modal.querySelector('#insp-item-meta');
      const inspPhotoStage = modal.querySelector('#insp-photo-stage');
      const inspPhotoSource = modal.querySelector('#insp-photo-source');
      const inspPhotoInput = modal.querySelector('#insp-photo-input');
      const inspPhotoUploadLabel = modal.querySelector('#insp-photo-upload-label');
      const inspPhotoUploadText = modal.querySelector('#insp-photo-upload-text');
      const inspPhotoRemove = modal.querySelector('#insp-photo-remove');
      const inspCatalogFotoWrap = modal.querySelector('#insp-catalog-foto-wrap');
      const inspSaveCatalogFoto = modal.querySelector('#insp-save-catalog-foto');
      const inspCatalogObs = modal.querySelector('#insp-catalog-obs');
      const inspItemObs = modal.querySelector('#insp-item-obs');

      let selectedMaterial = null;
      let acResults = [];
      let acActiveIdx = 0;
      let acOpen = false;

      let colabResults = [...activeFuncionarios];
      let colabActiveIdx = 0;

      const revokeAllPreviews = () => {
        itemsState.forEach((item) => {
          if (item.pendingPreviewUrl) {
            URL.revokeObjectURL(item.pendingPreviewUrl);
          }
        });
      };

      const focusItemSearch = (selectAll = true) => {
        if (!searchInput) return;
        requestAnimationFrame(() => {
          searchInput.focus();
          if (selectAll && typeof searchInput.select === 'function') {
            searchInput.select();
          }
        });
      };

      const getRequestedQtyForMat = (matId, excludeUid = null) =>
        itemsState.reduce((acc, item) => {
          if (item.material_id === matId && item.uid !== excludeUid) {
            return Number((acc + (Number(item.quantidade) || 0)).toFixed(2));
          }
          return acc;
        }, 0);

      const getRemainingAvailableForMat = (matId, excludeUid = null) => {
        const maxAvail = getMaxAvailableForMat(matId);
        const used = getRequestedQtyForMat(matId, excludeUid);
        return Number(Math.max(0, maxAvail - used).toFixed(2));
      };

      const setAddbarHint = (text = '', isError = false) => {
        if (!addbarHintEl) return;
        addbarHintEl.textContent = text;
        addbarHintEl.className = isError
          ? 'saida-addbar__status saida-addbar__status--error'
          : 'saida-addbar__status';
      };

      // ---- TOP NAV STATE RENDERING ----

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
      };

      // ---- CONFIG MENU (3 PONTINHOS VERTICAIS) ----

      const setConfigMenuOpen = (open) => {
        configMenu.hidden = !open;
        configNavBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        configNavBtn.classList.toggle('saida-topnav__more--open', open);
      };

      configNavBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        setConfigMenuOpen(configMenu.hidden);
      });

      const handleOutsideConfigClick = (e) => {
        if (!configMenu.hidden && !e.target.closest('.saida-config-anchor')) {
          setConfigMenuOpen(false);
        }
      };
      modal.addEventListener('click', handleOutsideConfigClick);

      configClearBtn.addEventListener('click', () => {
        setConfigMenuOpen(false);
        if (itemsState.length === 0) return;
        revokeAllPreviews();
        itemsState.length = 0;
        activeItemUid = null;
        editingQtyUid = null;
        renderItemsAndInspector();
        focusItemSearch(false);
      });

      // ---- COLABORADOR PICKER (F5) ----

      const renderColabList = () => {
        const normQ = normalizeSearchText(colabSearchInput.value);
        colabResults = activeFuncionarios.filter((f) => {
          if (!normQ) return true;
          const haystack = normalizeSearchText(
            `${f.nome || ''} ${f.cargo || ''} ${f.matricula || ''} ${f.setor || ''}`
          );
          return haystack.includes(normQ);
        });

        if (colabActiveIdx >= colabResults.length) colabActiveIdx = 0;
        if (colabActiveIdx < 0) colabActiveIdx = 0;

        if (colabResults.length === 0) {
          colabListEl.innerHTML = `
            <div class="saida-colab-empty">Nenhum colaborador encontrado para "${escapeHtml(
              colabSearchInput.value
            )}".</div>
          `;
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
            const idx = Number(btn.dataset.colabIdx);
            const chosen = colabResults[idx];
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
        feedback.className = 'form-feedback';
        feedback.textContent = '';
        focusItemSearch(false);
      };

      const openColabOverlay = () => {
        setConfigMenuOpen(false);
        if (!obsOverlay.hidden) closeObsOverlay(true, false);
        colabOverlay.hidden = false;
        colabSearchInput.value = '';
        const preIdx = activeFuncionarios.findIndex((f) => f.id === selectedFuncionarioId);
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

      // ---- MATERIAL AUTOCOMPLETE (ADICIONAR ITEM) ----

      const filterMaterials = (rawQuery) => {
        const q = normalizeSearchText(rawQuery);
        if (!q) return availableMateriais.slice(0, 40);

        const scored = [];
        for (const m of availableMateriais) {
          const codeNorm = normalizeSearchText(m.codigo);
          const barcodeNorm = normalizeSearchText(m.codigo_barras);
          const nameNorm = normalizeSearchText(m.nome);
          const marcaNorm = normalizeSearchText(m.marca);

          let score = 0;
          if ((barcodeNorm && barcodeNorm === q) || (codeNorm && codeNorm === q)) {
            score = 100;
          } else if (
            (barcodeNorm && barcodeNorm.startsWith(q)) ||
            (codeNorm && codeNorm.startsWith(q))
          ) {
            score = 80;
          } else if (nameNorm.startsWith(q)) {
            score = 65;
          } else if (
            nameNorm.includes(q) ||
            codeNorm.includes(q) ||
            barcodeNorm.includes(q) ||
            marcaNorm.includes(q)
          ) {
            score = 40;
          }

          if (score > 0) {
            scored.push({ m, score });
          }
        }

        scored.sort((a, b) => {
          if (b.score !== a.score) return b.score - a.score;
          return a.m.nome.localeCompare(b.m.nome, 'pt-BR');
        });

        return scored.slice(0, 35).map((entry) => entry.m);
      };

      const closeAutocomplete = () => {
        acOpen = false;
        if (acDropdown) acDropdown.hidden = true;
      };

      const renderAutocomplete = () => {
        if (!acDropdown || !searchInput) return;
        const raw = searchInput.value;
        acResults = filterMaterials(raw);
        if (acActiveIdx >= acResults.length) acActiveIdx = 0;
        if (acActiveIdx < 0) acActiveIdx = 0;

        if (acResults.length === 0) {
          acDropdown.innerHTML = `
            <div class="saida-ac-empty">Nenhum material encontrado para "${escapeHtml(raw)}".</div>
          `;
          acDropdown.hidden = false;
          acOpen = true;
          return;
        }

        acDropdown.innerHTML = acResults
          .map((m, idx) => {
            const rem = getRemainingAvailableForMat(m.id);
            const codes = [
              m.codigo ? `Cód: ${m.codigo}` : null,
              m.codigo_barras ? `EAN: ${m.codigo_barras}` : null,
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
                    <span>${escapeHtml(m.nome)}</span>
                    ${renderMarcaInline(m.marca)}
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
                  Disp.: ${escapeHtml(formatNumber(rem))} ${escapeHtml(m.unidade || 'un')}
                </span>
              </button>
            `;
          })
          .join('');

        acDropdown.hidden = false;
        acOpen = true;

        acDropdown.querySelectorAll('[data-ac-idx]').forEach((btn) => {
          btn.addEventListener('mousedown', (e) => {
            // Usa mousedown para selecionar antes do blur do input
            e.preventDefault();
            const idx = Number(btn.dataset.acIdx);
            const mat = acResults[idx];
            if (mat) chooseMaterialForQty(mat);
          });
        });

        const activeOpt = acDropdown.querySelector('.saida-ac-option--active');
        if (activeOpt && typeof activeOpt.scrollIntoView === 'function') {
          activeOpt.scrollIntoView({ block: 'nearest' });
        }
      };

      const chooseMaterialForQty = (mat) => {
        selectedMaterial = mat;
        if (searchInput) searchInput.value = mat.nome;
        if (unitLabelEl) unitLabelEl.textContent = mat.unidade || 'un';
        closeAutocomplete();

        const rem = getRemainingAvailableForMat(mat.id);
        setAddbarHint(
          `Selecionado: ${mat.nome}${mat.marca ? ` (${mat.marca})` : ''} — Disponível: ${formatNumber(
            rem
          )} ${mat.unidade || 'un'}`,
          rem <= 0
        );

        if (qtyInput) {
          if (!qtyInput.value) qtyInput.value = '1';
          qtyInput.focus();
          qtyInput.select();
        }
      };

      const commitCurrentItem = () => {
        if (!searchInput || !qtyInput) return;

        // Se o usuário digitou e ainda não selecionou via Enter, tenta resolver automaticamente
        if (!selectedMaterial) {
          const matches = filterMaterials(searchInput.value);
          if (searchInput.value.trim() && matches.length > 0) {
            selectedMaterial = matches[0];
          }
        }

        if (!selectedMaterial) {
          setAddbarHint('Selecione um material antes de adicionar.', true);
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

        const rem = getRemainingAvailableForMat(selectedMaterial.id);
        if (qty > rem) {
          setAddbarHint(
            `Quantidade excede o saldo disponível (${formatNumber(rem)} ${
              selectedMaterial.unidade || 'un'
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
          material_id: selectedMaterial.id,
          quantidade: Number(qty.toFixed(2)),
          observacao: '',
          foto_url: null,
          pendingFile: null,
          pendingPreviewUrl: null,
          saveAsCatalogFoto: false,
        });

        activeItemUid = newUid;
        selectedMaterial = null;
        searchInput.value = '';
        qtyInput.value = '';
        if (unitLabelEl) unitLabelEl.textContent = 'un';
        closeAutocomplete();
        setAddbarHint('');
        feedback.className = 'form-feedback';
        feedback.textContent = '';

        renderItemsAndInspector();
        focusItemSearch(false);
      };

      if (searchInput && qtyInput) {
        searchInput.addEventListener('input', () => {
          selectedMaterial = null;
          if (unitLabelEl) unitLabelEl.textContent = 'un';
          setAddbarHint('');
          acActiveIdx = 0;
          if (searchInput.value.trim().length > 0) {
            renderAutocomplete();
          } else {
            closeAutocomplete();
          }
        });

        searchInput.addEventListener('focus', () => {
          if (!selectedMaterial && searchInput.value.trim().length > 0) {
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
            if (selectedMaterial && searchInput.value.trim() === selectedMaterial.nome) {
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
            const matches = acOpen ? acResults : filterMaterials(raw);
            const chosen = matches[acActiveIdx] || matches[0];
            if (chosen) {
              chooseMaterialForQty(chosen);
            } else {
              setAddbarHint(`Nenhum material encontrado para "${raw}".`, true);
            }
          }
        });

        qtyInput.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
            e.preventDefault();
            commitCurrentItem();
          }
        });

        if (confirmItemBtn) {
          confirmItemBtn.addEventListener('click', () => commitCurrentItem());
        }
      }

      // ---- INSPECTOR (DIREITA) ----

      const renderInspector = () => {
        const activeItem = itemsState.find((i) => i.uid === activeItemUid) || null;
        if (!activeItem) {
          inspEyebrow.textContent = 'Nenhum item selecionado';
          inspTitle.textContent = 'Adicione um item acima';
          inspCat.style.display = 'none';
          inspMeta.style.display = 'none';
          inspPhotoStage.innerHTML = `
            <div class="material-inspector__photo-empty">
              <span class="material-inspector__photo-icon">${ICONS.camera}</span>
              <strong>Nenhuma foto anexada</strong>
              <span>Adicione um item na barra acima para visualizar ou anexar foto e observações.</span>
            </div>
          `;
          inspPhotoSource.style.display = 'none';
          inspPhotoUploadLabel.style.display = 'none';
          inspPhotoRemove.style.display = 'none';
          inspCatalogFotoWrap.style.display = 'none';
          inspCatalogObs.style.display = 'none';
          inspItemObs.value = '';
          inspItemObs.disabled = true;
          return;
        }

        const itemIdx = itemsState.indexOf(activeItem);
        const mat = materialById.get(activeItem.material_id) || null;
        inspEyebrow.textContent = `Item #${itemIdx + 1} selecionado`;
        inspPhotoUploadLabel.style.display = 'inline-flex';
        inspItemObs.disabled = false;

        if (mat) {
          inspTitle.innerHTML = `<span class="name-with-badge"><span>${escapeHtml(
            mat.nome
          )}</span>${renderMarcaInline(mat.marca)}</span>`;
          inspCat.textContent = mat.categoria || 'Geral';
          inspCat.style.display = 'inline-flex';
          const metaChips = [
            mat.codigo ? `Código: ${mat.codigo}` : null,
            mat.codigo_barras ? `EAN: ${mat.codigo_barras}` : null,
            `Disponível: ${formatNumber(getMaxAvailableForMat(mat.id))} ${mat.unidade || 'un'}`,
            mat.localizacao ? `Local: ${mat.localizacao}` : null,
          ].filter(Boolean);
          inspMeta.innerHTML = metaChips
            .map((chip) => `<span class="material-inspector__chip">${escapeHtml(chip)}</span>`)
            .join('');
          inspMeta.style.display = 'flex';
        } else {
          inspTitle.textContent = 'Material não encontrado';
          inspCat.style.display = 'none';
          inspMeta.style.display = 'none';
        }

        const itemPhoto = activeItem.pendingPreviewUrl || activeItem.foto_url || null;
        const catalogPhoto = mat && mat.foto_url ? mat.foto_url : null;
        const displayPhoto = itemPhoto || catalogPhoto;

        if (displayPhoto) {
          inspPhotoStage.innerHTML = `
            <a href="${escapeHtml(displayPhoto)}" target="_blank" rel="noopener" class="material-inspector__photo-link" title="Abrir foto em tela cheia">
              <img src="${escapeHtml(displayPhoto)}" alt="Foto do material" class="material-inspector__photo-img" />
            </a>
          `;
          inspPhotoSource.textContent = itemPhoto ? 'Foto deste item' : 'Foto do catálogo';
          inspPhotoSource.className = itemPhoto
            ? 'status-pill status-pill--ok'
            : 'status-pill status-pill--info';
          inspPhotoSource.style.display = 'inline-flex';
          inspPhotoUploadText.textContent = 'Trocar Foto';
        } else {
          inspPhotoStage.innerHTML = `
            <div class="material-inspector__photo-empty">
              <span class="material-inspector__photo-icon">${ICONS.camera}</span>
              <strong>Material sem foto cadastrada</strong>
              <span>Toque em "Adicionar Foto" para registrar uma imagem do material ou da condição de retirada.</span>
            </div>
          `;
          inspPhotoSource.style.display = 'none';
          inspPhotoUploadText.textContent = 'Adicionar Foto';
        }

        inspPhotoRemove.style.display = itemPhoto ? 'inline-flex' : 'none';

        if (activeItem.pendingFile && mat) {
          inspCatalogFotoWrap.style.display = 'flex';
          inspSaveCatalogFoto.checked = Boolean(activeItem.saveAsCatalogFoto);
        } else {
          inspCatalogFotoWrap.style.display = 'none';
        }

        if (mat && mat.observacao) {
          inspCatalogObs.innerHTML = `
            <span class="receipt__meta-label">Observação do cadastro do material</span>
            <p>${escapeHtml(mat.observacao)}</p>
          `;
          inspCatalogObs.style.display = 'block';
        } else {
          inspCatalogObs.style.display = 'none';
        }

        if (inspItemObs.value !== (activeItem.observacao || '')) {
          inspItemObs.value = activeItem.observacao || '';
        }
      };

      // ---- LISTA LIMPA DE ITENS ADICIONADOS (APENAS NOME E QUANTIDADE) ----

      const renderItemsAndInspector = () => {
        const total = itemsState.length;
        if (countEl) {
          countEl.textContent = total === 1 ? '1 item' : `${total} itens`;
        }
        if (submitLabelEl && !submitBtn.dataset.submitting) {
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
              <p>Nenhum item adicionado ainda.</p>
              <span>Digite o nome, código interno ou código de barras acima e pressione <strong>Enter</strong>.</span>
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
            const mat = materialById.get(item.material_id) || {};
            const isActive = item.uid === activeItemUid;
            const isEditingQty = item.uid === editingQtyUid;
            const unit = mat.unidade || 'un';
            return `
              <div
                class="saida-clean-row ${isActive ? 'saida-clean-row--active' : ''}"
                data-item-uid="${escapeHtml(item.uid)}"
              >
                <div class="saida-clean-row__name">
                  <span class="saida-clean-row__num mono">${idx + 1}</span>
                  <span class="cell-primary name-with-badge">
                    <span>${escapeHtml(mat.nome || 'Material removido')}</span>
                    ${renderMarcaInline(mat.marca)}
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
                    title="Remover item"
                    aria-label="Remover item"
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
              const maxRem = getRemainingAvailableForMat(item.material_id, item.uid);
              if (nextVal <= maxRem) {
                item.quantidade = Number(nextVal.toFixed(2));
                setAddbarHint('');
              } else {
                const mat = materialById.get(item.material_id);
                setAddbarHint(
                  `Máximo disponível para "${(mat && mat.nome) || 'item'}": ${formatNumber(
                    maxRem
                  )} ${(mat && mat.unidade) || 'un'}.`,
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
            if (removed.pendingPreviewUrl) {
              URL.revokeObjectURL(removed.pendingPreviewUrl);
            }
            itemsState.splice(idx, 1);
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
        if (!activeItem) return;
        activeItem.observacao = inspItemObs.value;
      });

      inspPhotoInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        const activeItem = itemsState.find((i) => i.uid === activeItemUid);
        if (!file || !activeItem) return;
        if (activeItem.pendingPreviewUrl) {
          URL.revokeObjectURL(activeItem.pendingPreviewUrl);
        }
        activeItem.pendingFile = file;
        activeItem.pendingPreviewUrl = URL.createObjectURL(file);
        const mat = materialById.get(activeItem.material_id);
        activeItem.saveAsCatalogFoto = Boolean(mat && !mat.foto_url);
        inspPhotoInput.value = '';
        renderInspector();
      });

      inspPhotoRemove.addEventListener('click', () => {
        const activeItem = itemsState.find((i) => i.uid === activeItemUid);
        if (!activeItem) return;
        if (activeItem.pendingPreviewUrl) {
          URL.revokeObjectURL(activeItem.pendingPreviewUrl);
        }
        activeItem.pendingFile = null;
        activeItem.pendingPreviewUrl = null;
        activeItem.foto_url = null;
        activeItem.saveAsCatalogFoto = false;
        renderInspector();
      });

      inspSaveCatalogFoto.addEventListener('change', () => {
        const activeItem = itemsState.find((i) => i.uid === activeItemUid);
        if (activeItem) {
          activeItem.saveAsCatalogFoto = inspSaveCatalogFoto.checked;
        }
      });

      // ---- FINALIZAR / ESCOLHER DESTINO DA NOTA ----

      const DESTINO_ORDER = ['nao_assinadas', 'assinadas', 'continuo'];
      const DESTINO_LABELS = {
        nao_assinadas: 'Notas não Assinadas',
        assinadas: 'Notas Assinadas',
        continuo: 'Contínuo',
      };
      let destinoActiveIdx =
        isEdit && existingNota.assinada
          ? existingNota.continua
            ? 2
            : 1
          : 0;

      const renderDestinoHighlight = () => {
        destinoButtons.forEach((btn, idx) => {
          const isActive = idx === destinoActiveIdx;
          btn.classList.toggle('saida-destino-btn--active', isActive);
          btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
        });
      };

      const setDestinoSubmittingState = (submitting, statusText = '') => {
        destinoButtons.forEach((btn) => {
          btn.disabled = submitting;
        });
        destinoCloseBtn.disabled = submitting;
        destinoCancelBtn.disabled = submitting;
        destinoStatusEl.textContent = statusText;
      };

      const closeDestinoOverlay = (returnFocus = true) => {
        if (submitBtn.dataset.submitting) return;
        destinoOverlay.hidden = true;
        destinoFeedback.className = 'form-feedback saida-destino-feedback';
        destinoFeedback.textContent = '';
        destinoStatusEl.textContent = '';
        if (returnFocus) focusItemSearch(false);
      };

      const validateBeforeFinalize = () => {
        feedback.className = 'form-feedback saida-pdv-feedback';
        feedback.textContent = '';

        // Se o usuário digitou material + quantidade mas apertou F2 direto sem dar o último Enter, adiciona antes
        if (selectedMaterial && qtyInput && Number(qtyInput.value) > 0) {
          const prevLen = itemsState.length;
          commitCurrentItem();
          if (itemsState.length === prevLen) return false;
        }

        if (itemsState.length === 0) {
          feedback.className = 'form-feedback form-feedback--error saida-pdv-feedback';
          feedback.textContent = 'Adicione pelo menos um item na nota antes de finalizar.';
          focusItemSearch(false);
          return false;
        }

        if (!selectedFuncionarioId) {
          feedback.className = 'form-feedback form-feedback--error saida-pdv-feedback';
          feedback.textContent = 'Selecione o colaborador responsável pela retirada (F5).';
          openColabOverlay();
          return false;
        }

        const totals = new Map();
        for (let i = 0; i < itemsState.length; i += 1) {
          const item = itemsState[i];
          if (!item.material_id || !Number.isFinite(item.quantidade) || item.quantidade <= 0) {
            feedback.className = 'form-feedback form-feedback--error saida-pdv-feedback';
            feedback.textContent = `Verifique a quantidade do item #${i + 1}.`;
            return false;
          }
          totals.set(item.material_id, (totals.get(item.material_id) || 0) + item.quantidade);
        }

        for (const [matId, totalQty] of totals.entries()) {
          const mat = materialById.get(matId);
          const maxAvail = getMaxAvailableForMat(matId);
          if (mat && totalQty > maxAvail) {
            feedback.className = 'form-feedback form-feedback--error saida-pdv-feedback';
            feedback.textContent = `Estoque insuficiente para "${mat.nome}". Solicitado: ${formatNumber(
              totalQty
            )} ${mat.unidade}, máximo disponível: ${formatNumber(maxAvail)} ${mat.unidade}.`;
            return false;
          }
        }

        return true;
      };

      const openDestinoOverlay = () => {
        if (submitBtn.dataset.submitting) return;
        if (!validateBeforeFinalize()) return;

        setConfigMenuOpen(false);
        if (!obsOverlay.hidden) closeObsOverlay(true, false);
        if (!colabOverlay.hidden) closeColabOverlay(false);

        const func = funcById.get(selectedFuncionarioId);
        const qtdLabel = itemsState.length === 1 ? '1 item' : `${itemsState.length} itens`;
        destinoSummaryEl.textContent = `${(func && func.nome) || 'Colaborador'} • ${qtdLabel}`;
        destinoFeedback.className = 'form-feedback saida-destino-feedback';
        destinoFeedback.textContent = '';
        setDestinoSubmittingState(false, '');

        destinoOverlay.hidden = false;
        renderDestinoHighlight();
        requestAnimationFrame(() => {
          const activeBtn = destinoButtons[destinoActiveIdx] || destinoButtons[0];
          if (activeBtn) activeBtn.focus();
        });
      };

      const persistSaidaWithDestino = async (destino) => {
        if (submitBtn.dataset.submitting) return;
        destinoFeedback.className = 'form-feedback saida-destino-feedback';
        destinoFeedback.textContent = '';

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
        const statusMsg = hasPendingPhotos ? 'Enviando fotos...' : 'Salvando nota...';
        if (submitLabelEl) submitLabelEl.textContent = statusMsg;
        setDestinoSubmittingState(true, statusMsg);

        try {
          const itens = [];
          for (let i = 0; i < itemsState.length; i += 1) {
            const item = itemsState[i];
            let finalFotoUrl = item.foto_url;
            if (item.pendingFile) {
              finalFotoUrl = await uploadNotaFoto(
                `${item.material_id}_${i + 1}`,
                item.pendingFile,
                'item-material'
              );
              if (item.saveAsCatalogFoto && finalFotoUrl) {
                await updateCatalogFoto('materiais', item.material_id, finalFotoUrl);
              }
            }
            itens.push({
              material_id: item.material_id,
              quantidade: item.quantidade,
              observacao: item.observacao || null,
              foto_url: finalFotoUrl,
            });
          }

          if (submitLabelEl) submitLabelEl.textContent = 'Salvando...';
          setDestinoSubmittingState(true, 'Salvando nota...');

          const destLabel = DESTINO_LABELS[destino] || 'Notas não Assinadas';

          if (isEdit) {
            await atualizarNotaSaida(existingNota.id, {
              funcionario_id: selectedFuncionarioId,
              itens,
              observacao: notaObservacao || null,
              data_saida,
              destino,
            });
            revokeAllPreviews();
            closeModal();
            showToast(
              `Nota ${formatNotaNumero(existingNota.numero)} salva em ${destLabel}!`,
              'success'
            );
          } else {
            await criarNotaSaida({
              funcionario_id: selectedFuncionarioId,
              itens,
              observacao: notaObservacao || null,
              data_saida,
              destino,
            });
            revokeAllPreviews();
            closeModal();
            showToast(
              itens.length === 1
                ? `Nota registrada e enviada para ${destLabel}!`
                : `Nota (${itens.length} itens) registrada e enviada para ${destLabel}!`,
              'success'
            );
          }
          await refreshDataAndRender(true);
        } catch (err) {
          destinoFeedback.className = 'form-feedback form-feedback--error saida-destino-feedback';
          destinoFeedback.textContent = err.message || 'Erro ao salvar nota de saída.';
          submitBtn.disabled = false;
          delete submitBtn.dataset.submitting;
          setDestinoSubmittingState(false, '');
          renderItemsAndInspector();
        }
      };

      destinoButtons.forEach((btn, idx) => {
        btn.addEventListener('mouseenter', () => {
          destinoActiveIdx = idx;
          renderDestinoHighlight();
        });
        btn.addEventListener('click', () => {
          destinoActiveIdx = idx;
          renderDestinoHighlight();
          persistSaidaWithDestino(btn.dataset.destino);
        });
      });

      destinoCloseBtn.addEventListener('click', () => closeDestinoOverlay(true));
      destinoCancelBtn.addEventListener('click', () => closeDestinoOverlay(true));
      destinoOverlay.addEventListener('click', (e) => {
        if (e.target === destinoOverlay) closeDestinoOverlay(true);
      });

      form.addEventListener('submit', (e) => {
        e.preventDefault();
        openDestinoOverlay();
      });

      voltarBtn.addEventListener('click', () => {
        revokeAllPreviews();
        closeModal();
      });

      // ---- ATALHOS DE TECLADO EXCLUSIVOS DA TELA DE SAÍDA ----

      const handleSaidaKeydown = (e) => {
        // Quando o seletor de destino da nota está aberto, navega e confirma direto pelo teclado
        if (!destinoOverlay.hidden) {
          if (submitBtn.dataset.submitting) {
            e.preventDefault();
            e.stopImmediatePropagation();
            return;
          }
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopImmediatePropagation();
            closeDestinoOverlay(true);
            return;
          }
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            e.stopImmediatePropagation();
            destinoActiveIdx = (destinoActiveIdx + 1) % DESTINO_ORDER.length;
            renderDestinoHighlight();
            destinoButtons[destinoActiveIdx].focus();
            return;
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            e.stopImmediatePropagation();
            destinoActiveIdx =
              (destinoActiveIdx - 1 + DESTINO_ORDER.length) % DESTINO_ORDER.length;
            renderDestinoHighlight();
            destinoButtons[destinoActiveIdx].focus();
            return;
          }
          if (e.key === '1' || e.key === '2' || e.key === '3') {
            e.preventDefault();
            e.stopImmediatePropagation();
            const pickIdx = Number(e.key) - 1;
            destinoActiveIdx = pickIdx;
            renderDestinoHighlight();
            persistSaidaWithDestino(DESTINO_ORDER[pickIdx]);
            return;
          }
          if (e.key === 'Enter' || e.key === 'F2') {
            e.preventDefault();
            e.stopImmediatePropagation();
            persistSaidaWithDestino(DESTINO_ORDER[destinoActiveIdx] || 'nao_assinadas');
            return;
          }
          if (e.key === 'F4' || e.key === 'F5') {
            e.preventDefault();
            e.stopImmediatePropagation();
            return;
          }
        }

        // Ctrl + Enter (ou Cmd + Enter): foca a box "Adicionar item"
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          e.stopImmediatePropagation();
          setConfigMenuOpen(false);
          if (!obsOverlay.hidden) closeObsOverlay(true, false);
          if (!colabOverlay.hidden) closeColabOverlay(false);
          focusItemSearch(true);
          return;
        }

        if (e.ctrlKey || e.altKey || e.metaKey) return;

        // F5: abre pesquisa de Colaborador (impede reload da página)
        if (e.key === 'F5') {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (colabOverlay.hidden) {
            openColabOverlay();
          } else {
            closeColabOverlay(true);
          }
          return;
        }

        // F4: abre espaço de Observação
        if (e.key === 'F4') {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (obsOverlay.hidden) {
            openObsOverlay();
          } else {
            closeObsOverlay(true, true);
          }
          return;
        }

        // F2: abre o seletor de destino para finalizar a nota de saída
        if (e.key === 'F2') {
          e.preventDefault();
          e.stopImmediatePropagation();
          setConfigMenuOpen(false);
          if (!obsOverlay.hidden) closeObsOverlay(true, false);
          if (!colabOverlay.hidden) closeColabOverlay(false);
          openDestinoOverlay();
          return;
        }

        // Escape: fecha sub-camadas antes de fechar o modal inteiro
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
          if (acOpen) {
            e.preventDefault();
            e.stopImmediatePropagation();
            closeAutocomplete();
            return;
          }
        }
      };

      document.addEventListener('keydown', handleSaidaKeydown, true);

      // ---- INICIALIZAÇÃO ----

      renderTopNavState();
      renderItemsAndInspector();

      let initialFocusTimer = null;
      if (preselectedMaterialId && materialById.has(preselectedMaterialId)) {
        chooseMaterialForQty(materialById.get(preselectedMaterialId));
      } else {
        focusItemSearch(false);
        initialFocusTimer = setTimeout(() => {
          if (
            searchInput &&
            document.body.contains(searchInput) &&
            colabOverlay.hidden &&
            obsOverlay.hidden &&
            destinoOverlay.hidden &&
            document.activeElement !== searchInput &&
            !modal.contains(document.activeElement)
          ) {
            searchInput.focus();
          }
        }, 80);
      }

      // Cleanup automático chamado por ui.js ao fechar o modal por qualquer meio
      return () => {
        if (initialFocusTimer) clearTimeout(initialFocusTimer);
        document.removeEventListener('keydown', handleSaidaKeydown, true);
        revokeAllPreviews();
      };
    },
  });
}

function renderReadonlyMaterialInspectorHtml(item, idx, catalogMat = null) {
  const mat = { ...(catalogMat || {}), ...((item && item.material) || {}) };
  const itemFoto = item && item.foto_url ? item.foto_url : null;
  const catalogFoto = mat && mat.foto_url ? mat.foto_url : null;
  const displayPhoto = itemFoto || catalogFoto;
  const metaChips = [
    mat.codigo ? `Código: ${mat.codigo}` : null,
    mat.localizacao ? `Local: ${mat.localizacao}` : null,
    item && item.quantidade !== undefined
      ? `Saída: ${formatNumber(item.quantidade)} ${mat.unidade || 'un'}`
      : null,
  ].filter(Boolean);

  return `
    <div class="material-inspector__head">
      <div>
        <span class="material-inspector__eyebrow">Item #${idx + 1} da Nota</span>
        <h3 class="material-inspector__title">
          <span class="name-with-badge">
            <span>${escapeHtml(mat.nome || 'Material não identificado')}</span>
            ${renderMarcaInline(mat.marca)}
          </span>
        </h3>
      </div>
      ${mat.categoria ? `<span class="tag">${escapeHtml(mat.categoria)}</span>` : ''}
    </div>

    ${
      metaChips.length > 0
        ? `<div class="material-inspector__meta">${metaChips
            .map((c) => `<span class="material-inspector__chip">${escapeHtml(c)}</span>`)
            .join('')}</div>`
        : ''
    }

    <div class="material-inspector__section">
      <div class="material-inspector__section-head">
        <span class="field__label">Foto do Material</span>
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
          <a href="${escapeHtml(
            displayPhoto
          )}" target="_blank" rel="noopener" class="material-inspector__photo-link" title="Abrir foto em tela cheia">
            <img src="${escapeHtml(
              displayPhoto
            )}" alt="Foto do material" class="material-inspector__photo-img" />
          </a>
        `
            : `
          <div class="material-inspector__photo-empty">
            <span class="material-inspector__photo-icon">${ICONS.camera}</span>
            <strong>Sem foto registrada</strong>
            <span>Clique em "Editar" para anexar uma foto deste material ou da condição na retirada.</span>
          </div>
        `
        }
      </div>
    </div>

    <div class="material-inspector__section">
      <span class="field__label">Observações quanto ao Material</span>
      ${
        item && item.observacao
          ? `<div class="material-inspector__obs-box"><p>${escapeHtml(item.observacao)}</p></div>`
          : `<div class="material-inspector__obs-empty">Nenhuma observação específica registrada para este item nesta nota.</div>`
      }
    </div>

    ${
      mat.observacao
        ? `
      <div class="material-inspector__catalog-obs">
        <span class="receipt__meta-label">Observação do cadastro do material</span>
        <p>${escapeHtml(mat.observacao)}</p>
      </div>
    `
        : ''
    }
  `;
}

function openNotaSaidaModal(nota) {
  const func = nota.funcionario || {};
  const autor = nota.registrado_por_profile || {};
  const itens = nota.itens || [];
  const ret = getNotaReturnSummary(nota);
  const totalUnidades = itens.reduce((acc, i) => acc + (Number(i.quantidade) || 0), 0);
  const canDelete = hasPermission(state.user.cargo, 'reverseMovements');
  const matById = new Map((state.materiais || []).map((m) => [m.id, m]));

  openModal({
    title: `Nota de Saída ${formatNotaNumero(nota.numero)}`,
    subtitle: `Emitida em ${formatDateTime(nota.data_saida)} • Clique em qualquer item à esquerda para ver foto e observações à direita.`,
    size: 'full',
    bodyHtml: `
      <div class="nota-split-form">
        <div class="nota-split-layout">
          <div class="nota-split__left">
            <div class="receipt" id="printable-receipt">
              <div class="receipt__head">
                <div>
                  <div class="receipt__brand">ALMOXARIFADO • COMPROVANTE DE SAÍDA</div>
                  <div class="receipt__number mono">NOTA ${escapeHtml(
                    formatNotaNumero(nota.numero)
                  )}</div>
                </div>
                <div class="row-actions" style="flex-wrap: wrap; justify-content: flex-end;">
                  ${
                    nota.continua
                      ? '<span class="status-pill status-pill--info">Contínuo</span>'
                      : ''
                  }
                  ${
                    ret.isFullyReturned
                      ? '<span class="status-pill status-pill--ok">Devolvido</span>'
                      : ret.isPartialReturn
                      ? '<span class="status-pill status-pill--warning">Devolução Parcial</span>'
                      : ''
                  }
                  <span class="status-pill ${
                    nota.assinada ? 'status-pill--ok' : 'status-pill--warning'
                  }">
                    ${nota.assinada ? 'Assinada' : 'Não Assinada'}
                  </span>
                </div>
              </div>

              <div class="receipt__meta-grid">
                <div class="receipt__meta-box">
                  <span class="receipt__meta-label">Colaborador (Retirou)</span>
                  <strong>${escapeHtml(func.nome || 'Não informado')}</strong>
                  <span class="cell-secondary">${escapeHtml(
                    [func.matricula, func.cargo, func.setor].filter(Boolean).join(' • ') || '—'
                  )}</span>
                </div>

                <div class="receipt__meta-box">
                  <span class="receipt__meta-label">Data / Hora e Responsável</span>
                  <strong class="mono">${escapeHtml(formatDateTime(nota.data_saida))}</strong>
                  <span class="cell-secondary">Registrado por: ${escapeHtml(
                    autor.nome || '—'
                  )}</span>
                  ${
                    nota.assinada && nota.assinada_em
                      ? `<span class="cell-secondary">Assinada em: ${escapeHtml(
                          formatDateTime(nota.assinada_em)
                        )}</span>`
                      : ''
                  }
                  ${
                    nota.continua && nota.continua_em
                      ? `<span class="cell-secondary">Em Contínuo desde: ${escapeHtml(
                          formatDateTime(nota.continua_em)
                        )}</span>`
                      : ''
                  }
                  ${
                    nota.devolucao_registrada_em
                      ? `<span class="cell-secondary">Última devolução: ${escapeHtml(
                          formatDateTime(nota.devolucao_registrada_em)
                        )}</span>`
                      : ''
                  }
                </div>
              </div>

              <div class="receipt__divider"></div>

              <div class="receipt__table-wrap">
                <table class="receipt__table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Código</th>
                      <th>Descrição do Material</th>
                      <th class="text-right">${
                        ret.hasAnyReturn ? 'Saída / Volta' : 'Quantidade'
                      }</th>
                      ${ret.hasAnyReturn ? '<th class="text-right">Situação</th>' : ''}
                    </tr>
                  </thead>
                  <tbody>
                    ${itens
                      .map((item, idx) => {
                        const catMat = matById.get(item.material_id) || null;
                        const mat = { ...(catMat || {}), ...(item.material || {}) };
                        const volta = Number(item.quantidade_devolvida) || 0;
                        const unit = mat.unidade || 'un';
                        const hasPhoto = Boolean(item.foto_url || mat.foto_url);
                        const hasObs = Boolean(item.observacao);
                        return `
                          <tr
                            class="receipt__row--clickable ${
                              idx === 0 ? 'receipt__row--active' : ''
                            }"
                            data-receipt-item-idx="${idx}"
                            title="Clique para inspecionar foto e observações à direita"
                          >
                            <td class="mono cell-secondary">${String(idx + 1).padStart(2, '0')}</td>
                            <td class="mono cell-secondary">${escapeHtml(mat.codigo || '—')}</td>
                            <td>
                              <div class="cell-primary name-with-badge">
                                <span>${escapeHtml(mat.nome || 'Material removido')}</span>
                                ${renderMarcaInline(mat.marca)}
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
                              ${
                                ret.hasAnyReturn
                                  ? `Saída: <strong>${escapeHtml(
                                      formatNumber(item.quantidade)
                                    )}</strong> / Volta: <strong>${escapeHtml(
                                      formatNumber(volta)
                                    )}</strong> <span class="unit-label">${escapeHtml(
                                      unit
                                    )}</span>`
                                  : `<strong>${escapeHtml(
                                      formatNumber(item.quantidade)
                                    )}</strong> <span class="unit-label">${escapeHtml(
                                      unit
                                    )}</span>`
                              }
                            </td>
                            ${
                              ret.hasAnyReturn
                                ? `<td class="text-right text-nowrap">${renderItemReturnStatusPill(
                                    item
                                  )}</td>`
                                : ''
                            }
                          </tr>
                        `;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>

              <div class="receipt__divider"></div>

              <div class="receipt__totals">
                <span>Total de itens diferentes: <strong class="mono">${itens.length}</strong></span>
                <span>Soma das saídas: <strong class="mono">${escapeHtml(
                  formatNumber(totalUnidades)
                )}</strong></span>
                ${
                  ret.hasAnyReturn
                    ? `<span>Devolvido: <strong class="mono">${escapeHtml(
                        formatNumber(ret.totalVolta)
                      )}</strong> • Falta: <strong class="mono">${escapeHtml(
                        formatNumber(ret.totalFalta)
                      )}</strong></span>`
                    : ''
                }
              </div>

              ${
                nota.observacao
                  ? `
                <div class="receipt__obs">
                  <span class="receipt__meta-label">Destino / Observação Geral</span>
                  <p>${escapeHtml(nota.observacao)}</p>
                </div>
              `
                  : ''
              }

              ${
                nota.devolucao_observacao
                  ? `
                <div class="receipt__obs">
                  <span class="receipt__meta-label">Observação da Devolução</span>
                  <p>${escapeHtml(nota.devolucao_observacao)}</p>
                </div>
              `
                  : ''
              }
            </div>
          </div>

          <aside class="nota-split__right" aria-label="Foto e observações do item selecionado">
            <div class="material-inspector" id="nota-view-inspector">
              ${
                itens.length > 0
                  ? renderReadonlyMaterialInspectorHtml(
                      itens[0],
                      0,
                      matById.get(itens[0].material_id)
                    )
                  : '<div class="material-inspector__obs-empty">Esta nota não possui itens cadastrados.</div>'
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
                    )}" alt="Foto da nota assinada" class="receipt__photo-img" />
                  </a>
                </div>
              `
                  : ''
              }
            </div>
          </aside>
        </div>

        <div class="modal__footer modal__footer--split nota-split__footer">
          <div class="row-actions" style="flex-wrap: wrap;">
            ${
              nota.assinada && !nota.legacy
                ? `
              <button type="button" class="btn btn--success btn--sm" id="nota-modal-devolver">
                <span class="btn__icon">${ICONS.undo}</span>
                <span>Devolvido</span>
              </button>
              <button type="button" class="btn btn--secondary btn--sm" id="nota-modal-continua">
                <span class="btn__icon">${ICONS.repeat}</span>
                <span>${nota.continua ? 'Mover p/ Assinadas' : 'Contínua'}</span>
              </button>
            `
                : ''
            }
            ${
              !nota.continua
                ? `
              <button
                type="button"
                class="btn ${nota.assinada ? 'btn--secondary' : 'btn--success'} btn--sm"
                id="nota-modal-sign"
              >
                <span class="btn__icon">${ICONS.checkCircle}</span>
                <span>${nota.assinada ? 'Marcar Não Assinada' : 'Marcar Assinada'}</span>
              </button>
            `
                : ''
            }
            <button type="button" class="btn btn--secondary btn--sm" id="nota-modal-photo">
              <span class="btn__icon">${ICONS.camera}</span>
              <span>${nota.foto_assinatura_url ? 'Trocar Foto' : 'Foto'}</span>
            </button>
            <button
              type="button"
              class="btn btn--secondary btn--sm"
              id="nota-modal-edit"
              ${nota.legacy ? 'disabled' : ''}
            >
              <span class="btn__icon">${ICONS.edit}</span>
              <span>Editar</span>
            </button>
            ${
              canDelete
                ? `
              <button type="button" class="btn btn--danger btn--sm" id="nota-modal-delete">
                <span class="btn__icon">${ICONS.trash}</span>
                <span class="hide-sm">Apagar</span>
              </button>
            `
                : ''
            }
          </div>
          <div class="row-actions">
            <button type="button" class="btn btn--secondary btn--sm" id="nota-modal-print">
              <span class="btn__icon">${ICONS.printer}</span>
              <span class="hide-sm">Imprimir</span>
            </button>
            <button type="button" class="btn btn--primary btn--sm" id="nota-modal-close">
              Fechar
            </button>
          </div>
        </div>
      </div>
    `,
    onMount(modal) {
      const inspectorEl = modal.querySelector('#nota-view-inspector');
      const signedPhotoHtml = nota.foto_assinatura_url
        ? `
          <div class="material-inspector__section">
            <span class="field__label">Foto da Nota Assinada</span>
            <a href="${escapeHtml(
              nota.foto_assinatura_url
            )}" target="_blank" rel="noopener" class="material-inspector__photo-link">
              <img src="${escapeHtml(
                nota.foto_assinatura_url
              )}" alt="Foto da nota assinada" class="receipt__photo-img" />
            </a>
          </div>
        `
        : '';

      const clickableRows = Array.from(modal.querySelectorAll('[data-receipt-item-idx]'));
      clickableRows.forEach((tr) => {
        tr.addEventListener('click', () => {
          const idx = Number(tr.dataset.receiptItemIdx);
          const item = itens[idx];
          if (!item || !inspectorEl) return;
          clickableRows.forEach((r) =>
            r.classList.toggle('receipt__row--active', r === tr)
          );
          inspectorEl.innerHTML =
            renderReadonlyMaterialInspectorHtml(
              item,
              idx,
              matById.get(item.material_id)
            ) + signedPhotoHtml;
        });
      });

      modal.querySelector('#nota-modal-close').addEventListener('click', () => closeModal());
      modal.querySelector('#nota-modal-print').addEventListener('click', () => {
        window.print();
      });
      const devBtn = modal.querySelector('#nota-modal-devolver');
      if (devBtn) {
        devBtn.addEventListener('click', () => openDevolucaoNotaModal(nota));
      }
      const contBtn = modal.querySelector('#nota-modal-continua');
      if (contBtn) {
        contBtn.addEventListener('click', () =>
          openConfirmarContinuaModal(nota, !nota.continua)
        );
      }
      const signBtn = modal.querySelector('#nota-modal-sign');
      if (signBtn) {
        signBtn.addEventListener('click', async () => {
          if (!nota.assinada) {
            openAssinarFotoModal(nota, { mode: 'sign' });
          } else {
            try {
              await atualizarAssinaturaNota(nota.id, { assinada: false }, 'saidas');
              closeModal();
              showToast(`Nota ${formatNotaNumero(nota.numero)} movida para Não Assinadas.`, 'info');
              await refreshDataAndRender(true);
            } catch (err) {
              showToast(err.message || 'Erro ao atualizar status da nota.', 'error');
            }
          }
        });
      }
      modal.querySelector('#nota-modal-photo').addEventListener('click', () => {
        openAssinarFotoModal(nota, { mode: 'photo' });
      });
      modal.querySelector('#nota-modal-edit').addEventListener('click', () => {
        openEditNotaSaida(nota);
      });
      const delBtn = modal.querySelector('#nota-modal-delete');
      if (delBtn) {
        delBtn.addEventListener('click', () => handleApagarNotaSaida(nota));
      }
    },
  });
}

function openDevolucaoNotaModal(nota) {
  if (!nota || nota.legacy) return;
  const func = nota.funcionario || {};
  const itens = nota.itens || [];
  if (itens.length === 0) {
    showToast('Esta nota não possui itens para finalizar.', 'warning');
    return;
  }
  const matById = new Map((state.materiais || []).map((m) => [m.id, m]));
  const alreadyFinalizada = Boolean(nota.finalizada);

  openModal({
    title: alreadyFinalizada
      ? `Ajustar Devolução — Nota ${formatNotaNumero(nota.numero)}`
      : `Finalizar Nota ${formatNotaNumero(nota.numero)}`,
    subtitle: `${func.nome || 'Colaborador'}${
      func.cargo ? ` (${func.cargo})` : ''
    } • Informe o que foi devolvido (o restante será registrado como consumido/gasto) e envie para Finalizadas.`,
    size: 'full',
    bodyHtml: `
      <form id="devolucao-form" class="nota-split-form">
        <div class="nota-split-layout">
          <div class="nota-split__left">
            <div class="devolucao-toolbar">
              <span class="field__label">Itens da Nota (${itens.length})</span>
              <div class="row-actions">
                <button type="button" class="btn btn--xs btn--soft-success" id="btn-devolver-tudo">
                  Tudo Devolvido
                </button>
                <button type="button" class="btn btn--xs btn--soft-neutral" id="btn-zerar-devolucao">
                  Tudo Consumido (Gasto)
                </button>
              </div>
            </div>

            <div class="devolucao-list" id="devolucao-items-list">
              ${itens
                .map((item, idx) => {
                  const catMat = matById.get(item.material_id) || null;
                  const mat = { ...(catMat || {}), ...(item.material || {}) };
                  const unit = mat.unidade || 'un';
                  const saida = Number(item.quantidade) || 0;
                  const prevVolta = Math.min(
                    saida,
                    Math.max(0, Number(item.quantidade_devolvida) || 0)
                  );
                  return `
                    <div
                      class="devolucao-row devolucao-row--selectable ${
                        idx === 0 ? 'devolucao-row--active' : ''
                      }"
                      data-dev-idx="${idx}"
                      data-dev-item-id="${escapeHtml(item.id)}"
                      data-dev-saida="${saida}"
                      data-dev-prev="${prevVolta}"
                      data-dev-unit="${escapeHtml(unit)}"
                    >
                      <div class="devolucao-row__head">
                        <div class="name-with-badge">
                          <span class="mono cell-secondary">#${idx + 1}</span>
                          <strong class="cell-primary">${escapeHtml(
                            mat.nome || 'Material removido'
                          )}</strong>
                          ${renderMarcaInline(mat.marca)}
                          ${
                            mat.codigo
                              ? `<span class="mono cell-secondary">(${escapeHtml(mat.codigo)})</span>`
                              : ''
                          }
                        </div>
                        <span class="qty-chip qty-chip--out mono">
                          Saída: ${escapeHtml(formatNumber(saida))} ${escapeHtml(unit)}
                        </span>
                      </div>

                      <div class="devolucao-row__controls">
                        <div class="field" style="flex: 1; min-width: 150px;">
                          <label class="field__label" for="dev-qty-${idx}">
                            Quantidade Devolvida ao Estoque (${escapeHtml(unit)})
                          </label>
                          <input
                            type="number"
                            id="dev-qty-${idx}"
                            class="input mono dev-qty-input"
                            step="any"
                            min="0"
                            max="${saida}"
                            value="${prevVolta}"
                            required
                          />
                        </div>
                        <div class="row-actions" style="align-self: flex-end;">
                          <button
                            type="button"
                            class="btn btn--xs btn--soft-success"
                            data-dev-fill-item="${idx}"
                            title="Marcar este item como totalmente devolvido"
                          >
                            Voltou tudo
                          </button>
                          <button
                            type="button"
                            class="btn btn--xs btn--soft-neutral"
                            data-dev-zero-item="${idx}"
                            title="Marcar este item como não devolvido / consumido"
                          >
                            Não voltou
                          </button>
                        </div>
                        <div class="devolucao-row__status" data-dev-status></div>
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>

            <div class="field">
              <label for="devolucao-obs" class="field__label">Observação da Finalização / Devolução (opcional)</label>
              <textarea
                id="devolucao-obs"
                class="input textarea"
                rows="3"
                placeholder="Ex: Ferramentas devolvidas em bom estado / fita isolante e discos totalmente consumidos na obra..."
              >${escapeHtml(nota.devolucao_observacao || '')}</textarea>
            </div>
          </div>

          <aside class="nota-split__right" aria-label="Foto e observações do item selecionado">
            <div class="material-inspector" id="devolucao-inspector">
              ${renderReadonlyMaterialInspectorHtml(
                itens[0],
                0,
                matById.get(itens[0].material_id)
              )}
            </div>
          </aside>
        </div>

        <div id="devolucao-feedback" class="form-feedback"></div>

        <div class="modal__footer modal__footer--split nota-split__footer">
          <div class="row-actions">
            <button type="button" class="btn btn--secondary" id="devolucao-cancel">Cancelar</button>
            ${
              alreadyFinalizada
                ? `
              <button type="button" class="btn btn--ghost" id="devolucao-edit-full" title="Editar colaborador, data ou lista de materiais da nota">
                Editar itens / dados
              </button>
            `
                : ''
            }
          </div>
          <div class="row-actions">
            ${
              !alreadyFinalizada
                ? `
              <button type="button" class="btn btn--secondary" id="devolucao-save-partial" title="Salva apenas as quantidades devolvidas e mantém a nota aberta">
                Salvar Parcial
              </button>
            `
                : ''
            }
            <button type="submit" class="btn btn--success" id="devolucao-submit">
              <span class="btn__icon">${ICONS.checkCircle}</span>
              <span>${alreadyFinalizada ? 'Salvar Alterações' : 'Finalizar Nota'}</span>
            </button>
          </div>
        </div>
      </form>
    `,
    onMount(modal) {
      modal.querySelector('#devolucao-cancel').addEventListener('click', () => closeModal());
      const editFullBtn = modal.querySelector('#devolucao-edit-full');
      if (editFullBtn) {
        editFullBtn.addEventListener('click', () =>
          openEditNotaSaida(nota, { forceFullEdit: true })
        );
      }
      const rows = Array.from(modal.querySelectorAll('.devolucao-row'));
      const inspectorEl = modal.querySelector('#devolucao-inspector');
      const partialBtn = modal.querySelector('#devolucao-save-partial');
      const submitBtn = modal.querySelector('#devolucao-submit');

      const selectDevRow = (row) => {
        const idx = Number(row.dataset.devIdx);
        const item = itens[idx];
        if (!item || !inspectorEl) return;
        rows.forEach((r) => r.classList.toggle('devolucao-row--active', r === row));
        inspectorEl.innerHTML = renderReadonlyMaterialInspectorHtml(
          item,
          idx,
          matById.get(item.material_id)
        );
      };

      rows.forEach((row) => {
        row.addEventListener('click', () => selectDevRow(row));
        row.addEventListener('focusin', () => selectDevRow(row));
      });

      const refreshStatuses = () => {
        rows.forEach((row) => {
          const saida = Number(row.dataset.devSaida) || 0;
          const prev = Number(row.dataset.devPrev) || 0;
          const unit = row.dataset.devUnit || 'un';
          const input = row.querySelector('.dev-qty-input');
          const statusEl = row.querySelector('[data-dev-status]');
          const val = Number(input.value);

          if (!Number.isFinite(val) || val < 0) {
            statusEl.innerHTML =
              '<span class="status-pill status-pill--danger">Valor inválido</span>';
            return;
          }
          if (val > saida) {
            statusEl.innerHTML = `<span class="status-pill status-pill--danger">Máximo: ${escapeHtml(
              formatNumber(saida)
            )} ${escapeHtml(unit)}</span>`;
            return;
          }

          const consumido = Number(Math.max(0, saida - val).toFixed(2));
          const delta = Number((val - prev).toFixed(2));
          const summary = `Saída: ${formatNumber(saida)} / Volta: ${formatNumber(val)}`;
          const stockHint =
            delta > 0
              ? `<span class="devolucao-stock-delta">+${escapeHtml(
                  formatNumber(delta)
                )} ${escapeHtml(unit)} volta ao estoque</span>`
              : delta < 0
              ? `<span class="devolucao-stock-delta devolucao-stock-delta--neg">${escapeHtml(
                  formatNumber(delta)
                )} ${escapeHtml(unit)} do estoque</span>`
              : '';

          if (consumido <= 0) {
            statusEl.innerHTML = `
              <span class="status-pill status-pill--ok">${escapeHtml(summary)} • Tudo devolvido</span>
              ${stockHint}
            `;
          } else if (val > 0) {
            statusEl.innerHTML = `
              <span class="status-pill status-pill--info">${escapeHtml(
                summary
              )} • Consumido/Restante: ${escapeHtml(formatNumber(consumido))} ${escapeHtml(unit)}</span>
              ${stockHint}
            `;
          } else {
            statusEl.innerHTML = `
              <span class="status-pill status-pill--muted">${escapeHtml(
                summary
              )} • Consumido / gasto</span>
              ${stockHint}
            `;
          }
        });
      };

      rows.forEach((row) => {
        const inp = row.querySelector('.dev-qty-input');
        inp.addEventListener('input', refreshStatuses);

        const fillBtn = row.querySelector('[data-dev-fill-item]');
        if (fillBtn) {
          fillBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            inp.value = row.dataset.devSaida;
            selectDevRow(row);
            refreshStatuses();
          });
        }

        const zeroBtn = row.querySelector('[data-dev-zero-item]');
        if (zeroBtn) {
          zeroBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            inp.value = '0';
            selectDevRow(row);
            refreshStatuses();
          });
        }
      });

      modal.querySelector('#btn-devolver-tudo').addEventListener('click', () => {
        rows.forEach((row) => {
          row.querySelector('.dev-qty-input').value = row.dataset.devSaida;
        });
        refreshStatuses();
      });

      modal.querySelector('#btn-zerar-devolucao').addEventListener('click', () => {
        rows.forEach((row) => {
          row.querySelector('.dev-qty-input').value = '0';
        });
        refreshStatuses();
      });

      refreshStatuses();

      const executeSave = async (shouldFinalize) => {
        const fb = modal.querySelector('#devolucao-feedback');
        fb.className = 'form-feedback';
        fb.textContent = '';

        const payloadItens = [];
        for (const row of rows) {
          const saida = Number(row.dataset.devSaida) || 0;
          const val = Number(row.querySelector('.dev-qty-input').value);
          if (!Number.isFinite(val) || val < 0 || val > saida) {
            fb.className = 'form-feedback form-feedback--error';
            fb.textContent = `Verifique as quantidades devolvidas: cada item deve estar entre 0 e a quantidade de saída (${formatNumber(
              saida
            )}).`;
            return;
          }
          payloadItens.push({
            item_id: row.dataset.devItemId,
            quantidade_devolvida: val,
          });
        }

        const observacao = modal.querySelector('#devolucao-obs').value;

        submitBtn.disabled = true;
        if (partialBtn) partialBtn.disabled = true;
        submitBtn.textContent = shouldFinalize ? 'Finalizando...' : 'Salvando...';

        try {
          await registrarDevolucaoNotaSaida(nota.id, {
            itens: payloadItens,
            observacao,
            finalizar: shouldFinalize,
          });
          state.expandedNotaIds.add(nota.id);
          closeModal();
          showToast(
            shouldFinalize
              ? `Nota ${formatNotaNumero(nota.numero)} finalizada e enviada para a aba Finalizadas!`
              : alreadyFinalizada
              ? `Devolução da Nota ${formatNotaNumero(nota.numero)} atualizada e estoque ajustado!`
              : `Devolução parcial da Nota ${formatNotaNumero(nota.numero)} salva e estoque atualizado!`,
            'success'
          );
          await refreshDataAndRender(true);
        } catch (err) {
          fb.className = 'form-feedback form-feedback--error';
          fb.textContent = err.message || 'Erro ao finalizar nota.';
          submitBtn.disabled = false;
          if (partialBtn) partialBtn.disabled = false;
          submitBtn.innerHTML = `<span class="btn__icon">${ICONS.checkCircle}</span><span>${
            alreadyFinalizada ? 'Salvar Alterações' : 'Finalizar Nota'
          }</span>`;
        }
      };

      if (partialBtn) {
        partialBtn.addEventListener('click', () => executeSave(false));
      }

      modal.querySelector('#devolucao-form').addEventListener('submit', (e) => {
        e.preventDefault();
        executeSave(alreadyFinalizada ? false : true);
      });
    },
  });
}

function openConfirmarReabrirNotaModal(nota) {
  if (!nota) return;
  const func = nota.funcionario || {};

  openModal({
    title: `Reabrir Nota ${formatNotaNumero(nota.numero)}?`,
    subtitle: 'A nota sairá de Finalizadas e voltará para a aba Notas Assinadas.',
    size: 'sm',
    bodyHtml: `
      <p class="confirm-text">
        Deseja mover a nota <strong>${escapeHtml(formatNotaNumero(nota.numero))}</strong>
        de <strong>${escapeHtml(func.nome || 'Colaborador')}</strong> de volta para <strong>Notas Assinadas</strong>?
      </p>
      <div id="reabrir-fb" class="form-feedback"></div>
      <div class="modal__footer">
        <button type="button" class="btn btn--secondary" id="reabrir-cancel">Cancelar</button>
        <button type="button" class="btn btn--primary" id="reabrir-confirm">Sim, Reabrir</button>
      </div>
    `,
    onMount(modal) {
      modal.querySelector('#reabrir-cancel').addEventListener('click', () => closeModal());
      modal.querySelector('#reabrir-confirm').addEventListener('click', async () => {
        const btn = modal.querySelector('#reabrir-confirm');
        const fb = modal.querySelector('#reabrir-fb');
        btn.disabled = true;
        btn.textContent = 'Reabrindo...';
        try {
          await atualizarStatusFinalizadaNota(nota.id, false);
          closeModal();
          showToast(
            `Nota ${formatNotaNumero(nota.numero)} reaberta em Notas Assinadas.`,
            'success'
          );
          await refreshDataAndRender(true);
        } catch (err) {
          fb.className = 'form-feedback form-feedback--error';
          fb.textContent = err.message || 'Não foi possível reabrir a nota.';
          btn.disabled = false;
          btn.textContent = 'Sim, Reabrir';
        }
      });
    },
  });
}

function openConfirmarContinuaModal(nota, moveToContinuo = true) {
  if (!nota) return;
  const func = nota.funcionario || {};
  const itens = nota.itens || [];

  openModal({
    title: moveToContinuo
      ? `Enviar Nota ${formatNotaNumero(nota.numero)} para Contínuo?`
      : `Retornar Nota ${formatNotaNumero(nota.numero)} para Notas Assinadas?`,
    subtitle: moveToContinuo
      ? 'Use Contínuo quando os materiais/ferramentas ficarem com o colaborador por tempo indeterminado.'
      : 'A nota sairá da aba Contínuo e voltará para a aba Notas Assinadas.',
    size: 'sm',
    bodyHtml: `
      <p class="confirm-text">
        ${
          moveToContinuo
            ? `Confirma enviar a <strong>Nota ${escapeHtml(
                formatNotaNumero(nota.numero)
              )}</strong> de <strong>${escapeHtml(
                func.nome || 'Colaborador'
              )}</strong> (${itens.length} ${
                itens.length === 1 ? 'item' : 'itens'
              }) para a aba <strong>Contínuo</strong>?`
            : `Deseja mover a <strong>Nota ${escapeHtml(
                formatNotaNumero(nota.numero)
              )}</strong> de volta para <strong>Notas Assinadas</strong>?`
        }
      </p>
      ${
        moveToContinuo && itens.length > 0
          ? `
        <ul class="kit-card__items" style="margin-bottom: 14px;">
          ${itens
            .map((i) => {
              const mat = i.material || {};
              return `
                <li>
                  <span class="cell-primary name-with-badge">
                    <span>${escapeHtml(mat.nome || 'Material')}</span>
                    ${renderMarcaInline(mat.marca)}
                  </span>
                  <span class="mono cell-secondary">${escapeHtml(
                    formatNumber(i.quantidade)
                  )} ${escapeHtml(mat.unidade || 'un')}</span>
                </li>
              `;
            })
            .join('')}
        </ul>
      `
          : ''
      }
      <div id="continua-fb" class="form-feedback"></div>
      <div class="modal__footer">
        <button type="button" class="btn btn--secondary" id="continua-cancel">Cancelar</button>
        <button type="button" class="btn btn--primary" id="continua-confirm">
          ${moveToContinuo ? 'Sim, Enviar p/ Contínuo' : 'Sim, Mover p/ Assinadas'}
        </button>
      </div>
    `,
    onMount(modal) {
      modal.querySelector('#continua-cancel').addEventListener('click', () => closeModal());
      modal.querySelector('#continua-confirm').addEventListener('click', async () => {
        const btn = modal.querySelector('#continua-confirm');
        const fb = modal.querySelector('#continua-fb');
        fb.className = 'form-feedback';
        fb.textContent = '';
        btn.disabled = true;
        btn.textContent = 'Salvando...';
        try {
          await atualizarStatusContinuoNota(nota.id, moveToContinuo);
          closeModal();
          showToast(
            moveToContinuo
              ? `Nota ${formatNotaNumero(nota.numero)} enviada para a aba Contínuo!`
              : `Nota ${formatNotaNumero(nota.numero)} movida para Notas Assinadas.`,
            'success'
          );
          await refreshDataAndRender(true);
        } catch (err) {
          fb.className = 'form-feedback form-feedback--error';
          fb.textContent = err.message || 'Erro ao atualizar status da nota.';
          btn.disabled = false;
          btn.textContent = moveToContinuo
            ? 'Sim, Enviar p/ Contínuo'
            : 'Sim, Mover p/ Assinadas';
        }
      });
    },
  });
}

function openAssinarFotoModal(nota, { mode = 'sign' } = {}) {
  const isSignFlow = mode === 'sign';

  openModal({
    title: isSignFlow
      ? `Assinar Nota ${formatNotaNumero(nota.numero)}`
      : `Foto da Nota ${formatNotaNumero(nota.numero)}`,
    subtitle: isSignFlow
      ? 'Anexe uma foto da nota assinada (opcional) ou confirme diretamente.'
      : 'Envie ou substitua a foto da nota assinada.',
    size: 'sm',
    bodyHtml: `
      <form id="nota-sign-form" class="form-stack">
        ${
          nota.foto_assinatura_url
            ? `
          <div class="receipt__photo">
            <a href="${escapeHtml(nota.foto_assinatura_url)}" target="_blank" rel="noopener">
              <img src="${escapeHtml(nota.foto_assinatura_url)}" alt="Foto atual da nota" class="receipt__photo-img" />
            </a>
          </div>
        `
            : ''
        }

        <div class="field">
          <label for="nota-foto-file" class="field__label">
            ${isSignFlow ? 'Foto da nota assinada da galeria (opcional)' : 'Selecionar foto da galeria'}
          </label>
          <input
            type="file"
            id="nota-foto-file"
            class="input input--file"
            accept="image/*"
            ${isSignFlow ? '' : 'required'}
          />
        </div>

        <div id="nota-foto-preview-wrap"></div>
        <div id="nota-sign-fb" class="form-feedback"></div>

        <div class="modal__footer">
          ${
            !isSignFlow && nota.foto_assinatura_url
              ? '<button type="button" class="btn btn--ghost btn--sm" id="nota-foto-remove">Remover foto</button>'
              : ''
          }
          <button type="button" class="btn btn--secondary" id="nota-sign-cancel">Cancelar</button>
          <button type="submit" class="btn ${
            isSignFlow ? 'btn--success' : 'btn--primary'
          }" id="nota-sign-submit">
            ${isSignFlow ? 'Confirmar Assinatura' : 'Salvar Foto'}
          </button>
        </div>
      </form>
    `,
    onMount(modal) {
      modal.querySelector('#nota-sign-cancel').addEventListener('click', () => closeModal());
      const fileInput = modal.querySelector('#nota-foto-file');
      const previewWrap = modal.querySelector('#nota-foto-preview-wrap');

      fileInput.addEventListener('change', () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) {
          previewWrap.innerHTML = '';
          return;
        }
        const url = URL.createObjectURL(file);
        previewWrap.innerHTML = `<img src="${url}" alt="Prévia" class="receipt__photo-img" />`;
      });

      const removeBtn = modal.querySelector('#nota-foto-remove');
      if (removeBtn) {
        removeBtn.addEventListener('click', async () => {
          removeBtn.disabled = true;
          try {
            await atualizarAssinaturaNota(
              nota.id,
              { foto_assinatura_url: null },
              'saidas'
            );
            closeModal();
            showToast('Foto removida da nota.', 'info');
            await refreshDataAndRender(true);
          } catch (err) {
            showToast(err.message || 'Erro ao remover foto.', 'error');
            removeBtn.disabled = false;
          }
        });
      }

      modal.querySelector('#nota-sign-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fb = modal.querySelector('#nota-sign-fb');
        const submit = modal.querySelector('#nota-sign-submit');
        fb.className = 'form-feedback';
        fb.textContent = '';

        const file = fileInput.files && fileInput.files[0];
        submit.disabled = true;
        submit.textContent = file ? 'Enviando foto...' : 'Salvando...';

        try {
          let photoUrl = undefined;
          if (file) {
            photoUrl = await uploadNotaFoto(nota.id, file, 'saida');
          }

          await atualizarAssinaturaNota(
            nota.id,
            {
              assinada: isSignFlow ? true : nota.assinada || Boolean(photoUrl),
              ...(photoUrl !== undefined ? { foto_assinatura_url: photoUrl } : {}),
            },
            'saidas'
          );

          closeModal();
          showToast(
            isSignFlow
              ? `Nota ${formatNotaNumero(nota.numero)} marcada como Assinada!`
              : 'Foto da nota salva com sucesso!',
            'success'
          );
          await refreshDataAndRender(true);
        } catch (err) {
          fb.className = 'form-feedback form-feedback--error';
          fb.textContent = err.message || 'Erro ao salvar assinatura/foto.';
          submit.disabled = false;
          submit.textContent = isSignFlow ? 'Confirmar Assinatura' : 'Salvar Foto';
        }
      });
    },
  });
}

function handleApagarNotaSaida(nota) {
  const qtdItens = (nota.itens || []).length;
  const itensTexto = qtdItens === 1 ? '1 item será devolvido' : `todos os ${qtdItens} itens serão devolvidos`;

  openModal({
    title: `Apagar Nota ${formatNotaNumero(nota.numero)}?`,
    subtitle: 'Apagar uma nota faz o estorno automático no estoque.',
    size: 'sm',
    bodyHtml: `
      <p class="confirm-text">
        Tem certeza que deseja apagar a <strong>Nota ${escapeHtml(
          formatNotaNumero(nota.numero)
        )}</strong>? Ao confirmar, <strong>${escapeHtml(
      itensTexto
    )}</strong> ao saldo do almoxarifado.
      </p>
      <div class="modal__footer">
        <button type="button" class="btn btn--secondary" id="nota-del-cancel">Cancelar</button>
        <button type="button" class="btn btn--danger" id="nota-del-confirm">Sim, Apagar e Estornar</button>
      </div>
    `,
    onMount(modal) {
      modal.querySelector('#nota-del-cancel').addEventListener('click', () => closeModal());
      modal.querySelector('#nota-del-confirm').addEventListener('click', async () => {
        const btn = modal.querySelector('#nota-del-confirm');
        btn.disabled = true;
        btn.textContent = 'Estornando...';
        try {
          await apagarNotaSaida(nota);
          state.expandedNotaIds.delete(nota.id);
          closeModal();
          showToast(
            `Nota ${formatNotaNumero(nota.numero)} apagada e itens estornados ao estoque!`,
            'success'
          );
          await refreshDataAndRender(true);
        } catch (err) {
          closeModal();
          showToast(err.message || 'Erro ao apagar nota de saída.', 'error');
        }
      });
    },
  });
}

function buildMaterialHistoryFromState(materialId) {
  if (!materialId) return [];
  const events = [];

  (state.movimentacoes || [])
    .filter((m) => m.material_id === materialId)
    .forEach((m) => {
      events.push({
        id: `mov-${m.id}`,
        tipo: m.tipo === 'saida' ? 'saida' : 'entrada',
        data: m.data_movimentacao || m.created_at,
        quantidade: Number(m.quantidade) || 0,
        quantidade_devolvida: 0,
        fornecedor: m.fornecedor || null,
        nota_id: null,
        nota_numero: null,
        assinada: true,
        continua: false,
        funcionario: m.funcionario || null,
        registrado_por_nome:
          (m.registrado_por_profile && m.registrado_por_profile.nome) || null,
        observacao: m.observacao || null,
        nota_observacao: null,
        fotos_urls: Array.isArray(m.fotos_urls) ? m.fotos_urls : [],
      });
    });

  (state.saidas || []).forEach((nota) => {
    (nota.itens || [])
      .filter((item) => item.material_id === materialId)
      .forEach((item) => {
        events.push({
          id: `saida-item-${item.id}`,
          tipo: 'saida',
          data: nota.data_saida || nota.created_at,
          quantidade: Number(item.quantidade) || 0,
          quantidade_devolvida: Number(item.quantidade_devolvida) || 0,
          fornecedor: null,
          nota_id: nota.id,
          nota_numero: nota.numero,
          assinada: Boolean(nota.assinada),
          continua: Boolean(nota.continua),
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

function openMaterialModal(existing = null, initialTab = 'dados') {
  const isEdit = Boolean(existing);
  const unidades = ['un', 'par', 'cx', 'kg', 'g', 'm', 'cm', 'L', 'mL', 'rl', 'pct', 'jg'];
  const initialFotoUrl = existing && existing.foto_url ? existing.foto_url : null;
  const matTabs = ['dados', 'historico'];
  let activeTab = matTabs.includes(initialTab) ? initialTab : 'dados';
  let historyFilter = 'all'; // 'all' | 'entrada' | 'saida'
  let historyEvents = isEdit ? buildMaterialHistoryFromState(existing.id) : [];
  const materialCats = getCategoriasByEscopo(state, 'material');
  const prefillCatObj =
    !isEdit &&
    state.filters.estoqueCategoriaId &&
    state.filters.estoqueCategoriaId !== 'all' &&
    state.filters.estoqueCategoriaId !== 'uncategorized'
      ? {
          categoria_id: state.filters.estoqueCategoriaId,
          subcategoria_id: state.filters.estoqueSubcategoriaId || null,
        }
      : null;

  openModal({
    title: isEdit ? existing.nome : 'Novo Material',
    subtitle: isEdit
      ? `${existing.marca ? `${existing.marca} • ` : ''}${existing.categoria || 'Geral'}${
          existing.subcategoria ? ` › ${existing.subcategoria}` : ''
        }${existing.codigo ? ` • ${existing.codigo}` : ''} • Saldo atual: ${formatNumber(existing.quantidade_atual)} ${existing.unidade || 'un'}`
      : 'Cadastre um novo item no catálogo do almoxarifado.',
    size: 'full',
    bodyHtml: `
      <div class="fullscreen-form" id="mat-modal-shell">
        <div class="top-tabs top-tabs--modal" role="tablist" aria-label="Seções do Material">
          <button
            type="button"
            role="tab"
            class="top-tab ${activeTab === 'dados' ? 'top-tab--active' : ''}"
            data-mat-tab="dados"
            aria-selected="${activeTab === 'dados'}"
          >
            Dados
          </button>
          <button
            type="button"
            role="tab"
            class="top-tab ${activeTab === 'historico' ? 'top-tab--active' : ''}"
            data-mat-tab="historico"
            aria-selected="${activeTab === 'historico'}"
          >
            Histórico
            <span class="count-pill" id="mat-hist-count">${historyEvents.length}</span>
          </button>
        </div>

        <div id="mat-tab-content" class="modal-tab-content">
          <div id="mat-panel-dados" class="modal-tab-pane" ${
            activeTab !== 'dados' ? 'hidden' : ''
          }>
            <form id="mat-form" class="form-stack modal-tab-form">
              <div class="catalog-form-grid">
                <div class="form-stack">
                  <div class="form-row">
                    <div class="field">
                      <label for="mat-codigo" class="field__label">Código Interno / SKU</label>
                      <input
                        type="text"
                        id="mat-codigo"
                        class="input mono"
                        placeholder="Ex: MAT-001"
                        value="${escapeHtml(existing ? existing.codigo || '' : '')}"
                      />
                    </div>
                    <div class="field">
                      <label for="mat-codigo-barras" class="field__label">Código de Barras</label>
                      <input
                        type="text"
                        id="mat-codigo-barras"
                        class="input mono"
                        placeholder="Ex: 7891234567890"
                        value="${escapeHtml(existing ? existing.codigo_barras || '' : '')}"
                      />
                    </div>
                  </div>

                  <div class="form-row">
                    <div class="field">
                      <label for="mat-nome" class="field__label">Nome do Material *</label>
                      <input
                        type="text"
                        id="mat-nome"
                        class="input"
                        placeholder="Ex: Esmerilhadeira Angular 4.1/2"
                        value="${escapeHtml(existing ? existing.nome : '')}"
                        required
                      />
                    </div>
                    <div class="field">
                      <label for="mat-marca" class="field__label">Marca</label>
                      <input
                        type="text"
                        id="mat-marca"
                        class="input"
                        placeholder="Ex: Bosch, Makita, Vonder..."
                        value="${escapeHtml(existing ? existing.marca || '' : '')}"
                      />
                    </div>
                  </div>

                  ${renderCategoriaSubcategoriaFieldsMarkup({
                    prefix: 'mat',
                    categorias: materialCats,
                    existing: existing || prefillCatObj,
                  })}

                  <div class="form-row form-row--3">
                    <div class="field">
                      <label for="mat-unidade" class="field__label">Unidade *</label>
                      <select id="mat-unidade" class="input">
                        ${unidades
                          .map(
                            (u) => `
                          <option value="${u}" ${
                              existing && existing.unidade === u ? 'selected' : ''
                            }>${u}</option>
                        `
                          )
                          .join('')}
                      </select>
                    </div>

                    <div class="field">
                      <label for="mat-minimo" class="field__label">Estoque Mínimo</label>
                      <input
                        type="number"
                        id="mat-minimo"
                        class="input mono"
                        step="any"
                        min="0"
                        value="${existing ? Number(existing.estoque_minimo) : 0}"
                      />
                    </div>

                    ${
                      !isEdit
                        ? `
                      <div class="field">
                        <label for="mat-inicial" class="field__label">Estoque Inicial</label>
                        <input
                          type="number"
                          id="mat-inicial"
                          class="input mono"
                          step="any"
                          min="0"
                          value="0"
                        />
                      </div>
                    `
                        : `
                      <div class="field">
                        <label for="mat-qtd-atual" class="field__label">Quantidade em Estoque *</label>
                        <input
                          type="number"
                          id="mat-qtd-atual"
                          class="input mono"
                          step="any"
                          min="0"
                          value="${Number(existing.quantidade_atual) || 0}"
                          required
                        />
                      </div>
                    `
                    }
                  </div>

                  <div class="field">
                    <label for="mat-localizacao" class="field__label">Localização no Almoxarifado</label>
                    <input
                      type="text"
                      id="mat-localizacao"
                      class="input"
                      placeholder="Ex: Prateleira A2, Gaveta 4"
                      value="${escapeHtml(existing ? existing.localizacao || '' : '')}"
                    />
                  </div>

                  <div class="field">
                    <label for="mat-obs" class="field__label">Observação</label>
                    <textarea id="mat-obs" class="input textarea" rows="3" placeholder="Detalhes técnicos, voltagem, marca preferencial...">${escapeHtml(
                      existing ? existing.observacao || '' : ''
                    )}</textarea>
                  </div>
                </div>

                <div class="material-inspector">
                  <div class="material-inspector__section-head">
                    <span class="field__label">Foto do Material (opcional)</span>
                  </div>
                  <div class="material-inspector__photo-stage" id="mat-photo-stage"></div>
                  <div class="material-inspector__photo-actions">
                    <label class="btn btn--secondary btn--sm">
                      <span class="btn__icon">${ICONS.camera}</span>
                      <span id="mat-photo-btn-text">${initialFotoUrl ? 'Trocar Foto' : 'Selecionar Foto'}</span>
                      <input type="file" id="mat-photo-input" accept="image/*" hidden />
                    </label>
                    <button type="button" class="btn btn--ghost btn--sm" id="mat-photo-remove" style="display: ${
                      initialFotoUrl ? 'inline-flex' : 'none'
                    };">
                      Remover Foto
                    </button>
                  </div>
                  <span class="field__hint">Esta foto aparece automaticamente ao selecionar o material nas Notas de Saída.</span>
                </div>
              </div>

              <div id="mat-feedback" class="form-feedback"></div>

              <div class="modal__footer">
                <button type="button" class="btn btn--secondary" id="mat-cancel">Cancelar</button>
                <button type="submit" class="btn btn--primary" id="mat-submit">
                  ${isEdit ? 'Salvar Alterações' : 'Cadastrar Material'}
                </button>
              </div>
            </form>
          </div>

          <div id="mat-panel-historico" class="modal-tab-pane" ${
            activeTab !== 'historico' ? 'hidden' : ''
          }>
            <div id="mat-history-body" class="material-history-wrap"></div>
            <div class="modal__footer modal__footer--split">
              <div class="row-actions" style="flex-wrap: wrap;">
                ${
                  isEdit
                    ? `
                  <button type="button" class="btn btn--success btn--sm" id="mat-hist-entrada">
                    <span class="btn__icon">${ICONS.arrowDownLeft}</span>
                    <span>Registrar Entrada</span>
                  </button>
                  <button
                    type="button"
                    class="btn btn--secondary btn--sm"
                    id="mat-hist-saida"
                    ${Number(existing.quantidade_atual) <= 0 ? 'disabled' : ''}
                  >
                    <span class="btn__icon">${ICONS.saidas}</span>
                    <span>Registrar Saída</span>
                  </button>
                `
                    : ''
                }
              </div>
              <button type="button" class="btn btn--primary btn--sm" id="mat-hist-close">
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

      const shellEl = modal.querySelector('#mat-modal-shell');
      const tabContentEl = modal.querySelector('#mat-tab-content');
      const dadosPane = modal.querySelector('#mat-panel-dados');
      const historicoPane = modal.querySelector('#mat-panel-historico');
      const histCountEl = modal.querySelector('#mat-hist-count');
      const histBodyEl = modal.querySelector('#mat-history-body');
      const tabButtons = Array.from(modal.querySelectorAll('[data-mat-tab]'));

      const renderHistoryPane = () => {
        if (!histBodyEl) return;
        if (histCountEl) histCountEl.textContent = String(historyEvents.length);

        if (!isEdit) {
          histBodyEl.innerHTML = `
            <div class="empty-state">
              <div class="empty-state__icon">${ICONS.estoque}</div>
              <h3>Sem histórico ainda</h3>
              <p>Cadastre o material na aba <strong>Dados</strong> primeiro para acompanhar todas as entradas e saídas dele aqui.</p>
            </div>
          `;
          return;
        }

        const unit = existing.unidade || 'un';
        const entradasList = historyEvents.filter((ev) => ev.tipo === 'entrada');
        const saidasList = historyEvents.filter((ev) => ev.tipo === 'saida');
        const totalEntradasQtd = entradasList.reduce((acc, ev) => acc + (Number(ev.quantidade) || 0), 0);
        const totalSaidasQtd = saidasList.reduce((acc, ev) => acc + (Number(ev.quantidade) || 0), 0);
        const totalDevolvidoQtd = saidasList.reduce(
          (acc, ev) => acc + (Number(ev.quantidade_devolvida) || 0),
          0
        );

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
              ${
                totalDevolvidoQtd > 0
                  ? `<span class="material-history-stat__sub">Devolvido: ${escapeHtml(
                      formatNumber(totalDevolvidoQtd)
                    )} ${escapeHtml(unit)}</span>`
                  : ''
              }
            </div>
          </div>

          <div class="material-history-toolbar">
            <div class="segmented" role="tablist" aria-label="Filtrar movimentações">
              <button
                type="button"
                class="segmented__btn ${historyFilter === 'all' ? 'segmented__btn--active' : ''}"
                data-hist-filter="all"
              >
                Todos <span class="count-pill">${historyEvents.length}</span>
              </button>
              <button
                type="button"
                class="segmented__btn ${historyFilter === 'entrada' ? 'segmented__btn--active' : ''}"
                data-hist-filter="entrada"
              >
                Entradas <span class="count-pill">${entradasList.length}</span>
              </button>
              <button
                type="button"
                class="segmented__btn ${historyFilter === 'saida' ? 'segmented__btn--active' : ''}"
                data-hist-filter="saida"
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
                  ? 'Quando houver entradas ou saídas deste material, todas as datas e detalhes aparecerão aqui.'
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
                        const volta = Number(ev.quantidade_devolvida) || 0;
                        const hasVolta = !isEntrada && volta > 0;
                        const fullyReturned = !isEntrada && volta >= Number(ev.quantidade) && Number(ev.quantidade) > 0;
                        const func = ev.funcionario || null;
                        const obsText = [ev.observacao, ev.nota_observacao]
                          .filter(Boolean)
                          .join(' • ');
                        const fotos = Array.isArray(ev.fotos_urls) ? ev.fotos_urls : [];

                        return `
                          <tr>
                            <td class="text-nowrap">
                              <div class="hist-type-stack">
                                <span class="status-pill ${
                                  isEntrada ? 'status-pill--ok' : 'status-pill--danger'
                                }">
                                  ${isEntrada ? 'Entrada' : 'Saída'}
                                </span>
                                ${
                                  !isEntrada && ev.continua
                                    ? '<span class="status-pill status-pill--info">Contínuo</span>'
                                    : ''
                                }
                                ${
                                  !isEntrada && !ev.assinada && ev.nota_id
                                    ? '<span class="status-pill status-pill--warning">Não assinada</span>'
                                    : ''
                                }
                                ${
                                  fullyReturned
                                    ? '<span class="status-pill status-pill--ok">Devolvido</span>'
                                    : hasVolta
                                    ? '<span class="status-pill status-pill--warning">Parcial</span>'
                                    : ''
                                }
                              </div>
                            </td>
                            <td class="mono text-nowrap">${escapeHtml(formatDateTime(ev.data))}</td>
                            <td class="mono text-nowrap">
                              ${
                                isEntrada
                                  ? `<span class="qty-chip qty-chip--in">+${escapeHtml(
                                      formatNumber(ev.quantidade)
                                    )} ${escapeHtml(unit)}</span>`
                                  : hasVolta
                                  ? `<span class="saida-volta-badge">Saída: <strong>${escapeHtml(
                                      formatNumber(ev.quantidade)
                                    )}</strong> / Volta: <strong>${escapeHtml(
                                      formatNumber(volta)
                                    )}</strong> <span class="unit-label">${escapeHtml(
                                      unit
                                    )}</span></span>`
                                  : `<span class="qty-chip qty-chip--out">-${escapeHtml(
                                      formatNumber(ev.quantidade)
                                    )} ${escapeHtml(unit)}</span>`
                              }
                            </td>
                            <td>
                              ${
                                isEntrada
                                  ? `<div class="cell-primary">${escapeHtml(
                                      ev.fornecedor || 'Entrada no estoque'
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
                                    ${
                                      ev.nota_id
                                        ? `<button type="button" class="btn btn--xs btn--soft-neutral" data-hist-open-nota="${escapeHtml(
                                            ev.nota_id
                                          )}" style="margin-top: 4px;">
                                            <span class="btn__icon">${ICONS.receipt}</span>
                                            <span>Nota ${escapeHtml(formatNotaNumero(ev.nota_numero))}</span>
                                          </button>`
                                        : ''
                                    }
                                  `
                              }
                            </td>
                            <td class="cell-obs">
                              ${obsText ? `<div>${escapeHtml(obsText)}</div>` : '<span class="cell-secondary">—</span>'}
                              ${
                                fotos.length > 0
                                  ? `<button type="button" class="btn btn--xs btn--soft-neutral" data-hist-view-fotos="${escapeHtml(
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

        histBodyEl.querySelectorAll('[data-hist-filter]').forEach((btn) => {
          btn.addEventListener('click', () => {
            historyFilter = btn.dataset.histFilter;
            renderHistoryPane();
          });
        });

        histBodyEl.querySelectorAll('[data-hist-open-nota]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const nota = (state.saidas || []).find((n) => n.id === btn.dataset.histOpenNota);
            if (nota) {
              if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
              openNotaSaidaModal(nota);
            } else {
              showToast('Nota fora da janela recente carregada.', 'info');
            }
          });
        });

        histBodyEl.querySelectorAll('[data-hist-view-fotos]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const ev = historyEvents.find((item) => item.id === btn.dataset.histViewFotos);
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
        if (!matTabs.includes(nextTab) || nextTab === activeTab) return;
        const oldIdx = matTabs.indexOf(activeTab);
        const newIdx = matTabs.indexOf(nextTab);
        const slideDir = direction || (newIdx > oldIdx ? 'left' : 'right');
        activeTab = nextTab;

        tabButtons.forEach((btn) => {
          const isActive = btn.dataset.matTab === activeTab;
          btn.classList.toggle('top-tab--active', isActive);
          btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
        });

        dadosPane.hidden = activeTab !== 'dados';
        historicoPane.hidden = activeTab !== 'historico';
        applyTabSlideAnimation(activeTab === 'dados' ? dadosPane : historicoPane, slideDir);
      };

      tabButtons.forEach((btn) => {
        btn.addEventListener('click', () => switchTab(btn.dataset.matTab));
      });

      bindSwipeTabs(tabContentEl, {
        tabs: matTabs,
        getCurrentTab: () => activeTab,
        allowInsideModal: true,
        onChangeTab: (nextTab, dir) => switchTab(nextTab, dir),
      });

      renderHistoryPane();

      // Carrega o histórico completo diretamente do Supabase (sem corte de limite global)
      if (isEdit) {
        listMaterialHistory(existing.id)
          .then((freshEvents) => {
            if (!isMounted || !document.body.contains(shellEl)) return;
            historyEvents = freshEvents;
            renderHistoryPane();
          })
          .catch(() => {
            // Mantém o histórico já montado da memória caso falhe
          });
      }

      const histEntradaBtn = modal.querySelector('#mat-hist-entrada');
      if (histEntradaBtn) {
        histEntradaBtn.addEventListener('click', () => {
          isMounted = false;
          if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
          openMovimentacaoModal('entrada', existing.id);
        });
      }
      const histSaidaBtn = modal.querySelector('#mat-hist-saida');
      if (histSaidaBtn) {
        histSaidaBtn.addEventListener('click', () => {
          isMounted = false;
          if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
          openMovimentacaoModal('saida', existing.id);
        });
      }
      const histCloseBtn = modal.querySelector('#mat-hist-close');
      if (histCloseBtn) {
        histCloseBtn.addEventListener('click', () => {
          isMounted = false;
          if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
          closeModal();
        });
      }

      const photoStage = modal.querySelector('#mat-photo-stage');
      const photoInput = modal.querySelector('#mat-photo-input');
      const photoBtnText = modal.querySelector('#mat-photo-btn-text');
      const photoRemoveBtn = modal.querySelector('#mat-photo-remove');

      const renderPhotoStage = () => {
        const displayUrl = pendingPreviewUrl || currentFotoUrl;
        if (displayUrl) {
          photoStage.innerHTML = `
            <a href="${escapeHtml(displayUrl)}" target="_blank" rel="noopener" class="material-inspector__photo-link">
              <img src="${escapeHtml(displayUrl)}" alt="Foto do material" class="material-inspector__photo-img" />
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

      const readCategoriaFields = bindCategoriaSubcategoriaFields(modal, {
        prefix: 'mat',
        categorias: materialCats,
      });

      modal.querySelector('#mat-cancel').addEventListener('click', () => {
        isMounted = false;
        if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
        closeModal();
      });

      modal.querySelector('#mat-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const feedback = modal.querySelector('#mat-feedback');
        const submit = modal.querySelector('#mat-submit');
        feedback.className = 'form-feedback';
        feedback.textContent = '';

        submit.disabled = true;
        submit.textContent = pendingFile ? 'Enviando foto...' : 'Salvando...';

        try {
          let finalFotoUrl = currentFotoUrl;
          if (pendingFile) {
            finalFotoUrl = await uploadNotaFoto(
              existing ? existing.id : 'novo',
              pendingFile,
              'catalogo-material'
            );
          }

          submit.textContent = 'Salvando...';
          const inicialEl = modal.querySelector('#mat-inicial');
          const qtdAtualEl = modal.querySelector('#mat-qtd-atual');
          const catData = readCategoriaFields('Geral');
          await saveMaterial(
            {
              codigo: modal.querySelector('#mat-codigo').value,
              codigo_barras: modal.querySelector('#mat-codigo-barras').value,
              categoria: catData.categoria || 'Geral',
              categoria_id: catData.categoria_id,
              subcategoria: catData.subcategoria,
              subcategoria_id: catData.subcategoria_id,
              nome: modal.querySelector('#mat-nome').value,
              marca: modal.querySelector('#mat-marca').value,
              unidade: modal.querySelector('#mat-unidade').value,
              estoque_minimo: modal.querySelector('#mat-minimo').value,
              estoque_inicial: inicialEl ? inicialEl.value : 0,
              quantidade_atual: qtdAtualEl ? qtdAtualEl.value : undefined,
              localizacao: modal.querySelector('#mat-localizacao').value,
              observacao: modal.querySelector('#mat-obs').value,
              foto_url: finalFotoUrl,
            },
            existing ? existing.id : null
          );
          isMounted = false;
          if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
          closeModal();
          showToast(
            isEdit ? 'Material atualizado!' : 'Material cadastrado com sucesso!',
            'success'
          );
          await refreshDataAndRender(true);
        } catch (err) {
          feedback.className = 'form-feedback form-feedback--error';
          feedback.textContent = err.message || 'Erro ao salvar material.';
          submit.disabled = false;
          submit.textContent = isEdit ? 'Salvar Alterações' : 'Cadastrar Material';
        }
      });
    },
  });
}

function handleDeleteMaterial(material) {
  if (!material) return;

  openModal({
    title: 'Apagar material do estoque?',
    subtitle: 'Esta ação remove o cadastro e o histórico de entradas deste item.',
    size: 'sm',
    bodyHtml: `
      <p class="confirm-text">
        Tem certeza que deseja apagar <strong>${escapeHtml(material.nome)}</strong>${
      material.codigo ? ` (<code class="mono">${escapeHtml(material.codigo)}</code>)` : ''
    }?<br />
        Saldo atual: <strong class="mono">${escapeHtml(
          formatNumber(material.quantidade_atual)
        )} ${escapeHtml(material.unidade || 'un')}</strong>.
      </p>
      <div id="mat-del-feedback" class="form-feedback"></div>
      <div class="modal__footer">
        <button type="button" class="btn btn--secondary" id="mat-del-cancel">Cancelar</button>
        <button type="button" class="btn btn--danger" id="mat-del-confirm">Sim, Apagar</button>
      </div>
    `,
    onMount(modal) {
      const cancelBtn = modal.querySelector('#mat-del-cancel');
      cancelBtn.addEventListener('click', () => closeModal());
      setTimeout(() => cancelBtn.focus(), 40);
      modal.querySelector('#mat-del-confirm').addEventListener('click', async () => {
        const btn = modal.querySelector('#mat-del-confirm');
        const feedback = modal.querySelector('#mat-del-feedback');
        feedback.className = 'form-feedback';
        feedback.textContent = '';

        btn.disabled = true;
        btn.textContent = 'Apagando...';
        try {
          await deleteMaterial(material.id);
          closeModal();
          showToast(`Material "${material.nome}" apagado do estoque.`, 'success');
          await refreshDataAndRender(true);
        } catch (err) {
          feedback.className = 'form-feedback form-feedback--error';
          feedback.textContent = err.message || 'Não foi possível apagar o material.';
          btn.disabled = false;
          btn.textContent = 'Sim, Apagar';
        }
      });
    },
  });
}

function buildFuncionarioHistoryFromState(funcId) {
  if (!funcId) return [];
  const records = [];

  (state.saidas || [])
    .filter((nota) => nota.funcionario_id === funcId)
    .forEach((nota) => {
      const ret = getNotaReturnSummary(nota);
      const statusType = nota.finalizada
        ? 'finalizada'
        : nota.continua
        ? 'continuo'
        : nota.assinada
        ? 'assinada'
        : 'nao_assinada';
      const statusLabel = nota.finalizada
        ? ret.isFullyReturned
          ? 'Finalizada • Devolvido'
          : ret.totalVolta > 0
          ? 'Finalizada • Parcial / Consumido'
          : 'Finalizada • Consumido'
        : nota.continua
        ? 'Contínuo'
        : nota.assinada
        ? 'Assinada'
        : 'Não assinada';

      records.push({
        id: `mat-nota-${nota.id}`,
        origem: 'material',
        notaId: nota.id,
        notaRef: nota,
        numeroLabel: formatNotaNumero(nota.numero),
        data: nota.data_saida || nota.created_at,
        statusType,
        statusLabel,
        finalizada: Boolean(nota.finalizada),
        finalizada_em: nota.finalizada_em || null,
        continua: Boolean(nota.continua),
        assinada: Boolean(nota.assinada),
        kit_nome: null,
        observacao: nota.observacao || null,
        devolucao_observacao: nota.devolucao_observacao || null,
        foto_url: nota.foto_assinatura_url || null,
        autorNome:
          (nota.registrado_por_profile && nota.registrado_por_profile.nome) || null,
        itens: (nota.itens || []).map((item) => {
          const mat = item.material || {};
          const saida = Number(item.quantidade) || 0;
          const volta = Math.min(saida, Math.max(0, Number(item.quantidade_devolvida) || 0));
          return {
            nome: mat.nome || 'Material removido',
            marca: mat.marca || null,
            codigo: mat.codigo || null,
            unidade: mat.unidade || 'un',
            quantidade: saida,
            quantidade_devolvida: volta,
            observacao: item.observacao || null,
          };
        }),
      });
    });

  (state.epiSaidas || [])
    .filter((nota) => nota.funcionario_id === funcId)
    .forEach((nota) => {
      records.push({
        id: `epi-nota-${nota.id}`,
        origem: 'epi',
        notaId: nota.id,
        notaRef: nota,
        numeroLabel: `EPI #${String(nota.numero || 0).padStart(4, '0')}`,
        data: nota.data_saida || nota.created_at,
        statusType: 'epi',
        statusLabel: nota.kit_nome ? `SMS • Kit: ${nota.kit_nome}` : 'SMS / EPI',
        finalizada: false,
        finalizada_em: null,
        continua: false,
        assinada: true,
        kit_nome: nota.kit_nome || null,
        observacao: nota.observacao || null,
        devolucao_observacao: null,
        foto_url: nota.foto_assinatura_url || null,
        autorNome:
          (nota.registrado_por_profile && nota.registrado_por_profile.nome) || null,
        itens: (nota.itens || []).map((item) => {
          const epi = item.epi || {};
          return {
            nome: `${epi.nome || 'EPI removido'}${epi.tamanho ? ` (${epi.tamanho})` : ''}`,
            marca: epi.marca || null,
            codigo: epi.ca ? `CA ${epi.ca}` : epi.codigo || null,
            unidade: epi.unidade || 'un',
            quantidade: Number(item.quantidade) || 0,
            quantidade_devolvida: 0,
            observacao: item.observacao || null,
          };
        }),
      });
    });

  return records.sort((a, b) => compareByDateTimeDesc(a, b, 'data'));
}

function openFuncionarioModal(existing = null, initialTab = 'dados', options = {}) {
  const isEdit = Boolean(existing);
  const readOnly = Boolean(options && options.readOnly);
  const funcTabs = ['dados', 'historico'];
  let activeTab = readOnly
    ? 'historico'
    : isEdit && funcTabs.includes(initialTab)
    ? initialTab
    : 'dados';
  let historyFilter = 'all'; // 'all' | 'material' | 'epi' | 'em_posse' | 'finalizadas'
  const historyRecords = isEdit ? buildFuncionarioHistoryFromState(existing.id) : [];

  const canAssignFrente =
    !readOnly && hasPermission(state.user.cargo, 'editAllProducaoColaboradores');
  const lideresProfiles = [...(state.profiles || [])].sort((a, b) => {
    const rank = (c) => (c === 'encarregado' ? 0 : c === 'supervisor' ? 1 : 2);
    const diff = rank(a.cargo) - rank(b.cargo);
    return diff !== 0 ? diff : (a.nome || '').localeCompare(b.nome || '', 'pt-BR');
  });
  const encOptionsHtml = (selectedId, emptyLabel) =>
    `<option value="">${escapeHtml(emptyLabel)}</option>` +
    lideresProfiles
      .map(
        (p) => `
      <option value="${escapeHtml(p.id)}" ${p.id === selectedId ? 'selected' : ''}>
        ${escapeHtml(p.nome)} (${escapeHtml(getRoleInfo(p.cargo).shortLabel)})
      </option>
    `
      )
      .join('');

  openModal({
    title: isEdit ? existing.nome : 'Novo Colaborador',
    subtitle: isEdit
      ? `${[existing.cargo, existing.setor, existing.matricula].filter(Boolean).join(' • ') || 'Colaborador cadastrado'} • ${
          existing.ativo ? 'Ativo' : 'Inativo'
        }`
      : 'Colaboradores ativos aparecem disponíveis na seleção ao registrar uma Saída.',
    size: 'full',
    bodyHtml: `
      <div class="fullscreen-form" id="func-modal-shell">
        ${
          isEdit
            ? `
          <div class="top-tabs top-tabs--modal" role="tablist" aria-label="Seções do Colaborador">
            ${
              !readOnly
                ? `
              <button
                type="button"
                role="tab"
                class="top-tab ${activeTab === 'dados' ? 'top-tab--active' : ''}"
                data-func-tab="dados"
                aria-selected="${activeTab === 'dados'}"
              >
                Dados
              </button>
            `
                : ''
            }
            <button
              type="button"
              role="tab"
              class="top-tab ${activeTab === 'historico' ? 'top-tab--active' : ''}"
              data-func-tab="historico"
              aria-selected="${activeTab === 'historico'}"
            >
              Histórico
              <span class="count-pill">${historyRecords.length}</span>
            </button>
          </div>
        `
            : ''
        }

        <div id="func-tab-content" class="modal-tab-content">
          <div id="func-panel-dados" class="modal-tab-pane" ${
            activeTab !== 'dados' || readOnly ? 'hidden' : ''
          }>
            <form id="func-form" class="form-stack modal-tab-form">
              <div class="field">
                <label for="func-nome" class="field__label">Nome Completo *</label>
                <input
                  type="text"
                  id="func-nome"
                  class="input"
                  placeholder="Ex: João Pedro da Silva"
                  value="${escapeHtml(existing ? existing.nome : '')}"
                  required
                />
              </div>

              <div class="form-row">
                <div class="field">
                  <label for="func-matricula" class="field__label">Matrícula / ID</label>
                  <input
                    type="text"
                    id="func-matricula"
                    class="input mono"
                    placeholder="Ex: FUNC-042"
                    value="${escapeHtml(existing ? existing.matricula || '' : '')}"
                  />
                </div>

                <div class="field">
                  <label for="func-cargo" class="field__label">Cargo / Função</label>
                  <input
                    type="text"
                    id="func-cargo"
                    class="input"
                    list="employee-role-list"
                    placeholder="Ex: Encarregado"
                    value="${escapeHtml(existing ? existing.cargo || '' : '')}"
                  />
                  <datalist id="employee-role-list">
                    ${EMPLOYEE_ROLE_SUGGESTIONS.map(
                      (r) => `<option value="${escapeHtml(r)}"></option>`
                    ).join('')}
                  </datalist>
                </div>
              </div>

              <div class="field">
                <label for="func-setor" class="field__label">Setor / Departamento</label>
                <input
                  type="text"
                  id="func-setor"
                  class="input"
                  placeholder="Ex: Manutenção, Obra, Elétrica, SESMT"
                  value="${escapeHtml(existing ? existing.setor || '' : '')}"
                />
              </div>

              ${
                canAssignFrente
                  ? `
                <div class="form-row">
                  <div class="field">
                    <label for="func-encarregado" class="field__label">Encarregado da Frente</label>
                    <select id="func-encarregado" class="input">
                      ${encOptionsHtml(
                        existing ? existing.encarregado_id || '' : '',
                        'Sem encarregado vinculado'
                      )}
                    </select>
                  </div>

                  <div class="field">
                    <label for="func-emprestado" class="field__label">Emprestado para (Encarregado)</label>
                    <select id="func-emprestado" class="input">
                      ${encOptionsHtml(
                        existing ? existing.emprestado_para_id || '' : '',
                        'Não emprestado'
                      )}
                    </select>
                  </div>
                </div>
              `
                  : ''
              }

              <div id="func-feedback" class="form-feedback"></div>

              <div class="modal__footer">
                <button type="button" class="btn btn--secondary" id="func-cancel">Cancelar</button>
                <button type="submit" class="btn btn--primary" id="func-submit">
                  ${isEdit ? 'Salvar Alterações' : 'Cadastrar Colaborador'}
                </button>
              </div>
            </form>
          </div>

          ${
            isEdit
              ? `
            <div id="func-panel-historico" class="modal-tab-pane" ${
              activeTab !== 'historico' ? 'hidden' : ''
            }>
              <div id="func-history-body" class="material-history-view"></div>
              <div class="modal__footer">
                <button type="button" class="btn btn--secondary" id="func-hist-close">Fechar</button>
              </div>
            </div>
          `
              : ''
          }
        </div>
      </div>
    `,
    onMount(modal) {
      const dadosPane = modal.querySelector('#func-panel-dados');
      const histPane = modal.querySelector('#func-panel-historico');
      const tabContent = modal.querySelector('#func-tab-content');
      const histBody = modal.querySelector('#func-history-body');

      const renderHistory = () => {
        if (!histBody) return;
        const matRecords = historyRecords.filter((r) => r.origem === 'material');
        const epiRecords = historyRecords.filter((r) => r.origem === 'epi');
        const emPosseRecords = matRecords.filter((r) => !r.finalizada);
        const finalizadasRecords = matRecords.filter((r) => r.finalizada);

        const filtered = historyRecords.filter((r) => {
          if (historyFilter === 'material') return r.origem === 'material';
          if (historyFilter === 'epi') return r.origem === 'epi';
          if (historyFilter === 'em_posse') return r.origem === 'material' && !r.finalizada;
          if (historyFilter === 'finalizadas') return r.origem === 'material' && r.finalizada;
          return true;
        });

        const totalMatItens = matRecords.reduce((acc, r) => acc + r.itens.length, 0);
        const totalEpiItens = epiRecords.reduce((acc, r) => acc + r.itens.length, 0);

        histBody.innerHTML = `
          <div class="material-history-stats">
            <div class="material-history-stat">
              <span class="material-history-stat__label">Total de Registros</span>
              <strong class="material-history-stat__val mono">${historyRecords.length}</strong>
            </div>
            <div class="material-history-stat">
              <span class="material-history-stat__label">Notas de Materiais</span>
              <strong class="material-history-stat__val mono">${matRecords.length} <span class="cell-secondary" style="font-size:12px;font-weight:500;">(${totalMatItens} itens)</span></strong>
            </div>
            <div class="material-history-stat">
              <span class="material-history-stat__label">Saídas de EPI (SMS)</span>
              <strong class="material-history-stat__val mono">${epiRecords.length} <span class="cell-secondary" style="font-size:12px;font-weight:500;">(${totalEpiItens} EPIs)</span></strong>
            </div>
            <div class="material-history-stat">
              <span class="material-history-stat__label">Em Posse / Aberto</span>
              <strong class="material-history-stat__val mono">${emPosseRecords.length}</strong>
            </div>
          </div>

          <div class="material-history-filters">
            <button type="button" class="btn btn--xs ${
              historyFilter === 'all' ? 'btn--primary' : 'btn--secondary'
            }" data-func-hist-filter="all">Tudo (${historyRecords.length})</button>
            <button type="button" class="btn btn--xs ${
              historyFilter === 'material' ? 'btn--primary' : 'btn--secondary'
            }" data-func-hist-filter="material">Materiais (${matRecords.length})</button>
            <button type="button" class="btn btn--xs ${
              historyFilter === 'epi' ? 'btn--primary' : 'btn--secondary'
            }" data-func-hist-filter="epi">EPIs / SMS (${epiRecords.length})</button>
            <button type="button" class="btn btn--xs ${
              historyFilter === 'em_posse' ? 'btn--primary' : 'btn--secondary'
            }" data-func-hist-filter="em_posse">Em posse (${emPosseRecords.length})</button>
            <button type="button" class="btn btn--xs ${
              historyFilter === 'finalizadas' ? 'btn--primary' : 'btn--secondary'
            }" data-func-hist-filter="finalizadas">Finalizadas (${finalizadasRecords.length})</button>
          </div>

          ${
            filtered.length === 0
              ? `
            <div class="empty-state">
              <div class="empty-state__icon">${ICONS.receipt}</div>
              <h3>Nenhum registro encontrado</h3>
              <p>${
                historyRecords.length === 0
                  ? 'Este colaborador ainda não possui saídas de materiais ou entregas de EPI vinculadas.'
                  : 'Nenhum registro corresponde ao filtro selecionado.'
              }</p>
            </div>
          `
              : `
            <div class="func-history-list">
              ${filtered
                .map((rec) => {
                  const statusPillClass =
                    rec.origem === 'epi'
                      ? 'status-pill--info'
                      : rec.statusType === 'finalizada'
                      ? 'status-pill--ok'
                      : rec.statusType === 'continuo'
                      ? 'status-pill--info'
                      : rec.statusType === 'assinada'
                      ? 'status-pill--ok'
                      : 'status-pill--warning';

                  return `
                    <article class="func-history-card">
                      <div class="func-history-card__head">
                        <div class="func-history-card__head-left">
                          <span class="nota-num mono">${escapeHtml(rec.numeroLabel)}</span>
                          <span class="status-pill ${statusPillClass}">${escapeHtml(
                    rec.statusLabel
                  )}</span>
                          <span class="cell-secondary mono">${escapeHtml(
                            formatDateTime(rec.data)
                          )}</span>
                        </div>
                        <div class="row-actions">
                          ${
                            rec.foto_url
                              ? `
                            <button type="button" class="btn btn--xs btn--soft-neutral" data-func-hist-photo="${escapeHtml(
                              rec.id
                            )}">
                              <span class="btn__icon">${ICONS.camera}</span>
                              <span>Foto</span>
                            </button>
                          `
                              : ''
                          }
                          ${
                            rec.origem === 'material'
                              ? `
                            <button type="button" class="btn btn--xs btn--secondary" data-func-hist-open-nota="${escapeHtml(
                              rec.notaId
                            )}">
                              <span class="btn__icon">${ICONS.receipt}</span>
                              <span>Abrir Nota</span>
                            </button>
                          `
                              : ''
                          }
                        </div>
                      </div>

                      <ul class="func-history-card__items">
                        ${rec.itens
                          .map((it) => {
                            const hasReturnInfo =
                              rec.origem === 'material' &&
                              (it.quantidade_devolvida > 0 || rec.finalizada);
                            const consumido = Number(
                              Math.max(0, it.quantidade - it.quantidade_devolvida).toFixed(2)
                            );
                            return `
                              <li class="func-history-item-row">
                                <div class="func-history-item-row__name">
                                  <span class="name-with-badge">
                                    <strong>${escapeHtml(it.nome)}</strong>
                                    ${renderMarcaInline(it.marca)}
                                  </span>
                                  ${
                                    it.codigo
                                      ? `<span class="mono cell-secondary">${escapeHtml(
                                          it.codigo
                                        )}</span>`
                                      : ''
                                  }
                                  ${
                                    it.observacao
                                      ? `<span class="cell-secondary">Obs.: ${escapeHtml(
                                          it.observacao
                                        )}</span>`
                                      : ''
                                  }
                                </div>
                                <div class="func-history-item-row__qty mono text-nowrap">
                                  ${
                                    hasReturnInfo
                                      ? `<span>Saída: <strong>${escapeHtml(
                                          formatNumber(it.quantidade)
                                        )}</strong> • Volta: <strong>${escapeHtml(
                                          formatNumber(it.quantidade_devolvida)
                                        )}</strong>${
                                          rec.finalizada && consumido > 0
                                            ? ` • Consumido: <strong>${escapeHtml(
                                                formatNumber(consumido)
                                              )}</strong>`
                                            : ''
                                        } <span class="unit-label">${escapeHtml(
                                          it.unidade
                                        )}</span></span>`
                                      : `<span class="qty-chip qty-chip--out">-${escapeHtml(
                                          formatNumber(it.quantidade)
                                        )} ${escapeHtml(it.unidade)}</span>`
                                  }
                                </div>
                              </li>
                            `;
                          })
                          .join('')}
                      </ul>

                      ${
                        rec.observacao || rec.devolucao_observacao || rec.autorNome
                          ? `
                        <div class="func-history-card__foot">
                          ${
                            rec.autorNome
                              ? `<span><strong>Registrado por:</strong> ${escapeHtml(
                                  rec.autorNome
                                )}</span>`
                              : ''
                          }
                          ${
                            rec.finalizada && rec.finalizada_em
                              ? `<span><strong>Finalizada em:</strong> ${escapeHtml(
                                  formatDateTime(rec.finalizada_em)
                                )}</span>`
                              : ''
                          }
                          ${
                            rec.observacao
                              ? `<span><strong>Obs.:</strong> ${escapeHtml(rec.observacao)}</span>`
                              : ''
                          }
                          ${
                            rec.devolucao_observacao
                              ? `<span><strong>Obs. Finalização:</strong> ${escapeHtml(
                                  rec.devolucao_observacao
                                )}</span>`
                              : ''
                          }
                        </div>
                      `
                          : ''
                      }
                    </article>
                  `;
                })
                .join('')}
            </div>
          `
          }
        `;

        histBody.querySelectorAll('[data-func-hist-filter]').forEach((btn) => {
          btn.addEventListener('click', () => {
            historyFilter = btn.dataset.funcHistFilter;
            renderHistory();
          });
        });

        histBody.querySelectorAll('[data-func-hist-open-nota]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const nota = state.saidas.find((n) => n.id === btn.dataset.funcHistOpenNota);
            if (nota) openNotaSaidaModal(nota);
          });
        });

        histBody.querySelectorAll('[data-func-hist-photo]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const rec = historyRecords.find((r) => r.id === btn.dataset.funcHistPhoto);
            if (rec && rec.foto_url) {
              openPhotosLightboxModal([rec.foto_url], `Foto — ${rec.numeroLabel}`);
            }
          });
        });
      };

      const switchFuncTab = (nextTab, dir = null) => {
        if (!isEdit || nextTab === activeTab) return;
        if (readOnly && nextTab === 'dados') return;
        activeTab = nextTab;
        modal.querySelectorAll('[data-func-tab]').forEach((b) => {
          const on = b.dataset.funcTab === activeTab;
          b.classList.toggle('top-tab--active', on);
          b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        if (dadosPane) dadosPane.hidden = activeTab !== 'dados' || readOnly;
        if (histPane) histPane.hidden = activeTab !== 'historico';
        if (dir && tabContent) applyTabSlideAnimation(tabContent, dir);
        if (activeTab === 'historico') renderHistory();
      };

      if (isEdit) {
        modal.querySelectorAll('[data-func-tab]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const next = btn.dataset.funcTab;
            const dir = funcTabs.indexOf(next) > funcTabs.indexOf(activeTab) ? 'left' : 'right';
            switchFuncTab(next, dir);
          });
        });
        if (!readOnly) {
          bindSwipeTabs(tabContent, {
            tabs: funcTabs,
            getCurrentTab: () => activeTab,
            allowInsideModal: true,
            onChangeTab: (next, dir) => switchFuncTab(next, dir),
          });
        }
        const histCloseBtn = modal.querySelector('#func-hist-close');
        if (histCloseBtn) histCloseBtn.addEventListener('click', () => closeModal());
        if (activeTab === 'historico') renderHistory();
      }

      modal.querySelector('#func-cancel').addEventListener('click', () => closeModal());
      modal.querySelector('#func-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        if (readOnly) return;
        const feedback = modal.querySelector('#func-feedback');
        const submit = modal.querySelector('#func-submit');
        feedback.className = 'form-feedback';
        feedback.textContent = '';

        submit.disabled = true;
        submit.textContent = 'Salvando...';

        const encEl = modal.querySelector('#func-encarregado');
        const empEl = modal.querySelector('#func-emprestado');

        try {
          await saveFuncionario(
            {
              nome: modal.querySelector('#func-nome').value,
              matricula: modal.querySelector('#func-matricula').value,
              cargo: modal.querySelector('#func-cargo').value || 'Operacional',
              setor: modal.querySelector('#func-setor').value,
              ativo: existing ? existing.ativo : true,
              encarregado_id: encEl
                ? encEl.value || null
                : existing
                ? existing.encarregado_id || null
                : null,
              emprestado_para_id: empEl
                ? empEl.value || null
                : existing
                ? existing.emprestado_para_id || null
                : null,
            },
            existing ? existing.id : null
          );
          closeModal();
          showToast(
            isEdit ? 'Colaborador atualizado!' : 'Colaborador cadastrado com sucesso!',
            'success'
          );
          await refreshDataAndRender(true);
        } catch (err) {
          feedback.className = 'form-feedback form-feedback--error';
          feedback.textContent = err.message || 'Erro ao salvar colaborador.';
          submit.disabled = false;
          submit.textContent = isEdit ? 'Salvar Alterações' : 'Cadastrar Colaborador';
        }
      });
    },
  });
}

async function handleEstornar(movId, tipoLabel) {
  openModal({
    title: `Estornar ${tipoLabel}?`,
    subtitle: 'Esta ação reverte a quantidade movimentada no saldo atual do estoque.',
    size: 'sm',
    bodyHtml: `
      <p class="confirm-text">
        Tem certeza que deseja estornar esta <strong>${escapeHtml(
          tipoLabel
        )}</strong>? O registro será removido e o saldo do material será ajustado automaticamente.
      </p>
      <div class="modal__footer">
        <button type="button" class="btn btn--secondary" id="estorno-cancel">Cancelar</button>
        <button type="button" class="btn btn--danger" id="estorno-confirm">Sim, Estornar</button>
      </div>
    `,
    onMount(modal) {
      modal.querySelector('#estorno-cancel').addEventListener('click', closeModal);
      modal.querySelector('#estorno-confirm').addEventListener('click', async () => {
        const btn = modal.querySelector('#estorno-confirm');
        btn.disabled = true;
        btn.textContent = 'Estornando...';
        try {
          await estornarMovimentacao(movId);
          closeModal();
          showToast('Movimentação estornada e estoque ajustado.', 'success');
          await refreshDataAndRender(true);
        } catch (err) {
          closeModal();
          showToast(err.message || 'Erro ao estornar movimentação.', 'error');
        }
      });
    },
  });
}

function openSupabaseConfigModal() {
  const current = getSupabaseConfig();

  openModal({
    title: 'Conectar ao Supabase',
    subtitle: 'Insira a Project URL e a chave pública (anon / publishable) do seu projeto Supabase.',
    bodyHtml: `
      <form id="sb-config-form" class="form-stack">
        <div class="field">
          <label for="sb-url" class="field__label">Project URL *</label>
          <input
            type="url"
            id="sb-url"
            class="input mono"
            placeholder="https://seu-projeto.supabase.co"
            value="${escapeHtml(current.url)}"
            required
          />
        </div>

        <div class="field">
          <label for="sb-key" class="field__label">Chave Pública (anon / publishable key) *</label>
          <textarea
            id="sb-key"
            class="input textarea mono"
            rows="3"
            placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9... ou sb_publishable_..."
            required
          >${escapeHtml(current.anonKey)}</textarea>
          <span class="field__hint">
            Nunca use a chave <code>service_role</code> / <code>secret</code> aqui. Para publicar fixo no GitHub Pages, salve estes mesmos valores em <code>js/config.js</code>.
          </span>
        </div>

        <div id="sb-feedback" class="form-feedback"></div>

        <div class="modal__footer">
          ${
            current.source === 'localStorage'
              ? '<button type="button" class="btn btn--ghost" id="sb-clear">Limpar</button>'
              : ''
          }
          <button type="button" class="btn btn--secondary" id="sb-cancel">Cancelar</button>
          <button type="submit" class="btn btn--primary" id="sb-save">Salvar e Conectar</button>
        </div>
      </form>
    `,
    onMount(modal) {
      modal.querySelector('#sb-cancel').addEventListener('click', closeModal);

      const clearBtn = modal.querySelector('#sb-clear');
      if (clearBtn) {
        clearBtn.addEventListener('click', () => {
          clearLocalSupabaseConfig();
          disableDemoMode();
          state.user = null;
          closeModal();
          initDataService();
          showToast('Configuração local do Supabase removida.', 'info');
          renderApp();
        });
      }

      modal.querySelector('#sb-config-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const url = modal.querySelector('#sb-url').value.trim();
        const key = modal.querySelector('#sb-key').value.trim();
        const feedback = modal.querySelector('#sb-feedback');

        if (!url.startsWith('https://')) {
          feedback.className = 'form-feedback form-feedback--error';
          feedback.textContent = 'A Project URL deve começar com https://';
          return;
        }
        if (key.length < 20) {
          feedback.className = 'form-feedback form-feedback--error';
          feedback.textContent = 'Informe uma chave pública válida do Supabase.';
          return;
        }

        saveLocalSupabaseConfig(url, key);
        disableDemoMode();
        state.user = null;
        closeModal();
        try {
          initDataService();
          state.user = await getCurrentUser();
          if (state.user) {
            await loadAllData();
          }
          showToast('Supabase conectado! Faça login ou crie sua conta.', 'success');
        } catch (err) {
          showToast(err.message || 'Erro ao conectar Supabase.', 'error');
        }
        renderApp();
      });
    },
  });
}

bootstrap();
