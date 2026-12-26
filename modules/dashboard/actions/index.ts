"use server";

import { db } from "@/lib/db";
import { currentUser } from "@/modules/auth/actions";
import type {
  TemplateFolder,
  TemplateItem,
} from "@/modules/playground/lib/path-to-json";
import { revalidatePath } from "next/cache";

type PlaygroundTemplate =
  | "REACT"
  | "NEXTJS"
  | "EXPRESS"
  | "VUE"
  | "HONO"
  | "ANGULAR";

async function requireCurrentUser(): Promise<{ id: string }> {
  const user = await currentUser();
  if (!user?.id) {
    throw new Error("You must be signed in to manage playgrounds.");
  }
  return { id: user.id };
}

export const toggleStarMarked = async (
  playgroundId: string,
  isChecked: boolean
) => {
  const user = await requireCurrentUser();
  const playground = await db.playground.findFirst({
    where: { id: playgroundId, userId: user.id },
    select: { id: true },
  });

  if (!playground) {
    throw new Error("Playground not found.");
  }

  if (isChecked) {
    await db.starMark.upsert({
      where: {
        userId_playgroundId: { userId: user.id, playgroundId },
      },
      create: { userId: user.id, playgroundId, isMarked: true },
      update: { isMarked: true },
    });
  } else {
    await db.starMark.deleteMany({
      where: { userId: user.id, playgroundId },
    });
  }

  revalidatePath("/dashboard");
  revalidatePath("/playgrounds");
  return { success: true, isMarked: isChecked };
};

export const getAllPlaygroundForUser = async () => {
  const user = await currentUser();
  if (!user?.id) return [];

  return db.playground.findMany({
    where: { userId: user.id },
    orderBy: { updatedAt: "desc" },
    include: {
      user: true,
      Starmark: {
        where: { userId: user.id },
        select: { isMarked: true },
      },
    },
  });
};

export const createPlayground = async (data: {
  title: string;
  template: PlaygroundTemplate;
  description?: string;
}) => {
  const user = await requireCurrentUser();
  const title = data.title.trim();
  if (!title) {
    throw new Error("A project title is required.");
  }

  const playground = await db.playground.create({
    data: {
      title,
      description: data.description?.trim() || undefined,
      template: data.template,
      userId: user.id,
    },
  });

  revalidatePath("/dashboard");
  revalidatePath("/playgrounds");
  return playground;
};

export const deleteProjectById = async (id: string) => {
  const user = await requireCurrentUser();
  const playground = await db.playground.findFirst({
    where: { id, userId: user.id },
    select: { id: true },
  });

  if (!playground) {
    throw new Error("Playground not found.");
  }

  await db.playground.delete({ where: { id: playground.id } });
  revalidatePath("/dashboard");
  revalidatePath("/playgrounds");
};

export const editProjectById = async (
  id: string,
  data: { title: string; description: string }
) => {
  const user = await requireCurrentUser();
  const title = data.title.trim();
  if (!title) {
    throw new Error("A project title is required.");
  }

  const playground = await db.playground.findFirst({
    where: { id, userId: user.id },
    select: { id: true },
  });

  if (!playground) {
    throw new Error("Playground not found.");
  }

  await db.playground.update({
    where: { id: playground.id },
    data: { title, description: data.description },
  });
  revalidatePath("/dashboard");
  revalidatePath("/playgrounds");
};

export const duplicateProjectById = async (id: string) => {
  const user = await requireCurrentUser();
  const original = await db.playground.findFirst({
    where: { id, userId: user.id },
    include: { templateFiles: true },
  });

  if (!original) {
    throw new Error("Playground not found.");
  }

  const duplicatedPlayground = await db.playground.create({
    data: {
      title: `${original.title} (Copy)`,
      description: original.description,
      template: original.template,
      userId: user.id,
      templateFiles: {
        create: original.templateFiles.map(({ content }) => ({
          content:
            typeof content === "string" ? content : JSON.stringify(content),
        })),
      },
    },
  });

  revalidatePath("/dashboard");
  revalidatePath("/playgrounds");
  return duplicatedPlayground;
};

const IGNORED_PATH_SEGMENTS = new Set([
  "node_modules",
  ".git",
  ".next",
  "dist",
  "build",
  "out",
  "coverage",
  ".turbo",
  ".cache",
]);

const IGNORED_FILENAMES = new Set([
  "package-lock.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "bun.lockb",
  ".DS_Store",
]);

const BINARY_EXTENSIONS = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "ico",
  "bmp",
  "woff",
  "woff2",
  "ttf",
  "otf",
  "eot",
  "mp3",
  "mp4",
  "wav",
  "avi",
  "mov",
  "pdf",
  "zip",
  "tar",
  "gz",
  "wasm",
]);

function parseGithubRepoUrl(input: string): { owner: string; repo: string } {
  const trimmed = input.trim().replace(/\.git$/i, "");
  const shortMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (shortMatch) {
    return { owner: shortMatch[1], repo: shortMatch[2] };
  }

  try {
    const url = new URL(trimmed);
    if (url.hostname !== "github.com" && url.hostname !== "www.github.com") {
      throw new Error("Please enter a valid GitHub repository URL.");
    }
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts.length < 2) {
      throw new Error("Repository URL must include owner and repo name.");
    }
    return { owner: parts[0], repo: parts[1] };
  } catch {
    throw new Error(
      "Enter a valid GitHub URL (e.g. https://github.com/owner/repo) or owner/repo."
    );
  }
}

function detectTemplateFromPackageJson(content?: string): PlaygroundTemplate {
  if (!content) return "REACT";
  try {
    const pkg = JSON.parse(content) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    if (deps.next) return "NEXTJS";
    if (deps["@angular/core"]) return "ANGULAR";
    if (deps.vue) return "VUE";
    if (deps.hono) return "HONO";
    if (deps.express) return "EXPRESS";
    return "REACT";
  } catch {
    return "REACT";
  }
}

function insertFileIntoTree(
  root: TemplateFolder,
  filePath: string,
  content: string
) {
  const segments = filePath.split("/").filter(Boolean);
  const fullName = segments.pop();
  if (!fullName) return;

  let current = root;
  for (const seg of segments) {
    let existing = current.items.find(
      (item): item is TemplateFolder =>
        "folderName" in item && item.folderName === seg
    );
    if (!existing) {
      existing = { folderName: seg, items: [] };
      current.items.push(existing);
    }
    current = existing;
  }

  const lastDot = fullName.lastIndexOf(".");
  const hasExt = lastDot > 0;
  const filename = hasExt ? fullName.slice(0, lastDot) : fullName;
  const fileExtension = hasExt ? fullName.slice(lastDot + 1) : "";

  const item: TemplateItem = { filename, fileExtension, content };
  current.items.push(item);
}

export const importGithubRepo = async (repoUrl: string) => {
  const user = await requireCurrentUser();
  const { owner, repo } = parseGithubRepoUrl(repoUrl);

  const repoRes = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
    {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "VibeCode-Editor",
      },
      signal: AbortSignal.timeout(10000),
      cache: "no-store",
    }
  );

  if (!repoRes.ok) {
    if (repoRes.status === 404) {
      throw new Error(
        `Repository "${owner}/${repo}" was not found or is private.`
      );
    }
    throw new Error(`GitHub API error (${repoRes.status}). Please try again.`);
  }

  const repoMeta = (await repoRes.json()) as {
    name: string;
    description: string | null;
    default_branch: string;
  };

  const treeRes = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(repoMeta.default_branch)}?recursive=1`,
    {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "VibeCode-Editor",
      },
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
    }
  );

  if (!treeRes.ok) {
    throw new Error(`Failed to fetch repository file tree (${treeRes.status}).`);
  }

  const treeData = (await treeRes.json()) as {
    tree?: Array<{ path: string; type: string; size?: number }>;
  };

  const MAX_FILES = 60;
  const MAX_FILE_BYTES = 180 * 1024;

  const filesToFetch = (treeData.tree ?? [])
    .filter((entry) => {
      if (entry.type !== "blob") return false;
      if ((entry.size ?? 0) > MAX_FILE_BYTES) return false;
      const parts = entry.path.split("/");
      if (parts.some((p) => IGNORED_PATH_SEGMENTS.has(p))) return false;
      const fileName = parts[parts.length - 1];
      if (IGNORED_FILENAMES.has(fileName)) return false;
      const dot = fileName.lastIndexOf(".");
      if (dot > 0) {
        const ext = fileName.slice(dot + 1).toLowerCase();
        if (BINARY_EXTENSIONS.has(ext)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      // Prioritize package.json and shallow files first
      if (a.path === "package.json") return -1;
      if (b.path === "package.json") return 1;
      return a.path.split("/").length - b.path.split("/").length;
    })
    .slice(0, MAX_FILES);

  if (filesToFetch.length === 0) {
    throw new Error("No importable text files were found in this repository.");
  }

  const rootFolder: TemplateFolder = {
    folderName: repoMeta.name || repo,
    items: [],
  };
  let packageJsonContent: string | undefined;

  const batchSize = 8;
  for (let i = 0; i < filesToFetch.length; i += batchSize) {
    const batch = filesToFetch.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async (entry) => {
        const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(repoMeta.default_branch)}/${entry.path
          .split("/")
          .map(encodeURIComponent)
          .join("/")}`;
        const fileRes = await fetch(rawUrl, {
          signal: AbortSignal.timeout(10000),
          cache: "no-store",
        });
        if (!fileRes.ok) return;
        const text = await fileRes.text();
        if (entry.path === "package.json") {
          packageJsonContent = text;
        }
        insertFileIntoTree(rootFolder, entry.path, text);
      })
    );
  }

  const detectedTemplate = detectTemplateFromPackageJson(packageJsonContent);

  const playground = await db.playground.create({
    data: {
      title: repoMeta.name || repo,
      description:
        repoMeta.description || `Imported from github.com/${owner}/${repo}`,
      template: detectedTemplate,
      userId: user.id,
      templateFiles: {
        create: {
          content: JSON.stringify(rootFolder),
        },
      },
    },
  });

  revalidatePath("/dashboard");
  revalidatePath("/playgrounds");
  return playground;
};
