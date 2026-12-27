"use client";

import type React from "react";
import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Loader2,
  Send,
  User,
  Copy,
  Check,
  X,
  Code,
  Sparkles,
  MessageSquare,
  RefreshCw,
  Settings,
  Zap,
  Brain,
  Search,
  Filter,
  Download,
  FileCode2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuCheckboxItem,
} from "@/components/ui/dropdown-menu";
import "katex/dist/katex.min.css";
import Image from "next/image";
import { toast } from "sonner";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  id: string;
  timestamp: string;
  type?: "chat" | "code_review" | "suggestion" | "error_fix" | "optimization";
  tokens?: number;
  model?: string;
  isError?: boolean;
}

interface ActiveFileContext {
  name: string;
  content: string;
}

interface AIChatSidePanelProps {
  isOpen: boolean;
  onClose: () => void;
  activeFile?: ActiveFileContext;
  playgroundId?: string;
}

const FALLBACK_MODELS = [
  "codellama:latest",
  "qwen2.5-coder:latest",
  "deepseek-coder:latest",
  "llama3.2:latest",
];

const MessageTypeIndicator: React.FC<{
  type?: string;
  model?: string;
  tokens?: number;
}> = ({ type, model, tokens }) => {
  const getTypeConfig = (value?: string) => {
    switch (value) {
      case "code_review":
        return { icon: Code, color: "text-blue-400", label: "Code Review" };
      case "suggestion":
        return {
          icon: Sparkles,
          color: "text-purple-400",
          label: "Suggestion",
        };
      case "error_fix":
        return { icon: RefreshCw, color: "text-red-400", label: "Error Fix" };
      case "optimization":
        return { icon: Zap, color: "text-yellow-400", label: "Optimization" };
      default:
        return { icon: MessageSquare, color: "text-zinc-400", label: "Chat" };
    }
  };

  const config = getTypeConfig(type);
  const Icon = config.icon;

  return (
    <div className="flex items-center justify-between gap-4 mb-2">
      <div className="flex items-center gap-1">
        <Icon className={cn("h-3 w-3", config.color)} />
        <span className={cn("text-xs font-medium", config.color)}>
          {config.label}
        </span>
      </div>
      <div className="flex items-center gap-2 text-xs text-zinc-500">
        {model && <span>{model}</span>}
        {tokens ? <span>{tokens} tokens</span> : null}
      </div>
    </div>
  );
};

function CodeBlock({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  const text = String(children).replace(/\n$/, "");

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Could not copy code");
    }
  };

  return (
    <div className="bg-zinc-950 border border-zinc-800 rounded-lg my-3 overflow-hidden">
      <div className="flex items-center justify-between px-3 py-1.5 bg-zinc-900 border-b border-zinc-800">
        <span className="text-[11px] text-zinc-400 font-mono">
          {className?.replace("language-", "") || "code"}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-100 transition-colors"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-green-400" />
              Copied
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              Copy
            </>
          )}
        </button>
      </div>
      <pre className="p-3 text-sm text-zinc-100 overflow-x-auto">
        <code className={className}>{text}</code>
      </pre>
    </div>
  );
}

export const AIChatSidePanel: React.FC<AIChatSidePanelProps> = ({
  isOpen,
  onClose,
  activeFile,
  playgroundId,
}) => {
  const storageKey = `vibecode-ai-chat:${playgroundId || "global"}`;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [chatMode, setChatMode] = useState<
    "chat" | "review" | "fix" | "optimize"
  >("chat");
  const [searchTerm, setSearchTerm] = useState("");
  const [filterType, setFilterType] = useState<string>("all");
  const [autoSave, setAutoSave] = useState(true);
  const [streamResponse, setStreamResponse] = useState(true);
  const [includeActiveFile, setIncludeActiveFile] = useState(true);
  const [availableModels, setAvailableModels] =
    useState<string[]>(FALLBACK_MODELS);
  const [ollamaOnline, setOllamaOnline] = useState<boolean | null>(null);
  const [model, setModel] = useState<string>("codellama:latest");

  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Load saved chat history from localStorage
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setMessages(parsed);
        }
      }
    } catch {
      // ignore corrupted storage
    }
  }, [storageKey]);

  // Persist chat history when autoSave is enabled
  useEffect(() => {
    if (!autoSave) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(messages.slice(-50)));
    } catch {
      // ignore quota errors
    }
  }, [messages, autoSave, storageKey]);

  // Check Ollama reachability and installed models when panel opens
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    fetch("/api/health")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.ollama) return;
        setOllamaOnline(Boolean(data.ollama.reachable));
        const installed: string[] = Array.isArray(data.ollama.models)
          ? data.ollama.models
          : [];
        if (installed.length > 0) {
          setAvailableModels(installed);
          setModel((current) =>
            installed.includes(current) ? current : installed[0]
          );
        } else if (data.ollama.defaultModel) {
          setModel(data.ollama.defaultModel);
        }
      })
      .catch(() => {
        if (active) setOllamaOnline(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen]);

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, 80);
    return () => clearTimeout(timeoutId);
  }, [messages, isLoading]);

  const getChatModePrompt = (mode: string, content: string) => {
    switch (mode) {
      case "review":
        return `Please review this code and provide detailed suggestions for improvement, including performance, security, and best practices:\n\n**Request:** ${content}`;
      case "fix":
        return `Please help fix issues in this code, including bugs, errors, and potential problems:\n\n**Problem:** ${content}`;
      case "optimize":
        return `Please analyze this code for performance optimizations and suggest improvements:\n\n**Code to optimize:** ${content}`;
      default:
        return content;
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isLoading) return;

    const messageType: ChatMessage["type"] =
      chatMode === "chat"
        ? "chat"
        : chatMode === "review"
        ? "code_review"
        : chatMode === "fix"
        ? "error_fix"
        : "optimization";

    const userMessage: ChatMessage = {
      role: "user",
      content: trimmed,
      timestamp: new Date().toISOString(),
      id: `u-${Date.now()}`,
      type: messageType,
    };

    const historyPayload = messages
      .filter((msg) => !msg.isError)
      .slice(-10)
      .map((msg) => ({ role: msg.role, content: msg.content }));

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setIsLoading(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: getChatModePrompt(chatMode, trimmed),
          history: historyPayload,
          stream: streamResponse,
          mode: chatMode,
          model,
          activeFile:
            includeActiveFile && activeFile?.name ? activeFile : undefined,
        }),
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => null);
        const errorText = [
          errData?.error || `Request failed with HTTP ${response.status}.`,
          errData?.details,
        ]
          .filter(Boolean)
          .join("\n\n");

        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: errorText,
            timestamp: new Date().toISOString(),
            id: `e-${Date.now()}`,
            type: messageType,
            model,
            isError: true,
          },
        ]);
        return;
      }

      if (streamResponse && response.body) {
        const assistantId = `a-${Date.now()}`;
        const responseModel = response.headers.get("X-Ollama-Model") || model;
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: "",
            timestamp: new Date().toISOString(),
            id: assistantId,
            type: messageType,
            model: responseModel,
          },
        ]);

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let accumulated = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          accumulated += decoder.decode(value, { stream: true });
          const snapshot = accumulated;
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantId ? { ...msg, content: snapshot } : msg
            )
          );
        }

        if (!accumulated.trim()) {
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantId
                ? {
                    ...msg,
                    content: "No response received from Ollama.",
                    isError: true,
                  }
                : msg
            )
          );
        }
      } else {
        const data = await response.json();
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: data.response,
            timestamp: new Date().toISOString(),
            id: `a-${Date.now()}`,
            type: messageType,
            tokens: data.tokens,
            model: data.model || model,
          },
        ]);
      }
    } catch (error) {
      console.error("Error sending message:", error);
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content:
            error instanceof Error
              ? `Connection error: ${error.message}`
              : "Unable to reach the AI chat endpoint.",
          timestamp: new Date().toISOString(),
          id: `e-${Date.now()}`,
          isError: true,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const clearMessages = () => {
    setMessages([]);
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // ignore
    }
  };

  const exportChat = () => {
    const chatData = {
      messages,
      timestamp: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(chatData, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ai-chat-${new Date().toISOString().split("T")[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const filteredMessages = messages
    .filter((msg) => filterType === "all" || msg.type === filterType)
    .filter(
      (msg) =>
        !searchTerm ||
        msg.content.toLowerCase().includes(searchTerm.toLowerCase())
    );

  return (
    <TooltipProvider>
      <>
        <div
          className={cn(
            "fixed inset-0 bg-black/50 backdrop-blur-sm z-40 transition-opacity duration-300",
            isOpen ? "opacity-100" : "opacity-0 pointer-events-none"
          )}
          onClick={onClose}
        />

        <div
          className={cn(
            "fixed right-0 top-0 h-full w-full max-w-3xl bg-zinc-950 border-l border-zinc-800 z-50 flex flex-col transition-transform duration-300 ease-out shadow-2xl",
            isOpen ? "translate-x-0" : "translate-x-full"
          )}
        >
          {/* Header */}
          <div className="shrink-0 border-b border-zinc-800 bg-zinc-900/80 backdrop-blur-sm">
            <div className="flex items-center justify-between p-5">
              <div className="flex items-center gap-3">
                <div className="relative w-10 h-10 border border-zinc-700 rounded-full flex items-center justify-center">
                  <Image src="/logo.svg" alt="Logo" width={26} height={26} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-semibold text-zinc-100">
                      AI Assistant
                    </h2>
                    {ollamaOnline !== null && (
                      <span
                        className={cn(
                          "text-[10px] px-2 py-0.5 rounded-full border",
                          ollamaOnline
                            ? "border-green-700 text-green-400 bg-green-950/40"
                            : "border-amber-700 text-amber-400 bg-amber-950/40"
                        )}
                      >
                        {ollamaOnline ? "Ollama online" : "Ollama offline"}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-400">
                    {messages.length} message(s)
                    {includeActiveFile && activeFile?.name
                      ? ` • Context: ${activeFile.name}`
                      : ""}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
                    >
                      <Settings className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuCheckboxItem
                      checked={autoSave}
                      onCheckedChange={setAutoSave}
                    >
                      Auto-save conversations
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuCheckboxItem
                      checked={streamResponse}
                      onCheckedChange={setStreamResponse}
                    >
                      Stream responses
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuCheckboxItem
                      checked={includeActiveFile}
                      onCheckedChange={setIncludeActiveFile}
                    >
                      Include active file context
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={exportChat}>
                      <Download className="h-4 w-4 mr-2" />
                      Export Chat
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={clearMessages}>
                      Clear All Messages
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onClose}
                  className="h-8 w-8 p-0 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <Tabs
              value={chatMode}
              onValueChange={(value) =>
                setChatMode(value as "chat" | "review" | "fix" | "optimize")
              }
              className="px-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <TabsList className="grid grid-cols-4 w-full sm:w-auto">
                  <TabsTrigger value="chat" className="flex items-center gap-1">
                    <MessageSquare className="h-3 w-3" />
                    Chat
                  </TabsTrigger>
                  <TabsTrigger value="review" className="flex items-center gap-1">
                    <Code className="h-3 w-3" />
                    Review
                  </TabsTrigger>
                  <TabsTrigger value="fix" className="flex items-center gap-1">
                    <RefreshCw className="h-3 w-3" />
                    Fix
                  </TabsTrigger>
                  <TabsTrigger
                    value="optimize"
                    className="flex items-center gap-1"
                  >
                    <Zap className="h-3 w-3" />
                    Optimize
                  </TabsTrigger>
                </TabsList>

                <div className="flex items-center gap-2">
                  <select
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    aria-label="Select Ollama model"
                    className="bg-zinc-900/60 border border-zinc-800 rounded px-2 py-1 text-xs text-zinc-200 focus:outline-none"
                  >
                    {availableModels.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <div className="relative">
                    <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-zinc-500" />
                    <Input
                      placeholder="Search..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="pl-7 h-8 w-32 bg-zinc-800/50 border-zinc-700/50 text-zinc-100 text-xs"
                    />
                  </div>

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 w-8 p-0 text-zinc-300"
                      >
                        <Filter className="h-3 w-3" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => setFilterType("all")}>
                        All Messages
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setFilterType("chat")}>
                        Chat Only
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => setFilterType("code_review")}
                      >
                        Code Reviews
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => setFilterType("error_fix")}
                      >
                        Error Fixes
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => setFilterType("optimization")}
                      >
                        Optimizations
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            </Tabs>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto bg-zinc-950">
            <div className="p-5 space-y-5">
              {filteredMessages.length === 0 && !isLoading && (
                <div className="text-center text-zinc-500 py-12">
                  <div className="w-14 h-14 border border-zinc-800 rounded-full flex items-center justify-center mx-auto mb-4">
                    <Brain className="h-7 w-7 text-zinc-400" />
                  </div>
                  <h3 className="text-lg font-semibold mb-2 text-zinc-200">
                    Ask your local AI assistant
                  </h3>
                  <p className="text-sm text-zinc-400 max-w-md mx-auto leading-relaxed mb-6">
                    Powered by Ollama (`{model}`).{" "}
                    {ollamaOnline === false
                      ? "AI backend is offline — connect a public OLLAMA_BASE_URL on Vercel (or run Ollama locally) to chat."
                      : "Share questions about your code, errors, or optimizations."}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-w-lg mx-auto">
                    {[
                      "Review my active file for bugs",
                      "Explain how this component works",
                      "Optimize performance of this code",
                      "Add TypeScript error handling",
                    ].map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        onClick={() => setInput(suggestion)}
                        className="px-3 py-2 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-lg text-sm text-zinc-300 transition-colors text-left"
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {filteredMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={cn(
                    "flex items-start gap-3 group",
                    msg.role === "user" ? "justify-end" : "justify-start"
                  )}
                >
                  {msg.role === "assistant" && (
                    <div className="w-9 h-9 border border-zinc-800 rounded-full flex items-center justify-center shrink-0">
                      <Brain className="h-4 w-4 text-zinc-400" />
                    </div>
                  )}

                  <div
                    className={cn(
                      "max-w-[85%] rounded-xl shadow-sm",
                      msg.role === "user"
                        ? "bg-zinc-800 text-white p-3.5 rounded-br-sm"
                        : msg.isError
                        ? "bg-red-950/40 text-red-200 p-4 rounded-bl-sm border border-red-900/60"
                        : "bg-zinc-900/80 text-zinc-100 p-4 rounded-bl-sm border border-zinc-800/70"
                    )}
                  >
                    {msg.role === "assistant" && (
                      <MessageTypeIndicator
                        type={msg.type}
                        model={msg.model}
                        tokens={msg.tokens}
                      />
                    )}

                    <div className="prose prose-invert prose-sm max-w-none break-words">
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm, remarkMath]}
                        rehypePlugins={[rehypeKatex]}
                        components={{
                          code: ({ children, className }) => {
                            const isBlock =
                              Boolean(className) ||
                              String(children).includes("\n");
                            if (!isBlock) {
                              return (
                                <code className="bg-zinc-800 px-1 py-0.5 rounded text-xs">
                                  {children}
                                </code>
                              );
                            }
                            return (
                              <CodeBlock className={className}>
                                {children}
                              </CodeBlock>
                            );
                          },
                        }}
                      >
                        {msg.content || (isLoading ? "..." : "")}
                      </ReactMarkdown>
                    </div>

                    <div className="flex items-center justify-between mt-3 pt-2 border-t border-zinc-700/30">
                      <div className="text-[11px] text-zinc-500">
                        {new Date(msg.timestamp).toLocaleTimeString()}
                      </div>
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            void navigator.clipboard.writeText(msg.content);
                            toast.success("Copied message");
                          }}
                          className="h-6 w-6 p-0 text-zinc-400 hover:text-zinc-200"
                        >
                          <Copy className="h-3 w-3" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setInput(msg.content)}
                          className="h-6 w-6 p-0 text-zinc-400 hover:text-zinc-200"
                        >
                          <RefreshCw className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>
                  </div>

                  {msg.role === "user" && (
                    <Avatar className="h-9 w-9 border border-zinc-700 bg-zinc-800 shrink-0">
                      <AvatarFallback className="bg-zinc-700 text-zinc-300">
                        <User className="h-4 w-4" />
                      </AvatarFallback>
                    </Avatar>
                  )}
                </div>
              ))}

              {isLoading &&
                messages[messages.length - 1]?.role !== "assistant" && (
                  <div className="flex items-start gap-3 justify-start">
                    <div className="w-9 h-9 border border-zinc-800 rounded-full flex items-center justify-center">
                      <Brain className="h-4 w-4 text-zinc-400" />
                    </div>
                    <div className="bg-zinc-900/80 border border-zinc-800/70 p-4 rounded-xl rounded-bl-sm flex items-center gap-3">
                      <Loader2 className="h-4 w-4 animate-spin text-blue-400" />
                      <span className="text-sm text-zinc-300">
                        Thinking with {model}...
                      </span>
                    </div>
                  </div>
                )}

              <div ref={messagesEndRef} className="h-1" />
            </div>
          </div>

          {/* Input */}
          <form
            onSubmit={handleSendMessage}
            className="shrink-0 p-4 border-t border-zinc-800 bg-zinc-900/80 backdrop-blur-sm space-y-2"
          >
            {activeFile?.name && (
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <button
                  type="button"
                  onClick={() => setIncludeActiveFile((v) => !v)}
                  className={cn(
                    "inline-flex items-center gap-1.5 px-2 py-0.5 rounded border transition-colors",
                    includeActiveFile
                      ? "border-blue-700/60 bg-blue-950/40 text-blue-300"
                      : "border-zinc-700 bg-zinc-900 text-zinc-500"
                  )}
                >
                  <FileCode2 className="h-3 w-3" />
                  {includeActiveFile ? "Attached:" : "Attach:"} {activeFile.name}
                </button>
              </div>
            )}

            <div className="flex items-end gap-2">
              <div className="flex-1 relative">
                <Textarea
                  placeholder={
                    chatMode === "chat"
                      ? "Ask about your code or request changes..."
                      : chatMode === "review"
                      ? "Describe what to review..."
                      : chatMode === "fix"
                      ? "Describe the bug or error..."
                      : "Describe what to optimize..."
                  }
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                      void handleSendMessage(e);
                    }
                  }}
                  disabled={isLoading}
                  className="min-h-[44px] max-h-32 bg-zinc-800/50 border-zinc-700/50 text-zinc-100 placeholder-zinc-500 focus:border-blue-500 resize-none pr-16"
                  rows={1}
                />
                <div className="absolute right-2.5 bottom-2.5 pointer-events-none">
                  <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] text-zinc-500 bg-zinc-800 border border-zinc-700 rounded">
                    Ctrl+↵
                  </kbd>
                </div>
              </div>
              <Button
                type="submit"
                disabled={isLoading || !input.trim()}
                className="h-11 px-4 bg-blue-600 hover:bg-blue-700 text-white"
              >
                {isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </Button>
            </div>
          </form>
        </div>
      </>
    </TooltipProvider>
  );
};
