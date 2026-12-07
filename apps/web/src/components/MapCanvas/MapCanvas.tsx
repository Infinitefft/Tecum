import { useEffect, useRef, useState } from 'react';

import { loadAMap } from '@/sdk/amap';
import type { AMapDrivingResult } from '@/sdk/amap';

import styles from './MapCanvas.module.css';

export interface MapLocation {
  id: string;
  title: string;
  address?: string;
  position?: [number, number];
  error?: string;
}

export interface MapCanvasProps {
  title: string;
  locations: MapLocation[];
  selectedId: string;
  onSelect: (id: string) => void;
  fitRequest: number;
  viewPadding?: [number, number, number, number];
  route?: AMapDrivingResult;
}

const DEFAULT_VIEW_PADDING: [number, number, number, number] = [48, 48, 48, 48];

// 小地图和全屏地图共用绘制逻辑，仅接收查询结果，不发起地点查询。
export function MapCanvas({ title, locations, selectedId, onSelect, fitRequest, route, viewPadding = DEFAULT_VIEW_PADDING }: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const selectRef = useRef(onSelect);
  const activeMapRef = useRef<AMap.Map | null>(null);
  const markersRef = useRef<{ id: string; marker: AMap.Marker; element: HTMLButtonElement }[]>([]);
  const routeOverlaysRef = useRef<(AMap.Polyline | AMap.Marker)[]>([]);
  const [map, setMap] = useState<AMap.Map | null>(null);
  const [status, setStatus] = useState('正在加载地图…');

  useEffect(() => { selectRef.current = onSelect; }, [onSelect]);

  useEffect(() => {
    let disposed = false;
    let instance: AMap.Map | undefined;
    void loadAMap().then((amap) => {
      if (disposed || !containerRef.current) return;
      instance = new amap.Map(containerRef.current, { zoom: 15, viewMode: '2D' });
      activeMapRef.current = instance;
      setMap(instance);
      setStatus('');
    }).catch((error: unknown) => {
      if (!disposed) setStatus(error instanceof Error ? error.message : '地图加载失败，请稍后再试');
    });
    return () => {
      disposed = true;
      if (activeMapRef.current === instance) activeMapRef.current = null;
      instance?.destroy();
    };
  }, []);

  useEffect(() => {
    if (!map || activeMapRef.current !== map) return;
    const markers: typeof markersRef.current = [];
    locations.forEach((place, index) => {
      if (!place.position) return;
      const element = document.createElement('button');
      element.type = 'button';
      element.className = styles.marker;
      element.textContent = String(index + 1);
      element.title = place.title;
      element.setAttribute('aria-label', `选择地点：${place.title}`);
      element.onclick = (event) => {
        event.stopPropagation();
        selectRef.current(place.id);
      };
      const marker = new window.AMap.Marker({ position: place.position, content: element, anchor: 'center' });
      markers.push({ id: place.id, marker, element });
    });
    map.add(markers.map((item) => item.marker));
    markersRef.current = markers;
    return () => {
      for (const item of markers) item.element.onclick = null;
      // 父级 Effect 可能已经销毁实例，此时只清理 DOM 事件，不再调用 SDK。
      if (activeMapRef.current === map) map.remove(markers.map((item) => item.marker));
      markersRef.current = [];
    };
  }, [map, locations]);

  useEffect(() => {
    if (!map || activeMapRef.current !== map || !route) return;
    const line = new window.AMap.Polyline({
      path: route.path, strokeColor: '#2563eb', strokeWeight: 7, strokeOpacity: 0.9,
      outlineColor: '#ffffff', isOutline: true, borderWeight: 2, zIndex: 40,
    });
    const element = document.createElement('span');
    element.className = styles.marker;
    element.textContent = '起';
    element.title = '出发地';
    const originMarker = new window.AMap.Marker({ position: route.start, content: element, anchor: 'center' });
    const overlays = [line, originMarker];
    map.add(overlays);
    routeOverlaysRef.current = overlays;
    return () => {
      if (activeMapRef.current === map) map.remove(overlays);
      routeOverlaysRef.current = [];
    };
  }, [map, route]);

  useEffect(() => {
    if (!map || activeMapRef.current !== map) return;
    for (const item of markersRef.current) {
      const selected = item.id === selectedId;
      item.element.dataset.selected = String(selected);
      item.element.setAttribute('aria-pressed', String(selected));
    }
    const selected = locations.find((place) => place.id === selectedId);
    if (route && routeOverlaysRef.current.length) {
      map.setFitView(routeOverlaysRef.current, false, viewPadding, 15);
    } else if (selected?.position) {
      map.setZoomAndCenter(15, selected.position);
    } else if (markersRef.current.length) {
      map.setFitView(markersRef.current.map((item) => item.marker), false, viewPadding, 15);
    }
  }, [map, locations, selectedId, fitRequest, viewPadding, route]);

  const pending = locations.some((place) => !place.position && !place.error);
  const emptyMessage = !locations.some((place) => place.position)
    ? pending ? '正在查找地点…' : '暂无可展示的地点'
    : '';

  return (
    <div className={styles.root}>
      <div ref={containerRef} className={styles.canvas} aria-label={`${title}地图`} />
      {(status || emptyMessage) && <div className={styles.status} role='status'>{status || emptyMessage}</div>}
    </div>
  );
}
