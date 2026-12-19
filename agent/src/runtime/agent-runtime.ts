import type { ChatOpenAI } from '@langchain/openai';
import { z } from 'zod';
import { askUser, validateAnswers } from '../tools/ask-user.js';
import { createChatAgents } from '../agents/chat.js';
import { createImageAgents } from '../agents/image.js';
import { createTextTasks } from '../tasks/text.js';
import { estimateTokens, isContextLimitError } from '../memory/compaction.js';
import { toPublicModel, type Settings } from '../config.js';
import { buildModelClients } from './models.js';
import { supportsImage } from '../generation.js';
import { streamAgentEvents, toolFailed, type StreamState } from './stream-events.js';
import { runFailed, type AgentError, type AgentEvent, type AgentRuntime, type RunInput, type JsonValue } from '../protocol.js';

/** 初始化可复用的 Agent，返回符合 HTTP 层契约的 Runtime 对象。 */
export function createAgentRuntime(
  settings: Settings,
  clients: Map<string, ChatOpenAI> = buildModelClients(settings),
): AgentRuntime {
  const summaryClients = buildModelClients(settings, true);
  const chat = createChatAgents(settings, clients, summaryClients);
  const { agents, compactions, fixedInputTokens } = chat;
  const imageAgents = createImageAgents(settings, clients, summaryClients);
  // 框架保存执行检查点；这里仅保留跨 SSE 请求的展示累积值和恢复身份。
  const runs = new Map<string, {
    input: RunInput;
    content: string;
    activeTools: Map<string, string>;
    contextTruncated: boolean;
    remainingMs: number;
    busy: boolean;
    controller?: AbortController;
    interaction?: { id: string; questions: z.infer<typeof askUser.schema>['questions'] };
  }>();

  async function discardRun(runId: string, finished = false) {
    const saved = runs.get(runId);
    if (!saved) return;
    // 活跃执行先取消，由它的 finally 在框架停止写检查点后清理。
    if (!finished && saved.busy && saved.controller) {
      saved.controller.abort();
      return;
    }
    runs.delete(runId);
    const checkpointer = (saved.input.type === 'creation' ? imageAgents : agents).get(saved.input.model_id)?.checkpointer;
    if (checkpointer && typeof checkpointer !== 'boolean') await checkpointer.deleteThread(runId);
  }
  return {
    ...createTextTasks(summaryClients),
    async close() {
      for (const runId of runs.keys()) await discardRun(runId);
      await chat.close();
    },
    discardRun,
    prepareResume(request) {
      const saved = runs.get(request.run_id);
      if (!saved || !saved.interaction || saved.busy || saved.input.user_id !== request.user_id
        || saved.input.thread_id !== request.thread_id || saved.interaction?.id !== request.interaction_id) {
        throw new Error('交互已失效或已处理');
      }
      const response = validateAnswers(saved.interaction.questions, { answers: request.answers });
      // 同步占用，两个 HTTP 请求不能同时恢复同一检查点。
      saved.busy = true;
      delete saved.controller;
      return { ...saved.input, resume: { interactionId: request.interaction_id, answers: response.answers } };
    },
    defaultModelId: settings.defaultModelId,
    models: settings.models.map(toPublicModel),
    contextUsage(modelId, messages) {
      const config = settings.models.find((entry) => entry.id === modelId);
      if (!config) throw new Error('Model not available');
      // 与压缩阈值共用估算口径，包含主提示词与工具定义；不调用模型。
      const usedTokens = fixedInputTokens + estimateTokens(messages.map((message) => message.toDict()));
      return { modelId, contextWindow: config.contextWindow, usedTokens,
        autoCompactTokenLimit: config.autoCompactTokenLimit,
        remainingTokens: Math.max(0, config.contextWindow - usedTokens) };
    },
    async compact(modelId, messages, signal) {
      const compaction = compactions.get(modelId);
      if (!compaction) throw new Error('Model not available');
      return compaction.compact(messages, { signal, context: {} }, true);
    },

    /** 执行一次请求，转换领域事件，并响应调用方取消或运行超时。 */
    async *stream(
      input: RunInput,
      externalSignal?: AbortSignal,
    ): AsyncGenerator<AgentEvent> {
      const runId = input.run_id;
      const agent = (input.type === 'creation' ? imageAgents : agents).get(input.model_id);
      if (input.type === 'creation') {
        const generation = settings.generation;
        const model = generation?.image.models.find((entry) => entry.id === generation.image.defaultModelId);
        if (!generation || !model || !generation.platforms[model.platform].apiKey) {
          yield runFailed(runId, 'IMAGE_MODEL_NOT_CONFIGURED', '请先配置图片生成模型和对应厂商密钥', false);
          return;
        }
        if (!supportsImage(model)) {
          yield runFailed(runId, 'IMAGE_PROVIDER_NOT_SUPPORTED', '当前尚未接入该厂商的生图接口', false);
          return;
        }
      }

      if (!agent) {
        yield runFailed(
          runId,
          'MODEL_NOT_AVAILABLE',
          '所选模型不可用',
          false,
        );
        // 模型不存在时直接结束，不能继续启动 Agent。
        return;
      }

      if (!input.resume && runs.has(runId)) {
        yield runFailed(runId, 'AGENT_RUN_ACTIVE', '本次任务已在执行', false);
        return;
      }
      if (!input.resume) runs.set(runId, {
        input, content: '', activeTools: new Map<string, string>(), contextTruncated: false,
        remainingMs: settings.runTimeoutMs, busy: true,
      });
      const saved = runs.get(runId);
      if (!saved) {
        yield runFailed(runId, 'INTERACTION_NOT_AVAILABLE', '交互已失效，请重新发送任务', false);
        return;
      }
      // 状态属于本次执行；Agent 实例按模型复用，但不能共享正文或捕获回调。
      const state: StreamState = {
        content: saved.content,
        thinking: '',
        outputTruncated: false,
        hasFinalAnswer: false,
        contextTruncated: saved.contextTruncated,
        activeTools: saved.activeTools,
      };
      let failure: AgentError | undefined;
      let paused = false;

      // 将一次 Run 的取消信号交给框架，再由 Tool 传给实际的 fetch。
      const controller = new AbortController();
      saved.controller = controller;

      // any() 合并调用方取消与内部取消，保留最先触发取消的 reason。
      const signal = externalSignal
        ? AbortSignal.any([externalSignal, controller.signal])
        : controller.signal;

      // 同一个 Run 累计执行时间，等待用户期间不消耗执行预算。
      const segmentStartedAt = Date.now();
      let timeoutTriggered = false;
      const timeout = setTimeout(() => {
        timeoutTriggered = true;
        controller.abort();
      }, Math.max(1, saved.remainingMs));

      try {
        // 已经取消的请求不再启动模型；异常统一交给 catch 收尾。
        signal.throwIfAborted();

        yield { type: input.resume ? 'run.resumed' : 'run.started', runId,
          payload: { modelId: input.model_id } };
        if (!input.resume) yield { type: 'content.started', runId, payload: { format: 'markdown' } };
        signal.throwIfAborted();

        yield* streamAgentEvents(agent, input, signal, state);

        // 即使底层流正常关闭，也不能把已经取消的执行标记为成功。
        signal.throwIfAborted();

        const snapshot = await agent.graph.getState({ configurable: { thread_id: runId } });
        signal.throwIfAborted();
        const pending = snapshot.tasks.flatMap((task) => task.interrupts)[0];
        if (pending) {
          if (!pending.id) throw new Error('Interrupt omitted its id');
          const { questions } = askUser.schema.parse(pending.value);
          saved.content = state.content;
          saved.contextTruncated = state.contextTruncated;
          saved.remainingMs -= Date.now() - segmentStartedAt;
          saved.interaction = { id: pending.id, questions };
          paused = true;
          // 一个暂停事件结束当前 SSE 段，业务 Run 仍未结束。
        }

        // 除有效答复和工具终态外，还必须取得最终上下文，供后续持久化使用。
        if (!paused && (state.outputTruncated || !state.hasFinalAnswer || state.activeTools.size > 0 || state.finalContext === undefined)) {
          failure = {
            code: 'AGENT_INCOMPLETE_RESPONSE',
            message: 'Agent 未生成有效的最终答复',
            retryable: false,
          };
        }
      } catch (error) {
        const errorName = error instanceof Error ? error.name : 'UnknownError';

        // 优先看 Run 的信号，避免底层 AbortError 被工具包装后误判成普通异常。
        if (signal.aborted) {
          // 区分执行超时和显式取消；等待用户不在计时范围内。
          const timedOut =
            timeoutTriggered &&
            signal.reason === controller.signal.reason;

          failure = {
            code: timedOut ? 'AGENT_RUN_TIMEOUT' : 'AGENT_RUN_CANCELLED',
            message: timedOut ? 'Agent 执行超时' : 'Agent 执行已取消',
            retryable: timedOut,
          };
        } else if (
          errorName === 'ModelCallLimitMiddlewareError' ||
          errorName === 'GraphRecursionError'
        ) {
          failure = {
            code: 'AGENT_CALL_LIMIT',
            message: 'Agent 已达到本轮调用上限',
            retryable: false,
          };
        } else if (isContextLimitError(error)) {
          failure = { code: 'AGENT_CONTEXT_LIMIT', message: '上下文仍超过模型限制，请缩短输入或手动压缩后重试', retryable: false };
        } else {
          failure = {
            code: 'AGENT_EXECUTION_FAILED',
            message: 'Agent 执行失败',
            retryable: true,
          };
        }

        // 主动停止不是服务故障；其他错误也只记录安全字段，不打印原始异常。
        if (failure.code !== 'AGENT_RUN_CANCELLED') {
          console.error('Agent run failed', { runId, errorName });
        }
      } finally {
        // 正常结束、异常或消费者提前结束迭代时，都释放计时器。
        clearTimeout(timeout);
        // 同时通知仍在等待的模型或网络请求停止工作。
        controller.abort();
        if (!paused) await discardRun(runId, true);
      }

      if (state.thinking) {
        yield { type: 'thinking.completed', runId, payload: {
          content: state.thinking,
          status: failure?.code === 'AGENT_RUN_CANCELLED' ? 'cancelled' : failure ? 'failed' : 'completed',
        } };
      }

      if (paused && saved.interaction) {
        // 先结束框架迭代和计时器，再开放恢复入口。
        saved.busy = false;
        yield { type: 'run.paused', runId, payload: {
          interactionId: saved.interaction.id,
          questions: JSON.parse(JSON.stringify(saved.interaction.questions)) as JsonValue,
        } };
        return;
      }

      if (failure) {
        // Run 中断时补齐未完成工具的终态，前端卡片不能一直停留在“调用中”。
        for (const [toolCallId, name] of state.activeTools) {
          yield toolFailed(runId, toolCallId, name, '本次运行已终止，工具未完成');
        }
      }

      yield {
        type: 'content.completed',
        runId,
        payload: {
          // 即使失败，也保留用户已经看到的部分正文。
          content: state.content,
          format: 'markdown',
          status: failure ? 'failed' : 'completed',
          error: failure ? { ...failure } : null,
        },
      };

      // 每轮只产生一种 Run 终态，HTTP 层不需要了解框架内部的失败类型。
      if (failure) {
        yield runFailed(runId, failure.code, failure.message, failure.retryable);
      } else {
        yield {
          type: 'run.completed', runId,
          // 内部上下文由 Go 保存，不进入前端的消息完成事件。
          payload: { agentContext: state.finalContext ?? null, contextTruncated: state.contextTruncated },
        };
      }
    },
  };
}
