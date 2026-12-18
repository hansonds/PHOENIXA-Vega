import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { BioOverlay, ReadItAll } from '../components/BioOverlay';
import { api } from '../data/jellyfin';
import { Item, isSeries } from '../data/models';
import { FocusSurface } from '../components/FocusSurface';
import { nav } from '../nav/navigator';
import { requestFocus } from '../components/focus';
import { NetImage } from '../components/NetImage';
import { PosterGrid } from '../components/PosterGrid';
import { CenterMessage, GlassChip, NovaLoader, SectionTitle } from '../components/Widgets';
import { SCREEN_W, dp, sp } from '../theme/scale';
import { Fixed, NovaType, alpha, usePalette } from '../theme/theme';

function parseDate(s: string | null): Date | null {
  if (!s || s.length < 10) return null;
  const [y, m, d] = s.substring(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const prettyDate = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;

function ageBetween(birth: Date, end: Date): number {
  let age = end.getFullYear() - birth.getFullYear();
  const beforeBirthday = end.getMonth() < birth.getMonth() || (end.getMonth() === birth.getMonth() && end.getDate() < birth.getDate());
  if (beforeBirthday) age--;
  return age;
}

/** Actor / director page: photo, birth details, biography and everything they're in on your server. */
export function PersonScreen({ personId, name, active }: { personId: string; name: string; active: boolean }) {
  const P = usePalette();
  const [person, setPerson] = useState<Item | null>(null);
  const [works, setWorks] = useState<Item[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showBio, setShowBio] = useState(false);
  const [bioMore, setBioMore] = useState(false);
  const readMoreRef = useRef<any>(null);
  const bioWasOpen = useRef(false);

  useEffect(() => {
    let live = true;
    // The titles and the biography load separately: one failing doesn't hide the other
    api.personWithBio(personId, name)
      .then(p => live && setPerson(p))
      .catch(() => {});
    api.filmography(personId)
      .then(w => live && setWorks(w))
      .catch((e: any) => {
        if (!live) return;
        setError(e?.message ?? "Couldn't load");
        setWorks([]);
      });
    return () => {
      live = false;
    };
  }, [personId, name]);

  useEffect(() => {
    if (showBio) bioWasOpen.current = true;
    else if (bioWasOpen.current) requestFocus(readMoreRef, 60);
  }, [showBio]);

  if (works === null) return <NovaLoader />;
  if (error && works.length === 0) return <CenterMessage title={`Couldn't load ${name}`} subtitle={error} />;

  const p = person;
  const birth = parseDate(p?.premiereDate ?? null);
  const death = parseDate(p?.endDate ?? null);
  const bio = p?.overview?.trim() ? p.overview : null;
  const nShows = works.filter(isSeries).length;
  const nMovies = works.length - nShows;
  const years = works.map(w => w.year).filter((y): y is number => !!y && y > 1880);
  const span = years.length === 0 ? null
    : Math.min(...years) === Math.max(...years) ? `${years[0]}` : `${Math.min(...years)}–${Math.max(...years)}`;

  return (
    <View style={{ flex: 1 }}>
      {/* Fixed info panel on the left (never scrolls away) + movies grid on the right */}
      <View style={{ flex: 1, flexDirection: 'row', paddingLeft: dp(46), paddingTop: dp(30) }}>
        {/* TV: a compact top (photo beside name, dates and place) so the biography gets the room */}
        <ScrollView style={{ width: dp(390) }} contentContainerStyle={{ paddingLeft: dp(10), paddingRight: dp(28), paddingTop: dp(6), paddingBottom: dp(24) }} showsVerticalScrollIndicator={false}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
            <View
              style={{
                width: dp(124), height: dp(164), borderRadius: dp(18), overflow: 'hidden', backgroundColor: P.surfaceHi,
                borderWidth: dp(1), borderColor: Fixed.stroke, alignItems: 'center', justifyContent: 'center',
              }}
            >
              <Text style={[NovaType.Display, { color: P.textDim }]}>{name.slice(0, 1)}</Text>
              <NetImage uri={api.image(personId, 'Primary', p?.primaryTag ?? null, 500)} style={StyleSheet.absoluteFill} />
            </View>
            <View style={{ width: dp(16) }} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={2} style={[NovaType.Title, { fontSize: sp(24), color: P.text }]}>{p?.name ?? name}</Text>
              {birth ? (
                <>
                  <Text numberOfLines={1} style={[NovaType.Label, { color: P.text }]}>Born {prettyDate(birth)}</Text>
                  {!death ? <Text numberOfLines={1} style={[NovaType.Label, { color: P.accent }]}>Age {ageBetween(birth, new Date())}</Text> : null}
                </>
              ) : null}
              {death ? (
                <Text numberOfLines={1} style={[NovaType.Label, { color: P.text }]}>
                  Died {prettyDate(death)}{birth ? ` · ${ageBetween(birth, death)}` : ''}
                </Text>
              ) : null}
              {p?.locations[0] ? (
                <Text numberOfLines={2} style={[NovaType.Label, { color: P.textDim, marginTop: dp(4) }]}>{p.locations[0]}</Text>
              ) : null}
            </View>
          </View>
          <View style={{ height: dp(14) }} />
          <Stats nMovies={nMovies} nShows={nShows} span={span} center />
          <View style={{ height: dp(14) }} />
          {bio === null ? (
            <Text style={[NovaType.Label, { color: P.textFaint }]}>No biography available.</Text>
          ) : (
            // The biography on a dark glass card: the whole card takes the remote's highlight, OK opens it all
            <FocusSurface ref={readMoreRef} onPress={() => setShowBio(true)} radius={18} focusedScale={1.02}>
              {focused => (
                <View
                  style={{
                    paddingHorizontal: dp(16), paddingVertical: dp(14), borderRadius: dp(18),
                    backgroundColor: `rgba(0,0,0,${focused ? 0.62 : 0.5})`,
                    borderWidth: dp(1), borderColor: focused ? 'transparent' : 'rgba(255,255,255,0.10)',
                  }}
                >
                  <Text style={[NovaType.Caption, { color: P.accent }]}>BIOGRAPHY</Text>
                  <View style={{ height: dp(6) }} />
                  <Text
                    numberOfLines={9}
                    onTextLayout={e => setBioMore(e.nativeEvent.lines.length > 9)}
                    style={[NovaType.Body, { fontSize: sp(14), lineHeight: sp(21), color: 'rgba(255,255,255,0.90)' }]}
                  >
                    {bio}
                  </Text>
                  {bioMore || bio.length > 400 ? <ReadItAll focused={focused} /> : null}
                </View>
              )}
            </FocusSurface>
          )}
        </ScrollView>

        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: dp(56) }}>
            <SectionTitle text="Movies & Shows" />
            <View style={{ flex: 1 }} />
            <GlassChip text={`${works.length} title${works.length === 1 ? '' : 's'} on your server`} accent={P.accent2} />
          </View>
          {works.length === 0 ? (
            <Text style={[NovaType.Body, { color: P.textDim, marginTop: dp(20) }]}>Nothing on your server with this person yet.</Text>
          ) : (
            <PosterGrid
              items={works}
              width={SCREEN_W - dp(46) - dp(390)}
              padStart={4}
              padEnd={56}
              padTop={16}
              preferredIndex={0}
              onPress={it => nav.push({ kind: 'Detail', itemId: it.id })}
            />
          )}
        </View>
      </View>
      {showBio && active ? <BioOverlay name={p?.name ?? name} bio={p?.overview ?? ''} onClose={() => setShowBio(false)} /> : null}
    </View>
  );
}

/** Movies · Shows · Years active, as three small numbers */
function Stats({ nMovies, nShows, span, center = false }: { nMovies: number; nShows: number; span: string | null; center?: boolean }) {
  const P = usePalette();
  const cells: Array<[string, string]> = [];
  if (nMovies > 0) cells.push([`${nMovies}`, nMovies === 1 ? 'Movie' : 'Movies']);
  if (nShows > 0) cells.push([`${nShows}`, nShows === 1 ? 'Show' : 'Shows']);
  if (span) cells.push([span, 'Years']);
  if (!cells.length) return null;
  return (
    <View
      style={{
        flexDirection: 'row', alignSelf: center ? 'stretch' : 'flex-start', justifyContent: 'center', alignItems: 'center', columnGap: dp(18), borderRadius: dp(16),
        backgroundColor: '#FFFFFF14', borderWidth: dp(1), borderColor: Fixed.stroke, paddingVertical: dp(10), paddingHorizontal: dp(6),
      }}
    >
      {cells.map(([v, l]) => (
        <View key={l} style={{ alignItems: 'center', paddingHorizontal: dp(8) }}>
          <Text numberOfLines={1} style={[NovaType.Title, { fontSize: sp(18), color: P.text }]}>{v}</Text>
          <Text numberOfLines={1} style={[NovaType.Caption, { fontSize: sp(10), color: P.textFaint }]}>{l.toUpperCase()}</Text>
        </View>
      ))}
    </View>
  );
}

