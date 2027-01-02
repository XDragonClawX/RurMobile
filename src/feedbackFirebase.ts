import { getApps, initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInAnonymously,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import {
  ADMIN_EMAIL,
  CONTACT_PATTERN,
  FEEDBACK_LIMITS,
  topics,
  type Feedback,
  type FeedbackEntry,
  type FeedbackStatus,
  type FeedbackUser,
} from './feedback';

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

// A named app keeps feedback auth isolated cleanly.
const app =
  getApps().find((existing) => existing.name === 'rurnova-feedback') ??
  initializeApp(firebaseConfig, 'rurnova-feedback');

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;
async function testConnection() {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

function toFeedbackUser(user: User | null): FeedbackUser | null {
  if (!user || !user.email || !user.emailVerified) return null;
  const email = user.email.trim();
  return {
    uid: user.uid,
    email,
    displayName: (user.displayName ?? '').trim().slice(0, FEEDBACK_LIMITS.authorNameMax),
    isAdmin: email.toLowerCase() === ADMIN_EMAIL,
  };
}

export function subscribeFeedbackAuth(callback: (user: FeedbackUser | null) => void) {
  return onAuthStateChanged(auth, (user) => {
    callback(toFeedbackUser(user));
  });
}

export async function signInForFeedback(): Promise<FeedbackUser> {
  const credential = await signInWithPopup(auth, googleProvider);
  const mapped = toFeedbackUser(credential.user);
  if (!mapped) {
    throw new Error('Bitte melde dich mit einem bestätigten Google-Konto an.');
  }
  return mapped;
}

export async function signOutFeedback() {
  await signOut(auth);
}

export async function deliver(data: Feedback & { version: string }) {
  await auth.authStateReady();
  const activeUser = auth.currentUser ?? (await signInAnonymously(auth)).user;
  const isAnonymous = activeUser.isAnonymous;
  const verifiedUser = toFeedbackUser(activeUser);
  if (!isAnonymous && !verifiedUser) {
    throw new Error('Bitte melde dich mit einem bestätigten Google-Konto an.');
  }

  const safeTopic = (topics as readonly string[]).includes(data.topic) ? data.topic : 'Sonstiges';
  const safeRating = Math.min(5, Math.max(0, Math.round(Number(data.rating) || 0)));
  const safeMessage = data.message.trim().slice(0, FEEDBACK_LIMITS.messageMax);
  if (safeMessage.length < FEEDBACK_LIMITS.messageMin) {
    throw new Error('Bitte schreibe mindestens 3 Zeichen.');
  }
  const safeContact = data.contact.trim().slice(0, FEEDBACK_LIMITS.contactMax);
  if (!CONTACT_PATTERN.test(safeContact)) {
    throw new Error('Bitte gib eine gültige E-Mail-Adresse ein oder lasse das Feld leer.');
  }
  const safeContext = (data.context ?? '').slice(0, FEEDBACK_LIMITS.contextMax);
  const safeVersion = (data.version ?? '2.1').slice(0, FEEDBACK_LIMITS.versionMax);

  const entry = doc(collection(db, 'feedback'));
  const batch = writeBatch(db);
  const created = serverTimestamp();

  batch.set(doc(db, 'feedbackLimits', activeUser.uid), {
    created,
    entry: entry.id,
  });
  batch.set(entry, {
    topic: safeTopic,
    rating: safeRating,
    message: safeMessage,
    contact: safeContact,
    context: safeContext,
    version: safeVersion,
    authorUid: activeUser.uid,
    authorEmail: isAnonymous ? '' : verifiedUser!.email.slice(0, FEEDBACK_LIMITS.authorEmailMax),
    authorName: isAnonymous ? '' : verifiedUser!.displayName,
    status: 'pending',
    created,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'feedback');
  }
  return entry.id.slice(0, 8);
}

export async function listFeedbackEntries(): Promise<FeedbackEntry[]> {
  await auth.authStateReady();
  const user = toFeedbackUser(auth.currentUser);
  if (!user?.isAdmin) return [];
  const path = 'feedback';
  try {
    const q = query(collection(db, path), orderBy('created', 'desc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((item) => {
      const d = item.data();
      const ts = d.created as Timestamp | undefined;
      return {
        id: item.id,
        topic: typeof d.topic === 'string' ? d.topic : 'Sonstiges',
        rating: typeof d.rating === 'number' ? d.rating : 0,
        message: typeof d.message === 'string' ? d.message : '',
        contact: typeof d.contact === 'string' ? d.contact : '',
        context: typeof d.context === 'string' ? d.context : '',
        version: typeof d.version === 'string' ? d.version : '',
        authorEmail: typeof d.authorEmail === 'string' ? d.authorEmail : '',
        authorName: typeof d.authorName === 'string' ? d.authorName : '',
        status:
          d.status === 'reviewed' || d.status === 'done' || d.status === 'pending'
            ? d.status
            : 'pending',
        createdAt: ts && typeof ts.toDate === 'function' ? ts.toDate() : null,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateFeedbackStatus(id: string, status: FeedbackStatus) {
  const path = `feedback/${id}`;
  try {
    await updateDoc(doc(db, 'feedback', id), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFeedbackEntry(id: string) {
  const path = `feedback/${id}`;
  try {
    await deleteDoc(doc(db, 'feedback', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
