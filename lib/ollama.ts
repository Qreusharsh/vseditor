const DEFAULT_OLLAMA_BASE_URL = "http://localhost:11434";
const DEFAULT_OLLAMA_MODEL = "codellama:latest";

export function getOllamaBaseUrl(): string {
  const configured = process.env.OLLAMA_BASE_URL?.trim();
  return (configured || DEFAULT_OLLAMA_BASE_URL).replace(/\/+$/, "");
}

export function getDefaultOllamaModel(): string {
  return process.env.OLLAMA_MODEL?.trim() || DEFAULT_OLLAMA_MODEL;
}

export function isLocalOllamaUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return /localhost|127\.0\.0\.1|\[::1\]/i.test(url);
  }
}

export function isCloudEnv(): boolean {
  return Boolean(process.env.VERCEL);
}

/**
 * On Vercel cloud serverless functions, localhost:11434 cannot be reached.
 * Fail fast without opening a doomed TCP socket or spamming ECONNREFUSED logs.
 */
export function isCloudWithoutOllama(): boolean {
  return isCloudEnv() && isLocalOllamaUrl(getOllamaBaseUrl());
}

export function getOllamaOfflineMessage(baseUrl: string, model: string): string {
  if (isCloudEnv() && isLocalOllamaUrl(baseUrl)) {
    return "This deployment runs on Vercel, which cannot reach localhost Ollama. Set OLLAMA_BASE_URL in Vercel Environment Variables to a publicly reachable Ollama URL (e.g. a Cloudflare Tunnel or hosted Ollama server).";
  }
  return `Start Ollama locally and ensure "${model}" is installed (e.g. ollama run ${model}).`;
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
): Promise<{ reachable: boolean; models: string[]; configured: boolean; cloudEnv: boolean; error?: string }> {
  const baseUrl = getOllamaBaseUrl();
  const model = getDefaultOllamaModel();
  const cloudEnv = isCloudEnv();

  if (isCloudWithoutOllama()) {
    return {
      reachable: false,
      models: [],
      configured: false,
      cloudEnv,
      error: getOllamaOfflineMessage(baseUrl, model),
    };
  }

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
        configured: true,
        cloudEnv,
        error: `Ollama responded with HTTP ${response.status}`,
      };
    }

    const data: { models?: Array<{ name?: string }> } = await response.json();
    const models = Array.isArray(data.models)
      ? data.models
          .map((item) => item?.name)
          .filter((name): name is string => typeof name === "string" && name.length > 0)
      : [];

    return { reachable: true, models, configured: true, cloudEnv };
  } catch (error) {
    return {
      reachable: false,
      models: [],
      configured: true,
      cloudEnv,
      error:
        error instanceof Error
          ? error.message
          : `Unable to reach Ollama at ${baseUrl}`,
    };
  }
}
