/*
 * Subtitles drawn by PHOENIXA itself (Android 2.6.0, player/SubtitleLayer.kt): two at the same time,
 * and their size, place and colour, the same in every film. The WebVTT the server makes from any text
 * subtitle is read here and shown at the player's time.
 */
import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { prefs } from '../data/prefs';
import { SCREEN_H, SCREEN_W, dp, sp } from '../theme/scale';
import { NovaType, alpha, usePalette } from '../theme/theme';

import { Cue } from './vtt';

export type { Cue };
export { cuesAt, loadCues, parseVtt } from './vtt';

// ---------- how they look ----------

export const SUB_COLOURS: Array<[string, string]> = [['White', '#FFFFFF'], ['Yellow', '#FFD54F'], ['Blue', '#81D4FA'], ['Green', '#A5D6A7'], ['Pink', '#F8A5C2']];
const SECOND_SIZE = 0.88;
/** "One at the top": just under the edge */
const TOP = 0.02;

interface Look { size1: number; size2: number; place1: number | null; place2: number | null; colour1: number; colour2: number }
const clampSize = (v: number) => Math.max(0.5, Math.min(2.5, v));

function readLook(): Look {
  let o: any = {};
  try {
    o = JSON.parse(prefs.subLook ?? '{}') ?? {};
  } catch {
    o = {};
  }
  const place = (v: any) => (typeof v === 'number' && isFinite(v) ? Math.max(0, Math.min(1, v)) : null);
  const colour = (v: any, d: number) => (Number.isInteger(v) && v >= 0 && v < SUB_COLOURS.length ? v : d);
  return {
    size1: clampSize(Number(o.size1) || 1), size2: clampSize(Number(o.size2) || SECOND_SIZE),
    place1: place(o.place1), place2: place(o.place2), colour1: colour(o.colour1, 0), colour2: colour(o.colour2, 1),
  };
}

/** Size, place and colour of the first and the second subtitle on this TV */
export const SubLook = {
  v: readLook(),
  fns: new Set<() => void>(),
  get together() {
    return SubLook.v.place2 === null;
  },
  change(c: Partial<Look>, keep = true) {
    SubLook.v = { ...SubLook.v, ...c };
    if (keep) SubLook.save();
    SubLook.fns.forEach(f => f());
  },
  toggleTogether() {
    SubLook.change({ place2: SubLook.together ? TOP : null });
  },
  nextColour(second: boolean) {
    if (second) SubLook.change({ colour2: (SubLook.v.colour2 + 1) % SUB_COLOURS.length });
    else SubLook.change({ colour1: (SubLook.v.colour1 + 1) % SUB_COLOURS.length });
  },
  resize(second: boolean, by: number) {
    if (second) SubLook.change({ size2: clampSize(SubLook.v.size2 * by) }, false);
    else SubLook.change({ size1: clampSize(SubLook.v.size1 * by) }, false);
  },
  reset() {
    SubLook.change({ size1: 1, size2: SECOND_SIZE, place1: null, place2: null, colour1: 0, colour2: 1 });
  },
  save() {
    const v = SubLook.v;
    const o: any = { size1: v.size1, size2: v.size2, colour1: v.colour1, colour2: v.colour2 };
    if (v.place1 !== null) o.place1 = v.place1;
    if (v.place2 !== null) o.place2 = v.place2;
    prefs.subLook = JSON.stringify(o);
  },
};

export function useSubLook() {
  const [, set] = useState(0);
  useEffect(() => {
    const f = () => set(n => n + 1);
    SubLook.fns.add(f);
    return () => {
      SubLook.fns.delete(f);
    };
  }, []);
  return SubLook.v;
}

// Measured by the screen, not by the film: the same size and place in every film
const FRAME = Math.min(SCREEN_H, (SCREEN_W * 9) / 16);
const OUTSIDE = (SCREEN_H - FRAME) / 2;
const EDGE = OUTSIDE + FRAME * 0.02;
const USUAL = OUTSIDE + FRAME * 0.07;
const BASE = FRAME * 0.052;
/** The room subtitles can move in (px) */
const AREA = SCREEN_H - EDGE * 2;

/** Which one is being moved and resized (0 = none) */
export type Adjusting = 0 | 1 | 2;

/** Moves one up or down by a step (from wherever it is now) */
export function stepSubtitle(which: 1 | 2, up: boolean, heights: { one: number; two: number; all: number }) {
  const v = SubLook.v;
  const h = which === 2 ? heights.two : SubLook.together ? heights.all : heights.one;
  const room = AREA - h;
  if (room <= 1) return;
  const now = (which === 2 ? v.place2 : v.place1) ?? (which === 2 ? TOP : (AREA - h - (USUAL - EDGE)) / room);
  const to = Math.max(0, Math.min(1, now + (AREA * (up ? -0.02 : 0.02)) / room));
  SubLook.change(which === 2 ? { place2: to } : { place1: to }, false);
}

/** The subtitles themselves, over the video and under the controls */
export function SubtitleLayer({ first, second, secondOn, apart = false, adjusting, onHeights }: {
  first: string | null;
  second: string | null;
  /** A second subtitle is chosen (it may say nothing at this moment) */
  secondOn: boolean;
  /** The first one is shown by the player itself (at the bottom): the second goes to the top then */
  apart?: boolean;
  adjusting: Adjusting;
  onHeights: (h: { one: number; two: number; all: number }) => void;
}) {
  const v = useSubLook();
  const heights = React.useRef({ one: 0, two: 0, all: 0 });
  // While adjusting there's always something to see
  const one = first ?? (adjusting ? 'First subtitle' : null);
  const two = second ?? (adjusting && secondOn ? 'Second subtitle' : null);
  if (!one && !two) return null;
  const tell = () => onHeights({ ...heights.current });
  const line = (text: string, size: number, colour: string, chosen: boolean, key: 'one' | 'two') => (
    <Text
      key={key}
      onLayout={e => {
        heights.current[key] = e.nativeEvent.layout.height;
        tell();
      }}
      style={{
        maxWidth: SCREEN_W * 0.92, textAlign: 'center', color: colour, fontSize: BASE * size, lineHeight: BASE * size * 1.25,
        fontWeight: 'bold', paddingHorizontal: dp(8), borderRadius: dp(6), borderWidth: chosen ? dp(1) : 0, borderColor: '#4FD8EB',
        textShadowColor: 'rgba(0,0,0,0.9)', textShadowOffset: { width: BASE * size * 0.05, height: BASE * size * 0.05 }, textShadowRadius: BASE * size * 0.12,
      }}
    >
      {text}
    </Text>
  );
  const together = v.place2 === null && !apart;
  const place = (p: number | null, child: React.ReactNode, key: string) => (
    <View
      key={key}
      pointerEvents="none"
      style={{
        position: 'absolute', left: 0, right: 0, top: EDGE, bottom: p === null ? USUAL : EDGE,
        alignItems: 'center', justifyContent: p === null ? 'flex-end' : 'flex-start',
      }}
    >
      {p === null ? child : <View style={{ flex: p, maxHeight: '100%' }} />}
      {p === null ? null : child}
      {p === null ? null : <View style={{ flex: 1 - p }} />}
    </View>
  );
  const firstLine = one ? line(one, v.size1, SUB_COLOURS[v.colour1][1], adjusting === 1, 'one') : null;
  const secondLine = two ? line(two, v.size2, SUB_COLOURS[v.colour2][1], adjusting === 2, 'two') : null;
  const block = (
    <View
      style={{ alignItems: 'center' }}
      onLayout={e => {
        heights.current.all = e.nativeEvent.layout.height;
        tell();
      }}
    >
      {together ? secondLine : null}
      {firstLine}
    </View>
  );
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}>
      {place(v.place1, block, 'p1')}
      {!together && secondLine ? place(v.place2 ?? TOP, secondLine, 'p2') : null}
    </View>
  );
}

/** The box while moving and resizing (the arrows are handled by the player) */
export function SubAdjustBox({ which, two }: { which: 1 | 2; two: boolean }) {
  const P = usePalette();
  const v = useSubLook();
  const name = !two ? 'Subtitle' : which === 2 ? 'Second subtitle' : 'First subtitle';
  const size = Math.round((which === 2 ? v.size2 : v.size1) * 100);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ backgroundColor: alpha(P.bgDeep, 0.8), borderRadius: dp(18), paddingHorizontal: dp(20), paddingVertical: dp(14), alignItems: 'center' }}>
        <Text style={[NovaType.Button, { color: P.text }]}>{`${name} · ${size}%`}</Text>
        <View style={{ height: dp(4) }} />
        <Text style={[NovaType.Label, { fontSize: sp(13), color: P.textDim }]}>▲▼  Move      ◀▶  Size      OK  Done</Text>
      </View>
    </View>
  );
}
