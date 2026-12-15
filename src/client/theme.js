// Light / dark switch. The choice is saved per browser; without one, the device setting is followed.
const KEY = 'loadledger.theme';
const COLORS = { light: '#875042', dark: '#16110f' };
const root = document.documentElement;
const systemDark = matchMedia('(prefers-color-scheme: dark)');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const toggles = [...document.querySelectorAll('[data-theme-toggle]')];

function saved() {
  try { const value = localStorage.getItem(KEY); return value === 'dark' || value === 'light' ? value : null; } catch { return null; }
}

function apply(theme) {
  root.dataset.theme = theme;
  document.querySelectorAll('meta[name="theme-color"]').forEach(meta => meta.setAttribute('content', COLORS[theme]));
  for (const toggle of toggles) toggle.setAttribute('aria-checked', String(theme === 'dark'));
}

// Fallback for browsers without view transitions: a short colour cross-fade.
function fade(theme) {
  if (!reducedMotion.matches) {
    root.classList.add('theme-switching');
    setTimeout(() => root.classList.remove('theme-switching'), 300);
  }
  apply(theme);
}

// The new theme spreads out as a circle from (x, y) until it covers the whole screen.
function reveal(theme, x, y) {
  if (!document.startViewTransition || reducedMotion.matches) { fade(theme); return; }
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  root.classList.add('theme-revealing');
  const transition = document.startViewTransition(() => apply(theme));
  transition.ready.then(() => {
    root.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      { duration: 650, easing: 'cubic-bezier(.65, 0, .35, 1)', pseudoElement: '::view-transition-new(root)' },
    );
  }).catch(() => {});
  transition.finished.finally(() => root.classList.remove('theme-revealing'));
}

apply(saved() || (systemDark.matches ? 'dark' : 'light'));
systemDark.addEventListener('change', event => { if (!saved()) fade(event.matches ? 'dark' : 'light'); });
window.addEventListener('storage', event => { if (event.key === KEY) fade(saved() || (systemDark.matches ? 'dark' : 'light')); });

for (const toggle of toggles) {
  toggle.addEventListener('click', () => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(KEY, next); } catch {}
    // Start from the switch itself, so mouse, touch and keyboard all get the same origin.
    const origin = (toggle.querySelector('.theme-switch') || toggle).getBoundingClientRect();
    reveal(next, origin.left + origin.width / 2, origin.top + origin.height / 2);
  });
}
