import { createRemoteJWKSet, jwtVerify } from 'jose';
import config from '../firebase-applet-config.json';
import { adminDb } from './store';
export { adminDb };
const keys = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const uidRef=(id:string)=>adminDb.collection('users').doc(id);
async function verifyIdToken(token:string){
  const {payload} = await jwtVerify(token,keys,{
    algorithms:['RS256'],audience:config.projectId,issuer:'https://securetoken.google.com/'+config.projectId,
    requiredClaims:['exp','iat','auth_time','sub']
  });
  const uid=payload.sub;
  if(!uid||uid.length>128||Number(payload.auth_time)>Date.now()/1000||Number(payload.iat)>Date.now()/1000)throw Error('Invalid token');
  // Verify Firebase session revocation and disabled accounts as well as signature.
  const response=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+config.apiKey,{
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({idToken:token})
  });
  if(!response.ok) throw Error('Firebase session unavailable');
  const account=(await response.json() as any).users?.[0];
  if(!account||account.localId!==uid||account.disabled||Number(account.validSince)>Number(payload.auth_time))throw Error('Session revoked');
  const profile=(await uidRef(uid).get()).data();
  if(['disabled','deleted'].includes(profile?.accountStatus))throw Error('Inactive account');
  // Only a server-side admin action can create an access override.
  const admin=profile?.accessRole===undefined?payload.admin===true:profile.accessRole==='admin';
  return {...payload,uid,admin,email:account.email||'',name:account.displayName||'',picture:account.photoUrl||''};
}
function asAccount(uid:string,p:Record<string,any>){
  return {uid,displayName:p.displayName,email:p.email,disabled:p.accountStatus==='disabled',
    customClaims:{admin:p.accessRole==='admin'},metadata:{creationTime:p.createdAt,lastSignInTime:p.lastActiveAt}};
}
// The admin UI manages access to Siberaga only. Firebase identities stay in Firebase.
export const adminAuth={
  verifyIdToken,
  async getUser(uid:string){
    const p=(await uidRef(uid).get()).data();if(!p)throw Error('Unknown user');
    return asAccount(uid,p);
  },
  async listUsers(max:number){
    const q=await adminDb.collection('users').limit(max).get();
    return {users:q.docs.map(d=>asAccount(d.id,d.data()!))};
  },
  async updateUser(uid:string,update:{disabled:boolean}){await uidRef(uid).update({accountStatus:update.disabled?'disabled':'active'})},
  async setCustomUserClaims(uid:string,claims:{admin:boolean}){await uidRef(uid).update({accessRole:claims.admin?'admin':'user'})}
};
