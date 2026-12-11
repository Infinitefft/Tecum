import { tool } from '@langchain/core/tools';
import { z } from 'zod';

import type { Settings } from '../config.js';

export const imageDirectorySchema = z.array(z.object({
  imageIndex: z.number().int().positive(), prompt: z.string(), url: z.string(), referenceUrl: z.url(),
}));

export function createGenerateImageTool(settings: Settings) {
  return tool(async ({ prompt, referenceImageIndexes }, runtime) => {
    const generation = settings.generation;
    const config = generation?.image.models.find((entry) => entry.id === generation.image.defaultModelId);
    if (!generation || !config) throw new Error('Image generation model is not configured');
    if (config.platform !== 'bytedance' || config.vendor !== 'bytedance') throw new Error('This image generation source is not implemented');
    const apiKey = generation.platforms[config.platform].apiKey;
    if (!apiKey) throw new Error('Image generation provider API key is not configured');
    const context = z.object({ imageService: z.object({ runId: z.uuid(), historyToken: z.string().min(1) }) }).parse(runtime.context);
    const endpoint = new URL(`/internal/agent/runs/${context.imageService.runId}/images`, settings.apiBaseUrl);
    const headers = { Authorization: `Bearer ${context.imageService.historyToken}` };
    const directoryResponse = await fetch(endpoint, { headers, signal: runtime.signal, redirect: 'error' });
    if (!directoryResponse.ok) throw new Error('Unable to read reference images');
    const directory = imageDirectorySchema.parse(await directoryResponse.json());
    const references = referenceImageIndexes.map((index) => {
      const image = directory.find((item) => item.imageIndex === index);
      if (!image) throw new Error('Unknown reference image index');
      return image.referenceUrl;
    });
    // 不自动重试付费生成；图片地址由可信的 Go 记录解析，模型只选择编号。
    const response = await fetch('https://ark.cn-beijing.volces.com/api/v3/images/generations', {
      method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: config.model, prompt, response_format: 'b64_json',
        ...(references.length ? { image: references } : {}) }),
      signal: runtime.signal, redirect: 'error',
    });
    if (!response.ok) throw new Error(`Image generation failed (${response.status})`);
    const output = z.object({ data: z.array(z.object({ b64_json: z.string().min(1) })).length(1) }).parse(await response.json());
    const saved = await fetch(endpoint, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, referenceImageIndexes, data: output.data[0]!.b64_json }), signal: runtime.signal, redirect: 'error',
    });
    if (!saved.ok) throw new Error('Generated image could not be saved; do not regenerate automatically');
    return z.object({ imageIndex: z.number().int().positive(), prompt: z.string(), url: z.string() }).parse(await saved.json());
  }, {
    name: 'generate_image',
    description: 'Generate or edit one image. Supply the complete generation/editing prompt and existing conversation image indexes in reference order. Use [] for a new unrelated image. Never invent indexes. Each call costs money; never automatically retry a failed generation.',
    schema: z.object({ prompt: z.string().trim().min(1).max(8000), referenceImageIndexes: z.array(z.number().int().positive()).max(10) }).strict(),
  });
}
