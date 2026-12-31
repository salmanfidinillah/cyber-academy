import express from 'express';
import { z } from 'zod';
import { adminDb, bridge } from './store';
import { authenticateUser } from '../server/middleware/auth';
import type { AuthenticatedRequest } from '../server/types';
const router=express.Router();
const editable=z.object({
  displayName:z.string().trim().min(1).max(120),bio:z.string().max(1600),
  photoURL:z.string().url().startsWith('https://').max(2048),
  learningGoal:z.string().max(500),skillLevel:z.string().max(100),
  interests:z.array(z.string().max(120)).max(50),studyTime:z.string().max(100),
  onboardingCompleted:z.boolean()
}).partial().strict();
router.all('/me/profile', authenticateUser,async(req:AuthenticatedRequest,res)=>{
  const {uid,admin,email,token}=req.authUser!;
  if(!['GET','POST','PATCH'].includes(req.method)){res.sendStatus(405);return}
  const updates=editable.safeParse(req.method==='PATCH'?req.body:{});
  if(!updates.success){res.status(400).json({error:'Periksa kembali isian profil.'});return}
  const ref=adminDb.collection('users').doc(uid);
  try{
    const data=await adminDb.runTransaction(async tx=>{
      const old=(await tx.get(ref)).data();
      const now=new Date().toISOString();
      if(!old && req.method==='GET') return null;
      const profile=old||{uid,accountStatus:'active',createdAt:now,lastActiveAt:now,
        onboardingCompleted:false,displayName:token.name || 'Pengguna Cyber',photoURL:token.picture||''};
      const result={...profile,...updates.data,uid,email,role:admin?'admin':'user'};
      if(!old||req.method==='PATCH'||old.email!==email||old.role!==result.role){
        tx.set(ref,{...result,updatedAt:now});
      }
      return result;
    });
    res.set('Cache-Control','no-store').json(data);
  }catch{res.status(503).json({error:'Profil belum dapat dimuat.'})}
});
router.post('/me/avatar',authenticateUser,express.raw({type:['image/png','image/jpeg','image/webp'],limit:'2mb'}),async(req,res)=>{
  const b=req.body;
  if(!Buffer.isBuffer(b)){res.sendStatus(415);return}
  const ext=b.subarray(0,8).toString('hex')==='89504e470d0a1a0a'?'png':
    b.subarray(0,3).toString('hex')==='ffd8ff'?'jpg':
    b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WEBP'?'webp':'';
  if(!ext || req.headers['content-type']!=='image/'+(ext==='jpg'?'jpeg':ext)){res.sendStatus(415);return}
  try{
    const object=crypto.randomUUID()+'.'+ext;
    const upload=await bridge('avatar',{headers:{'content-type':req.headers['content-type'],'x-object':object},body:new Uint8Array(b)});
    if(!upload.ok)throw Error();
    res.json({path:'/api/avatars/'+object});
  }catch{res.sendStatus(503)}
});
router.get('/avatars/:object',async(req,res)=>{
  if(!/^[a-f0-9-]{36}\.(png|jpg|webp)$/.test(req.params.object)){res.sendStatus(404);return}
  try{
    const file=await bridge('avatar',{headers:{'x-read':'yes','x-object':req.params.object}});
    if(!file.ok){res.sendStatus(404);return}
    res.set({'Content-Type':file.headers.get('content-type')!,'X-Content-Type-Options':'nosniff','Cache-Control':'public,max-age=86400'}).send(Buffer.from(await file.arrayBuffer()));
  }catch{res.sendStatus(503)}
});
export default router;
