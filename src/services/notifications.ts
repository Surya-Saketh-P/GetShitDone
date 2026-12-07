import type { ReminderSettings } from '../types/domain';
import { fetchHealth } from './api';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isWithinQuietHours(settings: ReminderSettings, now = new Date()): boolean {
  const [qsH, qsM] = settings.quietStart.split(':').map(Number);
  const [qeH, qeM] = settings.quietEnd.split(':').map(Number);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const startMin = qsH * 60 + qsM;
  const endMin = qeH * 60 + qeM;

  if (startMin <= endMin) {
    return nowMinutes >= startMin && nowMinutes <= endMin;
  }
  // Overnight quiet window (e.g., 22:30 -> 06:30)
  return nowMinutes >= startMin || nowMinutes <= endMin;
}

export async function requestAndSubscribeNotifications(
  userId: string,
): Promise<{ permission: NotificationPermission; webPushSubscribed: boolean }> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { permission: 'denied', webPushSubscribed: false };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { permission, webPushSubscribed: false };
  }

  try {
    const health = await fetchHealth();
    if (health?.vapidPublicKey && 'serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      const sub =
        existing ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(health.vapidPublicKey) as BufferSource,
        }));

      await fetch('/api/notifications/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, subscription: sub.toJSON() }),
      });
      return { permission, webPushSubscribed: true };
    }
  } catch {
    // Graceful local Notification fallback
  }

  return { permission, webPushSubscribed: false };
}

export async function triggerTestReminder(settings: ReminderSettings): Promise<string> {
  if (isWithinQuietHours(settings)) {
    return 'Currently inside your quiet-hours window; reminder held.';
  }

  if (typeof window !== 'undefined' && 'Notification' in window) {
    if (Notification.permission === 'default') {
      await Notification.requestPermission();
    }
    if (Notification.permission === 'granted') {
      new Notification("Here's your 1% for today.", {
        body: 'One concrete step beats an ambitious wishlist.',
        icon: '/pwa-192x192.png',
      });
      return 'Notification delivered locally.';
    }
  }
  return 'In-app reminder active (browser notifications blocked or unsupported).';
}
