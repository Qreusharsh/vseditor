import { type NextRequest, NextResponse } from "next/server";
import {
  getDefaultOllamaModel,
  getOllamaBaseUrl,
  getOllamaOfflineMessage,
  isCloudWithoutOllama,
  isOllamaConnectionError,
} from "@/lib/ollama";
import { currentUser } from "@/modules/auth/actions";

interface CodeSuggestionRequest {
  fileContent: string;
  cursorLine: number;
  cursorColumn: number;
  suggestionType: string;
  fileName?: string;
}

interface CodeContext {
  language: string;
  framework: string;
  beforeContext: string;
  currentLine: string;
  afterContext: string;
  cursorPosition: { line: number; column: number };
  isInFunction: boolean;
  isInClass: boolean;
  isAfterComment: boolean;
  incompletePatterns: string[];
}

export async function POST(request: NextRequest) {
  const user = await currentUser();
  if (!user?.id) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 }
    );
  }

  let body: CodeSuggestionRequest;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { fileContent, cursorLine, cursorColumn, suggestionType, fileName } =
    body;

  if (
    typeof fileContent !== "string" ||
    !Number.isInteger(cursorLine) ||
    !Number.isInteger(cursorColumn) ||
    cursorLine < 0 ||
    cursorLine >= fileContent.split("\n").length ||
    cursorColumn < 0 ||
    typeof suggestionType !== "string" ||
    !suggestionType
  ) {
    return NextResponse.json(
      { error: "Invalid input parameters" },
      { status: 400 }
    );
  }

  if (fileContent.length > 100_000) {
    return NextResponse.json(
      { error: "File is too large for inline completion" },
      { status: 413 }
    );
  }

  const baseUrl = getOllamaBaseUrl();
  const model = getDefaultOllamaModel();

  if (isCloudWithoutOllama()) {
    return NextResponse.json(
      {
        error: "AI inline completions are not configured on this deployment",
        code: "OLLAMA_NOT_CONFIGURED",
        message: getOllamaOfflineMessage(baseUrl, model),
      },
      { status: 503 }
    );
  }

  try {
    const context = analyzeCodeContext(
      fileContent,
      cursorLine,
      cursorColumn,
      fileName
    );
    const prompt = buildPrompt(context, suggestionType);
    return await generateSuggestion(prompt, baseUrl, model);
  } catch (error: unknown) {
    const offline = isOllamaConnectionError(error);
    if (offline) {
      console.warn(`Code completion skipped: Ollama unreachable at ${baseUrl}`);
    } else {
      console.error("Code completion error:", error);
    }
    return NextResponse.json(
      {
        error: offline
          ? `Ollama service is unreachable at ${baseUrl}`
          : "Failed to generate code suggestion",
        code: offline ? "OLLAMA_UNREACHABLE" : "COMPLETION_FAILED",
        message: offline
          ? getOllamaOfflineMessage(baseUrl, model)
          : error instanceof Error
          ? error.message
          : "Unknown error",
      },
      { status: offline ? 503 : 502 }
    );
  }
}

function analyzeCodeContext(
  content: string,
  line: number,
  column: number,
  fileName?: string
): CodeContext {
  const lines = content.split("\n");
  const currentLine = lines[line] || "";

  const contextRadius = 10;
  const startLine = Math.max(0, line - contextRadius);
  const endLine = Math.min(lines.length, line + contextRadius);

  const beforeContext = lines.slice(startLine, line).join("\n");
  const afterContext = lines.slice(line + 1, endLine).join("\n");

  const language = detectLanguage(content, fileName);
  const framework = detectFramework(content);
  const isInFunction = detectInFunction(lines, line);
  const isInClass = detectInClass(lines, line);
  const isAfterComment = detectAfterComment(currentLine, column);
  const incompletePatterns = detectIncompletePatterns(currentLine, column);

  return {
    language,
    framework,
    beforeContext,
    currentLine,
    afterContext,
    cursorPosition: { line, column },
    isInFunction,
    isInClass,
    isAfterComment,
    incompletePatterns,
  };
}

function buildPrompt(context: CodeContext, suggestionType: string): string {
  return `You are an expert code completion assistant. Generate a ${suggestionType} suggestion.

Language: ${context.language}
Framework: ${context.framework}

Context:
${context.beforeContext}
${context.currentLine.substring(0, context.cursorPosition.column)}|CURSOR|${context.currentLine.substring(context.cursorPosition.column)}
${context.afterContext}

Analysis:
- In Function: ${context.isInFunction}
- In Class: ${context.isInClass}
- After Comment: ${context.isAfterComment}
- Incomplete Patterns: ${context.incompletePatterns.join(", ") || "None"}

Instructions:
1. Continue the code at |CURSOR|; return only the code to insert, without Markdown or explanations.
2. Keep the completion concise, syntactically valid, and consistent with the surrounding style.
3. Respect code after the cursor and do not duplicate it or code before the cursor.
4. Follow ${context.language} and ${context.framework} conventions.

Completion:`;
}

async function generateSuggestion(
  prompt: string,
  baseUrl: string,
  model: string
): Promise<Response> {
  const response = await fetch(`${baseUrl}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      prompt,
      stream: true,
      keep_alive: "10m",
      options: {
        temperature: 0.2,
        num_ctx: 512,
        num_predict: 48,
        stop: ["\n\n", "```"],
      },
    }),
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    throw new Error(
      `AI service error (${response.status}): ${errorText || response.statusText}`
    );
  }

  if (!response.body) {
    throw new Error("AI service returned no completion stream");
  }

  return new Response(response.body, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Ollama-Model": model,
    },
  });
}

function detectLanguage(content: string, fileName?: string): string {
  if (fileName) {
    const ext = fileName.split(".").pop()?.toLowerCase();
    const extMap: Record<string, string> = {
      ts: "TypeScript",
      tsx: "TypeScript React",
      js: "JavaScript",
      jsx: "JavaScript React",
      vue: "Vue",
      html: "HTML",
      css: "CSS",
      scss: "SCSS",
      json: "JSON",
      py: "Python",
      java: "Java",
      go: "Go",
      rs: "Rust",
      php: "PHP",
    };
    if (ext && extMap[ext]) return extMap[ext];
  }

  if (content.includes("interface ") || content.includes(": string"))
    return "TypeScript";
  if (content.includes("def ") || content.includes("import ")) return "Python";
  if (content.includes("func ") || content.includes("package ")) return "Go";

  return "JavaScript";
}

function detectFramework(content: string): string {
  if (content.includes("import React") || content.includes("useState"))
    return "React";
  if (content.includes("import Vue") || content.includes("<template>"))
    return "Vue";
  if (content.includes("@angular/") || content.includes("@Component"))
    return "Angular";
  if (content.includes("next/") || content.includes("getServerSideProps"))
    return "Next.js";
  if (content.includes("hono")) return "Hono";
  if (content.includes("express")) return "Express";

  return "None";
}

function detectInFunction(lines: string[], currentLine: number): boolean {
  for (let i = currentLine - 1; i >= 0; i--) {
    const line = lines[i];
    if (line?.match(/^\s*(function|def|const\s+\w+\s*=|let\s+\w+\s*=)/))
      return true;
    if (line?.match(/^\s*}/)) break;
  }
  return false;
}

function detectInClass(lines: string[], currentLine: number): boolean {
  for (let i = currentLine - 1; i >= 0; i--) {
    const line = lines[i];
    if (line?.match(/^\s*(class|interface)\s+/)) return true;
  }
  return false;
}

function detectAfterComment(line: string, column: number): boolean {
  const beforeCursor = line.substring(0, column);
  return /\/\/.*$/.test(beforeCursor) || /#.*$/.test(beforeCursor);
}

function detectIncompletePatterns(line: string, column: number): string[] {
  const beforeCursor = line.substring(0, column);
  const patterns: string[] = [];

  if (/^\s*(if|while|for)\s*\($/.test(beforeCursor.trim()))
    patterns.push("conditional");
  if (/^\s*(function|def)\s*$/.test(beforeCursor.trim()))
    patterns.push("function");
  if (/\{\s*$/.test(beforeCursor)) patterns.push("object");
  if (/\[\s*$/.test(beforeCursor)) patterns.push("array");
  if (/=\s*$/.test(beforeCursor)) patterns.push("assignment");
  if (/\.\s*$/.test(beforeCursor)) patterns.push("method-call");

  return patterns;
}
