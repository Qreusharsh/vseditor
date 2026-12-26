import { SidebarProvider } from "@/components/ui/sidebar";
import { getAllPlaygroundForUser } from "@/modules/dashboard/actions";
import { DashboardSidebar } from "@/modules/dashboard/components/dashboard-sidebar";

const technologyIconMap: Record<string, string> = {
  REACT: "Zap",
  NEXTJS: "Lightbulb",
  EXPRESS: "Database",
  VUE: "Compass",
  HONO: "FlameIcon",
  ANGULAR: "Terminal",
};

export async function DashboardShell({
  children,
}: {
  children: React.ReactNode;
}) {
  let playgroundData: Awaited<ReturnType<typeof getAllPlaygroundForUser>> = [];
  try {
    playgroundData = await getAllPlaygroundForUser();
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "digest" in error &&
      error.digest === "DYNAMIC_SERVER_USAGE"
    ) {
      throw error;
    }
    console.error("DashboardShell failed to load playgrounds:", error);
  }

  const formattedPlaygroundData = (playgroundData ?? []).map((item) => ({
    id: item.id,
    name: item.title,
    starred: item.Starmark?.[0]?.isMarked || false,
    icon: technologyIconMap[item.template] || "Code2",
  }));

  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full overflow-x-hidden">
        <DashboardSidebar initialPlaygroundData={formattedPlaygroundData} />
        <main className="flex-1 min-w-0">{children}</main>
      </div>
    </SidebarProvider>
  );
}
