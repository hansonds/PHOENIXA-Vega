import React from 'react';
import { Image, View } from 'react-native';
import { tr } from '../i18n';
import { alpha, usePalette } from '../theme/theme';

/**
 * The Live TV group tiles (as Android PHOENIXA's GroupArt): a letter of the group's language or a picture of its
 * subject, in a colour of its own, over coloured light, rings and a glass shine. The pieces are pictures made by
 * tools/make-live-art.py (letters included, so they look right whatever fonts the TV has).
 */
const LIGHT = require('../../assets/live/light.png');
const RINGS = [require('../../assets/live/rings0.png'), require('../../assets/live/rings1.png'), require('../../assets/live/rings2.png')];
const ICON: Record<string, any> = {
  radio: require('../../assets/live/i_radio.png'), newspaper: require('../../assets/live/i_newspaper.png'),
  music_note: require('../../assets/live/i_music_note.png'), auto_awesome: require('../../assets/live/i_auto_awesome.png'),
  child_care: require('../../assets/live/i_child_care.png'), sports_cricket: require('../../assets/live/i_sports_cricket.png'),
  sports_soccer: require('../../assets/live/i_sports_soccer.png'), movie: require('../../assets/live/i_movie.png'),
  travel_explore: require('../../assets/live/i_travel_explore.png'), pets: require('../../assets/live/i_pets.png'),
  checkroom: require('../../assets/live/i_checkroom.png'), self_improvement: require('../../assets/live/i_self_improvement.png'),
  restaurant: require('../../assets/live/i_restaurant.png'), sentiment_very_satisfied: require('../../assets/live/i_sentiment_very_satisfied.png'),
  trending_up: require('../../assets/live/i_trending_up.png'), flight: require('../../assets/live/i_flight.png'),
  wb_sunny: require('../../assets/live/i_wb_sunny.png'), school: require('../../assets/live/i_school.png'),
  shopping_bag: require('../../assets/live/i_shopping_bag.png'), directions_car: require('../../assets/live/i_directions_car.png'),
  sports_esports: require('../../assets/live/i_sports_esports.png'), theater_comedy: require('../../assets/live/i_theater_comedy.png'),
  favorite: require('../../assets/live/i_favorite.png'), live_tv: require('../../assets/live/i_live_tv.png'),
};
const LETTER: Record<string, any> = {
  ml: require('../../assets/live/l_ml.png'), ta: require('../../assets/live/l_ta.png'), te: require('../../assets/live/l_te.png'),
  kn: require('../../assets/live/l_kn.png'), hi: require('../../assets/live/l_hi.png'), bn: require('../../assets/live/l_bn.png'),
  mr: require('../../assets/live/l_mr.png'), gu: require('../../assets/live/l_gu.png'), pa: require('../../assets/live/l_pa.png'),
  or: require('../../assets/live/l_or.png'), ar: require('../../assets/live/l_ar.png'), en: require('../../assets/live/l_en.png'),
  de: require('../../assets/live/l_de.png'), fr: require('../../assets/live/l_fr.png'), es: require('../../assets/live/l_es.png'),
  it: require('../../assets/live/l_it.png'), pt: require('../../assets/live/l_pt.png'), ru: require('../../assets/live/l_ru.png'),
  zh: require('../../assets/live/l_zh.png'), ja: require('../../assets/live/l_ja.png'), ko: require('../../assets/live/l_ko.png'),
};

export interface GroupLook { color: string; letter: string | null; icon: string }

const SUBJECTS: Array<[string, string, string[]]> = [
  ['radio', '#FF8F5A', ['radio']],
  ['newspaper', '#4FA3FF', ['news', 'nachrichten', 'noticias']],
  ['music_note', '#FF5FA8', ['music', 'song', 'musik']],
  ['auto_awesome', '#B07CFF', ['anime']],
  ['child_care', '#FFC93C', ['kid', 'cartoon', 'child', 'kinder']],
  ['sports_cricket', '#5BD96A', ['cricket']],
  ['sports_soccer', '#3FD67E', ['sport', 'football', 'soccer']],
  ['movie', '#9B7BFF', ['movie', 'cinema', 'film', 'vod']],
  ['travel_explore', '#2FD0D8', ['infotain', 'document', 'science', 'knowledge', 'discover', 'culture', 'history']],
  ['pets', '#8BD450', ['animal', 'nature', 'wild', 'outdoor']],
  ['checkroom', '#FF7BD0', ['fashion', 'lifestyle', 'beauty']],
  ['self_improvement', '#FFB45A', ['relig', 'devotion', 'spirit', 'bhakti', 'faith']],
  ['restaurant', '#FF7D55', ['food', 'cook']],
  ['sentiment_very_satisfied', '#FFD24A', ['comedy']],
  ['trending_up', '#46D3A0', ['business', 'finance']],
  ['flight', '#56C2FF', ['travel']],
  ['wb_sunny', '#FFC04A', ['weather']],
  ['school', '#6FA8FF', ['educat', 'learn']],
  ['shopping_bag', '#FF8A8A', ['shop']],
  ['directions_car', '#FF6B5E', ['auto', 'motor']],
  ['sports_esports', '#8C86FF', ['game', 'gaming']],
  ['theater_comedy', '#FF6FA0', ['entertain', 'drama', 'series', 'classic']],
];
const LANGUAGES: Array<[string, string, string]> = [
  ['malayalam', 'ml', '#2FD28F'], ['tamil', 'ta', '#FF5D5D'], ['telugu', 'te', '#35C6E8'], ['kannada', 'kn', '#FFB52E'],
  ['hindi', 'hi', '#FF7F3F'], ['bengali', 'bn', '#56CF7C'], ['bangla', 'bn', '#56CF7C'], ['marathi', 'mr', '#FF9340'],
  ['gujarati', 'gu', '#E96BFF'], ['punjabi', 'pa', '#FFCF3F'], ['odia', 'or', '#5AB4FF'], ['oriya', 'or', '#5AB4FF'],
  ['urdu', 'ar', '#36CFA0'], ['arabic', 'ar', '#36CFA0'], ['english', 'en', '#5C9DFF'], ['german', 'de', '#FFC23F'],
  ['deutsch', 'de', '#FFC23F'], ['french', 'fr', '#6F9BFF'], ['spanish', 'es', '#FF8656'], ['italian', 'it', '#58CF7F'],
  ['portuguese', 'pt', '#4FCB8B'], ['russian', 'ru', '#7FA6FF'], ['chinese', 'zh', '#FF6464'], ['japanese', 'ja', '#FF7FA5'],
  ['korean', 'ko', '#6FB2FF'],
];

// ---- Colours ----
const rgb = (c: string): [number, number, number] => {
  const h = c.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};
const hex = (r: number, g: number, b: number) => '#' + [r, g, b].map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
export const mix = (a: string, b: string, t: number) => {
  const p = rgb(a);
  const q = rgb(b);
  return hex(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t);
};
function turned(c: string, deg: number): string {
  const [r, g, b] = rgb(c).map(v => v / 255);
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const d = mx - mn;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (((h * 60 + deg) % 360) + 360) % 360;
  const s = mx ? d / mx : 0;
  const v = mx;
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return hex(f(5) * 255, f(3) * 255, f(1) * 255);
}
// (Java's String.hashCode, so a name gets the same colour as on Android)
function javaHash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h;
}

function lookOf(name: string): GroupLook {
  if (name === tr('Favorites')) return { color: '#FF5F86', letter: null, icon: 'favorite' };
  if (name === tr('Radio')) return { color: '#FF8F5A', letter: null, icon: 'radio' };
  const words = name.toLowerCase().split(/[^\p{L}\p{M}]+/u).filter(Boolean);
  const s = SUBJECTS.find(([, , ws]) => ws.some(w => words.some(x => x.startsWith(w))));
  if (s) return { color: s[1], letter: null, icon: s[0] };
  const l = LANGUAGES.find(([w]) => words.includes(w));
  if (l) return { color: l[2], letter: l[1], icon: 'live_tv' };
  return { color: turned('#FF6F6F', (javaHash(name) & 0xffff) % 360), letter: null, icon: 'live_tv' };
}

/** One look for each group; groups about the same subject get neighbouring colours, so no two tiles are the same */
export function groupLooks(names: string[]): GroupLook[] {
  const seen = new Map<string, number>();
  return names.map(n => {
    const base = lookOf(n);
    const k = base.letter ?? base.icon;
    const again = seen.get(k) ?? 0;
    seen.set(k, again + 1);
    return again === 0 ? base : { ...base, color: turned(base.color, 34 * again) };
  });
}

/** The painted tile behind a group's name ([w] × [h]) */
export function GroupArt({ look, focused, index, w, h }: { look: GroupLook; focused: boolean; index: number; w: number; h: number }) {
  const P = usePalette();
  const c = mix(look.color, P.accent.slice(0, 7), 0.14);
  const surface = P.surface.slice(0, 7);
  const deep = P.bgDeep.slice(0, 7);
  const ink = mix('#FFFFFF', c, 0.12);
  const mark = h * 0.4;
  const src = look.letter ? LETTER[look.letter] : ICON[look.icon];
  const emblem = (style: any) => <Image source={src} fadeDuration={0} style={[{ position: 'absolute', width: mark, height: mark, tintColor: ink }, style]} />;
  return (
    <View
      style={{
        position: 'absolute', left: 0, top: 0, width: w, height: h,
        experimental_backgroundImage: `linear-gradient(225deg, ${mix(surface, c, 0.52)} 0%, ${mix(deep, c, 0.2)} 100%)`,
      }}
    >
      <Image source={LIGHT} fadeDuration={0} resizeMode="stretch" style={{ position: 'absolute', left: 0, top: 0, width: w, height: h, tintColor: c }} />
      <Image source={RINGS[index % 3]} fadeDuration={0} resizeMode="stretch" style={{ position: 'absolute', left: 0, top: 0, width: w, height: h }} />
      {focused ? <View style={{ position: 'absolute', left: 0, top: 0, width: w, height: h, backgroundColor: alpha(c, 0.22) }} /> : null}
      {/* The emblem in the middle of the rings, and its reflection on the floor */}
      {emblem({ right: h * 0.13, top: h * 0.51, opacity: 0.13, transform: [{ scaleY: -0.8 }] })}
      {emblem({ right: h * 0.13, top: h * 0.14 })}
    </View>
  );
}

export const groupBorder = (look: GroupLook) => alpha(look.color, 0.4);
