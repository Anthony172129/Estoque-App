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
  listMovimentacoes,
  registrarMovimentacao,
  registrarSaidaMultipla,
  estornarMovimentacao,
} from './dataService.js';
import {
  escapeHtml,
  formatNumber,
  formatDateTime,
  toLocalDateTimeInput,
  getInitials,
  renderRoleBadge,
  renderStockStatusBadge,
  showToast,
  openModal,
  closeModal,
} from './ui.js';

const SIDENAV_EXPANDED_KEY = 'estoque_app_sidenav_expanded';

const state = {
  user: null,
  authTab: 'login', // 'login' | 'signup'
  route: 'saidas', // 'saidas' | 'estoque' | 'funcionarios' | 'configuracoes'
  estoqueSubTab: 'materiais', // 'materiais' | 'entradas'
  sidenavExpanded: localStorage.getItem(SIDENAV_EXPANDED_KEY) === 'true',
  mobileNavOpen: false,
  loading: false,

  // Dados em memória
  materiais: [],
  funcionarios: [],
  movimentacoes: [],
  profiles: [],

  // Filtros
  filters: {
    saidasSearch: '',
    saidasFuncionario: 'all',
    estoqueSearch: '',
    estoqueStatus: 'all',
    entradasSearch: '',
    funcionariosSearch: '',
    funcionariosStatus: 'active',
  },
};

// ============================================================================
// INICIALIZAÇÃO E ROTEAMENTO
// ============================================================================

function parseRouteFromHash() {
  const hash = (window.location.hash || '').replace(/^#\/?/, '').trim();
  const valid = ['saidas', 'estoque', 'funcionarios', 'configuracoes'];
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

async function bootstrap() {
  initTheme();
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
    const [materiais, funcionarios, movimentacoes, profiles] = await Promise.all([
      listMateriais(),
      listFuncionarios(),
      listMovimentacoes(),
      listProfiles(),
    ]);
    state.materiais = materiais;
    state.funcionarios = funcionarios;
    state.movimentacoes = movimentacoes;
    state.profiles = profiles;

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
          ${renderNavItem('funcionarios', 'Funcionários', ICONS.funcionarios)}
        </nav>

        <div class="sidenav__footer">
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
    case 'estoque':
      return 'Estoque';
    case 'funcionarios':
      return 'Funcionários';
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
    state.profiles = [];
    showToast('Você saiu da sua conta.', 'info');
    renderApp();
  } catch (err) {
    showToast(err.message || 'Erro ao sair.', 'error');
  }
}

function renderMainView() {
  const container = document.getElementById('main-content');
  if (!container) return;

  switch (state.route) {
    case 'saidas':
      renderSaidasView(container);
      break;
    case 'estoque':
      renderEstoqueView(container);
      break;
    case 'funcionarios':
      renderFuncionariosView(container);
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

function renderSaidasView(container) {
  const saidas = state.movimentacoes.filter((m) => m.tipo === 'saida');
  const todayStr = new Date().toISOString().slice(0, 10);
  const saidasHoje = saidas.filter(
    (s) => (s.data_movimentacao || '').slice(0, 10) === todayStr
  ).length;
  const totalUnidadesRetiradas = saidas.reduce(
    (acc, s) => acc + (Number(s.quantidade) || 0),
    0
  );
  const lowStockCount = state.materiais.filter(
    (m) =>
      Number(m.quantidade_atual) <= 0 ||
      (Number(m.estoque_minimo) > 0 &&
        Number(m.quantidade_atual) <= Number(m.estoque_minimo))
  ).length;

  const query = state.filters.saidasSearch.trim().toLowerCase();
  const funcFilter = state.filters.saidasFuncionario;

  const filtered = saidas.filter((item) => {
    if (funcFilter !== 'all' && item.funcionario_id !== funcFilter) return false;
    if (!query) return true;
    const matName = (item.material && item.material.nome) || '';
    const matCode = (item.material && item.material.codigo) || '';
    const funcName = (item.funcionario && item.funcionario.nome) || '';
    const obs = item.observacao || '';
    return `${matName} ${matCode} ${funcName} ${obs}`.toLowerCase().includes(query);
  });

  const canReverse = hasPermission(state.user.cargo, 'reverseMovements');

  container.innerHTML = `
    <section class="page">
      <div class="page-header">
        <div>
          <h1 class="page-title">Saídas</h1>
          <p class="page-subtitle">Registre retiradas de materiais vinculadas ao funcionário responsável.</p>
        </div>
        <div class="page-actions">
          <button type="button" class="btn btn--secondary" id="btn-refresh-saidas" title="Atualizar lista">
            <span class="btn__icon">${ICONS.refresh}</span>
            <span class="hide-sm">Atualizar</span>
          </button>
          <button type="button" class="btn btn--primary" id="btn-nova-saida">
            <span class="btn__icon">${ICONS.plus}</span>
            <span>Registrar Saída</span>
          </button>
        </div>
      </div>

      <div class="metrics-strip">
        <div class="metric-card">
          <span class="metric-card__label">Saídas hoje</span>
          <strong class="metric-card__value mono">${saidasHoje}</strong>
        </div>
        <div class="metric-card">
          <span class="metric-card__label">Total de registros</span>
          <strong class="metric-card__value mono">${saidas.length}</strong>
        </div>
        <div class="metric-card">
          <span class="metric-card__label">Qtd. total retirada</span>
          <strong class="metric-card__value mono">${formatNumber(totalUnidadesRetiradas)}</strong>
        </div>
        <div class="metric-card ${lowStockCount > 0 ? 'metric-card--alert' : ''}">
          <span class="metric-card__label">Itens em alerta no estoque</span>
          <strong class="metric-card__value mono">${lowStockCount}</strong>
        </div>
      </div>

      <div class="panel">
        <div class="toolbar">
          <div class="search-box">
            <span class="search-box__icon">${ICONS.search}</span>
            <input
              type="search"
              id="filter-saidas-search"
              class="input input--search"
              placeholder="Buscar por material, código, funcionário ou observação..."
              value="${escapeHtml(state.filters.saidasSearch)}"
            />
          </div>
          <select id="filter-saidas-func" class="input select-compact" aria-label="Filtrar por funcionário">
            <option value="all">Todos os funcionários</option>
            ${state.funcionarios
              .map(
                (f) => `
              <option value="${escapeHtml(f.id)}" ${
                  funcFilter === f.id ? 'selected' : ''
                }>
                ${escapeHtml(f.nome)}
              </option>
            `
              )
              .join('')}
          </select>
        </div>

        ${
          filtered.length === 0
            ? `
          <div class="empty-state">
            <div class="empty-state__icon">${ICONS.saidas}</div>
            <h3>Nenhuma saída encontrada</h3>
            <p>${
              saidas.length === 0
                ? 'Clique em "Registrar Saída" para lançar a primeira retirada de material.'
                : 'Tente ajustar os filtros de busca.'
            }</p>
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
                  <th>Funcionário (Retirou)</th>
                  <th>Observação</th>
                  <th>Registrado por</th>
                  ${canReverse ? '<th class="col-actions">Ações</th>' : ''}
                </tr>
              </thead>
              <tbody>
                ${filtered
                  .map((s) => {
                    const mat = s.material || {};
                    const func = s.funcionario || {};
                    const autor = s.registrado_por_profile || {};
                    return `
                      <tr>
                        <td class="mono text-nowrap">${escapeHtml(
                          formatDateTime(s.data_movimentacao)
                        )}</td>
                        <td>
                          <div class="cell-primary">${escapeHtml(
                            mat.nome || 'Material removido'
                          )}</div>
                          ${
                            mat.codigo
                              ? `<div class="cell-secondary mono">${escapeHtml(
                                  mat.codigo
                                )}</div>`
                              : ''
                          }
                        </td>
                        <td class="mono text-nowrap">
                          <span class="qty-chip qty-chip--out">-${escapeHtml(
                            formatNumber(s.quantidade)
                          )} ${escapeHtml(mat.unidade || 'un')}</span>
                        </td>
                        <td>
                          <div class="cell-primary">${escapeHtml(
                            func.nome || 'Não informado'
                          )}</div>
                          <div class="cell-secondary">${escapeHtml(
                            [func.cargo, func.setor].filter(Boolean).join(' • ') || '—'
                          )}</div>
                        </td>
                        <td class="cell-obs">${escapeHtml(s.observacao || '—')}</td>
                        <td>
                          <div class="cell-secondary">${escapeHtml(
                            autor.nome || '—'
                          )}</div>
                        </td>
                        ${
                          canReverse
                            ? `
                          <td class="col-actions">
                            <button
                              type="button"
                              class="icon-btn icon-btn--danger"
                              data-estornar-id="${escapeHtml(s.id)}"
                              title="Estornar saída e devolver ao estoque"
                              aria-label="Estornar saída"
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
      </div>
    </section>
  `;

  document
    .getElementById('btn-refresh-saidas')
    .addEventListener('click', () => refreshDataAndRender());
  document
    .getElementById('btn-nova-saida')
    .addEventListener('click', () => openMovimentacaoModal('saida'));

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

  container.querySelectorAll('[data-estornar-id]').forEach((btn) => {
    btn.addEventListener('click', () => handleEstornar(btn.dataset.estornarId, 'saída'));
  });
}

// ============================================================================
// VIEW 2: ESTOQUE E ENTRADAS
// ============================================================================

function renderEstoqueView(container) {
  const isMateriaisTab = state.estoqueSubTab === 'materiais';
  const entradas = state.movimentacoes.filter((m) => m.tipo === 'entrada');

  const totalItens = state.materiais.length;
  const totalAlertas = state.materiais.filter(
    (m) =>
      Number(m.quantidade_atual) <= 0 ||
      (Number(m.estoque_minimo) > 0 &&
        Number(m.quantidade_atual) <= Number(m.estoque_minimo))
  ).length;

  container.innerHTML = `
    <section class="page">
      <div class="page-header">
        <div>
          <h1 class="page-title">Estoque</h1>
          <p class="page-subtitle">Acompanhe saldos disponíveis, cadastre materiais e lance entradas no almoxarifado.</p>
        </div>
        <div class="page-actions">
          <button type="button" class="btn btn--secondary" id="btn-novo-material">
            <span class="btn__icon">${ICONS.plus}</span>
            <span>Novo Material</span>
          </button>
          <button type="button" class="btn btn--success" id="btn-nova-entrada">
            <span class="btn__icon">${ICONS.arrowDownLeft}</span>
            <span>Registrar Entrada</span>
          </button>
        </div>
      </div>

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

      <div class="panel" id="estoque-panel-body">
        ${
          isMateriaisTab
            ? renderMateriaisTableMarkup()
            : renderEntradasTableMarkup(entradas)
        }
      </div>
    </section>
  `;

  document
    .getElementById('btn-novo-material')
    .addEventListener('click', () => openMaterialModal());
  document
    .getElementById('btn-nova-entrada')
    .addEventListener('click', () => openMovimentacaoModal('entrada'));

  document.getElementById('subtab-materiais').addEventListener('click', () => {
    state.estoqueSubTab = 'materiais';
    renderEstoqueView(container);
  });
  document.getElementById('subtab-entradas').addEventListener('click', () => {
    state.estoqueSubTab = 'entradas';
    renderEstoqueView(container);
  });

  if (isMateriaisTab) {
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

    container.querySelectorAll('[data-quick-entrada]').forEach((btn) => {
      btn.addEventListener('click', () =>
        openMovimentacaoModal('entrada', btn.dataset.quickEntrada)
      );
    });
    container.querySelectorAll('[data-quick-saida]').forEach((btn) => {
      btn.addEventListener('click', () =>
        openMovimentacaoModal('saida', btn.dataset.quickSaida)
      );
    });
    container.querySelectorAll('[data-edit-material]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mat = state.materiais.find((m) => m.id === btn.dataset.editMaterial);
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
  }
}

function renderMateriaisTableMarkup() {
  const query = state.filters.estoqueSearch.trim().toLowerCase();
  const statusFilter = state.filters.estoqueStatus;

  const filtered = state.materiais.filter((m) => {
    const qty = Number(m.quantidade_atual) || 0;
    const min = Number(m.estoque_minimo) || 0;
    if (statusFilter === 'low' && !(qty > 0 && min > 0 && qty <= min)) return false;
    if (statusFilter === 'zero' && qty > 0) return false;
    if (statusFilter === 'alert' && !(qty <= 0 || (min > 0 && qty <= min))) return false;
    if (!query) return true;
    return `${m.codigo || ''} ${m.nome} ${m.categoria || ''} ${m.localizacao || ''}`
      .toLowerCase()
      .includes(query);
  });

  return `
    <div class="toolbar">
      <div class="search-box">
        <span class="search-box__icon">${ICONS.search}</span>
        <input
          type="search"
          id="filter-estoque-search"
          class="input input--search"
          placeholder="Buscar por código, nome, categoria ou localização..."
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
              <tr>
                <td class="mono text-nowrap">${escapeHtml(m.codigo || '—')}</td>
                <td>
                  <div class="cell-primary">${escapeHtml(m.nome)}</div>
                  ${
                    m.localizacao
                      ? `<div class="cell-secondary">Local: ${escapeHtml(
                          m.localizacao
                        )}</div>`
                      : ''
                  }
                </td>
                <td><span class="tag">${escapeHtml(m.categoria || 'Geral')}</span></td>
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
                      class="btn btn--xs btn--soft-success"
                      data-quick-entrada="${escapeHtml(m.id)}"
                      title="Registrar entrada deste material"
                    >
                      + Entrada
                    </button>
                    <button
                      type="button"
                      class="btn btn--xs btn--soft-neutral"
                      data-quick-saida="${escapeHtml(m.id)}"
                      title="Registrar saída deste material"
                      ${Number(m.quantidade_atual) <= 0 ? 'disabled' : ''}
                    >
                      Saída
                    </button>
                    <button
                      type="button"
                      class="icon-btn"
                      data-edit-material="${escapeHtml(m.id)}"
                      title="Editar cadastro do material"
                      aria-label="Editar material"
                    >
                      ${ICONS.edit}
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
    const matCode = (e.material && e.material.codigo) || '';
    const forn = e.fornecedor || '';
    const obs = e.observacao || '';
    return `${matName} ${matCode} ${forn} ${obs}`.toLowerCase().includes(query);
  });

  return `
    <div class="toolbar">
      <div class="search-box">
        <span class="search-box__icon">${ICONS.search}</span>
        <input
          type="search"
          id="filter-entradas-search"
          class="input input--search"
          placeholder="Buscar por material, fornecedor, NF ou observação..."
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
              <th>Registrado por</th>
              ${canReverse ? '<th class="col-actions">Ações</th>' : ''}
            </tr>
          </thead>
          <tbody>
            ${filtered
              .map((e) => {
                const mat = e.material || {};
                const autor = e.registrado_por_profile || {};
                return `
                  <tr>
                    <td class="mono text-nowrap">${escapeHtml(
                      formatDateTime(e.data_movimentacao)
                    )}</td>
                    <td>
                      <div class="cell-primary">${escapeHtml(
                        mat.nome || 'Material removido'
                      )}</div>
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
// VIEW 3: FUNCIONÁRIOS
// ============================================================================

function renderFuncionariosView(container) {
  const query = state.filters.funcionariosSearch.trim().toLowerCase();
  const statusFilter = state.filters.funcionariosStatus;

  const saidaCountByFunc = {};
  state.movimentacoes.forEach((m) => {
    if (m.tipo === 'saida' && m.funcionario_id) {
      saidaCountByFunc[m.funcionario_id] = (saidaCountByFunc[m.funcionario_id] || 0) + 1;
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

  const activeCount = state.funcionarios.filter((f) => f.ativo).length;

  container.innerHTML = `
    <section class="page">
      <div class="page-header">
        <div>
          <h1 class="page-title">Funcionários</h1>
          <p class="page-subtitle">Cadastre os colaboradores da empresa para vincular nas retiradas de materiais (${activeCount} ativos).</p>
        </div>
        <div class="page-actions">
          <button type="button" class="btn btn--primary" id="btn-novo-funcionario">
            <span class="btn__icon">${ICONS.plus}</span>
            <span>Novo Funcionário</span>
          </button>
        </div>
      </div>

      <div class="panel">
        <div class="toolbar">
          <div class="search-box">
            <span class="search-box__icon">${ICONS.search}</span>
            <input
              type="search"
              id="filter-func-search"
              class="input input--search"
              placeholder="Buscar por nome, matrícula, cargo ou setor..."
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
            <h3>Nenhum funcionário encontrado</h3>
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
                  <th>Funcionário</th>
                  <th>Matrícula</th>
                  <th>Cargo / Função</th>
                  <th>Setor</th>
                  <th>Saídas</th>
                  <th>Status</th>
                  <th class="col-actions">Ações</th>
                </tr>
              </thead>
              <tbody>
                ${filtered
                  .map(
                    (f) => `
                  <tr>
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
                    <td class="mono">${saidaCountByFunc[f.id] || 0}</td>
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
                          class="btn btn--xs btn--soft-neutral"
                          data-toggle-func="${escapeHtml(f.id)}"
                        >
                          ${f.ativo ? 'Desativar' : 'Reativar'}
                        </button>
                        <button
                          type="button"
                          class="icon-btn"
                          data-edit-func="${escapeHtml(f.id)}"
                          title="Editar funcionário"
                          aria-label="Editar funcionário"
                        >
                          ${ICONS.edit}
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

  container.querySelectorAll('[data-edit-func]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const func = state.funcionarios.find((f) => f.id === btn.dataset.editFunc);
      if (func) openFuncionarioModal(func);
    });
  });

  container.querySelectorAll('[data-toggle-func]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const func = state.funcionarios.find((f) => f.id === btn.dataset.toggleFunc);
      if (!func) return;
      try {
        await saveFuncionario({ ...func, ativo: !func.ativo }, func.id);
        showToast(
          `Funcionário ${!func.ativo ? 'reativado' : 'desativado'} com sucesso.`,
          'success'
        );
        await refreshDataAndRender(true);
      } catch (err) {
        showToast(err.message || 'Erro ao atualizar funcionário.', 'error');
      }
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
      <div class="page-header">
        <div>
          <h1 class="page-title">Configurações</h1>
          <p class="page-subtitle">Personalize a aparência, confira seu cargo e gerencie permissões do aplicativo.</p>
        </div>
      </div>

      <div class="settings-grid">
        <!-- Aparência / Tema -->
        <div class="panel panel--padded">
          <div class="section-head">
            <h2>Aparência</h2>
            <p>Por padrão, o app segue o tema claro ou escuro configurado no seu dispositivo.</p>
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
            <p>Informações do seu perfil conectado ao sistema.</p>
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

        <!-- Gerenciamento de Usuários e Cargos -->
        <div class="panel panel--padded settings-span-2">
          <div class="section-head">
            <h2>Usuários e Cargos do App</h2>
            <p>
              Estrutura preparada com os 7 cargos da empresa. Apenas <strong>Admin</strong> possui privilégios de administrador do app —
              o cargo <strong>Administrativo</strong> refere-se exclusivamente à função administrativa da empresa.
            </p>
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
            <p>${
              userIsAdmin
                ? 'Como Admin, você pode atribuir ou alterar o cargo de qualquer usuário abaixo.'
                : 'Apenas usuários com o cargo Admin podem alterar o cargo das contas.'
            }</p>
          </div>

          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>Gmail</th>
                  <th>Cargo Atual</th>
                  ${userIsAdmin ? '<th>Atribuir Cargo</th>' : ''}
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
                        ${
                          userIsAdmin
                            ? `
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
        </div>

        <!-- Conexão Supabase -->
        <div class="panel panel--padded settings-span-2">
          <div class="section-head">
            <h2>Conexão com Supabase</h2>
            <p>Status atual do banco de dados conectado ao aplicativo.</p>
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

  document
    .getElementById('btn-settings-sb')
    .addEventListener('click', openSupabaseConfigModal);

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
// MODAIS: MOVIMENTAÇÃO (SAÍDA / ENTRADA), MATERIAL, FUNCIONÁRIO, SUPABASE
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
    showToast('Cadastre pelo menos um funcionário ativo antes de registrar uma saída.', 'warning');
    navigateTo('funcionarios');
    return;
  }

  if (isSaida) {
    openSaidaMultiplaModal(availableMateriais, activeFuncionarios, preselectedMaterialId);
    return;
  }

  openModal({
    title: 'Registrar Entrada de Material',
    subtitle: 'O saldo será somado automaticamente ao estoque.',
    bodyHtml: `
      <form id="mov-form" class="form-stack">
        <div class="field">
          <label for="mov-material" class="field__label">Material *</label>
          <select id="mov-material" class="input" required>
            <option value="">Selecione o material...</option>
            ${availableMateriais
              .map(
                (m) => `
              <option value="${escapeHtml(m.id)}" ${
                  preselectedMaterialId === m.id ? 'selected' : ''
                }>
                ${escapeHtml(m.codigo ? `[${m.codigo}] ` : '')}${escapeHtml(
                  m.nome
                )} — Saldo: ${escapeHtml(formatNumber(m.quantidade_atual))} ${escapeHtml(
                  m.unidade || 'un'
                )}
              </option>
            `
              )
              .join('')}
          </select>
        </div>

        <div class="form-row">
          <div class="field">
            <label for="mov-quantidade" class="field__label">Quantidade *</label>
            <input
              type="number"
              id="mov-quantidade"
              class="input mono"
              step="any"
              min="0.01"
              placeholder="Ex: 5"
              required
            />
          </div>

          <div class="field">
            <label for="mov-data" class="field__label">Data / Hora</label>
            <input
              type="datetime-local"
              id="mov-data"
              class="input"
              value="${toLocalDateTimeInput()}"
              required
            />
          </div>
        </div>

        <div class="field">
          <label for="mov-fornecedor" class="field__label">Fornecedor / Nota Fiscal</label>
          <input
            type="text"
            id="mov-fornecedor"
            class="input"
            placeholder="Ex: Distribuidora Silva — NF 1042"
          />
        </div>

        <div class="field">
          <label for="mov-obs" class="field__label">Observação</label>
          <textarea
            id="mov-obs"
            class="input textarea"
            rows="2"
            placeholder="Ex: Compra mensal, devolução em bom estado..."
          ></textarea>
        </div>

        <div id="mov-feedback" class="form-feedback"></div>

        <div class="modal__footer">
          <button type="button" class="btn btn--secondary" id="mov-cancel">Cancelar</button>
          <button type="submit" class="btn btn--success" id="mov-submit">
            Confirmar Entrada
          </button>
        </div>
      </form>
    `,
    onMount(modal) {
      modal.querySelector('#mov-cancel').addEventListener('click', () => closeModal());
      const form = modal.querySelector('#mov-form');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const feedback = modal.querySelector('#mov-feedback');
        const submit = modal.querySelector('#mov-submit');
        feedback.className = 'form-feedback';
        feedback.textContent = '';

        const material_id = modal.querySelector('#mov-material').value;
        const quantidade = Number(modal.querySelector('#mov-quantidade').value);
        const data_movimentacao = modal.querySelector('#mov-data').value;
        const observacao = modal.querySelector('#mov-obs').value;
        const fornecedor = modal.querySelector('#mov-fornecedor').value;

        submit.disabled = true;
        submit.textContent = 'Salvando...';

        try {
          await registrarMovimentacao({
            tipo: 'entrada',
            material_id,
            quantidade,
            fornecedor,
            observacao,
            data_movimentacao,
          });
          closeModal();
          showToast('Entrada registrada e estoque atualizado!', 'success');
          await refreshDataAndRender(true);
        } catch (err) {
          feedback.className = 'form-feedback form-feedback--error';
          feedback.textContent = err.message || 'Erro ao registrar entrada.';
          submit.disabled = false;
          submit.textContent = 'Confirmar Entrada';
        }
      });
    },
  });
}

function openSaidaMultiplaModal(availableMateriais, activeFuncionarios, preselectedMaterialId = '') {
  const materialById = new Map(availableMateriais.map((m) => [m.id, m]));
  let rowSeq = 0;

  const buildMaterialOptions = (selectedId = '') => `
    <option value="">Selecione o material...</option>
    ${availableMateriais
      .map(
        (m) => `
      <option value="${escapeHtml(m.id)}" ${selectedId === m.id ? 'selected' : ''}>
        ${escapeHtml(m.codigo ? `[${m.codigo}] ` : '')}${escapeHtml(
          m.nome
        )} — Saldo: ${escapeHtml(formatNumber(m.quantidade_atual))} ${escapeHtml(
          m.unidade || 'un'
        )}
      </option>
    `
      )
      .join('')}
  `;

  openModal({
    title: 'Registrar Saída de Materiais',
    subtitle: 'Adicione um ou mais materiais retirados pelo mesmo funcionário.',
    size: 'lg',
    bodyHtml: `
      <form id="saida-form" class="form-stack">
        <div class="form-row">
          <div class="field">
            <label for="saida-funcionario" class="field__label">Funcionário responsável *</label>
            <select id="saida-funcionario" class="input" required>
              <option value="">Selecione quem retirou...</option>
              ${activeFuncionarios
                .map(
                  (f) => `
                <option value="${escapeHtml(f.id)}">
                  ${escapeHtml(f.nome)}${f.cargo ? ` (${escapeHtml(f.cargo)})` : ''}
                </option>
              `
                )
                .join('')}
            </select>
          </div>

          <div class="field">
            <label for="saida-data" class="field__label">Data / Hora</label>
            <input
              type="datetime-local"
              id="saida-data"
              class="input"
              value="${toLocalDateTimeInput()}"
              required
            />
          </div>
        </div>

        <div class="saida-items">
          <div class="saida-items__head">
            <span class="field__label">Itens da Saída *</span>
            <span class="saida-items__count" id="saida-items-count">1 item</span>
          </div>

          ${
            availableMateriais.length === 0
              ? '<div class="form-feedback form-feedback--error">Todos os materiais estão com saldo zerado. Registre uma entrada em Estoque primeiro.</div>'
              : `
            <div class="saida-items__list" id="saida-items-list"></div>
            <button type="button" class="btn btn--secondary btn--add-item" id="btn-add-saida-item">
              <span class="btn__icon">${ICONS.plus}</span>
              <span>Adicionar outro item</span>
            </button>
          `
          }
        </div>

        <div class="field">
          <label for="saida-obs" class="field__label">Destino / Obra / Observação</label>
          <textarea
            id="saida-obs"
            class="input textarea"
            rows="2"
            placeholder="Ex: Manutenção linha 2, kit EPI para obra..."
          ></textarea>
        </div>

        <div id="saida-feedback" class="form-feedback"></div>

        <div class="modal__footer">
          <button type="button" class="btn btn--secondary" id="saida-cancel">Cancelar</button>
          <button
            type="submit"
            class="btn btn--primary"
            id="saida-submit"
            ${availableMateriais.length === 0 ? 'disabled' : ''}
          >
            Confirmar Saída
          </button>
        </div>
      </form>
    `,
    onMount(modal) {
      modal.querySelector('#saida-cancel').addEventListener('click', () => closeModal());
      const listEl = modal.querySelector('#saida-items-list');
      const countEl = modal.querySelector('#saida-items-count');
      const addBtn = modal.querySelector('#btn-add-saida-item');
      const submitBtn = modal.querySelector('#saida-submit');
      const feedback = modal.querySelector('#saida-feedback');

      if (!listEl) return;

      const updateSummaryAndValidation = () => {
        const rows = Array.from(listEl.querySelectorAll('.saida-item-row'));
        const totalRows = rows.length;

        if (countEl) {
          countEl.textContent = totalRows === 1 ? '1 item' : `${totalRows} itens`;
        }
        if (submitBtn && !submitBtn.dataset.submitting) {
          submitBtn.textContent =
            totalRows === 1 ? 'Confirmar Saída' : `Confirmar Saída (${totalRows} itens)`;
        }

        // Calcula total solicitado por material para alertar se exceder o saldo
        const totals = new Map();
        rows.forEach((row) => {
          const matId = row.querySelector('.saida-item-material').value;
          const qty = Number(row.querySelector('.saida-item-qty').value);
          if (matId && Number.isFinite(qty) && qty > 0) {
            totals.set(matId, (totals.get(matId) || 0) + qty);
          }
        });

        rows.forEach((row, index) => {
          const badge = row.querySelector('.saida-item-row__index');
          if (badge) badge.textContent = `#${index + 1}`;

          const removeBtn = row.querySelector('.saida-item-row__remove');
          if (removeBtn) {
            removeBtn.disabled = totalRows <= 1;
          }

          const matId = row.querySelector('.saida-item-material').value;
          const hint = row.querySelector('.saida-item-row__hint');
          const mat = materialById.get(matId);
          if (!mat) {
            hint.textContent = '';
            hint.className = 'saida-item-row__hint';
            return;
          }

          const totalRequested = totals.get(matId) || 0;
          const available = Number(mat.quantidade_atual) || 0;
          if (totalRequested > available) {
            hint.textContent = `Excede o estoque! Total solicitado: ${formatNumber(
              totalRequested
            )} ${mat.unidade} (disponível: ${formatNumber(available)} ${mat.unidade})`;
            hint.className = 'saida-item-row__hint saida-item-row__hint--error';
          } else {
            hint.textContent = `Disponível: ${formatNumber(available)} ${mat.unidade}`;
            hint.className = 'saida-item-row__hint';
          }
        });
      };

      const addItemRow = (selectedMatId = '', focusSelect = false) => {
        rowSeq += 1;
        const row = document.createElement('div');
        row.className = 'saida-item-row';
        row.dataset.rowId = String(rowSeq);
        row.innerHTML = `
          <div class="saida-item-row__controls">
            <span class="saida-item-row__index mono">#1</span>
            <select
              class="input saida-item-material"
              aria-label="Material do item"
              required
            >
              ${buildMaterialOptions(selectedMatId)}
            </select>
            <input
              type="number"
              class="input mono saida-item-qty"
              step="any"
              min="0.01"
              placeholder="Qtd."
              aria-label="Quantidade do item"
              required
            />
            <button
              type="button"
              class="icon-btn icon-btn--danger saida-item-row__remove"
              title="Remover item"
              aria-label="Remover item"
            >
              ${ICONS.close}
            </button>
          </div>
          <div class="saida-item-row__hint"></div>
        `;

        row.querySelector('.saida-item-material').addEventListener('change', updateSummaryAndValidation);
        row.querySelector('.saida-item-qty').addEventListener('input', updateSummaryAndValidation);
        row.querySelector('.saida-item-row__remove').addEventListener('click', () => {
          if (listEl.querySelectorAll('.saida-item-row').length <= 1) return;
          row.remove();
          updateSummaryAndValidation();
        });

        listEl.appendChild(row);
        updateSummaryAndValidation();

        if (focusSelect) {
          row.querySelector('.saida-item-material').focus();
        }
      };

      // Primeira linha inicial (já seleciona o material caso aberto pelo botão rápido da tabela)
      addItemRow(preselectedMaterialId, false);

      if (addBtn) {
        addBtn.addEventListener('click', () => addItemRow('', true));
      }

      const form = modal.querySelector('#saida-form');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        feedback.className = 'form-feedback';
        feedback.textContent = '';

        const funcionario_id = modal.querySelector('#saida-funcionario').value;
        const data_movimentacao = modal.querySelector('#saida-data').value;
        const observacao = modal.querySelector('#saida-obs').value;

        const rows = Array.from(listEl.querySelectorAll('.saida-item-row'));
        const itens = rows.map((row) => ({
          material_id: row.querySelector('.saida-item-material').value,
          quantidade: Number(row.querySelector('.saida-item-qty').value),
        }));

        if (!funcionario_id) {
          feedback.className = 'form-feedback form-feedback--error';
          feedback.textContent = 'Selecione o funcionário responsável pela retirada.';
          return;
        }

        // Validação local de todos os itens antes de enviar
        const totals = new Map();
        for (let i = 0; i < itens.length; i += 1) {
          const item = itens[i];
          if (!item.material_id) {
            feedback.className = 'form-feedback form-feedback--error';
            feedback.textContent = `Selecione o material no item #${i + 1}.`;
            return;
          }
          if (!Number.isFinite(item.quantidade) || item.quantidade <= 0) {
            feedback.className = 'form-feedback form-feedback--error';
            feedback.textContent = `Informe uma quantidade válida no item #${i + 1}.`;
            return;
          }
          totals.set(item.material_id, (totals.get(item.material_id) || 0) + item.quantidade);
        }

        for (const [matId, totalQty] of totals.entries()) {
          const mat = materialById.get(matId);
          if (mat && totalQty > Number(mat.quantidade_atual)) {
            feedback.className = 'form-feedback form-feedback--error';
            feedback.textContent = `Estoque insuficiente para "${mat.nome}". Solicitado: ${formatNumber(
              totalQty
            )} ${mat.unidade}, disponível: ${formatNumber(mat.quantidade_atual)} ${mat.unidade}.`;
            return;
          }
        }

        submitBtn.disabled = true;
        submitBtn.dataset.submitting = '1';
        submitBtn.textContent = 'Salvando...';

        try {
          await registrarSaidaMultipla({
            funcionario_id,
            itens,
            observacao,
            data_movimentacao,
          });
          closeModal();
          showToast(
            itens.length === 1
              ? 'Saída registrada e estoque atualizado!'
              : `Saída registrada (${itens.length} itens) e estoque atualizado!`,
            'success'
          );
          await refreshDataAndRender(true);
        } catch (err) {
          feedback.className = 'form-feedback form-feedback--error';
          feedback.textContent = err.message || 'Erro ao registrar saída.';
          submitBtn.disabled = false;
          delete submitBtn.dataset.submitting;
          updateSummaryAndValidation();
        }
      });
    },
  });
}

function openMaterialModal(existing = null) {
  const isEdit = Boolean(existing);
  const unidades = ['un', 'par', 'cx', 'kg', 'g', 'm', 'cm', 'L', 'mL', 'rl', 'pct', 'jg'];

  openModal({
    title: isEdit ? 'Editar Material' : 'Novo Material',
    subtitle: isEdit
      ? 'Altere os dados cadastrais do item. Para mudar o saldo, use Entrada ou Saída.'
      : 'Cadastre um novo item no catálogo do almoxarifado.',
    bodyHtml: `
      <form id="mat-form" class="form-stack">
        <div class="form-row">
          <div class="field">
            <label for="mat-codigo" class="field__label">Código / SKU</label>
            <input
              type="text"
              id="mat-codigo"
              class="input mono"
              placeholder="Ex: EPI-001"
              value="${escapeHtml(existing ? existing.codigo || '' : '')}"
            />
          </div>
          <div class="field">
            <label for="mat-categoria" class="field__label">Categoria</label>
            <input
              type="text"
              id="mat-categoria"
              class="input"
              placeholder="Ex: EPI, Ferramentas, Elétrica"
              value="${escapeHtml(existing ? existing.categoria || 'Geral' : '')}"
            />
          </div>
        </div>

        <div class="field">
          <label for="mat-nome" class="field__label">Nome do Material *</label>
          <input
            type="text"
            id="mat-nome"
            class="input"
            placeholder="Ex: Luva Pigmentada de Algodão"
            value="${escapeHtml(existing ? existing.nome : '')}"
            required
          />
        </div>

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
              <label class="field__label">Saldo Atual</label>
              <input
                type="text"
                class="input mono"
                value="${escapeHtml(formatNumber(existing.quantidade_atual))} ${escapeHtml(
                  existing.unidade || 'un'
                )}"
                disabled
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
          <textarea id="mat-obs" class="input textarea" rows="2" placeholder="Detalhes técnicos, CA, marca preferencial...">${escapeHtml(
            existing ? existing.observacao || '' : ''
          )}</textarea>
        </div>

        <div id="mat-feedback" class="form-feedback"></div>

        <div class="modal__footer">
          <button type="button" class="btn btn--secondary" id="mat-cancel">Cancelar</button>
          <button type="submit" class="btn btn--primary" id="mat-submit">
            ${isEdit ? 'Salvar Alterações' : 'Cadastrar Material'}
          </button>
        </div>
      </form>
    `,
    onMount(modal) {
      modal.querySelector('#mat-cancel').addEventListener('click', closeModal);
      modal.querySelector('#mat-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const feedback = modal.querySelector('#mat-feedback');
        const submit = modal.querySelector('#mat-submit');
        feedback.className = 'form-feedback';
        feedback.textContent = '';

        submit.disabled = true;
        submit.textContent = 'Salvando...';

        try {
          const inicialEl = modal.querySelector('#mat-inicial');
          await saveMaterial(
            {
              codigo: modal.querySelector('#mat-codigo').value,
              categoria: modal.querySelector('#mat-categoria').value || 'Geral',
              nome: modal.querySelector('#mat-nome').value,
              unidade: modal.querySelector('#mat-unidade').value,
              estoque_minimo: modal.querySelector('#mat-minimo').value,
              estoque_inicial: inicialEl ? inicialEl.value : 0,
              localizacao: modal.querySelector('#mat-localizacao').value,
              observacao: modal.querySelector('#mat-obs').value,
            },
            existing ? existing.id : null
          );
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

function openFuncionarioModal(existing = null) {
  const isEdit = Boolean(existing);

  openModal({
    title: isEdit ? 'Editar Funcionário' : 'Novo Funcionário',
    subtitle: 'Funcionários ativos aparecem disponíveis na seleção ao registrar uma Saída.',
    bodyHtml: `
      <form id="func-form" class="form-stack">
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

        <div id="func-feedback" class="form-feedback"></div>

        <div class="modal__footer">
          <button type="button" class="btn btn--secondary" id="func-cancel">Cancelar</button>
          <button type="submit" class="btn btn--primary" id="func-submit">
            ${isEdit ? 'Salvar Alterações' : 'Cadastrar Funcionário'}
          </button>
        </div>
      </form>
    `,
    onMount(modal) {
      modal.querySelector('#func-cancel').addEventListener('click', closeModal);
      modal.querySelector('#func-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const feedback = modal.querySelector('#func-feedback');
        const submit = modal.querySelector('#func-submit');
        feedback.className = 'form-feedback';
        feedback.textContent = '';

        submit.disabled = true;
        submit.textContent = 'Salvando...';

        try {
          await saveFuncionario(
            {
              nome: modal.querySelector('#func-nome').value,
              matricula: modal.querySelector('#func-matricula').value,
              cargo: modal.querySelector('#func-cargo').value || 'Operacional',
              setor: modal.querySelector('#func-setor').value,
              ativo: existing ? existing.ativo : true,
            },
            existing ? existing.id : null
          );
          closeModal();
          showToast(
            isEdit ? 'Funcionário atualizado!' : 'Funcionário cadastrado com sucesso!',
            'success'
          );
          await refreshDataAndRender(true);
        } catch (err) {
          feedback.className = 'form-feedback form-feedback--error';
          feedback.textContent = err.message || 'Erro ao salvar funcionário.';
          submit.disabled = false;
          submit.textContent = isEdit ? 'Salvar Alterações' : 'Cadastrar Funcionário';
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
