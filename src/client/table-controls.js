import { showToast } from './toast.js';
import {orderCaseMonths} from '../lib/case-month-order.js';
import {pageNumbers} from '../lib/pagination.js';
import { setupFilterDrawers } from './filter-drawer.js';
import { enhanceSelects } from './select.js';
import { exportFilename } from '../lib/export-filename.js';
const icon = name => `<animate-icons name="${name}" size="18" aria-hidden="true"></animate-icons>`;
export function setupTableControls(root = document) {
const lifecycle = new AbortController();
// Keep the original GET form and its server-side query parameters intact.
for (const form of root.querySelectorAll('form.filter-bar')) {
  form.classList.add('records-filters');
  const row = document.createElement('div'); row.className = 'filter-search-row';
  const fields = document.createElement('div'); fields.className = 'filter-fields';
  for (const field of [...form.querySelectorAll('.filter-field')]) {
    if (field.classList.contains('filter-search')) row.append(field);
    else fields.append(field);
  }
  const submit = form.querySelector('[type=submit]');
  if (row.children.length) { submit.className = 'icon-button table-action'; submit.setAttribute('aria-label', 'Search'); submit.innerHTML = icon('search'); row.append(submit); } else submit?.remove();
  const reset = form.querySelector('.button-clear-filters');
  if (reset) { reset.dataset.clearFilters = ''; reset.hidden = true; reset.className = 'icon-button table-action'; reset.setAttribute('aria-label', 'Clear search and filters'); reset.innerHTML = icon('rotate-ccw'); row.append(reset); }
  const unified=form.closest('[data-server-controls]');
  if(unified){const exportLink=unified.querySelector('a.export-excel');if(exportLink)row.append(exportLink);}
  form.append(row, fields);
}
for (const [index, table] of [...root.querySelectorAll('.table-wrap table')].entries()) {
  if(table.hasAttribute('data-controls-skip'))continue;
  const wrap = table.closest('.table-wrap');
  const rows = [...(table.tBodies[0]?.rows || [])];
  const headings = [...(table.tHead?.rows[0]?.cells || [])];
  const existingForm=wrap.previousElementSibling?.matches('[data-table-controls]')?wrap.previousElementSibling:null;
  const form = existingForm || document.createElement('form');
  form.className = 'records-filters table-controls';
  if(!existingForm)form.innerHTML = `<div class="filter-search-row"><label class="table-search"><span class="sr-only">Search this table</span><input type="search" placeholder="Search records…" aria-label="Search this table"></label><button class="icon-button table-action" type="submit" aria-label="Search">${icon('search')}</button><button class="icon-button table-action" type="button" aria-label="Clear search and filters" data-clear-filters hidden>${icon('rotate-ccw')}</button></div><div class="filter-fields"></div>`;
  const searchInput=form.querySelector('.table-search input');searchInput.name=`table_search_${index}`;searchInput.setAttribute('aria-label',`Search table ${index+1}`);
  form.removeAttribute('inert');
  const fields = form.querySelector('.filter-fields');
  const filters = [];
  for (const [column, heading] of headings.entries()) {
    const month = heading.dataset.filter === 'month';
    const cellValue = row => month ? (row.cells[column]?.dataset.month || '') : row.cells[column]?.textContent.trim();
    const label = month ? 'Case month' : heading.textContent.trim();
    if (!label || heading.dataset.filter === 'none' || /actions|status \/ action/i.test(label)) continue;
    const distinctValues = [...new Set(rows.map(cellValue).filter(Boolean))];
    const values = month ? orderCaseMonths(distinctValues) : distinctValues.sort();
    const field = document.createElement('label'); field.className = 'filter-field';
    const caption = document.createElement('span'); caption.textContent = label;
    const control = document.createElement('input'); control.name = `column_${column}`; control.type = 'search'; control.placeholder = `Filter ${label.toLowerCase()}…`;
    let input = control;
    if (month || heading.dataset.filter === 'select' || (/status|state|role|type|eligibility|verification|payment|category|hospital|procedure/i.test(label) && values.length <= 40)) {
      input = document.createElement('select'); input.name = control.name;
      input.append(new Option(month ? 'All months' : `All ${label.toLowerCase()}`, ''));
      for (const value of values) input.append(new Option(month ? new Intl.DateTimeFormat('en', {month:'long', year:'numeric', timeZone:'UTC'}).format(new Date(value + '-01T00:00:00Z')) : value, value));
    }
    field.append(caption, input); fields.append(field); filters.push({ column, input, month });
  }
  if(!wrap.closest('[data-server-controls]'))wrap.before(form);
  let page = 0;
  const pageSize = table.hasAttribute('data-paginate') ? 10 : Infinity;
  const footer = wrap.nextElementSibling?.matches('[data-table-pagination]')?wrap.nextElementSibling:document.createElement('div'); footer.className = 'pagination';footer.removeAttribute('aria-hidden');
  const summary = document.createElement('span'); summary.setAttribute('role', 'status');
  const controls = document.createElement('div'); controls.className = 'pagination-controls';
  const previous = document.createElement('button'); previous.type = 'button'; previous.className = 'button button-small'; previous.innerHTML = icon('chevron-left'); previous.setAttribute('aria-label','Previous page');
  const next = previous.cloneNode(true); next.innerHTML = icon('chevron-right');next.setAttribute('aria-label','Next page');
  const numbers=document.createElement('span');numbers.className='page-numbers';controls.append(previous,numbers,next); footer.replaceChildren(summary, controls); wrap.after(footer);
  let query = '', applied = [], exportRows=rows;
  const exportButton=form.querySelector('.export-excel')||document.createElement('button');exportButton.type='button';exportButton.className='button export-excel';exportButton.setAttribute('aria-label','Export Excel');exportButton.title='Export Excel';exportButton.innerHTML=icon('file-spreadsheet');
  if(!location.pathname.startsWith('/reports')&&!wrap.closest('.panel')?.querySelector('a[href*=".xlsx"]'))form.querySelector('.filter-search-row').append(exportButton);
  exportButton.addEventListener('click',async()=>{
    exportButton.disabled=true;
    try {
      const columns=headings.map((h,i)=>({h,i})).filter(({h})=>h.dataset.export!=='false'&&!h.classList.contains('table-actions')&&!/^actions$/i.test(h.textContent.trim()));
      const pageTitle=document.querySelector('.page-header h1')?.textContent.trim()||document.querySelector('h1')?.textContent.trim()||'Records';
      const tableTitle=wrap.closest('.panel')?.querySelector('h2')?.textContent.trim();
      const title=(root.querySelectorAll('.table-wrap table').length>1&&tableTitle&&!pageTitle.toLowerCase().includes(tableTitle.toLowerCase())?pageTitle+' - '+tableTitle:pageTitle).slice(0,120);
      // Read applied server filters from the URL, rather than unsaved drawer edits.
      const params=new URLSearchParams(location.search);
      const serverForm=document.querySelector('form.filter-bar');
      const period=params.get('period')||serverForm?.querySelector('[name=period]')?.defaultValue;
      const span=params.get('span')||serverForm?.querySelector('[name=span] option[selected]')?.value||'1';
      const dateForm=document.querySelector('[data-date-filter-form]');
      const context={...(period?{period,span}:{}),...(!period&&dateForm?{preset:params.get('preset')||dateForm.dataset.appliedPreset,from:dateForm.dataset.appliedFrom,to:dateForm.dataset.appliedTo}:{}),status:params.get('status')||'',filtered:Boolean(params.get('search')||query||applied.some(({value})=>value))};
      const cellText=cell=>{
        const copy=cell?.cloneNode(true);if(!copy)return '';
        copy.querySelectorAll('button,form,.icon-button,animate-icons,[data-export="false"]').forEach(element=>element.remove());
        return copy.textContent.replace(/\s+/g,' ').trim();
      };
      const response=await fetch('/exports/table.xlsx',{method:'POST',headers:{'Content-Type':'application/json','x-csrf-token':document.querySelector('[name=_csrf]').value},body:JSON.stringify({title,context,headers:columns.map(({h})=>h.textContent.trim().replace(/^status\s*\/\s*actions?$/i,'Status')),rows:exportRows.map(row=>columns.map(({i})=>cellText(row.cells[i])))})});
      if(!response.ok)throw Error('Export failed. Reload and try again.');
      const url=URL.createObjectURL(await response.blob());
      const a=document.createElement('a');a.href=url;
      const disposition=response.headers.get('Content-Disposition')||'';
      a.download=disposition.match(/filename="([^"]+)"/i)?.[1]||disposition.match(/filename=([^;\s]+)/i)?.[1]||exportFilename({title,...context});
      a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(error){showToast({title:error.message});}finally{exportButton.disabled=false;}
  });

  function render() {
    const matches = rows.filter(r => r.textContent.toLowerCase().includes(query) && applied.every(({column, value, exact, month}) => !value || (month ? r.cells[column]?.dataset.month === value : exact ? r.cells[column]?.textContent.trim().toLowerCase() === value : r.cells[column]?.textContent.toLowerCase().includes(value))));
    exportRows=matches;
    const matchingRows = new Set(matches);
    rows.forEach(r => { r.hidden = true; r.dataset.printMatch = String(matchingRows.has(r)); });
    const start = Number.isFinite(pageSize) ? page * pageSize : 0;
    matches.slice(start, Number.isFinite(pageSize) ? start + pageSize : undefined).forEach(r => { r.hidden = false; });
    summary.textContent = matches.length ? `Showing ${start + 1}–${Math.min(start + pageSize, matches.length)} of ${matches.length} records` : 'No matching records';
    controls.hidden = matches.length <= pageSize;
    previous.disabled = page === 0; next.disabled = start + pageSize >= matches.length;
    numbers.replaceChildren();const total=Number.isFinite(pageSize)?Math.ceil(matches.length/pageSize):1;
    for(const n of pageNumbers(page,total)){const button=document.createElement(n==='…'?'span':'button');button.textContent=n==='…'?n:String(n+1);if(n!=='…'){button.type='button';button.className='button button-small page-number';button.setAttribute('aria-label','Page '+(n+1));if(n===page)button.setAttribute('aria-current','page');button.addEventListener('click',()=>{page=n;render();});}numbers.append(button);}

    table.dispatchEvent(new CustomEvent('table:render', {bubbles:true}));
  }
  function apply() {
    query = form.querySelector('input[type=search]').value.trim().toLowerCase();
    applied = filters.map(({column, input, month}) => ({column, month, value: input.value.trim().toLowerCase(), exact: input.tagName === 'SELECT'}));
    page = 0; render();
    form.dispatchEvent(new Event('input', { bubbles: true }));
  }
  form.addEventListener('submit', event => { event.preventDefault(); if (!form.querySelector('dialog[open]')) apply(); });
  form.querySelector('.table-search input').addEventListener('input', apply);
  form.querySelector('[data-clear-filters]').addEventListener('click', () => {
    form.reset(); form.querySelectorAll('select').forEach(s => s.dispatchEvent(new Event('change', {bubbles:true}))); apply();
  });
  previous.addEventListener('click', () => { page--; render(); });
  next.addEventListener('click', () => { page++; render(); });
  render();
}
setupFilterDrawers(root, lifecycle.signal);
root.querySelectorAll('select').forEach(s => s.setAttribute('data-custom-select', ''));
enhanceSelects(root);
return () => lifecycle.abort();
}
setupTableControls();
