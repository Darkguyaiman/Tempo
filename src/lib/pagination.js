export function pageNumbers(current,total){
 const values=[...new Set([0,total-1,current-1,current,current+1].filter(n=>n>=0&&n<total))].sort((a,b)=>a-b);const result=[];
 for(const n of values){if(result.length&&n-result.at(-1)>1)result.push('…');result.push(n);}return result;
}
