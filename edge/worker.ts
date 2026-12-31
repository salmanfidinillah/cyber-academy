// @ts-ignore This module is supplied by Cloudflare Workers.
import { httpServerHandler } from 'cloudflare:node';
import { app } from '../app';
app.listen(8787);
const api=httpServerHandler({port:8787});
export default {
  async fetch(req:Request,env:any,ctx:any){
    const url=new URL(req.url);
    if(url.pathname.startsWith('/__/auth/')){
      url.hostname='cyber-academy-6aeba.firebaseapp.com';
      url.port='';
      url.protocol='https:';
      const headers=new Headers(req.headers);
      for(const key of ['cookie','authorization','host']) headers.delete(key);
      return fetch(url,{method:req.method,headers,body:req.body,redirect:'manual'});
    }
    if(!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    const headers=new Headers(req.headers);
    headers.set('x-forwarded-for',headers.get('cf-connecting-ip')||'127.0.0.1');
    return api.fetch(new Request(req,{headers}),env,ctx);
  }
};
