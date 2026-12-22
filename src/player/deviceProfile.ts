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
export const tooHeavy = (codec: string, width: number, height: number) =>
  codec.toLowerCase() === 'av1' && (width > 1920 || height > 1200) && !av1Chip;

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
