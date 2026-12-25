import { tool } from '@langchain/core/tools';
import { z } from 'zod';

import type { Settings } from '../config.js';
import { supportsImage } from '../generation.js';
import { imageOptionsSchema } from '../protocol.js';

// 千问的像素面积上限为 2048²，部分 Seedream 的 2K 尺寸超过上限。
const QWEN_2K = {
  '1:1': '2048x2048', '4:3': '2304x1728', '3:4': '1728x2304', '16:9': '2688x1512',
  '9:16': '1512x2688', '3:2': '2496x1664', '2:3': '1664x2496', '21:9': '3080x1320',
} as const;

// Seedream 5.5 官方常用尺寸表；明确比例时直接指定像素，不依赖模型改写描述。
const IMAGE_SIZES = {
  '1K': { '1:1': '1024x1024', '4:3': '1152x864', '3:4': '864x1152', '16:9': '1424x800', '9:16': '800x1424', '3:2': '1248x832', '2:3': '832x1248', '21:9': '1568x672' },
  '1.5K': { '1:1': '1536x1536', '4:3': '1792x1344', '3:4': '1344x1792', '16:9': '2048x1152', '9:16': '1152x2048', '3:2': '1872x1248', '2:3': '1248x1872', '21:9': '2352x1008' },
  '2K': { '1:1': '2048x2048', '4:3': '2368x1776', '3:4': '1776x2368', '16:9': '2816x1584', '9:16': '1584x2816', '3:2': '2496x1664', '2:3': '1664x2496', '21:9': '3136x1344' },
} as const;

export const imageDirectorySchema = z.array(z.object({
  imageIndex: z.number().int().positive(), prompt: z.string(), url: z.string(), referenceUrl: z.url(),
}));

// 只有程序构造的安全提示可以交给模型；厂商原始 message、图片及签名地址不进入日志。
export class ImageToolError extends Error {
  override name = 'ImageToolError';
  constructor(message: string, readonly diagnostics: {
    stage: 'configuration' | 'reference' | 'generation' | 'save';
    status?: number;
    providerCode?: string | undefined;
    requestId?: string | undefined;
  }) {
    super(message);
  }
}

const providerErrorSchema = z.object({ code: z.string().optional() });
const generationResponseSchema = z.object({
  error: providerErrorSchema.optional(),
  data: z.array(z.object({ url: z.string().optional(), error: providerErrorSchema.optional() })).optional(),
});

function diagnosticId(value: string | null | undefined): string | undefined {
  return value && /^[\w.-]{1,128}$/.test(value) ? value : undefined;
}

const moderationSubjects = new Map([
  ['SensitiveContentDetected', '描述'],
  ['InputTextSensitiveContentDetected', '描述'],
  ['InputImageSensitiveContentDetected', '参考图片'],
  ['OutputImageSensitiveContentDetected', '生成图片'],
  ['InputTextRiskDetection', '描述'],
  ['InputImageRiskDetection', '参考图片'],
  ['OutputImageRiskDetection', '生成图片'],
]);

function moderationMessage(code: string | undefined): string | undefined {
  const subject = moderationSubjects.get(code?.split('.')[0] ?? '');
  if (!subject) return undefined;
  const reason = code?.endsWith('.PolicyViolation') ? '可能涉及版权限制' : '内容不符合生图服务要求';
  const action = subject === '参考图片' ? '请更换参考图片后重试' : '请调整描述后重试';
  return `${subject}未通过审核，${reason}。${action}`;
}

export function createGenerateImageTool(settings: Settings) {
  const generation = settings.generation;
  const maxReferences = generation?.image.models.some(m => m.platform === 'bytedance') ? 10 : 3;
  return tool(async ({ prompt, referenceImageIndexes }, runtime) => {
    const context = z.object({ imageService: z.object({ runId: z.uuid(), historyToken: z.string().min(1) }), imageOptions: imageOptionsSchema.optional() }).parse(runtime.context);
    const options = context.imageOptions;
    const modelId = options?.modelId ?? generation?.image.defaultModelId;
    const config = generation?.image.models.find((entry) => entry.id === modelId);
    if (!generation || !config) throw new ImageToolError('尚未配置生图模型', { stage: 'configuration' });
    if (!supportsImage(config)) throw new ImageToolError('所选生图渠道尚未接入', { stage: 'configuration' });
    const apiKey = generation.platforms[config.platform].apiKey;
    if (!apiKey) throw new ImageToolError('尚未配置生图服务凭证', { stage: 'configuration' });
    const qwen = config.platform === 'alibaba';
    if (qwen && referenceImageIndexes.length > 3) {
      throw new ImageToolError('千问最多支持 3 张参考图', { stage: 'reference' });
    }
    let size: string | undefined;
    if (options) {
      const sizes = qwen && options.resolution === '2K' ? QWEN_2K : IMAGE_SIZES[options.resolution];
      size = options.aspectRatio === 'auto' ? (qwen ? 'auto' : options.resolution) : sizes[options.aspectRatio];
    }
    const baseUrl = qwen ? generation.platforms.alibaba.baseUrl : 'https://ark.cn-beijing.volces.com/api/v3';
    const endpoint = new URL(`/internal/agent/runs/${context.imageService.runId}/images`, settings.apiBaseUrl);
    const headers = { Authorization: `Bearer ${context.imageService.historyToken}` };
    const directoryResponse = await fetch(endpoint, { headers, signal: runtime.signal, redirect: 'error' });
    if (!directoryResponse.ok) throw new ImageToolError(`图片目录读取失败（HTTP ${directoryResponse.status}），尚未调用生图服务`, { stage: 'reference', status: directoryResponse.status });
    const directory = imageDirectorySchema.parse(await directoryResponse.json());
    const references = referenceImageIndexes.map((index) => {
      const image = directory.find((item) => item.imageIndex === index);
      if (!image) throw new ImageToolError('指定的参考图片编号不存在，尚未调用生图服务', { stage: 'reference' });
      return image.referenceUrl;
    });
    // 不自动重试付费生成；图片地址由可信的 Go 记录解析，模型只选择编号。
    let response: Response;
    try {
      response = await fetch(`${baseUrl}/images/generations`, {
        method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: config.model, prompt, response_format: 'url',
          watermark: options?.watermark ?? !qwen,
          ...(qwen && { n: 1 }),
          ...(size ? { size } : {}),
          ...(references.length ? { image: references } : {}) }),
        signal: runtime.signal, redirect: 'error',
      });
    } catch {
      runtime.signal?.throwIfAborted();
      throw new ImageToolError('生图服务连接失败，未收到有效响应，具体原因未知', { stage: 'generation' });
    }
    // HTTP 错误页可能不是 JSON；保留状态码，不把原始响应或临时签名地址 写入日志。
    const body: unknown = await response.json().catch(() => null);
    const output = generationResponseSchema.safeParse(body);
    const providerError = output.success ? output.data.error ?? output.data.data?.[0]?.error : undefined;
    const providerCode = diagnosticId(providerError?.code);
    const diagnostics = { stage: 'generation' as const, status: response.status, providerCode,
      requestId: diagnosticId(response.headers.get('x-request-id') ?? response.headers.get('x-tt-logid')) };
    if (!response.ok || providerError) {
      const message = moderationMessage(providerCode)
        ?? `生图服务返回失败（HTTP ${response.status}${providerCode ? `，错误码 ${providerCode}` : ''}）`;
      throw new ImageToolError(message, diagnostics);
    }
    const data = output.success ? output.data.data : undefined;
    if (data?.length !== 1 || !data[0]?.url?.startsWith('https://')) {
      throw new ImageToolError('生图服务响应未包含预期的单张 图片下载地址，尚未保存至 OSS', diagnostics);
    }
    const saved = await fetch(endpoint, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, referenceImageIndexes, url: data[0].url }), signal: runtime.signal, redirect: 'error',
    });
    if (!saved.ok) throw new ImageToolError(`图片已生成，但后端保存失败（HTTP ${saved.status}），不要重新生成以免重复付费`, { stage: 'save', status: saved.status });
    return z.object({ imageIndex: z.number().int().positive(), prompt: z.string(), url: z.string() }).parse(await saved.json());
  }, {
    name: 'generate_image',
    description: 'Generate or edit one image. Supply the complete generation/editing prompt and existing conversation image indexes in reference order. Use [] for a new unrelated image. Never invent indexes. Each call costs money; never automatically retry a failed generation.',
    schema: z.object({ prompt: z.string().trim().min(1).max(8000), referenceImageIndexes: z.array(z.number().int().positive()).max(maxReferences) }).strict(),
  });
}
