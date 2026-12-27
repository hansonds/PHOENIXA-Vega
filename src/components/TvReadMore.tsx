/*
 * TV: a story or biography that opens in place (Android PHOENIXA 2.4.4). Folded: a few lines and
 * "▾ Read more". OK opens it right there (the arrow turns up); while open, ▲ ▼ scroll the text (at its
 * ends they move the highlight on as usual); OK again folds it back to the top.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, ScrollView, StyleProp, TextStyle, View, findNodeHandle } from 'react-native';
import { Text } from './Text';
import { useTVEventHandler } from '@amazon-devices/react-native-kepler';
import { dp } from '../theme/scale';
import { NovaType, usePalette } from '../theme/theme';
import { Icon } from './Icon';

const STEP = 96;

export interface TvReadMore {
  open: boolean;
  overflows: boolean;
  setOverflows: (v: boolean) => void;
  toggle: () => void;
  /** Give to the card's FocusSurface: while open, ▲ ▼ keep the highlight here until the text's end */
  cardRef: React.RefObject<any>;
  focusProps: { nextFocusUp?: number; nextFocusDown?: number; onFocused: () => void; onBlurred: () => void };
  /** for TvReadMoreText */
  scrollRef: React.RefObject<ScrollView | null>;
  canScroll: boolean;
  setMetrics: (view: number, content: number) => void;
  setY: (y: number) => void;
}

/** One per story / biography; a new [key] (another title or person) starts folded */
export function useTvReadMore(key: unknown, cardRef: React.RefObject<any>): TvReadMore {
  const [open, setOpen] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const [focused, setFocused] = useState(false);
  const [y, setYState] = useState(0);
  const [metrics, setMetricsState] = useState({ view: 0, content: 0 });
  const scrollRef = useRef<ScrollView | null>(null);
  const yRef = useRef(0);
  useEffect(() => {
    setOpen(false);
    setOverflows(false);
    yRef.current = 0;
    setYState(0);
  }, [key]);

  const max = Math.max(0, metrics.content - metrics.view);
  const atTop = y <= 1;
  const atEnd = y >= max - 1;
  const scrollBy = (d: number) => {
    const next = Math.max(0, Math.min(max, yRef.current + d));
    yRef.current = next;
    setYState(next);
    scrollRef.current?.scrollTo({ y: next, animated: true });
  };
  useTVEventHandler(e => {
    if (!open || !focused || e.eventKeyAction !== 0) return;
    if (e.eventType === 'down' && !atEnd) scrollBy(dp(STEP));
    else if (e.eventType === 'up' && !atTop) scrollBy(-dp(STEP));
  });

  // While open and the text can still scroll that way, ▲ / ▼ keep the highlight on the card
  let self: number | undefined;
  try {
    self = cardRef.current ? (findNodeHandle(cardRef.current) ?? undefined) : undefined;
  } catch {
    self = undefined;
  }
  return {
    open,
    overflows,
    setOverflows,
    toggle: () => {
      setOpen(o => {
        if (o) {
          yRef.current = 0;
          setYState(0);
        }
        return !o;
      });
    },
    cardRef,
    focusProps: {
      nextFocusUp: open && !atTop ? self : undefined,
      nextFocusDown: open && !atEnd ? self : undefined,
      onFocused: () => setFocused(true),
      onBlurred: () => setFocused(false),
    },
    scrollRef,
    canScroll: max > 1,
    setMetrics: (view, content) => setMetricsState(m => (m.view === view && m.content === content ? m : { view, content })),
    setY: v => {
      yRef.current = v;
      setYState(v);
    },
  };
}

export function TvReadMoreText({ st, text, style, lines, maxOpenHeight, focused, longChars }: {
  st: TvReadMore;
  text: string;
  style: StyleProp<TextStyle>;
  lines: number;
  /** In dp: the opened text scrolls inside this height */
  maxOpenHeight: number;
  focused: boolean;
  /** The TV doesn't always say whether text was cut: longer than this counts as "more" too */
  longChars: number;
}) {
  const P = usePalette();
  const turn = useRef(new Animated.Value(0)).current;
  const viewH = useRef(0);
  useEffect(() => {
    Animated.timing(turn, { toValue: st.open ? 1 : 0, duration: 280, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [st.open, turn]);
  const more = st.overflows || text.length > longChars;
  return (
    <View>
      {st.open ? (
        <ScrollView
          ref={st.scrollRef as any}
          focusable={false}
          style={{ maxHeight: dp(maxOpenHeight) }}
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={32}
          onLayout={e => {
            viewH.current = e.nativeEvent.layout.height;
          }}
          onContentSizeChange={(_, h) => st.setMetrics(Math.min(h, dp(maxOpenHeight)), h)}
          onScroll={e => st.setY(e.nativeEvent.contentOffset.y)}
        >
          <Text raw style={style}>{text}</Text>
        </ScrollView>
      ) : (
        <Text raw
          numberOfLines={lines}
          onTextLayout={e => st.setOverflows(e.nativeEvent.lines.length > lines)}
          style={style}
        >
          {text}
        </Text>
      )}
      {more || st.open ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: dp(8) }}>
          <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }] }}>
            <Icon name="keyboard_arrow_down" size={22} color={focused ? P.accent : 'rgba(255,255,255,0.6)'} />
          </Animated.View>
          <View style={{ width: dp(4) }} />
          <Text style={[NovaType.Label, { color: focused ? '#FFFFFF' : 'rgba(255,255,255,0.6)' }]}>
            {st.open && st.canScroll ? '▲ ▼ scroll · OK to close'
              : st.open ? 'OK to close'
              : focused ? 'Press OK to read more'
              : 'Read more'}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
