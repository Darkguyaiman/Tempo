const viewport = document.createElement('div');
viewport.dataset.slot = 'toast-viewport';
viewport.setAttribute('role', 'region');
viewport.setAttribute('aria-label', 'Notifications');
document.body.append(viewport);
let current, timer;
// Validation may move focus after the toast opens. Return to the latest field,
// rather than the submit button that originally triggered the notification.
document.addEventListener('focusin', event => {
 if (current && !viewport.contains(event.target)) current.origin = event.target;
});

export function dismissToast({immediate = false} = {}) {
 clearTimeout(timer);
 if (!current) return;
 const {element, origin} = current;
 const restore = element.contains(document.activeElement);
 current = null;
 if (immediate || matchMedia('(prefers-reduced-motion: reduce)').matches) element.remove();
 else {
  element.dataset.state = 'closed';
  element.inert = true;
  element.setAttribute('aria-hidden', 'true');
  const cleanup = () => { clearTimeout(fallback); element.remove(); };
  const fallback = setTimeout(cleanup, 450);
  element.addEventListener('animationend', event => {
   if (event.target === element && event.animationName === 'toast-exit') cleanup();
  });
 }
 if (restore && origin?.isConnected && !origin.disabled) origin.focus({preventScroll:true});
}

export function showToast({title, description = '', type = 'error', action}) {
 dismissToast({immediate:true});
 viewport.querySelectorAll('[data-state="closed"]').forEach(element => element.remove());
 const element = document.createElement('div');
 element.dataset.slot = 'toast';
 element.dataset.type = type;
 element.dataset.state = 'open';
 element.setAttribute('role', type === 'error' ? 'alert' : 'status');
 element.setAttribute('aria-atomic', 'true');
 element.tabIndex = -1;
 const icon = type === 'success' ? 'circle-check' : type === 'error' ? 'octagon-x' : type === 'warning' ? 'circle-alert' : 'info';
 element.innerHTML = `<span data-slot="toast-icon" aria-hidden="true"><animate-icons name="${icon}" size="18" is-animated="false"></animate-icons></span><div data-slot="toast-content"><p data-slot="toast-title"></p><p data-slot="toast-description"></p></div><button type="button" data-slot="toast-close" aria-label="Close toast"><animate-icons name="x" size="16" is-animated="false" aria-hidden="true"></animate-icons></button>`;
 element.querySelector('[data-slot=toast-title]').textContent = title;
 const detail = element.querySelector('[data-slot=toast-description]');
 detail.textContent = description;
 detail.hidden = !description;
 if(action){
  const button=document.createElement('button');button.type='button';button.dataset.slot='toast-action';button.textContent=action.label;
  const arrow=document.createElement('animate-icons');arrow.setAttribute('name','chevron-right');arrow.setAttribute('size','14');arrow.setAttribute('is-animated','false');arrow.setAttribute('aria-hidden','true');button.append(arrow);
  button.addEventListener('click',()=>{dismissToast({immediate:true});action.onClick();});
  detail.after(button);
 }
 current = {element, origin:document.activeElement};
 viewport.append(element);
 const pause = () => { if (current?.element === element) clearTimeout(timer); };
 const resume = () => {
  if (current?.element !== element) return;
  pause();
  if (!action && !element.matches(':hover') && !element.contains(document.activeElement)) timer = setTimeout(dismissToast, 5000);
 };
 element.addEventListener('pointerenter', pause);
 element.addEventListener('pointerleave', resume);
 element.addEventListener('focusin', pause);
 element.addEventListener('focusout', () => queueMicrotask(resume));
 element.querySelector('[data-slot=toast-close]').addEventListener('click', dismissToast);
 resume();
 return element;
}
