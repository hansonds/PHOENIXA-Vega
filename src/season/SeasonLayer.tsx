import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, StyleProp, View, ViewStyle } from 'react-native';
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

/**
 * The system SVG library, loaded only when a decoration is drawn. If this TV doesn't have it (or it fails),
 * PHOENIXA still opens and works: the festival shows only its greeting.
 */
let SVG: any;
function svg(): any {
  if (SVG === undefined) {
    try {
      SVG = require('@amazon-devices/react-native-svg');
      if (!SVG?.Svg && !SVG?.default) SVG = null;
    } catch {
      SVG = null;
    }
  }
  return SVG;
}
const El = (name: string) => (props: any) => {
  const m = svg();
  const C = m?.[name];
  return C ? React.createElement(C, props) : null;
};
const Circle = El('Circle');
const G = El('G');
const Line = El('Line');
const Path = El('Path');
const Rect = El('Rect');
const Defs = El('Defs');
const RadialGradient = El('RadialGradient');
const Stop = El('Stop');

const FPS = 15; // Fire TV Sticks: enough to look alive, light on the JS thread

function rnd(i: number, j: number) {
  const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
const wrap = (a: number, b: number) => ((a % b) + b) % b;
const num = (o: any, k: string, other = 0): number => (typeof o?.[k] === 'number' ? o[k] : other);

/** One little picture of seasons.json, in its own box units */
const Sprite = memo(function Sprite({ name, color }: { name: string; color: string }) {
  const shapes: any[] = DATA.sprites[name] ?? [];
  return (
    <>
      {shapes.map((s, i) => {
        const c = s.f === '$' ? color : s.f;
        const o = typeof s.o === 'number' ? s.o : 1;
        if (Array.isArray(s.c)) return <Circle key={i} cx={s.c[0]} cy={s.c[1]} r={s.c[2]} fill={c} opacity={o} />;
        const st = typeof s.s === 'number' ? s.s : 0;
        return st > 0
          ? <Path key={i} d={s.d} fill="none" stroke={c} strokeWidth={st} strokeLinecap="round" strokeLinejoin="round" opacity={o} />
          : <Path key={i} d={s.d} fill={c} opacity={o} />;
      })}
    </>
  );
});

class Art {
  out: React.ReactNode[] = [];
  private k = 0;
  constructor(private layers: any[], private d: number, private light: boolean, public day: number) {}

  private img(name: string, color: string, width: number, x: number, y: number,
    o = 1, rot = 0, ax = 0.5, ay = 0.5, sx = 1, sy = 1) {
    const box = DATA.box[name] ?? [100, 100];
    const z = Math.max(2, width) / box[0];
    const w = box[0] * z;
    const h = box[1] * z;
    const op = Math.min(1, Math.max(0, o));
    if (op <= 0.01) return;
    this.out.push(
      <G key={this.k++} opacity={op}
        transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${rot.toFixed(1)}) scale(${sx.toFixed(3)} ${sy.toFixed(3)}) translate(${(-w * ax).toFixed(1)} ${(-h * ay).toFixed(1)}) scale(${z.toFixed(4)})`}>
        <Sprite name={name} color={color} />
      </G>,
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
    let p = '';
    for (let s = 0; s < n; s++) p += `M${(s * sw).toFixed(1)} 0Q${((s + 0.5) * sw).toFixed(1)} ${(2 * drop).toFixed(1)} ${((s + 1) * sw).toFixed(1)} 0`;
    this.out.push(<Path key={this.k++} d={p} fill="none" stroke={l.wire} strokeWidth={1.4 * d} />);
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
        if (lights) this.out.push(<Circle key={this.k++} cx={x} cy={y + 3 * d} r={size * 1.3} fill={color} opacity={a * 0.28} />);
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
        this.out.push(<Line key={this.k++} x1={0} y1={0} x2={0} y2={len} stroke={wire} strokeWidth={1.3 * d} />);
        if (flame) {
          this.out.push(<Line key={this.k++} x1={0} y1={len - 14 * d} x2={-z * 0.46} y2={len + z * 0.5} stroke={wire} strokeWidth={1.3 * d} />);
          this.out.push(<Line key={this.k++} x1={0} y1={len - 14 * d} x2={z * 0.46} y2={len + z * 0.5} stroke={wire} strokeWidth={1.3 * d} />);
        }
      }
      if (flame) {
        const f = 0.85 + 0.15 * Math.sin(t * 9 + i * 3) * Math.sin(t * 5.3 + i);
        this.out.push(<Circle key={this.k++} cx={0} cy={len + z * 0.3} r={z * 1.1} fill="url(#seasonGlow)" opacity={f} />);
        this.img('flame', '#ffffff', z * 0.42, 0, len + z * 0.52, 1, 0, 0.5, 1, 1, f * 1.25);
      }
      this.img(e.s, e.c, z, 0, len, 1, 0, 0.5, 0);
      const inner = this.out;
      this.out = before;
      this.out.push(<G key={this.k++} transform={`translate(${x.toFixed(1)} ${Math.min(raw, 0).toFixed(1)}) rotate(${a.toFixed(2)})`}>{inner}</G>);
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
    // Drops of about the same look share one path (one element instead of a hundred)
    const groups: string[] = ['', '', ''];
    for (let i = 0; i < n; i++) {
      const v = (330 + 220 * rnd(i, 1)) * d;
      const len = (12 + 14 * rnd(i, 2)) * d;
      const full = h + 60 * d;
      const y = wrap(rnd(i, 3) * full + v * t, full) - 30 * d;
      const x = wrap(rnd(i, 4) * (w + 80 * d) - y * 0.12, w + 80 * d) - 20 * d;
      groups[i % 3] += `M${x.toFixed(1)} ${y.toFixed(1)}L${(x - len * 0.12).toFixed(1)} ${(y + len).toFixed(1)}`;
    }
    groups.forEach((p, g) => p && this.out.push(<Path key={this.k++} d={p} stroke={l.c} strokeWidth={(1 + g * 0.4) * d} opacity={0.3 + g * 0.18} strokeLinecap="round" />));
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
      const q = r * 0.13;
      const f = (n2: number) => n2.toFixed(1);
      const p = `M${f(x)} ${f(y - r)}Q${f(x + q)} ${f(y - q)} ${f(x + r)} ${f(y)}Q${f(x + q)} ${f(y + q)} ${f(x)} ${f(y + r)}Q${f(x - q)} ${f(y + q)} ${f(x - r)} ${f(y)}Q${f(x - q)} ${f(y - q)} ${f(x)} ${f(y - r)}Z`;
      this.out.push(<Path key={this.k++} d={p} fill={c[i % c.length]} opacity={a * 0.95} />);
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
        this.out.push(<Line key={this.k++} x1={x} y1={yy + 20 * (1 - k) * d} x2={x} y2={yy} stroke={color} strokeWidth={1.6 * d} opacity={(0.8 - 0.4 * k) * o0} />);
        continue;
      }
      const b = a - 0.6;
      if (b > 2.6) continue;
      const far = (s: number) => 1 - Math.exp(-2.6 * s);
      const sparks = this.light ? 28 : 44;
      const b0 = Math.max(0, b - 0.32);
      let p = '';
      for (let j = 0; j < sparks; j++) {
        const an = (j / sparks) * 2 * Math.PI + (j % 3) * 0.05;
        const reach = big * (j % 2 === 1 ? 1 : 0.62) * (0.9 + ((j * 7) % 5) * 0.04);
        p += `M${(x + Math.cos(an) * far(b0) * reach).toFixed(1)} ${(y + Math.sin(an) * far(b0) * reach + 15 * b0 * b0 * d).toFixed(1)}`;
        p += `L${(x + Math.cos(an) * far(b) * reach).toFixed(1)} ${(y + Math.sin(an) * far(b) * reach + 15 * b * b * d).toFixed(1)}`;
      }
      this.out.push(<Path key={this.k++} d={p} stroke={color} strokeWidth={1.9 * d} opacity={Math.pow(1 - b / 2.6, 0.9) * o0} />);
    }
  }

  private pookCache: React.ReactNode = null;
  private pookkalam(l: any, w: number, h: number, t: number) {
    const r0 = num(l, 'r') * this.d;
    if (!this.pookCache) {
      const parts: React.ReactNode[] = [];
      const tones = ['#fff8e6', '#d9304f', '#ffd21f', '#ff8a00', '#7a3fb0', '#fff4d6', '#3f9a4a', '#ff5c86', '#ffb800', '#c22a3a'];
      const day = this.day;
      for (let q = Math.max(2, day); q >= 1; q--) {
        const r = (r0 * q) / 10;
        const pr = (r0 / 10) * (q % 2 === 1 ? 0.92 : 0.8);
        const col = tones[(q - 1) % 10];
        parts.push(<Circle key={`r${q}`} cx={0} cy={0} r={r - pr * 0.35} fill={col} />);
        const k = 6 + q * 3;
        for (let i = 0; i < k; i++) {
          const a = (i / k) * 2 * Math.PI + q * 0.3;
          parts.push(<Circle key={`p${q}-${i}`} cx={Math.cos(a) * (r - pr * 0.35)} cy={Math.sin(a) * (r - pr * 0.35)} r={pr * 0.62} fill={col} />);
        }
      }
      if (day >= 5) {
        const r = (r0 * Math.min(day, 10)) / 10;
        const petal = `M0 ${-r * 0.28}Q${r * 0.13} ${-r * 0.45} 0 ${-r * 0.68}Q${-r * 0.13} ${-r * 0.45} 0 ${-r * 0.28}Z`;
        for (let i = 0; i < 8; i++) parts.push(<Path key={`l${i}`} d={petal} fill="#fff8e6" transform={`rotate(${i * 45})`} />);
        parts.push(<Circle key="c1" cx={0} cy={0} r={r0 * 0.13} fill="#d9304f" />);
        parts.push(<Circle key="c2" cx={0} cy={0} r={r0 * 0.08} fill="#ffd21f" />);
      }
      this.pookCache = parts;
    }
    this.out.push(
      <G key={this.k++} transform={`translate(${(num(l, 'x') * w).toFixed(1)} ${(num(l, 'y') * h).toFixed(1)}) rotate(${((t * 2.9) % 360).toFixed(2)})`}>
        {this.pookCache}
      </G>,
    );
  }

  /** The gold border of a Kerala saree along the top */
  private kasavu(w: number) {
    const d = this.d;
    const h = 15 * d;
    const st = 14 * d;
    let zig = '';
    for (let x = 0; x < w; x += st) zig += `M${x.toFixed(1)} ${h}L${(x + st / 2).toFixed(1)} ${(h + 6 * d).toFixed(1)}L${(x + st).toFixed(1)} ${h}`;
    let dia = '';
    for (let x = st / 2; x < w; x += st) {
      dia += `M${x.toFixed(1)} ${(h - 4.4 * d).toFixed(1)}L${(x + 2.4 * d).toFixed(1)} ${(h - 2.5 * d).toFixed(1)}L${x.toFixed(1)} ${(h - 0.6 * d).toFixed(1)}L${(x - 2.4 * d).toFixed(1)} ${(h - 2.5 * d).toFixed(1)}Z`;
    }
    this.out.push(
      <G key={this.k++}>
        <Rect x={0} y={0} width={w} height={h} fill="#f6edd8" />
        <Rect x={0} y={h - 5 * d} width={w} height={5 * d} fill="#d8a62c" />
        <Rect x={0} y={2 * d} width={w} height={1.4 * d} fill="#d8a62c" />
        <Path d={zig} fill="#d8a62c" />
        <Path d={dia} fill="#f6e2a0" />
      </G>,
    );
  }
}

function SvgRoot(props: any) {
  const m = svg();
  const C = m?.Svg ?? m?.default;
  return C ? React.createElement(C, props) : null;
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
    if (!on || !svg()) {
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
      {size && shown && svg() ? (
        <SvgRoot width={size.w} height={size.h}>
          <Defs>
            <RadialGradient id="seasonGlow" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor="#FFBE5A" stopOpacity={0.5} />
              <Stop offset="1" stopColor="#FFBE5A" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          {art.draw(size.w, size.h, t)}
        </SvgRoot>
      ) : null}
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
