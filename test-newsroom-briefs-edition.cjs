/* Actual Edition Manager + archive browser rehearsal. All network traffic except local files is mocked/blocked. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:8877';
const mock=`
const editor={id:'editor',email:'editor@example.invalid'};
const article={id:'lead',headline:'Local lead investigation',author:'Frank',summary:'Summary',story:'Complete local investigation',categories:[]};
const brief={id:'brief-a',editor_id:'editor',headline:'Selected local brief',body:'Private brief body',author:'Frank',status:'draft',related_title:'Local lead investigation',related_href:'preview-editions.html?edition=old-issue&article=lead',published_at:null};
const puzzle={grid:['ABC############',...Array(14).fill('###############')],clues:[{n:1,r:0,c:0,d:'A',clue:'Fixture',answer:'ABC'}]};
const draft={id:'draft-a',editor_id:'editor',title:'Local with briefs',edition_date:'2026-12-17',volume_number:1,issue_number:2,main_article_id:'lead',bulletin_left_id:null,bulletin_right_id:null,comics_notes:'',crossword_notes:'',crossword_draft_id:'puzzle',newsroom_brief_ids:['brief-a']};
const plain={...draft,id:'draft-b',title:'Local without briefs',newsroom_brief_ids:[]};
const store=window.__fixtureStore??=({
 tables:{tribune_editors:[{user_id:'editor'}],tribune_prod_article_drafts:[article],tribune_prod_editions:[draft,plain],tribune_prod_edition_comics:[],tribune_prod_comic_drafts:[],tribune_prod_crossword_drafts:[{id:'puzzle',title:'Local crossword',puzzle}],tribune_newsroom_briefs:[brief],tribune_live_standalone_articles:[],tribune_live_published_editions:[{id:'old-issue',title:'Older issue',edition_date:'2026-11-11',volume_number:1,issue_number:1,published_at:'2026-11-11T12:00:00Z',content:{main:article,comics:[{id:'old-comic',title:'Old comic',series:'Test series',image_url:''}],crossword:{title:'Older crossword',puzzle},newsroom_briefs:[{...brief,id:'archive-brief',status:'published',headline:'Archived snapshot',published_at:'2026-11-11T12:00:00Z'}]}}]},calls:[]});
export function createClient(){
 return {auth:{getUser:async()=>({data:{user:editor},error:null}),signOut:async()=>({error:null})},
 from(table){let rows=store.tables[table]??=[],mode='select',payload,filters=[],single=false,fields='*';const q={select(f='*'){fields=f;return q},eq(k,v){filters.push(r=>r[k]===v);return q},in(k,v){filters.push(r=>v.includes(r[k]));return q},order(){return q},limit(){return q},range(){return q},single(){single=true;return q},maybeSingle(){single=true;return q},insert(v){mode='insert';payload=v;return q},update(v){mode='update';payload=v;return q},delete(){mode='delete';return q},then(resolve){
 let data=rows.filter(r=>filters.every(f=>f(r)));if(mode==='insert'){data=(Array.isArray(payload)?payload:[payload]).map(v=>({id:v.id||'pub-'+(rows.length+1),...v}));rows.push(...data)}
 if(mode==='update')data.forEach(r=>Object.assign(r,payload));if(mode==='delete'){for(const r of data)rows.splice(rows.indexOf(r),1)}
 if(mode!=='select')store.calls.push({table,mode,payload});
 resolve({data:single?(data[0]||null):data,error:null});
 }};return q},
 rpc:async(name,args)=>{store.calls.push({name,args});return {data:'published-brief-issue',error:null}},
 storage:{from:()=>({createSignedUrl:async()=>({data:{signedUrl:''}}),download:async()=>({data:new Blob(['comic'],{type:'image/png'})}),upload:async()=>({error:null}),getPublicUrl:()=>({data:{publicUrl:''}})})}};
}
`;
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1300,height:900}});page.on('dialog',d=>d.accept());
 page.setDefaultTimeout(12000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{const u=route.request().url();
 if(u.includes('cdn.jsdelivr.net/npm/@supabase/supabase-js'))return route.fulfill({contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},body:mock});
 if(u.startsWith(base+'/article-community.js'))return route.fulfill({contentType:'application/javascript',body:'export function mountCommunity(){}'});
 if(u.startsWith(base))return route.continue();return route.abort();
 });
 try{
 await page.goto(base+'/edition-manager.html');
 const saved=page.locator('#saved .saved').filter({hasText:'Local with briefs'});await saved.waitFor();
 await saved.getByRole('button',{name:'OPEN',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#edition-brief-editor input[type=checkbox]')?.checked===true);
 const checkbox=page.locator('#edition-brief-editor input[type=checkbox]').first();
 await checkbox.uncheck();await page.locator('#save').click();
 await page.waitForFunction(()=>window.__fixtureStore.tables.tribune_prod_editions[0].newsroom_brief_ids.length===0 && document.querySelector('#edition-save-feedback').textContent.startsWith('Saved!'));
 await page.locator('#saved .saved').filter({hasText:'Local with briefs'}).getByRole('button',{name:'OPEN',exact:true}).click();
 assert.equal(await checkbox.isChecked(),false);await checkbox.check();await page.locator('#save').click();
 await page.waitForFunction(()=>window.__fixtureStore.tables.tribune_prod_editions[0].newsroom_brief_ids[0]==='brief-a' && document.querySelector('#edition-save-feedback').textContent.startsWith('Saved!'));
 const downloaded=page.waitForEvent('download');await page.locator('#export-release-package').click();const download=await downloaded;const exported=JSON.parse(require('node:fs').readFileSync(await download.path(),'utf8'));assert.equal(exported.newsroom_briefs[0].id,'brief-a');assert.equal(exported.newsroom_briefs[0].status,'draft');
 await page.locator('#saved .saved').filter({hasText:'Local with briefs'}).getByRole('button',{name:'PREVIEW',exact:true}).click();
 await page.locator('#edition-proof summary').click();
 await page.locator('#edition-proof .newsroom-brief').getByRole('heading',{name:'Selected local brief'}).waitFor();
 await page.frameLocator('#real-front-proof').getByRole('heading',{name:'Selected local brief'}).waitFor();
 await page.locator('#saved .saved').filter({hasText:'Local with briefs'}).getByRole('button',{name:'PUBLISH EDITION TO LIVE NEWSPAPER'}).click();
 await page.waitForFunction(()=>window.__fixtureStore.calls.some(c=>c.name==='tribune_publish_edition_with_briefs'));
 const rpc=await page.evaluate(()=>window.__fixtureStore.calls.find(c=>c.name==='tribune_publish_edition_with_briefs'));
 assert.equal(rpc.args.p_row.content.main.headline,'Local lead investigation');assert.equal(rpc.args.p_row.content.crossword.title,'Local crossword');
 await page.locator('#saved .saved').filter({hasText:'Local without briefs'}).getByRole('button',{name:'PUBLISH EDITION TO LIVE NEWSPAPER'}).click();
 await page.waitForFunction(()=>window.__fixtureStore.calls.some(c=>c.table==='tribune_live_published_editions'&&c.mode==='insert'));
 const plain=await page.evaluate(()=>window.__fixtureStore.calls.find(c=>c.table==='tribune_live_published_editions'&&c.mode==='insert'));
 assert.equal(plain.payload.source_edition_id,'draft-b');assert.ok(plain.payload.content.crossword);
 console.log('PASS: real Edition Manager selection save/reopen, private export, private edition proof, selected-brief RPC path and unchanged no-brief insert path with crossword payload (mock database).');
 await page.goto(base+'/preview-editions.html?edition=old-issue&article=lead');
 await page.locator('#investigation-lead').getByText('Complete local investigation').waitFor();
 await page.locator('.newsroom-brief').getByRole('heading',{name:'Archived snapshot'}).waitFor();
 assert.equal(await page.locator('.newsroom-brief .brief-related a').getAttribute('href'),'preview-editions.html?edition=old-issue&article=lead');
 assert.equal(await page.getByText('THE OBITUARY PAGES · Old comic').count(),1);assert.equal(await page.getByText('PLAY THIS EDITION’S CROSSWORD').count(),1);
 assert.ok(page.url().includes('&article=lead'));
 await page.locator('.newsroom-brief .brief-related a').click();await page.locator('#investigation-lead').getByText('Complete local investigation').waitFor();
 console.log('PASS: archived full-length investigation deep link, historical brief snapshot, comic and crossword archive controls.');
 assert.deepEqual(errors,[]);
 }catch(e){console.error('PAGE ERRORS',errors); console.error('STATE',await page.locator('#status').textContent().catch(()=>'')); console.error('PROOF',await page.locator('#proof-content').textContent().catch(()=>''));throw e}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
