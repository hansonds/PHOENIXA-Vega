import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { ServerMessages, ServerMsg, useServerMessages } from '../data/serverMessages';
import { dp } from '../theme/scale';
import { NovaType, alpha, usePalette } from '../theme/theme';
import { Icon } from './Icon';

/** Message from the server owner: a banner top centre, over everything (the player too). Hides by itself. */
export function ServerMessageBanner() {
  useServerMessages();
  const P = usePalette();
  const msg = ServerMessages.first;
  const [shown, setShown] = useState<ServerMsg | null>(null);
  const y = useRef(new Animated.Value(-dp(40))).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Messages cleared (another person signed in): take the banner away (its hide timer was cancelled)
    if (!msg) {
      setShown(null);
      return;
    }
    setShown(msg);
    y.setValue(-dp(40));
    opacity.setValue(0);
    Animated.parallel([
      Animated.timing(y, { toValue: 0, duration: 300, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 1, duration: 300, useNativeDriver: true }),
    ]).start();
    // Long enough to read: about 12 s, plus time for longer messages (at most 40 s)
    const t = setTimeout(() => {
      Animated.parallel([
        Animated.timing(y, { toValue: -dp(40), duration: 300, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0, duration: 300, useNativeDriver: true }),
      ]).start(() => {
        setShown(null);
        ServerMessages.dismiss(msg.id);
      });
    }, Math.min(40000, 12000 + msg.body.length * 60));
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msg?.id]);

  if (!shown) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', paddingTop: dp(28) }]}>
      <Animated.View
        style={{
          opacity,
          transform: [{ translateY: y }],
          minWidth: dp(360),
          maxWidth: dp(720),
          flexDirection: 'row',
          alignItems: 'flex-start',
          borderRadius: dp(18),
          backgroundColor: '#101418F0',
          borderWidth: dp(1),
          borderColor: alpha(P.accent, 0.45),
          paddingHorizontal: dp(22),
          paddingVertical: dp(18),
        }}
      >
        <View
          style={{
            width: dp(44), height: dp(44), borderRadius: dp(22), backgroundColor: alpha(P.accent, 0.18),
            alignItems: 'center', justifyContent: 'center', marginRight: dp(16),
          }}
        >
          <Icon name="campaign" size={26} color={P.accent} />
        </View>
        <View style={{ flexShrink: 1 }}>
          <Text raw numberOfLines={1} style={[NovaType.Section, { color: P.text }]}>{shown.title}</Text>
          <Text numberOfLines={8} style={[NovaType.Body, { color: P.textDim, marginTop: dp(6) }]}>{shown.body}</Text>
          <Text style={[NovaType.Label, { color: P.textFaint, marginTop: dp(8) }]}>Message from your server</Text>
        </View>
      </Animated.View>
    </View>
  );
}
