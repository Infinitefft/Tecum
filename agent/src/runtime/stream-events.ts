import { AIMessage, AIMessageChunk, ToolMessage, type BaseMessage } from '@langchain/core/messages';
import { Command } from '@langchain/langgraph';
import { z } from 'zod';
import type { ChatAgent } from '../agents/chat.js';
import type { AgentEvent, JsonValue, RunInput } from '../protocol.js';
import { serializeContext } from '../memory/messages.js';
import { getTurnTime } from '../tools/get-turn-time.js';
import { projectToolResult } from '../tools/presentation.js';
import { extractContentDelta, extractThinkingDelta } from './models.js';

// 当前锁定版本的模型节点名；框架细节只留在 Runtime，不进入前端协议。
const MODEL_NODE = 'model_request';

const STREAM_MODES: Array<'messages' | 'updates'> = [
  'messages',
  'updates',
];

const TOOL_DISPLAY_NAMES: Readonly<Record<string, string>> = {
  generate_image: '生成图片',
  web_search: '搜索网页',
  web_fetch: '读取网页',
  knowledge_search: '检索知识库',
  ask_user: '询问用户',
};

// 每个执行段独占这份累积状态；暂停恢复时仅接续已发正文和未结束工具。
export interface StreamState {
  content: string;
  thinking: string;
  outputTruncated: boolean;
  hasFinalAnswer: boolean;
  finalContext?: JsonValue[];
  contextTruncated: boolean;
  activeTools: Map<string, string>;
}

/** 框架消息和步骤更新在此转换；Run 的超时、暂停和最终收尾仍由 Runtime 管理。 */
export async function* streamAgentEvents(
  agent: ChatAgent,
  input: RunInput,
  signal: AbortSignal,
  state: StreamState,
): AsyncGenerator<AgentEvent> {
  const runId = input.run_id;
  // 从原始输入取本轮问题，不读取压缩摘要；暂停恢复仍使用该 Run 最初的问题。
  const originalMessage = input.messages.at(-1);
  // stream() 真正启动 Agent Loop；不用手动执行 Tool 或回填 ToolMessage。
  const events = await agent.stream(
    input.resume ? new Command({
      resume: { [input.resume.interactionId]: { answers: input.resume.answers } },
    }) : {
      messages: input.contextMessages ?? input.messages,
    },
    {
      // messages 接收文本片段，updates 接收完整步骤结果。
      streamMode: STREAM_MODES,
      configurable: {
        thread_id: input.run_id,
      },
      context: {
        ...(input.image_options ? { imageOptions: input.image_options } : {}),
        ...(input.imageService ? { imageService: input.imageService } : {}),
        ...(originalMessage?.role === 'user' ? { originalQuestion: originalMessage.content } : {}),
        ...(input.input_message_created_at === undefined ? {} : { inputMessageCreatedAt: input.input_message_created_at }),
        ...(input.user_id === undefined ? {} : { userId: input.user_id }),
        onContextTruncated() { state.contextTruncated = true; },
        captureMessages(messages: BaseMessage[]) {
          // 先完成 JSON 编码转换，去掉可选的 undefined 字段，并在成功终态前发现编码错误。
          state.finalContext = z.array(z.json()).parse(
            JSON.parse(JSON.stringify(serializeContext(messages))),
          );
        },
      },
      // 外部取消或 Run 超时时，框架停止后续模型与工具调用。
      signal,
      // 图步数还包括 Middleware，不能直接等于模型调用次数；业务上限由 Middleware 控制。
      recursionLimit: 50,
    },
  );

  for await (const [mode, data] of events) {
    // 消费者可能在上一次 yield 后取消，不再发送框架已缓冲的内容。
    signal.throwIfAborted();

    if (mode === 'messages') {
      // messages 模式提供消息片段和产生它的节点信息。
      const [message, metadata] = data;

      // 排除 Middleware 产生的内部提示，只显示模型节点的正文。
      if (metadata.langgraph_node !== MODEL_NODE) {
        continue;
      }

      // isInstance() 是 LangChain 的消息类型判断，不把 ToolMessage 当成正文。
      if (
        !AIMessage.isInstance(message) &&
        !AIMessageChunk.isInstance(message)
      ) {
        continue;
      }

      // 分别处理同一分片里的思考、正文和工具信息。
      const reasoning = extractThinkingDelta(message);
      if (reasoning) {
        state.thinking += reasoning;
        yield { type: 'thinking.delta', runId, payload: { delta: reasoning } };
      }
      const finishReason = message.response_metadata.finish_reason;
      if (finishReason === 'length') state.outputTruncated = true;
      const hasToolCalls = (message.tool_calls?.length ?? 0) > 0 ||
        (AIMessageChunk.isInstance(message) && (message.tool_call_chunks?.length ?? 0) > 0);
      if (state.thinking && (extractContentDelta(message) || hasToolCalls || finishReason)) {
        yield { type: 'thinking.completed', runId, payload: {
          content: state.thinking, status: state.outputTruncated ? 'failed' : 'completed',
        } };
        state.thinking = '';
      }
      // 正文过滤不接收 reasoning 或工具结果内容。
      const delta = extractContentDelta(message);
      if (!delta) {
        continue;
      }

      state.content += delta;

      yield {
        type: 'content.delta',
        runId,
        payload: {
          delta,
        },
      };

      continue;
    }

    // updates 按节点提供状态变化，Middleware 的更新可能带出旧消息。
    for (const [node, update] of Object.entries(data)) {
      if (node === '__interrupt__') continue;
      for (const message of update.messages ?? []) {
        // 只从模型节点登记新调用，避免 Middleware 重放旧消息时重复发 tool.started。
        if (node === MODEL_NODE && AIMessage.isInstance(message)) {
          if (message.response_metadata.finish_reason === 'length') state.outputTruncated = true;
          if (state.thinking) {
            yield { type: 'thinking.completed', runId, payload: {
              content: state.thinking, status: state.outputTruncated ? 'failed' : 'completed',
            } };
            state.thinking = '';
          }
          const calls = message.tool_calls ?? [];

          state.hasFinalAnswer =
            // 仍要求调用工具，就还不是最终答复。
            calls.length === 0 &&
            // 参数解析失败也不能算完成。
            (message.invalid_tool_calls?.length ?? 0) === 0 &&
            // 空回复不能被当成成功。
            extractContentDelta(message).trim().length > 0;

          for (const call of calls) {
            // 使用模型提供的真实 ID，才能和后面的 ToolMessage 对应。
            if (!call.id) {
              throw new Error('Tool call is missing its id');
            }

            // 静默工具仍由框架执行并保存 ToolMessage，只跳过前端展示事件。
            if (call.name === getTurnTime.name) continue;

            state.activeTools.set(call.id, call.name);

            yield {
              type: 'tool.started',
              runId,
              payload: {
                toolCallId: call.id,
                name: call.name,
                displayName: TOOL_DISPLAY_NAMES[call.name] ?? call.name,
                // 完整步骤更新已经拼好了流式 Tool Call 参数。
                args: call.args,
              },
            };
          }
        }

        // ToolMessage 是另一类消息，必须在 AIMessage 分支之外处理。
        // 参数校验或调用上限产生的失败也会出现在 updates 中。
        if (!ToolMessage.isInstance(message)) {
          continue;
        }

        // 用调用 ID 关联，不按工具名猜测。
        const toolCallId = message.tool_call_id;
        const name = state.activeTools.get(toolCallId);
        if (!name) {
          // 已完成的历史消息可能被 Middleware 再次带出，不能重复发送终态。
          continue;
        }
        // 删除后，这次调用只会发出一次完成或失败事件。
        state.activeTools.delete(toolCallId);

        if (message.status === 'error') {
          // Tool 失败先交给模型恢复，不在这里把整个 Run 标成失败。
          yield toolFailed(runId, toolCallId, name, '工具执行失败');
        } else {
          // 完整结果仍由框架交给模型；前端只接收标题、URL 等展示数据。
          const result = projectToolResult(name, message);
          yield {
            type: 'tool.completed',
            runId,
            payload: {
              toolCallId,
              name,
              summary: result.summary,
              result: result.result,
            },
          };
        }
      }
    }
  }

}

/** 工具自身失败和 Run 中断共用同一种事件，避免两处返回结构不一致。 */
export function toolFailed(
  runId: string,
  toolCallId: string,
  name: string,
  message: string,
): AgentEvent {
  return {
    type: 'tool.failed',
    runId,
    payload: {
      toolCallId,
      name,
      error: { code: 'TOOL_EXECUTION_FAILED', message, retryable: false },
    },
  };
}
