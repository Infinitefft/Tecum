import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSettings, toPublicModel } from '../dist/config.js';
import { createApp } from '../dist/server.js';
import { createGenerateImageTool } from '../dist/tools/generate-image.js';
import { buildModelClients } from '../dist/runtime/models.js';
import { createAgentRuntime } from '../dist/runtime/agent-runtime.js';

const settings = loadSettings({
  ALIBABA_API_KEY: 'private-test-key', ALIBABA_BASE_URL: 'https://example.test/v1/',
  QWEN_3_8_FLASH_MODEL: 'qwen3.8-flash', QWEN_4_MAX_MODEL: 'qwen4-max',
  QWEN_4_35B_A3B_MODEL: 'qwen4-35b-a3b', GLM_5_4_MODEL: 'glm-5.4',
  TENCENT_KUAISHOU_IMAGE_MODEL: 'kling-image-v3-omni',
  ALIBABA_IMAGE_MODEL: 'qwen-image-3.0', ALIBABA_VIDEO_MODEL: 'happywan-prime',
});

test('千问默认预算可容纳较长的系统提示词及工具定义', async () => {
  const runtime = createAgentRuntime({ ...settings, bochaApiKey: 'offline', systemPrompt: '测试'.repeat(13000) });
  await runtime.close();
});

test('千问和智谱使用百炼兼容接口，智谱不传千问的思考参数', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push([String(url), JSON.parse(init.body)]);
    return Response.json({ id: 'test', model: 'test', choices: [
      { index: 0, message: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' },
    ] });
  });
  for (const [id, client] of buildModelClients(settings)) {
    assert.equal((await client.invoke('hello')).content, 'ok');
    const [url, body] = calls.at(-1);
    assert.equal(url, 'https://example.test/v1/chat/completions');
    assert.equal(body.model, id);
    if (id === 'glm-5.4') assert.equal('enable_thinking' in body, false);
  }
});

test('智谱作为可用聊天模型返回，目录不返回密钥', async t => {
  const app = createApp(settings, { defaultModelId: settings.defaultModelId, models: settings.models.map(toPublicModel) });
  t.after(() => app.close());
  const response = await app.inject({ method: 'GET', url: '/models' });
  assert.doesNotMatch(response.body, /private-test-key|example.test/);
  const { models, creation } = response.json();
  assert.equal(settings.models.length, 4);
  const glm = models.find(m => m.id === 'glm-5.4');
  assert.equal(glm.available, true);
  assert.equal(glm.provider, 'zhipu');
  assert.equal(creation.image.defaultModelId, 'alibaba-image');
  assert.deepEqual(creation.image.models.map(m => m.available), [false, true]);
  assert.equal(creation.video.models[0].available, false);
});

test('千问限制参考图数量、适配像素上限并沿用 Go 图片保存接口', async t => {
  const tool = createGenerateImageTool(settings);
  assert.equal(tool.schema.safeParse({ prompt: 'test', referenceImageIndexes: [1,2,3,4] }).success, false);
  const mixed = createGenerateImageTool(loadSettings({
    ALIBABA_API_KEY: 'test', ALIBABA_BASE_URL: 'https://example.test/v1/',
    ALIBABA_IMAGE_MODEL: 'qwen-image-3.0', QWEN_3_8_FLASH_MODEL: 'qwen3.8-flash',
    BYTEDANCE_IMAGE_MODEL: 'seedream', BYTEDANCE_API_KEY: 'test',
    DEFAULT_IMAGE_MODEL_ID: 'bytedance-image',
  }));
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push([String(url), init.body && JSON.parse(init.body)]);
    return Response.json([[], { data: [{ url: 'https://example.test/image.png' }] }, { imageIndex: 1, prompt: 'test', url: '/saved' }][calls.length - 1]);
  });
  await mixed.invoke({ prompt: 'test', referenceImageIndexes: [] }, { context: {
    imageService: { runId: 'e5145fbb-27f7-4483-81e7-46499e9ce6f5', historyToken: 'test' },
    imageOptions: { modelId: 'alibaba-image', aspectRatio: '16:9', resolution: '2K', watermark: false },
  } });
  assert.equal(calls[1][0], 'https://example.test/v1/images/generations');
  assert.equal(calls[1][1].size, '2688x1512');
  assert.equal(calls[1][1].response_format, 'url');
  assert.deepEqual(calls[2][1], { prompt: 'test', referenceImageIndexes: [], url: 'https://example.test/image.png' });
});
