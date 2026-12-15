import { showToast } from './toast.js';
import './form-feedback.js';
import './table-controls.js';
import './table-actions.js';
import './icons.js';
import './theme.js';
import './install.js';
import './profile-photo.js';

// Server flash messages become toasts.
for (const notice of document.querySelectorAll('[data-toast]')) {
  showToast({ title: notice.textContent.trim(), type: notice.dataset.toastType || 'info' });
  notice.remove();
}

// Account menu in the sidebar footer.
const accountMenu = document.getElementById('sidebar-user-menu');
const accountTrigger = document.querySelector('[popovertarget="sidebar-user-menu"]');
if (accountMenu && accountTrigger) {
  const items = () => [...accountMenu.querySelectorAll('[role=menuitem],[role=menuitemcheckbox]')];
  const desktopMenu = window.matchMedia('(min-width: 851px)');
  const place = () => {
    if (desktopMenu.matches) {
      const rect = accountTrigger.getBoundingClientRect();
      accountMenu.style.left = `${rect.right + 8}px`; accountMenu.style.bottom = 'auto';
      accountMenu.style.top = `${Math.min(rect.top, Math.max(8, window.innerHeight - accountMenu.offsetHeight - 8))}px`;
    } else { accountMenu.style.left = '22px'; accountMenu.style.bottom = '84px'; accountMenu.style.top = 'auto'; }
  };
  accountMenu.addEventListener('toggle', event => {
    const open = event.newState === 'open'; accountTrigger.setAttribute('aria-expanded', String(open));
    if (open) { requestAnimationFrame(place); if (!accountMenu.contains(document.activeElement)) items()[0]?.focus(); }
    else if (accountMenu.contains(document.activeElement)) accountTrigger.focus();
  });
  window.addEventListener('resize', () => { if (accountMenu.matches(':popover-open')) place(); });
  accountMenu.addEventListener('keydown', event => {
    const list = items(); const index = list.indexOf(document.activeElement);
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? list.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
      list[next]?.focus();
    } else if (event.key === 'Escape') { event.preventDefault(); accountMenu.hidePopover(); accountTrigger.focus(); }
  });
  document.querySelector('[data-collapse-sidebar]')?.addEventListener('click', () => { if (accountMenu.matches(':popover-open')) requestAnimationFrame(place); });
}

// Password visibility toggles.
document.querySelectorAll('[data-password-toggle]').forEach(toggle => toggle.addEventListener('click', () => {
  const input = document.getElementById(toggle.getAttribute('aria-controls'));
  if (!input) return;
  const visible = input.type === 'password';
  input.type = visible ? 'text' : 'password';
  toggle.setAttribute('aria-pressed', String(visible));
  toggle.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
  toggle.querySelector('[data-password-show]').hidden = visible;
  toggle.querySelector('[data-password-hide]').hidden = !visible;
}));

// Mobile navigation drawer.
const sidebar = document.querySelector('.sidebar');
const backdrop = document.querySelector('[data-close-sidebar]');
const menuButton = document.querySelector('[data-mobile-menu]');
function closeMenu() { sidebar?.classList.remove('is-open'); if (backdrop) backdrop.hidden = true; menuButton?.setAttribute('aria-expanded', 'false'); }
menuButton?.addEventListener('click', () => { sidebar?.classList.add('is-open'); if (backdrop) backdrop.hidden = false; menuButton.setAttribute('aria-expanded', 'true'); sidebar?.querySelector('a')?.focus(); });
backdrop?.addEventListener('click', closeMenu);
document.addEventListener('keydown', event => { if (event.key === 'Escape' && sidebar?.classList.contains('is-open')) { closeMenu(); menuButton?.focus({ preventScroll: true }); } });

document.querySelectorAll('[data-back]').forEach(button => button.addEventListener('click', () => history.back()));

// Filter selects in page headers apply immediately.
document.addEventListener('change', event => {
  const select = event.target.closest?.('select[data-auto-submit]');
  if (select?.form) select.form.requestSubmit ? select.form.requestSubmit() : select.form.submit();
});

// Choosing a class on the lecturer page fills in its credit hours.
document.querySelectorAll('[data-class-select]').forEach(select => select.addEventListener('change', () => {
  const credits = select.selectedOptions[0]?.dataset.credits;
  const input = select.form.elements.namedItem('credit_hours');
  if (credits && input) input.value = Number(credits);
}));

// Account form: show lecturer link for Lecturer accounts and schools for Admin accounts.
const roleSelect = document.querySelector('form select[name=role]');
const roleSections = document.querySelectorAll('[data-role-section]');
if (roleSelect && roleSections.length) {
  const sync = () => roleSections.forEach(section => { section.hidden = section.dataset.roleSection !== roleSelect.value; });
  roleSelect.addEventListener('change', sync); sync();
}

// Keep the current timetable column in view on small screens.
const timetableScroll = document.querySelector('.timetable-scroll');
const firstBlock = timetableScroll?.querySelector('.tt-block');
if (timetableScroll && firstBlock && timetableScroll.scrollWidth > timetableScroll.clientWidth) {
  // Leave the sticky room column and one hour of context to the left of the earliest class.
  const earliest = [...timetableScroll.querySelectorAll('.tt-block')].reduce((min, block) => Math.min(min, block.getBoundingClientRect().left), Infinity);
  const roomColumn = timetableScroll.querySelector('.tt-room')?.getBoundingClientRect().width || 150;
  timetableScroll.scrollLeft = Math.max(0, earliest - timetableScroll.getBoundingClientRect().left - roomColumn - 80);
}
