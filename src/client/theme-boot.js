// Loaded without defer in <head> so the saved theme applies before the first paint.
(() => {
  let theme = null;
  try { theme = localStorage.getItem('loadledger.theme'); } catch {}
  if (theme !== 'dark' && theme !== 'light') theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
})();
