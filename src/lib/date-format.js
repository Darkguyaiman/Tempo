const zone='Asia/Singapore';
const pad=value=>String(value).padStart(2,'0');
export function formatDate(value,fallback='—'){
  if(!value)return fallback;
  const match=String(value).match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/);
  if(match)return `${match[3]}/${match[2]}/${match[1]}`;
  if(value instanceof Date&&!Number.isNaN(value.getTime()))return new Intl.DateTimeFormat('en-GB',{timeZone:zone,day:'2-digit',month:'2-digit',year:'numeric'}).format(value);
  return fallback;
}
export function formatMonth(value,fallback='—'){
  const match=String(value??'').match(/^(\d{4})-(\d{2})$/);return match?`${match[2]}/${match[1]}`:fallback;
}
export function formatDateTime(value,fallback='—'){
  if(!value)return fallback;
  // MySQL dateStrings are already in the application's UTC+8 session timezone.
  const local=String(value).match(/^(\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/);
  if(local){const hour=Number(local[2]);return `${formatDate(local[1])} ${hour%12||12}:${local[3]} ${hour>=12?'PM':'AM'}`;}
  const date=value instanceof Date?value:new Date(value);if(Number.isNaN(date.getTime()))return fallback;
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:zone,day:'2-digit',month:'2-digit',year:'numeric',hour:'numeric',minute:'2-digit',hour12:true}).formatToParts(date).map(p=>[p.type,p.value]));
  return `${parts.day}/${parts.month}/${parts.year} ${Number(parts.hour)}:${parts.minute} ${parts.dayPeriod.toUpperCase()}`;
}
export function formatAuditDetails(value){
  if(Array.isArray(value))return value.map(formatAuditDetails);
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,typeof item==='string'&&/(?:_on|_at|date|period)$/.test(key)?(/^\d{4}-\d{2}$/.test(item)?formatMonth(item):/^\d{4}-\d{2}-\d{2}$/.test(item)?formatDate(item):/^\d{4}-\d{2}-\d{2}[T ]/.test(item)?formatDateTime(item):item):formatAuditDetails(item)]));
  return value;
}
export function parseDisplayDate(value,monthOnly=false){
  const match=String(value).match(monthOnly?/^(\d{2})\/(\d{4})$/:/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if(!match)return '';
  const year=Number(match[monthOnly?2:3]),month=Number(match[monthOnly?1:2]),day=monthOnly?1:Number(match[1]);
  if(year<1000||year>9999||month<1||month>12||day<1||day>new Date(Date.UTC(year,month,0)).getUTCDate())return '';
  return `${year}-${pad(month)}${monthOnly?'':'-'+pad(day)}`;
}
