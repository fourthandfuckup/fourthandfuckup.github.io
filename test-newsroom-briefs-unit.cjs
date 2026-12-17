/* Pure/in-memory regression tests; no network, no real database. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
class Element{
 constructor(tag){this.tagName=tag;this.children=[];this.handlers={};this._text='';this.value='';this.hidden=false;}
 set textContent(v){this._text=v;this.children=[]}get textContent(){return this._text+this.children.map(c=>c.textContent).join('')}
 append(...nodes){for(const n of nodes){if(n.parent)n.parent.children.splice(n.parent.children.indexOf(n),1);n.parent=this;this.children.push(n);}}
 replaceChildren(...nodes){this.children=[];this._text='';this.append(...nodes)}
 add(n){this.append(n)}
 setAttribute(){}
 addEventListener(k,fn){this.handlers[k]=fn}
 click(){return this.handlers.click?.()}
 reportValidity(){return true}
 get isConnected(){return true}
 after(n){if(n.parent)n.parent.children.splice(n.parent.children.indexOf(n),1);n.parent=this.parent;this.parent.children.splice(this.parent.children.indexOf(this)+1,0,n)}
 before(n){if(n.parent)n.parent.children.splice(n.parent.children.indexOf(n),1);n.parent=this.parent;this.parent.children.splice(this.parent.children.indexOf(this),0,n)}
 querySelectorAll(k){return this.children.flatMap(x=>[...(k.startsWith('.')?x.className===k.slice(1)?[x]:[]:x.tagName===k?[x]:[]),...x.querySelectorAll(k)])}
 querySelector(k){return this.querySelectorAll(k)[0]||null;}
}
global.window=global;global.Option=function(t,v){const e=new Element('option');e.textContent=t;e.value=v;return e};
const main=new Element('section'),sidebar=new Element('aside'),tip=new Element('section'),latest=new Element('section'),bulletin=new Element('section'),h2=new Element('h2');tip.className='front-lower-tip';bulletin.className='weekly-strip';h2.textContent='THE BENCHWARMER BULLETIN';bulletin.append(h2);main.append(latest,bulletin);sidebar.append(tip);
const media={matches:false,addEventListener(_,cb){this.change=cb}};
global.matchMedia=()=>media;
global.document={createElement:t=>new Element(t),querySelector:s=>s.includes('sidebar')?sidebar:main};
require('./newsroom-briefs.js');
const B=global.TribuneBriefs,records=[];
for(let i=1;i<=6;i++)records.push({id:String(i),headline:'Brief '+i,body:'Body',author:B.AUTHOR,status:i===5?'draft':i===6?'archived':'published',published_at:'2026-12-1'+i+'T12:00:00Z',related_title:null,related_href:null,editor_id:'editor'});
assert.deepEqual(B.latest(records).map(x=>x.id),['4','3','2']);
assert.equal(B.section(B.latest(records.slice(4))),null);
assert.equal(B.card({...records[0],related_title:'Unsafe',related_href:'javascript:alert(1)'}).querySelector('a'),null);
assert.equal(B.card({...records[0],related_title:'Related',related_href:'article.html?id=story'}).querySelector('a').href,'article.html?id=story');
B.mount(records);const group=sidebar.children[1];assert.equal(group.className,'newsroom-briefs');media.matches=true;media.change();assert.equal(main.children[1],group);media.matches=false;media.change();assert.equal(sidebar.children[1],group);
global.TRIBUNE_ARTICLES=[{id:'story',title:'Story',status:'published'},{id:'private',title:'Unpublished',status:'draft'}];
let count=100;
const db={from(table){let mode='select',payload,filters=[],single=false;const q={select(){return q},eq(k,v){filters.push(x=>x[k]===v);return q},in(k,v){filters.push(x=>v.includes(x[k]));return q},order(){return q},range(){return q},insert(x){mode='insert';payload=x;return q},update(x){mode='update';payload=x;return q},single(){single=true;return q},then(resolve){let rows=table==='tribune_newsroom_briefs'?records:[];let data=rows.filter(x=>filters.every(f=>f(x)));if(mode==='insert'){const row={id:String(++count),...payload};records.push(row);data=[row];}if(mode==='update')data.forEach(x=>Object.assign(x,payload));resolve({data:single?data[0]:data,error:null});}};return q;}};
global.confirm=()=>true;
(async()=>{
 const code=fs.readFileSync(path.join(__dirname,'newsroom-brief-editor.js'),'utf8');
 const {mountBriefEditor,getEditionBriefs,investigationChoices}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 assert.deepEqual((await investigationChoices(db)).map(x=>x.href),['article.html?id=story']);
 const root=new Element('div'),ui=mountBriefEditor(root,db,{id:'editor'});
 const wait=()=>new Promise(r=>setTimeout(r,10));await wait();
 const button=t=>root.querySelectorAll('button').find(b=>b.textContent===t);
 const form=root.querySelector('form'),head=form.querySelector('input'),body=form.querySelector('textarea'),related=form.querySelector('select');
 head.value='Linked draft';body.value='Draft content';related.value='article.html?id=story';button('SAVE DRAFT').click();await wait();
 button('NEW BRIEF').click();assert.equal(related.value,'');assert.equal(form.querySelectorAll('input')[1].value,B.AUTHOR);
 head.value='Unlinked draft';body.value='Separate content';button('SAVE DRAFT').click();await wait();
 const first=records.find(b=>b.headline==='Linked draft'),second=records.find(b=>b.headline==='Unlinked draft');
 assert.equal(first.related_href,'article.html?id=story');assert.equal(second.related_href,null);assert.equal(second.status,'draft');
 button('PUBLISH BRIEF').click();await wait();assert.equal(second.status,'published');assert.equal(B.latest(records)[0].id,second.id);
 const publishedRow=root.querySelectorAll('.brief-library-row').find(r=>r.textContent.includes('Unlinked draft'));publishedRow.querySelectorAll('button').find(b=>b.textContent==='UNPUBLISH').click();await wait();assert.equal(second.status,'draft');
 const draftRow=root.querySelectorAll('.brief-library-row').find(r=>r.textContent.includes('Unlinked draft'));draftRow.querySelectorAll('button').find(b=>b.textContent==='ARCHIVE').click();await wait();assert.equal(second.status,'archived');
 const editionRoot=new Element('div'),edition=mountBriefEditor(editionRoot,db,{id:'editor'},{edition:true});await wait();edition.setIds([first.id]);assert.deepEqual(edition.ids(),[first.id]);assert.equal((await getEditionBriefs(db,edition.ids()))[0].related_href,'article.html?id=story');edition.setIds([]);assert.deepEqual(edition.ids(),[]);
 console.log('PASS: rotation, empty section, safe links, responsive DOM placement, published-only investigation choices, new-brief reset, draft isolation, publish/unpublish/archive, edition selection lookup/reset (mock DB).');
})().catch(e=>{console.error(e);process.exit(1)});
