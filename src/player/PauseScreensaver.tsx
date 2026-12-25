/*
 * TV, video paused for a minute: a screensaver of wide pictures (backdrops) from the library, one
 * fading into the next every few seconds, each drifting slowly closer. The title's logo sits at the
 * bottom left, PHOENIXA's logo at the top right. Any button on the remote closes it (the player takes
 * care of that), back to the paused video. Same as Android PHOENIXA 2.3.9–2.4.2.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, View } from 'react-native';
import { api } from '../data/jellyfin';
import { Item } from '../data/models';
import { prefs } from '../data/prefs';
import { TitleOrLogo } from '../components/TitleOrLogo';
import { useBack } from '../nav/back';
import { dp } from '../theme/scale';

/** How long each picture stays, and how long one fades into the next */
/** How long each picture stays: chosen in Settings (read when the screensaver opens) */
const holdMs = () => prefs.saverSeconds * 1000;
const FADE_MS = 900;
/** Vega sticks have little memory next to the video: smaller pictures, like Android on low-memory sticks */
const WIDTH = 1280;

const LOGO_SAVER = require('../../assets/image/logo_saver.png');

/** Loads a picture fully before it's shown, so it never pops in half-drawn (6 s at most) */
async function ready(item: Item): Promise<void> {
  const url = api.backdrop(item, WIDTH);
  if (!url) return;
  try {
    await Promise.race([Image.prefetch(url), new Promise<void>(r => setTimeout(() => r(), 6000))]);
  } catch {
    // shown anyway
  }
}

export function PauseScreensaver({ onClose }: { onClose: () => void }) {
  const [hold] = useState(holdMs);
  // Back closes it too (back to the paused video, not out of the player)
  useBack(true, onClose);
  const show = useRef(new Animated.Value(0)).current;
  // The picture showing and the one it is fading from
  const [slides, setSlides] = useState<Array<{ item: Item; n: number }>>([]);

  useEffect(() => {
    Animated.timing(show, { toValue: 1, duration: 800, useNativeDriver: true }).start();
    let live = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    (async () => {
      let list: Item[] = [];
      try {
        list = (await api.featured(40)).filter(it => !!api.backdrop(it));
      } catch {
        list = [];
      }
      list = list.filter((it, i) => list.findIndex(x => x.id === it.id) === i).sort(() => Math.random() - 0.5);
      if (!live || list.length === 0) return;
      await ready(list[0]);
      if (!live) return;
      let n = 0;
      setSlides([{ item: list[0], n }]);
      if (list.length < 2) return;
      let i = 0;
      const step = async () => {
        const next = (i + 1) % list.length;
        const started = Date.now();
        await ready(list[next]);
        if (!live) return;
        timer = setTimeout(() => {
          if (!live) return;
          i = next;
          n += 1;
          const slide = { item: list[next], n };
          setSlides(s => [...s.slice(-1), slide]);
          step();
        }, Math.max(0, hold - (Date.now() - started)));
      };
      step();
    })();
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
  }, [show, hold]);

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: show, backgroundColor: '#000000' }]}>
      {slides.map(s => <Slide key={s.n} item={s.item} hold={hold} />)}
      {/* PHOENIXA's logo (bird above the name), straight on the picture: no shade behind it */}
      <Image
        source={LOGO_SAVER}
        resizeMode="contain"
        style={{ position: 'absolute', top: dp(14), right: dp(26), height: dp(90), width: dp(90 * (501 / 560)) }}
      />
    </Animated.View>
  );
}

function Slide({ item, hold }: { item: Item; hold: number }) {
  // Fades in over the one before it, and drifts slowly closer (gentle "Ken Burns" motion)
  const fade = useRef(new Animated.Value(0)).current;
  const zoom = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: FADE_MS, useNativeDriver: true }).start();
    Animated.timing(zoom, { toValue: 1.08, duration: hold + FADE_MS * 2, easing: Easing.linear, useNativeDriver: true }).start();
  }, [fade, zoom, hold]);
  const url = api.backdrop(item, WIDTH);
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade }]}>
      {url ? (
        <Animated.Image source={{ uri: url }} resizeMode="cover" style={[StyleSheet.absoluteFill, { transform: [{ scale: zoom }] }]} />
      ) : null}
      {/* Darker towards the bottom left, so the logo always stands out */}
      <View
        style={[StyleSheet.absoluteFill, {
          experimental_backgroundImage: 'linear-gradient(to bottom, rgba(0,0,0,0) 55%, rgba(0,0,0,0.75) 100%)',
        }]}
      />
      <View
        style={[StyleSheet.absoluteFill, {
          experimental_backgroundImage: 'linear-gradient(to right, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0) 45%)',
        }]}
      />
      <View style={{ position: 'absolute', left: dp(64), bottom: dp(56), maxWidth: dp(620) }}>
        <TitleOrLogo item={item} maxLogoH={150} maxLogoW={460} big />
      </View>
    </Animated.View>
  );
}
