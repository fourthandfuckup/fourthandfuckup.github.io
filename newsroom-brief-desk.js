import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import {mountBriefEditor} from './newsroom-brief-editor.js?v=1';
const db=createClient('https://nlckcelwfcoszbvqyeyr.supabase.co','sb_publishable_CrRNQGAZoc6TtT3wFe3sUg_hoYuupy8');
const $=id=>document.getElementById(id);const say=t=>$('brief-auth-status').textContent=t;
async function auth(){
 const {data:{user},error}=await db.auth.getUser();
 const membership=user&&!error?await db.from('tribune_editors').select('user_id').eq('user_id',user.id).maybeSingle():null;
 const allowed=!!membership?.data&&!membership.error;
 $('brief-auth').hidden=allowed;$('brief-editor').hidden=!allowed;$('brief-signout').hidden=!allowed;
 if(allowed){say('Signed in as '+user.email);mountBriefEditor($('brief-editor'),db,user);}else{$('brief-editor').replaceChildren();say('Sign in with your authorised Tribune email.');}
}
$('brief-signin').onclick=async()=>{const email=$('brief-email').value.trim();if(!email)return;const {error}=await db.auth.signInWithOtp({email,options:{shouldCreateUser:false,emailRedirectTo:location.origin+location.pathname}});say(error?error.message:'Check your email for the secure sign-in link.');};
$('brief-signout').onclick=async()=>{await db.auth.signOut();await auth();};
auth().catch(e=>say('Could not verify editor session: '+e.message));
