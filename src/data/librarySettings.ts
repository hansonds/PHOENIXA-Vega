/*
 * All of one library's settings while they're being changed (Android PHOENIXA 2.5.0,
 * data/LibrarySettings.kt; the same ones as Jellyfin's own library page). [options] is the server's
 * LibraryOptions object: whatever this app doesn't know stays in it untouched. [available] is what
 * the server offers for this kind of library. [known]: the setting names this server version has
 * (null = unknown, show everything).
 */

/** One downloader / reader / saver the server offers for a library, and whether it's switched on */
export interface LibProvider { name: string; on: boolean }

const items = (v: any): any[] => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : []);
const texts = (v: any): string[] => (Array.isArray(v) ? v.map(x => String(x ?? '')) : []);
const named = (v: any): Array<[string, boolean]> => items(v).map(o => [String(o.Name ?? ''), !!o.DefaultEnabled]);

export function ordered(names: string[], order: string[]): string[] {
  const at = (n: string) => {
    const i = order.indexOf(n);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  return [...names].sort((a, b) => at(a) - at(b));
}

export function moved(names: string[], name: string, by: number): string[] {
  const from = names.indexOf(name);
  const to = from + by;
  if (from < 0 || to < 0 || to >= names.length) return names;
  const l = [...names];
  l.splice(to, 0, l.splice(from, 1)[0]);
  return l;
}

export class LibraryForm {
  readonly options: any;
  readonly available: any;
  private readonly known: Set<string> | null;
  private readonly original: string;
  /** Called after every change, so the page draws it */
  onChange: () => void = () => {};

  constructor(options: any, available: any, known: Set<string> | null) {
    this.options = options;
    this.available = available ?? {};
    this.known = known;
    this.fillIn();
    this.original = JSON.stringify(this.options);
  }

  get dirty(): boolean {
    return JSON.stringify(this.options) !== this.original;
  }
  has(key: string) {
    return this.known === null || this.known.has(key);
  }

  bool(k: string): boolean {
    return !!this.options[k];
  }
  int(k: string): number {
    const n = Number(this.options[k]);
    return isFinite(n) ? Math.trunc(n) : 0;
  }
  str(k: string): string {
    const v = this.options[k];
    return v === null || v === undefined ? '' : String(v);
  }
  list(k: string): string[] {
    return texts(this.options[k]);
  }
  set(k: string, v: any) {
    this.options[k] = Array.isArray(v) ? [...v] : v;
    this.onChange();
  }

  // ---- lists where the server keeps the names that are switched off (subtitles, lyrics, segments)

  offered(key: string): string[] {
    return named(this.available[key]).map(x => x[0]);
  }
  providers(key: string, disabledKey: string, orderKey: string): LibProvider[] {
    const off = this.list(disabledKey);
    return ordered(this.offered(key), this.list(orderKey)).map(n => ({ name: n, on: !off.includes(n) }));
  }
  toggle(name: string, disabledKey: string) {
    const off = this.list(disabledKey);
    this.set(disabledKey, off.includes(name) ? off.filter(x => x !== name) : [...off, name]);
  }
  move(names: string[], name: string, by: number, orderKey: string) {
    this.set(orderKey, moved(names, name, by));
  }
  savers(): LibProvider[] {
    const on = this.list('MetadataSavers');
    return this.offered('MetadataSavers').map(n => ({ name: n, on: on.includes(n) }));
  }
  toggleSaver(name: string) {
    const on = this.list('MetadataSavers');
    this.set('MetadataSavers', on.includes(name) ? on.filter(x => x !== name) : [...on, name]);
  }
  readers(): string[] {
    return ordered(this.offered('MetadataReaders'), this.list('LocalMetadataReaderOrder'));
  }

  // ---- per kind of title (movies; or shows, seasons, episodes): where details and pictures come from

  get types(): string[] {
    return items(this.available.TypeOptions).map(t => String(t.Type ?? ''));
  }
  typeProviders(type: string, key: string, orderKey: string): LibProvider[] {
    const e = this.entry(type);
    if (!e) return [];
    const on = texts(e[key]);
    return ordered(named(this.offer(type)[key]).map(x => x[0]), texts(e[orderKey])).map(n => ({ name: n, on: on.includes(n) }));
  }
  toggleType(type: string, key: string, name: string) {
    const e = this.entry(type);
    if (!e) return;
    const on = texts(e[key]);
    e[key] = on.includes(name) ? on.filter(x => x !== name) : [...on, name];
    this.onChange();
  }
  moveType(type: string, orderKey: string, names: string[], name: string, by: number) {
    const e = this.entry(type);
    if (!e) return;
    e[orderKey] = moved(names, name, by);
    this.onChange();
  }
  pictureKinds(type: string): string[] {
    return texts(this.offer(type).SupportedImageTypes);
  }
  /** How many pictures of a kind to download, and the smallest width */
  picture(type: string, kind: string): [number, number] {
    const o = items(this.entry(type)?.ImageOptions).find(x => x.Type === kind) ??
      items(this.offer(type).DefaultImageOptions).find(x => x.Type === kind);
    return o ? [Number(o.Limit) || 0, Number(o.MinWidth) || 0] : [kind === 'Primary' ? 1 : 0, 0];
  }
  setPicture(type: string, kind: string, limit: number, minWidth: number) {
    const e = this.entry(type);
    if (!e) return;
    const kinds = this.pictureKinds(type);
    const kept = items(e.ImageOptions).filter(x => !kinds.includes(x.Type));
    const all = kinds.map(k => {
      const [l, w] = k === kind ? [limit, minWidth] : this.picture(type, k);
      return { Type: k, Limit: l, MinWidth: w };
    });
    e.ImageOptions = [...kept, ...all];
    this.onChange();
  }

  private entry(type: string): any | undefined {
    return items(this.options.TypeOptions).find(t => String(t.Type ?? '').toLowerCase() === type.toLowerCase());
  }
  private offer(type: string): any {
    return items(this.available.TypeOptions).find(t => t.Type === type) ?? {};
  }

  /** What the server uses when nothing was chosen yet, written out, so switching one thing never switches off the rest */
  private fillIn() {
    if (!Array.isArray(this.options.TypeOptions)) this.options.TypeOptions = [];
    if (!Array.isArray(this.options.MetadataSavers)) this.options.MetadataSavers = named(this.available.MetadataSavers).filter(x => x[1]).map(x => x[0]);
    items(this.available.TypeOptions).forEach(t => {
      const type = String(t.Type ?? '');
      let e = this.entry(type);
      if (!e) {
        e = { Type: type };
        this.options.TypeOptions.push(e);
      }
      ([['MetadataFetchers', 'MetadataFetcherOrder'], ['ImageFetchers', 'ImageFetcherOrder'], ['SimilarItemProviders', 'SimilarItemProviderOrder']] as const)
        .forEach(([key, orderKey]) => {
          const off = named(t[key]);
          if (!off.length) return;
          if (!Array.isArray(e[key])) e[key] = off.filter(x => x[1]).map(x => x[0]);
          if (!Array.isArray(e[orderKey])) e[orderKey] = off.map(x => x[0]);
        });
    });
  }

  /** A new library starts with the same settings as in Jellyfin's own "Add library" */
  static startNew(from: any | null): any {
    const o: any = {
      Enabled: true, EnablePhotos: true, EnableRealtimeMonitor: true, EnableLUFSScan: true,
      EnableInternetProviders: true, SeasonZeroDisplayName: 'Specials', AllowEmbeddedSubtitles: 'AllowAll',
      RequirePerfectSubtitleMatch: true, PreferredMetadataLanguage: '', MetadataCountryCode: '',
      AutomaticRefreshIntervalDays: 0, CustomTagDelimiters: ['/', '|', ';', '\\'],
    };
    [
      'SaveLocalMetadata', 'EnableAutomaticSeriesGrouping', 'EnableEmbeddedTitles', 'EnableEmbeddedExtrasTitles', 'EnableEmbeddedEpisodeInfos',
      'EnableTrickplayImageExtraction', 'ExtractTrickplayImagesDuringLibraryScan', 'SaveTrickplayWithMedia',
      'EnableChapterImageExtraction', 'ExtractChapterImagesDuringLibraryScan', 'SkipSubtitlesIfAudioTrackMatches',
      'SkipSubtitlesIfEmbeddedSubtitlesPresent', 'SaveSubtitlesWithMedia', 'SaveLyricsWithMedia', 'AutomaticallyAddToCollection',
      'PreferNonstandardArtistsTag', 'UseCustomTagDelimiters',
    ].forEach(k => (o[k] = false));
    [
      'PathInfos', 'DisabledLocalMetadataReaders', 'DisabledSubtitleFetchers', 'SubtitleFetcherOrder', 'DisabledMediaSegmentProviders',
      'MediaSegmentProviderOrder', 'DisabledLyricFetchers', 'LyricFetcherOrder', 'SubtitleDownloadLanguages', 'DelimiterWhitelist', 'TypeOptions',
    ].forEach(k => (o[k] = []));
    // Changing the kind of library keeps the general choices already made
    if (from) {
      ['Enabled', 'EnableRealtimeMonitor', 'PreferredMetadataLanguage', 'MetadataCountryCode', 'AutomaticRefreshIntervalDays'].forEach(k => {
        if (from[k] !== null && from[k] !== undefined) o[k] = from[k];
      });
    }
    return o;
  }
}
