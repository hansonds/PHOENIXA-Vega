import { prefs } from '../data/prefs';

/**
 * The words of the app in the chosen language (same as Android PHOENIXA's I18n). English texts are the keys;
 * the others live in ./lang. A text that has no translation is shown in English.
 */
export const LANGUAGES: Array<{ code: string; name: string }> = [
  { code: 'en', name: 'English' }, { code: 'ml', name: 'മലയാളം' }, { code: 'hi', name: 'हिन्दी' }, { code: 'ta', name: 'தமிழ்' },
  { code: 'te', name: 'తెలుగు' }, { code: 'kn', name: 'ಕನ್ನಡ' }, { code: 'de', name: 'Deutsch' }, { code: 'fr', name: 'Français' },
  { code: 'it', name: 'Italiano' }, { code: 'es', name: 'Español' }, { code: 'pt', name: 'Português' }, { code: 'ar', name: 'العربية' },
  { code: 'zh', name: '中文' }, { code: 'ja', name: '日本語' },
];
const CODES = LANGUAGES.map(l => l.code);

// Loaded only when chosen (static requires so the bundler takes them along)
const FILES: Record<string, () => Record<string, string>> = {
  ml: () => require('./lang/ml.json'), hi: () => require('./lang/hi.json'), ta: () => require('./lang/ta.json'),
  te: () => require('./lang/te.json'), kn: () => require('./lang/kn.json'), de: () => require('./lang/de.json'),
  fr: () => require('./lang/fr.json'), it: () => require('./lang/it.json'), es: () => require('./lang/es.json'),
  pt: () => require('./lang/pt.json'), ar: () => require('./lang/ar.json'), zh: () => require('./lang/zh.json'),
  ja: () => require('./lang/ja.json'),
};

interface Table {
  code: string;
  words: Record<string, string>;
  /** Keys with {0}, {1}…, as patterns, to translate texts that have numbers or names filled in */
  shapes: Array<{ re: RegExp; to: string; n: number }>;
  seen: Map<string, string>;
  upper?: Map<string, string>;
}

const tables: Record<string, Table> = {};
function table(code: string): Table {
  if (tables[code]) return tables[code];
  let words: Record<string, string> = {};
  try {
    words = code === 'en' ? {} : FILES[code]?.() ?? {};
  } catch {
    words = {};
  }
  const shapes: Table['shapes'] = [];
  for (const k of Object.keys(words)) {
    if (!/\{\d\}/.test(k) || !words[k]) continue;
    const parts = k.split(/(\{\d\})/);
    const order: number[] = [];
    const src = parts.map(p => {
      const m = /^\{(\d)\}$/.exec(p);
      if (m) {
        order.push(+m[1]);
        return '([\\s\\S]+?)';
      }
      return p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }).join('');
    // Fixed text must be there too, or "{0}" alone would match everything
    if (parts.filter(p => !/^\{\d\}$/.test(p)).join('').trim().length < 2) continue;
    shapes.push({ re: new RegExp(`^${src}$`), to: words[k], n: order.length });
    (shapes[shapes.length - 1] as any).order = order;
  }
  tables[code] = { code, words, shapes, seen: new Map() };
  return tables[code];
}

/** The TV's own language when PHOENIXA has it, else English */
export function systemLanguage(): string {
  try {
    const loc = Intl.DateTimeFormat().resolvedOptions().locale || '';
    const c = loc.split(/[-_]/)[0].toLowerCase();
    if (CODES.includes(c)) return c;
  } catch {
    // no Intl: English
  }
  return 'en';
}

let now: Table = table('en');
const watchers = new Set<() => void>();

/** Uses what Settings says (called at start and after a change) */
export function refreshLanguage() {
  const c = CODES.includes(prefs.language) ? prefs.language : systemLanguage();
  if (c !== now.code) {
    now = table(c);
    watchers.forEach(w => w());
  }
}

/** Settings → Language ('' = the TV's own) */
export function chooseLanguage(code: string) {
  prefs.language = code;
  refreshLanguage();
}

export const languageCode = () => now.code;
export const isRtl = () => now.code === 'ar';
export function onLanguage(f: () => void): () => void {
  watchers.add(f);
  return () => {
    watchers.delete(f);
  };
}

/** [text] in the language on screen, with {0}, {1}… filled in */
export function tr(text: string, ...args: unknown[]): string {
  let s = now.words[text] ?? text;
  args.forEach((a, i) => {
    s = s.split(`{${i}}`).join(String(a));
  });
  return s;
}

/** [key] in another language (festival greetings in their own language) */
export function trIn(code: string, key: string): string {
  return code === 'en' ? key : table(code).words[key] ?? key;
}

/**
 * Any text already shown in English (with numbers or names in it) in the language on screen: an exact match first,
 * then a key with {0}… in it. Used by the app's Text, so every screen follows the language.
 */
export function translateShown(text: string): string {
  if (now.code === 'en' || !text) return text;
  const exact = now.words[text];
  if (exact) return exact;
  const cached = now.seen.get(text);
  if (cached !== undefined) return cached;
  let out = text;
  // Keep the spaces around it (some texts are built with them)
  const lead = /^\s*/.exec(text)![0];
  const trail = /\s*$/.exec(text)![0];
  const core = text.slice(lead.length, text.length - trail.length);
  if (core !== text && now.words[core]) out = lead + now.words[core] + trail;
  else if (core.length > 1 && /[A-Z]/.test(core) && core === core.toUpperCase()) {
    // Captions written in capitals ("ABOUT") are the same words as "About"
    if (!now.upper) {
      now.upper = new Map();
      for (const k of Object.keys(now.words)) if (!now.upper.has(k.toUpperCase())) now.upper.set(k.toUpperCase(), now.words[k]);
    }
    const w = now.upper.get(core);
    if (w) out = lead + w.toLocaleUpperCase() + trail;
  }
  if (out === text && /[A-Za-z]/.test(core) && core.length < 300) {
    for (const sh of now.shapes) {
      const m = sh.re.exec(core);
      if (!m) continue;
      const order: number[] = (sh as any).order;
      // A film's own name ("Lord of the Rings" against "{0} of {1}") is not the app's text: what is filled in must be
      // numbers, or shorter than the fixed words around it
      const filled = m.slice(1).join('');
      if (!m.slice(1).every(x => /\d/.test(x)) && filled.length > core.length - filled.length) continue;
      let s = sh.to;
      order.forEach((idx, i) => {
        s = s.split(`{${idx}}`).join(m[i + 1]);
      });
      out = lead + s + trail;
      break;
    }
  }
  if (now.seen.size > 4000) now.seen.clear();
  now.seen.set(text, out);
  return out;
}

/** Clock time in the way usual for the language */
export function clockText(d: Date): string {
  const h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  if (['de', 'fr', 'it', 'es', 'pt', 'zh', 'ja'].includes(now.code)) return `${String(h).padStart(2, '0')}:${m}`;
  return `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
}
