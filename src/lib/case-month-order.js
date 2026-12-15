// Keep nearby reporting months easy to reach. Prefer past cases when distances tie.
export function orderCaseMonths(months,reference=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Singapore',year:'numeric',month:'2-digit'}).format(new Date())){
  const index=month=>{const [year,value]=month.split('-').map(Number);return year*12+value-1;};
  const current=index(reference);
  return [...months].sort((a,b)=>Math.abs(index(a)-current)-Math.abs(index(b)-current)||a.localeCompare(b));
}
