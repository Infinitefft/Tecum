import { Scan } from 'lucide-react';
import { useEffect, useState } from 'react';

import mapExpandIcon from '@/assets/icons/map-expand.svg';
import { AppTooltip } from '@/components/AppTooltip/AppTooltip';
import { MapCanvas } from '@/components/MapCanvas/MapCanvas';
import type { MapLocation } from '@/components/MapCanvas/MapCanvas';
import { MapPreview } from '@/components/MapPreview/MapPreview';
import { loadAMap, searchAMapPlace, searchAMapDriving } from '@/sdk/amap';
import type { AMapDrivingResult } from '@/sdk/amap';

import type { MapNode, MapPlace, MapRoute } from '../../types/nodes/map';
import styles from './Map.module.css';

interface MapProps {
  node: MapNode;
  selectedId?: string;
  onSelect: (id: string) => void;
}

export function Map({ node, selectedId, onSelect }: MapProps) {
  const places = node.places ?? [{ id: node.id, city: node.city, destination: node.destination }];
  // 地点声明不变时保留查询结果，正文追加或选中状态变化不重新查询。
  return <MapContent key={JSON.stringify([places, node.route])} places={places} route={node.route} label={node.label} selectedId={selectedId} onSelect={onSelect} />;
}

function MapContent({ places, route, label, selectedId, onSelect }: {
  places: MapPlace[]; route?: MapRoute; label: string; selectedId?: string; onSelect: (id: string) => void;
}) {
  const [queries] = useState(places);
  const [locations, setLocations] = useState<MapLocation[]>(() => places.map((place) => ({ id: place.id, title: place.destination })));
  const [startQuery] = useState(route?.start);
  const [origin, setOrigin] = useState<MapLocation | null>(null);
  const [routeResult, setRouteResult] = useState<{ id: string; data?: AMapDrivingResult; error?: string } | null>(null);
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

  useEffect(() => {
    if (!startQuery) return;
    const controller = new AbortController();
    void loadAMap().then((amap) => searchAMapPlace(amap, startQuery.city, startQuery.destination, controller.signal))
      .then((result) => {
        if (!controller.signal.aborted) setOrigin({ id: 'origin', title: result.name, position: result.position });
      }).catch((error: unknown) => {
        if (!controller.signal.aborted) setOrigin({ id: 'origin', title: startQuery.destination, error: error instanceof Error ? error.message : '起点查询失败' });
      });
    return () => controller.abort();
  }, [startQuery]);

  const selected = locations.find((place) => place.id === selection);
  const startLng = origin?.position?.[0];
  const startLat = origin?.position?.[1];
  const endLng = selected?.position?.[0];
  const endLat = selected?.position?.[1];

  useEffect(() => {
    if (!startQuery || !selection || startLng === undefined || startLat === undefined || endLng === undefined || endLat === undefined) return;
    const controller = new AbortController();
    void loadAMap().then((amap) => searchAMapDriving(amap, [startLng, startLat], [endLng, endLat], controller.signal))
      .then((data) => {
        if (!controller.signal.aborted) setRouteResult({ id: selection, data });
      }).catch((error: unknown) => {
        if (!controller.signal.aborted) setRouteResult({ id: selection, error: error instanceof Error ? error.message : '路线查询失败' });
      });
    // 切换目的地后，已发出的旧请求即使稍后返回，也不能覆盖当前路线。
    return () => controller.abort();
  }, [startQuery, selection, startLng, startLat, endLng, endLat]);

  const currentResult = routeResult?.id === selection ? routeResult : null;
  const currentRoute = currentResult?.data;
  let routeDescription = '';
  if (startQuery && selection) {
    const trip = `${origin?.title ?? startQuery.destination} → ${selected?.title ?? '目的地'}`;
    if (origin?.error) routeDescription = `起点：${origin.error}`;
    else if (selected?.error) routeDescription = '目的地查询失败，暂时无法规划路线';
    else if (currentResult?.error) routeDescription = currentResult.error;
    else if (currentRoute) {
      const distance = currentRoute.distance < 1000 ? `${Math.round(currentRoute.distance)} 米` : `${(currentRoute.distance / 1000).toFixed(1)} 公里`;
      const minutes = Math.max(1, Math.ceil(currentRoute.time / 60));
      const duration = minutes >= 60 ? `${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分钟` : `${minutes} 分钟`;
      routeDescription = `${trip} · 驾车 ${distance} · 预计 ${duration}`;
    } else routeDescription = `${trip} · 正在规划驾车路线…`;
  }
  const hasResults = locations.some((place) => place.position);
  const pending = locations.some((place) => !place.position && !place.error);

  return (
    <figure className={styles.map}>
      <div className={styles.media}>
        <MapCanvas title={label} locations={locations} selectedId={selection} onSelect={select} fitRequest={fitRequest} route={currentRoute} />
        {hasResults && (
          <div className={styles.actions}>
            {locations.length > 1 && (
              <AppTooltip label='显示全部目标地点'>
                <button type='button' className={styles.showAll} onClick={showAll} aria-label='显示全部目标地点'>
                  <Scan size={20} aria-hidden='true' />
                </button>
              </AppTooltip>
            )}
            <MapPreview title={label} locations={locations} selectedId={selection} onSelect={select} onShowAll={showAll} fitRequest={fitRequest} route={currentRoute} routeDescription={routeDescription}>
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
      {routeDescription && <p className={styles.detail} role='status'>{routeDescription}</p>}
      {selected?.position && <p className={styles.detail}>{selected.title}{selected.address && ` · ${selected.address}`}</p>}
      {selection && selected && !selected.position && !selected.error && <p className={styles.detail}>正在查询所选地点…</p>}
      {selection && !selected && <p className={styles.detail} role='status'>所选地点不在这张地图中</p>}
      {pending && hasResults && <p className={styles.detail} role='status'>正在查询其余地点…</p>}
      {locations.filter((place) => place.error).map((place) => <p key={place.id} className={styles.detail} role='status'>{place.title}：{place.error}</p>)}
    </figure>
  );
}
