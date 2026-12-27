import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Image, StyleProp, View, ViewStyle } from 'react-native';
import { POOKKALAM, SHAPES, SPRITES } from './sprites';
import { Text } from '../components/Text';
import { dp } from '../theme/scale';
import { NovaType, alpha, usePalette } from '../theme/theme';
import { tr } from '../i18n';
import { Fest, Season, greetingIn } from './season';

/**
 * A festival's decoration (same art as Android PHOENIXA's SeasonArt, from seasons.json). Everything is worked out from
 * the time alone. It has no focus of its own: everything around it works as always. [on] false: it fades away and
 * stands still, using nothing.
 */
const DATA: any = require('./seasons.json');

const FPS = 15; // Fire TV Sticks: enough to look alive, light on the JS thread

function rnd(i: number, j: number) {
  const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
const wrap = (a: number, b: number) => ((a % b) + b) % b;
const num = (o: any, k: string, other = 0): number => (typeof o?.[k] === 'number' ? o[k] : other);


// ---- Little drawing pieces (Views and pictures: no SVG library is needed on the TV) ----

/** A straight line from (x1, y1) to (x2, y2) */
function line(key: number, x1: number, y1: number, x2: number, y2: number, color: string, width: number, opacity = 1) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 0.5 || opacity <= 0.01) return null;
  const ang = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
  return (
    <View key={key} style={{
      position: 'absolute', left: (x1 + x2) / 2 - len / 2, top: (y1 + y2) / 2 - width / 2, width: len, height: width,
      borderRadius: width / 2, backgroundColor: color, opacity: Math.min(1, opacity), transform: [{ rotate: `${ang.toFixed(1)}deg` }],
    }} />
  );
}

/** A white picture (star, glow, dot) coloured [color], centred on (x, y) */
function shape(key: number, src: any, x: number, y: number, w: number, h: number, color: string, opacity = 1) {
  if (opacity <= 0.01 || w < 0.5) return null;
  return (
    <Image key={key} source={src} fadeDuration={0} style={{
      position: 'absolute', left: x - w / 2, top: y - h / 2, width: w, height: h, tintColor: color, opacity: Math.min(1, opacity),
    }} />
  );
}

class Art {
  out: React.ReactNode[] = [];
  private k = 0;
  constructor(private layers: any[], private d: number, private light: boolean, public day: number) {}

  /** One picture of seasons.json, [width] wide, its point (ax, ay) at (x, y), turned [rot] degrees */
  private img(name: string, color: string, width: number, x: number, y: number,
    o = 1, rot = 0, ax = 0.5, ay = 0.5, sx = 1, sy = 1) {
    const src = SPRITES[`${name}|${color.toLowerCase()}`];
    const op = Math.min(1, Math.max(0, o));
    if (!src || op <= 0.01) return;
    const box = DATA.box[name] ?? [100, 100];
    const w = Math.max(2, width);
    const h = (box[1] * w) / box[0];
    const tr: any[] = [];
    if (rot) tr.push({ rotate: `${rot.toFixed(1)}deg` });
    if (sx !== 1) tr.push({ scaleX: sx });
    if (sy !== 1) tr.push({ scaleY: sy });
    this.out.push(
      <Image key={this.k++} source={src} fadeDuration={0} style={{
        position: 'absolute', left: x - w * ax, top: y - h * ay, width: w, height: h, opacity: op,
        transform: tr.length ? tr : undefined, transformOrigin: `${ax * 100}% ${ay * 100}%`,
      }} />,
    );
  }

  draw(w: number, h: number, t: number) {
    this.out = [];
    this.k = 0;
    const d = this.d;
    const dens = Math.min(1.7, (w * h) / (d * d) / (390 * 380)) * (this.light ? 0.6 : 1);
    this.layers.forEach((l, li) => {
      switch (l.k) {
        case 'fall': this.fall(l, li, w, h, t, dens); break;
        case 'gar': this.garland(l, w, t); break;
        case 'hang': this.hang(l, w, t); break;
        case 'fix': {
          const flip = 'flip' in l;
          this.img(l.s, l.c, num(l, 'size') * d, num(l, 'x') * w, num(l, 'y') * h, num(l, 'o', 1),
            num(l, 'rot') * (flip ? -1 : 1) + Math.sin(t * 0.8 + li) * num(l, 'swing'), num(l, 'ax', 0.5), num(l, 'ay', 0.5), flip ? -1 : 1);
          break;
        }
        case 'bob':
          (l.items as any[]).forEach((e, i) => {
            this.img(e.s, e.c, num(e, 'size') * d, num(e, 'x') * w, num(e, 'y') * h + Math.sin(t * 2.1 + i * 1.2) * num(l, 'amp') * d,
              1, Math.sin(t * 1.1 + i) * 2, 0.5, 0);
          });
          break;
        case 'fly': this.fly(l, li, w, h, t, dens); break;
        case 'rain': this.rain(l, w, h, t, dens); break;
        case 'tw': this.twinkle(l, w, h, t, dens); break;
        case 'fw': this.fireworks(l, w, h, t); break;
        case 'pook': this.pookkalam(l, w, h, t); break;
        case 'band': this.kasavu(w); break;
      }
    });
    return this.out;
  }

  private fall(l: any, li: number, w: number, h: number, t: number, dens: number) {
    const d = this.d;
    const { c, s, size, v } = l;
    const spin = num(l, 'spin');
    const sway = num(l, 'sway') * d;
    const o = num(l, 'o', 1);
    const n = Math.round(l.n * dens);
    for (let i = 0; i < n; i++) {
      const z = (size[0] + (size[1] - size[0]) * rnd(i, li + 1)) * d;
      const sp = (v[0] + (v[1] - v[0]) * rnd(i, li + 2)) * d;
      const len = h + 2 * z;
      const y = wrap(rnd(i, li + 3) * len + sp * t, len) - z;
      const x = rnd(i, li + 4) * w + Math.sin(t * (0.5 + rnd(i, li + 5)) + i) * sway;
      const rot = spin === 0 ? 0 : spin > 20 ? rnd(i, li + 6) * 360 + spin * t * (i % 2 === 0 ? -1 : 1) : rnd(i, li + 6) * 29 + Math.sin(t + i) * spin;
      this.img(s[i % s.length], c[i % c.length], z, x, y, o * Math.min(1, (h - y) / (h * 0.25)), rot % 360);
    }
  }

  private garland(l: any, w: number, t: number) {
    const d = this.d;
    const drop = num(l, 'drop') * d;
    const n = Math.max(1, Math.round(w / (num(l, 'swag') * d)));
    const sw = w / n;
    // The wire: one swag picture stretched to each dip
    for (let s = 0; s < n; s++) {
      this.out.push(
        <Image key={this.k++} source={SHAPES.swag} fadeDuration={0} resizeMode="stretch"
          style={{ position: 'absolute', left: s * sw, top: -drop * 0.02, width: sw, height: drop * 1.04, tintColor: l.wire }} />,
      );
    }
    const per = l.n;
    const c: string[] = l.c;
    const name = l.s;
    const size = num(l, 'size') * d;
    const lights = 'tw' in l;
    const top = name === 'flag' || name === 'heart';
    const leaf = 'leaf' in l;
    let q = 0;
    for (let s = 0; s < n; s++) {
      for (let k = 0; k < per; k++) {
        const u = (k + 0.5) / per;
        const x = (s + u) * sw;
        const y = 4 * u * (1 - u) * drop;
        const color = c[q++ % c.length];
        const a = lights ? 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2.6 + q * 2.1)) : 1;
        if (lights) this.out.push(shape(this.k++, SHAPES.dot, x, y + 3 * d, size * 2.6, size * 2.6, color, a * 0.28));
        this.img(name, color, size, x, y + (lights ? 3 * d : 0), a,
          top ? Math.atan((4 * (1 - 2 * u) * drop) / sw) * 34 + Math.sin(t * 1.4 + q) * 4 : 0, 0.5, top ? 0 : 0.5);
        if (leaf && k % 3 === 1) this.img('leafbud', '#ffffff', 7 * d, x + sw / per / 2, y, 1, Math.sin(t + q) * 5, 0.5, 0, 1, 2.2);
      }
    }
  }

  private hang(l: any, w: number, t: number) {
    const d = this.d;
    const items: any[] = l.items;
    const wire: string = l.wire ?? '';
    const flame = 'flame' in l;
    items.forEach((e, i) => {
      const x = num(e, 'x') * w;
      const raw = num(e, 'len') * d;
      const len = Math.max(raw, 0);
      const a = Math.sin(t * (0.7 + rnd(i, 3) * 0.5) + i * 1.7) * num(l, 'swing');
      const z = num(e, 'size') * d;
      const before = this.out;
      this.out = [];
      if (wire && len > 0) {
        this.out.push(line(this.k++, 0, 0, 0, len, wire, 1.3 * d));
        if (flame) {
          this.out.push(line(this.k++, 0, len - 14 * d, -z * 0.46, len + z * 0.5, wire, 1.3 * d));
          this.out.push(line(this.k++, 0, len - 14 * d, z * 0.46, len + z * 0.5, wire, 1.3 * d));
        }
      }
      if (flame) {
        const f = 0.85 + 0.15 * Math.sin(t * 9 + i * 3) * Math.sin(t * 5.3 + i);
        this.out.push(shape(this.k++, SHAPES.glow, 0, len + z * 0.3, z * 2.2, z * 2.2, '#FFBE5A', f * 0.5));
        this.img('flame', '#ffffff', z * 0.42, 0, len + z * 0.52, 1, 0, 0.5, 1, 1, f * 1.25);
      }
      this.img(e.s, e.c, z, 0, len, 1, 0, 0.5, 0);
      const inner = this.out;
      this.out = before;
      // Turns around the point it hangs from
      this.out.push(
        <View key={this.k++} style={{
          position: 'absolute', left: x, top: Math.min(raw, 0), width: 0, height: 0, overflow: 'visible',
          transform: [{ rotate: `${a.toFixed(2)}deg` }],
        }}>{inner}</View>,
      );
    });
  }

  private fly(l: any, li: number, w: number, h: number, t: number, dens: number) {
    const d = this.d;
    const { c, size, v, y: ys } = l;
    const flap = 'flap' in l;
    const rock = 'rock' in l;
    const of = l.n;
    const n = Math.max(1, Math.round(of * (of > 1 ? Math.min(1.2, dens) : 1)));
    for (let i = 0; i < n; i++) {
      const z = (size[0] + (size[1] - size[0]) * rnd(i, li + 1)) * d;
      const sp = (v[0] + (v[1] - v[0]) * rnd(i, li + 2)) * d;
      const len = w + 2 * z;
      const x = wrap((n === 1 ? 0.45 : (i + rnd(i, li + 3) * 0.7) / n) * len + sp * t, len) - z;
      const y0 = ys[0] + (ys[1] - ys[0]) * rnd(i, li + 4);
      const y = y0 * h + Math.sin(t * (0.9 + rnd(i, 5) * 0.5) + i * 2) * (flap ? 14 : rock ? 4 : 0) * d;
      this.img(l.s, c[i % c.length], z, x, y, num(l, 'o', 1), rock ? Math.sin(t * 1.3 + i) * (of > 1 ? 8 : 1.2) : 0, 0.5, 0.5, 1,
        flap ? 0.55 + 0.45 * Math.sin(t * (9 + 3 * rnd(i, 6)) + i) : 1);
    }
  }

  private rain(l: any, w: number, h: number, t: number, dens: number) {
    const d = this.d;
    const n = Math.round(l.n * dens);
    for (let i = 0; i < n; i++) {
      const v = (330 + 220 * rnd(i, 1)) * d;
      const len = (12 + 14 * rnd(i, 2)) * d;
      const full = h + 60 * d;
      const y = wrap(rnd(i, 3) * full + v * t, full) - 30 * d;
      const x = wrap(rnd(i, 4) * (w + 80 * d) - y * 0.12, w + 80 * d) - 20 * d;
      this.out.push(line(this.k++, x, y, x - len * 0.12, y + len, l.c, (1 + rnd(i, 6) * 0.9) * d, 0.25 + 0.45 * rnd(i, 5)));
    }
  }

  private twinkle(l: any, w: number, h: number, t: number, dens: number) {
    const d = this.d;
    const c: string[] = l.c;
    const n = Math.round(l.n * dens);
    for (let i = 0; i < n; i++) {
      const x = rnd(i, 1) * w;
      const y = rnd(i, 2) * h * 0.75;
      const a = Math.pow(0.5 + 0.5 * Math.sin(t * (0.8 + rnd(i, 3)) + i * 2.3), 2);
      const r = num(l, 'size') * (0.5 + 0.6 * rnd(i, 4)) * d * (0.6 + 0.4 * a);
      this.out.push(shape(this.k++, SHAPES.star4, x, y, 2 * r, 2 * r, c[i % c.length], a * 0.95));
    }
  }

  private fireworks(l: any, w: number, h: number, t: number) {
    const d = this.d;
    const c: string[] = l.c;
    const o0 = num(l, 'o', 1);
    const n = l.n + 1;
    const period = 4.8;
    for (let i = 0; i < n; i++) {
      const at = t + 20 - (i * period) / n;
      const cyc = Math.floor(at / period);
      const a = wrap(at, period);
      const lo = 0.42;
      const x = (lo + (0.94 - lo) * rnd(i + cyc * 7, 1)) * w;
      const y = (0.16 + 0.3 * rnd(i + cyc * 7, 2)) * h;
      const big = (54 + 42 * rnd(i + cyc * 7, 3)) * d;
      const color = c[(((i + cyc) % c.length) + c.length) % c.length];
      if (a < 0.6) {
        const k = a / 0.6;
        const yy = h * 0.8 - (h * 0.8 - y) * (1 - (1 - k) * (1 - k));
        this.out.push(line(this.k++, x, yy + 20 * (1 - k) * d, x, yy, color, 1.6 * d, (0.8 - 0.4 * k) * o0));
        continue;
      }
      const b = a - 0.6;
      if (b > 2.6) continue;
      const far = (s: number) => 1 - Math.exp(-2.6 * s);
      // TVs: fewer sparks, each a little line
      const sparks = this.light ? 20 : 44;
      const b0 = Math.max(0, b - 0.32);
      const op = Math.pow(1 - b / 2.6, 0.9) * o0;
      for (let j = 0; j < sparks; j++) {
        const an = (j / sparks) * 2 * Math.PI + (j % 3) * 0.05;
        const reach = big * (j % 2 === 1 ? 1 : 0.62) * (0.9 + ((j * 7) % 5) * 0.04);
        this.out.push(line(this.k++,
          x + Math.cos(an) * far(b0) * reach, y + Math.sin(an) * far(b0) * reach + 15 * b0 * b0 * d,
          x + Math.cos(an) * far(b) * reach, y + Math.sin(an) * far(b) * reach + 15 * b * b * d, color, 1.9 * d, op));
      }
    }
  }

  private pookkalam(l: any, w: number, h: number, t: number) {
    // The picture is 2.1 × the carpet's radius
    const side = 2.1 * num(l, 'r') * this.d;
    const x = num(l, 'x') * w;
    const y = num(l, 'y') * h;
    this.out.push(
      <Image key={this.k++} source={POOKKALAM[Math.min(10, Math.max(1, this.day)) - 1]} fadeDuration={0} style={{
        position: 'absolute', left: x - side / 2, top: y - side / 2, width: side, height: side,
        transform: [{ rotate: `${((t * 2.9) % 360).toFixed(2)}deg` }],
      }} />,
    );
  }

  /** The gold border of a Kerala saree along the top (pieces 14 dp wide) */
  private kasavu(w: number) {
    const d = this.d;
    const st = 14 * d;
    for (let x = 0; x < w; x += st) {
      this.out.push(
        <Image key={this.k++} source={SHAPES.kasavu} fadeDuration={0} resizeMode="stretch"
          style={{ position: 'absolute', left: x, top: 0, width: st + 0.5, height: 21 * d }} />,
      );
    }
  }
}

/** The decoration of [fest] over its parent's whole area */
export function SeasonLayer({ fest, on, day, style }: { fest: Fest; on: boolean; day?: number; style?: StyleProp<ViewStyle> }) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [t, setT] = useState(3.3);
  const [shown, setShown] = useState(on ? 1 : 0);
  const scene = Season.scene(fest);
  const theDay = day ?? Season.dayOf(fest);
  const art = useMemo(() => new Art(DATA.scenes[scene] ?? [], dp(1), true, theDay), [scene, theDay]);

  // Moves only while it's on and PHOENIXA is in front
  const live = useRef(true);
  useEffect(() => {
    const sub = AppState.addEventListener('change', s => {
      live.current = s === 'active';
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!on) {
      setShown(0);
      return;
    }
    setShown(1);
    let last = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      const step = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (live.current) setT(x => x + step);
    }, 1000 / FPS);
    return () => clearInterval(id);
  }, [on, art]);

  return (
    <View
      pointerEvents="none"
      style={[{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, overflow: 'hidden', opacity: shown }, style]}
      onLayout={e => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      {size && shown ? art.draw(size.w, size.h, t) : null}
    </View>
  );
}

/** "ഓണാശംസകൾ" */
export function SeasonGreeting({ fest, style }: { fest: Fest; style?: StyleProp<ViewStyle> }) {
  const now = new Date();
  const y = fest.key === 'NewYear' ? ` ${now.getFullYear() + (now.getMonth() === 11 ? 1 : 0)}` : '';
  return (
    <View
      style={[{
        alignSelf: 'flex-start', backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: dp(16), borderWidth: dp(1), borderColor: '#FFD47966',
        paddingHorizontal: dp(14), paddingVertical: dp(6),
      }, style]}
    >
      <Text raw numberOfLines={1} style={[NovaType.Button, { color: '#FFE3A0' }]}>{greetingIn(fest, Season.region) + y}</Text>
    </View>
  );
}

/** While trying a festival on Home: says when it goes back, and ends it */
export function SeasonTrialNotice({ onEnd }: { onEnd: () => void }) {
  const P = usePalette();
  const [, tick] = useState(0);
  const trial = Season.trial;
  useEffect(() => {
    if (!trial) return;
    const id = setInterval(() => {
      if (Date.now() >= trial.endsAt) {
        clearInterval(id);
        onEnd();
      } else tick(x => x + 1);
    }, 200);
    return () => clearInterval(id);
  }, [trial, onEnd]);
  if (!trial) return null;
  const left = Math.max(1, Math.ceil((trial.endsAt - Date.now()) / 1000));
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: dp(24), alignItems: 'center' }}>
      <View
        style={{
          backgroundColor: alpha(P.surface, 0.96), borderRadius: dp(22), borderWidth: dp(1), borderColor: alpha(P.accent, 0.6),
          paddingHorizontal: dp(20), paddingVertical: dp(11),
        }}
      >
        <Text raw numberOfLines={2} style={[NovaType.Button, { color: P.text }]}>
          {tr('Only a preview: {0} goes away in {1} s', tr(trial.fest.title), left)}
        </Text>
      </View>
    </View>
  );
}
