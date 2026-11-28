// ===================================================
// خدمة الإشعارات الأكاديمية الفورية (In-Platform Notifications Service)
// ===================================================
import {
  collection,
  doc,
  setDoc,
  updateDoc,
  query,
  where,
  limit,
  onSnapshot
} from 'firebase/firestore';
import { db } from './firebaseConfig';

export type NotificationCategory = 'enrollment' | 'grading' | 'certificate' | 'system';

export interface PlatformNotification {
  id: string;
  recipientUid: string;
  title: string;
  message: string;
  type: NotificationCategory;
  read: boolean;
  createdAt: string;
}

const getLocalKey = (uid: string) => `asira_notifications_${uid}`;

const readLocalNotifications = (uid: string): PlatformNotification[] => {
  try {
    const raw = localStorage.getItem(getLocalKey(uid));
    return raw ? (JSON.parse(raw) as PlatformNotification[]) : [];
  } catch {
    return [];
  }
};

const writeLocalNotifications = (uid: string, list: PlatformNotification[]): void => {
  try {
    localStorage.setItem(getLocalKey(uid), JSON.stringify(list.slice(0, 40)));
  } catch {}
};

// إرسال إشعار أكاديمي لمستخدم محدد
export const sendNotification = async (
  recipientUid: string,
  title: string,
  message: string,
  type: NotificationCategory = 'system'
): Promise<void> => {
  if (!recipientUid) return;

  const notif: PlatformNotification = {
    id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    recipientUid,
    title,
    message,
    type,
    read: false,
    createdAt: new Date().toISOString(),
  };

  // تحديث الكاش المحلي أولاً
  const existing = readLocalNotifications(recipientUid);
  writeLocalNotifications(recipientUid, [notif, ...existing]);

  // بث حدث محلي للواجهة في حال كان المستخدم مفتوحاً على نفس المتصفح
  try {
    window.dispatchEvent(new CustomEvent('asira-notifications-updated', { detail: { uid: recipientUid } }));
  } catch {}

  try {
    await setDoc(doc(db, 'notifications', notif.id), notif);
  } catch (err) {
    console.info('[Notifications] Saved locally:', notif.title);
  }
};

// الاستماع الحي لإشعارات المستخدم
export const subscribeToNotifications = (
  recipientUid: string,
  onUpdate: (items: PlatformNotification[]) => void
): (() => void) => {
  if (!recipientUid) {
    onUpdate([]);
    return () => {};
  }

  // إرجاع المخزن محلياً فوراً ريثما تستجيب قاعدة البيانات
  onUpdate(readLocalNotifications(recipientUid));

  const handleLocalEvent = (e: Event) => {
    const customEvent = e as CustomEvent<{ uid?: string }>;
    if (!customEvent.detail?.uid || customEvent.detail.uid === recipientUid) {
      onUpdate(readLocalNotifications(recipientUid));
    }
  };
  window.addEventListener('asira-notifications-updated', handleLocalEvent);

  let unsubFirestore: (() => void) | null = null;
  try {
    const q = query(
      collection(db, 'notifications'),
      where('recipientUid', '==', recipientUid),
      limit(30)
    );
    unsubFirestore = onSnapshot(
      q,
      (snap) => {
        const remote = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PlatformNotification, 'id'>) }));
        const local = readLocalNotifications(recipientUid);
        const map = new Map<string, PlatformNotification>();
        local.forEach((n) => map.set(n.id, n));
        remote.forEach((n) => map.set(n.id, n));
        const merged = Array.from(map.values()).sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        writeLocalNotifications(recipientUid, merged);
        onUpdate(merged);
      },
      (err) => {
        console.info('[Notifications] Listener fallback:', err.message);
      }
    );
  } catch {}

  return () => {
    window.removeEventListener('asira-notifications-updated', handleLocalEvent);
    if (unsubFirestore) unsubFirestore();
  };
};

// تحديد إشعار واحد كمقروء
export const markNotificationAsRead = async (
  notificationId: string,
  recipientUid: string
): Promise<void> => {
  if (!recipientUid) return;
  const local = readLocalNotifications(recipientUid).map((n) =>
    n.id === notificationId ? { ...n, read: true } : n
  );
  writeLocalNotifications(recipientUid, local);
  try {
    window.dispatchEvent(new CustomEvent('asira-notifications-updated', { detail: { uid: recipientUid } }));
  } catch {}

  try {
    await updateDoc(doc(db, 'notifications', notificationId), { read: true });
  } catch {}
};

// تحديد كافة الإشعارات كمقروءة
export const markAllNotificationsAsRead = async (
  recipientUid: string,
  notifications: PlatformNotification[]
): Promise<void> => {
  if (!recipientUid) return;
  const unreadIds = notifications.filter((n) => !n.read).map((n) => n.id);
  const local = readLocalNotifications(recipientUid).map((n) => ({ ...n, read: true }));
  writeLocalNotifications(recipientUid, local);
  try {
    window.dispatchEvent(new CustomEvent('asira-notifications-updated', { detail: { uid: recipientUid } }));
  } catch {}

  for (const id of unreadIds) {
    try {
      await updateDoc(doc(db, 'notifications', id), { read: true });
    } catch {}
  }
};
