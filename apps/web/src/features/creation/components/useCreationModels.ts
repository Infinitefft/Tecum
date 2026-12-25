import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { listCreationModels, type CreationMode, type CreationModel } from '@/api/creation';
import type { ImageGenerationOptions } from '@/service/im/protocol';

export type CreationSettings = CreationModel['defaults'] & { modelId?: string; seconds?: number };

function compatible(choices?: string[], current?: string, fallback?: string) {
  return choices?.find(item => item === current) ?? choices?.find(item => item === fallback) ?? choices?.[0];
}

export function useCreationModels(enabled: boolean, sessionVersion: number, initial?: ImageGenerationOptions) {
  const query = useQuery({
    queryKey: ['creation', 'models', sessionVersion],
    queryFn: ({ signal }) => listCreationModels(signal),
    enabled,
    staleTime: 300_000,
    retry: 1,
  });
  const [mode, setMode] = useState<CreationMode>('image');
  const [settings, setSettings] = useState<Record<CreationMode, CreationSettings>>({
    image: initial ?? {}, video: {},
  });
  const group = query.data?.[mode];
  const models = group?.models ?? [];
  const current = settings[mode];
  const model = models.find(item => item.id === current.modelId)
    ?? models.find(item => item.id === group?.defaultModelId && item.available)
    ?? models.find(item => item.available)
    ?? models.find(item => item.id === 'alibaba-video')
    ?? models.at(0);
  const caps = model?.capabilities;
  const defaults = model?.defaults;
  const aspectRatio = compatible(caps?.aspectRatios, current.aspectRatio, defaults?.aspectRatio);
  const resolution = compatible(caps?.resolutions, current.resolution, defaults?.resolution);
  const watermark = caps?.watermark ? current.watermark ?? defaults?.watermark ?? false : undefined;
  const seconds = caps?.maxSeconds
    ? Math.min(caps.maxSeconds, Math.max(caps.minSeconds ?? 1, current.seconds ?? 5)) : undefined;
  const value = { modelId: model?.id, aspectRatio, resolution, watermark, seconds };

  function update(next: CreationSettings) {
    setSettings(previous => ({ ...previous, [mode]: next }));
  }

  // 预览模型的 4K、视频时长等参数不能进入图片消息协议。
  let imageOptions: ImageGenerationOptions | undefined;
  if (mode === 'image' && model?.available && aspectRatio &&
      (resolution === '1K' || resolution === '1.5K' || resolution === '2K')) {
    imageOptions = { modelId: model.id, aspectRatio: aspectRatio as ImageGenerationOptions['aspectRatio'], resolution, watermark };
  }
  return { query, mode, setMode, models, model, value, update, imageOptions };
}
