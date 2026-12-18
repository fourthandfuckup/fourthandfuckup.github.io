// One approved individual-article renderer for both publishing systems.
import {mountCommunity} from './article-community.js?v=2';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function renderPublishedArticle(root,a,db,fallbackCategory=''){
 document.title=a.headline+' | The Fourth & Fuckup Tribune';
 const date=new Date(a.edition_date?a.edition_date+'T12:00:00':a.published_at).toLocaleDateString('en-CA',{year:'numeric',month:'long',day:'numeric'});
 const paragraphs=String(a.story||'').split(/\n\s*\n/).filter(Boolean).map(p=>p.startsWith('## ')?'<h2>'+esc(p.slice(3))+'</h2>':'<p>'+esc(p).replace(/\n/g,'<br>')+'</p>').join('');
 root.innerHTML='<span class="kicker">TRIBUNE EXCLUSIVE · '+esc((a.categories||[]).join(' · ')||fallbackCategory)+'</span><h1>'+esc(a.headline)+'</h1><p class="deck">'+esc(a.summary)+'</p><p class="byline">BY '+esc(a.author)+' · '+esc(date)+'</p>'+(a.image_url?'<figure style="margin:20px 0"><img src="'+esc(a.image_url)+'" alt="Illustration for '+esc(a.headline)+'" style="width:100%;height:auto;max-height:650px;object-fit:contain"></figure>':'')+'<div class="article-body">'+paragraphs+'</div><div class="article-share"><button type="button" id="shareStandalone">SHARE THIS INVESTIGATION ↗</button><span id="shareStatus"></span></div>';
 mountCommunity(root,a.source_draft_id||a.id,db);
 document.getElementById('shareStandalone').onclick=async()=>{try{if(navigator.share)await navigator.share({title:a.headline,url:location.href});else{await navigator.clipboard.writeText(location.href);document.getElementById('shareStatus').textContent=' Link copied.';}}catch(e){if(e.name!=='AbortError')document.getElementById('shareStatus').textContent=' Copy the link from your address bar.';}};
}
