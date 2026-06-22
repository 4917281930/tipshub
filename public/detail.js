document.addEventListener('DOMContentLoaded', () => {
  const tipDetailContent = document.getElementById('tip-detail-content');
  const pathParts = window.location.pathname.split('/');
  const tipId = pathParts[pathParts.length - 1];

  let currentTip = null;

  if (!tipId) {
    showError('Không tìm thấy ID của tip.');
    return;
  }

  fetchTipDetail(tipId);

  async function fetchTipDetail(id) {
    try {
      const response = await fetch(`/api/tips/${id}`);
      if (!response.ok) {
        if (response.status === 404) {
          throw new Error('Tip không tồn tại.');
        }
        throw new Error('Lỗi khi tải chi tiết tip.');
      }
      const tip = await response.json();
      currentTip = tip;
      renderTipDetail(tip);
    } catch (err) {
      showError(err.message);
    }
  }

  function renderTipDetail(tip) {
    const lang = localStorage.getItem('lang') || 'vi';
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

    // Dynamic Title
    document.title = `${escapeHTML(titleToRender)} — Tips Hub`;

    const cleanTitle = escapeHTML(titleToRender);
    const cleanContent = escapeHTML(contentToRender);
    let categoryToRender = tip.category;
    if (lang === 'en' && tip.category_en) {
      categoryToRender = tip.category_en;
    }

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

    tipDetailContent.innerHTML = `
      <article class="tip-card" style="box-shadow: none; border-color: var(--border);">
        <div class="tip-header">
          <h2 class="tip-title" style="font-size: 1.25rem;">${cleanTitle}${pendingBadge}</h2>
          <span class="tip-category">${cleanCategory}</span>
        </div>
        <div class="tip-body" style="font-size: 0.9rem; margin-top: 0.5rem; white-space: pre-wrap;">${cleanContent}</div>
        <div class="tip-footer">
          ${dateHtml}
        </div>
      </article>
    `;
  }

  // Listen to language switch
  window.addEventListener('languagechange', () => {
    if (currentTip) {
      renderTipDetail(currentTip);
    }
  });

  function showError(msg) {
    tipDetailContent.innerHTML = `
      <div class="empty-state">
        <p style="color: var(--danger)">${escapeHTML(msg)}</p>
      </div>
    `;
  }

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

  function escapeHTML(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
});
