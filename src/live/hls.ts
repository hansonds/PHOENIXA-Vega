import { MediaSource } from '@amazon-devices/react-native-w3cmedia';

/**
 * A small HLS player for live channels, on Vega's own MediaSource (its media stack plays MPEG-TS and fMP4 pieces, and
 * MPEG-2 pictures too). It reads the playlist, takes the newest pieces and keeps adding them; the TV's player does the
 * rest. Encrypted channels can't be played here (they need the broadcaster's own app).
 */
export class NotHls extends Error {
  /** Where the stream really is (after redirects) */
  url = '';
}
export class HlsTrouble extends Error {
  constructor(message: string, public code = 0) {
    super(message);
  }
}

interface Variant { uri: string; bandwidth: number; codecs: string | null; height: number }
interface Segment { uri: string; seq: number; dur: number; disc: boolean }
interface MediaList { target: number; segments: Segment[]; ended: boolean; map: string | null; encrypted: boolean }

const resolve = (base: string, rel: string) => {
  if (/^[a-z]+:\/\//i.test(rel)) return rel;
  const origin = /^([a-z]+:\/\/[^/]+)/i.exec(base)?.[1] ?? '';
  if (rel.startsWith('//')) return (/^([a-z]+:)/i.exec(base)?.[1] ?? 'https:') + rel;
  if (rel.startsWith('/')) return origin + rel;
  const dir = base.split('?')[0];
  return dir.slice(0, dir.lastIndexOf('/') + 1) + rel;
};

const attr = (line: string, key: string): string | null => {
  const m = new RegExp(`(?:^|[,:])${key}=("([^"]*)"|[^,]*)`, 'i').exec(line);
  return m ? (m[2] ?? m[1]) : null;
};

function get(url: string, headers: Record<string, string>, binary: boolean, timeoutMs = 20000): Promise<{ status: number; body: any; url: string }> {
  return new Promise((ok, fail) => {
    const x = new XMLHttpRequest();
    x.open('GET', url);
    if (binary) x.responseType = 'arraybuffer';
    x.timeout = timeoutMs;
    Object.entries(headers).forEach(([k, v]) => {
      try {
        x.setRequestHeader(k, v);
      } catch {
        // a header this TV doesn't allow
      }
    });
    x.onload = () => ok({ status: x.status, body: binary ? x.response : x.responseText, url: (x as any).responseURL || url });
    x.onerror = () => fail(new HlsTrouble('network'));
    x.ontimeout = () => fail(new HlsTrouble('timeout'));
    x.send();
  });
}

function parseMedia(text: string, base: string): MediaList {
  let seq = 0;
  let target = 6;
  let dur = 0;
  let map: string | null = null;
  let encrypted = false;
  let disc = false;
  const segments: Segment[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim();
    if (!l) continue;
    if (l.startsWith('#EXT-X-MEDIA-SEQUENCE:')) seq = parseInt(l.slice(22), 10) || 0;
    else if (l.startsWith('#EXT-X-TARGETDURATION:')) target = parseFloat(l.slice(22)) || 6;
    else if (l.startsWith('#EXTINF:')) dur = parseFloat(l.slice(8)) || target;
    else if (l.startsWith('#EXT-X-MAP:')) {
      const u = attr(l.slice(11), 'URI');
      if (u) map = resolve(base, u);
    } else if (l.startsWith('#EXT-X-KEY:')) {
      const m = (attr(l.slice(11), 'METHOD') ?? 'NONE').toUpperCase();
      if (m !== 'NONE') encrypted = true;
    } else if (l.startsWith('#EXT-X-DISCONTINUITY') && !l.startsWith('#EXT-X-DISCONTINUITY-')) disc = true;
    else if (!l.startsWith('#')) {
      segments.push({ uri: resolve(base, l), seq: seq++, dur, disc });
      disc = false;
    }
  }
  return { target, segments, ended: /#EXT-X-ENDLIST/.test(text), map, encrypted };
}

/**
 * The channel's first answer: an HLS list as text, or NotHls as soon as it shows it's a plain stream.
 * (Such a stream has no end, so it must not be waited for: the request is stopped after its first bytes.)
 */
function firstAnswer(url: string, headers: Record<string, string>): Promise<{ status: number; url: string; body: string }> {
  return new Promise((ok, fail) => {
    const x = new XMLHttpRequest();
    let done = false;
    const plain = () => {
      if (done) return;
      done = true;
      const e = new NotHls('not hls');
      e.url = x.responseURL || url;
      x.abort();
      fail(e);
    };
    const look = () => {
      if (done || x.status >= 400) return;
      const type = (x.getResponseHeader('content-type') ?? '').toLowerCase();
      if (!/\.m3u8?(\?|$)/i.test(url) && /^(video|audio)\//.test(type) && !type.includes('mpegurl')) return plain();
      if (parseInt(x.getResponseHeader('content-length') ?? '0', 10) > 5000000) return plain();
      if (x.readyState < 3) return;
      let head = '';
      try {
        head = (x.responseText ?? '').slice(0, 200).trimStart();
      } catch {
        return plain(); // (not text at all)
      }
      if (head.length >= 7 && !head.startsWith('#EXTM3U')) plain();
    };
    x.open('GET', url);
    x.timeout = 20000;
    Object.keys(headers).forEach(k => {
      try {
        x.setRequestHeader(k, headers[k]);
      } catch {
        // a header this TV doesn't allow
      }
    });
    x.onreadystatechange = () => {
      if (x.readyState >= 2) look();
    };
    x.onprogress = look; // (with it, the text comes bit by bit)
    x.onload = () => {
      if (done) return;
      done = true;
      ok({ status: x.status, url: x.responseURL || url, body: x.responseText ?? '' });
    };
    x.onerror = () => {
      if (!done) fail(new HlsTrouble('network'));
      done = true;
    };
    x.ontimeout = () => {
      if (!done) fail(new HlsTrouble('timeout'));
      done = true;
    };
    x.send();
  });
}

export interface HlsInfo { bandwidth: number; height: number; codecs: string | null; container: string }

export class HlsSession {
  private stopped = false;
  private ms: any = null;
  private sb: any = null;
  private lastSeq = -1;
  private queue: Segment[] = [];
  private mediaUrl = '';
  private timer: ReturnType<typeof setTimeout> | null = null;
  private appending = false;
  private failures = 0;
  private placed = false;
  info: HlsInfo = { bandwidth: 0, height: 0, codecs: null, container: '' };
  /** Bytes per second the last pieces came at */
  speed = 0;

  constructor(
    private video: any,
    private url: string,
    private headers: Record<string, string>,
    private onFail: (e: HlsTrouble) => void,
  ) {}

  /** Throws NotHls when the link is a plain stream (the player then opens it as it is) */
  async start(): Promise<void> {
    const first = await firstAnswer(this.url, this.headers);
    if (first.status >= 400) throw new HlsTrouble(`HTTP ${first.status}`, first.status);
    const text: string = first.body ?? '';
    if (!text.trimStart().startsWith('#EXTM3U')) throw new NotHls('not hls');
    let base = first.url;
    let media = text;
    if (/#EXT-X-STREAM-INF/i.test(text)) {
      const vs: Variant[] = [];
      const lines = text.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i].trim();
        if (!l.startsWith('#EXT-X-STREAM-INF:')) continue;
        let j = i + 1;
        while (j < lines.length && (!lines[j].trim() || lines[j].trim().startsWith('#'))) j++;
        if (j >= lines.length) break;
        const a = l.slice(18);
        const res = attr(a, 'RESOLUTION');
        vs.push({ uri: resolve(base, lines[j].trim()), bandwidth: parseInt(attr(a, 'BANDWIDTH') ?? '0', 10) || 0, codecs: attr(a, 'CODECS'), height: res ? parseInt(res.split('x')[1], 10) || 0 : 0 });
      }
      if (!vs.length) throw new HlsTrouble('empty');
      // The best that fits a Full HD TV and a home connection; else the lightest
      const fit = vs.filter(v => v.bandwidth <= 12000000 && (v.height === 0 || v.height <= 1080)).sort((p, q) => q.bandwidth - p.bandwidth);
      const v = fit[0] ?? [...vs].sort((p, q) => p.bandwidth - q.bandwidth)[0];
      this.info = { bandwidth: v.bandwidth, height: v.height, codecs: v.codecs, container: '' };
      const r = await get(v.uri, this.headers, false);
      if (r.status >= 400) throw new HlsTrouble(`HTTP ${r.status}`, r.status);
      media = r.body ?? '';
      base = r.url;
    }
    this.mediaUrl = base;
    const list = parseMedia(media, base);
    if (list.encrypted) throw new HlsTrouble('encrypted', 6000);
    if (!list.segments.length) throw new HlsTrouble('empty');
    const mp4 = !!list.map || /\.(m4s|mp4|cmfv|fmp4)(\?|$)/i.test(list.segments[0].uri);
    const container = mp4 ? 'video/mp4' : 'video/mp2t';
    this.info.container = mp4 ? 'fMP4' : 'MPEG-TS';
    const codecs = this.info.codecs ?? (mp4 ? 'avc1.64001f,mp4a.40.2' : 'avc1.64001f,mp4a.40.2');
    let mime = `${container}; codecs="${codecs}"`;
    if (!MediaSource.isTypeSupported(mime)) {
      // (MPEG-2 or a codec list the TV checks strictly: the container alone)
      mime = container;
      if (!MediaSource.isTypeSupported(mime, true)) throw new HlsTrouble('unsupported', 4000);
    }

    // The TV's MediaSource
    const ms: any = new MediaSource();
    this.ms = ms;
    await new Promise<void>((ok, fail) => {
      const t = setTimeout(() => fail(new HlsTrouble('mediasource')), 10000);
      ms.addEventListener('sourceopen', () => {
        clearTimeout(t);
        ok();
      });
      this.video.srcObject = ms;
    });
    if (this.stopped) return;
    this.sb = ms.addSourceBuffer(mime);
    if (!list.ended) {
      try {
        ms.duration = Infinity;
      } catch {
        // fine
      }
    }
    if (list.map) {
      const init = await get(list.map, this.headers, true);
      if (init.status >= 400) throw new HlsTrouble(`HTTP ${init.status}`, init.status);
      await this.append(init.body);
    }
    // Live: from the newest pieces (three back, so it doesn't run dry at once)
    const startAt = list.ended ? 0 : Math.max(0, list.segments.length - 3);
    this.queue = list.segments.slice(startAt);
    this.lastSeq = list.segments[list.segments.length - 1].seq;
    this.pump();
    if (!list.ended) this.later(Math.max(1, list.target / 2));
  }

  private append(data: ArrayBuffer): Promise<void> {
    return new Promise((ok, fail) => {
      const sb = this.sb;
      if (!sb || this.stopped) return ok();
      const done = () => {
        sb.removeEventListener('updateend', done);
        sb.removeEventListener('error', bad);
        ok();
      };
      const bad = () => {
        sb.removeEventListener('updateend', done);
        sb.removeEventListener('error', bad);
        fail(new HlsTrouble('append', 4000));
      };
      sb.addEventListener('updateend', done);
      sb.addEventListener('error', bad);
      try {
        sb.appendBuffer(data);
      } catch (e: any) {
        sb.removeEventListener('updateend', done);
        sb.removeEventListener('error', bad);
        // Full: let go of what was played, then the caller tries again
        fail(new HlsTrouble(e?.name === 'QuotaExceededError' ? 'full' : 'append', e?.name === 'QuotaExceededError' ? 1 : 4000));
      }
    });
  }

  private async pump() {
    if (this.appending || this.stopped) return;
    this.appending = true;
    try {
      while (this.queue.length && !this.stopped) {
        const s = this.queue[0];
        let got: any = null;
        for (let tries = 0; tries < 3 && !got && !this.stopped; tries++) {
          try {
            const t0 = Date.now();
            const r = await get(s.uri, this.headers, true, 30000);
            if (r.status >= 400) {
              if (r.status === 404 || r.status === 410) break; // gone from the server: the next one
              throw new HlsTrouble(`HTTP ${r.status}`, r.status);
            }
            got = r.body;
            const ms = Math.max(1, Date.now() - t0);
            const bytes = (got as ArrayBuffer)?.byteLength ?? 0;
            this.speed = this.speed ? this.speed * 0.6 + (bytes / ms) * 1000 * 0.4 : (bytes / ms) * 1000;
          } catch {
            await new Promise<void>(r => setTimeout(() => r(), 800 * (tries + 1)));
          }
        }
        this.queue.shift();
        if (!got || this.stopped) continue;
        await this.prune();
        try {
          await this.append(got);
        } catch (e: any) {
          if (e instanceof HlsTrouble && e.code === 1) {
            await this.prune(true);
            try {
              await this.append(got);
            } catch {
              // skip this piece
            }
          } else throw e;
        }
        this.failures = 0;
        this.place();
      }
    } catch (e: any) {
      if (!this.stopped) this.onFail(e instanceof HlsTrouble ? e : new HlsTrouble(String(e?.message ?? e)));
    } finally {
      this.appending = false;
    }
  }

  /** The first pictures are where the stream's own clock is: the player goes there */
  private place() {
    if (this.placed) return;
    try {
      const b = this.sb?.buffered;
      if (b && b.length > 0) {
        const start = b.start(0);
        if (Math.abs((this.video.currentTime ?? 0) - start) > 1) this.video.currentTime = start + 0.1;
        this.placed = true;
      }
    } catch {
      // later
    }
  }

  /** A gap in what came (a piece was lost): over it */
  skipGap() {
    try {
      const b = this.sb?.buffered;
      const t = this.video.currentTime ?? 0;
      if (!b) return false;
      for (let i = 0; i < b.length; i++) {
        if (b.start(i) > t + 0.05 && b.start(i) - t < 12) {
          this.video.currentTime = b.start(i) + 0.05;
          return true;
        }
      }
    } catch {
      // nothing to skip
    }
    return false;
  }

  /** Seconds ready ahead of the picture */
  ahead(): number {
    try {
      const b = this.sb?.buffered;
      const t = this.video.currentTime ?? 0;
      for (let i = 0; b && i < b.length; i++) if (t >= b.start(i) - 0.2 && t <= b.end(i)) return b.end(i) - t;
    } catch {
      // none
    }
    return 0;
  }

  /** Keeps half a minute behind the picture, no more (a TV stick's memory is small) */
  private async prune(hard = false) {
    try {
      const b = this.sb?.buffered;
      if (!b || !b.length) return;
      const t = this.video.currentTime ?? 0;
      const keep = hard ? 4 : 30;
      if (t - b.start(0) > keep + 10) {
        await new Promise<void>(ok => {
          const sb = this.sb;
          const done = () => {
            sb.removeEventListener('updateend', done);
            ok();
          };
          sb.addEventListener('updateend', done);
          try {
            sb.remove(b.start(0), t - keep);
          } catch {
            sb.removeEventListener('updateend', done);
            ok();
          }
        });
      }
    } catch {
      // fine
    }
  }

  private later(s: number) {
    if (this.stopped) return;
    this.timer = setTimeout(() => this.reload(), s * 1000);
  }

  private async reload() {
    if (this.stopped) return;
    try {
      const r = await get(this.mediaUrl, this.headers, false);
      if (r.status >= 400) throw new HlsTrouble(`HTTP ${r.status}`, r.status);
      const list = parseMedia(r.body ?? '', r.url);
      const fresh = list.segments.filter(s => s.seq > this.lastSeq);
      // Fallen too far behind (the TV slept, or the line was down): from the newest again
      if (fresh.length > 8) fresh.splice(0, fresh.length - 3);
      if (fresh.length) {
        this.lastSeq = fresh[fresh.length - 1].seq;
        this.queue.push(...fresh);
        this.pump();
      }
      this.failures = 0;
      if (list.ended) return;
      this.later(Math.max(1, fresh.length ? list.target / 2 : list.target / 3));
    } catch (e: any) {
      this.failures++;
      if (this.failures >= 6) this.onFail(e instanceof HlsTrouble ? e : new HlsTrouble('network'));
      else this.later(Math.min(8, 1.5 * this.failures));
    }
  }

  stop() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.queue = [];
    try {
      if (this.ms?.readyState === 'open') this.ms.endOfStream();
    } catch {
      // closing anyway
    }
    this.sb = null;
    this.ms = null;
  }
}
