import type { GenerationConfig, GenerationModelConfig } from './config.js';

const icons = { bytedance: 'doubao', tencent: 'kling', alibaba: 'qwen' };
const ratios = ['1:1', '4:3', '3:4', '16:9', '9:16', '3:2', '2:3', '21:9'];

export function supportsImage(entry: GenerationModelConfig) {
  return entry.platform === 'bytedance' ||
    (entry.platform === 'alibaba' && entry.model === 'qwen-image-3.0');
}

export function creationCatalog(config?: GenerationConfig) {
  const image = (config?.image.models ?? []).map((entry) => {
    const { id, model, platform } = entry;
    const qwen = model === 'qwen-image-3.0';
    const kling = model === 'kling-image-v3-omni';
    const supported = supportsImage(entry);
    return {
      id, name: qwen ? 'Qwen-Image-3.0' : kling ? 'Kling V3 Omni' : platform === 'bytedance' ? 'Seedream' : model,
      icon_url: `/model-icons/${icons[platform]}.svg`,
      available: supported && Boolean(config?.platforms[platform].apiKey),
      capabilities: supported || kling ? {
        aspectRatios: kling ? ratios : ['auto', ...ratios],
        resolutions: kling ? ['1K', '2K', '4K'] : ['1K', '1.5K', '2K'],
        watermark: true, maxReferenceImages: qwen ? 3 : 10,
        ...(qwen && { autoSize: true }),
        ...(kling && { autoWithReferences: true, maxPromptLength: 2500 }),
      } : {},
      defaults: { aspectRatio: platform === 'bytedance' ? 'auto' : '1:1', resolution: kling ? '1K' : '1.5K', watermark: false },
    };
  });
  const video = (config?.video.models ?? []).map(({ id, platform, model }) => {
    const happy = model === 'happywan-prime';
    const kling = model === 'kling-video-v3-omni';
    return {
      id, name: happy ? 'HappyWan-Prime' : kling ? 'Kling Video V3 Omni' : model,
      icon_url: `/model-icons/${platform === 'alibaba' ? 'alibabacloud' : icons[platform]}.svg`,
      available: false,
      capabilities: happy ? { resolutions: ['480P', '720P', '1080P', '4K'], maxSeconds: 45 }
        : kling ? { resolutions: ['720P', '1080P', '4K'], aspectRatios: ['16:9', '9:16', '1:1'], minSeconds: 3, maxSeconds: 15 } : {},
      defaults: happy || kling ? { resolution: '720P' } : {},
    };
  });
  return {
    image: { defaultModelId: config?.image.defaultModelId ?? '', models: image },
    video: { defaultModelId: config?.video.defaultModelId ?? '', models: video },
  };
}
