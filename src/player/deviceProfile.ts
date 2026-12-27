/**
 * Jellyfin DeviceProfile for Fire TV with Vega OS: what its player can play directly.
 * PHOENIXA never asks the server to transcode, so this only describes the device honestly.
 */
const VIDEO = ['h264', 'hevc', 'h265', 'vp8', 'vp9', 'av1', 'mpeg2video', 'mpeg4'];
// TrueHD is listed so the server still hands the file over; the app then picks an audio track the TV can play.
const AUDIO = ['aac', 'mp3', 'mp2', 'opus', 'flac', 'vorbis', 'pcm_s16le', 'pcm_s24le', 'ac3', 'eac3', 'ac4', 'dts', 'dca', 'truehd', 'mlp'];

let cached: object | null = null;

/**
 * AV1 decoded by a chip (Android 2.5.2). Asked once at start; until the answer comes (or if the TV
 * can't say) it counts as yes, so nothing is skipped by mistake.
 */
let av1Chip = true;
export async function checkAv1(): Promise<void> {
  try {
    const { decodingInfo } = require('@amazon-devices/react-native-w3cmedia');
    const r = await decodingInfo({
      type: 'file',
      video: { contentType: 'video/mp4; codecs="av01.0.12M.10"', width: 3840, height: 2160, bitrate: 20000000, framerate: 24 },
    });
    av1Chip = !!r?.supported && r?.smooth !== false;
  } catch {
    av1Chip = true;
  }
}

/** True for a 4K AV1 video this TV would have to calculate, with too much to calculate */
export const heavyAv1 = (codec: string, width: number, height: number) =>
  codec.toLowerCase() === 'av1' && (width > 1920 || height > 1200) && !av1Chip;

// ---- Pictures larger than this TV plays (4K on a Full HD stick; Android 2.7.2) ----

const MIME: Record<string, string> = {
  h264: 'avc1.640033', avc: 'avc1.640033', hevc: 'hvc1.2.4.L153.B0', h265: 'hvc1.2.4.L153.B0', vp9: 'vp09.00.51.08', av1: 'av01.0.12M.08',
};
const SIZES: Array<[string, number, number]> = [['4K', 3840, 2160], ['1440p', 2560, 1440], ['1080p', 1920, 1080], ['720p', 1280, 720]];
/** codec → the largest size its decoder takes (index in SIZES; unknown = it takes all) */
const largest: Record<string, number> = {};

/** Asks the TV once, at start, which sizes each kind of video plays at */
export async function checkSizes(): Promise<void> {
  let decodingInfo: any;
  try {
    decodingInfo = require('@amazon-devices/react-native-w3cmedia').decodingInfo;
  } catch {
    return;
  }
  for (const codec of ['h264', 'hevc', 'vp9', 'av1']) {
    for (let i = 0; i < SIZES.length; i++) {
      try {
        const r = await decodingInfo({
          type: 'file',
          video: { contentType: `video/mp4; codecs="${MIME[codec]}"`, width: SIZES[i][1], height: SIZES[i][2], bitrate: 8000000, framerate: 24 },
        });
        if (r?.supported) {
          largest[codec] = i;
          break;
        }
      } catch {
        break; // the TV can't say: everything counts as playable
      }
    }
  }
}

const key = (codec: string) => (codec.toLowerCase() === 'avc' ? 'h264' : codec.toLowerCase() === 'h265' ? 'hevc' : codec.toLowerCase());
/** The decoder takes pictures of this size (true when it can't be told) */
function fits(codec: string, width: number, height: number): boolean {
  const i = largest[key(codec)];
  if (i === undefined) return true;
  return width <= SIZES[i][1] + 16 && height <= SIZES[i][2] + 16;
}

/** True when the picture is larger than this TV's decoder says it can play */
export const tooBig = (codec: string, width: number, height: number) =>
  !!MIME[key(codec)] && width > 0 && height > 0 && (width > 1280 || height > 720) && !fits(codec, width, height);

export const tooHeavy = (codec: string, width: number, height: number) => heavyAv1(codec, width, height) || tooBig(codec, width, height);

function sizeName(width: number, height: number) {
  if (width >= 7000 || height >= 4000) return '8K';
  if (width >= 3200 || height >= 1700) return '4K';
  if (width >= 2500 || height >= 1300) return '1440p';
  if (width >= 1800 || height >= 1000) return '1080p';
  return `${height}p`;
}

/** "This video is 4K and this TV plays up to 1080p." */
export function tooBigText(codec: string, width: number, height: number): string {
  const i = largest[key(codec)];
  const most = i === undefined ? null : SIZES[i][0];
  const name = sizeName(width, height);
  return !most || most === name ? `This ${name} video is too large for this TV.` : `This video is ${name} and this TV plays up to ${most}.`;
}

export function deviceProfile(): object {
  if (cached) return cached;
  const subs: object[] = [];
  ['srt', 'subrip', 'ass', 'ssa', 'vtt', 'webvtt', 'pgs', 'pgssub', 'dvdsub', 'dvbsub'].forEach(f => subs.push({ Format: f, Method: 'Embed' }));
  ['srt', 'subrip', 'vtt', 'webvtt', 'ass', 'ssa'].forEach(f => subs.push({ Format: f, Method: 'External' }));
  cached = {
    Name: 'PHOENIXA (Vega)',
    MaxStreamingBitrate: 200000000,
    MaxStaticBitrate: 200000000,
    MusicStreamingTranscodingBitrate: 320000,
    DirectPlayProfiles: [
      { Type: 'Video', Container: 'mp4,m4v,mkv,webm,mov,ts,mpegts,avi,3gp', VideoCodec: VIDEO.join(','), AudioCodec: AUDIO.join(',') },
      { Type: 'Audio', Container: 'mp3,aac,flac,m4a,ogg,opus,wav' },
    ],
    TranscodingProfiles: [],
    SubtitleProfiles: subs,
    ContainerProfiles: [],
    // HDR (same as Android 2.3.1): HDR10 / HDR10+ / HLG and Dolby Vision with an HDR10 / HLG / SDR base
    // play as they are (every Vega Fire TV decodes 10-bit HEVC; the TV switches into HDR by itself).
    // Dolby Vision only (profile 5) is left out: without a Dolby Vision decoder its colours come out wrong.
    CodecProfiles: [
      {
        Type: 'Video',
        Codec: 'hevc,h265',
        Conditions: [{
          Condition: 'EqualsAny',
          Property: 'VideoRangeType',
          Value: 'SDR|HDR10|HDR10Plus|HLG|DOVIWithHDR10|DOVIWithHDR10Plus|DOVIWithHLG|DOVIWithSDR|DOVIWithEL|DOVIWithELHDR10Plus',
          IsRequired: false,
        }],
      },
      {
        Type: 'Video',
        Codec: 'av1,vp9',
        Conditions: [{ Condition: 'EqualsAny', Property: 'VideoRangeType', Value: 'SDR|HDR10|HDR10Plus|HLG', IsRequired: false }],
      },
    ],
  };
  return cached;
}

/** Audio the Vega player can't play at all (DTS only works as passthrough to a soundbar/receiver) */
export const isUnplayableAudio = (codec: string) => ['truehd', 'mlp'].includes(codec.toLowerCase());
export const isDts = (codec: string) => {
  const c = codec.toLowerCase();
  return c === 'dts' || c === 'dca' || c.startsWith('dts');
};

/**
 * The audio track that will really play: the wanted one if this TV can play it, else the same
 * language in a playable format, else the first playable track (null = none playable).
 */
export function effectiveAudio(
  streams: Array<{ type: string; codec: string; index: number; language: string | null; isExternal: boolean }>,
  wanted: number | null,
  same: (a: string | null, b: string | null) => boolean,
): number | null {
  const audio = streams.filter(s => s.type === 'Audio' && !s.isExternal);
  const playable = audio.filter(s => !isUnplayableAudio(s.codec));
  const w = audio.find(s => s.index === wanted);
  if (w && playable.includes(w)) return w.index;
  const sameLang = w ? playable.find(s => same(s.language, w.language)) : undefined;
  return (sameLang ?? playable.find(s => !isDts(s.codec)) ?? playable[0])?.index ?? null;
}
