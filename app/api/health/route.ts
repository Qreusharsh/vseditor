import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  getDefaultOllamaModel,
  getOllamaBaseUrl,
  listOllamaModels,
} from "@/lib/ollama";

export const dynamic = "force-dynamic";

async function checkDatabase(): Promise<{ connected: boolean; error?: string }> {
  try {
    await Promise.race([
      db.$runCommandRaw({ ping: 1 }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("Database ping timed out")), 3500)
      ),
    ]);
    return { connected: true };
  } catch (error) {
    return {
      connected: false,
      error:
        error instanceof Error ? error.message : "Database connection failed",
    };
  }
}

export async function GET() {
  const [database, ollama] = await Promise.all([
    checkDatabase(),
    listOllamaModels(2000),
  ]);

  const authConfigured = {
    secret: Boolean(process.env.AUTH_SECRET?.trim()),
    github: Boolean(
      process.env.AUTH_GITHUB_ID?.trim() &&
        process.env.AUTH_GITHUB_SECRET?.trim()
    ),
    google: Boolean(
      process.env.AUTH_GOOGLE_ID?.trim() &&
        process.env.AUTH_GOOGLE_SECRET?.trim()
    ),
  };

  return NextResponse.json({
    status: database.connected ? "ok" : "degraded",
    database,
    ollama: {
      baseUrl: getOllamaBaseUrl(),
      defaultModel: getDefaultOllamaModel(),
      reachable: ollama.reachable,
      configured: ollama.configured,
      cloudEnv: ollama.cloudEnv,
      models: ollama.models,
      error: ollama.error,
    },
    auth: authConfigured,
    timestamp: new Date().toISOString(),
  });
}
