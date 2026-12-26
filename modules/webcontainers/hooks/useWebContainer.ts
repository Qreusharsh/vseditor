import { useState, useEffect, useCallback, useRef } from "react";
import { WebContainer } from "@webcontainer/api";

interface UseWebContainerReturn {
  isLoading: boolean;
  error: string | null;
  instance: WebContainer | null;
  writeFileSync: (path: string, content: string) => Promise<void>;
  destroy: () => void;
}

// WebContainer allows only one active instance per browser tab.
// Serializing teardown + boot prevents "Unable to create more instances" races
// during route transitions or React remounts.
let activeContainer: WebContainer | null = null;
let bootQueue: Promise<unknown> = Promise.resolve();

function releaseActiveContainer(): void {
  if (activeContainer) {
    try {
      activeContainer.teardown();
    } catch (error) {
      console.warn("WebContainer teardown warning:", error);
    }
    activeContainer = null;
  }
}

export const useWebContainer = (projectId: string): UseWebContainerReturn => {
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [instance, setInstance] = useState<WebContainer | null>(null);
  const instanceRef = useRef<WebContainer | null>(null);

  useEffect(() => {
    let mounted = true;
    setInstance(null);
    setIsLoading(true);
    setError(null);

    const runBoot = bootQueue
      .catch(() => undefined)
      .then(async () => {
        if (!mounted) return;
        releaseActiveContainer();

        const webcontainerInstance = await WebContainer.boot();

        if (!mounted) {
          try {
            webcontainerInstance.teardown();
          } catch {
            // ignore teardown errors on cancelled mount
          }
          return;
        }

        activeContainer = webcontainerInstance;
        instanceRef.current = webcontainerInstance;
        setInstance(webcontainerInstance);
        setIsLoading(false);
      })
      .catch((bootError: unknown) => {
        console.error("Failed to initialize WebContainer:", bootError);
        if (mounted) {
          const message =
            bootError instanceof Error
              ? bootError.message
              : "Failed to initialize WebContainer";
          setError(
            /SharedArrayBuffer/i.test(message)
              ? "WebContainer requires cross-origin isolation (COOP/COEP headers) and a modern Chromium/Firefox browser."
              : message
          );
          setIsLoading(false);
        }
      });

    bootQueue = runBoot;

    return () => {
      mounted = false;
      if (instanceRef.current && instanceRef.current === activeContainer) {
        releaseActiveContainer();
      }
      instanceRef.current = null;
    };
  }, [projectId]);

  const writeFileSync = useCallback(
    async (path: string, content: string): Promise<void> => {
      const container = instanceRef.current;
      if (!container) {
        throw new Error("WebContainer instance is not available");
      }

      const normalizedPath = path.replace(/^\/+/, "");
      try {
        const pathParts = normalizedPath.split("/");
        const folderPath = pathParts.slice(0, -1).join("/");

        if (folderPath) {
          await container.fs.mkdir(folderPath, { recursive: true });
        }

        await container.fs.writeFile(normalizedPath, content);
      } catch (err) {
        const errorMessage =
          err instanceof Error ? err.message : "Failed to write file";
        console.error(`Failed to write file at ${normalizedPath}:`, err);
        throw new Error(`Failed to write file at ${normalizedPath}: ${errorMessage}`);
      }
    },
    []
  );

  const destroy = useCallback(() => {
    if (instanceRef.current && instanceRef.current === activeContainer) {
      releaseActiveContainer();
    }
    instanceRef.current = null;
    setInstance(null);
  }, []);

  return { isLoading, error, instance, writeFileSync, destroy };
};
