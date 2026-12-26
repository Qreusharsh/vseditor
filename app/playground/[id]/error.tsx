"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function PlaygroundError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Playground error boundary:", error);
  }, [error]);

  return (
    <div className="flex flex-col items-center justify-center min-h-screen w-full p-6 text-center">
      <div className="max-w-md w-full rounded-xl border bg-card p-6 space-y-4 shadow-sm">
        <AlertTriangle className="h-10 w-10 text-destructive mx-auto" />
        <h2 className="text-xl font-semibold">Unable to load playground</h2>
        <p className="text-sm text-muted-foreground break-words">
          {error.message || "An unexpected error occurred while loading this playground."}
        </p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <Button onClick={reset}>
            <RefreshCw className="h-4 w-4 mr-2" />
            Try Again
          </Button>
          <Button variant="outline" asChild>
            <Link href="/dashboard">Back to Dashboard</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
