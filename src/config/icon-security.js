import { createHash } from 'node:crypto';
import { restingAttributes } from '@animateicons/vanilla';
import { iconSet } from '../lib/icon-set.js';

// Approve only the library's known static SVG styles, without allowing arbitrary
// inline styles or changing script policy. Hashes follow the registered icon data.
const hashes=new Set();
function visit(node,isRoot=false) {
  const {style}=restingAttributes(node,isRoot);
  if(style)hashes.add(`'sha256-${createHash('sha256').update(style).digest('base64')}'`);
  for(const child of node.children||[])visit(child);
}
Object.values(iconSet).forEach(icon=>visit(icon,true));
export const iconStyleHashes=[...hashes];
