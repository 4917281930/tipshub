let csrfToken = '';
let isRedirectingToLogin = false;

// Overriding fetch globally to inject CSRF token and handle 401 session expiration
const originalFetch = window.fetch;
window.fetch = async (input, init) => {
  // Only inject X-CSRF-Token for state-changing methods (POST, PUT, DELETE)
  if (init && init.method && ['POST', 'PUT', 'DELETE'].includes(init.method.toUpperCase())) {
    init.headers = init.headers || {};
    if (csrfToken) {
      if (init.headers instanceof Headers) {
        init.headers.set('X-CSRF-Token', csrfToken);
      } else if (Array.isArray(init.headers)) {
        init.headers.push(['X-CSRF-Token', csrfToken]);
      } else {
        init.headers['X-CSRF-Token'] = csrfToken;
      }
    }
  }

  const res = await originalFetch(input, init);

  // If unauthorized (401), session must have expired
  if (res.status === 401) {
    const urlStr = typeof input === 'string' ? input : (input && input.url) || '';
    // Avoid triggering redirect loop during auth check or status checks
    if (!urlStr.includes('/api/auth-check') && !urlStr.includes('/api/totp-status')) {
      if (!isRedirectingToLogin) {
        isRedirectingToLogin = true;
        alert('Session đã hết hạn, vui lòng đăng nhập lại.');
        window.location.href = '/login';
      }
      throw new Error('Session đã hết hạn.');
    }
  }

  return res;
};

document.addEventListener('DOMContentLoaded', () => {
  // Elements
  const logoutBtn = document.getElementById('logout-btn');
  const btnCreateTip = document.getElementById('btn-create-tip');
  
  // Search & Filter
  const adminSearchInput = document.getElementById('admin-search-input');
  const adminCategoriesList = document.getElementById('admin-categories-list');
  const adminTipsContainer = document.getElementById('admin-tips-container');

  // Modal elements
  const tipModal = document.getElementById('tip-modal');
  const modalTitle = document.getElementById('modal-title');
  const tipForm = document.getElementById('tip-form');
  const tipIdInput = document.getElementById('tip-id-input');
  const tipTitleInput = document.getElementById('tip-title-input');
  const tipCategorySelect = document.getElementById('tip-category-select');
  const tipCustomCategoryInput = document.getElementById('tip-custom-category-input');
  const tipContentInput = document.getElementById('tip-content-input');
  const tipTitleEnInput = document.getElementById('tip-title-en-input');
  const tipContentEnInput = document.getElementById('tip-content-en-input');
  const tipTranslateCategoryCheckbox = document.getElementById('tip-translate-category-checkbox');
  const modalCloseBtn = document.getElementById('modal-close-btn');
  const modalCancelBtn = document.getElementById('modal-cancel-btn');
  const tabButtons = document.querySelectorAll('.modal-tab-btn');
  const paneVi = document.getElementById('pane-vi');
  const paneEn = document.getElementById('pane-en');

  // Toast
  const toast = document.getElementById('toast-notification');
  const toastMsg = document.getElementById('toast-message-text');

  let currentCategory = '';
  let searchQuery = '';
  let debounceTimer = null;
  let activeCategories = [];

  // Init
  initAdmin();

  async function initAdmin() {
    // Check auth first
    const authenticated = await checkAuth();
    if (!authenticated) {
      window.location.href = '/login';
      return;
    }

    // Load data
    await loadCategories();
    await loadTips();
  }

  // Check auth status
  async function checkAuth() {
    try {
      const res = await fetch('/api/auth-check');
      const data = await res.json();
      if (data.authenticated) {
        csrfToken = data.csrfToken;
        return true;
      }
      return false;
    } catch (e) {
      return false;
    }
  }

  // Log out action
  logoutBtn.addEventListener('click', async () => {
    try {
      const res = await fetch('/api/logout', { method: 'POST' });
      if (res.ok) {
        showToast('Đăng xuất thành công!', 'success');
        setTimeout(() => {
          window.location.href = '/login';
        }, 1000);
      }
    } catch (e) {
      showToast('Không thể đăng xuất.', 'error');
    }
  });

  // Fetch and display categories in filter list & dropdown
  async function loadCategories() {
    try {
      const res = await fetch('/api/categories');
      if (!res.ok) throw new Error();
      activeCategories = await res.json();

      // 1. Populate filter pills in Admin toolbar
      const allPill = adminCategoriesList.firstElementChild;
      adminCategoriesList.innerHTML = '';
      adminCategoriesList.appendChild(allPill);

      activeCategories.forEach(catObj => {
        const catName = catObj.category;
        const btn = document.createElement('button');
        btn.className = 'category-pill';
        btn.textContent = catName;
        btn.setAttribute('data-category', catName);
        if (catName === currentCategory) btn.classList.add('active');
        btn.addEventListener('click', () => {
          const pills = adminCategoriesList.querySelectorAll('.category-pill');
          pills.forEach(p => p.classList.remove('active'));
          btn.classList.add('active');
          currentCategory = catName;
          loadTips();
        });
        adminCategoriesList.appendChild(btn);
      });

      // Bind reset on "Tất cả"
      allPill.addEventListener('click', () => {
        const pills = adminCategoriesList.querySelectorAll('.category-pill');
        pills.forEach(p => p.classList.remove('active'));
        allPill.classList.add('active');
        currentCategory = '';
        loadTips();
      });

      // 2. Populate Modal category select dropdown
      updateModalCategoryDropdown();
    } catch (err) {
      console.error('Không thể load categories', err);
    }
  }

  function updateModalCategoryDropdown() {
    tipCategorySelect.innerHTML = '';

    // Add default blank option
    const optChoose = document.createElement('option');
    optChoose.value = '';
    optChoose.textContent = '— Chọn một chủ đề —';
    optChoose.disabled = true;
    optChoose.selected = true;
    tipCategorySelect.appendChild(optChoose);

    // Add active categories
    activeCategories.forEach(catObj => {
      const opt = document.createElement('option');
      opt.value = catObj.category;
      opt.textContent = catObj.category;
      tipCategorySelect.appendChild(opt);
    });

    // Add "New category" action option
    const optNew = document.createElement('option');
    optNew.value = '__NEW__';
    optNew.textContent = '+ Tạo chủ đề mới...';
    tipCategorySelect.appendChild(optNew);

    // Hide input for new category initially
    tipCustomCategoryInput.style.display = 'none';
    tipCustomCategoryInput.required = false;
  }

  // Detect custom category selection
  tipCategorySelect.addEventListener('change', (e) => {
    if (e.target.value === '__NEW__') {
      tipCustomCategoryInput.style.display = 'block';
      tipCustomCategoryInput.required = true;
      tipCustomCategoryInput.focus();
    } else {
      tipCustomCategoryInput.style.display = 'none';
      tipCustomCategoryInput.required = false;
      tipCustomCategoryInput.value = '';
    }
  });

  // Fetch and list tips with filters
  async function loadTips() {
    adminTipsContainer.innerHTML = `<div class="empty-state"><p>Đang tải danh sách tips...</p></div>`;
    
    try {
      const url = new URL('/api/tips', window.location.origin);
      if (currentCategory) url.searchParams.append('category', currentCategory);
      if (searchQuery) url.searchParams.append('search', searchQuery);

      const res = await fetch(url);
      if (!res.ok) throw new Error();
      const tips = await res.json();
      renderAdminTips(tips);
    } catch (err) {
      adminTipsContainer.innerHTML = `<div class="empty-state"><p style="color: var(--danger-color)">Không thể tải dữ liệu.</p></div>`;
    }
  }

  function renderAdminTips(tips) {
    if (tips.length === 0) {
      adminTipsContainer.innerHTML = `
        <div class="empty-state">
          <p>Không tìm thấy tips nào.</p>
        </div>
      `;
      return;
    }

    adminTipsContainer.innerHTML = '';
    tips.forEach(tip => {
      const card = document.createElement('article');
      card.className = 'tip-card';
      
      const cleanTitle = escapeHTML(tip.title);
      const cleanContent = escapeHTML(tip.content);
      const cleanCategory = escapeHTML(tip.category);

      let dateHtml = `<span class="tip-date">Đăng lúc: ${formatDate(tip.created_at)}</span>`;
      if (tip.updated_at && tip.updated_at !== tip.created_at) {
        dateHtml = `
          <div style="display: flex; flex-direction: column; gap: 0.15rem;">
            <span class="tip-date">Đăng lúc: ${formatDate(tip.created_at)}</span>
            <span class="tip-date" style="font-size: 0.65rem; opacity: 0.85;">Cập nhật lúc: ${formatDate(tip.updated_at)}</span>
          </div>
        `;
      }

      let statusHtml = '';
      if (tip.translation_status === 'failed') {
        statusHtml = `
          <div class="translation-status-alert" style="font-size: 0.75rem; color: var(--danger); background: var(--danger-bg); border: 1px solid var(--danger); padding: 0.4rem 0.6rem; border-radius: var(--radius-sm); margin-bottom: 0.75rem; display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; flex-wrap: wrap;">
            <span>⚠️ Dịch tự động thất bại, có thể dịch lại sau</span>
            <button class="btn btn-secondary btn-sm translate-btn" data-id="${tip.id}" style="padding: 0.1rem 0.4rem; font-size: 0.7rem; display: inline-flex; align-items: center;">Dịch lại</button>
          </div>
        `;
      } else if (tip.translation_status === 'pending') {
        statusHtml = `
          <div class="translation-status-alert" style="font-size: 0.75rem; color: var(--text-secondary); background: var(--surface-hover); border: 1px solid var(--border); padding: 0.4rem 0.6rem; border-radius: var(--radius-sm); margin-bottom: 0.75rem; display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; flex-wrap: wrap;">
            <span>⏳ Đang chờ dịch tự động...</span>
            <button class="btn btn-secondary btn-sm translate-btn" data-id="${tip.id}" style="padding: 0.1rem 0.4rem; font-size: 0.7rem; display: inline-flex; align-items: center;">Dịch ngay</button>
          </div>
        `;
      }

      card.innerHTML = `
        <div class="tip-header">
          <h2 class="tip-title">${cleanTitle}</h2>
          <span class="tip-category">${cleanCategory}</span>
        </div>
        <div class="tip-body-preview">${cleanContent}</div>
        ${statusHtml}
        <div class="tip-footer">
          ${dateHtml}
          <div class="tip-actions">
            <button class="btn btn-secondary btn-sm edit-btn" data-id="${tip.id}">Sửa</button>
            <button class="btn btn-danger btn-sm delete-btn" data-id="${tip.id}">Xoá</button>
          </div>
        </div>
      `;

      // Event listeners
      card.querySelector('.edit-btn').addEventListener('click', () => openEditModal(tip.id));
      card.querySelector('.delete-btn').addEventListener('click', () => deleteTip(tip.id, tip.title));
      const translateBtn = card.querySelector('.translate-btn');
      if (translateBtn) {
        translateBtn.addEventListener('click', () => translateTip(tip.id));
      }

      adminTipsContainer.appendChild(card);
    });
  }

  // Delete Tip Flow
  async function deleteTip(id, title) {
    if (!confirm(`Bạn có chắc chắn muốn xoá tip "${title}" không? Hành động này không thể hoàn tác.`)) {
      return;
    }

    try {
      const res = await fetch(`/api/tips/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (res.ok) {
        showToast('Đã xoá tip thành công!', 'success');
        loadCategories(); // Reload categories list in case one was fully emptied
        loadTips();
      } else {
        throw new Error(data.error || 'Lỗi xảy ra khi xoá.');
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  // Handle tab switching in modal
  tabButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      tabButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      
      const tab = btn.getAttribute('data-tab');
      if (tab === 'en') {
        paneVi.style.display = 'none';
        paneEn.style.display = 'block';
      } else {
        paneVi.style.display = 'block';
        paneEn.style.display = 'none';
      }
    });
  });

  function resetModalTabs() {
    tabButtons.forEach(b => b.classList.remove('active'));
    const viTab = document.querySelector('.modal-tab-btn[data-tab="vi"]');
    if (viTab) viTab.classList.add('active');
    if (paneVi) paneVi.style.display = 'block';
    if (paneEn) paneEn.style.display = 'none';
    
    // Clear translation status alert
    const modalStatus = document.getElementById('modal-translation-status');
    if (modalStatus) modalStatus.innerHTML = '';
  }

  // Modal Action Buttons
  btnCreateTip.addEventListener('click', openCreateModal);
  modalCloseBtn.addEventListener('click', closeModal);
  modalCancelBtn.addEventListener('click', closeModal);

  // Close modal when clicking background
  window.addEventListener('click', (e) => {
    if (e.target === tipModal) {
      closeModal();
    }
  });

  function openCreateModal() {
    modalTitle.textContent = 'Thêm Tip Mới';
    tipIdInput.value = '';
    tipForm.reset();
    resetModalTabs();
    tipTitleEnInput.value = '';
    tipContentEnInput.value = '';
    if (tipTranslateCategoryCheckbox) {
      tipTranslateCategoryCheckbox.checked = false;
    }
    updateModalCategoryDropdown();
    tipModal.style.display = 'flex';
    tipTitleInput.focus();
  }

  async function openEditModal(id) {
    try {
      const res = await fetch(`/api/tips/${id}`);
      if (!res.ok) throw new Error('Không thể lấy thông tin tip.');
      const tip = await res.json();

      modalTitle.textContent = `Sửa Tip #${tip.id}`;
      tipIdInput.value = tip.id;
      tipTitleInput.value = tip.title;
      tipContentInput.value = tip.content;
      tipTitleEnInput.value = tip.title_en || '';
      tipContentEnInput.value = tip.content_en || '';
      if (tipTranslateCategoryCheckbox) {
        tipTranslateCategoryCheckbox.checked = !!tip.category_en;
      }
      
      // Setup dropdown select
      updateModalCategoryDropdown();
      resetModalTabs();
      
      // Match category
      const hasCategory = activeCategories.some(catObj => catObj.category === tip.category);
      if (hasCategory) {
        tipCategorySelect.value = tip.category;
        tipCustomCategoryInput.style.display = 'none';
        tipCustomCategoryInput.required = false;
      } else {
        // Fallback or custom
        tipCategorySelect.value = '__NEW__';
        tipCustomCategoryInput.style.display = 'block';
        tipCustomCategoryInput.required = true;
        tipCustomCategoryInput.value = tip.category;
      }

      // Populate translation status banner
      const modalStatus = document.getElementById('modal-translation-status');
      if (modalStatus) {
        if (tip.translation_status === 'failed') {
          modalStatus.innerHTML = `
            <div style="background:var(--danger-bg); border:1px solid var(--danger); padding:0.5rem; border-radius:var(--radius-sm); margin-bottom:1rem; display:flex; align-items:center; justify-content:space-between; gap:0.5rem;">
              <span style="color:var(--danger); font-size:0.8rem; font-weight:500;">❌ Dịch tự động thất bại, có thể dịch lại sau</span>
              <button type="button" class="btn btn-secondary btn-sm" onclick="window.translateTipFromModal(${tip.id})" style="padding:0.15rem 0.4rem; font-size:0.75rem;">Dịch lại</button>
            </div>
          `;
        } else if (tip.translation_status === 'pending') {
          modalStatus.innerHTML = `
            <div style="background:var(--surface-hover); border:1px solid var(--border); padding:0.5rem; border-radius:var(--radius-sm); margin-bottom:1rem; display:flex; align-items:center; justify-content:space-between; gap:0.5rem;">
              <span style="color:var(--text-secondary); font-size:0.8rem; font-weight:500;">⏳ Đang dịch tự động...</span>
              <button type="button" class="btn btn-secondary btn-sm" onclick="window.translateTipFromModal(${tip.id})" style="padding:0.15rem 0.4rem; font-size:0.75rem;">Thử dịch</button>
            </div>
          `;
        } else if (tip.translation_status === 'done') {
          modalStatus.innerHTML = `
            <div style="background:var(--success-bg); border:1px solid var(--success); padding:0.5rem; border-radius:var(--radius-sm); margin-bottom:1rem;">
              <span style="color:var(--success); font-size:0.8rem; font-weight:500;">✅ Đã dịch tự động thành công</span>
            </div>
          `;
        }
      }

      tipModal.style.display = 'flex';
      tipTitleInput.focus();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function closeModal() {
    tipModal.style.display = 'none';
    tipForm.reset();
  }

  // Translate single tip API client wrapper
  async function translateTip(id) {
    showToast('Đang tiến hành dịch...', 'success');
    
    const modalStatus = document.getElementById('modal-translation-status');
    if (modalStatus && tipIdInput.value === String(id)) {
      modalStatus.innerHTML = '<span style="color:var(--text-secondary); font-size:0.8rem;">Đang dịch tự động...</span>';
    }

    try {
      const res = await fetch(`/api/tips/${id}/translate`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Lỗi dịch.');
      
      showToast('Đã dịch tip thành công!', 'success');
      
      if (tipIdInput.value === String(id)) {
        tipTitleEnInput.value = data.title_en || '';
        tipContentEnInput.value = data.content_en || '';
        if (modalStatus) {
          modalStatus.innerHTML = `
            <div style="background:var(--success-bg); border:1px solid var(--success); padding:0.5rem; border-radius:var(--radius-sm); margin-bottom:1rem;">
              <span style="color:var(--success); font-size:0.8rem; font-weight:500;">✅ Đã dịch tự động thành công</span>
            </div>
          `;
        }
      }
      
      await loadTips();
    } catch (err) {
      showToast(err.message, 'error');
      if (modalStatus && tipIdInput.value === String(id)) {
        modalStatus.innerHTML = `
          <div style="background:var(--danger-bg); border:1px solid var(--danger); padding:0.5rem; border-radius:var(--radius-sm); margin-bottom:1rem; display:flex; align-items:center; justify-content:space-between; gap:0.5rem;">
            <span style="color:var(--danger); font-size:0.8rem; font-weight:500;">❌ Dịch tự động thất bại</span>
            <button type="button" class="btn btn-secondary btn-sm" onclick="window.translateTipFromModal(${id})" style="padding:0.15rem 0.4rem; font-size:0.75rem;">Dịch lại</button>
          </div>
        `;
      }
    }
  }

  // Expose to window for inline onclick button support in alerts
  window.translateTipFromModal = translateTip;

  // Bulk translation button event listener
  const btnTranslateAll = document.getElementById('btn-translate-all');
  if (btnTranslateAll) {
    btnTranslateAll.addEventListener('click', async () => {
      if (!confirm('Bạn có muốn tiến hành dịch tự động toàn bộ tip chưa được dịch sang tiếng Anh không?')) {
        return;
      }
      showToast('Đang tiến hành dịch hàng loạt, vui lòng đợi...', 'success');
      btnTranslateAll.disabled = true;
      btnTranslateAll.textContent = 'Đang dịch...';

      try {
        const res = await fetch('/api/tips/translate-all', { method: 'POST' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Lỗi dịch hàng loạt.');

        showToast(data.message, 'success');
        await loadTips();
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        btnTranslateAll.disabled = false;
        btnTranslateAll.innerHTML = `
          <svg style="width:1rem;height:1rem;margin-right:0.25rem" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5c-.313 1.567-.91 3.197-1.849 4.757M10.5 8.5a16.037 16.037 0 01-3.374-2.83"></path>
          </svg>
          Dịch tất cả chưa dịch
        `;
      }
    });
  }

  // Handle Form Submit (Create / Edit)
  tipForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const id = tipIdInput.value;
    const title = tipTitleInput.value.trim();
    const content = tipContentInput.value.trim();
    const title_en = tipTitleEnInput.value.trim();
    const content_en = tipContentEnInput.value.trim();
    const translate_category = tipTranslateCategoryCheckbox ? tipTranslateCategoryCheckbox.checked : false;
    
    // Choose category value from select or custom text input
    let category = tipCategorySelect.value;
    if (category === '__NEW__') {
      category = tipCustomCategoryInput.value.trim();
    }

    if (!title || !content || !category) {
      showToast('Vui lòng điền đầy đủ các thông tin bắt buộc.', 'error');
      return;
    }

    const payload = { 
      title, 
      content, 
      category,
      title_en: title_en || null,
      content_en: content_en || null,
      translate_category
    };
    const method = id ? 'PUT' : 'POST';
    const endpoint = id ? `/api/tips/${id}` : '/api/tips';

    const saveBtn = document.getElementById('btn-save-tip');
    const originalBtnText = saveBtn.textContent;
    saveBtn.disabled = true;
    saveBtn.textContent = 'Đang dịch...';

    try {
      const res = await fetch(endpoint, {
        method: method,
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Lỗi lưu thông tin.');

      if (data.translation_status === 'failed') {
        showToast(id ? 'Đã cập nhật tip nhưng dịch tự động thất bại, bạn có thể dịch lại sau.' : 'Đã thêm tip mới nhưng dịch tự động thất bại.', 'error');
      } else {
        showToast(id ? 'Đã cập nhật tip thành công!' : 'Đã thêm tip mới thành công!', 'success');
      }
      
      closeModal();
      await loadCategories();
      await loadTips();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = originalBtnText;
    }
  });

  // Admin search with debounce
  adminSearchInput.addEventListener('input', (e) => {
    clearTimeout(debounceTimer);
    searchQuery = e.target.value;
    debounceTimer = setTimeout(() => {
      loadTips();
    }, 300);
  });

  // Helper: Toast Notifications
  let toastTimer = null;
  function showToast(message, type = 'success') {
    clearTimeout(toastTimer);
    toastMsg.textContent = message;
    
    // Reset classes
    toast.className = 'toast';
    if (type === 'success') {
      toast.classList.add('toast-success');
    } else {
      toast.classList.add('toast-error');
    }
    
    toast.style.display = 'flex';
    
    toastTimer = setTimeout(() => {
      toast.style.display = 'none';
    }, 3000);
  }

  // Format date helper
  function formatDate(isoString) {
    if (!isoString) return '';
    try {
      const date = new Date(isoString);
      return date.toLocaleDateString('vi-VN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch (e) {
      return isoString;
    }
  }

  // Escape HTML helper to prevent XSS
  function escapeHTML(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
});
