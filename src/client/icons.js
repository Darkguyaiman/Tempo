import { defineIcons } from '@animateicons/vanilla';
import { iconSet } from '../lib/icon-set.js';

defineIcons(iconSet);

// Animate when the containing control is hovered or focused, not just the glyph.
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
export function setupIconControls(root=document){
root.querySelectorAll('a,button,summary').forEach(control=>{
  const icons=[...control.querySelectorAll('animate-icons')].filter(icon=>icon.closest('a,button,summary')===control);
  if(!icons.length)return;
  icons.forEach(icon=>icon.setAttribute('is-animated','false'));
  const start=()=>{if(!reducedMotion.matches)icons.filter(icon=>!icon.closest('[hidden]')).forEach(icon=>icon.startAnimation?.());};
  const stop=()=>icons.forEach(icon=>icon.stopAnimation?.());
  control.addEventListener('pointerenter',start);
  control.addEventListener('pointerleave',stop);
  control.addEventListener('focusin',start);
  control.addEventListener('focusout',stop);
  reducedMotion.addEventListener('change',stop);
});



}
setupIconControls();
