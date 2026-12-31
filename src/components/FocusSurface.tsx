import React, { ReactNode, useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Pressable } from '@amazon-devices/react-native-kepler';
import { dp } from '../theme/scale';
import { noteFocus, useRemoteTarget } from './focus';

export interface FocusSurfaceProps {
  onPress?: () => void;
  /** Size / margins of the whole surface */
  style?: StyleProp<ViewStyle>;
  /** Corner radius in dp (Android RoundedCornerShape); use a big number for circles */
  radius?: number;
  focusedScale?: number;
  /** 0 = no outer glow (small things like icon buttons); the glass rim is always drawn */
  borderWidth?: number;
  /** Kept for the same calls as Android; the glass look has no outer glow */
  glow?: boolean;
  /** false: only the lift (for things that draw their own highlight, like the top bar) */
  decorate?: boolean;
  /** As large as what's in it, never stretched (small round buttons and chips in a row) */
  hug?: boolean;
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
/** Android's OvershootInterpolator(1.6): grows a little past its size, then settles */
const overshoot = Easing.out(Easing.back(1.6));
/** Outer glow: thin rings in the 6 dp around the card, brightest at its edge (Android: 19 % → ~0) */
const GLOW = [
  { at: 2, a: 0.16 },
  { at: 4, a: 0.09 },
  { at: 6, a: 0.03 },
];

/**
 * A remote-friendly focusable surface. When focused it lifts (×1.10 with a small overshoot) and gets
 * Android PHOENIXA 2.4's "liquid glass" finish: outer glow, glass body, top shine, bright rim, and a
 * light that sweeps across once. (Android glides one pane between cards; here each card has its own.)
 */
export function FocusSurface({
    onPress, style, radius = 14, focusedScale = 1.10, borderWidth = 2.5, decorate = true, hug = false,
    hasTVPreferredFocus, onFocused, onBlurred, nextFocusUp, nextFocusDown, nextFocusLeft, nextFocusRight, children, ref }: FocusSurfaceProps & { ref?: React.Ref<any> }) {
  const [focused, setFocused] = useState(false);
  // (The phone as the remote finds it too)
  const own = useRef<any>(null);
  useRemoteTarget(own, onPress);
  const setRef = (v: any) => {
    own.current = v;
    if (typeof ref === 'function') ref(v);
    else if (ref) (ref as any).current = v;
  };
  const [width, setWidth] = useState(0);
  // The glass layers exist only while highlighted (and while fading out): long grids stay light
  const [showGlass, setShowGlass] = useState(false);
  const scale = useRef(new Animated.Value(1)).current;
  // 0..1: how much of the glass effect is showing (fades in and out)
  const glass = useRef(new Animated.Value(0)).current;
  // The glare that sweeps across once each time it gets focus (-0.6 → 1.6 of the width)
  const glare = useRef(new Animated.Value(-1)).current;

  useEffect(() => {
    // Highlighted: grows in 260 ms with a small overshoot; back to normal in 180 ms, no overshoot (Android 2.4.3)
    Animated.timing(scale, {
      toValue: focused ? focusedScale : 1,
      duration: focused ? 260 : 180,
      easing: focused ? overshoot : ease,
      useNativeDriver: true,
    }).start();
    if (!decorate) return;
    if (focused) setShowGlass(true);
    Animated.timing(glass, { toValue: focused ? 1 : 0, duration: 220, easing: ease, useNativeDriver: true }).start(({ finished }) => {
      if (finished && !focused) setShowGlass(false);
    });
    if (focused) {
      // A soft light sweeps once across the glass when it lands (after 90 ms, over 750 ms)
      glare.setValue(-0.6);
      Animated.timing(glare, { toValue: 1.6, duration: 750, delay: 90, easing: ease, useNativeDriver: true }).start();
    }
  }, [focused, focusedScale, decorate, scale, glass, glare]);

  const r = dp(radius);
  const edge = Math.min(borderWidth, 2) > 0 ? dp(Math.min(borderWidth, 2)) : 0;
  const glareW = width * 0.4;

  return (
    <Pressable
      ref={setRef}
      onPress={onPress}
      onFocus={() => {
        setFocused(true);
        noteFocus(own, true);
        onFocused?.();
      }}
      onBlur={() => {
        setFocused(false);
        noteFocus(own, false);
        onBlurred?.();
      }}
      hasTVPreferredFocus={hasTVPreferredFocus}
      nextFocusUp={nextFocusUp}
      nextFocusDown={nextFocusDown}
      nextFocusLeft={nextFocusLeft}
      nextFocusRight={nextFocusRight}
      style={style}
    >
      <Animated.View style={{ flexGrow: hug ? 0 : 1, borderRadius: r, transform: [{ scale }] }}>
        <View style={{ flexGrow: hug ? 0 : 1, borderRadius: r, overflow: 'hidden' }}>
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
              {/* Glass body: white 24 % at the top → 7 % at the bottom */}
              <View
                style={[StyleSheet.absoluteFill, {
                  experimental_backgroundImage: 'linear-gradient(to bottom, rgba(255, 255, 255, 0.24) 0%, rgba(255, 255, 255, 0.07) 100%)',
                }]}
              />
              {/* Shine over the top 45 %: white 40 % → 0 */}
              <View
                style={{
                  position: 'absolute', top: 0, left: 0, right: 0, height: '45%',
                  experimental_backgroundImage: 'linear-gradient(to bottom, rgba(255, 255, 255, 0.40) 0%, rgba(255, 255, 255, 0) 100%)',
                }}
              />
              {/* Light passing across */}
              {width > 0 ? (
                <Animated.View
                  style={{
                    position: 'absolute', top: 0, bottom: 0, left: 0, width: glareW,
                    experimental_backgroundImage:
                      'linear-gradient(110deg, rgba(255, 255, 255, 0) 0%, rgba(255, 255, 255, 0.26) 50%, rgba(255, 255, 255, 0) 100%)',
                    transform: [{ translateX: Animated.add(Animated.multiply(glare, width), -glareW * 0.9) }],
                  }}
                />
              ) : null}
              {/* Rim: 1.5 dp, white 80 % */}
              <View style={[StyleSheet.absoluteFill, { borderRadius: r, borderWidth: dp(1.5), borderColor: 'rgba(255, 255, 255, 0.80)' }]} />
            </Animated.View>
          ) : null}
        </View>
        {/* Outer glow around the card (outside its clipped corners) */}
        {decorate && showGlass && edge > 0
          ? GLOW.map(g => (
            <Animated.View
              key={g.at}
              pointerEvents="none"
              style={{
                position: 'absolute', top: -dp(g.at), left: -dp(g.at), right: -dp(g.at), bottom: -dp(g.at),
                borderRadius: r + dp(g.at), borderWidth: dp(2), borderColor: `rgba(255, 255, 255, ${g.a})`, opacity: glass,
              }}
            />
          ))
          : null}
      </Animated.View>
    </Pressable>
  );
}
