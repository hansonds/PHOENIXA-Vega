import React, { useEffect, useRef } from 'react';
import { Animated, Easing, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Pressable, TVFocusGuideView, useTVEventHandler } from '@amazon-devices/react-native-kepler';
import { useBack } from '../nav/back';
import { SCREEN_W, dp, sp } from '../theme/scale';
import { Fixed, NovaType, alpha, usePalette } from '../theme/theme';
import { Icon } from './Icon';

/** "Read it all" under a shortened story or biography (brighter while the card has the highlight) */
export function ReadItAll({ focused }: { focused: boolean }) {
  const P = usePalette();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: dp(8) }}>
      <Icon name="keyboard_arrow_down" size={20} color={focused ? P.accent : 'rgba(255,255,255,0.6)'} />
      <View style={{ width: dp(4) }} />
      <Text style={[NovaType.Label, { color: focused ? '#FFFFFF' : 'rgba(255,255,255,0.6)' }]}>
        {focused ? 'Press OK to read it all' : 'Read it all'}
      </Text>
    </View>
  );
}

/**
 * The whole biography / story, scrolled with ▲ ▼; Back (or OK) closes. Opens with a short fade and
 * grow, as on Android TV; the page underneath gives the highlight back to its card when it closes.
 */
export function BioOverlay({ name, bio, onClose }: { name: string; bio: string; onClose: () => void }) {
  const P = usePalette();
  const scroll = useRef<ScrollView>(null);
  const y = useRef(0);
  const show = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(show, { toValue: 1, duration: 220, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [show]);
  useBack(true, onClose);
  useTVEventHandler(e => {
    if (e.eventKeyAction !== 0) return;
    if (e.eventType === 'down') {
      y.current += dp(130);
      scroll.current?.scrollTo({ y: y.current, animated: true });
    } else if (e.eventType === 'up') {
      y.current = Math.max(0, y.current - dp(130));
      scroll.current?.scrollTo({ y: y.current, animated: true });
    }
  });
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { opacity: show, backgroundColor: alpha(P.bgDeep, 0.9), alignItems: 'center', justifyContent: 'center' }]}
    >
      <Animated.View
        style={{
          width: Math.min(dp(900), SCREEN_W * 0.8), height: '82%', borderRadius: dp(26), backgroundColor: P.surface,
          borderWidth: dp(1), borderColor: Fixed.stroke, padding: dp(36),
          transform: [{ scale: show.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }],
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={[NovaType.Title, { color: P.text, flex: 1 }]}>{name}</Text>
          <Text style={[NovaType.Label, { color: P.textFaint }]}>▲ ▼ scroll   ·   Back to close</Text>
        </View>
        <View style={{ height: dp(18) }} />
        {/* One focus target that keeps the highlight in the panel; OK closes */}
        <TVFocusGuideView trapFocusUp trapFocusDown trapFocusLeft trapFocusRight style={{ flex: 1 }}>
          <Pressable hasTVPreferredFocus onPress={onClose} style={{ flex: 1 }}>
            <ScrollView
              ref={scroll}
              focusable={false}
              onScroll={e => (y.current = e.nativeEvent.contentOffset.y)}
              scrollEventThrottle={32}
            >
              <Text style={[NovaType.Body, { fontSize: sp(17), lineHeight: sp(28), color: P.text }]}>{bio}</Text>
            </ScrollView>
          </Pressable>
        </TVFocusGuideView>
      </Animated.View>
    </Animated.View>
  );
}
