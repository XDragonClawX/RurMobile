import { initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import { getAuth, signInAnonymously } from 'firebase/auth';
import { collection, doc, getFirestore, serverTimestamp, setLogLevel, writeBatch } from 'firebase/firestore/lite';
import { config, siteKey, type Feedback } from './feedback';

// A named app keeps the anonymous feedback identity separate from any future game login.
const app = initializeApp(config, 'rurnova-feedback');
initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(siteKey) });
const auth = getAuth(app);
// The SDK can log the entire request, including the player's text, on failed commits.
setLogLevel('silent');
const db = getFirestore(app);

export async function deliver(data: Feedback & { version: string }) {
  await auth.authStateReady();
  const user = auth.currentUser ?? (await signInAnonymously(auth)).user;
  const entry = doc(collection(db, 'feedback'));
  const batch = writeBatch(db);
  const created = serverTimestamp();
  batch.set(doc(db, 'feedbackLimits', user.uid), { created, entry: entry.id });
  batch.set(entry, { ...data, created, status: 'pending' });
  // Lite resolves only after the backend acknowledges both writes.
  await batch.commit();
  return entry.id.slice(0, 8);
}
