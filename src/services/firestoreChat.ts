import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { ChatMessage, Conversation } from '../types/chat';

export interface CloudConversationSummary {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messageCount: number;
}

function toMillis(value: unknown): number {
  if (value instanceof Timestamp) {
    return value.toMillis();
  }
  if (typeof value === 'number') {
    return value;
  }
  return Date.now();
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `id_${Date.now()}`;
}

function clampTitle(raw: string): string {
  const trimmed = raw.replace(/\s+/g, ' ').trim();
  if (!trimmed) return 'New conversation';
  return trimmed.slice(0, 120);
}

function clampText(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return ' ';
  return trimmed.slice(0, 50000);
}

export function subscribeCloudConversations(
  uid: string,
  onUpdate: (items: CloudConversationSummary[]) => void,
  onError: (err: Error) => void,
): () => void {
  const path = `users/${uid}/conversations`;
  const q = query(collection(db, path), where('userId', '==', uid), limit(50));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: CloudConversationSummary[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          title: typeof data.title === 'string' ? data.title : 'New conversation',
          createdAt: toMillis(data.createdAt),
          updatedAt: toMillis(data.updatedAt),
          messageCount: typeof data.messageCount === 'number' ? data.messageCount : 0,
        };
      });
      items.sort((a, b) => b.updatedAt - a.updatedAt);
      onUpdate(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function fetchCloudMessages(uid: string, conversationId: string): Promise<ChatMessage[]> {
  const safeConvId = sanitizeId(conversationId);
  const path = `users/${uid}/conversations/${safeConvId}/messages`;
  try {
    const q = query(collection(db, path), where('userId', '==', uid), limit(250));
    const snap = await getDocs(q);
    const items = snap.docs.map((docSnap) => {
      const data = docSnap.data();
      const clientOrder = typeof data.clientOrder === 'number' ? data.clientOrder : toMillis(data.createdAt);
      return {
        id: docSnap.id,
        role: data.role === 'assistant' ? ('assistant' as const) : ('user' as const),
        text: typeof data.text === 'string' ? data.text : '',
        createdAt: toMillis(data.createdAt),
        inputMode: data.inputMode === 'voice' ? ('voice' as const) : ('text' as const),
        _order: clientOrder,
      };
    });
    items.sort((a, b) => a._order - b._order);
    return items.map(({ _order: _unused, ...msg }) => msg);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function persistExchangeToCloud(params: {
  uid: string;
  conversationId: string;
  title: string;
  isNewConversation: boolean;
  totalMessageCount: number;
  newMessages: ChatMessage[];
  baseOrder: number;
}): Promise<void> {
  const { uid, conversationId, title, isNewConversation, totalMessageCount, newMessages, baseOrder } =
    params;
  const safeConvId = sanitizeId(conversationId);
  const convPath = `users/${uid}/conversations/${safeConvId}`;
  const convRef = doc(db, 'users', uid, 'conversations', safeConvId);

  try {
    const batch = writeBatch(db);
    if (isNewConversation) {
      batch.set(convRef, {
        id: safeConvId,
        userId: uid,
        title: clampTitle(title),
        messageCount: totalMessageCount,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(convRef, {
        title: clampTitle(title),
        messageCount: totalMessageCount,
        updatedAt: serverTimestamp(),
      });
    }

    newMessages.forEach((msg, index) => {
      const safeMsgId = sanitizeId(msg.id);
      const msgRef = doc(db, 'users', uid, 'conversations', safeConvId, 'messages', safeMsgId);
      batch.set(msgRef, {
        id: safeMsgId,
        conversationId: safeConvId,
        userId: uid,
        role: msg.role,
        text: clampText(msg.text),
        inputMode: msg.inputMode === 'voice' ? 'voice' : 'text',
        clientOrder: baseOrder + index,
        createdAt: serverTimestamp(),
      });
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, convPath);
  }
}

export async function importGuestConversationsToCloud(
  uid: string,
  guestConversations: Conversation[],
): Promise<number> {
  const nonEmpty = guestConversations.filter((c) => c.messages.some((m) => !m.isError && m.text.trim()));
  let importedCount = 0;

  for (const conv of nonEmpty.slice(0, 20)) {
    const validMsgs = conv.messages.filter((m) => !m.isError && m.text.trim());
    if (validMsgs.length === 0) continue;

    // Prefix imported IDs cleanly to avoid collisions with existing cloud docs
    const safeConvId = sanitizeId(`imported_${conv.id}`);
    const convRef = doc(db, 'users', uid, 'conversations', safeConvId);
    const convPath = `users/${uid}/conversations/${safeConvId}`;

    try {
      const batch = writeBatch(db);
      batch.set(convRef, {
        id: safeConvId,
        userId: uid,
        title: clampTitle(conv.title),
        messageCount: validMsgs.length,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      validMsgs.slice(0, 200).forEach((msg, idx) => {
        const safeMsgId = sanitizeId(`imported_${msg.id}`);
        const msgRef = doc(db, 'users', uid, 'conversations', safeConvId, 'messages', safeMsgId);
        batch.set(msgRef, {
          id: safeMsgId,
          conversationId: safeConvId,
          userId: uid,
          role: msg.role,
          text: clampText(msg.text),
          inputMode: msg.inputMode === 'voice' ? 'voice' : 'text',
          clientOrder: msg.createdAt + idx,
          createdAt: serverTimestamp(),
        });
      });

      await batch.commit();
      importedCount += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, convPath);
    }
  }

  return importedCount;
}

export async function clearCloudConversationMessages(uid: string, conversationId: string): Promise<void> {
  const safeConvId = sanitizeId(conversationId);
  const msgsPath = `users/${uid}/conversations/${safeConvId}/messages`;
  try {
    const q = query(collection(db, msgsPath), where('userId', '==', uid), limit(300));
    const snap = await getDocs(q);
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'users', uid, 'conversations', safeConvId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, msgsPath);
  }
}

export async function deleteAllCloudConversations(
  uid: string,
  conversationIds: string[],
): Promise<void> {
  for (const id of conversationIds) {
    await clearCloudConversationMessages(uid, id);
  }
}
