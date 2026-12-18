import {renderPublishedArticle} from './published-article-reader.js?v=1';
import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
const db=createClient('https://nlckcelwfcoszbvqyeyr.supabase.co','sb_publishable_CrRNQGAZoc6TtT3wFe3sUg_hoYuupy8');
const root=document.getElementById('standalone'),id=new URLSearchParams(location.search).get('id');
if(!id||!/^[0-9a-f-]{36}$/i.test(id)){root.textContent='Invalid article link.';}else{
 const {data:a,error}=await db.from('tribune_live_standalone_articles').select('id,source_draft_id,headline,author,summary,story,categories,image_url,published_at').eq('id',id).maybeSingle();
 if(error||!a){root.textContent='Article unavailable.';}else{
 renderPublishedArticle(root,a,db);
 }
}
