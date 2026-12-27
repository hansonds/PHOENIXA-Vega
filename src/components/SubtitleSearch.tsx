import React, { useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { TVFocusGuideView } from '@amazon-devices/react-native-kepler';
import { MediaStreamInfo } from '../data/models';
import { RemoteSub, RemoteSubs, SUB_LANGUAGES } from '../data/remoteSubs';
import { useBack } from '../nav/back';
import { dp } from '../theme/scale';
import { Fixed, NovaType, alpha, usePalette, grad } from '../theme/theme';
import { OptionRow } from './OptionSheet';

/**
 * "Find subtitles online": pick a language, pick a result, and the server downloads it
 * (needs the OpenSubtitles plugin on the server and subtitle permission for the user).
 * `dim` draws it over a dimmed page (title pages); the player shows it as a plain side panel.
 */
export function SubtitleSearch({ itemId, mediaSourceId, onAdded, onBack, dim = false }: {
  itemId: string;
  mediaSourceId: string | null;
  onAdded: (s: MediaStreamInfo) => void;
  onBack: () => void;
  dim?: boolean;
}) {
  const P = usePalette();
  const [lang, setLang] = useState<[string, string] | null>(null);
  const [results, setResults] = useState<RemoteSub[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Remounting the list puts the highlight on its first row again
  const [page, setPage] = useState(0);

  // Each search gets a number: answers from an older search (another language, or after Back) are ignored
  const searchNo = useRef(0);
  const reset = () => {
    searchNo.current++;
    setLang(null);
    setResults(null);
    setMessage(null);
    setPage(p => p + 1);
  };

  useBack(true, () => {
    if (busy) return;
    if (lang) reset();
    else onBack();
  });

  const pickLang = (l: [string, string]) => {
    setLang(l);
    setResults(null);
    setMessage(null);
    setPage(p => p + 1);
    const no = ++searchNo.current;
    RemoteSubs.search(itemId, l[0]).then(([list, err]) => {
      if (no !== searchNo.current) return;
      setResults(list);
      setMessage(err ?? (list.length === 0 ? `No ${l[1]} subtitles found for this video. (Your server needs the OpenSubtitles plugin.)` : null));
      setPage(p => p + 1);
    });
  };

  const pick = (r: RemoteSub) => {
    if (busy) return;
    setBusy(true);
    setMessage('Downloading to your server…');
    RemoteSubs.download(itemId, mediaSourceId, r).then(([added, err]) => {
      setBusy(false);
      if (added) onAdded(added);
      else setMessage(err);
    });
  };

  const panel = (
    <TVFocusGuideView
      trapFocusUp
      trapFocusDown
      trapFocusLeft
      trapFocusRight
      style={{
        width: dp(440),
        height: '100%',
        padding: dp(28),
        borderLeftWidth: dp(1),
        borderColor: Fixed.stroke,
        experimental_backgroundImage: grad(`linear-gradient(to right, ${alpha(P.bg, 0.94)} 0%, ${alpha(P.bg, 0.99)} 100%)`),
      }}
    >
      <Text style={[NovaType.Title, { color: P.text }]}>{lang ? `${lang[1]} subtitles` : 'Find subtitles'}</Text>
      <Text style={[NovaType.Label, { color: P.textDim, marginTop: dp(6) }]}>{lang ? 'Best matches first' : 'Pick a language'}</Text>
      <View style={{ height: dp(16) }} />
      {message ? <Text style={[NovaType.Body, { color: Fixed.gold, marginBottom: dp(12) }]}>{message}</Text> : null}
      <ScrollView key={page} contentContainerStyle={{ rowGap: dp(8), paddingBottom: dp(20) }}>
        {!lang
          ? SUB_LANGUAGES.map((l, i) => <OptionRow key={l[0]} label={l[1]} detail="" selected={false} preferred={i === 0} onPress={() => pickLang(l)} />)
          : results === null
            ? <Text style={[NovaType.Body, { color: P.textDim }]}>Searching…</Text>
            : [
                ...results.map((r, i) => (
                  <OptionRow key={r.id} label={r.name} detail={r.detail} selected={false} preferred={i === 0} onPress={() => pick(r)} />
                )),
                <OptionRow key="__other" label="Other language" detail="" selected={false} preferred={results.length === 0} onPress={reset} />,
              ]}
      </ScrollView>
    </TVFocusGuideView>
  );

  return (
    <View style={[StyleSheet.absoluteFill, { flexDirection: 'row', justifyContent: 'flex-end', backgroundColor: dim ? alpha(P.bgDeep, 0.6) : undefined }]}>
      {panel}
    </View>
  );
}
