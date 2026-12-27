"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Bot,
  CheckCircle2,
  Database,
  LogOut,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { signOut } from "next-auth/react";

interface HealthResponse {
  status: "ok" | "degraded";
  database: { connected: boolean; error?: string };
  ollama: {
    baseUrl: string;
    defaultModel: string;
    reachable: boolean;
    models: string[];
    configured?: boolean;
    cloudEnv?: boolean;
    error?: string;
  };
  auth: {
    secret: boolean;
    github: boolean;
    google: boolean;
  };
  timestamp: string;
}

interface SettingsPanelProps {
  user: {
    name?: string | null;
    email?: string | null;
    role?: string | null;
  } | null;
}

export default function SettingsPanel({ user }: SettingsPanelProps) {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [isChecking, setIsChecking] = useState(true);

  const checkHealth = useCallback(async () => {
    setIsChecking(true);
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as HealthResponse;
        setHealth(data);
      }
    } catch (error) {
      console.error("Failed to fetch health status:", error);
    } finally {
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    void checkHealth();
  }, [checkHealth]);

  const StatusBadge = ({ ok, okLabel, failLabel }: { ok: boolean; okLabel: string; failLabel: string }) =>
    ok ? (
      <Badge variant="outline" className="border-green-600/40 text-green-600 dark:text-green-400 gap-1">
        <CheckCircle2 className="h-3.5 w-3.5" />
        {okLabel}
      </Badge>
    ) : (
      <Badge variant="outline" className="border-red-600/40 text-red-600 dark:text-red-400 gap-1">
        <XCircle className="h-3.5 w-3.5" />
        {failLabel}
      </Badge>
    );

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
          <p className="text-sm text-muted-foreground">
            Account details, appearance, and live service diagnostics.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void checkHealth()}
          disabled={isChecking}
        >
          <RefreshCw
            className={`h-4 w-4 mr-2 ${isChecking ? "animate-spin" : ""}`}
          />
          Refresh Status
        </Button>
      </div>

      {/* Account */}
      <Card>
        <CardHeader>
          <CardTitle>Account</CardTitle>
          <CardDescription>Your signed-in VibeCode Editor profile.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 text-sm">
            <p className="font-medium">{user?.name || "Signed-in user"}</p>
            <p className="text-muted-foreground">{user?.email || "No email"}</p>
            {user?.role && (
              <Badge variant="secondary" className="mt-1">
                {user.role}
              </Badge>
            )}
          </div>
          <Button
            variant="outline"
            onClick={() => void signOut({ callbackUrl: "/" })}
          >
            <LogOut className="h-4 w-4 mr-2" />
            Sign Out
          </Button>
        </CardContent>
      </Card>

      {/* Appearance */}
      <Card>
        <CardHeader>
          <CardTitle>Appearance</CardTitle>
          <CardDescription>Toggle between light and dark themes across the IDE and Monaco editor.</CardDescription>
        </CardHeader>
        <CardContent className="flex items-center justify-between">
          <span className="text-sm">Theme</span>
          <ThemeToggle />
        </CardContent>
      </Card>

      {/* System Health */}
      <Card>
        <CardHeader>
          <CardTitle>Service Diagnostics</CardTitle>
          <CardDescription>
            Live status for MongoDB, local Ollama AI, and OAuth configuration.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-start justify-between gap-4 border-b pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 font-medium text-sm">
                <Database className="h-4 w-4" />
                MongoDB Database
              </div>
              {health && !health.database.connected && (
                <p className="text-xs text-muted-foreground break-words max-w-xl">
                  {health.database.error}
                </p>
              )}
            </div>
            {health ? (
              <StatusBadge
                ok={health.database.connected}
                okLabel="Connected"
                failLabel="Unreachable"
              />
            ) : (
              <span className="text-xs text-muted-foreground">Checking...</span>
            )}
          </div>

          <div className="flex items-start justify-between gap-4 border-b pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 font-medium text-sm">
                <Bot className="h-4 w-4" />
                Ollama AI Service
              </div>
              <p className="text-xs text-muted-foreground">
                Endpoint: <code>{health?.ollama.baseUrl || "http://localhost:11434"}</code>{" "}
                • Default model: <code>{health?.ollama.defaultModel || "codellama:latest"}</code>
              </p>
              {health?.ollama.reachable && health.ollama.models.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  Installed models: {health.ollama.models.join(", ")}
                </p>
              )}
              {health && !health.ollama.reachable && (
                <p className="text-xs text-muted-foreground">
                  {health.ollama.cloudEnv && health.ollama.configured === false ? (
                    <>
                      This deployment runs on Vercel, which cannot reach{" "}
                      <code>localhost</code>. Set <code>OLLAMA_BASE_URL</code> in
                      Vercel Environment Variables to a publicly reachable Ollama
                      endpoint (e.g. Cloudflare Tunnel or hosted Ollama server).
                    </>
                  ) : (
                    <>
                      Start Ollama and run{" "}
                      <code>ollama run {health.ollama.defaultModel}</code> to
                      enable inline completions and AI chat.
                    </>
                  )}
                </p>
              )}
            </div>
            {health ? (
              <StatusBadge
                ok={health.ollama.reachable}
                okLabel="Online"
                failLabel="Offline"
              />
            ) : (
              <span className="text-xs text-muted-foreground">Checking...</span>
            )}
          </div>

          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 font-medium text-sm">
                <ShieldCheck className="h-4 w-4" />
                Authentication Providers
              </div>
              <p className="text-xs text-muted-foreground">
                AUTH_SECRET: {health?.auth.secret ? "Set" : "Missing"} • GitHub:{" "}
                {health?.auth.github ? "Configured" : "Not set"} • Google:{" "}
                {health?.auth.google ? "Configured" : "Not set"}
              </p>
            </div>
            {health ? (
              <StatusBadge
                ok={Boolean(
                  health.auth.secret && (health.auth.github || health.auth.google)
                )}
                okLabel="Configured"
                failLabel="Incomplete"
              />
            ) : (
              <span className="text-xs text-muted-foreground">Checking...</span>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
