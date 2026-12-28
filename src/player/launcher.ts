import { api } from '../data/jellyfin';
import { Item, PlaySelection } from '../data/models';
import { WatchPosition } from '../data/watchPosition';
import { nav } from '../nav/navigator';
import { SyncPlay, sameId } from '../syncplay/syncplay';

/** Last selection chosen on a details page, handed to the player (Android passes it in the Intent). */
export let pendingSelection: PlaySelection | null = null;
/** A phone's Play on TV with its own version, audio and subtitles */
export function setPendingSelection(sel: PlaySelection | null) {
  pendingSelection = sel;
}

/** Plays a movie/episode directly; for a series or season it finds the next episode to watch. */
/** A Play press is being worked out (finding the episode): a second press meanwhile does nothing */
let starting = false;

export async function play(item: Item, fromStart = false, sel: PlaySelection | null = null, onError?: (msg: string) => void) {
  // Never two players: ignore Play while one is starting or already on screen
  if (starting || nav.current.kind === 'Player') return;
  starting = true;
  try {
    await startPlay(item, fromStart, sel, onError);
  } finally {
    starting = false;
  }
}

async function startPlay(item: Item, fromStart: boolean, sel: PlaySelection | null, onError?: (msg: string) => void) {
  // In a watch party, Play starts it for everyone in the group
  if (SyncPlay.inGroup) {
    // The title the group is already watching: just go back to it, in sync
    if (sameId(item.id, SyncPlay.currentItemId)) {
      const r = SyncPlay.rejoinPosition();
      if (r) {
        nav.push({ kind: 'Player', itemId: r.itemId, startTicks: r.startTicks, sync: true });
        return;
      }
    }
    SyncPlay.playForEveryone(item, fromStart);
    return;
  }
  try {
    let target: Item | null;
    if (item.type === 'Series') {
      // An episode left half-way that couldn't be sent to the server yet comes first
      const unsent = WatchPosition.unsentEpisode(item.id);
      target = unsent ? await api.item(unsent).catch(() => null) : null;
      if (!target) target = await api.nextUpForSeries(item.id);
      if (!target) {
        const eps = await api.episodes(item.id);
        target = eps.find(e => !e.played) ?? eps[0] ?? null;
      }
    } else if (item.type === 'Season') {
      const eps = await api.episodes(item.seriesId ?? '', item.id);
      target = eps.find(e => !e.played) ?? eps[0] ?? null;
    } else {
      target = item;
    }
    if (!target) {
      onError?.('Nothing to play');
      return;
    }
    pendingSelection = target.id === item.id ? sel : null;
    // What this TV remembers comes first: the page may still show the position from before
    const kept = WatchPosition.resumeMs(target.id);
    const startTicks = fromStart ? 0 : kept !== null ? kept * 10000 : target.played ? 0 : target.playbackPositionTicks;
    // One thing plays at a time: a channel still on ends
    if (nav.current.kind === 'LivePlayer') nav.back();
    nav.push({ kind: 'Player', itemId: target.id, startTicks });
  } catch (e: any) {
    onError?.(e?.message ?? 'Playback failed');
  }
}
