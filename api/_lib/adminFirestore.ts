import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import config from '../../firebase-applet-config.json' with { type: 'json' };

export function adminDatabase() {
  const name = 'catalog-admin';
  let app = getApps().find(item => item.name === name);
  if (!app) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT is not configured');
    const account = JSON.parse(raw);
    if (account.project_id !== config.projectId) throw new Error('Service account project differs from storefront');
    app = initializeApp({ credential: cert(account), projectId: config.projectId }, name);
  }
  return getFirestore(app, config.firestoreDatabaseId || '(default)');
}
