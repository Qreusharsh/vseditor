"use client";

import { useRef, useEffect, useCallback } from "react";
import Editor, { type Monaco } from "@monaco-editor/react";
import type { editor as MonacoEditor } from "monaco-editor";
import { useTheme } from "next-themes";
import type { TemplateFile } from "../lib/path-to-json";
import {
  configureMonaco,
  defaultEditorOptions,
  getEditorLanguage,
} from "../lib/editor-config";
import { formatFileName } from "../lib";

interface PlaygroundEditorProps {
  activeFile: TemplateFile | undefined;
  content: string;
  onContentChange: (value: string) => void;
  aiEnabled: boolean;
  suggestion: string | null;
  suggestionLoading: boolean;
  suggestionPosition: { line: number; column: number } | null;
  onAcceptSuggestion: (editor: any, monaco: any) => void;
  onRejectSuggestion: (editor: any) => void;
  onTriggerSuggestion: (type: string, editor: any, fileName?: string) => void;
}

export const PlaygroundEditor = ({
  activeFile,
  content,
  onContentChange,
  aiEnabled,
  suggestion,
  suggestionLoading,
  suggestionPosition,
  onAcceptSuggestion,
  onRejectSuggestion,
  onTriggerSuggestion,
}: PlaygroundEditorProps) => {
  const { resolvedTheme } = useTheme();
  const editorRef = useRef<any>(null);
  const monacoRef = useRef<Monaco | null>(null);
  const inlineCompletionProviderRef = useRef<any>(null);
  const currentSuggestionRef = useRef<{
    text: string;
    position: { line: number; column: number };
  } | null>(null);
  const isAcceptingSuggestionRef = useRef(false);
  const suggestionAcceptedRef = useRef(false);
  const suggestionTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const acceptResetTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const tabCommandRef = useRef<any>(null);

  // Refs to avoid stale closures inside Monaco event listeners
  const aiEnabledRef = useRef(aiEnabled);
  aiEnabledRef.current = aiEnabled;
  const onTriggerSuggestionRef = useRef(onTriggerSuggestion);
  onTriggerSuggestionRef.current = onTriggerSuggestion;
  const onRejectSuggestionRef = useRef(onRejectSuggestion);
  onRejectSuggestionRef.current = onRejectSuggestion;
  const onAcceptSuggestionRef = useRef(onAcceptSuggestion);
  onAcceptSuggestionRef.current = onAcceptSuggestion;
  const activeFileNameRef = useRef<string | undefined>(undefined);
  activeFileNameRef.current = activeFile
    ? formatFileName(activeFile.filename, activeFile.fileExtension)
    : undefined;

  const getSuggestionEdit = useCallback(
    (
      monaco: Monaco,
      model: MonacoEditor.ITextModel,
      text: string,
      position: { line: number; column: number }
    ) => {
      const cleanText = text.replace(/\r/g, "");
      const isMultiline = cleanText.includes("\n");
      const lineContent = model.getLineContent(position.line);
      const suffix = lineContent.slice(position.column - 1);

      return {
        range: new monaco.Range(
          position.line,
          position.column,
          position.line,
          isMultiline ? model.getLineMaxColumn(position.line) : position.column
        ),
        text: isMultiline ? `${cleanText}${suffix}` : cleanText,
      };
    },
    []
  );

  const createInlineCompletionProvider = useCallback(
    (monaco: Monaco) => ({
      provideInlineCompletions: async (
        model: MonacoEditor.ITextModel,
        position: { lineNumber: number; column: number }
      ) => {
        if (isAcceptingSuggestionRef.current || suggestionAcceptedRef.current) {
          return { items: [] };
        }
        if (!suggestion || !suggestionPosition) {
          return { items: [] };
        }

        const isPositionMatch =
          position.lineNumber === suggestionPosition.line &&
          position.column >= suggestionPosition.column &&
          position.column <= suggestionPosition.column + 2;

        if (!isPositionMatch) {
          return { items: [] };
        }

        currentSuggestionRef.current = {
          text: suggestion,
          position: suggestionPosition,
        };

        const cleanSuggestion = suggestion.replace(/\r/g, "");
        const edit = getSuggestionEdit(
          monaco,
          model,
          cleanSuggestion,
          suggestionPosition
        );

        return {
          items: [
            {
              insertText: edit.text,
              range: edit.range,
              kind: monaco.languages.CompletionItemKind.Snippet,
              label: "AI Suggestion",
              detail: "AI-generated code suggestion",
              documentation: "Press Tab to accept",
              sortText: "0000",
            },
          ],
        };
      },
      freeInlineCompletions: () => undefined,
    }),
    [getSuggestionEdit, suggestion, suggestionPosition]
  );

  const clearCurrentSuggestion = useCallback(() => {
    currentSuggestionRef.current = null;
    if (editorRef.current) {
      editorRef.current.trigger("ai", "editor.action.inlineSuggest.hide", null);
    }
  }, []);

  const hasActiveSuggestionAtPosition = useCallback(() => {
    if (!editorRef.current || !currentSuggestionRef.current) return false;
    const position = editorRef.current.getPosition();
    if (!position) return false;
    const activeSuggestion = currentSuggestionRef.current;

    return (
      position.lineNumber === activeSuggestion.position.line &&
      position.column >= activeSuggestion.position.column &&
      position.column <= activeSuggestion.position.column + 2
    );
  }, []);

  const acceptCurrentSuggestion = useCallback(() => {
    if (
      !editorRef.current ||
      !monacoRef.current ||
      !currentSuggestionRef.current
    ) {
      return false;
    }

    if (isAcceptingSuggestionRef.current || suggestionAcceptedRef.current) {
      return false;
    }

    isAcceptingSuggestionRef.current = true;
    suggestionAcceptedRef.current = true;

    const editor = editorRef.current;
    const monaco = monacoRef.current;
    const currentSuggestion = currentSuggestionRef.current;

    try {
      const cleanSuggestionText = currentSuggestion.text.replace(/\r/g, "");
      const currentPosition = editor.getPosition();
      const model = editor.getModel();
      const suggestionPos = currentSuggestion.position;

      if (!currentPosition || !model) return false;

      if (
        currentPosition.lineNumber !== suggestionPos.line ||
        currentPosition.column < suggestionPos.column ||
        currentPosition.column > suggestionPos.column + 5
      ) {
        return false;
      }

      const edit = getSuggestionEdit(
        monaco,
        model,
        cleanSuggestionText,
        suggestionPos
      );

      const success = editor.executeEdits("ai-suggestion-accept", [
        {
          range: edit.range,
          text: edit.text,
          forceMoveMarkers: true,
        },
      ]);

      if (!success) return false;

      const lines = cleanSuggestionText.split("\n");
      const endLine = suggestionPos.line + lines.length - 1;
      const endColumn =
        lines.length === 1
          ? suggestionPos.column + cleanSuggestionText.length
          : lines[lines.length - 1].length + 1;

      editor.setPosition({ lineNumber: endLine, column: endColumn });
      clearCurrentSuggestion();
      onAcceptSuggestionRef.current(editor, monaco);
      return true;
    } catch (error) {
      console.error("Error accepting suggestion:", error);
      return false;
    } finally {
      isAcceptingSuggestionRef.current = false;
      if (acceptResetTimeoutRef.current) {
        clearTimeout(acceptResetTimeoutRef.current);
      }
      acceptResetTimeoutRef.current = setTimeout(() => {
        suggestionAcceptedRef.current = false;
      }, 600);
    }
  }, [clearCurrentSuggestion, getSuggestionEdit]);

  // Register inline completion provider whenever suggestion changes
  useEffect(() => {
    if (!editorRef.current || !monacoRef.current) return;

    const editor = editorRef.current;
    const monaco = monacoRef.current;

    if (inlineCompletionProviderRef.current) {
      inlineCompletionProviderRef.current.dispose();
      inlineCompletionProviderRef.current = null;
    }

    currentSuggestionRef.current = null;

    let triggerTimer: NodeJS.Timeout | undefined;
    if (suggestion && suggestionPosition && !isAcceptingSuggestionRef.current) {
      const language = getEditorLanguage(activeFile?.fileExtension || "");
      const provider = createInlineCompletionProvider(monaco);

      inlineCompletionProviderRef.current =
        monaco.languages.registerInlineCompletionsProvider(language, provider);

      currentSuggestionRef.current = {
        text: suggestion,
        position: suggestionPosition,
      };

      triggerTimer = setTimeout(() => {
        if (
          editorRef.current &&
          !isAcceptingSuggestionRef.current &&
          !suggestionAcceptedRef.current
        ) {
          editor.trigger("ai", "editor.action.inlineSuggest.trigger", null);
        }
      }, 50);
    }

    return () => {
      if (triggerTimer) clearTimeout(triggerTimer);
      if (inlineCompletionProviderRef.current) {
        inlineCompletionProviderRef.current.dispose();
        inlineCompletionProviderRef.current = null;
      }
    };
  }, [
    suggestion,
    suggestionPosition,
    activeFile?.fileExtension,
    createInlineCompletionProvider,
  ]);

  // Sync Monaco theme with app light/dark mode
  useEffect(() => {
    if (!monacoRef.current) return;
    monacoRef.current.editor.setTheme(
      resolvedTheme === "light" ? "vs" : "modern-dark"
    );
  }, [resolvedTheme]);

  const handleEditorDidMount = (editor: any, monaco: Monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;

    configureMonaco(monaco);
    monaco.editor.setTheme(resolvedTheme === "light" ? "vs" : "modern-dark");

    editor.updateOptions({
      ...defaultEditorOptions,
      inlineSuggest: {
        enabled: true,
        mode: "prefix",
        suppressSuggestions: false,
      },
      suggest: {
        preview: false,
        showInlineDetails: false,
        insertMode: "replace",
      },
      quickSuggestions: {
        other: true,
        comments: false,
        strings: false,
      },
      cursorSmoothCaretAnimation: "on",
    });

    // Manual trigger: Ctrl+Space (works even without typing a trigger char)
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Space, () => {
      if (!aiEnabledRef.current) return;
      onTriggerSuggestionRef.current(
        "completion",
        editor,
        activeFileNameRef.current
      );
    });

    // Tab accepts active inline AI suggestion or falls back to indentation
    if (tabCommandRef.current) {
      tabCommandRef.current.dispose();
    }

    tabCommandRef.current = editor.addCommand(
      monaco.KeyCode.Tab,
      () => {
        if (isAcceptingSuggestionRef.current) return;
        if (suggestionAcceptedRef.current) {
          editor.trigger("keyboard", "tab", null);
          return;
        }
        if (currentSuggestionRef.current && hasActiveSuggestionAtPosition()) {
          const accepted = acceptCurrentSuggestion();
          if (accepted) return;
        }
        editor.trigger("keyboard", "tab", null);
      },
      "editorTextFocus && !editorReadonly && !suggestWidgetVisible"
    );

    // Escape rejects active inline suggestion
    editor.addCommand(monaco.KeyCode.Escape, () => {
      if (currentSuggestionRef.current) {
        onRejectSuggestionRef.current(editor);
        clearCurrentSuggestion();
      }
    });

    // Hide stale suggestions when cursor moves away (do NOT spam Ollama on cursor moves)
    editor.onDidChangeCursorPosition((e: any) => {
      if (isAcceptingSuggestionRef.current) return;

      if (currentSuggestionRef.current && !suggestionAcceptedRef.current) {
        const newPos = e.position;
        const suggestionPos = currentSuggestionRef.current.position;
        if (
          newPos.lineNumber !== suggestionPos.line ||
          newPos.column < suggestionPos.column ||
          newPos.column > suggestionPos.column + 10
        ) {
          clearCurrentSuggestion();
          onRejectSuggestionRef.current(editor);
        }
      }
    });

    // Trigger debounced suggestion on meaningful edits only when AI is enabled
    editor.onDidChangeModelContent((e: any) => {
      if (isAcceptingSuggestionRef.current) return;

      if (
        currentSuggestionRef.current &&
        e.changes.length > 0 &&
        !suggestionAcceptedRef.current
      ) {
        const change = e.changes[0];
        if (
          change.text === currentSuggestionRef.current.text ||
          change.text === currentSuggestionRef.current.text.replace(/\r/g, "")
        ) {
          return;
        }
        clearCurrentSuggestion();
        onRejectSuggestionRef.current(editor);
      }

      if (
        !aiEnabledRef.current ||
        suggestionAcceptedRef.current ||
        e.changes.length === 0
      ) {
        return;
      }

      if (suggestionTimeoutRef.current) {
        clearTimeout(suggestionTimeoutRef.current);
        suggestionTimeoutRef.current = null;
      }

      const hasMeaningfulEdit = e.changes.some(
        (change: { text: string }) =>
          change.text.length > 0 &&
          change.text.length <= 50 &&
          change.text.trim().length > 0
      );
      if (hasMeaningfulEdit) {
        suggestionTimeoutRef.current = setTimeout(() => {
          if (
            editorRef.current &&
            aiEnabledRef.current &&
            !currentSuggestionRef.current
          ) {
            onTriggerSuggestionRef.current(
              "completion",
              editor,
              activeFileNameRef.current
            );
          }
        }, 450);
      }
    });
  };

  useEffect(() => {
    if (!activeFile || !monacoRef.current || !editorRef.current) return;
    const model = editorRef.current.getModel();
    if (!model) return;
    const language = getEditorLanguage(activeFile.fileExtension || "");
    try {
      monacoRef.current.editor.setModelLanguage(model, language);
    } catch (error) {
      console.warn("Failed to set editor language:", error);
    }
  }, [activeFile]);

  useEffect(() => {
    return () => {
      if (suggestionTimeoutRef.current) {
        clearTimeout(suggestionTimeoutRef.current);
      }
      if (acceptResetTimeoutRef.current) {
        clearTimeout(acceptResetTimeoutRef.current);
      }
      if (inlineCompletionProviderRef.current) {
        inlineCompletionProviderRef.current.dispose();
        inlineCompletionProviderRef.current = null;
      }
      if (tabCommandRef.current) {
        tabCommandRef.current.dispose();
        tabCommandRef.current = null;
      }
    };
  }, []);

  return (
    <div className="relative h-full min-h-0 min-w-0 overflow-hidden">
      {suggestionLoading && (
        <div className="absolute top-2 right-3 z-10 bg-red-100 dark:bg-red-950/80 border border-red-200 dark:border-red-900 px-2.5 py-1 rounded text-xs text-red-700 dark:text-red-300 flex items-center gap-1.5 pointer-events-none">
          <div className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
          AI thinking...
        </div>
      )}

      {suggestion && !suggestionLoading && (
        <div className="absolute top-2 right-3 z-10 bg-green-100 dark:bg-green-950/80 border border-green-200 dark:border-green-900 px-2.5 py-1 rounded text-xs text-green-700 dark:text-green-300 flex items-center gap-1.5 pointer-events-none">
          <div className="w-2 h-2 bg-green-500 rounded-full" />
          Press Tab to accept • Esc to dismiss
        </div>
      )}

      <Editor
        height="100%"
        value={content}
        onChange={(value) => onContentChange(value || "")}
        onMount={handleEditorDidMount}
        theme={resolvedTheme === "light" ? "vs" : "modern-dark"}
        language={
          activeFile
            ? getEditorLanguage(activeFile.fileExtension || "")
            : "plaintext"
        }
        // @ts-expect-error Monaco editor option bag includes extended keys
        options={defaultEditorOptions}
      />
    </div>
  );
};
