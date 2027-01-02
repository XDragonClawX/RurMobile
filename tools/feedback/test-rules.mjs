// node tools/feedback/test-rules.mjs <path-to-emulator.jar> [java executable]
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase/app';
import { getDocs, updateDoc, deleteDoc } from 'firebase/firestore/lite';
import { collection, connectFirestoreEmulator, doc, getDoc, getFirestore, serverTimestamp, setDoc, setLogLevel, writeBatch } from 'firebase/firestore/lite';

const projectId = 'demo-rurnova';
setLogLevel('silent');
const port = 18963;
const emulator = spawn(process.argv[3] || 'java', [
  '-Duser.language=en', '-Duser.country=US',
  '-jar', process.argv[2], '--port', String(port), '--host', '127.0.0.1',
  '--project_id', projectId, '--rules', 'firestore.rules'
], { windowsHide: true, stdio: ['ignore', 'ignore', 'ignore'] });
const stopped = once(emulator, 'close');
const db = getFirestore(initializeApp({ projectId }));
const uid = 'feedback-test';
connectFirestoreEmulator(db, '127.0.0.1', port, {
  mockUserToken: { sub: uid, firebase: { sign_in_provider: 'anonymous', identities: {} } }
});
const data = {
  authorUid: uid, authorEmail: '', authorName: '', delivery: 'pending',
  topic: 'Balancing', message: 'Test der Regeln', rating: 4, context: '', contact: 'a@example.org',
  version: '2.1', created: serverTimestamp(), status: 'pending'
};
async function submit(changes = {}) {
  const ref = doc(collection(db, 'feedback'));
  const batch = writeBatch(db);
  batch.set(doc(db, 'feedbackLimits', uid), { created: serverTimestamp(), entry: ref.id });
  batch.set(ref, { ...data, ...changes });
  await batch.commit();
  return ref;
}
const denied = { code: 'permission-denied' };
const admin = getFirestore(initializeApp({ projectId }, 'admin'));
connectFirestoreEmulator(admin, '127.0.0.1', port, {
  mockUserToken: { sub: 'reviewer', email: 'admin@example.org', email_verified: true,
    firebase: { sign_in_provider: 'google.com', identities: {} } },
});
const owner = getFirestore(initializeApp({ projectId }, 'console'));
connectFirestoreEmulator(owner, '127.0.0.1', port, { mockUserToken: 'owner' });
try {
  for (let i = 0; i < 80; i++) {
    if (emulator.exitCode !== null) throw Error('Emulator stopped before startup');
    if (await fetch('http://127.0.0.1:' + port).catch(() => null)) break;
    await sleep(250);
  }
  await assert.rejects(setDoc(doc(collection(db, 'feedback')), data), denied);
  await assert.rejects(submit({ rating: 6 }), denied);
  await assert.rejects(submit({ message: 'X'.repeat(1001) }), denied);
  await assert.rejects(submit({ status: 'sent' }), denied);
  await assert.rejects(submit({ delivery: 'sent' }), denied);
  await assert.rejects(submit({ authorEmail: 'someone@example.org' }), denied);
  await assert.rejects(submit({ authorUid: 'not-me' }), denied);
  await assert.rejects(submit({ extra: true }), denied);
  const ref = await submit();
  await assert.rejects(getDoc(ref), denied);
  await assert.rejects(submit(), denied);
  const grant = doc(admin, 'feedbackAdmins/reviewer');
  const item = doc(admin, ref.path);
  await assert.rejects(setDoc(grant, { enabled: true }), denied);
  await assert.rejects(getDoc(item), denied);
  await assert.rejects(getDocs(collection(db, 'feedback')), denied);
  await setDoc(doc(owner, grant.path), { enabled: true });
  assert.equal((await getDoc(grant)).data().enabled, true);
  assert.equal((await getDocs(collection(admin, 'feedback'))).size, 1);
  await updateDoc(item, { status: 'reviewed', updatedAt: serverTimestamp() });
  await assert.rejects(updateDoc(item, { delivery: 'sent', updatedAt: serverTimestamp() }), denied);
  await updateDoc(doc(owner, ref.path), { delivery: 'sent', channel: 'telegram', sentAt: serverTimestamp() });
  assert.equal((await getDoc(item)).data().status, 'reviewed');
  await updateDoc(item, { status: 'done', updatedAt: serverTimestamp() });
  assert.equal((await getDoc(item)).data().delivery, 'sent');
  await assert.rejects(updateDoc(item, { message: 'Changed', updatedAt: serverTimestamp() }), denied);
  await setDoc(doc(owner, 'feedback/legacy'), { status: 'sent', channel: 'gmail', sentAt: serverTimestamp() });
  await updateDoc(doc(admin, 'feedback/legacy'), { status: 'reviewed', updatedAt: serverTimestamp() });
  await deleteDoc(item);
  await deleteDoc(doc(owner, grant.path));
  await assert.rejects(getDocs(collection(admin, 'feedback')), denied);
  console.log('Firestore: admin grant, review, notification, legacy, deletion and revocation passed');
  console.log('Firestore: valid batch, rate limit, validation and read restrictions passed');
} finally {
  emulator.kill();
  await stopped;
}
