'use strict';
const comics=window.TRIBUNE_COMICS||[];
const comicSeriesKey=id=>id==='fourth-down-and-out'?'gnn-gridiron-national-network':id;

const root=document.getElementById('comicApp');
const params=new URLSearchParams(location.search);
const archiveMode=params.get('view')==='archives';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const link=(id,v)=>'comics.html?series='+encodeURIComponent(id)+(v?'&volume='+v:'');
const archiveLink='comics.html?view=archives';
const home='<a class="comic-back" href="'+archiveLink+'">← Comic Archives</a>';
const newest=s=>[...s.issues].sort((a,b)=>b.volume-a.volume)[0];
async function loadPublished(){try{
const url='https://nlckcelwfcoszbvqyeyr.supabase.co/rest/v1/tribune_live_published_editions?select=id,edition_date,content,published_at&order=published_at.asc,id.asc&limit=100',headers={apikey:'sb_publishable_CrRNQGAZoc6TtT3wFe3sUg_hoYuupy8'},editions=[];
for(let offset=0;;offset+=100){const response=await fetch(url+'&offset='+offset,{headers});if(!response.ok)throw Error('Published comics unavailable');const batch=await response.json();editions.push(...batch);if(batch.length<100)break;}
window.TRIBUNE_PUBLISHED_COMIC_EDITIONS=editions;
for(const e of editions)for(const c of e.content?.comics||[]){
 const key=comicSeriesKey(c.series);
 let target=comics.find(s=>s.id===key);
 if(!target){target={id:key,title:c.series_title||String(c.series).replaceAll('-',' ').replace(/\b\w/g,m=>m.toUpperCase()),description:'Published Tribune comic series.',issues:[]};comics.push(target);}
 if(target.issues.some(i=>i.published_id===c.id))continue;
 const next=Math.max(0,...target.issues.map(i=>i.volume))+1;
 const volume=Number.isInteger(c.volume)&&c.volume>0?c.volume:next;
 target.issues.push({volume,title:c.title,image:c.image_url,published_id:c.id});
}
}catch(err){console.warn(err);}}
async function render(){await loadPublished();const series=comics.find(s=>s.id===comicSeriesKey(params.get('series')));const volume=Number(params.get('volume')||1);
if(!series && archiveMode){
  root.innerHTML='<p class="comics-eyebrow">PERMANENT COLLECTIONS</p><h1 class="comics-title">COMIC ARCHIVES</h1><p class="comics-intro">Choose a series to browse every volume, beginning with Volume 1.</p><div class="comic-series-grid">'+comics.map(s=>'<article class="comic-series-card"><span class="kicker">COMIC SERIES · '+s.issues.length+' ISSUE'+(s.issues.length===1?'':'S')+'</span><h2>'+esc(s.title)+'</h2><p>'+esc(s.description)+'</p><a href="'+link(s.id,1)+'">START FROM VOLUME 1 →</a></article>').join('')+'</div><p><a class="comic-back" href="comics.html">← Read the latest comics</a></p>';
}else if(!series){
  const editions=window.TRIBUNE_PUBLISHED_COMIC_EDITIONS||[];
  const current=[...editions].sort((a,b)=>String(b.published_at).localeCompare(String(a.published_at)))[0];
  const selected=current?.content?.comics?.length?current.content.comics:comics.flatMap(group=>group.issues.filter(issue=>!issue.published_id).slice(0,1).map(issue=>({id:group.id+'-original-'+issue.volume,series:group.id,title:issue.title,image_url:issue.image})));
  const order=localStorage.getItem('tribune-production-featured-comic')||'';let savedOrder=[];try{const ids=JSON.parse(localStorage.getItem('tribune-production-comic-order')||'[]');if(Array.isArray(ids))savedOrder=ids;}catch(_){}if(savedOrder.length)selected.sort((a,b)=>{const ai=savedOrder.indexOf(a.id),bi=savedOrder.indexOf(b.id);return (ai<0?9999:ai)-(bi<0?9999:bi);});else if(order)selected.sort((a,b)=>Number(b.id===order)-Number(a.id===order));const featured=selected.map(c=>{const group=comics.find(s=>s.id===comicSeriesKey(c.series));const issue=group?.issues.find(i=>i.published_id===c.id);return {comic:c,group,issue};});
  const comicsMarkup=featured.length?featured.map(({comic:c,group,issue})=>'<section class="comic-reader comic-feature"><h2>'+esc(group?.title||c.series)+'</h2><p class="comic-meta">'+esc(c.title)+(issue?' · VOLUME '+issue.volume:'')+'</p><figure><img src="'+esc(c.image_url)+'" alt="'+esc(c.title)+'" loading="lazy"><figcaption>'+esc(c.title)+'</figcaption></figure>'+(issue?'<p><a href="'+link(group.id,issue.volume)+'">Browse this comic series →</a></p>':'')+'</section>').join(''):'<p class="comic-unavailable">No comics were selected for the current published edition. Previous comics are preserved in the archives.</p>';
  root.innerHTML='<p class="comics-eyebrow">WALTER DEADMAN · EDITOR</p><h1 class="comics-title">THE OBITUARIES</h1><p class="comics-intro">Comics from the current published Tribune edition'+(current?' · '+esc(current.edition_date):'')+'. Older strips remain in the permanent archives.</p>'+comicsMarkup+'<p><a class="comic-back" href="'+archiveLink+'">Browse all previous comics in the permanent archives →</a></p><section class="comic-feature" id="sunday-huddle"><p class="comics-eyebrow">THE SUNDAY HUDDLE · WEEKLY CROSSWORD</p><h2 class="comics-title">'+esc(current?.content?.crossword?.title||'Fourth & Long')+'</h2><p class="comics-intro">Current edition crossword · Play here or open the full-size puzzle.</p><iframe title="The Sunday Huddle crossword" src="'+(current?.content?.crossword?'published-crossword.html?edition='+encodeURIComponent(current.id):'crossword-1.html.html')+'" style="display:block;width:100%;height:920px;border:2px solid #51402a;background:#f5ecd5" loading="lazy"></iframe><p><a href="'+(current?.content?.crossword?'published-crossword.html?edition='+encodeURIComponent(current.id):'crossword-1.html.html')+'">Open full-size crossword →</a> · <a href="crossword-archives.html">Crossword Archives →</a></p></section>';
}else{
  const issues=[...series.issues].sort((a,b)=>a.volume-b.volume),issue=issues.find(i=>i.volume===volume);
  if(!issue){root.innerHTML=home+'<h1 class="comics-title">'+esc(series.title)+'</h1><p class="comic-unavailable">That volume is not in the archive yet.</p>';}
  else{
    const ix=issues.indexOf(issue),prev=issues[ix-1],next=issues[ix+1];
    root.innerHTML=home+'<p class="comics-eyebrow">THE OBITUARIES · PERMANENT ARCHIVE</p><h1 class="comics-title">'+esc(series.title)+'</h1><p class="comics-intro">VOLUME '+issue.volume+' · “'+esc(issue.title)+'”</p><section class="comic-reader"><figure><img src="'+esc(issue.image)+'" alt="'+esc(series.title)+' volume '+issue.volume+': '+esc(issue.title)+' — six-panel comic" loading="eager"><figcaption>Volume '+issue.volume+' · '+esc(issue.title)+'</figcaption></figure><nav class="comic-nav" aria-label="Comic issue navigation"><span>'+(prev?'<a href="'+link(series.id,prev.volume)+'">← Previous comic</a>':'Volume 1 · First issue')+'</span><span>'+(next?'<a href="'+link(series.id,next.volume)+'">Next comic →</a>':'Latest issue')+'</span></nav></section><h2>All volumes of '+esc(series.title)+'</h2><ol class="comic-issue-list">'+issues.map(i=>'<li><a href="'+link(series.id,i.volume)+'">Volume '+i.volume+': '+esc(i.title)+'</a>'+(i.volume===volume?' · Currently reading':'')+'</li>').join('')+'</ol>';
  }
}

const latestPuzzle=(window.TRIBUNE_PUBLISHED_COMIC_EDITIONS||[]).filter(e=>e.content?.crossword).sort((a,b)=>String(b.published_at).localeCompare(String(a.published_at)))[0];if(latestPuzzle&&!series&&!archiveMode){const area=document.getElementById('sunday-huddle');if(area){const title=latestPuzzle.content.crossword.title;area.querySelector('h2').textContent=title;area.querySelector('.comics-intro').textContent='Latest published crossword · '+latestPuzzle.edition_date+' · Play here or open full size.';const url='published-crossword.html?edition='+encodeURIComponent(latestPuzzle.id);area.querySelector('iframe').src=url;area.querySelector('iframe').title='Published crossword: '+title;area.querySelector('p:last-child').innerHTML='<a href="'+url+'">Open full-size crossword →</a> · <a href="crossword-archives.html">Crossword Archives →</a>';}}
}
function renderPrivateComics(){
 let proof=null;try{if(window.parent!==window&&window.frameElement?.id==='real-front-proof')proof=window.parent.tribunePrivateEditionProof||null;}catch{}
 if(!proof){root.textContent='Private edition proof unavailable. Open the saved edition in the authenticated Edition Manager and click Preview.';return;}
 const selected=proof.comics||[];
 const markup=selected.map(c=>'<section class="comic-reader comic-feature"><h2>'+esc(c.series_title||'Comic')+'</h2><p class="comic-meta">'+esc(c.title)+(c.volume?' · VOLUME '+esc(c.volume):' · PRIVATE DRAFT')+'</p>'+(c.image_url?'<figure><img src="'+esc(c.image_url)+'" alt="'+esc(c.title)+'"><figcaption>'+esc(c.title)+'</figcaption></figure>':'<p class="comic-unavailable">Comic image unavailable in this proof.</p>')+'</section>').join('');
 root.innerHTML='<p class="comics-eyebrow">CONFIDENTIAL EDITORIAL PROOF · NOT PUBLISHED</p><h1 class="comics-title">THE OBITUARIES</h1><p class="comics-intro">Selected comics for the draft edition · '+esc(proof.date)+'</p>'+(markup||'<p class="comic-unavailable">No comics selected for this edition.</p>')+'<section class="comic-feature" id="sunday-huddle"><p class="comics-eyebrow">THE SUNDAY HUDDLE · WEEKLY CROSSWORD</p><h2 class="comics-title">'+esc(proof.crossword?.title||'No crossword selected')+'</h2><p class="comics-intro">Private edition crossword proof.</p></section>';
 if(proof.crossword?.html){const frame=document.createElement('iframe');frame.title='Private crossword proof: '+proof.crossword.title;frame.style.cssText='display:block;width:100%;height:920px;border:2px solid #51402a;background:#f5ecd5';frame.srcdoc=proof.crossword.html;document.getElementById('sunday-huddle').append(frame);}
 else if(proof.crossword?.error){const p=document.createElement('p');p.textContent='Crossword proof unavailable; use Play Private Preview in the Edition Manager.';document.getElementById('sunday-huddle').append(p);}
 for(const a of document.querySelectorAll('a[href]')){const url=new URL(a.getAttribute('href'),location.href);if(url.pathname.endsWith('/index.html')&&!url.searchParams.has('section'))a.href='index.html?editor-proof=1';else if(url.pathname.endsWith('/comics.html'))a.href='comics.html?editor-proof=1';else{a.target='_blank';a.rel='noopener noreferrer';}}
 if(location.hash==='#sunday-huddle')document.getElementById('sunday-huddle').scrollIntoView();
}

if(params.get('editor-proof')==='1')renderPrivateComics();else render().catch(e=>{root.textContent='Could not display the comic pages: '+e.message;});
