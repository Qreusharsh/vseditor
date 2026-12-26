"use client";

import React, { useEffect, useState, useRef, useCallback } from "react";
import { transformToWebContainerFormat } from "../hooks/transformer";
import {
  CheckCircle,
  ExternalLink,
  Loader2,
  RefreshCw,
  RotateCcw,
  Terminal as TerminalIcon,
  XCircle,
} from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import type { WebContainer, WebContainerProcess } from "@webcontainer/api";
import type { ImperativePanelHandle } from "react-resizable-panels";
import type { TemplateFolder } from "@/modules/playground/lib/path-to-json";
import TerminalComponent, { type TerminalRef } from "./terminal";
import { useTheme } from "next-themes";

const previewUrls = new WeakMap<WebContainer, string>();

interface WebContainerPreviewProps {
  templateData: TemplateFolder;
  isLoading: boolean;
  error: string | null;
  instance: WebContainer | null;
  forceResetup?: boolean;
}

const WebContainerPreview = ({
  templateData,
  error,
  instance,
  isLoading,
  forceResetup = false,
}: WebContainerPreviewProps) => {
  const { resolvedTheme } = useTheme();
  const [previewUrl, setPreviewUrl] = useState<string>("");
  const [iframeKey, setIframeKey] = useState(0);
  const [showTerminal, setShowTerminal] = useState(true);
  const [currentStep, setCurrentStep] = useState(0);
  const totalSteps = 4;
  const [setupError, setSetupError] = useState<string | null>(null);
  const [setupRun, setSetupRun] = useState(0);

  const setupInProgressRef = useRef(false);
  const configuredInstanceRef = useRef<WebContainer | null>(null);
  const devProcessRef = useRef<WebContainerProcess | null>(null);
  const templateDataRef = useRef(templateData);
  templateDataRef.current = templateData;
  const terminalRef = useRef<TerminalRef>(null);
  const terminalPanelRef = useRef<ImperativePanelHandle | null>(null);

  const log = useCallback((message: string) => {
    terminalRef.current?.writeToTerminal(message);
  }, []);

  const handleRestart = useCallback(() => {
    if (devProcessRef.current) {
      devProcessRef.current.kill();
      devProcessRef.current = null;
    }
    if (instance) {
      previewUrls.delete(instance);
    }
    configuredInstanceRef.current = null;
    setupInProgressRef.current = false;
    setPreviewUrl("");
    setSetupError(null);
    setCurrentStep(0);
    setSetupRun((n) => n + 1);
  }, [instance]);

  useEffect(() => {
    if (forceResetup) {
      handleRestart();
    }
  }, [forceResetup, handleRestart]);

  useEffect(() => {
    if (!instance) {
      setPreviewUrl("");
      setCurrentStep(0);
      setSetupError(null);
      configuredInstanceRef.current = null;
      setupInProgressRef.current = false;
      return;
    }

    if (
      configuredInstanceRef.current === instance ||
      setupInProgressRef.current
    ) {
      return;
    }

    let cancelled = false;
    let unsubscribeServerReady: (() => void) | undefined;

    async function setupContainer(wc: WebContainer) {
      try {
        setupInProgressRef.current = true;
        setSetupError(null);

        const attachServerReady = () => {
          unsubscribeServerReady = wc.on(
            "server-ready",
            (_port: number, url: string) => {
              if (cancelled) return;
              previewUrls.set(wc, url);
              log(`\r\nServer ready at ${url}\r\n`);
              setPreviewUrl(url);
              setCurrentStep(5);
              configuredInstanceRef.current = wc;
              setupInProgressRef.current = false;
            }
          );
        };

        // Check if files are already mounted (only skip mount/install when not restarting)
        let packageJsonExists = false;
        if (setupRun === 0) {
          try {
            await wc.fs.readFile("package.json", "utf8");
            packageJsonExists = true;
          } catch (readError) {
            if (
              typeof readError !== "object" ||
              readError === null ||
              !("code" in readError) ||
              readError.code !== "ENOENT"
            ) {
              throw readError;
            }
          }
        }

        if (packageJsonExists) {
          const existingUrl = previewUrls.get(wc);
          if (existingUrl) {
            setPreviewUrl(existingUrl);
            setCurrentStep(5);
            configuredInstanceRef.current = wc;
            setupInProgressRef.current = false;
            return;
          }
        }

        if (!packageJsonExists) {
          // Step 1: transform data
          setCurrentStep(1);
          log("\r\nTransforming template data...\r\n");
          const files = transformToWebContainerFormat(templateDataRef.current);
          if (cancelled) return;

          // Step 2: mount files
          setCurrentStep(2);
          log("Mounting files to WebContainer...\r\n");
          await wc.mount(files);
          if (cancelled) return;
          log("Files mounted successfully.\r\n");

          // Step 3: install dependencies
          setCurrentStep(3);
          log("Installing dependencies (npm install)...\r\n");
          const installProcess = await wc.spawn("npm", ["install"]);
          installProcess.output
            .pipeTo(
              new WritableStream({
                write(data) {
                  if (!cancelled) log(data);
                },
              })
            )
            .catch(() => undefined);

          const installExitCode = await installProcess.exit;
          if (cancelled) return;

          if (installExitCode !== 0) {
            throw new Error(
              `Failed to install dependencies (exit code ${installExitCode}).`
            );
          }
          log("\r\nDependencies installed successfully.\r\n");
        }

        // Step 4: start dev server
        setCurrentStep(4);
        log("Starting development server (npm run start)...\r\n");

        attachServerReady();
        const startProcess = await wc.spawn("npm", ["run", "start"]);
        devProcessRef.current = startProcess;

        startProcess.output
          .pipeTo(
            new WritableStream({
              write(data) {
                if (!cancelled) log(data);
              },
            })
          )
          .catch(() => undefined);

        void startProcess.exit
          .then((exitCode) => {
            if (cancelled) return;
            if (!previewUrls.has(wc)) {
              const message = `Development server exited before becoming ready (exit code ${exitCode}).`;
              log(`\r\n${message}\r\n`);
              setSetupError(message);
              setupInProgressRef.current = false;
            }
          })
          .catch((exitError: unknown) => {
            if (cancelled) return;
            if (!previewUrls.has(wc)) {
              const message =
                exitError instanceof Error
                  ? exitError.message
                  : "Development server failed to start.";
              setSetupError(message);
              setupInProgressRef.current = false;
            }
          });
      } catch (err) {
        if (cancelled) return;
        console.error("Error setting up container:", err);
        const errorMessage = err instanceof Error ? err.message : String(err);
        log(`\r\nError: ${errorMessage}\r\n`);
        setSetupError(errorMessage);
        setupInProgressRef.current = false;
      }
    }

    void setupContainer(instance);

    return () => {
      cancelled = true;
      unsubscribeServerReady?.();
      setupInProgressRef.current = false;
    };
  }, [instance, setupRun, log]);

  const getStepIcon = (stepIndex: number) => {
    if (stepIndex < currentStep) {
      return <CheckCircle className="h-4 w-4 text-green-500 shrink-0" />;
    }
    if (stepIndex === currentStep) {
      return (
        <Loader2 className="h-4 w-4 animate-spin text-blue-500 shrink-0" />
      );
    }
    return (
      <div className="h-4 w-4 rounded-full border-2 border-muted-foreground/40 shrink-0" />
    );
  };

  const getStepText = (stepIndex: number, label: string) => {
    const isComplete = stepIndex < currentStep;
    const isActive = stepIndex === currentStep;
    return (
      <span
        className={`text-sm font-medium ${
          isComplete
            ? "text-green-600 dark:text-green-400"
            : isActive
            ? "text-blue-600 dark:text-blue-400"
            : "text-muted-foreground"
        }`}
      >
        {label}
      </span>
    );
  };

  const previewContent = (
    <div className="h-full min-h-0 min-w-0 relative">
      {isLoading ? (
        <div className="h-full flex items-center justify-center p-4">
          <div className="text-center space-y-3 max-w-md p-6 rounded-lg border bg-card">
            <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto" />
            <h3 className="text-base font-medium">Initializing WebContainer</h3>
            <p className="text-sm text-muted-foreground">
              Setting up the in-browser runtime environment...
            </p>
          </div>
        </div>
      ) : error || setupError ? (
        <div className="h-full flex items-center justify-center p-4">
          <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 p-6 rounded-lg max-w-md space-y-3">
            <div className="flex items-center gap-2">
              <XCircle className="h-5 w-5 shrink-0" />
              <h3 className="font-semibold">Preview Error</h3>
            </div>
            <p className="text-sm break-words">{error || setupError}</p>
            <Button size="sm" variant="destructive" onClick={handleRestart}>
              Retry Setup
            </Button>
          </div>
        </div>
      ) : previewUrl ? (
        <iframe
          key={`${previewUrl}-${iframeKey}`}
          src={previewUrl}
          className="w-full h-full border-none bg-white"
          title="WebContainer Preview"
        />
      ) : (
        <div className="h-full flex items-center justify-center p-4">
          <div className="w-full max-w-sm p-6 rounded-lg border bg-card shadow-sm">
            <Progress
              value={(Math.min(currentStep, totalSteps) / totalSteps) * 100}
              className="h-2 mb-5"
            />
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                {getStepIcon(1)}
                {getStepText(1, "Transforming template data")}
              </div>
              <div className="flex items-center gap-3">
                {getStepIcon(2)}
                {getStepText(2, "Mounting files")}
              </div>
              <div className="flex items-center gap-3">
                {getStepIcon(3)}
                {getStepText(3, "Installing dependencies")}
              </div>
              <div className="flex items-center gap-3">
                {getStepIcon(4)}
                {getStepText(4, "Starting development server")}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="h-full w-full flex flex-col min-h-0 min-w-0 overflow-hidden">
      {/* Toolbar */}
      <div className="flex items-center gap-2 px-3 py-1.5 border-b bg-muted/40 shrink-0">
        <div className="flex-1 min-w-0">
          <div className="h-7 px-2.5 rounded-md border bg-background text-xs text-muted-foreground flex items-center truncate">
            {previewUrl || (isLoading ? "Booting WebContainer..." : "Starting preview...")}
          </div>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          onClick={() => setIframeKey((k) => k + 1)}
          disabled={!previewUrl}
          title="Refresh preview"
        >
          <RefreshCw className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          onClick={handleRestart}
          disabled={!instance || isLoading}
          title="Restart server & reinstall"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          onClick={() => previewUrl && window.open(previewUrl, "_blank", "noopener,noreferrer")}
          disabled={!previewUrl}
          title="Open preview in new tab"
        >
          <ExternalLink className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant={showTerminal ? "secondary" : "ghost"}
          size="icon"
          className="h-7 w-7"
          onClick={() => {
            if (showTerminal) {
              terminalPanelRef.current?.collapse();
            } else {
              terminalPanelRef.current?.expand(25);
            }
          }}
          title={showTerminal ? "Hide terminal" : "Show terminal"}
        >
          <TerminalIcon className="h-3.5 w-3.5" />
        </Button>
      </div>

      {/* Main Preview / Setup Status */}
      <div className="flex-1 min-h-0 min-w-0 overflow-hidden">
        <ResizablePanelGroup
          direction="vertical"
          className="h-full min-h-0 min-w-0"
        >
          <ResizablePanel
            defaultSize={75}
            minSize={25}
            className="min-h-0 min-w-0 overflow-hidden"
          >
            {previewContent}
          </ResizablePanel>
          <ResizableHandle withHandle />
          <ResizablePanel
            ref={terminalPanelRef}
            defaultSize={25}
            minSize={12}
            collapsedSize={0}
            collapsible
            onCollapse={() => setShowTerminal(false)}
            onExpand={() => setShowTerminal(true)}
            className="min-h-0 min-w-0 overflow-hidden"
          >
            <div className="h-full min-h-0 border-t p-2">
              <TerminalComponent
                ref={terminalRef}
                webContainerInstance={instance}
                theme={resolvedTheme === "light" ? "light" : "dark"}
                className="h-full"
              />
            </div>
          </ResizablePanel>
        </ResizablePanelGroup>
      </div>
    </div>
  );
};

export default WebContainerPreview;
