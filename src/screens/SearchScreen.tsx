import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Text } from '../components/Text';
import { api } from '../data/jellyfin';
import { Item } from '../data/models';
import { nav } from '../nav/navigator';
import { NovaTextField, NovaTextFieldHandle } from '../components/NovaTextField';
import { PosterGrid } from '../components/PosterGrid';
import { TopNav } from '../components/TopNav';
import { CenterMessage, NovaButton, SkeletonGrid } from '../components/Widgets';
import { VoiceSearch, useVoiceSearch } from '../search/voiceSearch';
import { NovaType, usePalette } from '../theme/theme';
import { dp } from '../theme/scale';
import { SIDE } from '../theme/uiScale';

export function SearchScreen({ active = true }: { active?: boolean }) {
  const P = usePalette();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Item[]>([]);
  const [loading, setLoading] = useState(false);
  // (What was really searched for: "No results" only for that, not while the next one is still on its way)
  const [searched, setSearched] = useState('');
  const fieldRef = useRef<NovaTextFieldHandle>(null);
  const [fromNav] = useState(() => nav.focusNavOnEnter);

  useEffect(() => {
    if (!fromNav && !VoiceSearch.pending) fieldRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Voice search (Alexa, or the remote's search / voice key): the words go in, or the keyboard opens to speak
  const [voiceHint, setVoiceHint] = useState(false);
  const ask = useVoiceSearch();
  const listen = () => {
    setVoiceHint(true);
    fieldRef.current?.edit();
  };
  useEffect(() => {
    if (!active || !ask) return;
    const a = VoiceSearch.take();
    if (!a) return;
    if (a.query) {
      setQuery(a.query);
      setVoiceHint(false);
      fieldRef.current?.focus();
    }
    if (a.listen) setTimeout(listen, 150);
    // The remote's Search button (also the phone's): to the box, also from among the results
    else if (!a.query) [150, 300, 450].forEach(ms => setTimeout(() => fieldRef.current?.focus(), ms));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask, active]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      // A search that was still loading was cancelled: no more loading placeholders
      setLoading(false);
      return;
    }
    let live = true;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await api.search(q);
        if (live) {
          setResults(r);
          setSearched(q);
        }
      } catch {
        if (live) {
          setResults([]);
          setSearched(q);
        }
      } finally {
        if (live) setLoading(false);
      }
    }, 450);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [query]);

  const q = query.trim();
  return (
    <View style={{ flex: 1 }}>
      <TopNav selected={{ kind: 'Search' }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', marginHorizontal: dp(SIDE) }}>
        <NovaTextField
          ref={fieldRef}
          value={query}
          onChangeText={v => {
            setQuery(v);
            setVoiceHint(false);
          }}
          label=""
          placeholder="Search or press Voice…"
          icon="search"
          returnKeyType="search"
          style={{ width: dp(620) }}
        />
        <View style={{ width: dp(12) }} />
        {/* Voice: Vega speaks through its keyboard, so this opens the keyboard ready for the mic */}
        <NovaButton text="Voice" icon="mic" primary={voiceHint} onPress={listen} />
      </View>
      {voiceHint ? (
        <Text style={[NovaType.Label, { color: P.textDim, marginHorizontal: dp(SIDE), marginTop: dp(8) }]}>
          🎤 Use the keyboard's voice input and say a movie, show or actor
        </Text>
      ) : null}
      {loading && results.length === 0 ? (
        <SkeletonGrid padStart={SIDE} padTop={24} />
      ) : q.length >= 2 && results.length === 0 && !loading && searched === q ? (
        <CenterMessage title="No results" subtitle="Try a different title" />
      ) : results.length === 0 ? (
        <CenterMessage title="Find something to watch" subtitle="Start typing a title, actor or genre" />
      ) : (
        <PosterGrid items={results} padStart={SIDE} padEnd={SIDE} padTop={24} onPress={it => nav.push({ kind: 'Detail', itemId: it.id })} />
      )}
    </View>
  );
}
