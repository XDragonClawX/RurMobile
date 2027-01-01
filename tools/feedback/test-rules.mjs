// node tools/feedback/test-rules.mjs <path-to-emulator.jar> [java executable]
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase/app';
import { collection, connectFirestoreEmulator, doc, getDoc, getFirestore, serverTimestamp, setDoc, setLogLevel, writeBatch } from 'firebase/firestore/lite';

const projectId = 'demo-rurnova';
setLogLevel('silent');
const port = 18963;
const emulator = spawn(process.argv[3] || 'java', [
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
  await assert.rejects(submit({ extra: true }), denied);
  const ref = await submit();
  await assert.rejects(getDoc(ref), denied);
  await assert.rejects(submit(), denied);
  console.log('Firestore: valid batch, rate limit, validation and read restrictions passed');
} finally {
  emulator.kill();
  await stopped;
}
