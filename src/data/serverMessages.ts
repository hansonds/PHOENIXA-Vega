/*
 * Messages from the server owner (Torvia → Push notifications → Send a message).
 * TVs get no push notifications, so while PHOENIXA is open it checks every minute and shows new
 * messages as a banner at the top of the screen, also over a playing movie (without pausing it).
 * Ported from Android PHOENIXA (tv/ServerMessages.kt).
 */
import { useSyncExternalStore } from 'react';
import { api } from './jellyfin';
import { prefs } from './prefs';

export interface ServerMsg {
  id: string;
  title: string;
  body: string;
}

const EVERY_MS = 60000;
/** The very first time, only messages from the last day */
const FRESH_MS = 24 * 60 * 60 * 1000;

let queue: ServerMsg[] = [];
let version = 0;
const listeners = new Set<() => void>();
const emit = () => {
  version++;
  listeners.forEach(l => l());
};

async function check() {
  if (!api.isLoggedIn) return;
  let code: number;
  let body: string;
  try {
    [code, body] = await api.raw('GET', '/TorviaPush/Messages');
  } catch {
    return;
  }
  if (code !== 200) return; // older Torvia, or no Torvia on this server
  let arr: any[];
  try {
    const o = JSON.parse(body);
    arr = Array.isArray(o?.messages) ? o.messages : [];
  } catch {
    return;
  }
  const before = prefs.seenMessages();
  const firstTime = before === null;
  const seen = [...(before ?? [])];
  const now = Date.now();
  const fresh: ServerMsg[] = [];
  for (const o of arr) {
    const id = typeof o?.id === 'string' ? o.id : '';
    if (!id || seen.includes(id)) continue;
    seen.push(id);
    const sent = Date.parse(String(o.sentAt ?? '').replace(/(\.\d{3})\d+/, '$1'));
    if (firstTime && (isNaN(sent) || now - sent > FRESH_MS)) continue;
    const text = String(o.body ?? '').trim().slice(0, 500);
    if (!text) continue;
    fresh.push({ id, title: String(o.title ?? '').trim().slice(0, 80) || 'PHOENIXA', body: text });
  }
  // Remember only the last 60, so this never grows
  prefs.saveSeenMessages(seen);
  if (fresh.length) {
    // The server lists newest first: show them oldest first
    const showing = new Set(queue.map(m => m.id));
    queue = [...queue, ...fresh.reverse().filter(m => !showing.has(m.id))];
    emit();
  }
}

export const ServerMessages = {
  get first(): ServerMsg | null {
    return queue[0] ?? null;
  },

  /** Keeps checking while the app runs; returns a stop function */
  watch(): () => void {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const loop = async () => {
      try {
        await check();
      } catch {
        // try again next time
      }
      if (!stopped) timer = setTimeout(loop, EVERY_MS);
    };
    timer = setTimeout(loop, 5000);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  },

  /** A note of PHOENIXA's own in the same banner (e.g. a playlist sent from the phone) */
  say(body: string) {
    queue = [...queue, { id: `local-${Date.now()}`, title: 'PHOENIXA', body } as ServerMsg];
    emit();
  },

  dismiss(id: string) {
    queue = queue.filter(m => m.id !== id);
    emit();
  },

  /** A different person signed in: forget what was waiting for the previous one */
  clear() {
    queue = [];
    emit();
  },

  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
};

export function useServerMessages(): number {
  return useSyncExternalStore(ServerMessages.subscribe, () => version);
}
