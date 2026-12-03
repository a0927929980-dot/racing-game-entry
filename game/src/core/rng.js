export function normalizeSeed(seed) {
  if (typeof seed !== 'string') return Number.isFinite(seed) ? seed >>> 0 : 0x6d2b79f5;
  let hash=0x811c9dc5;
  for(let i=0;i<seed.length;i++) hash=Math.imul(hash^seed.charCodeAt(i),0x01000193);
  return hash>>>0;
}
export function createRng(seed=1) {
  let state=normalizeSeed(seed);
  function next() {
    state=(state+0x6d2b79f5)|0;
    let t=Math.imul(state^(state>>>15),1|state);
    t=(t+Math.imul(t^(t>>>7),61|t))^t;
    return ((t^(t>>>14))>>>0)/4294967296;
  }
  const range=(min,max)=>min+next()*(max-min);
  function int(min,max) {
    const lo=Math.ceil(min), hi=Math.floor(max);
    if(!Number.isFinite(min)||!Number.isFinite(max)||hi<lo) throw new RangeError('Invalid integer range');
    return Math.min(hi,Math.floor(range(lo,hi+1)));
  }
  function shuffle(items) {
    const copy=items.slice();
    for(let i=copy.length-1;i>0;i--){
      const j=int(0,i);
      [copy[i],copy[j]]=[copy[j],copy[i]];
    }
    return copy;
  }
  return {next,range,int,shuffle,chance:p=>next()<p,
    pick:items=>Array.isArray(items)&&items.length?items[Math.floor(next()*items.length)]:undefined,
    fork:(salt=0)=>createRng((state^normalizeSeed(salt))>>>0)};
}
