const slug = value => String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 90).replace(/-$/, '');

export function exportFilename({ title, preset, from, to, period, span = '1', status, filtered = false, exportedOn, format = 'xlsx' }) {
  const parts = ['tempo', slug(title).replace(/^(?:tempo|loadledger)(?:-|$)/, '') || 'records'];
  if(preset==='allTime') parts.push('all-time');
  else if(preset && /^\d{4}-\d{2}-\d{2}$/.test(from||'') && /^\d{4}-\d{2}-\d{2}$/.test(to||'')) parts.push(from===to?from:from+'-to-'+to);
  else if (/^\d{4}-(0[1-9]|1[0-2])$/.test(period || '')) {
    const start = new Date(period + '-01T00:00:00Z');
    start.setUTCMonth(start.getUTCMonth() - (['1', '3', '6', '12'].includes(String(span)) ? Number(span) - 1 : 0));
    const first = start.toISOString().slice(0, 7);
    parts.push(first === period ? period : first + '-to-' + period);
  } else if (exportedOn) parts.push(slug(exportedOn));
  if (status) parts.push(slug(status));
  if (filtered) parts.push('filtered');
  return parts.filter(Boolean).join('-') + (format === 'pdf' ? '.pdf' : '.xlsx');
}
