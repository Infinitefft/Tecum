import AMapLoader from '@amap/amap-jsapi-loader';
import '@amap/amap-jsapi-types';

// 官方类型包尚未覆盖 PlaceSearch，仅补充本次用到的接口。
declare global {
  interface Window {
    _AMapSecurityConfig?: { securityJsCode: string };
  }

  namespace AMap {
    class PlaceSearch {
      constructor(options: { city: string; citylimit: boolean; pageSize: number });
      search(keyword: string, callback: (
        status: string,
        result: string | { poiList?: { pois: { name: string; address?: string; location?: LngLat }[] } },
      ) => void): void;
    }
  }
}

export function loadAMap(): Promise<typeof AMap> {
  const key = import.meta.env.VITE_AMAP_KEY?.trim();
  const securityJsCode = import.meta.env.VITE_AMAP_SECURITY_JS_CODE?.trim();

  if (!key || !securityJsCode) {
    return Promise.reject(new Error('请先配置高德地图 Key 和安全密钥'));
  }

  window._AMapSecurityConfig = { securityJsCode };
  return AMapLoader.load({
    key,
    version: '2.0',
    plugins: ['AMap.PlaceSearch'],
  });
}

export interface AMapPlaceResult {
  name: string;
  address: string;
  position: [number, number];
}

// 同一页面的地点查询共用队列，避免恢复多张历史地图时同时请求。
// 仅控制本页请求频率，不能替代高德账号级限流，也不做持久化缓存。
let placeSearchQueue: Promise<void> = Promise.resolve();
let lastSearchStartedAt = 0;

export function searchAMapPlace(amap: typeof AMap, city: string, destination: string, signal: AbortSignal): Promise<AMapPlaceResult> {
  const request = placeSearchQueue.then(async () => {
    signal.throwIfAborted();
    const delay = Math.max(0, 1100 - (Date.now() - lastSearchStartedAt));
    if (delay > 0) await new Promise<void>((resolve) => window.setTimeout(resolve, delay));
    signal.throwIfAborted();
    lastSearchStartedAt = Date.now();

    return new Promise<AMapPlaceResult>((resolve, reject) => {
      const cleanup = () => {
        window.clearTimeout(timer);
        signal.removeEventListener('abort', abort);
      };
      const abort = () => {
        cleanup();
        reject(new DOMException('地图已卸载', 'AbortError'));
      };
      const timer = window.setTimeout(() => {
        cleanup();
        reject(new Error('地点查询超时，请稍后再试'));
      }, 15000);
      signal.addEventListener('abort', abort, { once: true });
      try {
        const search = new amap.PlaceSearch({ city, citylimit: true, pageSize: 1 });
        search.search(destination, (status, result) => {
          cleanup();
          if (signal.aborted) return;
          if (result === 'CUQPS_HAS_EXCEEDED_THE_LIMIT') {
            reject(new Error('查询次数过多，请稍后再试'));
          } else if (status === 'no_data') {
            reject(new Error('未找到目的地，请补充更准确的城市或地点名称'));
          } else if (status !== 'complete' || typeof result === 'string') {
            reject(new Error('目的地查询失败，请检查高德配置或网络连接'));
          } else {
            const place = result.poiList?.pois[0];
            if (!place?.location) {
              reject(new Error('未找到目的地，请补充更准确的城市或地点名称'));
              return;
            }
            resolve({
              name: place.name,
              address: typeof place.address === 'string' ? place.address : '',
              position: [place.location.getLng(), place.location.getLat()],
            });
          }
        });
      } catch (error) {
        cleanup();
        reject(error);
      }
    });
  });
  // 单次失败不阻断后续地点；已卸载组件排队中的请求会在执行前跳过。
  placeSearchQueue = request.then(() => undefined, () => undefined);
  return request;
}
