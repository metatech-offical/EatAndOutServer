import admin from 'firebase-admin';
import { env } from './env';

// Centralized Firebase Admin SDK initialization
// This fixes the issue of Firebase being initialized 3 times in the old codebase

const STORAGE_BUCKET = 'eatinout-57b2d.firebasestorage.app';

// Initialize Firebase Admin only once
if (admin.apps.length === 0) {
  admin.initializeApp({
    credential: admin.credential.cert({
      clientEmail: env.FB_CLIENT_EMAIL,
      privateKey: env.FB_PRIVATE_KEY.replace(/\\n/g, '\n'), // Handle escaped newlines
      projectId: env.FB_PROJECT_ID,
    }),
    storageBucket: STORAGE_BUCKET,
  });
}

export const firebaseAdmin = admin;
export const firebaseAuth = admin.auth();
export const firebaseStorage = admin.storage().bucket();
