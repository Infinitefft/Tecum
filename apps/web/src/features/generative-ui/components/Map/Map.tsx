import { useEffect, useRef, useState } from 'react';

import mapExpandIcon from '@/assets/icons/map-expand.svg';
import { MapPreview } from '@/components/MapPreview/MapPreview';
import { loadAMap } from '@/sdk/amap';

import type { MapNode } from '../../types/nodes/map';
import styles from './Map.module.css';

type MapProps = Pick<MapNode, 'label' | 'city' | 'destination'>;

export function Map({ label, city, destination }: MapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ name: string; position: [number, number] } | null>(null);
  const [status, setStatus] = useState('正在加载地图…');

  useEffect(() => {
    let disposed = false;
    let map: AMap.Map | undefined;

    async function showDestination() {
      try {
        const amap = await loadAMap();
        if (disposed || !containerRef.current) return;

        map = new amap.Map(containerRef.current, { zoom: 15, viewMode: '2D' });
        setStatus('正在查找目的地…');
        const search = new amap.PlaceSearch({ city, citylimit: true, pageSize: 1 });
        search.search(destination, (searchStatus, result) => {
          // 卸载后仍可能收到查询回调，不能再访问已销毁的地图。
          if (disposed || !map) return;
          if (searchStatus !== 'complete' || typeof result === 'string') {
            if (result === 'CUQPS_HAS_EXCEEDED_THE_LIMIT') {
              setStatus('查询次数过多，请稍后再试');
            } else if (searchStatus === 'no_data') {
              setStatus('未找到目的地，请补充更准确的城市或地点名称');
            } else {
              setStatus('目的地查询失败，请检查高德配置或网络连接');
            }
            return;
          }

          const place = result.poiList?.pois[0];
          if (!place?.location) {
            setStatus('未找到目的地，请补充更准确的城市或地点名称');
            return;
          }

          map.setCenter(place.location);
          map.add(new amap.Marker({ position: place.location, title: place.name }));
          setPlace({ name: place.name, position: [place.location.getLng(), place.location.getLat()] });
          setStatus('');
        });
      } catch (error) {
        if (!disposed) {
          setStatus(error instanceof Error ? error.message : '地图加载失败，请检查配置或网络连接');
        }
      }
    }

    void showDestination();
    return () => {
      disposed = true;
      map?.destroy();
    };
  }, [city, destination]);

  return (
    <figure className={styles.map}>
      <div className={styles.media}>
        <div ref={containerRef} className={styles.canvas} aria-label={`${city} ${destination}地图`} />
        {status && <div className={styles.status} role='status'>{status}</div>}
        {place && !status && (
          <MapPreview title={place.name} position={place.position}>
            <button type='button' className={styles.expand} aria-label='展开地图'>
              <img src={mapExpandIcon} alt='' aria-hidden='true' />
            </button>
          </MapPreview>
        )}
      </div>
      <figcaption>{label} · {city} · {destination}</figcaption>
    </figure>
  );
}
