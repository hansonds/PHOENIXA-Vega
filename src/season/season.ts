import { prefs } from '../data/prefs';
import { languageCode, tr, trIn } from '../i18n';

/**
 * Festivals PHOENIXA dresses Home up for (same as Android PHOENIXA's season/Season.kt). [id] names its scene in
 * seasons.json; [title] and [greeting] are translated; [local] and [native]: the same in the language of its place.
 */
export interface Fest {
  key: string;
  id: string;
  title: string;
  greeting: string;
  local?: string;
  native?: string;
}

const F = (key: string, id: string, title: string, greeting: string, local?: string, native?: string): Fest => ({ key, id, title, greeting, local, native });

export const Fests = {
  NewYear: F('NewYear', 'newyear', 'New Year', 'Happy New Year'),
  Republic: F('Republic', 'republic', 'Republic Day', 'Happy Republic Day'),
  Valentine: F('Valentine', 'valentine', "Valentine's Day", "Happy Valentine's Day"),
  EidFitr: F('EidFitr', 'eid', 'Eid al-Fitr', 'Eid Mubarak'),
  Easter: F('Easter', 'easter', 'Easter', 'Happy Easter'),
  Vishu: F('Vishu', 'vishu', 'Vishu', 'Happy Vishu', 'വിഷു', 'വിഷു ആശംസകൾ'),
  Pooram: F('Pooram', 'pooram', 'Thrissur Pooram', 'Happy Pooram', 'തൃശ്ശൂർ പൂരം', 'പൂരം ആശംസകൾ'),
  EidAdha: F('EidAdha', 'eid', 'Eid al-Adha', 'Eid Mubarak'),
  Monsoon: F('Monsoon', 'monsoon', 'Monsoon', 'The rains are here', 'മഴക്കാലം', 'മഴക്കാലം വന്നു'),
  Independence: F('Independence', 'independence', 'Independence Day', 'Happy Independence Day'),
  Onam: F('Onam', 'onam', 'Onam', 'Happy Onam', 'ഓണം', 'ഓണാശംസകൾ'),
  Diwali: F('Diwali', 'diwali', 'Diwali', 'Happy Diwali'),
  Halloween: F('Halloween', 'halloween', 'Halloween', 'Happy Halloween'),
  Piravi: F('Piravi', 'piravi', 'Kerala Piravi', 'Happy Kerala Piravi', 'കേരളപ്പിറവി', 'കേരളപ്പിറവി ആശംസകൾ'),
  Christmas: F('Christmas', 'christmas', 'Christmas', 'Merry Christmas'),
  Pongal: F('Pongal', 'pongal', 'Pongal & Makar Sankranti', 'Happy Pongal', 'पोंगल · मकर संक्रांति', 'मकर संक्रांति की शुभकामनाएँ'),
  Holi: F('Holi', 'holi', 'Holi', 'Happy Holi', 'होली', 'होली की शुभकामनाएँ'),
  Rakhi: F('Rakhi', 'rakhi', 'Raksha Bandhan', 'Happy Raksha Bandhan', 'रक्षाबंधन', 'रक्षाबंधन की शुभकामनाएँ'),
  Ganesh: F('Ganesh', 'ganesh', 'Ganesh Chaturthi', 'Happy Ganesh Chaturthi', 'गणेश चतुर्थी', 'गणेश चतुर्थी की शुभकामनाएँ'),
  Navaratri: F('Navaratri', 'navaratri', 'Navaratri & Dussehra', 'Happy Navaratri', 'नवरात्रि · दशहरा', 'शुभ नवरात्रि'),
  Karneval: F('Karneval', 'carnival', 'Carnival', 'Happy Carnival', 'Karneval · Fasching', 'Helau & Alaaf!'),
  Oktoberfest: F('Oktoberfest', 'oktoberfest', 'Oktoberfest', 'Happy Oktoberfest', 'Oktoberfest', 'O’zapft is!'),
  UnityDe: F('UnityDe', 'unityde', 'German Unity Day', 'Happy Unity Day', 'Tag der Deutschen Einheit', 'Schönen Tag der Deutschen Einheit'),
  Martin: F('Martin', 'martin', "St. Martin's Day", "Happy St. Martin's Day", 'Sankt Martin', 'Schönen Martinstag'),
  Nikolaus: F('Nikolaus', 'nikolaus', 'St. Nicholas Day', 'Happy St. Nicholas Day', 'Nikolaus', 'Schönen Nikolaustag'),
  Advent: F('Advent', 'advent', 'Advent', 'Happy Advent', 'Advent', 'Schöne Adventszeit'),
  Epiphanie: F('Epiphanie', 'epiphany', 'Epiphany', 'Happy Epiphany', 'Épiphanie', 'Bonne Épiphanie'),
  Musique: F('Musique', 'musique', 'World Music Day', 'Happy Music Day', 'Fête de la Musique', 'Bonne Fête de la Musique'),
  Bastille: F('Bastille', 'bastille', 'Bastille Day', 'Happy Bastille Day', 'Fête nationale', 'Bon 14 Juillet'),
  Patrick: F('Patrick', 'patrick', "St. Patrick's Day", "Happy St. Patrick's Day"),
  Bonfire: F('Bonfire', 'bonfire', 'Bonfire Night', 'Happy Bonfire Night'),
  July4: F('July4', 'july4', 'Fourth of July', 'Happy Fourth of July'),
  Thanksgiving: F('Thanksgiving', 'thanksgiving', 'Thanksgiving', 'Happy Thanksgiving'),
  Ramadan: F('Ramadan', 'ramadan', 'Ramadan', 'Ramadan Kareem', 'رمضان', 'رمضان كريم'),
  Saudi: F('Saudi', 'saudi', 'Saudi National Day', 'Happy Saudi National Day', 'اليوم الوطني السعودي', 'يوم وطني سعيد'),
  Uae: F('Uae', 'uae', 'UAE National Day', 'Happy UAE National Day', 'عيد الاتحاد الإماراتي', 'عيد اتحاد سعيد'),
  Carnevale: F('Carnevale', 'carnival', 'Carnival', 'Happy Carnival', 'Carnevale', 'Buon Carnevale'),
  Repubblica: F('Repubblica', 'italy', 'Italian Republic Day', 'Happy Republic Day', 'Festa della Repubblica', 'Buona Festa della Repubblica'),
  Reyes: F('Reyes', 'epiphany', "Three Kings' Day", "Happy Three Kings' Day", 'Día de Reyes', 'Felices Reyes'),
  SanJuan: F('SanJuan', 'sanjuan', 'Night of San Juan', 'Happy San Juan', 'Noche de San Juan', 'Feliz Noche de San Juan'),
  Lunar: F('Lunar', 'lunar', 'Lunar New Year', 'Happy Lunar New Year', '春节', '新春快乐'),
  MidAutumn: F('MidAutumn', 'midautumn', 'Mid-Autumn Festival', 'Happy Mid-Autumn Festival', '中秋节', '中秋快乐'),
  Sakura: F('Sakura', 'sakura', 'Cherry blossom season', 'Cherry blossom season', 'お花見', '桜の季節'),
  Tanabata: F('Tanabata', 'tanabata', 'Tanabata', 'Happy Tanabata', '七夕', '七夕まつり'),
  Carnaval: F('Carnaval', 'carnival', 'Carnival', 'Happy Carnival', 'Carnaval', 'Feliz Carnaval'),
  Junina: F('Junina', 'junina', 'Festa Junina', 'Happy Festa Junina', 'Festa Junina', 'Viva São João!'),
  Brazil: F('Brazil', 'brazil', "Brazil's Independence Day", 'Happy Independence Day', 'Independência do Brasil', 'Feliz Dia da Independência'),
  Entrudo: F('Entrudo', 'carnival', 'Carnival', 'Happy Carnival', 'Carnaval', 'Bom Carnaval'),
  Liberdade: F('Liberdade', 'carnation', 'Freedom Day (25 April)', 'Happy Freedom Day', 'Dia da Liberdade', 'Viva a Liberdade!'),
  PortugalDay: F('PortugalDay', 'portugal', 'Portugal Day', 'Happy Portugal Day', 'Dia de Portugal', 'Feliz Dia de Portugal'),
  Santos: F('Santos', 'santos', 'Popular Saints', 'Happy Popular Saints', 'Santos Populares', 'Bons Santos Populares'),
};
const X = Fests;

/** Which festivals someone sees. Every region also has the worldwide ones; its own come first when two meet. */
export interface Region {
  key: string;
  title: string;
  /** null: the language of the app */
  lang: string | null;
  own: Fest[];
}
const R = (key: string, title: string, lang: string | null, own: Fest[]): Region => ({ key, title, lang, own });

export const WORLD = [X.NewYear, X.Valentine, X.EidFitr, X.Easter, X.EidAdha, X.Halloween, X.Christmas];
export const Regions = {
  Off: R('', 'Off', null, []),
  International: R('international', 'International', null, []),
  Kerala: R('kerala', 'Kerala', 'ml', [X.Vishu, X.Pooram, X.Monsoon, X.Onam, X.Piravi, X.Republic, X.Independence, X.Diwali]),
  India: R('india', 'India', 'hi', [X.Pongal, X.Republic, X.Holi, X.Rakhi, X.Independence, X.Ganesh, X.Navaratri, X.Diwali]),
  Germany: R('germany', 'Germany', 'de', [X.Karneval, X.UnityDe, X.Oktoberfest, X.Martin, X.Nikolaus, X.Advent]),
  France: R('france', 'France', 'fr', [X.Epiphanie, X.Musique, X.Bastille]),
  Britain: R('britain', 'UK & Ireland', 'en', [X.Patrick, X.Bonfire]),
  Usa: R('usa', 'USA', 'en', [X.July4, X.Thanksgiving]),
  Gulf: R('gulf', 'Gulf countries', 'ar', [X.Ramadan, X.Saudi, X.Uae]),
  Italy: R('italy', 'Italy', 'it', [X.Carnevale, X.Repubblica]),
  Spain: R('spain', 'Spain', 'es', [X.Reyes, X.SanJuan]),
  China: R('china', 'China & East Asia', 'zh', [X.Lunar, X.MidAutumn]),
  Japan: R('japan', 'Japan', 'ja', [X.Sakura, X.Tanabata]),
  Brazil: R('brazil', 'Brazil', 'pt', [X.Carnaval, X.Junina, X.Brazil]),
  Portugal: R('portugal', 'Portugal', 'pt', [X.Entrudo, X.Liberdade, X.PortugalDay, X.Santos]),
};
export const REGIONS: Region[] = Object.values(Regions);

export const festsOf = (r: Region): Fest[] => (r.key === '' ? [] : [...r.own, ...WORLD]);
const regionOf = (key: string) => REGIONS.find(r => r.key === key) ?? Regions.Off;

/** A region's own festivals speak its language; the worldwide ones that of the app */
const langIn = (f: Fest, r: Region) => (r.lang && r.own.includes(f) ? r.lang : languageCode());
export const localIn = (f: Fest, r: Region) => f.local ?? trIn(langIn(f, r), f.title);
export const greetingIn = (f: Fest, r: Region) => f.native ?? trIn(langIn(f, r), f.greeting);

/** The region of a country ("DE" → Germany); Kerala for those in India who use Malayalam */
export function ofCountry(c: string, malayalam: boolean): Region {
  switch (c.toUpperCase()) {
    case 'IN': return malayalam ? Regions.Kerala : Regions.India;
    case 'DE': case 'AT': case 'CH': case 'LI': return Regions.Germany;
    case 'FR': case 'MC': return Regions.France;
    case 'GB': case 'IE': case 'IM': case 'JE': case 'GG': return Regions.Britain;
    case 'US': return Regions.Usa;
    case 'SA': case 'AE': case 'QA': case 'KW': case 'BH': case 'OM': return Regions.Gulf;
    case 'IT': case 'SM': case 'VA': return Regions.Italy;
    case 'ES': return Regions.Spain;
    case 'CN': case 'HK': case 'MO': case 'TW': return Regions.China;
    case 'JP': return Regions.Japan;
    case 'BR': return Regions.Brazil;
    case 'PT': return Regions.Portugal;
    default: return Regions.International;
  }
}

/** A TV has no SIM: the country of its time zone (nothing is sent anywhere for it, and a VPN doesn't change it) */
const ZONES: Array<[RegExp, string]> = [
  [/^Asia\/(Kolkata|Calcutta)$/, 'IN'],
  [/^Europe\/(Berlin|Busingen)$/, 'DE'], [/^Europe\/Vienna$/, 'AT'], [/^Europe\/Zurich$/, 'CH'], [/^Europe\/Vaduz$/, 'LI'],
  [/^Europe\/Paris$/, 'FR'], [/^Europe\/Monaco$/, 'MC'],
  [/^Europe\/(London|Belfast)$/, 'GB'], [/^Europe\/Dublin$/, 'IE'], [/^Europe\/(Isle_of_Man|Jersey|Guernsey)$/, 'GB'],
  [/^(America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Boise|Juneau|Sitka|Nome|Adak|Menominee|Metlakatla|Yakutat|Indiana\/.+|Kentucky\/.+|North_Dakota\/.+)|Pacific\/Honolulu|US\/.+)$/, 'US'],
  [/^Asia\/Riyadh$/, 'SA'], [/^Asia\/Dubai$/, 'AE'], [/^Asia\/Qatar$/, 'QA'], [/^Asia\/Kuwait$/, 'KW'], [/^Asia\/Bahrain$/, 'BH'], [/^Asia\/Muscat$/, 'OM'],
  [/^Europe\/(Rome|San_Marino|Vatican)$/, 'IT'],
  [/^(Europe\/Madrid|Atlantic\/Canary|Africa\/Ceuta)$/, 'ES'],
  [/^Asia\/(Shanghai|Chongqing|Harbin|Urumqi|Hong_Kong|Macau|Taipei)$/, 'CN'],
  [/^Asia\/Tokyo$/, 'JP'],
  [/^America\/(Sao_Paulo|Bahia|Fortaleza|Recife|Belem|Manaus|Cuiaba|Campo_Grande|Porto_Velho|Boa_Vista|Rio_Branco|Araguaina|Maceio|Santarem|Noronha|Eirunepe)$/, 'BR'],
  [/^(Europe\/Lisbon|Atlantic\/Madeira|Atlantic\/Azores)$/, 'PT'],
];
function country(): string {
  try {
    const z = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    return ZONES.find(([re]) => re.test(z))?.[1] ?? '';
  } catch {
    return '';
  }
}

// ---- Days ----

/** Days counted from 1970, without a time of day */
const day = (y: number, m: number, d: number) => Math.floor(Date.UTC(y, m - 1, d) / 86400000);
function today(at = new Date()) {
  return day(at.getFullYear(), at.getMonth() + 1, at.getDate());
}
/** 0 Sunday … 6 Saturday (1 Jan 1970 was a Thursday) */
const weekday = (d: number) => (((d + 4) % 7) + 7) % 7;
const firstIn = (a: number, b: number, ok: (d: number) => boolean) => {
  for (let d = a; d <= b; d++) if (ok(d)) return d;
  return a;
};
type Span = [number, number];

/** Main days of the festivals that move (month * 100 + day), from 2026 to 2032 */
const FIRST = 2026;
const MOVING: Record<string, number[]> = {
  EidFitr: [321, 310, 227, 215, 205, 125, 115],
  Easter: [405, 328, 416, 401, 421, 413, 328],
  Vishu: [415, 415, 414, 414, 415, 415, 414],
  Pooram: [426, 417, 504, 424, 512, 502, 421],
  EidAdha: [528, 517, 506, 425, 414, 403, 322],
  Onam: [826, 912, 901, 822, 909, 830, 916],
  Diwali: [1108, 1029, 1017, 1105, 1026, 1114, 1102],
  Holi: [304, 322, 311, 301, 320, 309, 327],
  Rakhi: [828, 817, 805, 823, 813, 802, 820],
  Ganesh: [914, 904, 823, 911, 901, 920, 908],
  Navaratri: [1020, 1009, 927, 1016, 1006, 1025, 1014],
  Lunar: [217, 206, 126, 213, 203, 123, 211],
  MidAutumn: [925, 915, 1003, 922, 912, 1001, 919],
};

/** First and last day of [f] in the year [y] (New Year starts in the December before) */
function span(f: Fest, y: number): Span | null {
  const main = (k: string): number | null => {
    const v = MOVING[k]?.[y - FIRST];
    return v === undefined ? null : day(y, Math.floor(v / 100), v % 100);
  };
  const near = (before: number, after: number, k = f.key): Span | null => {
    const m = main(k);
    return m === null ? null : [m - before, m + after];
  };
  const fixed = (m1: number, d1: number, m2: number, d2: number): Span => [day(y, m1, d1), day(y, m2, d2)];
  switch (f.key) {
    case 'NewYear': return [day(y - 1, 12, 30), day(y, 1, 2)];
    case 'Republic': return fixed(1, 25, 1, 26);
    case 'Valentine': return fixed(2, 13, 2, 14);
    case 'EidFitr': return near(1, 2);
    case 'Easter': return near(1, 1);
    case 'Vishu': return near(2, 1);
    case 'Pooram': return near(1, 1);
    case 'EidAdha': return near(1, 2);
    case 'Monsoon': return fixed(6, 1, 6, 7);
    case 'Independence': return fixed(8, 14, 8, 15);
    case 'Onam': return near(9, 2);
    case 'Diwali': return near(2, 1);
    case 'Halloween': return fixed(10, 29, 10, 31);
    case 'Piravi': return fixed(11, 1, 11, 2);
    case 'Christmas': return fixed(12, 15, 12, 26);
    case 'Pongal': return fixed(1, 13, 1, 16);
    case 'Holi': case 'Rakhi': return near(1, 1);
    case 'Ganesh': return near(1, 2);
    case 'Navaratri': return near(9, 1);
    case 'Karneval': case 'Carnevale': case 'Carnaval': case 'Entrudo': {
      const e = main('Easter');
      return e === null ? null : [e - 52, e - 47];
    }
    case 'Oktoberfest': {
      const a = firstIn(day(y, 9, 16), day(y, 9, 22), d => weekday(d) === 6);
      return [a, Math.max(day(y, 10, 3), firstIn(day(y, 10, 1), day(y, 10, 7), d => weekday(d) === 0))];
    }
    case 'UnityDe': return fixed(10, 3, 10, 3);
    case 'Martin': return fixed(11, 10, 11, 11);
    case 'Nikolaus': return fixed(12, 5, 12, 6);
    case 'Advent': return [firstIn(day(y, 11, 27), day(y, 12, 3), d => weekday(d) === 0), day(y, 12, 23)];
    case 'Epiphanie': case 'Reyes': return fixed(1, 5, 1, 6);
    case 'Musique': return fixed(6, 20, 6, 21);
    case 'Bastille': return fixed(7, 13, 7, 14);
    case 'Patrick': return fixed(3, 16, 3, 17);
    case 'Bonfire': return fixed(11, 4, 11, 5);
    case 'July4': return fixed(7, 3, 7, 4);
    case 'Thanksgiving': {
      const t = firstIn(day(y, 11, 22), day(y, 11, 28), d => weekday(d) === 4);
      return [t - 3, t + 1];
    }
    case 'Ramadan': {
      const e = main('EidFitr');
      return e === null ? null : [e - 30, e - 2];
    }
    case 'Saudi': return fixed(9, 22, 9, 23);
    case 'Uae': return fixed(12, 1, 12, 3);
    case 'Repubblica': return fixed(6, 1, 6, 2);
    case 'SanJuan': return fixed(6, 23, 6, 24);
    case 'Lunar': return near(1, 5);
    case 'MidAutumn': return near(1, 1);
    case 'Sakura': return fixed(3, 25, 4, 5);
    case 'Tanabata': return fixed(7, 6, 7, 7);
    case 'Junina': return fixed(6, 12, 6, 29);
    case 'Brazil': return fixed(9, 6, 9, 7);
    case 'Liberdade': return fixed(4, 24, 4, 25);
    case 'PortugalDay': return fixed(6, 9, 6, 10);
    case 'Santos': return fixed(6, 12, 6, 24);
  }
  return null;
}

type Listener = () => void;
const listeners = new Set<Listener>();
const changed = () => listeners.forEach(l => l());

export interface Trial {
  fest: Fest;
  endsAt: number;
}

export const Season = {
  /** For tests: the day it is */
  clock: () => new Date(),

  /** Now, or the next time [f] comes */
  next(f: Fest): Span | null {
    const at = this.clock();
    const now = today(at);
    for (let y = at.getFullYear(); y <= at.getFullYear() + 2; y++) {
      const s = span(f, y);
      if (s && s[1] >= now) return s;
    }
    return null;
  },

  isNow(f: Fest): boolean {
    const s = this.next(f);
    const t = today(this.clock());
    return !!s && t >= s[0] && t <= s[1];
  },

  /** The festival of today for [r], if there is one */
  now(r: Region): Fest | null {
    return festsOf(r).find(f => this.isNow(f)) ?? null;
  },

  /** Onam: which of the ten days from Atham it is */
  dayOf(f: Fest): number {
    const s = this.next(f);
    const t = today(this.clock());
    if (f.key !== 'Onam' || !s || t < s[0] || t > s[1]) return 10;
    return Math.min(10, Math.max(1, t - s[0] + 1));
  },

  /** The scene in seasons.json; Advent with as many candles as Sundays have passed */
  scene(f: Fest): string {
    if (f.key !== 'Advent') return f.id;
    const s = this.next(f);
    const t = today(this.clock());
    const n = s && t >= s[0] && t <= s[1] ? Math.min(4, Math.max(1, Math.floor((t - s[0]) / 7) + 1)) : 4;
    return f.id + n;
  },

  /** "30 Dec – 2 Jan 2027" */
  dates(f: Fest): string {
    const s = this.next(f);
    if (!s) return '';
    const otherYear = s[1] >= day(this.clock().getFullYear() + 1, 1, 1);
    const show = (d: number, year: boolean) => {
      const date = new Date(d * 86400000);
      try {
        return new Intl.DateTimeFormat(languageCode(), { day: 'numeric', month: 'short', year: year ? 'numeric' : undefined, timeZone: 'UTC' }).format(date);
      } catch {
        const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][date.getUTCMonth()];
        return `${date.getUTCDate()} ${m}${year ? ` ${date.getUTCFullYear()}` : ''}`;
      }
    };
    return s[0] === s[1] ? show(s[1], otherYear) : `${show(s[0], false)} – ${show(s[1], otherYear)}`;
  },

  // ---- Whose festivals ----

  /** True until someone chooses a region (or Off) in Settings → Seasonal themes */
  get auto(): boolean {
    return prefs.seasonRegion === 'auto';
  },

  /** In use: the chosen one, or the one of the country this TV is in */
  get region(): Region {
    return this.auto ? this.here : regionOf(prefs.seasonRegion);
  },

  choose(r: Region | null) {
    prefs.seasonRegion = r ? r.key : 'auto';
    changed();
  },

  /** Region an account's phone found (person → region), kept in the account on the server */
  fromPhone: null as null | [string, string],

  /** The region of this place */
  get here(): Region {
    let sys = false;
    try {
      sys = /^ml/i.test(Intl.DateTimeFormat().resolvedOptions().locale || '');
    } catch {
      sys = false;
    }
    const who = prefs.activeKey;
    const kerala = languageCode() === 'ml' || sys || prefs.audioLang === 'mal' ||
      (!!this.fromPhone && this.fromPhone[0] === who && this.fromPhone[1] === Regions.Kerala.key);
    return ofCountry(country(), kerala);
  },

  /** A TV in India asks the person's account what their phone found (Kerala or the rest of India) */
  async share(api: { sharedRegion(): Promise<string | null> }) {
    const who = prefs.activeKey;
    if (!who || country() !== 'IN') return;
    try {
      const r = await api.sharedRegion();
      if (prefs.activeKey === who) {
        this.fromPhone = [who, r ?? ''];
        changed();
      }
    } catch {
      // no note: decided by this TV alone
    }
  },

  /** The banner picture last seen on Home, to show previews on something familiar */
  picture: null as string | null,

  // ---- Trying one on Home for 20 seconds ----

  TRIAL_MS: 20000,
  trial: null as Trial | null,

  startTrial(f: Fest) {
    this.trial = { fest: f, endsAt: Date.now() + this.TRIAL_MS };
    changed();
  },

  endTrial() {
    if (!this.trial) return;
    this.trial = null;
    changed();
  },

  /** What Home wears at this moment */
  showing(): Fest | null {
    return this.trial?.fest ?? this.now(this.region);
  },

  subscribe(l: Listener): () => void {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
};

/** "Automatic · Kerala" */
export const regionText = () => (Season.auto ? tr('Automatic · {0}', tr(Season.region.title)) : tr(Season.region.title));
