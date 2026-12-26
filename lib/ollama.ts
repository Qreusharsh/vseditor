const DEFAULT_OLLAMA_BASE_URL = "http://localhost:11434";
const DEFAULT_OLLAMA_MODEL = "codellama:latest";

export function getOllamaBaseUrl(): string {
  const configured = process.env.OLLAMA_BASE_URL?.trim();
  return (configured || DEFAULT_OLLAMA_BASE_URL).replace(/\/+$/, "");
}

export function getDefaultOllamaModel(): string {
  return process.env.OLLAMA_MODEL?.trim() || DEFAULT_OLLAMA_MODEL;
}

export function isOllamaConnectionError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const cause = error.cause as { code?: string } | undefined;
  const code = cause?.code;
  if (
    code === "ECONNREFUSED" ||
    code === "ENOTFOUND" ||
    code === "ECONNRESET" ||
    code === "ETIMEDOUT"
  ) {
    return true;
  }
  return (
    error.name === "TimeoutError" ||
    error.name === "AbortError" ||
    /fetch failed|ECONNREFUSED|timed out|aborted/i.test(error.message)
  );
}

export async function listOllamaModels(
  timeoutMs = 2500
): Promise<{ reachable: boolean; models: string[]; error?: string }> {
  const baseUrl = getOllamaBaseUrl();
  try {
    const response = await fetch(`${baseUrl}/api/tags`, {
      method: "GET",
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });

    if (!response.ok) {
      return {
        reachable: false,
        models: [],
        error: `Ollama responded with HTTP ${response.status}`,
      };
    }

    const data: { models?: Array<{ name?: string }> } = await response.json();
    const models = Array.isArray(data.models)
      ? data.models
          .map((item) => item?.name)
          .filter((name): name is string => typeof name === "string" && name.length > 0)
      : [];

    return { reachable: true, models };
  } catch (error) {
    return {
      reachable: false,
      models: [],
      error:
        error instanceof Error
          ? error.message
          : `Unable to reach Ollama at ${baseUrl}`,
    };
  }
}
