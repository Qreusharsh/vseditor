import { DashboardShell } from "@/modules/dashboard/components/dashboard-shell";

export const dynamic = "force-dynamic";

export default function PlaygroundsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <DashboardShell>{children}</DashboardShell>;
}
