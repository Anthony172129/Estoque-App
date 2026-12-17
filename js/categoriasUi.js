/**
 * Módulo compartilhado de Categorias e Subcategorias (Estoque de Materiais e SMS/EPI).
 * Lógica de ligação: Item --> Categoria --> Subcategoria.
 */

import { ICONS } from './icons.js';
import {
  saveCategoria,
  deleteCategoria,
  saveSubcategoria,
  deleteSubcategoria,
} from './dataService.js';
import {
  escapeHtml,
  normalizeSearchText,
  showToast,
  openModal,
  closeModal,
  openRowActionMenu,
} from './ui.js';

// ============================================================================
// RESOLUÇÃO E FILTRAGEM DE ITENS POR CATEGORIA / SUBCATEGORIA
// ============================================================================

export function getCategoriasByEscopo(stateOrList, escopo) {
  const target =
    escopo === 'epi' ? 'epi' : escopo === 'tubo' ? 'tubo' : 'material';
  const list = Array.isArray(stateOrList)
    ? stateOrList
    : (stateOrList && stateOrList.categorias) || [];
  return list.filter((c) => c.escopo === target);
}

export function resolveItemCategoria(item, categorias) {
  if (!item || !Array.isArray(categorias) || categorias.length === 0) return null;
  if (item.categoria_id) {
    const byId = categorias.find((c) => c.id === item.categoria_id);
    if (byId) return byId;
  }
  const textNorm = normalizeSearchText(item.categoria);
  if (textNorm) {
    const byName = categorias.find((c) => normalizeSearchText(c.nome) === textNorm);
    if (byName) return byName;
  }
  return null;
}

export function resolveItemSubcategoria(item, categorias) {
  if (!item || !Array.isArray(categorias) || categorias.length === 0) return null;
  const cat = resolveItemCategoria(item, categorias);
  if (item.subcategoria_id) {
    const searchCats = cat ? [cat] : categorias;
    for (const c of searchCats) {
      const found = (c.subcategorias || []).find((s) => s.id === item.subcategoria_id);
      if (found) return found;
    }
  }
  const subTextNorm = normalizeSearchText(item.subcategoria);
  if (subTextNorm && cat) {
    const found = (cat.subcategorias || []).find(
      (s) => normalizeSearchText(s.nome) === subTextNorm
    );
    if (found) return found;
  }
  return null;
}

export function filterItemsByCategoria(items, categorias, activeCategoriaId, activeSubcategoriaId) {
  const list = Array.isArray(items) ? items : [];
  if (!activeCategoriaId || activeCategoriaId === 'all') {
    return list;
  }
  if (activeCategoriaId === 'uncategorized') {
    return list.filter((item) => !resolveItemCategoria(item, categorias));
  }
  return list.filter((item) => {
    const cat = resolveItemCategoria(item, categorias);
    if (!cat || cat.id !== activeCategoriaId) return false;
    if (!activeSubcategoriaId) return true;
    const sub = resolveItemSubcategoria(item, categorias);
    return Boolean(sub && sub.id === activeSubcategoriaId);
  });
}

export function renderCategoriaSubcategoriaCell(item, categorias, fallbackLabel = '—') {
  const cat = resolveItemCategoria(item, categorias);
  const sub = resolveItemSubcategoria(item, categorias);
  const catName = (cat && cat.nome) || (item && item.categoria) || '';
  const subName = (sub && sub.nome) || (item && item.subcategoria) || '';

  if (!catName) {
    return `<span class="cell-secondary">${escapeHtml(fallbackLabel)}</span>`;
  }
  return `
    <div class="cat-cell">
      <span class="tag">${escapeHtml(catName)}</span>
      ${
        subName
          ? `<span class="tag tag--sub" title="Subcategoria">${escapeHtml(subName)}</span>`
          : ''
      }
    </div>
  `;
}

// ============================================================================
// SIDEBAR INTERNA DE CATEGORIAS (ESTOQUE E SMS)
// ============================================================================

export function renderCategorySidebarMarkup({
  escopo,
  categorias,
  items,
  activeCategoriaId = 'all',
  activeSubcategoriaId = null,
  expandedCategoryIds = new Set(),
  schemaReady = true,
}) {
  const allItems = Array.isArray(items) ? items : [];
  const cats = Array.isArray(categorias) ? categorias : [];

  // Contagens por categoria e subcategoria
  const countByCat = new Map();
  const countBySub = new Map();
  let uncategorizedCount = 0;

  allItems.forEach((item) => {
    const cat = resolveItemCategoria(item, cats);
    if (!cat) {
      uncategorizedCount += 1;
      return;
    }
    countByCat.set(cat.id, (countByCat.get(cat.id) || 0) + 1);
    const sub = resolveItemSubcategoria(item, cats);
    if (sub) {
      countBySub.set(sub.id, (countBySub.get(sub.id) || 0) + 1);
    }
  });

  const isAllActive = !activeCategoriaId || activeCategoriaId === 'all';
  const isUncatActive = activeCategoriaId === 'uncategorized';

  return `
    <aside class="cat-sidebar" data-cat-sidebar="${escapeHtml(escopo)}" aria-label="Categorias">
      <div class="cat-sidebar__header">
        <div class="cat-sidebar__title-wrap">
          <span class="cat-sidebar__title-icon">${ICONS.folder}</span>
          <h2 class="cat-sidebar__title">Categorias</h2>
        </div>
        <button
          type="button"
          class="icon-btn cat-sidebar__add-btn"
          data-cat-add="${escapeHtml(escopo)}"
          title="Nova categoria"
          aria-label="Nova categoria"
        >
          ${ICONS.plus}
        </button>
      </div>

      ${
        !schemaReady
          ? `
        <div class="cat-sidebar__notice">
          Execute <code>supabase/migration_categorias_subcategorias.sql</code> no Supabase para ativar o catálogo de categorias.
        </div>
      `
          : ''
      }

      <nav class="cat-sidebar__nav">
        <button
          type="button"
          class="cat-tree__item cat-tree__item--root ${isAllActive ? 'is-active' : ''}"
          data-cat-select="all"
        >
          <span class="cat-tree__label">Todos os itens</span>
          <span class="count-pill">${allItems.length}</span>
        </button>

        ${
          cats.length === 0
            ? `
          <div class="cat-sidebar__empty">
            Nenhuma categoria cadastrada.
          </div>
        `
            : `
          <ul class="cat-tree">
            ${cats
              .map((cat) => {
                const subs = cat.subcategorias || [];
                const hasSubs = subs.length > 0;
                const isCatSelected =
                  activeCategoriaId === cat.id && !activeSubcategoriaId;
                const hasSelectedSub =
                  activeCategoriaId === cat.id && Boolean(activeSubcategoriaId);
                const isExpanded =
                  hasSelectedSub ||
                  expandedCategoryIds.has(cat.id);
                const catCount = countByCat.get(cat.id) || 0;

                return `
                  <li class="cat-tree__node ${isExpanded ? 'is-expanded' : ''}" data-cat-node="${escapeHtml(cat.id)}">
                    <div class="cat-tree__row ${isCatSelected ? 'is-active' : ''} ${
                  hasSelectedSub ? 'is-parent-active' : ''
                }">
                      <button
                        type="button"
                        class="cat-tree__chevron ${hasSubs ? '' : 'is-placeholder'}"
                        data-cat-toggle="${escapeHtml(cat.id)}"
                        aria-label="${isExpanded ? 'Recolher subcategorias' : 'Expandir subcategorias'}"
                        aria-expanded="${isExpanded ? 'true' : 'false'}"
                        ${hasSubs ? '' : 'tabindex="-1"'}
                      >
                        ${hasSubs ? ICONS.chevronRight : ''}
                      </button>
                      <button
                        type="button"
                        class="cat-tree__btn"
                        data-cat-select="${escapeHtml(cat.id)}"
                        title="${escapeHtml(cat.nome)}"
                      >
                        <span class="cat-tree__name">${escapeHtml(cat.nome)}</span>
                        <span class="count-pill">${catCount}</span>
                      </button>
                      <button
                        type="button"
                        class="cat-tree__more"
                        data-cat-menu="${escapeHtml(cat.id)}"
                        aria-label="Opções da categoria ${escapeHtml(cat.nome)}"
                        title="Configurações da categoria"
                      >
                        ${ICONS.moreVertical}
                      </button>
                    </div>

                    ${
                      hasSubs && isExpanded
                        ? `
                      <ul class="cat-tree__subs">
                        ${subs
                          .map((sub) => {
                            const isSubActive =
                              activeCategoriaId === cat.id &&
                              activeSubcategoriaId === sub.id;
                            const subCount = countBySub.get(sub.id) || 0;
                            return `
                              <li class="cat-tree__sub-row ${isSubActive ? 'is-active' : ''}">
                                <button
                                  type="button"
                                  class="cat-tree__sub-btn"
                                  data-sub-select="${escapeHtml(sub.id)}"
                                  data-sub-parent="${escapeHtml(cat.id)}"
                                  title="${escapeHtml(sub.nome)}"
                                >
                                  <span class="cat-tree__sub-dot"></span>
                                  <span class="cat-tree__name">${escapeHtml(sub.nome)}</span>
                                  <span class="count-pill">${subCount}</span>
                                </button>
                                <button
                                  type="button"
                                  class="cat-tree__more"
                                  data-sub-menu="${escapeHtml(sub.id)}"
                                  data-sub-parent="${escapeHtml(cat.id)}"
                                  aria-label="Opções da subcategoria ${escapeHtml(sub.nome)}"
                                  title="Configurações da subcategoria"
                                >
                                  ${ICONS.moreVertical}
                                </button>
                              </li>
                            `;
                          })
                          .join('')}
                      </ul>
                    `
                        : ''
                    }
                  </li>
                `;
              })
              .join('')}
          </ul>
        `
        }

        ${
          uncategorizedCount > 0
            ? `
          <button
            type="button"
            class="cat-tree__item cat-tree__item--muted ${isUncatActive ? 'is-active' : ''}"
            data-cat-select="uncategorized"
          >
            <span class="cat-tree__label">Sem categoria</span>
            <span class="count-pill">${uncategorizedCount}</span>
          </button>
        `
            : ''
        }
      </nav>

      <div class="cat-sidebar__footer">
        <button
          type="button"
          class="cat-sidebar__link-btn"
          data-cat-add="${escapeHtml(escopo)}"
        >
          <span class="btn__icon">${ICONS.plus}</span>
          <span>Nova categoria</span>
        </button>
      </div>
    </aside>
  `;
}

export function bindCategorySidebarEvents(
  container,
  {
    escopo,
    state,
    expandedCategoryIds,
    onFilterChange,
    onRerender,
    onRefresh,
  }
) {
  const sidebar = container.querySelector(`[data-cat-sidebar="${escopo}"]`);
  if (!sidebar) return;

  const categorias = getCategoriasByEscopo(state, escopo);

  sidebar.querySelectorAll('[data-cat-add]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openCategoriaModal({
        escopo,
        existing: null,
        state,
        onRefresh,
      });
    });
  });

  sidebar.querySelectorAll('[data-cat-toggle]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const catId = btn.dataset.catToggle;
      if (!catId) return;
      if (expandedCategoryIds.has(catId)) {
        expandedCategoryIds.delete(catId);
      } else {
        expandedCategoryIds.add(catId);
      }
      if (typeof onRerender === 'function') onRerender();
    });
  });

  sidebar.querySelectorAll('[data-cat-select]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const catId = btn.dataset.catSelect;
      if (catId && catId !== 'all' && catId !== 'uncategorized') {
        // Ao clicar em uma categoria com subcategorias, expande automaticamente para facilitar a visualização
        const catObj = categorias.find((c) => c.id === catId);
        if (catObj && (catObj.subcategorias || []).length > 0) {
          expandedCategoryIds.add(catId);
        }
      }
      if (typeof onFilterChange === 'function') {
        onFilterChange(catId || 'all', null);
      }
    });
  });

  sidebar.querySelectorAll('[data-sub-select]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const subId = btn.dataset.subSelect;
      const parentId = btn.dataset.subParent;
      if (parentId) expandedCategoryIds.add(parentId);
      if (typeof onFilterChange === 'function') {
        onFilterChange(parentId || 'all', subId || null);
      }
    });
  });

  sidebar.querySelectorAll('[data-cat-menu]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const cat = categorias.find((c) => c.id === btn.dataset.catMenu);
      if (!cat) return;
      openRowActionMenu({
        anchorEl: btn,
        items: [
          {
            label: 'Nova subcategoria',
            icon: ICONS.plus,
            onClick: () =>
              openSubcategoriaModal({
                escopo,
                categoria: cat,
                existing: null,
                onRefresh: async () => {
                  expandedCategoryIds.add(cat.id);
                  await onRefresh(true);
                },
              }),
          },
          {
            label: 'Editar categoria',
            icon: ICONS.edit,
            shortcut: 'F3',
            onClick: () =>
              openCategoriaModal({
                escopo,
                existing: cat,
                state,
                onRefresh,
              }),
          },
          { divider: true },
          {
            label: 'Excluir categoria',
            icon: ICONS.trash,
            shortcut: 'Del',
            danger: true,
            onClick: () =>
              confirmDeleteCategoria({
                escopo,
                categoria: cat,
                onAfterDelete: async () => {
                  if (typeof onFilterChange === 'function') {
                    onFilterChange('all', null, true);
                  }
                  await onRefresh(true);
                },
              }),
          },
        ],
      });
    });
  });

  sidebar.querySelectorAll('[data-sub-menu]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const parentCat = categorias.find((c) => c.id === btn.dataset.subParent);
      if (!parentCat) return;
      const sub = (parentCat.subcategorias || []).find(
        (s) => s.id === btn.dataset.subMenu
      );
      if (!sub) return;
      openRowActionMenu({
        anchorEl: btn,
        items: [
          {
            label: 'Editar subcategoria',
            icon: ICONS.edit,
            shortcut: 'F3',
            onClick: () =>
              openSubcategoriaModal({
                escopo,
                categoria: parentCat,
                existing: sub,
                onRefresh,
              }),
          },
          { divider: true },
          {
            label: 'Excluir subcategoria',
            icon: ICONS.trash,
            shortcut: 'Del',
            danger: true,
            onClick: () =>
              confirmDeleteSubcategoria({
                escopo,
                categoria: parentCat,
                subcategoria: sub,
                onAfterDelete: async () => {
                  if (typeof onFilterChange === 'function') {
                    onFilterChange(parentCat.id, null, true);
                  }
                  await onRefresh(true);
                },
              }),
          },
        ],
      });
    });
  });
}

// ============================================================================
// FORMULÁRIO DE CATEGORIA (COM SUBCATEGORIAS NO FINAL EM ESTILO LINK)
// ============================================================================

export function openCategoriaModal({
  escopo = 'material',
  existing = null,
  state,
  onRefresh,
  onSaved = null,
}) {
  const isEdit = Boolean(existing);
  const escopoLabel =
    escopo === 'epi'
      ? 'SMS (EPIs)'
      : escopo === 'tubo'
      ? 'Estoque (Tubos)'
      : 'Estoque (Materiais)';

  // Lista local de subcategorias (para edição ao vivo ou pré-cadastro ao criar categoria nova)
  let subList = isEdit
    ? (existing.subcategorias || []).map((s) => ({
        id: s.id,
        nome: s.nome,
        persisted: true,
      }))
    : [];

  let subEditorOpen = false;
  let editingSubIdx = -1;

  openModal({
    title: isEdit ? 'Editar Categoria' : 'Nova Categoria',
    subtitle: `Catálogo de categorias — ${escopoLabel}`,
    size: 'md',
    bodyHtml: `
      <form id="cat-form" class="form-stack">
        <div class="field">
          <label for="cat-nome" class="field__label">Nome da Categoria *</label>
          <input
            type="text"
            id="cat-nome"
            class="input"
            placeholder="${
              escopo === 'epi'
                ? 'Ex: Proteção Auditiva, Calçados, Luvas...'
                : escopo === 'tubo'
                ? 'Ex: PVC, Ferro Fundido, Conexões, Vedações...'
                : 'Ex: Ferramentas, Elétrica, Hidráulica...'
            }"
            value="${escapeHtml(existing ? existing.nome : '')}"
            required
          />
        </div>

        <div class="cat-sub-section" id="cat-sub-section">
          <div class="cat-sub-section__head">
            <span class="field__label">Subcategorias</span>
            <span class="count-pill" id="cat-sub-count">${subList.length}</span>
          </div>
          <div id="cat-sub-list" class="cat-sub-list"></div>

          <div id="cat-sub-inline" class="cat-sub-inline" hidden data-custom-enter-zone="1">
            <div class="field">
              <label for="cat-sub-nome-input" class="field__label" id="cat-sub-inline-label">
                Nome da Subcategoria *
              </label>
              <div class="cat-sub-inline__row">
                <input
                  type="text"
                  id="cat-sub-nome-input"
                  class="input"
                  placeholder="Digite o nome da subcategoria..."
                  data-custom-enter="1"
                />
                <button type="button" class="btn btn--primary btn--sm" id="cat-sub-save-btn">
                  Salvar
                </button>
                <button type="button" class="btn btn--ghost btn--sm" id="cat-sub-cancel-btn">
                  Cancelar
                </button>
              </div>
            </div>
            <div id="cat-sub-feedback" class="form-feedback"></div>
          </div>

          <div class="cat-sub-link-wrap">
            <button type="button" class="btn-link" id="cat-open-sub-link">
              <span class="btn__icon">${ICONS.plus}</span>
              <span>Subcategorias — Adicionar subcategoria</span>
            </button>
          </div>
        </div>

        <div id="cat-form-feedback" class="form-feedback"></div>

        <div class="modal__footer">
          <button type="button" class="btn btn--secondary" id="cat-cancel">Cancelar</button>
          <button type="submit" class="btn btn--primary" id="cat-submit">
            ${isEdit ? 'Salvar Categoria' : 'Cadastrar Categoria'}
          </button>
        </div>
      </form>
    `,
    onMount(modal) {
      const form = modal.querySelector('#cat-form');
      const nomeInput = modal.querySelector('#cat-nome');
      const listEl = modal.querySelector('#cat-sub-list');
      const countEl = modal.querySelector('#cat-sub-count');
      const inlineBox = modal.querySelector('#cat-sub-inline');
      const inlineLabel = modal.querySelector('#cat-sub-inline-label');
      const inlineInput = modal.querySelector('#cat-sub-nome-input');
      const inlineSaveBtn = modal.querySelector('#cat-sub-save-btn');
      const inlineCancelBtn = modal.querySelector('#cat-sub-cancel-btn');
      const inlineFeedback = modal.querySelector('#cat-sub-feedback');
      const openSubLink = modal.querySelector('#cat-open-sub-link');
      const feedback = modal.querySelector('#cat-form-feedback');

      let mutatedSubs = false;

      const renderSubList = () => {
        countEl.textContent = String(subList.length);
        if (subList.length === 0) {
          listEl.innerHTML = `<p class="cat-sub-list__empty">Nenhuma subcategoria vinculada a esta categoria.</p>`;
          return;
        }
        listEl.innerHTML = subList
          .map(
            (sub, idx) => `
          <div class="cat-sub-chip-row">
            <span class="cat-sub-chip-row__name">
              <span class="cat-tree__sub-dot"></span>
              <span>${escapeHtml(sub.nome)}</span>
            </span>
            <div class="cat-sub-chip-row__actions">
              <button
                type="button"
                class="icon-btn icon-btn--xs"
                data-inline-sub-edit="${idx}"
                title="Editar subcategoria"
                aria-label="Editar subcategoria"
              >
                ${ICONS.edit}
              </button>
              <button
                type="button"
                class="icon-btn icon-btn--xs icon-btn--danger"
                data-inline-sub-del="${idx}"
                title="Remover subcategoria"
                aria-label="Remover subcategoria"
              >
                ${ICONS.trash}
              </button>
            </div>
          </div>
        `
          )
          .join('');

        listEl.querySelectorAll('[data-inline-sub-edit]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const idx = Number(btn.dataset.inlineSubEdit);
            const item = subList[idx];
            if (!item) return;
            openInlineSubEditor(idx, item.nome);
          });
        });

        listEl.querySelectorAll('[data-inline-sub-del]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const idx = Number(btn.dataset.inlineSubDel);
            const item = subList[idx];
            if (!item) return;

            if (item.persisted && item.id) {
              btn.disabled = true;
              try {
                await deleteSubcategoria(item.id, escopo);
                subList.splice(idx, 1);
                mutatedSubs = true;
                showToast(`Subcategoria "${item.nome}" removida.`, 'success');
                renderSubList();
              } catch (err) {
                inlineFeedback.className = 'form-feedback form-feedback--error';
                inlineFeedback.textContent =
                  err.message || 'Erro ao remover subcategoria.';
                btn.disabled = false;
              }
            } else {
              subList.splice(idx, 1);
              renderSubList();
            }
          });
        });
      };

      const openInlineSubEditor = (idx = -1, initialValue = '') => {
        subEditorOpen = true;
        editingSubIdx = idx;
        inlineFeedback.className = 'form-feedback';
        inlineFeedback.textContent = '';
        inlineLabel.textContent =
          idx >= 0 ? 'Editar Nome da Subcategoria *' : 'Nome da Subcategoria *';
        inlineSaveBtn.textContent = idx >= 0 ? 'Atualizar' : 'Adicionar';
        inlineInput.value = initialValue;
        inlineBox.hidden = false;
        setTimeout(() => {
          inlineInput.focus();
          inlineInput.select();
        }, 30);
      };

      const closeInlineSubEditor = () => {
        subEditorOpen = false;
        editingSubIdx = -1;
        inlineBox.hidden = true;
        inlineInput.value = '';
        inlineFeedback.className = 'form-feedback';
        inlineFeedback.textContent = '';
      };

      const commitInlineSub = async () => {
        const cleanNome = inlineInput.value.trim();
        inlineFeedback.className = 'form-feedback';
        inlineFeedback.textContent = '';
        if (!cleanNome) {
          inlineFeedback.className = 'form-feedback form-feedback--error';
          inlineFeedback.textContent = 'Informe o nome da subcategoria.';
          inlineInput.focus();
          return;
        }

        const dup = subList.some(
          (s, idx) =>
            idx !== editingSubIdx &&
            normalizeSearchText(s.nome) === normalizeSearchText(cleanNome)
        );
        if (dup) {
          inlineFeedback.className = 'form-feedback form-feedback--error';
          inlineFeedback.textContent =
            'Já existe uma subcategoria com este nome nesta categoria.';
          inlineInput.focus();
          return;
        }

        // Se a categoria já existe no banco, salva a subcategoria direto no banco
        if (isEdit && existing && existing.id) {
          inlineSaveBtn.disabled = true;
          try {
            if (editingSubIdx >= 0 && subList[editingSubIdx] && subList[editingSubIdx].id) {
              const target = subList[editingSubIdx];
              const updated = await saveSubcategoria(
                { categoria_id: existing.id, nome: cleanNome, escopo },
                target.id
              );
              subList[editingSubIdx] = {
                id: updated.id,
                nome: updated.nome,
                persisted: true,
              };
              showToast('Subcategoria atualizada!', 'success');
            } else {
              const created = await saveSubcategoria({
                categoria_id: existing.id,
                nome: cleanNome,
                escopo,
              });
              subList.push({
                id: created.id,
                nome: created.nome,
                persisted: true,
              });
              showToast('Subcategoria adicionada!', 'success');
            }
            subList.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
            mutatedSubs = true;
            closeInlineSubEditor();
            renderSubList();
          } catch (err) {
            inlineFeedback.className = 'form-feedback form-feedback--error';
            inlineFeedback.textContent = err.message || 'Erro ao salvar subcategoria.';
          } finally {
            inlineSaveBtn.disabled = false;
          }
          return;
        }

        // Categoria nova: guarda em memória para persistir junto ao cadastrar a categoria
        if (editingSubIdx >= 0 && subList[editingSubIdx]) {
          subList[editingSubIdx].nome = cleanNome;
        } else {
          subList.push({ id: null, nome: cleanNome, persisted: false });
        }
        subList.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
        closeInlineSubEditor();
        renderSubList();
      };

      openSubLink.addEventListener('click', () => {
        if (subEditorOpen && editingSubIdx === -1) {
          inlineInput.focus();
          return;
        }
        openInlineSubEditor(-1, '');
      });

      inlineSaveBtn.addEventListener('click', () => commitInlineSub());
      inlineCancelBtn.addEventListener('click', () => closeInlineSubEditor());
      inlineInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          commitInlineSub();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          closeInlineSubEditor();
        }
      });

      modal.querySelector('#cat-cancel').addEventListener('click', async () => {
        closeModal();
        if (mutatedSubs && typeof onRefresh === 'function') {
          await onRefresh(true);
        }
      });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const submitBtn = modal.querySelector('#cat-submit');
        feedback.className = 'form-feedback';
        feedback.textContent = '';

        const nome = nomeInput.value.trim();
        if (!nome) {
          feedback.className = 'form-feedback form-feedback--error';
          feedback.textContent = 'Informe o nome da categoria.';
          nomeInput.focus();
          return;
        }

        // Se o usuário digitou uma subcategoria pendente no campo inline mas clicou direto em Salvar Categoria
        const pendingInlineText = !inlineBox.hidden ? inlineInput.value.trim() : '';
        if (!isEdit && pendingInlineText) {
          const dup = subList.some(
            (s) => normalizeSearchText(s.nome) === normalizeSearchText(pendingInlineText)
          );
          if (!dup) {
            subList.push({ id: null, nome: pendingInlineText, persisted: false });
          }
        }

        submitBtn.disabled = true;
        submitBtn.textContent = 'Salvando...';
        try {
          const pendingNames = isEdit
            ? []
            : subList.filter((s) => !s.persisted).map((s) => s.nome);
          const saved = await saveCategoria(
            { escopo, nome, pendingSubcategorias: pendingNames },
            isEdit ? existing.id : null
          );
          closeModal();
          showToast(
            isEdit ? 'Categoria atualizada!' : 'Categoria cadastrada com sucesso!',
            'success'
          );
          if (typeof onRefresh === 'function') {
            await onRefresh(true);
          }
          if (typeof onSaved === 'function') {
            onSaved(saved);
          }
        } catch (err) {
          feedback.className = 'form-feedback form-feedback--error';
          feedback.textContent = err.message || 'Erro ao salvar categoria.';
          submitBtn.disabled = false;
          submitBtn.textContent = isEdit ? 'Salvar Categoria' : 'Cadastrar Categoria';
        }
      });

      renderSubList();
      setTimeout(() => nomeInput.focus(), 40);
    },
  });
}

// ============================================================================
// FORMULÁRIO DIRETO DE SUBCATEGORIA (NOME)
// ============================================================================

export function openSubcategoriaModal({
  escopo = 'material',
  categoria,
  existing = null,
  onRefresh,
}) {
  if (!categoria) return;
  const isEdit = Boolean(existing);

  openModal({
    title: isEdit ? 'Editar Subcategoria' : 'Nova Subcategoria',
    subtitle: `Categoria: ${categoria.nome}`,
    size: 'sm',
    bodyHtml: `
      <form id="subcat-form" class="form-stack">
        <div class="field">
          <label for="subcat-nome" class="field__label">Nome da Subcategoria *</label>
          <input
            type="text"
            id="subcat-nome"
            class="input"
            placeholder="Digite o nome da subcategoria..."
            value="${escapeHtml(existing ? existing.nome : '')}"
            required
          />
        </div>
        <div id="subcat-feedback" class="form-feedback"></div>
        <div class="modal__footer">
          <button type="button" class="btn btn--secondary" id="subcat-cancel">Cancelar</button>
          <button type="submit" class="btn btn--primary" id="subcat-submit">
            ${isEdit ? 'Salvar Subcategoria' : 'Adicionar Subcategoria'}
          </button>
        </div>
      </form>
    `,
    onMount(modal) {
      const form = modal.querySelector('#subcat-form');
      const input = modal.querySelector('#subcat-nome');
      const feedback = modal.querySelector('#subcat-feedback');

      modal.querySelector('#subcat-cancel').addEventListener('click', () => closeModal());

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = modal.querySelector('#subcat-submit');
        feedback.className = 'form-feedback';
        feedback.textContent = '';

        const nome = input.value.trim();
        if (!nome) {
          feedback.className = 'form-feedback form-feedback--error';
          feedback.textContent = 'Informe o nome da subcategoria.';
          input.focus();
          return;
        }

        btn.disabled = true;
        btn.textContent = 'Salvando...';
        try {
          await saveSubcategoria(
            { categoria_id: categoria.id, nome, escopo },
            isEdit ? existing.id : null
          );
          closeModal();
          showToast(
            isEdit ? 'Subcategoria atualizada!' : 'Subcategoria adicionada!',
            'success'
          );
          if (typeof onRefresh === 'function') {
            await onRefresh(true);
          }
        } catch (err) {
          feedback.className = 'form-feedback form-feedback--error';
          feedback.textContent = err.message || 'Erro ao salvar subcategoria.';
          btn.disabled = false;
          btn.textContent = isEdit ? 'Salvar Subcategoria' : 'Adicionar Subcategoria';
        }
      });

      setTimeout(() => {
        input.focus();
        input.select();
      }, 40);
    },
  });
}

// ============================================================================
// CONFIRMAÇÕES DE EXCLUSÃO (CATEGORIA E SUBCATEGORIA)
// ============================================================================

export function confirmDeleteCategoria({ escopo, categoria, onAfterDelete }) {
  if (!categoria) return;
  const subCount = (categoria.subcategorias || []).length;

  openModal({
    title: 'Excluir categoria?',
    subtitle: 'Os itens cadastrados não serão apagados, apenas desvinculados desta categoria.',
    size: 'sm',
    bodyHtml: `
      <p class="confirm-text">
        Tem certeza que deseja excluir a categoria <strong>${escapeHtml(
          categoria.nome
        )}</strong>?
        ${
          subCount > 0
            ? `<br />As <strong>${subCount}</strong> ${
                subCount === 1 ? 'subcategoria vinculada também será removida' : 'subcategorias vinculadas também serão removidas'
              }.`
            : ''
        }
      </p>
      <div id="cat-del-fb" class="form-feedback"></div>
      <div class="modal__footer">
        <button type="button" class="btn btn--secondary" id="cat-del-cancel">Cancelar</button>
        <button type="button" class="btn btn--danger" id="cat-del-confirm">Sim, Excluir</button>
      </div>
    `,
    onMount(modal) {
      const cancelBtn = modal.querySelector('#cat-del-cancel');
      const confirmBtn = modal.querySelector('#cat-del-confirm');
      const fb = modal.querySelector('#cat-del-fb');
      cancelBtn.addEventListener('click', () => closeModal());
      confirmBtn.addEventListener('click', async () => {
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Excluindo...';
        try {
          await deleteCategoria(categoria.id, escopo);
          closeModal();
          showToast(`Categoria "${categoria.nome}" excluída.`, 'success');
          if (typeof onAfterDelete === 'function') await onAfterDelete();
        } catch (err) {
          fb.className = 'form-feedback form-feedback--error';
          fb.textContent = err.message || 'Não foi possível excluir a categoria.';
          confirmBtn.disabled = false;
          confirmBtn.textContent = 'Sim, Excluir';
        }
      });
      setTimeout(() => cancelBtn.focus(), 40);
    },
  });
}

export function confirmDeleteSubcategoria({
  escopo,
  categoria,
  subcategoria,
  onAfterDelete,
}) {
  if (!subcategoria) return;

  openModal({
    title: 'Excluir subcategoria?',
    subtitle: categoria ? `Categoria: ${categoria.nome}` : '',
    size: 'sm',
    bodyHtml: `
      <p class="confirm-text">
        Tem certeza que deseja excluir a subcategoria <strong>${escapeHtml(
          subcategoria.nome
        )}</strong>?
        Os itens continuarão na categoria principal.
      </p>
      <div id="subcat-del-fb" class="form-feedback"></div>
      <div class="modal__footer">
        <button type="button" class="btn btn--secondary" id="subcat-del-cancel">Cancelar</button>
        <button type="button" class="btn btn--danger" id="subcat-del-confirm">Sim, Excluir</button>
      </div>
    `,
    onMount(modal) {
      const cancelBtn = modal.querySelector('#subcat-del-cancel');
      const confirmBtn = modal.querySelector('#subcat-del-confirm');
      const fb = modal.querySelector('#subcat-del-fb');
      cancelBtn.addEventListener('click', () => closeModal());
      confirmBtn.addEventListener('click', async () => {
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Excluindo...';
        try {
          await deleteSubcategoria(subcategoria.id, escopo);
          closeModal();
          showToast(`Subcategoria "${subcategoria.nome}" excluída.`, 'success');
          if (typeof onAfterDelete === 'function') await onAfterDelete();
        } catch (err) {
          fb.className = 'form-feedback form-feedback--error';
          fb.textContent = err.message || 'Não foi possível excluir a subcategoria.';
          confirmBtn.disabled = false;
          confirmBtn.textContent = 'Sim, Excluir';
        }
      });
      setTimeout(() => cancelBtn.focus(), 40);
    },
  });
}

// ============================================================================
// SELETORES CATEGORIA --> SUBCATEGORIA NOS FORMULÁRIOS DE ITEM (MATERIAL E EPI)
// ============================================================================

export function renderCategoriaSubcategoriaFieldsMarkup({
  prefix,
  categorias,
  existing = null,
}) {
  const cats = Array.isArray(categorias) ? categorias : [];
  const resolvedCat = resolveItemCategoria(existing, cats);
  const resolvedSub = resolveItemSubcategoria(existing, cats);
  const selectedCatId = resolvedCat ? resolvedCat.id : '';
  const selectedSubId = resolvedSub ? resolvedSub.id : '';
  const legacyCatName =
    !resolvedCat && existing && existing.categoria && existing.categoria !== 'Geral'
      ? existing.categoria
      : '';
  const activeSubs = resolvedCat ? resolvedCat.subcategorias || [] : [];

  return `
    <div class="form-row">
      <div class="field">
        <label for="${prefix}-categoria-id" class="field__label">Categoria</label>
        <select id="${prefix}-categoria-id" class="input">
          <option value="">Sem categoria</option>
          ${
            legacyCatName
              ? `<option value="__legacy__:${escapeHtml(legacyCatName)}" selected>${escapeHtml(
                  legacyCatName
                )} (atual)</option>`
              : ''
          }
          ${cats
            .map(
              (c) => `
            <option value="${escapeHtml(c.id)}" ${
                selectedCatId === c.id ? 'selected' : ''
              }>${escapeHtml(c.nome)}</option>
          `
            )
            .join('')}
        </select>
      </div>

      <div class="field">
        <label for="${prefix}-subcategoria-id" class="field__label">Subcategoria</label>
        <select id="${prefix}-subcategoria-id" class="input" ${
    !selectedCatId || activeSubs.length === 0 ? 'disabled' : ''
  }>
          ${buildSubcategoriaOptionsHtml(activeSubs, selectedCatId, selectedSubId)}
        </select>
      </div>
    </div>
  `;
}

function buildSubcategoriaOptionsHtml(subs, selectedCatId, selectedSubId = '') {
  if (!selectedCatId || selectedCatId.startsWith('__legacy__:')) {
    return `<option value="">Selecione uma categoria primeiro</option>`;
  }
  if (!Array.isArray(subs) || subs.length === 0) {
    return `<option value="">Nenhuma subcategoria cadastrada</option>`;
  }
  return `
    <option value="">Sem subcategoria</option>
    ${subs
      .map(
        (s) => `
      <option value="${escapeHtml(s.id)}" ${
          selectedSubId === s.id ? 'selected' : ''
        }>${escapeHtml(s.nome)}</option>
    `
      )
      .join('')}
  `;
}

export function bindCategoriaSubcategoriaFields(modal, { prefix, categorias }) {
  const cats = Array.isArray(categorias) ? categorias : [];
  const catSel = modal.querySelector(`#${prefix}-categoria-id`);
  const subSel = modal.querySelector(`#${prefix}-subcategoria-id`);
  if (!catSel || !subSel) {
    return () => ({
      categoria: null,
      categoria_id: null,
      subcategoria: null,
      subcategoria_id: null,
    });
  }

  catSel.addEventListener('change', () => {
    const val = catSel.value;
    const cat = cats.find((c) => c.id === val);
    const subs = cat ? cat.subcategorias || [] : [];
    subSel.innerHTML = buildSubcategoriaOptionsHtml(subs, val, '');
    subSel.disabled = !cat || subs.length === 0;
  });

  return (defaultFallbackCategoria = null) => {
    const catVal = catSel.value;
    if (!catVal) {
      return {
        categoria: defaultFallbackCategoria,
        categoria_id: null,
        subcategoria: null,
        subcategoria_id: null,
      };
    }
    if (catVal.startsWith('__legacy__:')) {
      return {
        categoria: catVal.slice('__legacy__:'.length) || defaultFallbackCategoria,
        categoria_id: null,
        subcategoria: null,
        subcategoria_id: null,
      };
    }
    const cat = cats.find((c) => c.id === catVal);
    const subVal = subSel.value;
    const sub =
      cat && subVal ? (cat.subcategorias || []).find((s) => s.id === subVal) : null;
    return {
      categoria: cat ? cat.nome : defaultFallbackCategoria,
      categoria_id: cat ? cat.id : null,
      subcategoria: sub ? sub.nome : null,
      subcategoria_id: sub ? sub.id : null,
    };
  };
}
