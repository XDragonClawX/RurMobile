import { getApps, initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import { GoogleAuthProvider, getAuth, onAuthStateChanged, signInAnonymously, signInWithPopup, signOut } from 'firebase/auth';
import {
  collection, deleteDoc, doc, getDoc, getDocs, getFirestore, limit, orderBy, query,
  serverTimestamp, setLogLevel, updateDoc, writeBatch,
} from 'firebase/firestore/lite';
import {
  config, siteKey, CONTACT_PATTERN, FEEDBACK_LIMITS, topics,
  type Feedback, type FeedbackEntry, type FeedbackStatus, type FeedbackUser,
} from './feedback';

function feedbackApp(name: string) {
  const app = getApps().find(existing => existing.name === name) ?? initializeApp(config, name);
  if (siteKey) {
    initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(siteKey),
      isTokenAutoRefreshEnabled: true,
    });
  }
  return { auth: getAuth(app), db: getFirestore(app, config.firestoreDatabaseId) };
}

// Never attach a Google account to a player's submission, even on an admin device.
setLogLevel('silent');
const { auth, db } = feedbackApp('rurnova-feedback');
let writer: ReturnType<typeof feedbackApp> | undefined;
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: 'select_account' });

export function subscribeFeedbackAuth(callback: (user: FeedbackUser | null) => void, failed: () => void) {
  let active = true;
  const unsubscribe = onAuthStateChanged(auth, async user => {
    if (!user || user.isAnonymous) return callback(null);
    try {
      const grant = await getDoc(doc(db, 'feedbackAdmins', user.uid));
      if (!active || auth.currentUser !== user) return;
      if (!user.emailVerified || !user.email || grant.data()?.enabled !== true) {
        failed();
        await signOut(auth);
      } else callback({ uid: user.uid, email: user.email });
    } catch {
      if (active && auth.currentUser === user) {
        callback(null);
        failed();
      }
    }
  });
  return () => { active = false; unsubscribe(); };
}

export async function signInForFeedback() {
  await signInWithPopup(auth, provider);
}

export async function signOutFeedback() {
  await signOut(auth);
}

export async function deliver(data: Feedback & { version: string }) {
  const sender = writer ??= feedbackApp('rurnova-submissions');
  await sender.auth.authStateReady();
  const activeUser = sender.auth.currentUser ?? (await signInAnonymously(sender.auth)).user;
  if (!activeUser.isAnonymous) throw new Error('Anonyme Anmeldung erforderlich.');

  const message = data.message.trim().slice(0, FEEDBACK_LIMITS.messageMax);
  if (message.length < FEEDBACK_LIMITS.messageMin) throw new Error('Bitte schreibe mindestens 3 Zeichen.');
  const contact = data.contact.trim().slice(0, FEEDBACK_LIMITS.contactMax);
  if (!CONTACT_PATTERN.test(contact)) throw new Error('Ungültige E-Mail-Adresse.');

  const entry = doc(collection(sender.db, 'feedback'));
  const batch = writeBatch(sender.db);
  const created = serverTimestamp();
  batch.set(doc(sender.db, 'feedbackLimits', activeUser.uid), { created, entry: entry.id });
  batch.set(entry, {
    topic: (topics as readonly string[]).includes(data.topic) ? data.topic : 'Sonstiges',
    rating: Math.min(5, Math.max(0, Math.round(Number(data.rating) || 0))),
    message, contact,
    context: data.context.slice(0, FEEDBACK_LIMITS.contextMax),
    version: data.version.slice(0, FEEDBACK_LIMITS.versionMax),
    authorUid: activeUser.uid,
    authorEmail: '',
    authorName: '',
    delivery: 'pending',
    status: 'pending',
    created,
  });
  await batch.commit();
  return entry.id.slice(0, 8);
}

export async function listFeedbackEntries(): Promise<FeedbackEntry[]> {
  const q = query(collection(db, 'feedback'), orderBy('created', 'desc'), limit(50));
  const snap = await getDocs(q);
  return snap.docs.map(item => {
    const d = item.data();
    const text = (key: string) => typeof d[key] === 'string' ? d[key] : '';
    return {
      id: item.id,
      topic: text('topic') || 'Sonstiges',
      rating: typeof d.rating === 'number' ? d.rating : 0,
      message: text('message'),
      contact: text('contact'),
      context: text('context'),
      version: text('version'),
      authorEmail: text('authorEmail'),
      authorName: text('authorName'),
      status: d.status === 'reviewed' || d.status === 'done' ? d.status : 'pending',
      delivery: d.delivery === 'sent' || d.status === 'sent' || d.sentAt
        ? (d.channel === 'gmail' ? 'Gmail' : d.channel === 'telegram' ? 'Telegram' : 'Versendet')
        : d.delivery === 'pending' ? 'Versand offen' : 'Altbestand',
      createdAt: d.created?.toDate?.() ?? null,
    };
  });
}

export async function updateFeedbackStatus(id: string, status: FeedbackStatus) {
  await updateDoc(doc(db, 'feedback', id), { status, updatedAt: serverTimestamp() });
}

export async function deleteFeedbackEntry(id: string) {
  await deleteDoc(doc(db, 'feedback', id));
}
