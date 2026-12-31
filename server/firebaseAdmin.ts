// Keep the existing services' document type signatures during the transition.
// The deployed store implements only the methods those services use.
import type { Firestore } from 'firebase-admin/firestore';
import type { Auth } from 'firebase-admin/auth';
import { adminDb as store, adminAuth as identity } from '../edge/auth';
export const adminDb=store as unknown as Firestore;
export const adminAuth=identity as unknown as Auth;
