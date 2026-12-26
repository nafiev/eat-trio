// Advanced-mode Pages Function only for /api/*. The dedicated service holds
// all provider bindings; no secret or provider calls from static client assets.
export default {async fetch(request,env){
 const u=new URL(request.url);
 if(!u.pathname.startsWith('/api/'))return env.ASSETS.fetch(request);
 if(!env.EATTRIO_AI_SERVICE?.fetch)return new Response(JSON.stringify({error:'AI assistance is not configured.'}),{status:503,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
 return env.EATTRIO_AI_SERVICE.fetch(request);
}};
