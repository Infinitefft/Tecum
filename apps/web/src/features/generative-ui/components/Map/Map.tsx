import { Scan } from 'lucide-react';
import { useEffect, useState } from 'react';

import mapExpandIcon from '@/assets/icons/map-expand.svg';
import { AppTooltip } from '@/components/AppTooltip/AppTooltip';
import { MapCanvas } from '@/components/MapCanvas/MapCanvas';
import type { MapLocation } from '@/components/MapCanvas/MapCanvas';
import { MapPreview } from '@/components/MapPreview/MapPreview';
import { loadAMap, searchAMapPlace } from '@/sdk/amap';

import type { MapNode, MapPlace } from '../../types/nodes/map';
import styles from './Map.module.css';

interface MapProps {
  node: MapNode;
  selectedId?: string;
  onSelect: (id: string) => void;
}

export function Map({ node, selectedId, onSelect }: MapProps) {
  const places = node.places ?? [{ id: node.id, city: node.city, destination: node.destination }];
  // 地点声明不变时保留查询结果，正文追加或选中状态变化不重新查询。
  return <MapContent key={JSON.stringify(places)} places={places} label={node.label} selectedId={selectedId} onSelect={onSelect} />;
}

function MapContent({ places, label, selectedId, onSelect }: {
  places: MapPlace[]; label: string; selectedId?: string; onSelect: (id: string) => void;
}) {
  const [queries] = useState(places);
  const [locations, setLocations] = useState<MapLocation[]>(() => places.map((place) => ({ id: place.id, title: place.destination })));
  const [localSelection, setLocalSelection] = useState('');
  const [fitRequest, setFitRequest] = useState(0);
  const selection = selectedId ?? localSelection;

  function select(id: string) {
    if (selectedId === undefined) setLocalSelection(id);
    else onSelect(id);
  }

  function showAll() {
    select('');
    setFitRequest((value) => value + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    async function resolvePlaces() {
      try {
        const amap = await loadAMap();
        if (controller.signal.aborted) return;
        for (const place of queries) {
          if (controller.signal.aborted) return;
          try {
            const result = await searchAMapPlace(amap, place.city, place.destination, controller.signal);
            if (controller.signal.aborted) return;
            setLocations((current) => current.map((item) => item.id === place.id
              ? { id: place.id, title: result.name, address: [place.city, result.address].filter(Boolean).join(' · '), position: result.position }
              : item));
          } catch (error) {
            if (controller.signal.aborted) return;
            const message = error instanceof Error ? error.message : '目的地查询失败，请稍后再试';
            setLocations((current) => current.map((item) => item.id === place.id ? { ...item, error: message } : item));
          }
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          const message = error instanceof Error ? error.message : '地图加载失败，请稍后再试';
          setLocations((current) => current.map((item) => ({ ...item, error: message })));
        }
      }
    }
    void resolvePlaces();
    return () => controller.abort();
  }, [queries]);

  const selected = locations.find((place) => place.id === selection);
  const hasResults = locations.some((place) => place.position);
  const pending = locations.some((place) => !place.position && !place.error);

  return (
    <figure className={styles.map}>
      <div className={styles.media}>
        <MapCanvas title={label} locations={locations} selectedId={selection} onSelect={select} fitRequest={fitRequest} />
        {hasResults && (
          <div className={styles.actions}>
            {locations.length > 1 && (
              <AppTooltip label='显示全部目标地点'>
                <button type='button' className={styles.showAll} onClick={showAll} aria-label='显示全部目标地点'>
                  <Scan size={20} aria-hidden='true' />
                </button>
              </AppTooltip>
            )}
            <MapPreview title={label} locations={locations} selectedId={selection} onSelect={select} onShowAll={showAll} fitRequest={fitRequest}>
              <button type='button' className={styles.expand} aria-label='展开地图'>
                <img src={mapExpandIcon} alt='' aria-hidden='true' />
              </button>
            </MapPreview>
          </div>
        )}
      </div>
      <figcaption>
        <span>{label}</span>
      </figcaption>
      {selected?.position && <p className={styles.detail}>{selected.title}{selected.address && ` · ${selected.address}`}</p>}
      {selection && selected && !selected.position && !selected.error && <p className={styles.detail}>正在查询所选地点…</p>}
      {selection && !selected && <p className={styles.detail} role='status'>所选地点不在这张地图中</p>}
      {pending && hasResults && <p className={styles.detail} role='status'>正在查询其余地点…</p>}
      {locations.filter((place) => place.error).map((place) => <p key={place.id} className={styles.detail} role='status'>{place.title}：{place.error}</p>)}
    </figure>
  );
}
