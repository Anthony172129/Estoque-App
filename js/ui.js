/**
 * Utilitários de UI: sanitização HTML, formatação pt-BR, toasts e modais.
 */

import { ICONS } from './icons.js';
import { getRoleInfo } from './roles.js';

export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function normalizeSearchText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function formatNumber(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: Number.isInteger(num) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatCurrency(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 'R$ 0,00';
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function toLocalDateTimeInput(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function compareByDateTimeDesc(a, b, dateField = 'data_saida') {
  const timeA = new Date((a && (a[dateField] || a.created_at)) || 0).getTime() || 0;
  const timeB = new Date((b && (b[dateField] || b.created_at)) || 0).getTime() || 0;
  if (timeB !== timeA) return timeB - timeA;

  const createdA = new Date((a && a.created_at) || 0).getTime() || 0;
  const createdB = new Date((b && b.created_at) || 0).getTime() || 0;
  if (createdB !== createdA) return createdB - createdA;

  const numA = Number((a && (a.numero !== undefined ? a.numero : a.nota_numero)) || 0);
  const numB = Number((b && (b.numero !== undefined ? b.numero : b.nota_numero)) || 0);
  return numB - numA;
}

export function getInitials(name) {
  if (!name) return '?';
  const cleaned = String(name).replace(/\([^)]*\)/g, ' ');
  const parts = cleaned
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function renderRoleBadge(roleId, { short = false } = {}) {
  const info = getRoleInfo(roleId);
  const label = short ? info.shortLabel : info.label;
  return `<span class="role-badge ${info.badgeClass}" title="${escapeHtml(
    info.description
  )}">${escapeHtml(label)}</span>`;
}

export function renderStockStatusBadge(materialOrQty, maybeMin) {
  let qty = 0;
  let min = 0;
  if (materialOrQty && typeof materialOrQty === 'object') {
    qty = Number(materialOrQty.quantidade_atual) || 0;
    min =
      Number(
        materialOrQty.estoque_minimo !== undefined
          ? materialOrQty.estoque_minimo
          : materialOrQty.quantidade_minima
      ) || 0;
  } else {
    qty = Number(materialOrQty) || 0;
    min = Number(maybeMin) || 0;
  }
  if (qty <= 0) {
    return `<span class="status-pill status-pill--danger">Zerado</span>`;
  }
  if (min > 0 && qty <= min) {
    return `<span class="status-pill status-pill--warning">Estoque baixo</span>`;
  }
  return `<span class="status-pill status-pill--ok">Normal</span>`;
}

export function renderMarcaInline(marca) {
  const clean = marca ? String(marca).trim() : '';
  if (!clean) return '';
  return `<span class="marca-inline" title="Marca: ${escapeHtml(clean)}">${escapeHtml(
    clean
  )}</span>`;
}

export function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast--${type}`;
  toast.setAttribute('role', 'status');
  toast.innerHTML = `
    <span class="toast__dot"></span>
    <span class="toast__msg">${escapeHtml(message)}</span>
  `;

  container.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add('toast--visible'));

  setTimeout(() => {
    toast.classList.remove('toast--visible');
    setTimeout(() => toast.remove(), 260);
  }, 3800);
}

let activeModalCleanup = null;
let modalCloseTimer = null;

export function isModalOpen() {
  const overlay = document.getElementById('modal-overlay');
  return Boolean(
    overlay &&
      overlay.classList.contains('modal-overlay--open') &&
      !overlay.classList.contains('modal-overlay--closing')
  );
}

function bindEnterNextField(modalEl) {
  if (!modalEl) return;
  modalEl.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const target = e.target;
    if (!target || typeof target.closest !== 'function') return;
    if (
      target.dataset.customEnter === '1' ||
      target.closest('[data-custom-enter-zone="1"]')
    ) {
      return;
    }
    const form = target.closest('form');
    if (!form) return;

    const tag = target.tagName;
    const type = (target.type || '').toLowerCase();

    // Em textarea, Shift+Enter quebra linha normalmente; Enter simples vai ao próximo campo
    if (tag === 'TEXTAREA' && e.shiftKey) return;

    // Permite confirmar normalmente quando o foco já está em um botão
    if (tag === 'BUTTON' || type === 'submit' || type === 'button' || type === 'file') {
      return;
    }

    if (tag !== 'INPUT' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
      return;
    }

    e.preventDefault();

    const selector =
      'input:not([type="hidden"]):not([type="file"]):not([type="submit"]):not([type="button"]):not([disabled]), select:not([disabled]), textarea:not([disabled])';
    const fields = Array.from(form.querySelectorAll(selector)).filter((el) => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });

    const idx = fields.indexOf(target);
    if (idx !== -1 && idx + 1 < fields.length) {
      const next = fields[idx + 1];
      next.focus();
      if (
        next.tagName === 'INPUT' &&
        typeof next.select === 'function' &&
        ['text', 'number', 'search', 'email', 'url', 'tel'].includes(
          (next.type || 'text').toLowerCase()
        )
      ) {
        next.select();
      }
      return;
    }

    // Último campo: move foco para o botão de confirmação sem enviar acidentalmente
    const submitBtn = form.querySelector('button[type="submit"]:not([disabled])');
    if (submitBtn) {
      submitBtn.focus();
    }
  });
}

export function openModal({ title, subtitle = '', bodyHtml, size = 'md', onMount }) {
  const overlay = document.getElementById('modal-overlay');
  if (!overlay) return;

  if (modalCloseTimer) {
    clearTimeout(modalCloseTimer);
    modalCloseTimer = null;
  }
  if (activeModalCleanup) {
    activeModalCleanup();
    activeModalCleanup = null;
  }

  overlay.classList.remove(
    'modal-overlay--closing',
    'modal-overlay--visible',
    'modal-overlay--full'
  );
  if (size === 'full') {
    overlay.classList.add('modal-overlay--full');
  }
  overlay.innerHTML = `
    <div class="modal modal--${size}" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal__header">
        <div>
          <h2 id="modal-title" class="modal__title">${escapeHtml(title)}</h2>
          ${
            subtitle
              ? `<p class="modal__subtitle">${escapeHtml(subtitle)}</p>`
              : ''
          }
        </div>
        <button type="button" class="icon-btn" id="modal-close-btn" aria-label="Fechar janela">
          ${ICONS.close}
        </button>
      </div>
      <div class="modal__body">
        ${bodyHtml}
      </div>
    </div>
  `;

  overlay.classList.add('modal-overlay--open');
  document.body.classList.add('no-scroll');

  // Força reflow para disparar a transição de crescimento suavemente do estado inicial
  void overlay.offsetWidth;
  overlay.classList.add('modal-overlay--visible');

  const handleKeydown = (e) => {
    if (e.key === 'Escape') closeModal();
  };
  const handleOverlayClick = (e) => {
    if (e.target === overlay) closeModal();
  };

  document.addEventListener('keydown', handleKeydown);
  overlay.addEventListener('click', handleOverlayClick);

  const closeBtn = overlay.querySelector('#modal-close-btn');
  if (closeBtn) closeBtn.addEventListener('click', () => closeModal());

  let mountCleanup = null;
  activeModalCleanup = () => {
    document.removeEventListener('keydown', handleKeydown);
    overlay.removeEventListener('click', handleOverlayClick);
    if (typeof mountCleanup === 'function') {
      try {
        mountCleanup();
      } catch {
        // ignore cleanup errors
      }
      mountCleanup = null;
    }
  };

  const modalEl = overlay.querySelector('.modal');
  bindEnterNextField(modalEl);

  if (typeof onMount === 'function') {
    const maybeCleanup = onMount(modalEl);
    if (typeof maybeCleanup === 'function') {
      mountCleanup = maybeCleanup;
    }
  }
}

export function closeModal(immediate = false) {
  const overlay = document.getElementById('modal-overlay');
  if (!overlay) return;

  if (modalCloseTimer) {
    clearTimeout(modalCloseTimer);
    modalCloseTimer = null;
  }
  if (activeModalCleanup) {
    activeModalCleanup();
    activeModalCleanup = null;
  }

  const finalize = () => {
    overlay.classList.remove(
      'modal-overlay--open',
      'modal-overlay--visible',
      'modal-overlay--closing',
      'modal-overlay--full'
    );
    overlay.innerHTML = '';
    document.body.classList.remove('no-scroll');
    modalCloseTimer = null;
  };

  if (immediate === true || !overlay.classList.contains('modal-overlay--open')) {
    finalize();
    return;
  }

  overlay.classList.remove('modal-overlay--visible');
  overlay.classList.add('modal-overlay--closing');
  modalCloseTimer = setTimeout(finalize, 160);
}

/**
 * Permite navegar entre abas (Tabs) arrastando o dedo horizontalmente (swipe)
 * sem interferir em tabelas com rolagem horizontal ou inputs.
 */
export function bindSwipeTabs(
  element,
  { tabs, currentTab, getCurrentTab = null, onChangeTab, allowInsideModal = false }
) {
  if (!element || !Array.isArray(tabs) || tabs.length < 2) return;
  if (typeof onChangeTab !== 'function') return;

  let startX = 0;
  let startY = 0;
  let startTime = 0;
  let tracking = false;
  let scrollHost = null;
  let initialScrollLeft = 0;

  element.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1 || (!allowInsideModal && isModalOpen())) {
        tracking = false;
        return;
      }
      const target = e.target;
      if (
        target &&
        typeof target.closest === 'function' &&
        target.closest('input, select, textarea, [data-no-swipe]')
      ) {
        tracking = false;
        return;
      }

      // Verifica se o toque começou em algum container rolável horizontalmente (ex: tabela larga)
      scrollHost = null;
      let node = target;
      while (node && node !== element && node !== document.body) {
        if (node.scrollWidth > node.clientWidth + 6) {
          const style = window.getComputedStyle(node);
          if (style.overflowX === 'auto' || style.overflowX === 'scroll') {
            scrollHost = node;
            initialScrollLeft = node.scrollLeft;
            break;
          }
        }
        node = node.parentElement;
      }

      const touch = e.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      startTime = Date.now();
      tracking = true;
    },
    { passive: true }
  );

  element.addEventListener(
    'touchend',
    (e) => {
      if (!tracking || e.changedTouches.length !== 1) return;
      tracking = false;

      const touch = e.changedTouches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      const dt = Date.now() - startTime;

      // Exige gesto horizontal claro e razoavelmente rápido
      if (dt > 650 || Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.55) {
        return;
      }

      // Se uma tabela rolável realmente rolou horizontalmente neste gesto, não troca a aba
      if (scrollHost && Math.abs(scrollHost.scrollLeft - initialScrollLeft) > 8) {
        return;
      }

      const activeTab = typeof getCurrentTab === 'function' ? getCurrentTab() : currentTab;
      const currentIdx = tabs.indexOf(activeTab);
      if (currentIdx === -1) return;

      // Arrastou para a esquerda (dx < 0) -> próxima tab; para a direita (dx > 0) -> tab anterior
      const nextIdx = dx < 0 ? currentIdx + 1 : currentIdx - 1;
      if (nextIdx < 0 || nextIdx >= tabs.length) return;

      const direction = dx < 0 ? 'left' : 'right';
      onChangeTab(tabs[nextIdx], direction);
    },
    { passive: true }
  );
}

export function applyTabSlideAnimation(element, direction) {
  if (!element || !direction) return;
  const cls = direction === 'left' ? 'tab-slide-left' : 'tab-slide-right';
  element.classList.remove('tab-slide-left', 'tab-slide-right');
  void element.offsetWidth;
  element.classList.add(cls);
}

/**
 * Abre edição ao dar 2 cliques (desktop) ou 2 toques rápidos (celular) sobre o item.
 * Ignora cliques em botões de ação, links e inputs para não conflitar com outros comandos.
 */
export function bindDoubleClickEdit(element, onDoubleClick, { allowSelectors = [] } = {}) {
  if (!element || typeof onDoubleClick !== 'function') return;

  const isIgnoredTarget = (target) => {
    if (!target || typeof target.closest !== 'function') return false;
    const interactive = target.closest(
      'button, a, input, select, textarea, label, [data-no-dblclick]'
    );
    if (!interactive) return false;
    if (
      Array.isArray(allowSelectors) &&
      allowSelectors.length > 0 &&
      allowSelectors.some((sel) => interactive.matches(sel))
    ) {
      return false;
    }
    return true;
  };

  element.addEventListener('dblclick', (e) => {
    if (isIgnoredTarget(e.target)) return;
    e.preventDefault();
    onDoubleClick(e);
  });

  // Suporte a double-tap em dispositivos touch (celular/tablet)
  let lastTapTime = 0;
  let lastTapX = 0;
  let lastTapY = 0;
  element.addEventListener(
    'touchend',
    (e) => {
      if (e.changedTouches.length !== 1) return;
      if (isIgnoredTarget(e.target)) return;
      const touch = e.changedTouches[0];
      const now = Date.now();
      const dt = now - lastTapTime;
      const dist = Math.hypot(touch.clientX - lastTapX, touch.clientY - lastTapY);
      if (dt > 40 && dt < 320 && dist < 32) {
        lastTapTime = 0;
        e.preventDefault();
        onDoubleClick(e);
      } else {
        lastTapTime = now;
        lastTapX = touch.clientX;
        lastTapY = touch.clientY;
      }
    },
    { passive: false }
  );
}

/**
 * Modal de galeria para visualizar uma ou mais fotos anexadas em Entradas.
 */
export function openPhotosLightboxModal(urls, title = 'Fotos anexadas') {
  const list = Array.isArray(urls) ? urls.filter(Boolean) : [];
  if (list.length === 0) {
    showToast('Nenhuma foto anexada neste registro.', 'info');
    return;
  }

  openModal({
    title,
    subtitle: `${list.length} ${list.length === 1 ? 'foto anexada' : 'fotos anexadas'}`,
    size: 'lg',
    bodyHtml: `
      <div class="photos-lightbox-grid">
        ${list
          .map(
            (url, idx) => `
          <a href="${escapeHtml(url)}" target="_blank" rel="noopener" class="photos-lightbox-card" title="Abrir foto #${idx + 1} em tamanho original">
            <img src="${escapeHtml(url)}" alt="Foto ${idx + 1}" loading="lazy" />
            <span class="photos-lightbox-card__label mono">Foto #${idx + 1}</span>
          </a>
        `
          )
          .join('')}
      </div>
      <div class="modal__footer">
        <button type="button" class="btn btn--primary" id="photos-lb-close">Fechar</button>
      </div>
    `,
    onMount(modal) {
      modal.querySelector('#photos-lb-close').addEventListener('click', () => closeModal());
    },
  });
}

// ============================================================================
// MENU FLUTUANTE DE AÇÕES (3 PONTINHOS VERTICAIS)
// ============================================================================

let activeActionMenu = null;

export function getActiveRowActionMenu() {
  return activeActionMenu;
}

export function closeRowActionMenu() {
  if (!activeActionMenu) return;
  const current = activeActionMenu;
  activeActionMenu = null;
  if (current.anchorEl) {
    current.anchorEl.setAttribute('aria-expanded', 'false');
    current.anchorEl.classList.remove('is-menu-open');
  }
  if (current.menuEl && current.menuEl.parentNode) {
    current.menuEl.parentNode.removeChild(current.menuEl);
  }
  document.removeEventListener('mousedown', current.onOutsideClick, true);
  document.removeEventListener('keydown', current.onKeydown, true);
  window.removeEventListener('scroll', current.onScrollOrResize, true);
  window.removeEventListener('resize', current.onScrollOrResize);
  if (typeof current.onClose === 'function') {
    current.onClose();
  }
}

/**
 * Abre um menu popover flutuante ancorado ao botão de 3 pontinhos verticais.
 * Usa position: fixed em document.body para nunca ser cortado por tabelas roláveis.
 */
export function openRowActionMenu({ anchorEl, items = [], onClose = null }) {
  if (!anchorEl || !Array.isArray(items) || items.length === 0) return;

  // Se clicou no mesmo botão já aberto, apenas fecha (toggle)
  if (activeActionMenu && activeActionMenu.anchorEl === anchorEl) {
    closeRowActionMenu();
    return;
  }

  closeRowActionMenu();

  const visibleItems = items.filter((it) => it && !it.hidden);
  if (visibleItems.length === 0) return;

  const menuEl = document.createElement('div');
  menuEl.className = 'row-action-menu';
  menuEl.setAttribute('role', 'menu');
  menuEl.innerHTML = visibleItems
    .map((item, idx) => {
      if (item.divider) {
        return `<div class="row-action-menu__divider" role="separator"></div>`;
      }
      const dangerCls = item.danger ? 'row-action-menu__item--danger' : '';
      return `
        <button
          type="button"
          class="row-action-menu__item ${dangerCls}"
          role="menuitem"
          data-menu-idx="${idx}"
          ${item.disabled ? 'disabled' : ''}
        >
          <span class="row-action-menu__item-main">
            ${item.icon ? `<span class="row-action-menu__icon">${item.icon}</span>` : ''}
            <span>${escapeHtml(item.label || '')}</span>
          </span>
          ${
            item.shortcut
              ? `<kbd class="kbd-hint row-action-menu__kbd">${escapeHtml(item.shortcut)}</kbd>`
              : ''
          }
        </button>
      `;
    })
    .join('');

  document.body.appendChild(menuEl);

  // Calcula posição ancorada ao botão sem sair da tela
  const rect = anchorEl.getBoundingClientRect();
  const menuRect = menuEl.getBoundingClientRect();
  const pad = 8;

  let left = rect.right - menuRect.width;
  if (left < pad) left = Math.max(pad, rect.left);
  if (left + menuRect.width > window.innerWidth - pad) {
    left = Math.max(pad, window.innerWidth - menuRect.width - pad);
  }

  let top = rect.bottom + 6;
  if (top + menuRect.height > window.innerHeight - pad) {
    const aboveTop = rect.top - menuRect.height - 6;
    if (aboveTop >= pad) {
      top = aboveTop;
    } else {
      top = Math.max(pad, window.innerHeight - menuRect.height - pad);
    }
  }

  menuEl.style.left = `${Math.round(left)}px`;
  menuEl.style.top = `${Math.round(top)}px`;

  requestAnimationFrame(() => {
    menuEl.classList.add('row-action-menu--open');
  });

  anchorEl.setAttribute('aria-expanded', 'true');
  anchorEl.classList.add('is-menu-open');

  menuEl.querySelectorAll('[data-menu-idx]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = Number(btn.dataset.menuIdx);
      const item = visibleItems[idx];
      closeRowActionMenu();
      if (item && typeof item.onClick === 'function') {
        item.onClick();
      }
    });
  });

  const onOutsideClick = (e) => {
    if (menuEl.contains(e.target) || anchorEl.contains(e.target)) return;
    closeRowActionMenu();
  };

  const onScrollOrResize = (e) => {
    if (e && e.target && menuEl.contains(e.target)) return;
    closeRowActionMenu();
  };

  const onKeydown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeRowActionMenu();
      anchorEl.focus();
      return;
    }
    if (e.key === 'F3' || e.key === 'Delete') {
      const targetKey = e.key === 'F3' ? 'F3' : 'Del';
      const match = visibleItems.find(
        (it) => it && !it.divider && !it.disabled && it.shortcut === targetKey
      );
      if (match && typeof match.onClick === 'function') {
        e.preventDefault();
        e.stopPropagation();
        closeRowActionMenu();
        match.onClick();
      }
    }
  };

  document.addEventListener('mousedown', onOutsideClick, true);
  document.addEventListener('keydown', onKeydown, true);
  window.addEventListener('scroll', onScrollOrResize, true);
  window.addEventListener('resize', onScrollOrResize);

  activeActionMenu = {
    anchorEl,
    menuEl,
    items: visibleItems,
    onClose,
    onOutsideClick,
    onKeydown,
    onScrollOrResize,
  };
}

