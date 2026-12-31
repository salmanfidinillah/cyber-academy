// Deployed with verify_jwt=false. Authenticate only the Worker, never browser tokens.
// Configure WORKER_KEY_SHA256 via Supabase secrets or substitute its digest at deploy.
const expected = Deno.env.get("WORKER_KEY_SHA256") || "__WORKER_DIGEST__";
Deno.serve(async req => {
  if(req.method !== 'POST') return new Response(null,{status:405});
  const secret = req.headers.get("x-worker-key") || "";
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  const digest = Array.from(new Uint8Array(bytes), b=>b.toString(16).padStart(2,"0")).join("");
  if(!secret || digest !== expected) return new Response(null,{status:403});
  const origin = Deno.env.get("SUPABASE_URL")!;
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const headers = {apikey:key, Authorization:"Bearer "+key};
  const action = new URL(req.url).pathname.split("/").pop();
  if(action === 'avatar'){
    const path = req.headers.get('x-object') || '';
    if(!/^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(path)) return new Response(null,{status:400});
    const read = req.headers.get('x-read') === "yes";
    const res = await fetch(origin+'/storage/v1/object/avatars/'+path, {
      method:read?'GET':'POST',headers:{...headers,'content-type':req.headers.get('content-type') || 'application/octet-stream'},
      body:read?null:req.body
    });
    return new Response(res.ok?res.body:null,{status:res.status,headers:{'content-type':res.headers.get('content-type') || 'application/octet-stream'}});
  }
  if(action!=='read' && action!=='commit') return new Response(null,{status:404});
  const res = await fetch(origin+'/rest/v1/rpc/academy_'+action,{
    method:'POST',headers:{...headers,'content-type':'application/json'},body:req.body
  });
  if(!res.ok){
    const error=await res.json().catch(()=>({}));
    return Response.json({code:error.code || 'db_error'},{status:409});
  }
  return new Response(res.body,{headers:{'content-type':'application/json'}});
});
