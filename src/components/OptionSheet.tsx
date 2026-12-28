import React, { ReactNode, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { TVFocusGuideView } from '@amazon-devices/react-native-kepler';
import { useBack } from '../nav/back';
import { dp, sp } from '../theme/scale';
import { Fixed, NovaType, alpha, usePalette, grad } from '../theme/theme';
import { FocusSurface } from './FocusSurface';
import { FocusLayer, newFocusLayer } from './focus';
import { Icon } from './Icon';

export interface SheetOption {
  label: string;
  detail: string;
  selected: boolean;
}

/**
 * Right-side picker panel over a dimmed page (OptionSheet on Android). Keeps the remote's
 * highlight inside the panel until you pick something or press Back.
 */
export function OptionSheet({ title, options, onSelect, onDismiss }: {
  title: string;
  options: SheetOption[];
  onSelect: (i: number) => void;
  onDismiss: () => void;
}) {
  const P = usePalette();
  useBack(true, onDismiss);
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: alpha(P.bgDeep, 0.6), flexDirection: 'row', justifyContent: 'flex-end' }]}>
      <SidePanel title={title} width={440} options={options} onSelect={onSelect} opaque />
    </View>
  );
}

/** Right-side picker (audio, subtitles, speed). Keeps the highlight inside until you pick or press Back. */
export function SidePanel({ title, detail, header, empty, width, options, onSelect, opaque = false, preferHeader = false }: {
  title: string;
  /** A line under the title */
  detail?: string;
  /** Above the list, so it's there however long the list is */
  header?: ReactNode;
  /** Instead of "No tracks available" */
  empty?: string;
  width: number;
  options: SheetOption[];
  onSelect: (i: number) => void;
  /** The header takes the highlight first (nothing in the list is chosen) */
  preferHeader?: boolean;
  /** OptionSheet: 0.95 → 0.99; player panels: 0.90 → 0.98 */
  opaque?: boolean;
}) {
  const P = usePalette();
  const first = Math.max(0, options.findIndex(o => o.selected));
  const [layer] = useState(newFocusLayer);
  return (
    <FocusLayer.Provider value={layer}>
    <TVFocusGuideView
      trapFocusUp
      trapFocusDown
      trapFocusLeft
      trapFocusRight
      style={{
        width: dp(width),
        height: '100%',
        padding: dp(28),
        borderLeftWidth: dp(1),
        borderColor: Fixed.stroke,
        experimental_backgroundImage: grad(`linear-gradient(to right, ${alpha(P.bg, opaque ? 0.95 : 0.9)} 0%, ${alpha(P.bg, opaque ? 0.99 : 0.98)} 100%)`),
      }}
    >
      <Text style={[NovaType.Title, { color: P.text }]}>{title}</Text>
      {detail ? <Text style={[NovaType.Label, { color: P.textDim, marginTop: dp(6) }]}>{detail}</Text> : null}
      <View style={{ height: dp(18) }} />
      {header ? <View style={{ marginBottom: dp(14) }}>{header}</View> : null}
      {options.length === 0 ? <Text style={[NovaType.Body, { color: P.textDim }]}>{empty ?? 'No tracks available'}</Text> : null}
      {/* Room around the rows (the highlighted one grows a little): its edges are never cut off */}
      <ScrollView
        style={{ marginHorizontal: -dp(10), marginTop: -dp(6) }}
        contentContainerStyle={{ rowGap: dp(8), paddingHorizontal: dp(10), paddingTop: dp(6), paddingBottom: dp(20) }}
      >
        {options.map((o, i) => (
          <OptionRow key={i} label={o.label} detail={o.detail} selected={o.selected} preferred={!preferHeader && i === first} onPress={() => onSelect(i)} />
        ))}
      </ScrollView>
    </TVFocusGuideView>
    </FocusLayer.Provider>
  );
}

export function OptionRow({ label, detail, selected, preferred, onPress }: {
  label: string; detail: string; selected: boolean; preferred: boolean; onPress: () => void;
}) {
  const P = usePalette();
  return (
    <FocusSurface onPress={onPress} radius={14} focusedScale={1.02} glow={false} hasTVPreferredFocus={preferred}>
      {focused => (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: dp(16),
            paddingVertical: dp(12),
            backgroundColor: focused ? alpha(P.accent, 0.2) : Fixed.white8,
          }}
        >
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={[NovaType.Button, { color: P.text }]}>{label}</Text>
            {detail ? <Text numberOfLines={2} style={[NovaType.Label, { fontSize: sp(12), color: P.textDim }]}>{detail}</Text> : null}
          </View>
          {selected ? <Icon name="check" size={24} color={P.accent} /> : null}
        </View>
      )}
    </FocusSurface>
  );
}

