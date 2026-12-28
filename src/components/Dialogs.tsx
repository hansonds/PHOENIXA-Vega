import React, { ReactNode, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { FocusManager, TVFocusGuideView } from '@amazon-devices/react-native-kepler';
import { useBack } from '../nav/back';
import { FocusLayer, newFocusLayer } from './focus';
import { dp } from '../theme/scale';
import { Fixed, NovaType, alpha, usePalette } from '../theme/theme';
import { IconName } from './Icon';
import { NovaButton } from './Widgets';

/** A centred panel over a dimmed screen; Back closes it and the highlight stays inside */
export function DialogFrame({ onDismiss, children }: { onDismiss: () => void; children: ReactNode }) {
  const P = usePalette();
  useBack(true, onDismiss);
  // When it closes, the highlight goes back to what had it when the dialog opened
  // (otherwise the remote could be left with nothing highlighted)
  // (read while drawing for the first time: before the dialog's own button takes the highlight)
  const [before] = useState<number | null>(() => {
    try {
      return (FocusManager.getFocused() as any) ?? null;
    } catch {
      return null;
    }
  });
  useEffect(() => () => {
    if (before == null) return;
    // The closing box may hold on to the highlight for a moment (slow sticks): try until it's back (Android 2.5.4)
    let n = 0;
    const again = () => {
      try {
        if ((FocusManager.getFocused() as any) === before) return;
        FocusManager.focus(before);
      } catch {
        return; // that control is gone
      }
      if (++n < 8) setTimeout(again, 80);
    };
    setTimeout(again, 100);
  }, [before]);
  const [layer] = useState(newFocusLayer);
  return (
    <FocusLayer.Provider value={layer}>
    <View style={[StyleSheet.absoluteFill, { backgroundColor: alpha(P.bgDeep, 0.78), alignItems: 'center', justifyContent: 'center' }]}>
      <TVFocusGuideView
        trapFocusUp
        trapFocusDown
        trapFocusLeft
        trapFocusRight
        style={{
          width: dp(620), padding: dp(24), borderRadius: dp(24), backgroundColor: P.surface, borderWidth: dp(1), borderColor: Fixed.stroke,
        }}
      >
        {children}
      </TVFocusGuideView>
    </View>
    </FocusLayer.Provider>
  );
}

/** "Are you sure?" with Cancel (highlighted first) and the action */
export function ConfirmDialog({ title, body, confirmText, onConfirm, onDismiss, icon = 'delete' }: {
  title: string; body: string; confirmText: string; onConfirm: () => void; onDismiss: () => void; icon?: IconName;
}) {
  const P = usePalette();
  return (
    <DialogFrame onDismiss={onDismiss}>
      <Text style={[NovaType.Title, { color: P.text }]}>{title}</Text>
      <View style={{ height: dp(10) }} />
      <Text style={[NovaType.Body, { color: P.textDim }]}>{body}</Text>
      <View style={{ height: dp(20) }} />
      <View style={{ flexDirection: 'row', columnGap: dp(12) }}>
        <NovaButton text="Cancel" hasTVPreferredFocus onPress={onDismiss} />
        <NovaButton text={confirmText} icon={icon} primary onPress={onConfirm} />
      </View>
    </DialogFrame>
  );
}
