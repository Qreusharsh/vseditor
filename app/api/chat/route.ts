import { NextRequest, NextResponse } from "next/server";
import {
  getDefaultOllamaModel,
  getOllamaBaseUrl,
  getOllamaOfflineMessage,
  isCloudWithoutOllama,
  isOllamaConnectionError,
} from "@/lib/ollama";
import { currentUser } from "@/modules/auth/actions";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

interface ActiveFileContext {
  name: string;
  content: string;
}

interface ChatRequest {
  message: string;
  history?: ChatMessage[];
  model?: string;
  mode?: "chat" | "review" | "fix" | "optimize";
  stream?: boolean;
  activeFile?: ActiveFileContext;
}

const SYSTEM_PROMPT = `You are a helpful AI coding assistant. You help developers with:
- Code explanations and debugging
- Best practices and architecture advice
- Writing clean, efficient code
- Troubleshooting errors
- Code reviews and optimizations

Always provide clear, practical answers. Use proper markdown code formatting when showing examples.`;

const MODE_PROMPTS: Record<string, string> = {
  review:
    "Focus on code review: correctness, security, readability, maintainability, and performance.",
  fix: "Focus on diagnosing root causes and giving a minimal, accurate fix.",
  optimize:
    "Focus on concrete performance optimizations and algorithmic/rendering improvements.",
};

const MAX_ACTIVE_FILE_CHARS = 12000;

function buildMessages(
  message: string,
  history: ChatMessage[],
  mode?: string,
  activeFile?: ActiveFileContext
) {
  const systemParts = [SYSTEM_PROMPT];
  if (mode && MODE_PROMPTS[mode]) {
    systemParts.push(MODE_PROMPTS[mode]);
  }

  let userContent = message.trim();
  if (activeFile?.name && typeof activeFile.content === "string") {
    const truncated =
      activeFile.content.length > MAX_ACTIVE_FILE_CHARS
        ? `${activeFile.content.slice(0, MAX_ACTIVE_FILE_CHARS)}\n// ... (truncated)`
        : activeFile.content;
    userContent = `Current open file: \`${activeFile.name}\`\n\`\`\`\n${truncated}\n\`\`\`\n\n${userContent}`;
  }

  return [
    { role: "system", content: systemParts.join("\n\n") },
    ...history,
    { role: "user", content: userContent },
  ];
}

export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user?.id) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 }
    );
  }

  let body: ChatRequest;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const {
    message,
    history = [],
    model,
    mode = "chat",
    stream = false,
    activeFile,
  } = body;

  if (!message || typeof message !== "string" || !message.trim()) {
    return NextResponse.json(
      { error: "Message is required and must be a non-empty string" },
      { status: 400 }
    );
  }

  const validHistory: ChatMessage[] = Array.isArray(history)
    ? history
        .filter(
          (msg): msg is ChatMessage =>
            Boolean(msg) &&
            typeof msg === "object" &&
            (msg.role === "user" || msg.role === "assistant") &&
            typeof msg.content === "string"
        )
        .slice(-10)
    : [];

  const sanitizedActiveFile =
    activeFile &&
    typeof activeFile.name === "string" &&
    typeof activeFile.content === "string"
      ? { name: activeFile.name, content: activeFile.content }
      : undefined;

  const selectedModel =
    typeof model === "string" && model.trim()
      ? model.trim()
      : getDefaultOllamaModel();
  if (message.length > 20_000) {
    return NextResponse.json(
      { error: "Message is too long (max 20,000 characters)" },
      { status: 413 }
    );
  }

  const baseUrl = getOllamaBaseUrl();

  if (isCloudWithoutOllama()) {
    return NextResponse.json(
      {
        error: "AI chat is not configured on this deployment",
        code: "OLLAMA_NOT_CONFIGURED",
        details: getOllamaOfflineMessage(baseUrl, selectedModel),
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }

  const messages = buildMessages(message, validHistory, mode, sanitizedActiveFile);

  try {
    const response = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: selectedModel,
        messages,
        stream: Boolean(stream),
        keep_alive: "10m",
        options: {
          temperature: 0.7,
          top_p: 0.9,
          num_predict: 1024,
        },
      }),
      signal: AbortSignal.timeout(60000),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      return NextResponse.json(
        {
          error: `Ollama returned HTTP ${response.status}`,
          details:
            errorText ||
            `Make sure model "${selectedModel}" is pulled in Ollama (run: ollama pull ${selectedModel}).`,
          timestamp: new Date().toISOString(),
        },
        { status: 502 }
      );
    }

    if (stream && response.body) {
      const decoder = new TextDecoder();
      const encoder = new TextEncoder();
      const upstreamReader = response.body.getReader();

      const readable = new ReadableStream({
        async start(controller) {
          let buffer = "";
          try {
            while (true) {
              const { value, done } = await upstreamReader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });
              const lines = buffer.split("\n");
              buffer = lines.pop() ?? "";

              for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed) continue;
                try {
                  const chunk = JSON.parse(trimmed) as {
                    message?: { content?: string };
                    error?: string;
                  };
                  if (chunk.error) {
                    controller.error(new Error(chunk.error));
                    return;
                  }
                  const text = chunk.message?.content;
                  if (text) {
                    controller.enqueue(encoder.encode(text));
                  }
                } catch {
                  // Skip partial/non-JSON lines
                }
              }
            }

            if (buffer.trim()) {
              try {
                const chunk = JSON.parse(buffer.trim()) as {
                  message?: { content?: string };
                };
                const text = chunk.message?.content;
                if (text) {
                  controller.enqueue(encoder.encode(text));
                }
              } catch {
                // Ignore trailing fragment
              }
            }
            controller.close();
          } catch (streamError) {
            controller.error(streamError);
          } finally {
            upstreamReader.releaseLock();
          }
        },
      });

      return new Response(readable, {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          "X-Ollama-Model": selectedModel,
        },
      });
    }

    const data: {
      message?: { content?: string };
      eval_count?: number;
      model?: string;
    } = await response.json();

    const content = data.message?.content?.trim();
    if (!content) {
      return NextResponse.json(
        {
          error: "Ollama returned an empty response",
          details: `Check that model "${selectedModel}" is ready in Ollama.`,
          timestamp: new Date().toISOString(),
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      response: content,
      model: data.model || selectedModel,
      tokens: data.eval_count,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    const offline = isOllamaConnectionError(error);
    if (offline) {
      console.warn(`Chat API skipped: Ollama unreachable at ${baseUrl}`);
    } else {
      console.error("Chat API Error:", error);
    }
    return NextResponse.json(
      {
        error: offline
          ? `Ollama service is unreachable at ${baseUrl}`
          : "Failed to generate AI response",
        code: offline ? "OLLAMA_UNREACHABLE" : "CHAT_FAILED",
        details: offline
          ? getOllamaOfflineMessage(baseUrl, selectedModel)
          : error instanceof Error
          ? error.message
          : "Unknown error",
        timestamp: new Date().toISOString(),
      },
      { status: offline ? 503 : 500 }
    );
  }
}
