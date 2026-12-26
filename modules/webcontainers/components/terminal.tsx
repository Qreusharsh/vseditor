"use client";

import React, {
  useEffect,
  useRef,
  useState,
  useCallback,
  forwardRef,
  useImperativeHandle,
} from "react";
import { Terminal } from "xterm";
import { FitAddon } from "xterm-addon-fit";
import { WebLinksAddon } from "xterm-addon-web-links";
import { SearchAddon } from "xterm-addon-search";
import "xterm/css/xterm.css";
import type { WebContainer, WebContainerProcess } from "@webcontainer/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search, Copy, Trash2, Download } from "lucide-react";
import { cn } from "@/lib/utils";

interface TerminalProps {
  webcontainerUrl?: string;
  className?: string;
  theme?: "dark" | "light";
  webContainerInstance?: WebContainer | null;
}

export interface TerminalRef {
  writeToTerminal: (data: string) => void;
  clearTerminal: () => void;
  focusTerminal: () => void;
}

const TERMINAL_THEMES = {
  dark: {
    background: "#09090B",
    foreground: "#FAFAFA",
    cursor: "#FAFAFA",
    cursorAccent: "#09090B",
    selectionBackground: "#27272A",
    black: "#18181B",
    red: "#EF4444",
    green: "#22C55E",
    yellow: "#EAB308",
    blue: "#3B82F6",
    magenta: "#A855F7",
    cyan: "#06B6D4",
    white: "#F4F4F5",
    brightBlack: "#3F3F46",
    brightRed: "#F87171",
    brightGreen: "#4ADE80",
    brightYellow: "#FDE047",
    brightBlue: "#60A5FA",
    brightMagenta: "#C084FC",
    brightCyan: "#22D3EE",
    brightWhite: "#FFFFFF",
  },
  light: {
    background: "#FFFFFF",
    foreground: "#18181B",
    cursor: "#18181B",
    cursorAccent: "#FFFFFF",
    selectionBackground: "#E4E4E7",
    black: "#18181B",
    red: "#DC2626",
    green: "#16A34A",
    yellow: "#CA8A04",
    blue: "#2563EB",
    magenta: "#9333EA",
    cyan: "#0891B2",
    white: "#F4F4F5",
    brightBlack: "#71717A",
    brightRed: "#EF4444",
    brightGreen: "#22C55E",
    brightYellow: "#EAB308",
    brightBlue: "#3B82F6",
    brightMagenta: "#A855F7",
    brightCyan: "#06B6D4",
    brightWhite: "#FAFAFA",
  },
} as const;

function parseCommandArgs(input: string): string[] {
  const args: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;
  let escaping = false;

  for (const ch of input.trim()) {
    if (escaping) {
      current += ch;
      escaping = false;
      continue;
    }
    if (ch === "\\" && quote !== "'") {
      escaping = true;
      continue;
    }
    if (ch === '"' || ch === "'") {
      if (quote === ch) {
        quote = null;
      } else if (!quote) {
        quote = ch;
      } else {
        current += ch;
      }
      continue;
    }
    if (/\s/.test(ch) && !quote) {
      if (current) {
        args.push(current);
        current = "";
      }
      continue;
    }
    current += ch;
  }

  if (current) args.push(current);
  return args;
}

const TerminalComponent = forwardRef<TerminalRef, TerminalProps>(
  ({ className, theme = "dark", webContainerInstance }, ref) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const termRef = useRef<Terminal | null>(null);
    const fitAddonRef = useRef<FitAddon | null>(null);
    const searchAddonRef = useRef<SearchAddon | null>(null);
    const instanceRef = useRef<WebContainer | null>(webContainerInstance ?? null);
    const connectedInstanceRef = useRef<WebContainer | null>(null);
    const pendingBufferRef = useRef<string[]>([]);

    const [isConnected, setIsConnected] = useState(false);
    const [searchTerm, setSearchTerm] = useState("");
    const [showSearch, setShowSearch] = useState(false);

    const currentLine = useRef("");
    const cursorPos = useRef(0);
    const commandHistory = useRef<string[]>([]);
    const historyIndex = useRef(-1);
    const currentProcess = useRef<WebContainerProcess | null>(null);

    useEffect(() => {
      instanceRef.current = webContainerInstance ?? null;
    }, [webContainerInstance]);

    const writePrompt = useCallback(() => {
      if (termRef.current) {
        termRef.current.write("\r\n$ ");
        currentLine.current = "";
        cursorPos.current = 0;
      }
    }, []);

    const redrawLine = useCallback((newLine: string, newCursorPos: number) => {
      const terminal = termRef.current;
      if (!terminal) return;
      terminal.write("\r\x1b[2K$ " + newLine);
      const offset = newLine.length - newCursorPos;
      if (offset > 0) {
        terminal.write(`\x1b[${offset}D`);
      }
      currentLine.current = newLine;
      cursorPos.current = newCursorPos;
    }, []);

    const clearTerminal = useCallback(() => {
      if (termRef.current) {
        termRef.current.clear();
        termRef.current.writeln("WebContainer Terminal");
        writePrompt();
      }
    }, [writePrompt]);

    useImperativeHandle(ref, () => ({
      writeToTerminal: (data: string) => {
        if (termRef.current) {
          termRef.current.write(data);
        } else {
          pendingBufferRef.current.push(data);
        }
      },
      clearTerminal,
      focusTerminal: () => {
        termRef.current?.focus();
      },
    }), [clearTerminal]);

    const executeCommand = useCallback(
      async (rawCommand: string) => {
        const terminal = termRef.current;
        if (!terminal) return;

        const command = rawCommand.trim();
        if (
          command &&
          commandHistory.current[commandHistory.current.length - 1] !== command
        ) {
          commandHistory.current.push(command);
        }
        historyIndex.current = -1;

        if (!command) {
          writePrompt();
          return;
        }

        if (command === "clear") {
          terminal.clear();
          writePrompt();
          return;
        }

        if (command === "help") {
          terminal.writeln("");
          terminal.writeln("Built-in commands:");
          terminal.writeln("  help      Show this help message");
          terminal.writeln("  clear     Clear the terminal screen");
          terminal.writeln("  history   Show command history");
          terminal.writeln("");
          terminal.writeln("Any other command runs inside WebContainer (e.g. ls, cat package.json, npm run start, node -v).");
          writePrompt();
          return;
        }

        if (command === "history") {
          terminal.writeln("");
          commandHistory.current.forEach((cmd, index) => {
            terminal.writeln(`  ${index + 1}  ${cmd}`);
          });
          writePrompt();
          return;
        }

        const wc = instanceRef.current;
        if (!wc) {
          terminal.writeln("\r\nWebContainer is not ready yet. Please wait...");
          writePrompt();
          return;
        }

        try {
          const [cmd, ...args] = parseCommandArgs(command);
          if (!cmd) {
            writePrompt();
            return;
          }

          terminal.writeln("");
          const process = await wc.spawn(cmd, args, {
            terminal: {
              cols: terminal.cols,
              rows: terminal.rows,
            },
          });

          currentProcess.current = process;

          const outputTask = process.output
            .pipeTo(
              new WritableStream({
                write(data) {
                  termRef.current?.write(data);
                },
              })
            )
            .catch(() => undefined);

          await process.exit;
          await outputTask;
        } catch (error) {
          if (termRef.current) {
            const msg = error instanceof Error ? error.message : String(error);
            termRef.current.writeln(`\r\nError running "${command}": ${msg}`);
          }
        } finally {
          currentProcess.current = null;
          writePrompt();
        }
      },
      [writePrompt]
    );

    const handleInputRef = useRef<(data: string) => void>(() => {});
    handleInputRef.current = (data: string) => {
      const terminal = termRef.current;
      if (!terminal) return;

      // Forward input to active running process (except Ctrl+C)
      if (currentProcess.current && data !== "\u0003") {
        const writer = currentProcess.current.input.getWriter();
        void writer.write(data).finally(() => writer.releaseLock());
        return;
      }

      switch (data) {
        case "\r":
          void executeCommand(currentLine.current);
          break;

        case "\u007F": // Backspace
          if (cursorPos.current > 0) {
            const updated =
              currentLine.current.slice(0, cursorPos.current - 1) +
              currentLine.current.slice(cursorPos.current);
            redrawLine(updated, cursorPos.current - 1);
          }
          break;

        case "\u0003": // Ctrl+C
          if (currentProcess.current) {
            currentProcess.current.kill();
            currentProcess.current = null;
          }
          terminal.writeln("^C");
          writePrompt();
          break;

        case "\u000C": // Ctrl+L
          terminal.clear();
          redrawLine(currentLine.current, cursorPos.current);
          break;

        case "\u001b[A": // Up arrow
          if (commandHistory.current.length > 0) {
            if (historyIndex.current === -1) {
              historyIndex.current = commandHistory.current.length - 1;
            } else if (historyIndex.current > 0) {
              historyIndex.current--;
            }
            const histCmd = commandHistory.current[historyIndex.current];
            redrawLine(histCmd, histCmd.length);
          }
          break;

        case "\u001b[B": // Down arrow
          if (historyIndex.current !== -1) {
            if (historyIndex.current < commandHistory.current.length - 1) {
              historyIndex.current++;
              const histCmd = commandHistory.current[historyIndex.current];
              redrawLine(histCmd, histCmd.length);
            } else {
              historyIndex.current = -1;
              redrawLine("", 0);
            }
          }
          break;

        case "\u001b[D": // Left arrow
          if (cursorPos.current > 0) {
            cursorPos.current--;
            terminal.write("\x1b[D");
          }
          break;

        case "\u001b[C": // Right arrow
          if (cursorPos.current < currentLine.current.length) {
            cursorPos.current++;
            terminal.write("\x1b[C");
          }
          break;

        case "\u001b[H": // Home
        case "\u0001": // Ctrl+A
          if (cursorPos.current > 0) {
            terminal.write(`\x1b[${cursorPos.current}D`);
            cursorPos.current = 0;
          }
          break;

        case "\u001b[F": // End
        case "\u0005": // Ctrl+E
          if (cursorPos.current < currentLine.current.length) {
            terminal.write(
              `\x1b[${currentLine.current.length - cursorPos.current}C`
            );
            cursorPos.current = currentLine.current.length;
          }
          break;

        default:
          if (data >= " " || data === "\t") {
            const updated =
              currentLine.current.slice(0, cursorPos.current) +
              data +
              currentLine.current.slice(cursorPos.current);
            redrawLine(updated, cursorPos.current + data.length);
          }
          break;
      }
    };

    // Initialize xterm once so WebContainer instance changes never wipe logs
    useEffect(() => {
      if (!containerRef.current || termRef.current) return;

      const terminal = new Terminal({
        cursorBlink: true,
        fontFamily: '"Fira Code", "JetBrains Mono", "Consolas", monospace',
        fontSize: 13,
        lineHeight: 1.3,
        theme: TERMINAL_THEMES[theme],
        allowTransparency: false,
        convertEol: true,
        scrollback: 2000,
        tabStopWidth: 2,
      });

      const fitAddon = new FitAddon();
      const webLinksAddon = new WebLinksAddon();
      const searchAddon = new SearchAddon();

      terminal.loadAddon(fitAddon);
      terminal.loadAddon(webLinksAddon);
      terminal.loadAddon(searchAddon);

      terminal.open(containerRef.current);

      fitAddonRef.current = fitAddon;
      searchAddonRef.current = searchAddon;
      termRef.current = terminal;

      terminal.onData((data) => handleInputRef.current(data));

      terminal.writeln("WebContainer Terminal");
      terminal.writeln("Type 'help' for available commands.");
      writePrompt();

      if (pendingBufferRef.current.length > 0) {
        for (const chunk of pendingBufferRef.current) {
          terminal.write(chunk);
        }
        pendingBufferRef.current = [];
      }

      const fitSafely = () => {
        try {
          if (containerRef.current && containerRef.current.offsetWidth > 0) {
            fitAddon.fit();
          }
        } catch {
          // ignore transient resize failures
        }
      };

      const timer = setTimeout(fitSafely, 80);
      const resizeObserver = new ResizeObserver(fitSafely);
      resizeObserver.observe(containerRef.current);

      return () => {
        clearTimeout(timer);
        resizeObserver.disconnect();
        if (currentProcess.current) {
          currentProcess.current.kill();
          currentProcess.current = null;
        }
        terminal.dispose();
        termRef.current = null;
        fitAddonRef.current = null;
        searchAddonRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Update theme in-place without destroying terminal history
    useEffect(() => {
      if (termRef.current) {
        termRef.current.options.theme = TERMINAL_THEMES[theme];
      }
    }, [theme]);

    // Announce WebContainer connection once per instance
    useEffect(() => {
      if (!webContainerInstance) {
        setIsConnected(false);
        connectedInstanceRef.current = null;
        return;
      }

      if (connectedInstanceRef.current === webContainerInstance) return;
      connectedInstanceRef.current = webContainerInstance;
      setIsConnected(true);
      if (termRef.current) {
        termRef.current.writeln("\r\nConnected to WebContainer");
        writePrompt();
      }
    }, [webContainerInstance, writePrompt]);

    const copyTerminalContent = useCallback(async () => {
      const content = termRef.current?.getSelection();
      if (!content) return;
      try {
        await navigator.clipboard.writeText(content);
      } catch (error) {
        console.error("Failed to copy to clipboard:", error);
      }
    }, []);

    const downloadTerminalLog = useCallback(() => {
      const terminal = termRef.current;
      if (!terminal) return;
      const buffer = terminal.buffer.active;
      let content = "";

      for (let i = 0; i < buffer.length; i++) {
        const line = buffer.getLine(i);
        if (line) {
          content += line.translateToString(true) + "\n";
        }
      }

      const blob = new Blob([content], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `terminal-log-${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}.txt`;
      a.click();
      URL.revokeObjectURL(url);
    }, []);

    const searchInTerminal = useCallback((query: string) => {
      if (searchAddonRef.current && query) {
        searchAddonRef.current.findNext(query);
      }
    }, []);

    return (
      <div
        className={cn(
          "flex flex-col h-full bg-background border rounded-lg overflow-hidden",
          className
        )}
      >
        <div className="flex items-center justify-between px-3 py-1.5 border-b bg-muted/50 shrink-0">
          <div className="flex items-center gap-2">
            <div className="flex gap-1">
              <div className="w-2.5 h-2.5 rounded-full bg-red-500" />
              <div className="w-2.5 h-2.5 rounded-full bg-yellow-500" />
              <div className="w-2.5 h-2.5 rounded-full bg-green-500" />
            </div>
            <span className="text-xs font-medium">Terminal</span>
            {isConnected && (
              <div className="flex items-center gap-1">
                <div className="w-1.5 h-1.5 rounded-full bg-green-500" />
                <span className="text-[11px] text-muted-foreground">
                  Connected
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1">
            {showSearch && (
              <Input
                placeholder="Search..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  searchInTerminal(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    searchInTerminal(searchTerm);
                  }
                }}
                className="h-6 w-32 text-xs"
              />
            )}

            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowSearch((prev) => !prev)}
              className="h-6 w-6 p-0"
              title="Search terminal"
            >
              <Search className="h-3 w-3" />
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={copyTerminalContent}
              className="h-6 w-6 p-0"
              title="Copy selection"
            >
              <Copy className="h-3 w-3" />
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={downloadTerminalLog}
              className="h-6 w-6 p-0"
              title="Download log"
            >
              <Download className="h-3 w-3" />
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={clearTerminal}
              className="h-6 w-6 p-0"
              title="Clear terminal"
            >
              <Trash2 className="h-3 w-3" />
            </Button>
          </div>
        </div>

        <div className="flex-1 relative min-h-0">
          <div
            ref={containerRef}
            className="absolute inset-0 p-2"
            style={{
              background: TERMINAL_THEMES[theme].background,
            }}
          />
        </div>
      </div>
    );
  }
);

TerminalComponent.displayName = "TerminalComponent";

export default TerminalComponent;
