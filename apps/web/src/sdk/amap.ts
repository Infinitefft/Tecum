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
        result: string | { poiList?: { pois: { name: string; location?: LngLat }[] } },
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
