(function () {
  // Ensure DOM is fully loaded to run the UI injection and styling
  const initTheme = () => {
    // 1. Find or create header-actions container
    let headerActions = document.querySelector('.header-actions');
    if (!headerActions) {
      const headerContent = document.querySelector('.header-content');
      if (headerContent) {
        headerActions = document.createElement('div');
        headerActions.className = 'header-actions';
        
        // Move any buttons/links that are not logo-link into headerActions
        const children = Array.from(headerContent.children);
        children.forEach(child => {
          if (!child.classList.contains('logo-link')) {
            headerActions.appendChild(child);
          }
        });
        headerContent.appendChild(headerActions);
      }
    }

    if (!headerActions) return;

    // 2. Create the toggle button if it doesn't exist
    if (document.getElementById('theme-toggle')) return;

    const toggleBtn = document.createElement('button');
    toggleBtn.id = 'theme-toggle';
    toggleBtn.className = 'btn btn-secondary btn-sm';
    toggleBtn.setAttribute('aria-label', 'Toggle theme');
    toggleBtn.setAttribute('title', 'Chuyển chế độ sáng/tối');

    const updateIcon = (theme) => {
      if (theme === 'dark') {
        toggleBtn.innerHTML = `
          <svg class="theme-toggle-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="5"></circle>
            <line x1="12" y1="1" x2="12" y2="3"></line>
            <line x1="12" y1="21" x2="12" y2="23"></line>
            <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line>
            <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line>
            <line x1="1" y1="12" x2="3" y2="12"></line>
            <line x1="21" y1="12" x2="23" y2="12"></line>
            <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line>
            <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>
          </svg>
        `;
      } else {
        toggleBtn.innerHTML = `
          <svg class="theme-toggle-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>
          </svg>
        `;
      }
    };

    // Get current active theme
    const currentTheme = document.documentElement.getAttribute('data-theme') || 'light';
    updateIcon(currentTheme);

    // Prepend the toggle button to the actions container
    headerActions.insertBefore(toggleBtn, headerActions.firstChild);

    // Create language toggle button
    const langBtn = document.createElement('button');
    langBtn.id = 'lang-toggle';
    langBtn.className = 'btn btn-secondary btn-sm';
    langBtn.style.fontWeight = '600';
    langBtn.style.fontSize = '0.75rem';
    langBtn.style.padding = '0 0.45rem';
    langBtn.style.height = '2rem';
    langBtn.style.marginLeft = '0.5rem';
    langBtn.setAttribute('aria-label', 'Chuyển đổi ngôn ngữ');
    langBtn.setAttribute('title', 'Chuyển đổi ngôn ngữ (VI/EN)');

    const updateLangBtn = (lang) => {
      langBtn.textContent = lang === 'en' ? 'EN' : 'VI';
    };

    const currentLang = localStorage.getItem('lang') || 'vi';
    updateLangBtn(currentLang);

    langBtn.addEventListener('click', () => {
      const lang = localStorage.getItem('lang') || 'vi';
      const newLang = lang === 'en' ? 'vi' : 'en';
      localStorage.setItem('lang', newLang);
      updateLangBtn(newLang);
      window.dispatchEvent(new CustomEvent('languagechange', { detail: { lang: newLang } }));
    });

    headerActions.insertBefore(langBtn, toggleBtn.nextSibling);

    // Handle click event to switch theme
    toggleBtn.addEventListener('click', () => {
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      const newTheme = isDark ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', newTheme);
      localStorage.setItem('theme', newTheme);
      updateIcon(newTheme);
    });

    // 3. Listen to system theme changes in real-time
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleSystemThemeChange = (e) => {
      if (!localStorage.getItem('theme')) {
        const systemTheme = e.matches ? 'dark' : 'light';
        document.documentElement.setAttribute('data-theme', systemTheme);
        updateIcon(systemTheme);
      }
    };
    if (mediaQuery.addEventListener) {
      mediaQuery.addEventListener('change', handleSystemThemeChange);
    } else if (mediaQuery.addListener) {
      mediaQuery.addListener(handleSystemThemeChange);
    }
  };

  // Run immediately if DOM is ready, or wait for it
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initTheme);
  } else {
    initTheme();
  }
})();
