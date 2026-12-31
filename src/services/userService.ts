import { updateProfile, User as FirebaseUser } from 'firebase/auth';
import { auth } from '../lib/firebaseClient';
import { authenticatedFetch } from './apiClient';
import type { User } from '../types';
function normalizeTimestamp(val: any): string | null {
  if (!val) return null;
  if (typeof val.toDate === "function") {
    return val.toDate().toISOString();
  }
  if (val.seconds !== undefined) {
    return new Date(val.seconds * 1000).toISOString();
  }
  if (val instanceof Date) {
    return val.toISOString();
  }
  if (typeof val === "string") {
    return val;
  }
  return null;
}

export function mapFirebaseUserToAppUser(firebaseUser: FirebaseUser, data: Record<string, any>): User {
  return {
    uid: firebaseUser.uid,
    email: firebaseUser.email || data?.email || "",
    displayName: data?.displayName || firebaseUser.displayName || "Pengguna Cyber",
    photoURL: data?.photoURL || firebaseUser.photoURL || `https://api.dicebear.com/7.x/pixel-art/svg?seed=${encodeURIComponent(firebaseUser.displayName || firebaseUser.uid)}`,
    role: (data?.role as "user" | "admin") || "user",
    accountStatus: (data?.accountStatus as "active" | "disabled" | "deleted") || "active",
    onboardingCompleted: !!data?.onboardingCompleted,
    
    // Server-authoritative learning stats from the profile API
    totalXp: typeof data?.totalXp === "number" ? data.totalXp : 0,
    currentLevel: typeof data?.currentLevel === "number" ? data.currentLevel : 1,
    learningStreak: typeof data?.learningStreak === "number" ? data.learningStreak : 0,
    longestStreak: typeof data?.longestStreak === "number" ? data.longestStreak : (data?.learningStreak ?? 0),
    lastStudyDate: data?.lastStudyDate || data?.lastLearningDate || null,
    lastActiveAt: normalizeTimestamp(data?.lastActiveAt) || null,
    createdAt: normalizeTimestamp(data?.createdAt) || new Date().toISOString(),
    updatedAt: normalizeTimestamp(data?.updatedAt) || new Date().toISOString(),
    
    providerIds: firebaseUser.providerData?.map(p => p.providerId) || [],
    emailVerified: firebaseUser.emailVerified,
    bio: data?.bio || "",
    learningGoal: data?.learningGoal || "",
    skillLevel: data?.skillLevel || "",
    interests: data?.interests || [],
    studyTime: data?.studyTime || "",
  };
}

export function buildSafeProfileUpdates(updates: Partial<User>): Record<string, any> {
  const safeUpdates: any = {};
  if (updates.displayName !== undefined) safeUpdates.displayName = updates.displayName;
  if (updates.bio !== undefined) safeUpdates.bio = updates.bio;
  if (updates.photoURL !== undefined) safeUpdates.photoURL = updates.photoURL;
  if (updates.learningGoal !== undefined) safeUpdates.learningGoal = updates.learningGoal;
  if (updates.skillLevel !== undefined) safeUpdates.skillLevel = updates.skillLevel;
  if (updates.interests !== undefined) safeUpdates.interests = updates.interests;
  if (updates.studyTime !== undefined) safeUpdates.studyTime = updates.studyTime;
  if (updates.onboardingCompleted !== undefined) safeUpdates.onboardingCompleted = updates.onboardingCompleted;
  return safeUpdates;
}

const changes = new EventTarget();
async function profile(uid:string,method='GET',updates?:Partial<User>):Promise<User|null>{
  const user=auth.currentUser;
  if(!user||uid!==user.uid) throw Error('Sesi pengguna tidak valid.');
  const response=await authenticatedFetch('/api/me/profile',{method,body:updates?JSON.stringify(buildSafeProfileUpdates(updates)):undefined});
  if(!response.ok)throw Error('Gagal menyinkronkan profil.');
  const data=await response.json();
  if(auth.currentUser?.uid!==uid)throw Error('Sesi telah berubah.');
  const result=data?mapFirebaseUserToAppUser(user,data):null;
  if(method!=='GET'&&result) changes.dispatchEvent(new CustomEvent('profile',{detail:result}));
  return result;
}
export const getUserProfile=(uid:string)=>profile(uid);
export async function createUserProfileIfMissing(user:FirebaseUser){return (await profile(user.uid,'POST'))!}
export async function updateOwnUserProfile(updates:Partial<User>){await profile(auth.currentUser?.uid||'','PATCH',updates)}
export async function completeOwnOnboarding(input:Pick<User,'learningGoal'|'skillLevel'|'interests'|'studyTime'>){
  return (await profile(auth.currentUser?.uid||'','PATCH',{...input,onboardingCompleted:true}))!;
}
export function subscribeToUserProfile(uid:string,onProfile:(u:User|null)=>void,onError:(e:Error)=>void){
  let version=0;
  const refresh=async()=>{
    const v=++version;
    try{const user=await getUserProfile(uid);if(version===v)onProfile(user)}
    catch(e){if(version===v)onError(e as Error)}
  };
  const listener=(event:Event)=>{const u=(event as CustomEvent<User>).detail;if(u.uid===uid){version++;onProfile(u)}};
  changes.addEventListener('profile',listener);
  window.addEventListener('focus',refresh);
  window.addEventListener('learning-updated',refresh);
  void refresh();
  return ()=>{version++;changes.removeEventListener('profile',listener);window.removeEventListener('focus',refresh);window.removeEventListener('learning-updated',refresh)};
}
export async function uploadCurrentUserAvatar(file:File){
  const user=auth.currentUser;
  if(!user||file.size>2097152||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Pilih gambar JPG, PNG, atau WEBP maksimal 2 MB.');
  const r=await authenticatedFetch('/api/me/avatar',{method:'POST',body:file,headers:{'content-type':file.type}});
  if(!r.ok||auth.currentUser?.uid!==user.uid)throw Error('Gagal mengunggah avatar.');
  const photoURL=new URL((await r.json()).path,location.origin).href;
  await updateProfile(user,{photoURL});
  await profile(user.uid,'PATCH',{photoURL});
  return photoURL;
}
