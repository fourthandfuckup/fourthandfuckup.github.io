/* Shared public, private proof and archive renderer. No editorial access here. */
(function (root) {
 'use strict';
 const AUTHOR='Frank “The Hammer” Haggerty';
 const FIELDS='id,headline,body,author,related_title,related_href,status,published_at,updated_at';
 const safeHref = href => typeof href==='string' && /^(?:article\.html\?id=[a-zA-Z0-9_-]+|standalone-article\.html\?id=[a-zA-Z0-9_-]+|preview-editions\.html\?edition=[a-zA-Z0-9_-]+&article=[a-zA-Z0-9_-]+)$/.test(href);
 function latest(rows) {
  return (rows||[]).filter(b=>b.status==='published'&&b.published_at)
   .sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at)||String(b.id).localeCompare(String(a.id))).slice(0,3);
 }
 function node(tag,text,cls) {const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;}
 function card(b) {
  const article=node('article',null,'newsroom-brief');
  article.append(node('h3',b.headline||'Untitled brief'));
  if(b.published_at){const date=new Date(b.published_at);if(!isNaN(date)){const t=node('time',date.toLocaleDateString('en-CA',{year:'numeric',month:'long',day:'numeric',timeZone:'America/Edmonton'}),'brief-date');t.dateTime=date.toISOString();article.append(t);}}
  else article.append(node('p','Unpublished preview','brief-date'));
  article.append(node('p',b.body||'','brief-body'),node('p','— '+(b.author||AUTHOR),'brief-author'));
  if(b.related_title&&safeHref(b.related_href)){
   const link=node('div',null,'brief-related');const a=node('a','Read the full investigation →');a.href=b.related_href;
   link.append(node('p','FROM THE ARCHIVES','kicker'),node('p',b.related_title,'brief-related-title'),a);article.append(link);
  }
  return article;
 }
 function section(rows){if(!rows?.length)return null;const s=node('section',null,'newsroom-briefs');s.setAttribute('aria-label','Newsroom Briefs');s.append(node('h2','Newsroom Briefs','side-heading'),...rows.map(card));return s;}
 function mount(rows,preview=false){
  const sidebar=document.querySelector('.front-layout > .sidebar'),main=document.querySelector('.front-layout > section');
  if(!sidebar||!main)return;
  const group=section(preview?rows:latest(rows));if(!group)return;
  const media=matchMedia('(max-width:760px)');
  function place(){if(media.matches){const bulletin=[...main.querySelectorAll('.weekly-strip')].find(x=>x.querySelector('h2')?.textContent.includes('BENCHWARMER BULLETIN'));if(bulletin)bulletin.before(group);else{const navigation=main.querySelector('.bottom-grid');if(navigation)navigation.before(group);else main.append(group);}}else{const tip=sidebar.querySelector('.front-lower-tip');if(tip)tip.after(group);else sidebar.append(group);}}
  place();media.addEventListener('change',()=>{if(group.isConnected)place();});
 }
 root.TribuneBriefs={AUTHOR,FIELDS,safeHref,latest,card,section,mount};
})(typeof window==='undefined'?globalThis:window);
