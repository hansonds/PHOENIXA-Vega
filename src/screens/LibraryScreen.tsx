import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { News } from '../data/news';
import { api } from '../data/jellyfin';
import { Item, Library } from '../data/models';
import { nav } from '../nav/navigator';
import { PageHeader, SortChip } from '../components/PageHeader';
import { PosterGrid } from '../components/PosterGrid';
import { TopNav } from '../components/TopNav';
import { CenterMessage, SkeletonGrid } from '../components/Widgets';
import { SIDE } from '../theme/uiScale';

const SORTS = [
  { label: 'Recently Added', by: 'DateCreated,SortName', order: 'Descending' },
  { label: 'A – Z', by: 'SortName', order: 'Ascending' },
  { label: 'Top Rated', by: 'CommunityRating,SortName', order: 'Descending' },
  { label: 'Release Year', by: 'ProductionYear,SortName', order: 'Descending' },
  { label: 'Random', by: 'Random', order: 'Ascending' },
];

/** Library grid: Recently Added / A–Z / Top Rated / Release Year / Random; remembers where you were. */
export function LibraryScreen({ lib, active = true }: { lib: Library; active?: boolean }) {
  const [sortIdx, setSortIdx] = useState(() => nav.libraryPos.get(lib.id)?.[0] ?? 0);
  const [items, setItems] = useState<Item[]>([]);
  const [total, setTotal] = useState(-1);
  const [error, setError] = useState<string | null>(null);
  const loading = useRef(false);
  const itemsRef = useRef<Item[]>([]);
  const totalRef = useRef(-1);
  /** How many the server has sent so far (the next page starts here, even if some were repeats) */
  const offsetRef = useRef(0);

  // Coming back to this page (from a title or the player): titles added or removed since are loaded
  // (at the same place); otherwise only fresh watched ticks and progress, quietly
  const wasActive = useRef(active);
  /** Titles added or removed since are loaded (at the same place); otherwise only fresh ticks and progress */
  const freshen = () => {
    if (itemsRef.current.length === 0) return;
    const g = gen.current;
    (async () => {
      try {
        const s = SORTS[sortIdx];
        const [, nowTotal] = await api.libraryItems(lib, s.by, s.order, 0, 1);
        if (g !== gen.current) return;
        if (nowTotal !== totalRef.current && s.by !== 'Random') {
          // Load again up to as many as were shown, then put them in place (the grid keeps its spot)
          const want = Math.max(60, itemsRef.current.length);
          const fresh: Item[] = [];
          let start = 0;
          while (fresh.length < want) {
            const [page] = await api.libraryItems(lib, s.by, s.order, start, 60);
            if (g !== gen.current) return;
            if (!page.length) break;
            start += page.length;
            const seen = new Set(fresh.map(x => x.id));
            fresh.push(...page.filter(x => !seen.has(x.id)));
          }
          offsetRef.current = start;
          totalRef.current = nowTotal;
          itemsRef.current = fresh;
          setItems(fresh);
          setTotal(nowTotal);
          return;
        }
        const list = await api.itemsByIds(itemsRef.current.map(x => x.id).slice(0, 400));
        if (g !== gen.current) return;
        const fresh = new Map(list.map(x => [x.id, x] as const));
        itemsRef.current = itemsRef.current.map(x => fresh.get(x.id) ?? x);
        setItems(itemsRef.current);
      } catch {
        // keep what's shown
      }
    })();
  };
  useEffect(() => {
    const back = active && !wasActive.current;
    wasActive.current = active;
    if (back) freshen();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
  // A new title on the server: shown at once, without losing your place (Android 2.6.0)
  const freshenRef = useRef(freshen);
  freshenRef.current = freshen;
  useEffect(() => News.subscribe(() => freshenRef.current()), []);
  const gen = useRef(0);

  const loadMore = useCallback(async (reset: boolean) => {
    if (loading.current && !reset) return;
    if (!reset && totalRef.current >= 0 && offsetRef.current >= totalRef.current) return;
    loading.current = true;
    const g = gen.current;
    try {
      const s = SORTS[sortIdx];
      const [page, t] = await api.libraryItems(lib, s.by, s.order, reset ? 0 : offsetRef.current, 60);
      if (g !== gen.current) return;
      offsetRef.current = (reset ? 0 : offsetRef.current) + page.length;
      // A title already shown isn't added again (Random gives every page a new shuffle)
      if (reset) itemsRef.current = page;
      else {
        const seen = new Set(itemsRef.current.map(x => x.id));
        itemsRef.current = [...itemsRef.current, ...page.filter(x => !seen.has(x.id))];
      }
      // An empty page means the end, whatever the count said (no endless asking)
      totalRef.current = page.length === 0 ? offsetRef.current : t;
      setItems(itemsRef.current);
      setTotal(totalRef.current);
      setError(null);
    } catch (e: any) {
      if (g === gen.current) setError(e?.message ?? "Couldn't load");
    } finally {
      if (g === gen.current) loading.current = false;
    }
  }, [lib, sortIdx]);

  useEffect(() => {
    gen.current++;
    loading.current = false;
    itemsRef.current = [];
    totalRef.current = -1;
    offsetRef.current = 0;
    setItems([]);
    setTotal(-1);
    loadMore(true);
  }, [loadMore]);

  return (
    <View style={{ flex: 1 }}>
      <TopNav selected={{ kind: 'Lib', library: lib }} />
      <PageHeader title={lib.name} subtitle={total >= 0 ? `${total} titles` : null}>
        {SORTS.map((s, i) => (
          <SortChip key={s.label} text={s.label} selected={i === sortIdx} onPress={() => setSortIdx(i)} />
        ))}
      </PageHeader>
      {items.length === 0 && error ? (
        <CenterMessage title="Couldn't load library" subtitle={error} />
      ) : items.length === 0 && total < 0 ? (
        <SkeletonGrid padStart={SIDE} />
      ) : items.length === 0 ? (
        <CenterMessage title="Nothing here yet" />
      ) : (
        <PosterGrid
          items={items}
          padStart={SIDE}
          padEnd={SIDE}
          padTop={18}
          onEndReached={() => loadMore(false)}
          onPress={(item, index) => {
            nav.libraryPos.set(lib.id, [sortIdx, index]);
            nav.push({ kind: 'Detail', itemId: item.id });
          }}
        />
      )}
    </View>
  );
}
