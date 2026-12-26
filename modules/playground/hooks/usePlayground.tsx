import { useState, useEffect, useCallback, useRef } from "react";
import { toast } from "sonner";

import type { TemplateFolder } from "../lib/path-to-json";
import { getPlaygroundById, SaveUpdatedCode } from "../actions";

type PlaygroundData = NonNullable<Awaited<ReturnType<typeof getPlaygroundById>>>;

interface UsePlaygroundReturn {
  playgroundData: PlaygroundData | null;
  templateData: TemplateFolder | null;
  isLoading: boolean;
  error: string | null;
  loadPlayground: () => Promise<void>;
  saveTemplateData: (data: TemplateFolder, options?: { silent?: boolean }) => Promise<void>;
}

function parseTemplateContent(raw: unknown): TemplateFolder | null {
  if (typeof raw === "string") {
    try {
      const parsed: unknown = JSON.parse(raw);
      return isTemplateFolder(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  return isTemplateFolder(raw) ? raw : null;
}

function isTemplateFolder(value: unknown): value is TemplateFolder {
  return (
    typeof value === "object" &&
    value !== null &&
    "folderName" in value &&
    "items" in value &&
    Array.isArray((value as TemplateFolder).items)
  );
}

export const usePlayground = (id: string): UsePlaygroundReturn => {
  const [playgroundData, setPlaygroundData] = useState<PlaygroundData | null>(null);
  const [templateData, setTemplateData] = useState<TemplateFolder | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const loadRequestRef = useRef(0);

  const loadPlayground = useCallback(async () => {
    if (!id) return;
    const requestId = ++loadRequestRef.current;

    try {
      setIsLoading(true);
      setError(null);
      setPlaygroundData(null);
      setTemplateData(null);

      const data = await getPlaygroundById(id);
      if (requestId !== loadRequestRef.current) return;
      if (!data) {
        throw new Error("Playground not found or you do not have access to it.");
      }
      setPlaygroundData(data);

      const rawContent = data.templateFiles?.[0]?.content;
      const savedTemplate = parseTemplateContent(rawContent);
      if (savedTemplate) {
        setTemplateData(savedTemplate);
        return;
      }

      // Load starter template from API if no saved snapshot exists yet
      const res = await fetch(`/api/template/${id}`);
      if (requestId !== loadRequestRef.current) return;

      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || `Failed to load template (${res.status})`);
      }

      const templateRes = await res.json();
      if (requestId !== loadRequestRef.current) return;

      if (templateRes.templateJson && Array.isArray(templateRes.templateJson)) {
        setTemplateData({
          folderName: "Root",
          items: templateRes.templateJson,
        });
      } else {
        setTemplateData(
          templateRes.templateJson || {
            folderName: "Root",
            items: [],
          }
        );
      }
    } catch (loadError) {
      if (requestId !== loadRequestRef.current) return;
      console.error("Error loading playground:", loadError);
      const message =
        loadError instanceof Error
          ? loadError.message
          : "Failed to load playground data";
      setError(message);
      toast.error(message);
    } finally {
      if (requestId === loadRequestRef.current) {
        setIsLoading(false);
      }
    }
  }, [id]);

  const saveTemplateData = useCallback(
    async (data: TemplateFolder, options?: { silent?: boolean }) => {
      try {
        await SaveUpdatedCode(id, data);
        setTemplateData(data);
        if (!options?.silent) {
          toast.success("Changes saved successfully");
        }
      } catch (saveError) {
        console.error("Error saving template data:", saveError);
        if (!options?.silent) {
          toast.error(
            saveError instanceof Error
              ? saveError.message
              : "Failed to save changes"
          );
        }
        throw saveError;
      }
    },
    [id]
  );

  useEffect(() => {
    void loadPlayground();
  }, [loadPlayground]);

  return {
    playgroundData,
    templateData,
    isLoading,
    error,
    loadPlayground,
    saveTemplateData,
  };
};
