import { RefObject, createContext, useContext, useEffect as useEffectR } from 'react';
import { findNodeHandle } from 'react-native';
import { FocusManager } from '@amazon-devices/react-native-kepler';

/** Moves the remote's highlight to a component (like FocusRequester.requestFocus()). */
export function requestFocus(ref: RefObject<any>, delayMs = 0): void {
  const run = () => {
    const handle = ref.current ? findNodeHandle(ref.current) : null;
    if (handle) {
      try {
        FocusManager.focus(handle);
      } catch {
        // the view isn't on screen any more
      }
    }
  };
  if (delayMs > 0) setTimeout(run, delayMs);
  else run();
}

// ---------- A phone as the remote: its arrows and OK move the highlight here (Android 2.7.x TvRemote) ----------
// Vega lets no app press the TV remote's own keys, so PHOENIXA finds the next control itself: every focusable
// control registers here, and an arrow goes to the nearest one on that side (as the TV's own focus search does).


/** Which box the control is in (0 = the page; a dialog or side panel has its own): an arrow stays inside it */
export const FocusLayer = createContext(0);
let layerIds = 0;
export const newFocusLayer = () => ++layerIds;

interface Target { ref: RefObject<any>; press?: () => void; layer: number }
const targets = new Set<Target>();

/** Called by every focusable control (FocusSurface, text fields, the players' catch-all area) */
export function useRemoteTarget(ref: RefObject<any>, press?: () => void) {
  const layer = useContext(FocusLayer);
  const pressRef = { current: press };
  pressRef.current = press;
  useEffectR(() => {
    const t: Target = { ref, layer, press: () => pressRef.current?.() };
    targets.add(t);
    return () => {
      targets.delete(t);
    };
  });
}

/**
 * The control with the highlight, told by the controls themselves (their onFocus / onBlur). What Vega's
 * FocusManager gives isn't the number of the control's own view, so it can't be found again by it.
 */
let holder: RefObject<any> | null = null;
export function noteFocus(ref: RefObject<any>, on: boolean) {
  if (on) holder = ref;
  else if (holder === ref) holder = null;
}

type Box = { t: Target; tag: number | null; x: number; y: number; w: number; h: number };

function measure(t: Target): Promise<Box | null> {
  return new Promise(ok => {
    const v = t.ref.current;
    if (!v || typeof v.measureInWindow !== 'function') return ok(null);
    let done = false;
    const timer = setTimeout(() => {
      if (!done) ok(null);
    }, 300);
    try {
      v.measureInWindow((x: number, y: number, w: number, h: number) => {
        done = true;
        clearTimeout(timer);
        let tag: number | null = null;
        try {
          tag = findNodeHandle(v);
        } catch {
          tag = null;
        }
        // (A page that isn't shown has no size)
        ok(w > 0 && h > 0 ? { t, tag, x, y, w, h } : null);
      });
    } catch {
      clearTimeout(timer);
      ok(null);
    }
  });
}

async function boxes(): Promise<{ all: Box[]; here: Box | null }> {
  const all = (await Promise.all([...targets].map(measure))).filter((b): b is Box => !!b);
  let focused: number | null = null;
  try {
    focused = (FocusManager.getFocused() as any) ?? null;
  } catch {
    focused = null;
  }
  const here = all.find(b => holder !== null && b.t.ref === holder) ?? all.find(b => b.tag != null && b.tag === focused) ?? null;
  return { all, here };
}

/** The phone's arrow: the nearest control on that side (in the same dialog), like the TV's own focus search */
export async function remoteMove(dir: 'up' | 'down' | 'left' | 'right') {
  const { all, here } = await boxes();
  if (!all.length) return;
  if (!here) {
    // Nothing highlighted: the topmost, leftmost control of the box on top
    const top = Math.max(...all.map(b => b.t.layer));
    const first = all.filter(b => b.t.layer === top).sort((a, b) => a.y - b.y || a.x - b.x)[0];
    if (first?.tag != null) FocusManager.focus(first.tag);
    return;
  }
  const cx = here.x + here.w / 2;
  const cy = here.y + here.h / 2;
  let best: Box | null = null;
  let bestScore = Infinity;
  for (const b of all) {
    if (b === here || b.t.layer !== here.t.layer || b.tag == null || b.tag === here.tag) continue;
    const bx = b.x + b.w / 2;
    const by = b.y + b.h / 2;
    let major: number;
    let minor: number;
    if (dir === 'right') {
      if (!((here.x < b.x || here.x + here.w <= b.x) && here.x + here.w < b.x + b.w)) continue;
      major = Math.max(0, b.x - (here.x + here.w));
      minor = Math.max(0, Math.max(b.y - (here.y + here.h), here.y - (b.y + b.h)));
    } else if (dir === 'left') {
      if (!((here.x + here.w > b.x + b.w || here.x >= b.x + b.w) && here.x > b.x)) continue;
      major = Math.max(0, here.x - (b.x + b.w));
      minor = Math.max(0, Math.max(b.y - (here.y + here.h), here.y - (b.y + b.h)));
    } else if (dir === 'down') {
      if (!((here.y < b.y || here.y + here.h <= b.y) && here.y + here.h < b.y + b.h)) continue;
      major = Math.max(0, b.y - (here.y + here.h));
      minor = Math.max(0, Math.max(b.x - (here.x + here.w), here.x - (b.x + b.w)));
    } else {
      if (!((here.y + here.h > b.y + b.h || here.y >= b.y + b.h) && here.y > b.y)) continue;
      major = Math.max(0, here.y - (b.y + b.h));
      minor = Math.max(0, Math.max(b.x - (here.x + here.w), here.x - (b.x + b.w)));
    }
    // (As Android's FocusFinder: only what lies further that way.) Straight ahead first, then the closest (centres break a tie)
    const off = dir === 'left' || dir === 'right' ? Math.abs(by - cy) : Math.abs(bx - cx);
    const score = 13 * major * major + minor * minor * 4 + off;
    if (score < bestScore) {
      bestScore = score;
      best = b;
    }
  }
  if (best?.tag != null) {
    try {
      FocusManager.focus(best.tag);
    } catch {
      // gone meanwhile
    }
  }
}

/** The phone's OK: presses what has the highlight */
export async function remoteSelect() {
  const { here } = await boxes();
  here?.t.press?.();
}
