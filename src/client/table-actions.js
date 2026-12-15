const selector = '.table-action, .icon-button, .export-excel, .table-actions a, .table-actions button, a.button, button.button, [data-tooltip]';
const tip = document.createElement('div');
tip.id = 'action-tooltip';
tip.className = 'action-tooltip table-action-tooltip';
tip.setAttribute('role', 'tooltip');
tip.setAttribute('popover', 'manual');
tip.hidden = true;
document.body.append(tip);
let active = null;

function removeNativeTitle(action) {
  if (action.hasAttribute('title')) {
    action.dataset.tooltip ||= action.title;
    action.removeAttribute('title');
  }
}
document.querySelectorAll(selector).forEach(removeNativeTitle);

function hide() {
  if (active) {
    const ids = (active.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && id !== tip.id);
    if (ids.length) active.setAttribute('aria-describedby', ids.join(' '));
    else active.removeAttribute('aria-describedby');
  }
  active = null;
  if (tip.matches(':popover-open')) tip.hidePopover();
  tip.hidden = true;
}
function show(action) {
  if (action === active || action.matches(':disabled, [aria-disabled="true"]')) return;
  hide();
  removeNativeTitle(action);
  const text=document.createTreeWalker(action,NodeFilter.SHOW_TEXT);
  while(text.nextNode()){
    const node=text.currentNode,parent=node.parentElement;
    if(!/[\p{L}\p{N}]/u.test(node.textContent)||parent.closest('svg,animate-icons,[aria-hidden="true"],.sr-only,[hidden]'))continue;
    const style=getComputedStyle(parent);
    if(style.display!=='none'&&style.visibility!=='hidden'&&parent.getClientRects().length)return;
  }
  const label = action.dataset.tooltip || action.getAttribute('aria-label') || action.textContent.replace(/\s+/g, ' ').trim();
  if (!label) return;
  active = action;
  tip.textContent = label;
  action.setAttribute('aria-describedby', [action.getAttribute('aria-describedby'), tip.id].filter(Boolean).join(' '));
  tip.hidden = false;
  tip.showPopover();
  const rect = action.getBoundingClientRect();
  const left = Math.max(8, Math.min(rect.left + (rect.width - tip.offsetWidth) / 2, innerWidth - tip.offsetWidth - 8));
  const above = rect.top - tip.offsetHeight - 8 >= 8;
  tip.style.left = `${left}px`;
  tip.style.top = `${above ? rect.top - tip.offsetHeight - 8 : rect.bottom + 8}px`;
  tip.style.setProperty('--tooltip-arrow', `${Math.max(8, Math.min(tip.offsetWidth - 8, rect.left + rect.width / 2 - left))}px`);
  tip.dataset.placement = above ? 'top' : 'bottom';
}

// Delegation includes pagination and controls created after initial page load.
document.addEventListener('pointerover', event => {
  if (event.pointerType === 'touch') return;
  const action = event.target.closest(selector);
  if (action) show(action);
});
document.addEventListener('pointerout', event => {
  const action = event.target.closest(selector);
  if (action === active && !action?.contains(event.relatedTarget) && !action?.matches(':focus-visible')) hide();
});
document.addEventListener('focusin', event => {
  const action = event.target.closest(selector);
  if (action?.matches(':focus-visible')) show(action);
});
document.addEventListener('focusout', event => { if (event.target.closest(selector) === active) hide(); });
document.addEventListener('click', event => {
  const info = event.target.closest('.dashboard-info');
  if (info && info !== active) show(info);
  else hide();
});
document.addEventListener('keydown', event => { if (event.key === 'Escape') hide(); });
window.addEventListener('scroll', hide, { capture: true, passive: true });
window.addEventListener('resize', hide);
window.addEventListener('pagehide', hide);
