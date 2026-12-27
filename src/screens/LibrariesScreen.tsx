import React, { useEffect, useState } from 'react';
import { FlatList, Image, View } from 'react-native';
import { Text } from '../components/Text';
import { News } from '../data/news';
import { api } from '../data/jellyfin';
import { Library } from '../data/models';
import { nav, useNav } from '../nav/navigator';
import { FocusSurface } from '../components/FocusSurface';
import { Icon, IconName } from '../components/Icon';
import { NetImage } from '../components/NetImage';
import { PageHeader } from '../components/PageHeader';
import { TopNav } from '../components/TopNav';
import { ShimmerBox } from '../components/Widgets';
import { SCREEN_W, dp } from '../theme/scale';
import { NovaType, alpha, usePalette, grad } from '../theme/theme';
import { SIDE, UiScale, useCardSize } from '../theme/uiScale';

const iconFor = (lib: Library): IconName =>
  lib.collectionType === 'movies' ? 'movie'
    : lib.collectionType === 'tvshows' ? 'tv'
      : lib.collectionType === 'boxsets' ? 'collections_bookmark' : 'video_library';

type Tile = { key: string; name: string; image: string | null; icon: IconName; open: () => void };

/** Favorites: PHOENIXA's own picture (glowing heart), in the same style as library pictures */
const FAVORITES_PICTURE = require('../../assets/image/lib_favorites.jpg');

/** The top bar's "Library": every library on one page, plus Favorites */
export function LibrariesScreen() {
  useNav();
  useCardSize();
  const [failed, setFailed] = useState(false);
  // The server answered (even with no libraries): stop showing the loading placeholders
  const [answered, setAnswered] = useState(nav.libraries.length > 0);
  useEffect(() => {
    if (nav.libraries.length === 0) {
      api.libraries()
        .then(l => {
          nav.libraries = l;
          setAnswered(true);
        })
        .catch(() => setFailed(true));
    }
  }, []);
  // Something was added on the server: a new library or changed picture shows too (Android 2.6.0)
  const [, setTick] = useState(0);
  useEffect(
    () => News.subscribe(() => {
      api.libraries()
        .then(l => {
          nav.libraries = l;
          setTick(x => x + 1);
        })
        .catch(() => {});
    }),
    [],
  );
  const libs = nav.libraries.filter(l => ['movies', 'tvshows', 'boxsets', null, 'homevideos'].includes(l.collectionType));

  const tiles: Tile[] = [
    { key: 'fav', name: 'Favorites', image: null, icon: 'favorite', open: () => nav.push({ kind: 'Favorites' }) },
    ...libs.map(lib => ({
      key: lib.id,
      name: lib.name,
      image: lib.primaryTag ? api.image(lib.id, 'Primary', lib.primaryTag, 640) : null,
      icon: iconFor(lib),
      open: () => nav.push({ kind: 'Lib', library: lib }),
    })),
  ];

  // The same size as the Continue Watching cards (follows the Card size setting)
  const w = UiScale.landscapeWidth * 0.8 * 1.25;
  const gap = 20;
  const avail = SCREEN_W - dp(SIDE) * 2;
  const cols = Math.max(1, Math.floor((avail + dp(gap)) / (dp(w) + dp(gap))));
  const loading = libs.length === 0 && !failed && !answered && nav.libraries.length === 0;

  return (
    <View style={{ flex: 1 }}>
      <TopNav selected={{ kind: 'Libraries' }} />
      <PageHeader title="Library" subtitle={libs.length ? `${libs.length} libraries` : null} />
      <FlatList
        key={`libs-${cols}`}
        data={loading ? [tiles[0], ...[1, 2, 3].map(i => ({ ...tiles[0], key: `sk${i}` }))] : tiles}
        numColumns={cols}
        keyExtractor={t => t.key}
        contentContainerStyle={{ paddingHorizontal: dp(SIDE), paddingTop: dp(14), paddingBottom: dp(40) }}
        columnWrapperStyle={cols > 1 ? { columnGap: dp(gap) } : undefined}
        ItemSeparatorComponent={() => <View style={{ height: dp(18) }} />}
        showsVerticalScrollIndicator={false}
        renderItem={({ item, index }) =>
          item.key.startsWith('sk') ? (
            <View style={{ width: dp(w) }}>
              <ShimmerBox style={{ width: dp(w), aspectRatio: 16 / 9, borderRadius: dp(14) }} />
            </View>
          ) : (
            <LibraryTile tile={item} width={w} preferred={index === 0} />
          )
        }
      />
    </View>
  );
}

/** Library picture on top, its name in small neat letters just below (nothing covers the picture) */
function LibraryTile({ tile, width, preferred }: { tile: Tile; width: number; preferred: boolean }) {
  const P = usePalette();
  const [imgOk, setImgOk] = useState(true);
  return (
    <View style={{ width: dp(width) }}>
      <FocusSurface onPress={tile.open} radius={14} focusedScale={1.05} hasTVPreferredFocus={preferred} style={{ width: dp(width), height: (dp(width) * 9) / 16 }}>
        {() => (
          <View
            style={{
              width: dp(width),
              aspectRatio: 16 / 9,
              alignItems: 'center',
              justifyContent: 'center',
              experimental_backgroundImage: grad(`linear-gradient(135deg, ${alpha(P.accent, 0.35)} 0%, ${alpha(P.accent2, 0.22)} 100%)`),
              backgroundColor: P.surface,
            }}
          >
            <Icon name={tile.icon} size={Math.round(width * 0.22)} color={P.text} />
            {tile.key === 'fav' ? (
              <Image source={FAVORITES_PICTURE} resizeMode="cover" style={{ position: 'absolute', left: 0, top: 0, width: dp(width), height: dp(width) * 9 / 16 }} />
            ) : null}
            {tile.image && imgOk ? (
              <NetImage
                uri={tile.image}
                onError={() => setImgOk(false)}
                style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}
              />
            ) : null}
          </View>
        )}
      </FocusSurface>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: dp(8), paddingHorizontal: dp(4) }}>
        <Icon name={tile.icon} size={15} color={P.textDim} />
        <Text raw numberOfLines={1} style={[NovaType.Label, { color: P.text, marginLeft: dp(6), flexShrink: 1 }]}>{tile.name}</Text>
      </View>
    </View>
  );
}
