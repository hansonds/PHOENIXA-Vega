import React, { ReactNode, useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Pressable } from '@amazon-devices/react-native-kepler';
import { dp } from '../theme/scale';
import { alpha, usePalette } from '../theme/theme';

export interface FocusSurfaceProps {
  onPress?: () => void;
  /** Size / margins of the whole surface */
  style?: StyleProp<ViewStyle>;
  /** Corner radius in dp (Android RoundedCornerShape); use a big number for circles */
  radius?: number;
  focusedScale?: number;
  /** Width of the thin glass edge when focused, in dp (0 = none; never more than 2) */
  borderWidth?: number;
  /** Kept for the same calls as Android; the glass look has no outer glow */
  glow?: boolean;
  /** false: only the lift (for things that draw their own highlight, like the top bar) */
  decorate?: boolean;
  hasTVPreferredFocus?: boolean;
  onFocused?: () => void;
  onBlurred?: () => void;
  nextFocusUp?: number;
  nextFocusDown?: number;
  nextFocusLeft?: number;
  nextFocusRight?: number;
  children: (focused: boolean) => ReactNode;
}

const ease = Easing.bezier(0.4, 0, 0.2, 1); // FastOutSlowIn
// Android: spring(dampingRatio = 0.72, stiffness = 420) → damping = 2 · 0.72 · √420
const SPRING = { stiffness: 420, damping: 2 * 0.72 * Math.sqrt(420), mass: 1 };

/**
 * A remote-friendly focusable surface. When focused it lifts up smoothly (a gentle spring) and gets a
 * glassy look: a soft frosted sheen, a thin bright edge and a light glare that sweeps across once,
 * a bit like Apple TV. OK / Select triggers onPress. Same as FocusSurface in Android PHOENIXA.
 */
export function FocusSurface({
    onPress, style, radius = 14, focusedScale = 1.05, borderWidth = 2.5, decorate = true,
    hasTVPreferredFocus, onFocused, onBlurred, nextFocusUp, nextFocusDown, nextFocusLeft, nextFocusRight, children, ref }: FocusSurfaceProps & { ref?: React.Ref<any> }) {
  const P = usePalette();
  const [focused, setFocused] = useState(false);
  const [width, setWidth] = useState(0);
  // The glass layers exist only while highlighted (and while fading out): long grids stay light
  const [showGlass, setShowGlass] = useState(false);
  const scale = useRef(new Animated.Value(1)).current;
  // 0..1: how much of the glass effect is showing (fades in and out)
  const glass = useRef(new Animated.Value(0)).current;
  // The glare that sweeps across once each time it gets focus (-0.6 → 1.6 of the width)
  const glare = useRef(new Animated.Value(-1)).current;

  useEffect(() => {
    Animated.spring(scale, { toValue: focused ? focusedScale : 1, ...SPRING, useNativeDriver: true }).start();
    if (!decorate) return;
    if (focused) setShowGlass(true);
    Animated.timing(glass, { toValue: focused ? 1 : 0, duration: 220, easing: ease, useNativeDriver: true }).start(({ finished }) => {
      if (finished && !focused) setShowGlass(false);
    });
    if (focused) {
      glare.setValue(-0.6);
      Animated.timing(glare, { toValue: 1.6, duration: 750, easing: ease, useNativeDriver: true }).start();
    }
  }, [focused, focusedScale, decorate, scale, glass, glare]);

  const r = dp(radius);
  const edge = Math.min(borderWidth, 2) > 0 ? dp(Math.min(borderWidth, 2)) : 0;
  const glareW = width * 0.4;

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      onFocus={() => {
        setFocused(true);
        onFocused?.();
      }}
      onBlur={() => {
        setFocused(false);
        onBlurred?.();
      }}
      hasTVPreferredFocus={hasTVPreferredFocus}
      nextFocusUp={nextFocusUp}
      nextFocusDown={nextFocusDown}
      nextFocusLeft={nextFocusLeft}
      nextFocusRight={nextFocusRight}
      style={style}
    >
      <Animated.View style={{ flexGrow: 1, borderRadius: r, transform: [{ scale }] }}>
        <View style={{ flexGrow: 1, borderRadius: r, overflow: 'hidden' }}>
          {children(focused)}
          {decorate && showGlass ? (
            <Animated.View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, { opacity: glass }]}
              // Measured here (only the highlighted card has this layer), for the glare's travel
              onLayout={e => {
                const w = e.nativeEvent.layout.width;
                if (w !== width) setWidth(w);
              }}
            >
              {/* Frosted sheen: brighter at the top, fading down */}
              <View
                style={[StyleSheet.absoluteFill, {
                  experimental_backgroundImage:
                    'linear-gradient(to bottom, rgba(255, 255, 255, 0.16) 0%, rgba(255, 255, 255, 0.05) 50%, rgba(255, 255, 255, 0.02) 100%)',
                }]}
              />
              {/* Light glare passing across */}
              {width > 0 ? (
                <Animated.View
                  style={{
                    position: 'absolute', top: 0, bottom: 0, left: 0, width: glareW,
                    experimental_backgroundImage:
                      'linear-gradient(110deg, rgba(255, 255, 255, 0) 0%, rgba(255, 255, 255, 0.16) 50%, rgba(255, 255, 255, 0) 100%)',
                    transform: [{ translateX: Animated.add(Animated.multiply(glare, width), -glareW * 0.9) }],
                  }}
                />
              ) : null}
              {/* Thin bright glass edge: white on top, the theme colour on the sides, softer at the bottom */}
              {edge > 0 ? (
                <View
                  style={[StyleSheet.absoluteFill, {
                    borderRadius: r, borderWidth: edge,
                    borderTopColor: 'rgba(255, 255, 255, 0.85)',
                    borderLeftColor: alpha(P.accent, 0.55),
                    borderRightColor: alpha(P.accent, 0.55),
                    borderBottomColor: 'rgba(255, 255, 255, 0.25)',
                  }]}
                />
              ) : null}
            </Animated.View>
          ) : null}
        </View>
      </Animated.View>
    </Pressable>
  );
}
