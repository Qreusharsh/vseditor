import { db } from "@/lib/db";
import { getStarterTemplate } from "@/lib/template";
import { currentUser } from "@/modules/auth/actions";
import { NextResponse } from "next/server";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const user = await currentUser();

  if (!user?.id) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 }
    );
  }

  try {
    const playground = await db.playground.findFirst({
      where: { id, userId: user.id },
      select: { template: true },
    });

    if (!playground) {
      return NextResponse.json(
        { error: "Playground not found" },
        { status: 404 }
      );
    }

    const templateJson = getStarterTemplate(playground.template);
    return NextResponse.json({ success: true, templateJson });
  } catch (error) {
    console.error("Template API error:", error);
    return NextResponse.json(
      {
        error: "Failed to load template from database",
        details: error instanceof Error ? error.message : "Database error",
      },
      { status: 503 }
    );
  }
}
