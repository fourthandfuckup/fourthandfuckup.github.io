/* Shared editor for Frank's Office and Edition Manager. */
const B=window.TribuneBriefs;
const TABLE='tribune_newsroom_briefs';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const btn=(text,handler)=>{const b=el('button',text);b.type='button';b.addEventListener('click',handler);return b;};
function field(label,control){const l=el('label',label);l.append(control);return l;}
async function allRows(db,table,columns,order){
 const rows=[];for(let start=0;;start+=500){const {data,error}=await db.from(table).select(columns).order(order,{ascending:false}).order('id',{ascending:true}).range(start,start+499);if(error)throw Error(error.message);rows.push(...(data||[]));if((data||[]).length<500)return rows;}
}
export async function investigationChoices(db){
 const choices=new Map();
 function add(title,href){if(title&&B.safeHref(href))choices.set(href,{title,href});}
 for(const a of window.TRIBUNE_ARTICLES||[]){if(a.status==='published')add(a.title,'article.html?id='+encodeURIComponent(a.id));}
 const [standalone,editions]=await Promise.all([
  allRows(db,'tribune_live_standalone_articles','id,headline,published_at','published_at'),
  allRows(db,'tribune_live_published_editions','id,content,published_at','published_at')
 ]);
 for(const a of standalone)add(a.headline,'standalone-article.html?id='+encodeURIComponent(a.id));
 for(const e of editions){for(const a of [e.content?.main,e.content?.secondary,e.content?.left,e.content?.right,...(e.content?.department_articles||[])])if(a?.id)add(a.headline,'preview-editions.html?edition='+encodeURIComponent(e.id)+'&article='+encodeURIComponent(a.id));}
 return [...choices.values()].sort((a,b)=>a.title.localeCompare(b.title));
}
export async function getEditionBriefs(db,ids=[]){
 if(!ids.length)return [];
 const {data,error}=await db.from(TABLE).select(B.FIELDS).in('id',ids);
 if(error)throw Error(error.message);
 const rows=ids.map(id=>(data||[]).find(b=>b.id===id));
 if(rows.some(b=>!b))throw Error('A selected brief could not be found.');
 return rows;
}
export function mountBriefEditor(root,db,user,{edition=false}={}){
 let records=[],choices=[],editing=null,selected=new Set(),ready=false,busy=false,editorAccount=user.id,selectionVersion=0;
 root.replaceChildren();
 const notice=el('p',null,'brief-editor-status');notice.setAttribute('role','status');
 const library=el('div',null,'brief-library'),form=el('form',null,'brief-editor-form'),preview=el('div',null,'brief-editor-preview');preview.hidden=true;
 const title=el('h3','New brief'),headline=el('input'),body=el('textarea'),author=el('input'),related=el('select');
 headline.required=true;body.required=true;author.required=true;body.rows=5;
 headline.maxLength=240;body.maxLength=10000;author.maxLength=160;
 const actions=el('div',null,'brief-editor-actions');
 const save=btn('SAVE DRAFT',()=>perform(()=>persist(false)));
 const publish=btn('PUBLISH BRIEF',()=>perform(async()=>{if(!form.reportValidity())return;if(!confirm('Publish this brief to the LIVE Tribune now?'))return;await persist(true);}));
 const previewBtn=btn('PREVIEW',()=>{preview.replaceChildren(B.card({...values(),published_at:editing?.published_at||null}));preview.hidden=false;});
 const reset=btn('NEW BRIEF',()=>open(null));
 actions.append(save,previewBtn,reset);if(!edition)actions.append(publish);
 form.append(title,field('Headline',headline),field('Body',body),field('Author signature',author),field('Related investigation (optional)',related),actions,preview);
 form.addEventListener('submit',e=>e.preventDefault());
 const refresh=btn('REFRESH BRIEFS',()=>perform(load));
 root.append(notice,refresh,library,form);
 function say(t){notice.textContent=t;}
 function values(){const choice=choices.find(x=>x.href===related.value);const existing=editing?.related_href===related.value?{title:editing.related_title,href:editing.related_href}:null;const r=choice||existing;return{headline:headline.value.trim(),body:body.value.trim(),author:author.value.trim()||B.AUTHOR,related_title:r?.title||null,related_href:r?.href||null};}
 function options(value=''){related.replaceChildren(new Option('— No related investigation —',''));for(const c of choices)related.add(new Option(c.title,c.href));if(value&&!choices.some(c=>c.href===value))related.add(new Option((editing?.related_title||'Previously selected investigation')+' (saved)',value));related.value=value;}
 function open(b){editing=b;title.textContent=b?'Edit '+(b.headline||'untitled brief'):'New brief';headline.value=b?.headline||'';body.value=b?.body||'';author.value=b?.author||B.AUTHOR;options(b?.related_href||'');preview.hidden=true;preview.replaceChildren();save.textContent=b?.status==='published'?'SAVE LIVE CHANGES':b?.status==='archived'?'SAVE ARCHIVED CHANGES':'SAVE DRAFT';publish.hidden=b?.status==='published';}
 async function perform(fn){if(busy)return;busy=true;try{await fn();}catch(e){say(e.message||String(e));}finally{busy=false;}}
 async function persist(publishNow){
  if(!ready)throw Error('Brief library is unavailable; reload before saving.');
  const row=values();if((publishNow||editing?.status==='published')&&(!row.headline||!row.body)){say('Enter a headline and body before publishing.');return;}
  if(editing?.status==='published'&&!confirm('Save these changes to the live brief?'))return;
  const version=selectionVersion;const status=publishNow?'published':editing?.status||'draft';
  Object.assign(row,{editor_id:editorAccount,status,updated_at:new Date().toISOString(),published_at:publishNow?new Date().toISOString():editing?.published_at||null});
  const query=editing?db.from(TABLE).update(row).eq('id',editing.id).eq('editor_id',editorAccount).eq('status',editing.status):db.from(TABLE).insert(row);
  const {data,error}=await query.select(B.FIELDS).single();if(error)throw Error(error.message);
  if(edition&&version===selectionVersion)selected.add(data.id);
  await load();if(version===selectionVersion)open(data);say(publishNow?'Brief published.':status==='draft'?'Private draft saved.':'Changes saved.');
 }
 async function change(b,status){if(!confirm((status==='archived'?'Archive':'Unpublish')+' this brief? It will leave the homepage. Published edition snapshots remain in their archives.'))return;
 const {error}=await db.from(TABLE).update({status,updated_at:new Date().toISOString()}).eq('id',b.id).eq('editor_id',editorAccount).eq('status',b.status).select('id').single();if(error)throw Error(error.message);if(editing?.id===b.id)open(null);await load();say(status==='archived'?'Brief archived.':'Brief returned to private drafts.');}
 function render(){library.replaceChildren();const list=edition?records.filter(b=>b.status==='draft'||selected.has(b.id)):records;
  if(!list.length)library.append(el('p',edition?'No saved brief drafts yet. Create one below.':'No briefs yet.'));
  for(const b of list){const box=el('div',null,'brief-library-row');if(edition){const cb=el('input');cb.type='checkbox';cb.checked=selected.has(b.id);cb.addEventListener('change',()=>{if(cb.checked)selected.add(b.id);else selected.delete(b.id);});box.append(field((b.headline||'Untitled')+' · '+b.status,cb));if(b.status==='draft')box.append(btn('EDIT',()=>open(b)));}else{box.append(el('strong',(b.headline||'Untitled')+' · '+b.status),btn('EDIT',()=>open(b)));if(b.status==='published')box.append(btn('UNPUBLISH',()=>perform(()=>change(b,'draft'))));if(b.status!=='archived')box.append(btn('ARCHIVE',()=>perform(()=>change(b,'archived'))));}library.append(box);}
  if(edition)for(const id of selected)if(!records.some(b=>b.id===id)){const box=el('div',null,'brief-library-row');box.append(el('p','Previously selected brief unavailable.'),btn('REMOVE SELECTION',()=>{selected.delete(id);render();}));library.append(box);}
 }
 async function load(){
  const {data,error}=await db.from(TABLE).select(B.FIELDS).eq('editor_id',editorAccount).order('updated_at',{ascending:false});
  if(error){ready=false;throw Error('Briefs unavailable: '+error.message);}
  ready=true;records=data||[];render();
  try{choices=await investigationChoices(db);options(related.value);}catch(e){say('Investigation list unavailable. Existing links are preserved; no new link can be selected. '+e.message);}
 }
 open(null);perform(load);
 return {get ready(){return ready;},ids:()=>[...selected],setIds(ids=[]){selectionVersion++;selected=new Set(ids);open(null);render();},refresh:()=>perform(load)};
}
