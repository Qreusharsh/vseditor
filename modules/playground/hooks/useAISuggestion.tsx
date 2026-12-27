import { useState, useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";

interface AISuggestionsState {
  suggestion: string | null;
  isLoading: boolean;
  position: { line: number; column: number } | null;
  decoration: string[];
  isEnabled: boolean;
  error: string | null;
}

interface UseAISuggestionsReturn extends AISuggestionsState {
  toggleEnabled: (value?: boolean) => void;
  fetchSuggestion: (
    type: string,
    editor: any,
    fileName?: string
  ) => Promise<void>;
  acceptSuggestion: (editor: any, monaco: any) => void;
  rejectSuggestion: (editor: any) => void;
  clearSuggestion: (editor: any) => void;
}

function cleanStreamedSuggestion(text: string): string {
  let suggestion = text.replace(/\r/g, "").trimStart();

  if (suggestion.startsWith("```")) {
    const fenceEnd = suggestion.indexOf("\n");
    if (fenceEnd < 0) return "";
    suggestion = suggestion.slice(fenceEnd + 1);
  }

  return suggestion.replace(/\n?```[\s\S]*$/, "").trim();
}

export const useAISuggestions = (): UseAISuggestionsReturn => {
  const [state, setState] = useState<AISuggestionsState>({
    suggestion: null,
    isLoading: false,
    position: null,
    decoration: [],
    isEnabled: true,
    error: null,
  });

  const requestIdRef = useRef(0);
  const isEnabledRef = useRef(true);
  const abortControllerRef = useRef<AbortController | null>(null);
  const offlineToastShownRef = useRef(false);
  const offlineCooldownUntilRef = useRef(0);

  // Check AI availability once on mount so we never spam offline endpoints on every keystroke
  useEffect(() => {
    let active = true;
    fetch("/api/health", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.ollama) return;
        if (data.ollama.reachable === false) {
          isEnabledRef.current = false;
          offlineCooldownUntilRef.current = Date.now() + 60_000;
          setState((prev) => ({
            ...prev,
            isEnabled: false,
            isLoading: false,
            error: data.ollama.error || "Ollama AI is currently offline",
          }));
        }
      })
      .catch(() => {
        // Ignore transient health check failure
      });

    return () => {
      active = false;
      requestIdRef.current += 1;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, []);

  const toggleEnabled = useCallback((value?: boolean) => {
    requestIdRef.current += 1;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    offlineToastShownRef.current = false;
    offlineCooldownUntilRef.current = 0;

    setState((prev) => {
      const nextEnabled = typeof value === "boolean" ? value : !prev.isEnabled;
      isEnabledRef.current = nextEnabled;
      return {
        ...prev,
        isEnabled: nextEnabled,
        isLoading: false,
        error: null,
        suggestion: nextEnabled ? prev.suggestion : null,
        position: nextEnabled ? prev.position : null,
      };
    });
  }, []);

  const fetchSuggestion = useCallback(
    async (type: string, editor: any, fileName?: string) => {
      if (!isEnabledRef.current || !editor) return;
      if (Date.now() < offlineCooldownUntilRef.current) return;

      const model = editor.getModel();
      const cursorPosition = editor.getPosition();
      if (!model || !cursorPosition) return;

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const requestId = ++requestIdRef.current;
      setState((current) => ({
        ...current,
        isLoading: true,
        error: null,
        suggestion: null,
        position: null,
      }));

      try {
        const response = await fetch("/api/code-completion", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            fileContent: model.getValue(),
            cursorLine: cursorPosition.lineNumber - 1,
            cursorColumn: cursorPosition.column - 1,
            suggestionType: type,
            fileName,
          }),
        });

        if (!response.ok) {
          const payload = await response.json().catch(() => null);
          const errorMessage =
            payload?.error || `Completion API responded with HTTP ${response.status}`;

          if (response.status === 503) {
            offlineCooldownUntilRef.current = Date.now() + 60_000;
            isEnabledRef.current = false;
            setState((prev) => ({ ...prev, isEnabled: false }));
            if (!offlineToastShownRef.current) {
              offlineToastShownRef.current = true;
              toast.warning(errorMessage, {
                description:
                  payload?.message ||
                  "Inline AI completions paused while Ollama is offline. Re-enable from the AI menu once connected.",
              });
            }
          }

          throw new Error(errorMessage);
        }

        const reader = response.body?.getReader();
        if (!reader) {
          throw new Error("The completion API returned no response stream");
        }

        const decoder = new TextDecoder();
        let buffer = "";
        let streamedText = "";
        let streamCompleted = false;
        let lastPublishedAt = 0;

        const isRequestCurrent = () => {
          if (
            requestId !== requestIdRef.current ||
            !isEnabledRef.current ||
            editor.getModel() !== model
          ) {
            return false;
          }
          const currentPosition = editor.getPosition();
          return (
            currentPosition?.lineNumber === cursorPosition.lineNumber &&
            currentPosition.column === cursorPosition.column
          );
        };

        const processLine = (line: string) => {
          if (!line.trim()) return;
          const chunk: unknown = JSON.parse(line);
          if (typeof chunk !== "object" || chunk === null) {
            throw new Error("The completion API returned an invalid stream");
          }
          if ("error" in chunk && typeof chunk.error === "string") {
            throw new Error(chunk.error);
          }
          if ("response" in chunk && typeof chunk.response === "string") {
            streamedText += chunk.response;
          }
          if ("done" in chunk && chunk.done === true) {
            streamCompleted = true;
          }
        };

        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) {
              buffer += decoder.decode();
              break;
            }

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split(/\r?\n/);
            buffer = lines.pop() ?? "";
            for (const line of lines) processLine(line);

            const now = Date.now();
            if (now - lastPublishedAt >= 80) {
              const partialSuggestion =
                cleanStreamedSuggestion(streamedText);
              if (partialSuggestion && isRequestCurrent()) {
                setState((current) => ({
                  ...current,
                  suggestion: partialSuggestion,
                  position: {
                    line: cursorPosition.lineNumber,
                    column: cursorPosition.column,
                  },
                }));
                lastPublishedAt = now;
              }
            }
          }

          if (buffer.trim()) processLine(buffer);
        } finally {
          reader.releaseLock();
        }

        const suggestion = cleanStreamedSuggestion(streamedText);
        if (!streamCompleted || !suggestion) {
          throw new Error("The AI service returned an incomplete suggestion");
        }

        offlineToastShownRef.current = false;
        if (!isRequestCurrent()) {
          if (requestId === requestIdRef.current) {
            setState((current) => ({
              ...current,
              isLoading: false,
              suggestion: null,
              position: null,
            }));
          }
          return;
        }

        setState((current) => ({
          ...current,
          suggestion,
          position: {
            line: cursorPosition.lineNumber,
            column: cursorPosition.column,
          },
          isLoading: false,
          error: null,
        }));
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        controller.abort();
        if (requestId === requestIdRef.current) {
          const message =
            error instanceof Error
              ? error.message
              : "Failed to fetch AI suggestion";
          setState((current) => ({
            ...current,
            isLoading: false,
            suggestion: null,
            position: null,
            error: message,
          }));
        }
      }
    },
    []
  );

  const acceptSuggestion = useCallback((editor: any) => {
    setState((currentState) => {
      if (editor && currentState.decoration.length > 0) {
        editor.deltaDecorations(currentState.decoration, []);
      }
      return {
        ...currentState,
        suggestion: null,
        position: null,
        decoration: [],
        isLoading: false,
        error: null,
      };
    });
  }, []);

  const rejectSuggestion = useCallback((editor: any) => {
    setState((currentState) => {
      if (editor && currentState.decoration.length > 0) {
        editor.deltaDecorations(currentState.decoration, []);
      }
      return {
        ...currentState,
        suggestion: null,
        position: null,
        decoration: [],
      };
    });
  }, []);

  const clearSuggestion = useCallback((editor: any) => {
    setState((currentState) => {
      if (editor && currentState.decoration.length > 0) {
        editor.deltaDecorations(currentState.decoration, []);
      }
      return {
        ...currentState,
        suggestion: null,
        position: null,
        decoration: [],
        error: null,
      };
    });
  }, []);

  return {
    ...state,
    toggleEnabled,
    fetchSuggestion,
    acceptSuggestion,
    rejectSuggestion,
    clearSuggestion,
  };
};
