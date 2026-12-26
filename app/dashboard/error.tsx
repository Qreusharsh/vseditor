"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RefreshCw, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Dashboard error boundary:", error);
  }, [error]);

  const isDbIssue = /prisma|mongo|server selection|timed out|internalerror/i.test(
    error.message
  );

  return (
    <div className="flex items-center justify-center min-h-[70vh] p-6">
      <div className="max-w-lg w-full rounded-xl border bg-card p-6 space-y-4 text-center shadow-sm">
        <AlertTriangle className="h-10 w-10 text-destructive mx-auto" />
        <h2 className="text-xl font-semibold">
          {isDbIssue ? "Database Connection Error" : "Unable to Load Dashboard"}
        </h2>
        <p className="text-sm text-muted-foreground break-words">
          {isDbIssue
            ? "Could not reach MongoDB. Verify your DATABASE_URL in .env and make sure your current IP address is allowed in MongoDB Atlas Network Access."
            : error.message || "An unexpected error occurred."}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Button onClick={reset}>
            <RefreshCw className="h-4 w-4 mr-2" />
            Retry
          </Button>
          <Button variant="outline" asChild>
            <Link href="/settings">
              <Settings className="h-4 w-4 mr-2" />
              Check System Status
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
