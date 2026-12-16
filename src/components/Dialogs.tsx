import React, { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { TVFocusGuideView } from '@amazon-devices/react-native-kepler';
import { useBack } from '../nav/back';
import { dp } from '../theme/scale';
import { Fixed, NovaType, alpha, usePalette } from '../theme/theme';
import { IconName } from './Icon';
import { NovaButton } from './Widgets';

/** A centred panel over a dimmed screen; Back closes it and the highlight stays inside */
export function DialogFrame({ onDismiss, children }: { onDismiss: () => void; children: ReactNode }) {
  const P = usePalette();
  useBack(true, onDismiss);
  return (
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
