import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, collection, query, where, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';

let testEnv: RulesTestEnvironment;

export async function runDirtyDozenAudit() {
  testEnv = await initializeTestEnvironment({
    projectId: 'mythical-flame-p6t0w',
    firestore: {
      rules: readFileSync('firestore.rules', 'utf8'),
    },
  });

  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const aliceDb = testEnv.authenticatedContext('alice_uid', { email_verified: true }).firestore();
  const aliceUnverifiedDb = testEnv.authenticatedContext('alice_uid', { email_verified: false }).firestore();
  const bobDb = testEnv.authenticatedContext('bob_uid', { email_verified: true }).firestore();

  // 1. Unauthenticated read
  await assertFails(getDoc(doc(unauthDb, 'users/alice_uid/conversations/c1')));

  // 2. Unverified email write
  await assertFails(
    setDoc(doc(aliceUnverifiedDb, 'users/alice_uid/conversations/c1'), {
      id: 'c1',
      userId: 'alice_uid',
      title: 'Test',
      messageCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );

  // 3. Cross-user impersonation
  await assertFails(
    setDoc(doc(bobDb, 'users/alice_uid/conversations/c1'), {
      id: 'c1',
      userId: 'alice_uid',
      title: 'Test',
      messageCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );

  // 4. UID mismatch in payload
  await assertFails(
    setDoc(doc(aliceDb, 'users/alice_uid/conversations/c1'), {
      id: 'c1',
      userId: 'bob_uid',
      title: 'Test',
      messageCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );

  // 5. Shadow field injection on create
  await assertFails(
    setDoc(doc(aliceDb, 'users/alice_uid/conversations/c1'), {
      id: 'c1',
      userId: 'alice_uid',
      title: 'Test',
      messageCount: 0,
      isAdmin: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );

  // Valid conversation create
  await assertSucceeds(
    setDoc(doc(aliceDb, 'users/alice_uid/conversations/c1'), {
      id: 'c1',
      userId: 'alice_uid',
      title: 'Valid Chat',
      messageCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );

  // 6. Shadow field injection on update
  await assertFails(
    updateDoc(doc(aliceDb, 'users/alice_uid/conversations/c1'), {
      title: 'Updated',
      isPremium: true,
      updatedAt: serverTimestamp(),
    }),
  );

  // 7. Immutable field mutation
  await assertFails(
    updateDoc(doc(aliceDb, 'users/alice_uid/conversations/c1'), {
      userId: 'bob_uid',
      updatedAt: serverTimestamp(),
    }),
  );

  // 8. Client-forged timestamp
  await assertFails(
    setDoc(doc(aliceDb, 'users/alice_uid/conversations/c2'), {
      id: 'c2',
      userId: 'alice_uid',
      title: 'Backdated',
      messageCount: 0,
      createdAt: new Date('2020-01-01T00:00:00Z'),
      updatedAt: serverTimestamp(),
    }),
  );

  // 9. Path ID poisoning
  await assertFails(
    setDoc(doc(aliceDb, `users/alice_uid/conversations/${'a'.repeat(200)}`), {
      id: 'a'.repeat(200),
      userId: 'alice_uid',
      title: 'Too long id',
      messageCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );

  // 10. Orphaned message write
  await assertFails(
    setDoc(doc(aliceDb, 'users/alice_uid/conversations/missing_conv/messages/m1'), {
      id: 'm1',
      conversationId: 'missing_conv',
      userId: 'alice_uid',
      role: 'user',
      text: 'Hello',
      inputMode: 'text',
      clientOrder: 1,
      createdAt: serverTimestamp(),
    }),
  );

  // 11. Message text exhaustion
  await assertFails(
    setDoc(doc(aliceDb, 'users/alice_uid/conversations/c1/messages/m_long'), {
      id: 'm_long',
      conversationId: 'c1',
      userId: 'alice_uid',
      role: 'user',
      text: 'x'.repeat(50001),
      inputMode: 'text',
      clientOrder: 1,
      createdAt: serverTimestamp(),
    }),
  );

  // 12. Blanket list scraping
  await assertFails(
    getDocs(query(collection(bobDb, 'users/alice_uid/conversations'), where('userId', '==', 'alice_uid'))),
  );

  await testEnv.cleanup();
}
