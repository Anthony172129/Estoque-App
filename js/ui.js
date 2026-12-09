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

export function formatNumber(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: Number.isInteger(num) ? 0 : 2,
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

export function renderStockStatusBadge(material) {
  const qty = Number(material.quantidade_atual) || 0;
  const min = Number(material.estoque_minimo) || 0;
  if (qty <= 0) {
    return `<span class="status-pill status-pill--danger">Zerado</span>`;
  }
  if (min > 0 && qty <= min) {
    return `<span class="status-pill status-pill--warning">Estoque baixo</span>`;
  }
  return `<span class="status-pill status-pill--ok">Normal</span>`;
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

  overlay.classList.remove('modal-overlay--closing', 'modal-overlay--visible');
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

  activeModalCleanup = () => {
    document.removeEventListener('keydown', handleKeydown);
    overlay.removeEventListener('click', handleOverlayClick);
  };

  if (typeof onMount === 'function') {
    onMount(overlay.querySelector('.modal'));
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
      'modal-overlay--closing'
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
