// Runs immediately after the sidebar markup, before the workspace is painted.
(() => {
  const sidebar = document.getElementById('sidebar');
  if (!sidebar) return;
  const shell = document.body;
  // Set the install action's height before restoring the navigation scroll.
  const install = sidebar.querySelector('[data-install-container]');
  if (install) install.hidden = matchMedia('(display-mode: standalone), (display-mode: minimal-ui), (display-mode: window-controls-overlay)').matches || navigator.standalone === true;
  const nav = sidebar.querySelector('.navigation');
  const collapse = sidebar.querySelector('[data-collapse-sidebar]');
  const groups = [...sidebar.querySelectorAll('[data-nav-group]')];
  const toggleAll = sidebar.querySelector('[data-toggle-all]');
  const key = `loadledger.navigation.${sidebar.dataset.userId}`;
  let state = {};
  try { state = JSON.parse(sessionStorage.getItem(key)) || {}; } catch {}
  if (typeof state !== 'object' || Array.isArray(state)) state = {};
  shell.classList.add('sidebar-restoring');
  try { shell.classList.toggle('sidebar-collapsed', localStorage.getItem('loadledger.sidebar') === 'collapsed'); } catch {}
  function syncCollapse() {
    const collapsed = shell.classList.contains('sidebar-collapsed');
    collapse?.setAttribute('aria-expanded', String(!collapsed));
    collapse?.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
  }
  function setGroup(button, expanded) {
    button.setAttribute('aria-expanded', String(expanded));
    document.getElementById(button.getAttribute('aria-controls'))?.classList.toggle('is-hidden', !expanded);
  }
  function syncAll() {
    if (toggleAll) toggleAll.querySelector('span').textContent = groups.some(b => b.getAttribute('aria-expanded') === 'true') ? 'Collapse all' : 'Expand all';
  }
  function save() {
    state = { scroll: nav.scrollTop, groups: Object.fromEntries(groups.map(b => [b.getAttribute('aria-controls'), b.getAttribute('aria-expanded') === 'true'])) };
    try { sessionStorage.setItem(key, JSON.stringify(state)); } catch {}
  }
  syncCollapse();
  for (const button of groups) {
    const expanded = state.groups?.[button.getAttribute('aria-controls')];
    if (typeof expanded === 'boolean') setGroup(button, expanded);
    button.addEventListener('click', () => {
      setGroup(button, button.getAttribute('aria-expanded') !== 'true');
      syncAll(); save();
    });
  }
  syncAll();
  const savedScroll = Number.isFinite(state.scroll) && state.scroll >= 0 ? state.scroll : 0;
  nav.scrollTop = savedScroll;
  requestAnimationFrame(() => {
    nav.scrollTop = savedScroll;
    requestAnimationFrame(() => shell.classList.remove('sidebar-restoring'));
  });
  nav.addEventListener('scroll', save, { passive: true });
  window.addEventListener('pagehide', save);
  const navTips = document.createElement('div');
  navTips.className = 'action-tooltip sidebar-nav-tooltip';
  navTips.hidden = true;
  navTips.setAttribute('aria-hidden', 'true');
  document.body.append(navTips);
  const desktopSidebar = matchMedia('(min-width: 851px)');
  const collapsedNav = () => shell.classList.contains('sidebar-collapsed') && desktopSidebar.matches;
  const hideNavTip = () => { navTips.hidden = true; };
  const showNavTip = link => {
    if (!collapsedNav() || !link?.classList.contains('nav-link')) return hideNavTip();
    const label = link.getAttribute('data-nav-tip') || link.getAttribute('aria-label');
    if (!label) return hideNavTip();
    navTips.textContent = label;
    navTips.hidden = false;
    const rect = link.getBoundingClientRect();
    const gap = 10;
    let left = rect.right + gap;
    const top = rect.top + (rect.height - navTips.offsetHeight) / 2;
    if (left + navTips.offsetWidth > innerWidth - 8) left = innerWidth - navTips.offsetWidth - 8;
    navTips.style.left = `${left}px`;
    navTips.style.top = `${Math.max(8, Math.min(top, innerHeight - navTips.offsetHeight - 8))}px`;
  };
  for (const link of sidebar.querySelectorAll('.nav-link[data-nav-tip]')) {
    link.addEventListener('pointerenter', event => {
      if (event.pointerType !== 'touch') showNavTip(link);
    });
    link.addEventListener('pointerleave', () => { if (!link.matches(':focus-visible')) hideNavTip(); });
    link.addEventListener('focus', () => { if (link.matches(':focus-visible')) showNavTip(link); });
    link.addEventListener('blur', hideNavTip);
    link.addEventListener('click', hideNavTip);
  }
  nav.addEventListener('scroll', hideNavTip, { passive: true });
  window.addEventListener('keydown', event => { if (event.key === 'Escape') hideNavTip(); });
  window.addEventListener('resize', hideNavTip);
  window.addEventListener('scroll', hideNavTip, { capture: true, passive: true });
  collapse?.addEventListener('click', () => {
    const collapsed = shell.classList.toggle('sidebar-collapsed');
    hideNavTip();
    syncCollapse();
    try { localStorage.setItem('loadledger.sidebar', collapsed ? 'collapsed' : 'expanded'); } catch {}
  });
  toggleAll?.addEventListener('click', () => {
    const expanded = !groups.some(b => b.getAttribute('aria-expanded') === 'true');
    groups.forEach(button => setGroup(button, expanded));
    syncAll(); save();
  });
  let loadingTimer;
  function clearLoading() {
    clearTimeout(loadingTimer);
    sidebar.querySelectorAll('a[aria-busy]').forEach(a => a.removeAttribute('aria-busy'));
    document.getElementById('main-content')?.removeAttribute('aria-busy');
  }
  sidebar.addEventListener('click', event => {
    const link = event.target.closest('a[href]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.download || (link.target && link.target !== '_self')) return;
    const url = new URL(link.href);
    if (url.origin !== location.origin || (url.pathname === location.pathname && url.search === location.search && url.hash)) return;
    save(); clearLoading();
    loadingTimer = setTimeout(() => {
      if (event.defaultPrevented) return;
      link.setAttribute('aria-busy', 'true');
      document.getElementById('main-content')?.setAttribute('aria-busy', 'true');
    }, 180);
  });
  window.addEventListener('pageshow', clearLoading);
})();
