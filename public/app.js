document.addEventListener('DOMContentLoaded', () => {
  const searchInput = document.getElementById('search-input');
  const categoriesList = document.getElementById('categories-list');
  const tipsContainer = document.getElementById('tips-container');

  let currentCategory = '';
  let searchQuery = '';
  let debounceTimer = null;
  let currentTips = [];

  // Initialize page data
  let skipLoading = false;
  try {
    const isReload = performance.getEntriesByType('navigation')[0]?.type === 'reload';
    const cameFromDetail = document.referrer && document.referrer.includes('/tips/');
    skipLoading = cameFromDetail && !isReload;
  } catch (e) {}
  const loadingScreen = document.getElementById('loading-screen');

  if (skipLoading && loadingScreen) {
    loadingScreen.style.display = 'none';
    fetchCategories();
    fetchTips();
  } else {
    Promise.all([
      fetchCategories(),
      fetchTips(),
      new Promise(resolve => setTimeout(resolve, 1200))
    ]).then(() => {
      if (loadingScreen) {
        loadingScreen.style.opacity = '0';
        loadingScreen.style.visibility = 'hidden';
        setTimeout(() => loadingScreen.remove(), 400);
      }
    });
  }

  // Handle Search Input (with debounce)
  searchInput.addEventListener('input', (e) => {
    clearTimeout(debounceTimer);
    searchQuery = e.target.value;
    debounceTimer = setTimeout(() => {
      fetchTips();
    }, 300);
  });

  let activeCategories = [];

  // Fetch Categories from API
  async function fetchCategories() {
    try {
      const response = await fetch('/api/categories');
      if (!response.ok) throw new Error('Không thể tải danh mục.');
      activeCategories = await response.json();
      renderCategories();
    } catch (err) {
      console.error('Lỗi tải categories:', err);
    }
  }

  // Render danh sách nút filter category
  function renderCategories() {
    const lang = localStorage.getItem('lang') || 'vi';
    
    // Lưu nút "Tất cả" gốc để giữ event listener
    const allPill = categoriesList.querySelector('[data-category=""]');
    categoriesList.innerHTML = '';
    
    if (allPill) {
      allPill.textContent = lang === 'en' ? 'All' : 'Tất cả';
      categoriesList.appendChild(allPill);
    }

    activeCategories.forEach(catObj => {
      const btn = document.createElement('button');
      btn.className = 'category-pill';
      
      // Chọn tên hiển thị theo ngôn ngữ
      let displayName = catObj.category;
      if (lang === 'en' && catObj.category_en) {
        displayName = catObj.category_en;
      }
      btn.textContent = displayName;
      
      // data-category vẫn giữ nguyên là category tiếng Việt để backend lọc đúng
      btn.setAttribute('data-category', catObj.category);
      
      if (catObj.category === currentCategory) {
        btn.classList.add('active');
      }

      btn.addEventListener('click', () => selectCategory(catObj.category, btn));
      categoriesList.appendChild(btn);
    });

    // Nếu không chọn category nào, active nút "Tất cả"
    if (!currentCategory && allPill) {
      allPill.classList.add('active');
    }
  }

  // Handle Category Selection
  function selectCategory(category, element) {
    // Update active class
    const activePills = categoriesList.querySelectorAll('.category-pill');
    activePills.forEach(pill => pill.classList.remove('active'));
    
    if (element) {
      element.classList.add('active');
    } else {
      // If element is null, we assume "Tất cả"
      categoriesList.querySelector('[data-category=""]').classList.add('active');
    }

    currentCategory = category;
    fetchTips();
  }

  // Bind active to "Tất cả"
  categoriesList.querySelector('[data-category=""]').addEventListener('click', (e) => {
    selectCategory('', e.target);
  });

  // Fetch Tips from API based on query & filters
  async function fetchTips() {
    tipsContainer.innerHTML = `
      <div class="empty-state">
        <p>Đang tải dữ liệu...</p>
      </div>
    `;

    try {
      const url = new URL('/api/tips', window.location.origin);
      if (currentCategory) url.searchParams.append('category', currentCategory);
      if (searchQuery) url.searchParams.append('search', searchQuery);

      const response = await fetch(url);
      if (!response.ok) throw new Error('Không thể tải danh sách tips.');
      const tips = await response.json();
      currentTips = tips;

      renderTips(currentTips);
    } catch (err) {
      tipsContainer.innerHTML = `
        <div class="empty-state">
          <p style="color: var(--danger-color)">Đã xảy ra lỗi: ${err.message}</p>
        </div>
      `;
    }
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

  // Render HTML for Tips
  function renderTips(tips) {
    if (tips.length === 0) {
      tipsContainer.innerHTML = `
        <div class="empty-state">
          <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"></path>
          </svg>
          <p>Không tìm thấy tips nào phù hợp.</p>
        </div>
      `;
      return;
    }

    const lang = localStorage.getItem('lang') || 'vi';

    tipsContainer.innerHTML = '';
    tips.forEach(tip => {
      const card = document.createElement('a');
      card.href = `/tips/${tip.id}`;
      card.className = 'tip-card';
      
      let titleToRender = tip.title;
      let contentToRender = tip.content;
      let pendingBadge = '';

      if (lang === 'en') {
        if (tip.translation_status === 'done' && tip.title_en && tip.content_en) {
          titleToRender = tip.title_en;
          contentToRender = tip.content_en;
        } else {
          titleToRender = tip.title;
          contentToRender = tip.content;
          pendingBadge = ` <span class="translation-pending-badge">Translation pending</span>`;
        }
      }

      let categoryToRender = tip.category;
      if (lang === 'en' && tip.category_en) {
        categoryToRender = tip.category_en;
      }

      // Escaping HTML helpers to prevent XSS
      const cleanTitle = escapeHTML(titleToRender);
      const cleanContent = escapeHTML(contentToRender);
      const cleanCategory = escapeHTML(categoryToRender);
      
      let dateHtml = `<span class="tip-date">Đăng lúc: ${formatDate(tip.created_at)}</span>`;
      if (tip.updated_at && tip.updated_at !== tip.created_at) {
        dateHtml = `
          <div style="display: flex; flex-direction: column; gap: 0.15rem;">
            <span class="tip-date">Đăng lúc: ${formatDate(tip.created_at)}</span>
            <span class="tip-date" style="font-size: 0.65rem; opacity: 0.85;">Cập nhật lúc: ${formatDate(tip.updated_at)}</span>
          </div>
        `;
      }

      card.innerHTML = `
        <div class="tip-header">
          <h2 class="tip-title">${cleanTitle}${pendingBadge}</h2>
          <span class="tip-category">${cleanCategory}</span>
        </div>
        <div class="tip-body-preview">${cleanContent}</div>
        <div class="tip-footer">
          ${dateHtml}
          <span class="read-more-link">Đọc thêm →</span>
        </div>
      `;
      tipsContainer.appendChild(card);
    });
  }

  // Helper to escape HTML characters
  function escapeHTML(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  // Listen to language switch
  window.addEventListener('languagechange', () => {
    renderCategories();
    renderTips(currentTips);
  });
});
