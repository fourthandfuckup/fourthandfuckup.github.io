export function validatePuzzle(p){
 if(!p||!Array.isArray(p.grid)||p.grid.length!==15||!Array.isArray(p.clues))throw new Error('Expected grid and clues arrays.');
 const n=p.grid.length;if(p.grid.some(row=>typeof row!=='string'||row.length!==n||!/^[A-Z#]+$/.test(row)))throw new Error('Grid must be 15 × 15, using uppercase letters and # for blocks.');
 if(!p.clues.length)throw new Error('Add at least one clue.');
 for(const q of p.clues){
  if(!Number.isInteger(q.n)||!Number.isInteger(q.r)||!Number.isInteger(q.c)||!['A','D'].includes(q.d)||typeof q.clue!=='string'||!q.clue.trim()||typeof q.answer!=='string'||!/^[A-Z]+$/.test(q.answer))throw new Error('Each clue needs n, r, c, d, clue and uppercase answer.');
  for(let i=0;i<q.answer.length;i++){const r=q.r+(q.d==='D'?i:0),c=q.c+(q.d==='A'?i:0);if(r<0||c<0||r>=n||c>=n||p.grid[r][c]!==q.answer[i])throw new Error('Clue '+q.n+' does not match the answer grid.');}
 }
 const starts={},ids=new Set(),covered=new Set();
 for(const q of p.clues){const k=q.r+','+q.c;if(q.n<1||ids.has(q.d+q.n)||(starts[k]!==undefined&&starts[k]!==q.n))throw Error('Conflicting clue numbering.');ids.add(q.d+q.n);starts[k]=q.n;for(let i=0;i<q.answer.length;i++)covered.add((q.r+(q.d==='D'?i:0))+','+(q.c+(q.d==='A'?i:0)));}
 for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(p.grid[r][c]!=='#'&&!covered.has(r+','+c))throw Error('Unclued playable square '+r+','+c);
 return {...p,starts};
}

export function preparePlayer(html,p,title,id){const data=validatePuzzle(p);const safe=String(title).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));html=html.replaceAll('Fourth &amp; Long',safe).replace('22 CLUES',data.clues.length+' CLUES').replaceAll('tribune_sunday_huddle_1','tribune_sunday_huddle_'+encodeURIComponent(id));const a=html.indexOf('const DATA='),b=html.indexOf(';\nconst grid=',a);if(a<0||b<0)throw Error('Crossword player format changed.');return html.slice(0,a)+'const DATA='+JSON.stringify(data).replace(/</g,'\\u003c')+html.slice(b);}
