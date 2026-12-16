/*
 * Voice search inside PHOENIXA (same idea as Android PHOENIXA's VoiceSearch).
 *
 * - "Alexa, search for … / play …" while PHOENIXA is open: Fire TV hands it to PHOENIXA (Content Launcher),
 *   and PHOENIXA's own Search opens with those words already in it.
 * - The remote's search / voice key (when the TV passes it to apps) opens PHOENIXA's Search, ready to speak.
 * - Vega has no speech-to-text for apps: speaking is done with the on-screen keyboard's voice input,
 *   so "ready to speak" means Search opens with the keyboard up.
 */
import { useEffect, useState } from 'react';
// Types only: the Content Launcher itself is loaded inside startContentLauncher (it connects to the TV as
// soon as it loads, and must never be able to stop PHOENIXA from starting)
import type {
  IContentLauncherHandler,
  IContentSearch,
  ILaunchContentOptionalFields,
  ILauncherResponse,
} from '@amazon-devices/kepler-media-content-launcher';

/** ContentSearchParamType values (same numbers as the Content Launcher) */
const P = { ACTOR: 0, CHARACTER: 2, DIRECTOR: 3, FRANCHISE: 5, GENRE: 6, VIDEO: 13, ANY: 16 };
/** ContentLauncherStatusType.SUCCESS */
const SUCCESS = 0;

export interface VoiceAsk {
  /** Words to search for (null: just open Search) */
  query: string | null;
  /** Open the keyboard so you can speak (or type) */
  listen: boolean;
}

let pending: VoiceAsk | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());

export const VoiceSearch = {
  /** A search waiting to be shown (picked up by the Search page) */
  get pending() {
    return pending;
  },

  /** Opens PHOENIXA's Search: with these words, or (no words) ready to speak */
  open(query?: string | null, listen?: boolean) {
    const q = query?.trim().slice(0, 120) || null;
    // (Kept even before PHOENIXA has finished starting; when nobody is signed in, the app drops it)
    pending = { query: q, listen: listen ?? q === null };
    emit();
  },

  /** The Search page takes it (once) */
  take(): VoiceAsk | null {
    const p = pending;
    pending = null;
    if (p) emit();
    return p;
  },

  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },

  /** Remote keys that mean "search" or "voice" (only some remotes / devices pass them to apps) */
  isSearchKey(eventType: string | undefined) {
    const k = (eventType ?? '').toLowerCase().replace(/[^a-z]/g, '');
    return ['search', 'voice', 'voicesearch', 'voiceassist', 'mic', 'microphone', 'assistant'].includes(k);
  },
};

/** Redraws when a voice search arrives or is taken */
export function useVoiceSearch(): VoiceAsk | null {
  const [, set] = useState(0);
  useEffect(() => VoiceSearch.subscribe(() => set(n => n + 1)), []);
  return pending;
}

/** The words Alexa heard: the title first, then actor / genre / etc. (season and episode numbers aren't searched) */
export function wordsOf(search: IContentSearch): string {
  const order: number[] = [P.VIDEO, P.ANY, P.FRANCHISE, P.CHARACTER, P.ACTOR, P.DIRECTOR, P.GENRE];
  let params: ReturnType<IContentSearch['getParameterList']> = [];
  try {
    params = search.getParameterList() ?? [];
  } catch {
    params = [];
  }
  const found: Array<[number, string]> = [];
  for (const p of params) {
    try {
      const rank = order.indexOf(p.getParamType());
      const v = (p.getValue() ?? '').trim();
      if (rank >= 0 && v) found.push([rank, v]);
    } catch {
      // skip a broken entry
    }
  }
  found.sort((a, b) => a[0] - b[0]);
  // The title alone when there is one; otherwise the rest together ("comedy", "Tom Hanks")
  if (found.length && found[0][0] <= 1) return found[0][1];
  return Array.from(new Set(found.map(f => f[1]))).join(' ');
}

let started = false;

/**
 * Registers PHOENIXA with Fire TV's Content Launcher, so "Alexa, search … / play …" said while PHOENIXA
 * is open comes to PHOENIXA. Both open PHOENIXA's Search with the words (like Android: play requests
 * open Search too, as Jellyfin titles aren't in Amazon's catalogue). Safe on devices without it.
 */
export function startContentLauncher() {
  if (started) return;
  started = true;
  try {
    const { ContentLauncherServerComponent } = require('@amazon-devices/kepler-media-content-launcher');
    const factory = new ContentLauncherServerComponent();
    const respond = (status: number): Promise<ILauncherResponse> =>
      Promise.resolve(factory.makeLauncherResponseBuilder().contentLauncherStatus(status).build());
    const handler: IContentLauncherHandler = {
      async handleLaunchContent(search: IContentSearch, _autoPlay: boolean, _optional: ILaunchContentOptionalFields) {
        const words = wordsOf(search);
        VoiceSearch.open(words || null, !words);
        return respond(SUCCESS);
      },
    };
    factory.getOrMakeServer().setHandler(handler);
  } catch (e) {
    // This device has no Content Launcher: the Voice button on Search still works
    console.log('PHOENIXA: Content Launcher not available', e);
  }
}
