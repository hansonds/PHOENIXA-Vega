import React, { useEffect, useMemo, useReducer, useState } from 'react';
import { Image, ScrollView, View } from 'react-native';
import { Text } from '../components/Text';
import { TopNav } from '../components/TopNav';
import { FocusSurface } from '../components/FocusSurface';
import { OptionSheet } from '../components/OptionSheet';
import { DialogFrame } from '../components/Dialogs';
import { NovaButton } from '../components/Widgets';
import { nav } from '../nav/navigator';
import { dp } from '../theme/scale';
import { NovaType, usePalette } from '../theme/theme';
import { SIDE } from '../theme/uiScale';
import { tr } from '../i18n';
import { Fest, REGIONS, Region, Regions, Season, festsOf, localIn, regionText } from '../season/season';
import { SeasonGreeting, SeasonLayer } from '../season/SeasonLayer';

/** Settings → Seasonal themes: whose festivals Home dresses up for, with a preview of each (Android 2.7.x) */
export function SeasonsScreen({ active }: { active: boolean }) {
  const P = usePalette();
  const [, redraw] = useReducer((x: number) => x + 1, 0);
  useEffect(() => Season.subscribe(redraw), []);
  const [pick, setPick] = useState(false);
  const [open, setOpen] = useState<Fest | null>(null);
  const region = Season.region;
  const off = region.key === '';
  const list = useMemo(() => {
    const all = (off ? festsOf(Season.here) : festsOf(region)).filter(f => Season.next(f) !== null);
    return all.sort((a, b) => Season.next(a)![0] - Season.next(b)![0]);
  }, [region, off]);
  const nowFest = off ? null : Season.now(region);
  const choices: Array<Region | null> = [null, ...REGIONS.filter(r => r.key !== ''), Regions.Off];

  return (
    <View style={{ flex: 1 }}>
      <TopNav selected={{ kind: 'Settings' }} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: dp(SIDE), paddingBottom: dp(60) }} showsVerticalScrollIndicator={false}>
        <View style={{ maxWidth: dp(760), rowGap: dp(10) }}>
          <Text style={[NovaType.Title, { color: P.text }]}>Seasonal themes</Text>
          <Text style={[NovaType.Body, { color: P.textDim, marginBottom: dp(6) }]}>
            Decorates the Home banner on festival days, then goes away by itself. Your own theme and colours stay as they are, and nothing shows over a film.
          </Text>
          <FocusSurface onPress={() => setPick(true)} radius={18} focusedScale={1.02} hasTVPreferredFocus={active}>
            {focused => (
              <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: dp(18), paddingVertical: dp(14), backgroundColor: focused ? '#FFFFFF26' : '#FFFFFF1A' }}>
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={2} style={[NovaType.Section, { color: P.text }]}>Whose festivals</Text>
                  <Text style={[NovaType.Label, { color: P.textDim }]}>
                    {Season.auto ? 'Chosen by the place this device is in' : off ? 'Home stays plain on every day' : 'Chosen by you. It stays like this wherever you are'}
                  </Text>
                </View>
                <View style={{ width: dp(12) }} />
                <Text raw numberOfLines={3} style={[NovaType.Button, { color: P.accent, textAlign: 'right', maxWidth: dp(360) }]}>{regionText()}</Text>
              </View>
            )}
          </FocusSurface>
          <Text style={[NovaType.Label, { color: P.textDim, marginTop: dp(8), marginBottom: dp(2) }]}>
            {off ? 'Select a festival to see how it would look.' : 'Its own festivals and the worldwide ones. Select one to see how it looks.'}
          </Text>
          {list.map(f => {
            const local = localIn(f, region);
            const isNow = nowFest === f;
            return (
              <FocusSurface key={f.key} onPress={() => setOpen(f)} radius={18} focusedScale={1.02}>
                {focused => (
                  <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: dp(18), paddingVertical: dp(12), backgroundColor: focused ? '#FFFFFF26' : '#FFFFFF1A' }}>
                    <View style={{ flex: 1 }}>
                      <Text raw numberOfLines={2} style={[NovaType.Section, { color: P.text }]}>{tr(f.title)}</Text>
                      {local !== tr(f.title) ? <Text raw numberOfLines={1} style={[NovaType.Label, { color: P.textDim }]}>{local}</Text> : null}
                    </View>
                    <View style={{ width: dp(12) }} />
                    <Text raw numberOfLines={1} style={[NovaType.Label, { color: isNow ? P.accent : P.textDim }]}>{isNow ? tr('Now') : Season.dates(f)}</Text>
                  </View>
                )}
              </FocusSurface>
            );
          })}
        </View>
      </ScrollView>

      {pick && active ? (
        <OptionSheet
          title="Whose festivals"
          options={choices.map(r =>
            r === null
              ? { label: tr('Automatic'), detail: tr('By the country this device is in: {0}', tr(Season.here.title)), selected: Season.auto }
              : { label: tr(r.title), detail: '', selected: !Season.auto && r === region },
          )}
          onSelect={i => {
            Season.choose(choices[i]);
            setPick(false);
          }}
          onDismiss={() => setPick(false)}
        />
      ) : null}

      {open && active ? (
        <DialogFrame onDismiss={() => setOpen(null)}>
          <Text raw style={[NovaType.Title, { color: P.text }]}>{tr(open.title)}</Text>
          <Text raw style={[NovaType.Label, { color: P.textDim }]}>
            {[localIn(open, region), Season.dates(open)].filter(x => x && x !== tr(open.title)).join(' · ')}
          </Text>
          <View style={{ height: dp(12) }} />
          <View style={{ width: '100%', aspectRatio: 2.05, borderRadius: dp(16), overflow: 'hidden', borderWidth: dp(1), borderColor: '#FFFFFF22', backgroundColor: P.bg.slice(0, 7) }}>
            {Season.picture ? <Image source={{ uri: Season.picture }} style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }} resizeMode="cover" /> : null}
            <View
              style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, experimental_backgroundImage: 'linear-gradient(to bottom, rgba(0,0,0,0.25) 0%, rgba(0,0,0,0.7) 100%)' }}
            />
            <SeasonLayer fest={open} on day={10} />
            <SeasonGreeting fest={open} style={{ position: 'absolute', left: dp(12), bottom: dp(12) }} />
          </View>
          <View style={{ height: dp(14) }} />
          <View style={{ flexDirection: 'row', columnGap: dp(12) }}>
            <NovaButton
              text="Try for 20 seconds"
              icon="play"
              primary
              hasTVPreferredFocus
              onPress={() => {
                const f = open;
                setOpen(null);
                Season.startTrial(f);
                nav.tab({ kind: 'Home' });
                nav.focusNavOnEnter = false;
              }}
            />
            <NovaButton text="Close" onPress={() => setOpen(null)} />
          </View>
        </DialogFrame>
      ) : null}
    </View>
  );
}
