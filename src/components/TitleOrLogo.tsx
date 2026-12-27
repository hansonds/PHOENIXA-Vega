import React, { useEffect, useState } from 'react';
import { Image } from 'react-native';
import { Text } from './Text';
import { api } from '../data/jellyfin';
import { Item, isEpisode } from '../data/models';
import { dp } from '../theme/scale';
import { NovaType, usePalette } from '../theme/theme';

/** The title's logo picture (left-aligned, kept inside the max size), or the title as text. */
export function TitleOrLogo({ item, maxLogoH, maxLogoW, big }: { item: Item; maxLogoH: number; maxLogoW: number; big: boolean }) {
  const P = usePalette();
  const logo = api.logo(item);
  const [failed, setFailed] = useState(!logo);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  // Loaded, but the TV didn't say how big the picture is: show it in the full box (kept in proportion)
  const [boxed, setBoxed] = useState(false);
  useEffect(() => {
    setFailed(!api.logo(item));
    setSize(null);
    setBoxed(false);
  }, [item.id, item]);

  const fit = (w: number, h: number) => {
    const s = Math.min(dp(maxLogoW) / w, dp(maxLogoH) / h);
    setSize({ w: w * s, h: h * s });
  };

  if (!failed && logo) {
    return (
      <Image
        source={{ uri: logo }}
        resizeMode="contain"
        onError={() => setFailed(true)}
        onLoad={e => {
          const src = (e.nativeEvent as any)?.source;
          if (src?.width && src?.height) fit(src.width, src.height);
          // Some TVs don't pass the size with onLoad: ask for it, and never leave the logo invisible
          else Image.getSize(logo, (w, h) => (w && h ? fit(w, h) : setBoxed(true)), () => setBoxed(true));
        }}
        style={
          size ? { width: size.w, height: size.h }
            : boxed ? { width: dp(maxLogoW), height: dp(maxLogoH * 0.8) }
            : { width: dp(maxLogoW), height: dp(maxLogoH), opacity: 0.001 }
        }
      />
    );
  }
  return (
    <Text raw numberOfLines={2} style={[big ? NovaType.Display : NovaType.Title, { color: P.text }]}>
      {isEpisode(item) ? item.seriesName ?? item.name : item.name}
    </Text>
  );
}

