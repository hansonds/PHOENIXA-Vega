<div align="center">

<img src="docs/logo.png" alt="PHOENIXA" width="200" />

# PHOENIXA for Vega OS

**A cinematic Jellyfin client for the new Amazon Fire TV devices that run Vega OS.**

The same look and remote controls as [PHOENIXA for Android TV / Fire TV](https://github.com/hansonds/PHOENIXA), rebuilt with React Native for Vega.

</div>

---

## ✦ What it is

PHOENIXA is a native TV app for your Jellyfin server, with its own elegant dark theme. Every screen is designed around the remote, so you always know where the highlight is and how to get back. Videos play the original file directly (no server transcoding).

## ✨ Features

- **Sign in** with your server address and username/password, or **Quick Connect** (no typing on the remote).
- **Profiles**: sign in several people on one TV. PHOENIXA asks **"Who's watching?"** when it starts (with one profile it opens straight to Home). Switch any time from **Profile → Settings**, add or remove people under **Manage profiles**.
- **Top bar** that never moves: **Home · Library · Search · Add · Profile**, with the clock on the right. **Library** shows every library and Favorites on one page.
- **Outfit font** everywhere, like Android PHOENIXA 2.3 (Malayalam and other alphabets use the TV's own font). Outfit is under the SIL Open Font License (assets/fonts/OFL.txt).
- **Liquid-glass highlight** (Android 2.4.3 look): the highlighted card lifts ×1.10 with a small overshoot, with an outer glow, glass body, top shine, bright rim and a light that sweeps across once.
- **Home**: featured carousel with title logos and badges (the text sits on a dark glass panel so it stays readable on bright pictures), Continue Watching, Next Up, Recently Added for each library, My Favorites. Grey placeholder cards while pages load.
- **Library grids** (Recently Added, A–Z, Top Rated, Release Year, Random), **Favorites** with filters, **Search**. Right at the end of a row continues on the next row.
- **Details**: logo, info, genres, tagline, "Ends at", Version / Audio / Subtitles pickers, seasons and episodes, Cast & Crew, actor pages with biography, More Like This, Watched and Favourite.
- **Extras**: trailers, behind the scenes, deleted scenes and featurettes stored with the title play right on its page.
- **Find subtitles online** from a title's Subtitles picker or the player's Subtitles menu: pick Malayalam, English or another language, choose a result, and it's added and switched on (needs the OpenSubtitles plugin on the server and subtitle permission for the user).
- **Watch together (SyncPlay)**: start or join a watch party from a title page, the Home top bar or the player. Everyone in the group watches the same title at the same moment; pause, play, seek and next episode happen for the whole group. Uses Jellyfin's own SyncPlay, so people on the Jellyfin web page or the official apps can join too.
- **Messages from the server owner** (Torvia → Push notifications → Send a message) appear as a banner at the top of the screen, even while a movie is playing.
- **Player**: plays the original file straight from your server (no transcoding), audio and subtitle tracks with real language names. Your language choice is **remembered per series**: pick Malayalam audio with English subtitles once, and every episode of that show starts the same way. Speed, screen size, synopsis and cast, seek bar with hold-to-scrub, ±10 s, auto-play next episode (specials are skipped), watch progress synced to your server.
- **Quick options**: press **Menu** in the player for subtitles, audio, speed, screen size, next episode, Watch together and info.
- **Search & Add** for servers with the [Torvia](https://github.com/hansonds/Torvia-Jellyfin) plugin: search, filter releases, add to TorBox, My adds. An add is sent only once (never twice by a retry or a double press).
- **Voice search inside PHOENIXA**: while PHOENIXA is open, "Alexa, search for …" (or "play …") opens PHOENIXA's own Search with those words (through Fire TV's Content Launcher). The **Voice** button on Search opens the keyboard ready for its voice input (Vega gives apps speech-to-text only through the keyboard), and a remote search / voice key opens Search from anywhere, also from the player (the video pauses behind it).
- **Fresh watched ticks everywhere** after watching: Home rows, favourites, library posters and series episodes; a library also shows titles added while you were away.
- **Title page**: quality chips with the spoken languages (4K · HDR10 · Atmos · Malayalam · Tamil). **Story and biography on dark glass cards**: a long one opens right there with OK (▲ ▼ scroll, OK folds it); an opened biography folds the photo and numbers away to get the whole height. **Actor page**: compact top (photo beside name and dates) and Movies / Shows / Years numbers.
- **Settings**: server admins see the Torvia plugin card (what it adds with a QR code to get it, or that it's active).
- **Screensaver while paused**: after a minute paused, library pictures fade one into the next every 5 seconds with the title's logo and the PHOENIXA logo; any button returns to the paused video.
- **Clean track names**: audio / subtitle names that are website ads ("www.…", "t.me/…") are hidden; the language, codec and channels show instead.
- **Dashboard for server admins** (Settings → Dashboard, same as Android 2.5.0): a side menu with an overview, who's watching, users and their rights, libraries with every library setting, playback and transcoding, devices, activity, scheduled tasks, plugins (catalogue, updates, repositories), server settings, networking, API keys, logs, backups, Quick Connect, and every Torvia setting (sync, TorBox key, playback, Search & Add, notifications, messages, updates).
- **The place you stopped at is always kept** (Android 2.5.1): saved on the TV every few seconds and checked with the server after playback; what couldn't be sent goes out later. Titles of unknown length (new TorBox titles) aren't marked watched by mistake.
- **Match frame rate** (Settings, on by default): the TV switches to the film's own rate while it plays. A 4K AV1 version this TV can't decode by chip is skipped when there's another version.
- **Two subtitles at once, and how they look** (Android 2.6.0): Subtitles → Second subtitle, and Appearance (move and resize with the arrows, colour, together or apart). A second language for every video can be set in Settings. Subtitles are drawn by PHOENIXA itself, the same size and place in every film.
- **Tags from the file's name** (2.5.9): quality and languages on a title page come from the file's name until the server has looked inside the file (TorBox titles).
- **New titles appear by themselves** (2.6.0): while Home or a library is open, PHOENIXA checks every minute for added or removed titles.
- **Recently Added shows new episodes as their series** (2.5.6), with the episode on the second line.
- **Jellyfin 10.9+ addresses**, with older servers still working (2.5.5); own password change asks for the current one; Watch together works with newer servers too.
- **Screensaver picture time** (Settings): 3 to 20 seconds.
- **Watching a finished title again** takes off its watched tick, so the new progress is saved and it shows under Continue Watching.
- **14 languages** (Android 2.7.x, Settings → Language): English, മലയാളം, हिन्दी, தமிழ், తెలుగు, ಕನ್ನಡ, Deutsch, Français, Italiano, Español, Português, العربية, 中文, 日本語. Automatic follows the TV's own language. Films and their descriptions stay as they are on your server.
- **Live TV** (Android 2.7.x): your own M3U playlists (Settings → IPTV M3U, or sent from Android PHOENIXA on your phone), playlists your server owner shares through Torvia (Dashboard → Torvia → Live TV), and the server's own Live TV. Channels by group with their logos (each group a painted tile with a letter of its language or a picture of its subject); the player changes channel with up / down, has a channel list (left), sound tracks, screen size and an Info panel, and reconnects by itself on a weak connection. HLS and MPEG-TS streams play on Vega's own media stack (MPEG-2 pictures too). Encrypted channels need the broadcaster's own app. PHOENIXA itself brings no channels.
- **Seasonal themes** (Settings → Seasonal themes): on festival days the Home banner is decorated (Onam pookkalam and snake boat, Vishu, Christmas, Diwali, Eid, New Year fireworks and many more) with a greeting in the festival's own language. Whose festivals: chosen by the TV's time zone (Kerala or the rest of India, Germany, Gulf countries, …) or by you; each festival has a preview and a 20-second try on Home. Your own theme stays the same, and nothing shows over a film.
- **Your phone as the remote**: while PHOENIXA is on the screen, Android PHOENIXA on a phone signed in as the same person shows this TV under its remote (other Jellyfin apps under "Play on"). The phone's arrows and OK move the highlight here too (PHOENIXA finds the next control itself, as Vega lets no app press the TV remote's keys); in the player they seek or change channel like the TV remote. Play on TV (with the phone's version, sound and subtitles), play / pause / skip / stop, Back, Home, search and opening a title page work as well. The phone's keyboard can type into the TV's text boxes (search, server address, passwords).
- **Videos larger than the TV plays** (a 4K file on a Full HD stick): the title page starts on a version this TV can play, and if only the large one is there the player says so clearly (no converting on the server).
- **11 colour themes**, card size, streaming quality, auto-play and carousel settings, **About** page. The last crash report is shown only to server admins.

### Audio on Vega OS
Fire TV devices with Vega OS can't play **Dolby TrueHD**, and play **DTS** only by passing it to a soundbar or receiver that supports DTS. PHOENIXA picks another audio track of the file (for example AC3 or E-AC3) when there is one, and tells you clearly when a file has no audio track this TV can play.

## 📥 Download

Every push to `main` is built automatically by GitHub Actions. Get the newest `.vpkg` files from **[Releases → latest](https://github.com/hansonds/PHOENIXA-Vega/releases/tag/latest)**:

- `PHOENIXA_x86_64.vpkg`: Vega Virtual Device on a Windows/Linux PC
- `PHOENIXA_armv7.vpkg`: Fire TV Stick with Vega OS
- `PHOENIXA_aarch64.vpkg`: Vega Virtual Device on an Apple M-series Mac

Run a downloaded package on the virtual device:

```bash
vega virtual-device start
vega run-app PHOENIXA_x86_64.vpkg org.phoenicx.nova.main -d VirtualDevice
```

## 🛠 Build it yourself

You need the **Vega SDK 2.0** (with the Vega CLI) and **Node.js 22.14 or newer**.

```bash
git clone https://github.com/hansonds/PHOENIXA-Vega.git
cd PHOENIXA-Vega
npm install
npm run build:release
```

The build creates `.vpkg` files:

| File | For |
|---|---|
| `build/x86_64-release/*.vpkg` | Vega Virtual Device on an Intel/AMD computer |
| `build/aarch64-release/*.vpkg` | Vega Virtual Device on an Apple M-series Mac |
| `build/armv7-release/*.vpkg` | Fire TV Stick with Vega OS |

Start the virtual device, then install and open the app:

```bash
vega virtual-device start
vega run-app "$(ls build/x86_64-release/*.vpkg)" org.phoenicx.nova.main -d VirtualDevice
```

## 🛒 Amazon Appstore

Submission files and instructions are in [STORE.md](STORE.md); store pictures are in [`store/`](store). Privacy policy: [PRIVACY.md](PRIVACY.md).

## 🎮 Remote controls

| Where | Button | Action |
|---|---|---|
| Anywhere | **Back** | Go back one step |
| Home banner | **◀ ▶** on the edge buttons | Previous / next featured title |
| Home rows | **▲** on the first row | Jump to the banner, then the top bar |
| Home rows | **Back** | Jump to the banner |
| Player (controls hidden) | **OK** | Play / pause and show controls |
| Player (controls hidden) | **◀ ▶** | Rewind / forward 10 s |
| Player seek bar | **◀ ▶** (hold) | Scrub. Holding speeds up to 30 s steps |
| Player | **⏯ / ⏪ / ⏩** media keys | Play-pause / rewind / fast-forward (always work) |
| Player | **Menu** | Quick options: subtitles, audio, speed, screen size, next episode, Watch together |
| Text boxes | **OK** | Open the keyboard |

## 🙏 Credits

- Created by **Hanson** · [phoenicx.org](https://phoenicx.org) · [github.com/hansonds](https://github.com/hansonds)
- Powered by **[Jellyfin](https://jellyfin.org)**, the free software media system.
- Built with **React Native for Vega** (Amazon Vega SDK).
- Icons: [Material Design Icons](https://github.com/google/material-design-icons) (Apache 2.0).

PHOENIXA is an independent project and is not affiliated with or endorsed by the Jellyfin project or Amazon.
