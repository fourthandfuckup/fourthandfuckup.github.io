import {mountBriefEditor,getEditionBriefs} from './newsroom-brief-editor.js?v=1';
import {validatePuzzle,preparePlayer} from './crossword-compat.js?v=3';
import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
const db=createClient('https://nlckcelwfcoszbvqyeyr.supabase.co','sb_publishable_CrRNQGAZoc6TtT3wFe3sUg_hoYuupy8');
const $=id=>document.getElementById(id);let user=null,current=null,articles=[],editions=[],comics=[],puzzles=[],briefUI=null;
function roman(n){let s='';for(const [v,t] of [[1000,'M'],[900,'CM'],[500,'D'],[400,'CD'],[100,'C'],[90,'XC'],[50,'L'],[40,'XL'],[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']])while(n>=v){s+=t;n-=v;}return s;}
function proof(){let d=$('date').value;let date=d?new Date(d+'T12:00:00').toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric'}).toUpperCase():'CHOOSE PUBLICATION DATE';$('masthead-proof').textContent='VOL. '+roman(Number($('volume').value)||1)+' · NO. '+String(Number($('issue').value)||1).padStart(3,'0')+' — '+date;}
function msg(t){$('status').textContent=t;}
function setSaveFeedback(t){const el=$('edition-save-feedback');if(el)el.textContent=t;}
async function articlesLoad(){let {data,error}=await db.from('tribune_prod_article_drafts').select('id,headline').order('updated_at',{ascending:false});if(error){msg('Could not load articles: '+error.message);return;}articles=data||[];for(let key of ['main','secondary','left','right']){let select=$(key);if(!select)continue;let previous=select.value;select.replaceChildren(new Option('— None —',''));for(let a of articles)select.add(new Option(a.headline||'Untitled article',a.id));select.value=articles.some(a=>a.id===previous)?previous:'';}}
function secondaryKey(id){return 'tribune-secondary-headline:'+id;}
function savedSecondary(id){try{return localStorage.getItem(secondaryKey(id))||'';}catch{return '';}}
function storeSecondary(id,value){try{if(value)localStorage.setItem(secondaryKey(id),value);else localStorage.removeItem(secondaryKey(id));}catch(e){msg('Could not save secondary headline in this browser: '+e.message);}}
function clear(){current=null;briefUI?.setIds([]);queueMicrotask(renderPublishedComicChoices);document.dispatchEvent(new CustomEvent('tribune:edition-layout-switch',{detail:{id:null}}));$('title').value='New Edition';$('volume').value=1;$('issue').value=2;$('date').value='';$('comics').value='';$('crossword').value='';for(let k of ['main','secondary','left','right'])if($(k))$(k).value='';document.querySelectorAll('.comic-check').forEach(c=>c.checked=false);updateComicSlots();$('puzzle-select').value='';proof();msg('New unsaved edition.');}
async function openEdition(e){current=e.id;briefUI?.setIds(e.newsroom_brief_ids||[]);queueMicrotask(renderPublishedComicChoices);document.dispatchEvent(new CustomEvent('tribune:edition-layout-switch',{detail:{id:e.id}}));$('title').value=e.title;$('volume').value=e.volume_number;$('issue').value=e.issue_number;$('date').value=e.edition_date;$('main').value=e.main_article_id||'';if($('secondary'))$('secondary').value=savedSecondary(e.id);$('left').value=e.bulletin_left_id||'';$('right').value=e.bulletin_right_id||'';$('comics').value=e.comics_notes||'';$('crossword').value=e.crossword_notes||'';$('puzzle-select').value=e.crossword_draft_id||'';await loadEditionComics(e.id);proof();msg('Opened saved edition.');scrollTo({top:0,behavior:'smooth'});}
async function rehearseEdition(e){
 if(!user)return msg('Sign in to run a private edition rehearsal.');
 if(!confirm('STEP 1 OF 2 — Open a browser-only test publication for '+e.title+'? No public database or live website changes will be made.'))return;
 if(!confirm('STEP 2 OF 2 — FINAL APPROVAL: Display the selected saved draft as a reader-style test issue in this browser? This is NOT a publicly accessible publication.'))return;
 try{
  await previewEdition(e);
  const proof=$('edition-proof');
  proof.scrollIntoView({behavior:'smooth',block:'start'});
  const status=document.createElement('p');
  status.style.cssText='padding:14px;border:2px solid #5d3f22;background:#fff3d9;font-weight:bold';
  status.textContent='BROWSER-ONLY TEST PUBLICATION — '+e.title+'. The reader proof below uses the saved draft. Links inside the existing front-page iframe may still lead to older published content. Nothing was written to public tables.';
  proof.prepend(status);
  msg('Browser-only rehearsal opened for '+e.title+'. Public publication remains locked.');
 }catch(error){msg('Could not open rehearsal: '+(error.message||error));}
}
async function editionsLoad(){let {data,error}=await db.from('tribune_prod_editions').select('*').order('updated_at',{ascending:false});if(error){msg('Could not load editions: '+error.message);return;}editions=data||[];let root=$('saved');root.replaceChildren();if(!editions.length){root.textContent='No saved editions yet.';return;}for(let e of editions){let wrap=document.createElement('div');wrap.className='saved';let title=document.createElement('strong');title.textContent='VOL. '+roman(e.volume_number)+' · NO. '+String(e.issue_number).padStart(3,'0')+' — '+e.title;let info=document.createElement('p');info.textContent=e.edition_date+' · PRIVATE DRAFT';let open=document.createElement('button');open.textContent='OPEN';open.onclick=()=>openEdition(e);let previewButton=document.createElement('button');previewButton.textContent='PREVIEW';previewButton.onclick=()=>previewEdition(e);let rehearse=document.createElement('button');rehearse.textContent='TEST PUBLICATION (THIS BROWSER ONLY)';rehearse.onclick=()=>rehearseEdition(e);let publish=document.createElement('button');publish.textContent='PUBLISH EDITION TO LIVE NEWSPAPER';publish.onclick=()=>publishPreview(e);let del=document.createElement('button');del.textContent='DELETE';del.onclick=async()=>{if(!confirm('Delete this private edition draft?'))return;let {error}=await db.from('tribune_prod_editions').delete().eq('id',e.id).eq('editor_id',user.id);if(error)return msg(error.message);if(current===e.id)clear();storeSecondary(e.id,'');await editionsLoad();msg('Edition deleted.');};wrap.append(title,info,open,previewButton,rehearse,publish,del);root.append(wrap);}}
async function save(){setSaveFeedback('Saving…');if(!user)return msg('Sign in first.');if(selectedComicIds().length>4){setSaveFeedback('Choose at most four comics.');return msg('Choose at most four comics, including reused strips.');}if(!$('date').value)return msg('Choose a publication date.');let ids=['main','secondary','left','right'].map(k=>$(k)?.value).filter(Boolean);if(new Set(ids).size!==ids.length)return msg('Choose a different article for each front-page position.');let v=Number($('volume').value),n=Number($('issue').value);if(!Number.isInteger(v)||v<1||v>999||!Number.isInteger(n)||n<1||n>9999)return msg('Enter a valid volume and issue number.');let row={editor_id:user.id,title:$('title').value.trim(),edition_date:$('date').value,volume_number:v,issue_number:n,main_article_id:$('main').value||null,bulletin_left_id:$('left').value||null,bulletin_right_id:$('right').value||null,comics_notes:$('comics').value,crossword_notes:$('crossword').value,crossword_draft_id:$('puzzle-select').value||null,updated_at:new Date().toISOString()};if(briefUI?.ready)row.newsroom_brief_ids=briefUI.ids();$('save').disabled=true;let result=current?await db.from('tribune_prod_editions').update(row).eq('id',current).eq('editor_id',user.id).select().single():await db.from('tribune_prod_editions').insert(row).select().single();$('save').disabled=false;if(result.error){setSaveFeedback('Save failed — '+result.error.message);return msg('Save failed: '+result.error.message);}current=result.data.id;if($('secondary'))storeSecondary(current,$('secondary').value);document.dispatchEvent(new CustomEvent('tribune:edition-layout-save',{detail:{id:current}}));const assignmentError=await saveEditionComics(current);await editionsLoad();setSaveFeedback(assignmentError?'Saved with comic assignment error: '+assignmentError:'Saved! Private edition draft updated.');msg(assignmentError?'Edition saved, but comic assignment failed: '+assignmentError:'Edition and selected comics saved privately. Nothing has been published.');}
// Private, portable edition package. This action never publishes or changes Supabase.
async function exportReleasePackage(){
 const button=$('export-release-package');
 if(!user)return msg('Sign in to export private edition drafts.');
 if(!current)return msg('Save and reopen an edition before exporting its complete package.');
 const edition=editions.find(x=>x.id===current);
 if(!edition)return msg('Could not locate the saved edition. Refresh Saved Edition Drafts.');
 button.disabled=true;msg('Building private edition package…');
 try{
 const layoutKeys=['tribune-production-department-headlines','tribune-production-department-draft-ids','tribune-production-department-supporting'];
 const stored=JSON.parse(localStorage.getItem('tribune-production-edition-layout:'+current)||'null');
 const layout={};for(const key of layoutKeys){let value=stored?.[key];if(!value){try{value=JSON.parse(localStorage.getItem(key)||'{}')}catch{value={}}}layout[key]=value;}
 const ids=new Set([edition.main_article_id,edition.bulletin_left_id,edition.bulletin_right_id].filter(Boolean));
 for(const id of Object.values(layout['tribune-production-department-draft-ids']||{}))if(id)ids.add(id);
 for(const items of Object.values(layout['tribune-production-department-supporting']||{}))if(Array.isArray(items))for(const a of items)if(a.id)ids.add(a.id);
 const {data:rows,error}=ids.size?await db.from('tribune_prod_article_drafts').select('id,headline,author,summary,story,categories,image_path,placement').in('id',[...ids]):{data:[],error:null};
 if(error)throw Error('Could not retrieve articles: '+error.message);
 const found=new Set((rows||[]).map(a=>a.id)),missing=[...ids].filter(id=>!found.has(id));
 if(missing.length)throw Error(missing.length+' assigned draft(s) are missing. Export stopped so no incomplete package is mistaken for a complete edition.');
 const images={};for(const a of rows||[]){if(!a.image_path)continue;const {data:file,error:imageError}=await db.storage.from('tribune-draft-images').download(a.image_path);if(imageError||!file)throw Error('Could not include image for '+a.headline+': '+(imageError?.message||'file missing'));images[a.id]=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Image read failed'));reader.readAsDataURL(file);});}
 const {data:links,error:linkError}=await db.from('tribune_prod_edition_comics').select('comic_id').eq('edition_id',current);if(linkError)throw Error('Could not retrieve comic assignments: '+linkError.message);
 const comicIds=(links||[]).map(x=>x.comic_id),comicRows=[];
 if(comicIds.length){const {data:foundComics,error:comicError}=await db.from('tribune_prod_comic_drafts').select('id,series,title,image_path').in('id',comicIds);if(comicError)throw Error('Could not retrieve comics: '+comicError.message);
 for(const c of foundComics||[]){const {data:file,error:imgError}=await db.storage.from('tribune-comic-drafts').download(c.image_path);if(imgError||!file)throw Error('Could not include comic '+c.title);const image=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Comic image read failed'));reader.readAsDataURL(file);});comicRows.push({...c,image});}
 if(comicRows.length!==comicIds.length)throw Error('One or more selected comics are missing.');
 }
 const newsroomBriefs=await getEditionBriefs(db,edition.newsroom_brief_ids||[]);
 const payload={format:'tribune-private-edition-release-package',version:1,exported_at:new Date().toISOString(),publication_status:'PRIVATE_UNPUBLISHED',edition,layout,articles:rows,article_images:images,newsroom_briefs:newsroomBriefs,comics:comicRows,comic_order:comicIds,crossword_draft_id:edition.crossword_draft_id||null,notes:'This package is a private export. It does not publish an edition. Crossword content is referenced by ID, not embedded.'};
 const blob=new Blob([JSON.stringify(payload)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');
 link.href=url;link.download='tribune-private-edition-'+String(edition.volume_number)+'-'+String(edition.issue_number)+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
 msg('Private edition package downloaded: '+rows.length+' articles and '+comicRows.length+' comics. Keep the file private; it includes unpublished stories and images. Nothing was published.');
 }catch(e){msg('Export failed: '+(e?.message||e));}finally{button.disabled=false;}
}
$('export-release-package').addEventListener('click',exportReleasePackage);
async function auth(){const {data:{user:u},error}=await db.auth.getUser();user=error?null:u;if(user){let {data:editor,error:ee}=await db.from('tribune_editors').select('user_id').eq('user_id',user.id).maybeSingle();if(ee||!editor){await db.auth.signOut();user=null;}}$('workspace').hidden=!user;$('auth-form').hidden=!!user;$('signout').hidden=!user;$('auth-message').textContent=user?'Signed in as '+user.email:'Sign in with your authorised Tribune email.';if(user){briefUI=mountBriefEditor($('edition-brief-editor'),db,user,{edition:true});await loadComicSeries();await Promise.allSettled([articlesLoad(),editionsLoad(),loadComics(),loadPuzzles()]).then(results=>results.forEach((r,i)=>{if(r.status==='rejected'){console.error('Edition library load failed',i,r.reason);if(i===3)$('puzzle-status').textContent='Could not load puzzles: '+r.reason.message;}}));}else{briefUI=null;$('edition-brief-editor').replaceChildren();}}
$('signin').onclick=async()=>{let email=$('email').value.trim();if(!email)return;$('auth-message').textContent='Sending link…';let {error}=await db.auth.signInWithOtp({email,options:{shouldCreateUser:false,emailRedirectTo:location.origin+location.pathname}});$('auth-message').textContent=error?'Sign-in failed: '+error.message:'Check your email for the secure sign-in link.';};
$('signout').onclick=async()=>{await db.auth.signOut();user=null;await auth();};
$('save').onclick=save;$('new').onclick=clear;$('refresh-articles').onclick=articlesLoad;for(let id of ['volume','issue','date'])$(id).addEventListener('input',proof);proof();
const comicBucket='tribune-comic-drafts';
let comicSeries=[];
function seriesId(id){return id==='gnn-gridiron-national-network'?'fourth-down-and-out':id;}
function seriesName(id){return comicSeries.find(s=>s.id===seriesId(id))?.title||String(id||'').replaceAll('-',' ');}
const slugSeries=title=>title.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
async function loadComicSeries(selectId){
 const select=$('comic-series'),register=$('register-comic-series'),upload=$('upload-comic');
 const previous=selectId||select.value;select.disabled=true;register.disabled=true;upload.disabled=true;
 try{
  const {data,error}=await db.from('tribune_comic_series').select('id,title,first_live_volume').order('created_at',{ascending:true}).order('id',{ascending:true});
  if(error)throw error;
  comicSeries=data||[];
  const originals=['fourth-down-and-out','dead-cap','gridiron-degenerates','sunday-at-the-madhouse'];
  const rank=id=>originals.includes(id)?originals.indexOf(id):originals.length;
  comicSeries.sort((a,b)=>rank(a.id)-rank(b.id));
  select.replaceChildren(new Option('— Choose a registered series —',''));
  for(const s of comicSeries)select.add(new Option(s.title,s.id));
  select.value=comicSeries.some(s=>s.id===previous)?previous:comicSeries.find(s=>s.id==='fourth-down-and-out')?.id||comicSeries[0]?.id||'';
  $('comic-series-status').textContent=comicSeries.length+' permanently registered series.';
  select.disabled=false;register.disabled=false;upload.disabled=!select.value;return true;
 }catch(error){$('comic-series-status').textContent='Could not load registered series: '+(error.message||error);$('comic-status').textContent='Comic uploads are disabled until the series catalogue loads. Reload or retry registration.';register.disabled=false;return false;}
}
$('comic-series').addEventListener('change',()=>{$('upload-comic').disabled=!comicSeries.some(s=>s.id===$('comic-series').value);});
$('register-comic-series').onclick=async()=>{
 if(!user)return;
 const title=$('new-comic-series').value.trim(),id=slugSeries(title);
 if(!title||title.length>100||!id||id.length>100){$('comic-series-status').textContent='Enter a series name with letters or numbers (up to 100 characters).';return;}
 if(comicSeries.some(s=>s.id===id||s.title.trim().toLowerCase()===title.toLowerCase())||id==='gnn-gridiron-national-network'){$('comic-series-status').textContent='That series already exists. Select it from the dropdown.';return;}
 const button=$('register-comic-series');button.disabled=true;
 try{
  const {error}=await db.from('tribune_comic_series').insert({id,title});
  if(error)throw error;
  $('new-comic-series').value='';
  if(await loadComicSeries(id))$('comic-series-status').textContent=title+' registered permanently. Its first published strip will be Volume 1.';
 }catch(error){$('comic-series-status').textContent='Registration failed: '+(error.message||error);}
 finally{button.disabled=false;}
};
function selectedComicIds(){return [...new Set([...document.querySelectorAll('.comic-check:checked,.published-comic-check:checked')].map(c=>c.value))];}
function updateComicSlots(){const count=selectedComicIds().length;$('comic-slot-status').textContent=count+' of 4 slots selected.'+(count>4?' Uncheck extra comics before saving.':'');}
document.addEventListener('change',event=>{if(!event.target.matches('.comic-check,.published-comic-check'))return;if(selectedComicIds().length>4&&event.target.checked){event.target.checked=false;$('comic-status').textContent='Four comic slots are full. Uncheck one comic before selecting another.';}if(event.target.matches('.published-comic-check'))saveReusedComics(current);updateComicSlots();document.dispatchEvent(new Event('tribune:comic-selection-updated'));},true);
document.addEventListener('tribune:comic-selection-updated',updateComicSlots);

let publishedComicLibrary=[];
const reuseKey=id=>'tribune-production-reused-comics:'+id;
function readReusedComics(id){try{const x=JSON.parse(localStorage.getItem(reuseKey(id))||'[]');return Array.isArray(x)?x:[]}catch{return []}}
function saveReusedComics(id){if(!id)return;const ids=[...document.querySelectorAll('.published-comic-check:checked')].map(x=>x.value);localStorage.setItem(reuseKey(id),JSON.stringify(ids));}
function renderPublishedComicChoices(){
 const root=$('published-comic-library');if(!root)return;
 const selected=new Set(readReusedComics(current));root.replaceChildren();
 for(const c of publishedComicLibrary){
  const row=document.createElement('label');row.style.cssText='display:flex;align-items:center;gap:8px;padding:9px 0;border-bottom:1px solid #8b7c63';
  const cb=document.createElement('input');cb.type='checkbox';cb.className='published-comic-check';cb.value=c.id;cb.checked=selected.has(c.id);cb.style.width='auto';
  cb.addEventListener('change',()=>{saveReusedComics(current);document.dispatchEvent(new Event('tribune:comic-selection-updated'));});
  const title=document.createElement('span');title.textContent=c.title+' · '+(c.series_title||seriesName(c.series))+(c.volume?' · Volume '+c.volume:'')+' (previously published)';
  row.append(cb,title);root.append(row);
 }
 if(!publishedComicLibrary.length)root.textContent='No previously published comics available.';
 document.dispatchEvent(new Event('tribune:comic-selection-updated'));
}
async function loadPublishedComicChoices(){
 try{
  const {data,error}=await db.from('tribune_live_published_editions').select('content').order('published_at',{ascending:false}).limit(100);
  if(error)throw error;
  const unique=new Map();
  for(const edition of data||[])for(const c of edition.content?.comics||[])if(c.id&&!unique.has(c.id))unique.set(c.id,c);
  publishedComicLibrary=[...unique.values()];renderPublishedComicChoices();
 }catch(e){$('published-comic-library').textContent='Could not load previous comics: '+(e.message||e);}
}
loadPublishedComicChoices();

async function loadComics(){
 const {data,error}=await db.from('tribune_prod_comic_drafts').select('id,series,title,image_path').order('created_at',{ascending:false});
 if(error){$('comic-status').textContent='Could not load comics: '+error.message;return;}
 const selectedBefore=new Set([...document.querySelectorAll('.comic-check:checked')].map(c=>c.value));comics=data||[];const root=$('comic-library');root.replaceChildren();
 if(!comics.length){root.textContent='No uploaded comics yet.';return;}
 for(const c of comics){
  const row=document.createElement('div');row.style.cssText='border-bottom:1px solid #8b7c63;padding:8px 0';
  const label=document.createElement('label');label.style.cssText='display:flex;align-items:center;gap:8px';
  const cb=document.createElement('input');cb.type='checkbox';cb.className='comic-check';cb.value=c.id;cb.checked=selectedBefore.has(c.id);cb.style.width='auto';
  const name=document.createElement('span');name.textContent=c.title+' · '+seriesName(c.series);
  label.append(cb,name);
  const view=document.createElement('button');view.textContent='VIEW';view.type='button';
  view.onclick=async()=>{const {data,error}=await db.storage.from(comicBucket).createSignedUrl(c.image_path,60);if(error)$('comic-status').textContent=error.message;else window.open(data.signedUrl,'_blank','noopener');};
  row.append(label,view);root.append(row);
 }
 if(current&&selectedBefore.size===0)await loadEditionComics(current);updateComicSlots();
}
async function loadEditionComics(id){
 document.querySelectorAll('.comic-check').forEach(c=>c.checked=false);
 const {data,error}=await db.from('tribune_prod_edition_comics').select('comic_id').eq('edition_id',id);
 if(error){$('comic-status').textContent=error.message;return;}
 const ids=new Set((data||[]).map(c=>c.comic_id));
 document.querySelectorAll('.comic-check').forEach(c=>c.checked=ids.has(c.value));
 document.dispatchEvent(new Event('tribune:comic-selection-updated'));
 renderPublishedComicChoices();
}
async function saveEditionComics(id){
 saveReusedComics(id);
 const {error}=await db.from('tribune_prod_edition_comics').delete().eq('edition_id',id).eq('editor_id',user.id);
 if(error)return error.message;
 const ids=[...document.querySelectorAll('.comic-check:checked')].map(c=>c.value);
 if(!ids.length)return null;
 const result=await db.from('tribune_prod_edition_comics').insert(ids.map(comic_id=>({edition_id:id,comic_id,editor_id:user.id})));
 return result.error?.message||null;
}
$('upload-comic').onclick=async()=>{
 if(!user)return;
 const file=$('comic-file').files[0],title=$('comic-title').value.trim(),series=$('comic-series').value;
 if(!comicSeries.some(s=>s.id===series)){$('comic-status').textContent='Select a registered comic series first.';return;}if(!title||!file){$('comic-status').textContent='Enter a title and select an image.';return;}
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>10485760){$('comic-status').textContent='Choose a PNG, JPEG or WebP under 10 MB.';return;}
 const button=$('upload-comic');button.disabled=true;$('comic-status').textContent='Uploading…';
 const ext=file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg';
 const path=user.id+'/'+crypto.randomUUID()+'.'+ext;
 const {error:uploadError}=await db.storage.from(comicBucket).upload(path,file,{contentType:file.type,upsert:false});
 if(uploadError){button.disabled=false;$('comic-status').textContent=uploadError.message;return;}
 const {data:inserted,error}=await db.from('tribune_prod_comic_drafts').insert({editor_id:user.id,series,title,image_path:path}).select('id').single();
 if(error){await db.storage.from(comicBucket).remove([path]);button.disabled=false;$('comic-status').textContent=error.message;return;}
 $('comic-title').value='';$('comic-file').value='';await loadComics();const newCheckbox=[...document.querySelectorAll('.comic-check')].find(c=>c.value===inserted.id);if(newCheckbox&&selectedComicIds().length<4)newCheckbox.checked=true;document.dispatchEvent(new Event('tribune:comic-selection-updated'));button.disabled=false;$('comic-status').textContent=newCheckbox?.checked?'Comic uploaded and selected. Save the edition to keep the selection.':'Comic uploaded to the library. Four slots are full; uncheck one to select this strip.';
};

async function loadPuzzles(){
 const {data,error}=await db.from('tribune_prod_crossword_drafts').select('id,title,puzzle').order('created_at',{ascending:false});
 if(error){$('puzzle-status').textContent='Could not load puzzles: '+error.message;return;}
 puzzles=data||[];const select=$('puzzle-select'),old=select.value;select.replaceChildren(new Option('— None —',''));for(const p of puzzles)select.add(new Option(p.title,p.id));select.value=puzzles.some(p=>p.id===old)?old:'';
 if(current){const e=editions.find(e=>e.id===current);if(e)select.value=e.crossword_draft_id||'';}
 $('puzzle-status').textContent=puzzles.length+' saved crossword(s) available.';
}
async function addPuzzle(title,puzzle){
 const {error}=await db.from('tribune_prod_crossword_drafts').insert({editor_id:user.id,title,puzzle:validatePuzzle(puzzle)});
 if(error)throw error;await loadPuzzles();$('puzzle-status').textContent='Crossword saved privately. Select it for your edition and save the edition.';
}
$('import-crossword').onclick=async()=>{
 if(!user)return;const button=$('import-crossword');button.disabled=true;
 try{const {data:existing,error}=await db.from('tribune_prod_crossword_drafts').select('id').eq('title','Fourth & Long').maybeSingle();if(error)throw error;if(existing){await loadPuzzles();$('puzzle-select').value=existing.id;$('puzzle-status').textContent='Existing Fourth & Long crossword selected.';return;}
 const response=await fetch('imports/fourth-and-long-crossword.json',{cache:'no-store'});if(!response.ok)throw new Error('Original crossword could not be loaded.');await addPuzzle('Fourth & Long',await response.json());
 const p=puzzles.find(p=>p.title==='Fourth & Long');if(p)$('puzzle-select').value=p.id;
 }catch(e){$('puzzle-status').textContent='Import failed: '+e.message;}finally{button.disabled=false;}
};
$('upload-crossword').onclick=async()=>{
 if(!user)return;const file=$('puzzle-file').files[0],title=$('puzzle-title').value.trim();if(!file||!title){$('puzzle-status').textContent='Enter a title and select a JSON file.';return;}
 if(file.size>100000){$('puzzle-status').textContent='JSON file must be under 100 KB.';return;}
 try{const data=JSON.parse(await file.text());await addPuzzle(title,data);$('puzzle-title').value='';$('puzzle-file').value='';}catch(e){$('puzzle-status').textContent='Import failed: '+e.message;}
};
$('preview-crossword').onclick=async()=>{
 const p=puzzles.find(p=>p.id===$('puzzle-select').value);if(!p){$('puzzle-status').textContent='Select a crossword first.';return;}
 try{
 const response=await fetch('crossword-1.html.html?v=square-fix-2',{cache:'no-store'});if(!response.ok)throw new Error('Could not load crossword player.');
 let html=preparePlayer(await response.text(),p.puzzle,p.title,'private-'+p.id);
 const blob=new Blob([html],{type:'text/html'}),url=URL.createObjectURL(blob);window.open(url,'_blank');
 setTimeout(()=>URL.revokeObjectURL(url),120000);
 }catch(e){$('puzzle-status').textContent=e.message;}
};

// Private reader proof lives only in the authenticated editor tab. No draft content in public storage.
let readerProofUrls=[],readerProofGeneration=0;
function resetReaderProof(){readerProofGeneration++;window.tribunePrivateEditionProof=null;for(const url of readerProofUrls)URL.revokeObjectURL(url);readerProofUrls=[];const frame=$('real-front-proof');if(frame)frame.src='about:blank';try{sessionStorage.removeItem('tribune_editor_front_proof');}catch{}}
$('close-proof').onclick=()=>{$('edition-proof').hidden=true;resetReaderProof();};
$('signout').addEventListener('click',resetReaderProof);
async function previewEdition(edition){
 // Invalidate the previous proof before building another edition.
 resetReaderProof();const generation=readerProofGeneration;
 const root=$('proof-content'),shell=$('edition-proof');root.replaceChildren();shell.hidden=false;
 $('proof-meta').textContent='VOL. '+roman(edition.volume_number)+' · NO. '+String(edition.issue_number).padStart(3,'0')+' · '+new Date(edition.edition_date+'T12:00:00').toLocaleDateString('en-US',{dateStyle:'full'}).toUpperCase();
 const status=document.createElement('p');status.textContent='Assembling private proof…';root.append(status);
 const secondaryId=savedSecondary(edition.id);
 const frontIds=[edition.main_article_id,secondaryId,edition.bulletin_left_id,edition.bulletin_right_id].filter(Boolean);
 // Read the same saved department placement snapshot used by the edition publisher.
 const departmentKey='tribune-production-department-draft-ids',supportKey='tribune-production-department-supporting';
 let snapshot=null;try{snapshot=JSON.parse(localStorage.getItem('tribune-production-edition-layout:'+edition.id)||'null');}catch{}
 const placement=key=>{try{return snapshot?.[key]||JSON.parse(localStorage.getItem(key)||'{}');}catch{return {};}};
 const departmentIds=placement(departmentKey),departmentSupport=placement(supportKey);
 const departmentArticleIds=[...new Set([...Object.values(departmentIds),...Object.values(departmentSupport).flatMap(list=>Array.isArray(list)?list.map(a=>a.id):[])].filter(Boolean))];
 let frankId=departmentIds.frank||null;
 if(frontIds.includes(frankId))frankId=null;
 // A column already featured in a different published edition is not new.
 let frankHistoryError=null;
 if(frankId){try{const {data,error}=await db.from('tribune_live_published_editions').select('id').contains('content',{department_layout:{[departmentKey]:{frank:frankId}}}).neq('source_edition_id',edition.id).limit(1);if(error)throw error;if(data?.length)frankId=null;}catch(err){frankHistoryError=err.message||String(err);}}
 const ids=[...new Set([...frontIds,...departmentArticleIds].filter(Boolean))];
 const [articleResult,comicLinks]=await Promise.all([
  ids.length?db.from('tribune_prod_article_drafts').select('id,headline,author,summary,story,categories,image_path').in('id',ids):Promise.resolve({data:[],error:null}),
  db.from('tribune_prod_edition_comics').select('comic_id').eq('edition_id',edition.id)
 ]);
 root.replaceChildren();
 if(articleResult.error||comicLinks.error){const err=document.createElement('p');err.textContent='Could not assemble proof: '+(articleResult.error||comicLinks.error).message;root.append(err);return;}
 if(generation!==readerProofGeneration)return;
 const articleMap=new Map((articleResult.data||[]).map(a=>[a.id,a]));
 async function addArticle(id,label){
  const a=articleMap.get(id);if(!a)return;
  const section=document.createElement('section');section.style.cssText='padding:20px 0;border-bottom:2px solid #6b5940';
  const kicker=document.createElement('p');kicker.textContent=label+' · '+(a.categories||[]).join(' / ');kicker.style.cssText='font-weight:bold;letter-spacing:.1em;font-size:12px';
  const title=document.createElement('h2');title.textContent=a.headline;title.style.cssText='font-family:Georgia,serif;font-size:clamp(24px,4vw,36px);margin:8px 0';
  const byline=document.createElement('p');byline.textContent='By '+(a.author||'Tribune Staff');byline.style.fontStyle='italic';
  const summary=document.createElement('p');summary.textContent=a.summary||'';summary.style.fontWeight='bold';
  section.append(kicker,title,byline,summary);
  if(a.image_path){const {data}=await db.storage.from('tribune-draft-images').createSignedUrl(a.image_path,120);if(data){const img=document.createElement('img');img.src=data.signedUrl;img.alt='Article image';img.style.cssText='max-width:100%;max-height:420px;object-fit:contain;display:block;margin:15px auto';section.append(img);}}
  const body=document.createElement('div');body.style.whiteSpace='pre-line';body.textContent=a.story||'';section.append(body);root.append(section);
 }
 await addArticle(edition.main_article_id,'MAIN HEADLINE');
 if(secondaryId){if(articleMap.has(secondaryId))await addArticle(secondaryId,'SECONDARY HEADLINE');else{const warning=document.createElement('p');warning.textContent='Selected secondary headline could not be found. Reopen the draft and select it again before publishing.';root.append(warning);}}
 if(frankHistoryError){const warning=document.createElement('p');warning.textContent='Could not verify whether the Frank’s Desk column is new: '+frankHistoryError;root.append(warning);}
 if(frankId){if(articleMap.has(frankId))await addArticle(frankId,'FROM FRANK’S DESK');else{const warning=document.createElement('p');warning.textContent='The selected Frank’s Desk column could not be found. Check its department assignment before publishing.';root.append(warning);}}
 await addArticle(edition.bulletin_left_id,'BENCHWARMER BULLETIN · LEFT');
 await addArticle(edition.bulletin_right_id,'BENCHWARMER BULLETIN · RIGHT');
 if(!ids.length){const p=document.createElement('p');p.textContent='No front-page articles selected yet.';root.append(p);}
 const comicProof=$('private-comic-proof'),crosswordProof=$('private-crossword-proof');
 comicProof.replaceChildren();crosswordProof.replaceChildren();
 const selectedComicIds=[...(comicLinks.data||[]).map(x=>x.comic_id),...readReusedComics(edition.id)];
 const readerComics=[];let readerCrossword=null;
 let savedOrder=[];try{savedOrder=JSON.parse(localStorage.getItem('tribune-production-comic-order')||'[]')}catch{}
 if(!Array.isArray(savedOrder))savedOrder=[];
 const leadId=localStorage.getItem('tribune-production-featured-comic')||'';
 const orderedComicIds=[...selectedComicIds].sort((a,b)=>{
  if(savedOrder.length){const ai=savedOrder.indexOf(a),bi=savedOrder.indexOf(b);return (ai<0?9999:ai)-(bi<0?9999:bi);}
  return Number(b===leadId)-Number(a===leadId);
 });
 const comicHeading=document.createElement('h3');comicHeading.textContent='THE OBITUARIES — '+orderedComicIds.length+' COMIC(S) SELECTED';comicProof.append(comicHeading);
 if(!orderedComicIds.length){const empty=document.createElement('p');empty.textContent='No comics assigned to this saved draft.';comicProof.append(empty);}
 for(const [i,id] of orderedComicIds.entries()){
  const existing=publishedComicLibrary.find(x=>x.id===id);
  if(existing){
   readerComics.push({id:existing.id,title:existing.title,series_title:existing.series_title||seriesName(existing.series),image_url:existing.image_url,volume:existing.volume});
   const title=document.createElement('h4');title.textContent=(i===0?'LEAD · ':'')+existing.title+' · '+existing.series+' (reused)';comicProof.append(title);
   const img=document.createElement('img');img.src=existing.image_url;img.alt=existing.title;img.style.cssText='width:100%;height:auto;max-width:900px;display:block;margin:10px auto 22px';comicProof.append(img);
   continue;
  }
  const c=comics.find(x=>x.id===id);if(!c){const missing=document.createElement('p');missing.textContent='Selected comic '+id+' was not found in the library.';comicProof.append(missing);readerComics.push({id,title:'Selected comic unavailable',series_title:'Comic',image_error:true});continue;}
  const title=document.createElement('h4');title.textContent=(i===0?'LEAD · ':'')+c.title+' · '+seriesName(c.series);comicProof.append(title);
  const {data:file,error:imageError}=await db.storage.from(comicBucket).download(c.image_path);
  if(generation!==readerProofGeneration)return;
  if(imageError||!file){const warning=document.createElement('p');warning.textContent='Comic image unavailable: '+(imageError?.message||c.title);comicProof.append(warning);readerComics.push({id,title:c.title,series_title:seriesName(c.series),image_error:true});continue;}
  const url=URL.createObjectURL(file);readerProofUrls.push(url);readerComics.push({id,title:c.title,series_title:seriesName(c.series),image_url:url});
  const img=document.createElement('img');img.src=url;img.alt=c.title;img.style.cssText='width:100%;height:auto;max-width:900px;display:block;margin:10px auto 22px';comicProof.append(img);
 }
 const crosswordHeading=document.createElement('h3');crosswordHeading.textContent='THE SUNDAY HUDDLE — CROSSWORD';crosswordProof.append(crosswordHeading);
 const selectedPuzzle=puzzles.find(p=>p.id===edition.crossword_draft_id);
 if(selectedPuzzle){
  const title=document.createElement('p');title.textContent='Selected puzzle: '+selectedPuzzle.title;crosswordProof.append(title);
  try{
   const response=await fetch('crossword-1.html.html?v=square-fix-2',{cache:'no-store'});if(!response.ok)throw Error('Crossword player unavailable');
   let html=preparePlayer(await response.text(),selectedPuzzle.puzzle,selectedPuzzle.title,'private-'+selectedPuzzle.id);
   readerCrossword={title:selectedPuzzle.title,html};
   const frame=document.createElement('iframe');frame.title='Private crossword proof: '+selectedPuzzle.title;frame.style.cssText='width:100%;height:750px;border:2px solid #473b2c;background:#f5ecd5';frame.srcdoc=html;crosswordProof.append(frame);
  }catch(error){const warning=document.createElement('p');warning.textContent='Could not show crossword: '+error.message;crosswordProof.append(warning);}
 }else{const empty=document.createElement('p');empty.textContent='No crossword assigned to this saved draft.';crosswordProof.append(empty);}
 const comicIds=(comicLinks.data||[]).map(x=>x.comic_id);
 if(comicIds.length){
  const heading=document.createElement('h2');heading.textContent='THE OBITUARY PAGES · COMICS';root.append(heading);
  for(const id of comicIds){const c=comics.find(x=>x.id===id);if(!c)continue;const title=document.createElement('h3');title.textContent=c.title;root.append(title);
   const {data}=await db.storage.from(comicBucket).createSignedUrl(c.image_path,120);
   if(data){const img=document.createElement('img');img.src=data.signedUrl;img.alt=c.title;img.style.cssText='width:100%;height:auto;margin:10px 0';root.append(img);}
  }
 }
 if(edition.crossword_draft_id){const p=puzzles.find(x=>x.id===edition.crossword_draft_id);if(p){const heading=document.createElement('h2');heading.textContent='THE SUNDAY HUDDLE · '+p.title;root.append(heading);const note=document.createElement('p');note.textContent='Playable crossword assigned. Open this edition in the manager and click PLAY PRIVATE PREVIEW to test the puzzle.';root.append(note);}}
 if(edition.comics_notes||edition.crossword_notes){const p=document.createElement('p');p.textContent=[edition.comics_notes,edition.crossword_notes].filter(Boolean).join(' · ');root.append(p);}
 let briefRows=[];try{briefRows=await getEditionBriefs(db,edition.newsroom_brief_ids||[]);const section=window.TribuneBriefs.section(briefRows);if(section)root.append(section);}catch(error){const warning=document.createElement('p');warning.textContent='Could not load selected briefs: '+error.message;root.append(warning);}
 const foot=document.createElement('p');foot.textContent='END OF PRIVATE PROOF · THE LIVE TRIBUNE IS UNCHANGED';foot.style.cssText='text-align:center;border-top:3px double #473b2c;padding:20px';root.append(foot);
 const articleFor=id=>articleMap.get(id)||null;
 const lead=articleFor(edition.main_article_id),secondary=articleFor(secondaryId),left=articleFor(edition.bulletin_left_id),right=articleFor(edition.bulletin_right_id);
 const withPhoto=async a=>{if(!a)return null;const result={...a};if(a.image_path){const {data:file,error}=await db.storage.from('tribune-draft-images').download(a.image_path);if(file&&!error){result.preview_image_url=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Could not read image'));reader.readAsDataURL(file);});}else result.image_error=error?.message||'Image unavailable';}return result;};
 const payload={volume:edition.volume_number,issue:edition.issue_number,date:edition.edition_date,main:await withPhoto(lead),secondary:await withPhoto(secondary),left:await withPhoto(left),right:await withPhoto(right),frank_desk:articleFor(frankId),newsroom_briefs:briefRows,department_layout:{[departmentKey]:departmentIds,[supportKey]:departmentSupport},department_articles:departmentArticleIds.map(articleFor).filter(Boolean),comics:readerComics,crossword:readerCrossword|| (selectedPuzzle?{title:selectedPuzzle.title,error:true}:null)};
 try{if(generation!==readerProofGeneration)return;if(!user||shell.hidden){resetReaderProof();return;}window.tribunePrivateEditionProof=payload;$('real-front-proof').src='index.html?editor-proof=1&proof-version='+Date.now();}catch(e){const warning=document.createElement('p');warning.textContent='Full front-page preview unavailable: '+e.message;root.append(warning);}
 shell.scrollIntoView({behavior:'smooth',block:'start'});
}

async function publishPreview(e){
 if(!user)return;
 // Live publication requires two explicit confirmations and an authorized editor session.
 if(!e.main_article_id)return msg('Choose and save a main headline before production publication.');

 if(!confirm('STEP 1 OF 2 — Review publication: Volume '+roman(e.volume_number)+', Issue '+e.issue_number+' ('+e.edition_date+'). This will publish the selected articles, comics, crossword and any saved Newsroom Briefs to the LIVE fourthandfuckup.com newspaper. Confirm that this is NOT a preview test edition. Continue to final approval?'))return;
 if(!confirm('STEP 2 OF 2 — FINAL APPROVAL: Publish this edition to the LIVE fourthandfuckup.com newspaper now? This is a real public production publication and cannot be treated as a preview test.'))return;
 const secondaryId=savedSecondary(e.id);
 if(secondaryId&&[e.main_article_id,e.bulletin_left_id,e.bulletin_right_id].includes(secondaryId))return msg('Secondary headline must be a different article from the main headline and Bulletin.');
 const ids=[e.main_article_id,secondaryId,e.bulletin_left_id,e.bulletin_right_id].filter(Boolean);
 if(!ids.length)return msg('Select at least one article before publishing to the live newspaper.');
 const {data:comicLinks,error:comicLinkError}=await db.from('tribune_prod_edition_comics').select('comic_id').eq('edition_id',e.id);if(comicLinkError)return msg('Publishing stopped: '+comicLinkError.message);
 const comicIds=(comicLinks||[]).map(x=>x.comic_id);const reused=publishedComicLibrary.filter(c=>readReusedComics(e.id).includes(c.id));if(new Set([...comicIds,...reused.map(c=>c.id)]).size>4)return msg('Publishing stopped: choose at most four comics.');let publishedComics=reused.filter(c=>!comicIds.includes(c.id)).map(c=>({id:c.id,series:c.series,title:c.title,image_url:c.image_url}));
 const {data,error}=await db.from('tribune_prod_article_drafts').select('id,headline,author,summary,story,categories,image_path').in('id',ids);
 if(error)return msg('Publishing failed: '+error.message);
 for(const a of data||[]){if(!a.image_path)continue;const {data:file,error:downloadError}=await db.storage.from('tribune-draft-images').download(a.image_path);if(downloadError||!file)return msg('Publishing stopped: could not copy image for '+a.headline+'. '+(downloadError?.message||''));const extension=(a.image_path.split('.').pop()||'webp').toLowerCase();const safeExt=['jpg','jpeg','png','webp','gif'].includes(extension)?extension:'webp';const path=e.id+'/'+a.id+'.'+safeExt;const {error:uploadError}=await db.storage.from('tribune-published-images').upload(path,file,{upsert:true,contentType:file.type||'image/'+(safeExt==='jpg'?'jpeg':safeExt)});if(uploadError)return msg('Publishing stopped: could not publish image for '+a.headline+'. '+uploadError.message);a.preview_image_url=db.storage.from('tribune-published-images').getPublicUrl(path).data.publicUrl+'?v='+Date.now();delete a.image_path;}

 if(comicIds.length){const {data:comicRows,error:comicError}=await db.from('tribune_prod_comic_drafts').select('id,series,title,image_path').in('id',comicIds);if(comicError)return msg('Publishing stopped: '+comicError.message);if((comicRows||[]).length!==comicIds.length)return msg('Publishing stopped: a selected comic could not be found.');for(const c of comicRows){const {data:file,error:downloadError}=await db.storage.from('tribune-comic-drafts').download(c.image_path);if(downloadError||!file)return msg('Publishing stopped: comic image unavailable: '+c.title+'. '+(downloadError?.message||''));const ext=(c.image_path.split('.').pop()||'png').toLowerCase();const safeExt=['png','jpg','jpeg','webp'].includes(ext)?ext:'png';const path='comics/'+c.id+'.'+safeExt;const {error:uploadError}=await db.storage.from('tribune-published-images').upload(path,file,{upsert:true,contentType:file.type||'image/png'});if(uploadError)return msg('Publishing stopped: comic image upload failed: '+uploadError.message);publishedComics.push({id:c.id,series:c.series,title:c.title,image_url:db.storage.from('tribune-published-images').getPublicUrl(path).data.publicUrl+'?v='+Date.now()});}}
 let publishedCrossword=null;
 if(e.crossword_draft_id){const {data:p,error:puzzleError}=await db.from('tribune_prod_crossword_drafts').select('id,title,puzzle').eq('id',e.crossword_draft_id).single();if(puzzleError||!p)return msg('Publishing stopped: selected crossword could not be loaded. '+(puzzleError?.message||''));try{publishedCrossword={id:p.id,title:p.title,puzzle:validatePuzzle(p.puzzle)};}catch(e){return msg('Publishing stopped: '+e.message);}}
 const order=(()=>{try{return JSON.parse(localStorage.getItem('tribune-production-comic-order')||'[]')}catch{return []}})();if(Array.isArray(order)&&order.length)publishedComics.sort((a,b)=>{const ia=order.indexOf(a.id),ib=order.indexOf(b.id);return (ia<0?9999:ia)-(ib<0?9999:ib)});
 const byId=new Map((data||[]).map(a=>[a.id,a]));
 const layoutKeys=['tribune-production-department-headlines','tribune-production-department-draft-ids','tribune-production-department-supporting'];
 const layout={};let snapshot=null;try{snapshot=JSON.parse(localStorage.getItem('tribune-production-edition-layout:'+e.id)||'null')}catch{}
 for(const key of layoutKeys){try{layout[key]=snapshot?.[key]||JSON.parse(localStorage.getItem(key)||'{}')}catch{layout[key]={}}}
 const departmentIds=[...new Set([...Object.values(layout['tribune-production-department-draft-ids']||{}),...Object.values(layout['tribune-production-department-supporting']||{}).flatMap(items=>Array.isArray(items)?items.map(x=>x.id):[])].filter(Boolean))];
 let departmentArticles=[];if(departmentIds.length){const {data:rows,error:deptError}=await db.from('tribune_prod_article_drafts').select('id,headline,author,summary,story,categories,image_path').in('id',departmentIds);if(deptError)return msg('Publishing stopped: '+deptError.message);if((rows||[]).length!==departmentIds.length)return msg('Publishing stopped: missing assigned department article');departmentArticles=rows||[];for(const a of departmentArticles){if(!a.image_path)continue;const {data:file,error:downloadError}=await db.storage.from('tribune-draft-images').download(a.image_path);if(downloadError||!file)return msg('Publishing stopped: department image missing for '+a.headline);const path='departments/'+e.id+'/'+a.id+'.'+(a.image_path.split('.').pop()||'webp');const {error:uploadError}=await db.storage.from('tribune-published-images').upload(path,file,{upsert:true,contentType:file.type});if(uploadError)return msg('Publishing stopped: '+uploadError.message);a.preview_image_url=db.storage.from('tribune-published-images').getPublicUrl(path).data.publicUrl+'?v='+Date.now();delete a.image_path;}}
 const content={main:byId.get(e.main_article_id)||null,secondary:secondaryId?(byId.get(secondaryId)||null):null,left:byId.get(e.bulletin_left_id)||null,right:byId.get(e.bulletin_right_id)||null,comics:publishedComics,crossword:publishedCrossword,department_layout:layout,department_articles:departmentArticles};
 if(!content.main)return msg('A main headline is required before publishing.');
 if(secondaryId&&!content.secondary)return msg('Publishing stopped: selected secondary headline draft could not be found.');
 const {data:existing,error:lookupError}=await db.from('tribune_live_published_editions').select('id,content').eq('source_edition_id',e.id).maybeSingle();
 if(lookupError)return msg('Publishing failed: '+lookupError.message);
 if(existing&&!confirm('This edition is already published on the LIVE newspaper. Replace its published content with this draft?'))return;
 const row={source_edition_id:e.id,edition_date:e.edition_date,volume_number:e.volume_number,issue_number:e.issue_number,title:e.title,content,published_by:user.id,published_at:new Date().toISOString()};
 const hasBriefs=Boolean(e.newsroom_brief_ids?.length||existing?.content?.newsroom_briefs?.length);
 const result=hasBriefs?await db.rpc('tribune_publish_edition_with_briefs',{p_row:row,p_existing:existing?.id||null}):existing?await db.from('tribune_live_published_editions').update(row).eq('id',existing.id):await db.from('tribune_live_published_editions').insert(row);
 if(result.error)return msg('Publishing failed: '+result.error.message);
 msg('Published articles, '+publishedComics.length+' comic(s), and '+(publishedCrossword?'a crossword':'no crossword')+(hasBriefs?' and selected Newsroom Briefs':'')+' to the LIVE newspaper.');
 if(hasBriefs){await briefUI?.refresh();await editionsLoad();}
}

// Authenticated, private department proof. Never publishes, uploads, or saves a draft.
document.addEventListener('tribune:private-department-proof',async event=>{
 const root=$('department-private-proof-content');if(!root)return;
 root.hidden=false;root.replaceChildren();
 if(!user){root.textContent='Sign in to Frank’s Office to inspect private article drafts.';return;}
 const ids=[...new Set(event.detail.ids)].filter(Boolean);
 const heading=document.createElement('h3');heading.textContent='CONFIDENTIAL · '+String(event.detail.department).toUpperCase()+' · PRIVATE ARTICLE PROOF';root.append(heading);
 const loading=document.createElement('p');loading.textContent='Loading complete article drafts…';root.append(loading);
 const {data,error}=await db.from('tribune_prod_article_drafts').select('id,headline,author,summary,story,categories,image_path').in('id',ids);
 loading.remove();if(error){root.append(document.createTextNode('Could not load private drafts: '+error.message));return;}
 const byId=new Map((data||[]).map(a=>[a.id,a]));
 for(const [index,id] of ids.entries()){
 const a=byId.get(id);if(!a)continue;
 const section=document.createElement('article');section.style.cssText='padding:18px 0;border-bottom:2px solid #786347';
 const kicker=document.createElement('p');kicker.textContent=(index?'SUPPORTING STORY '+index:'FEATURED STORY')+' · '+(a.categories||[]).join(' / ');section.append(kicker);
 const h=document.createElement('h2');h.textContent=a.headline||'Untitled';section.append(h);
 const byline=document.createElement('p');byline.textContent='By '+(a.author||'Tribune Staff');section.append(byline);
 if(a.image_path){const {data:file,error:imgError}=await db.storage.from('tribune-draft-images').download(a.image_path);if(file&&!imgError){const url=URL.createObjectURL(file),img=document.createElement('img');img.src=url;img.alt='Private draft article image';img.style.cssText='max-width:100%;max-height:350px;object-fit:contain';img.onload=()=>URL.revokeObjectURL(url);section.append(img);}else{const note=document.createElement('p');note.textContent='Image unavailable in private proof.';section.append(note);}}
 const summary=document.createElement('p');summary.textContent=a.summary||'';summary.style.fontWeight='bold';section.append(summary);
 const body=document.createElement('div');body.textContent=a.story||'';body.style.whiteSpace='pre-wrap';section.append(body);
 root.append(section);
 }
 if(data?.length){
  const proofArticles=[];
  for(const id of ids){const a=byId.get(id);if(!a)continue;const item={id,headline:a.headline,author:a.author,summary:a.summary,story:a.story,categories:a.categories};
   if(a.image_path){const {data:file,error:imageError}=await db.storage.from('tribune-draft-images').download(a.image_path);if(file&&!imageError){item.image=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Image read failed'));reader.readAsDataURL(file);});}}
   proofArticles.push(item);
  }
  const open=document.createElement('button');open.type='button';open.textContent='VIEW THESE ARTICLES IN THE NEWSPAPER DEPARTMENT LAYOUT';open.onclick=()=>{
   try{sessionStorage.setItem('tribune-private-department-proof',JSON.stringify({department:event.detail.department,articles:proofArticles}));location.href='department-private-proof.html';}
   catch(err){const p=document.createElement('p');p.textContent='Could not open department newspaper proof: '+err.message;root.append(p);}
  };root.prepend(open);
 }
 if(!data?.length)root.append(document.createTextNode('No matching private drafts found.'));
 root.scrollIntoView({behavior:'smooth',block:'start'});
});

 auth().catch(e=>console.error('Edition Manager initialization failed',e));
