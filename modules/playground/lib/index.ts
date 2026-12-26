import { TemplateFile, TemplateFolder } from "./path-to-json";

export function formatFileName(
  filename: string,
  fileExtension?: string
): string {
  const ext = (fileExtension ?? "").trim().replace(/^\.+/, "");
  return ext ? `${filename}.${ext}` : filename;
}

export function findFilePath(
  file: TemplateFile,
  folder: TemplateFolder,
  pathSoFar: string[] = []
): string | null {
  let fallbackPath: string | null = null;

  const search = (
    currentFolder: TemplateFolder,
    currentPath: string[]
  ): string | null => {
    for (const item of currentFolder.items) {
      if ("folderName" in item) {
        const result = search(item, [...currentPath, item.folderName]);
        if (result) return result;
      } else {
        const itemPath = [
          ...currentPath,
          formatFileName(item.filename, item.fileExtension),
        ].join("/");

        if (item === file) return itemPath;
        if (
          fallbackPath === null &&
          item.filename === file.filename &&
          item.fileExtension === file.fileExtension
        ) {
          fallbackPath = itemPath;
        }
      }
    }

    return null;
  };

  return search(folder, pathSoFar) || fallbackPath;
}

export const generateFileId = (
  file: TemplateFile,
  rootFolder: TemplateFolder | null
): string => {
  if (rootFolder) {
    const path = findFilePath(file, rootFolder)?.replace(/^\/+/, "") || "";
    if (path) return path;
  }
  return formatFileName(file.filename, file.fileExtension);
};

export function findFirstEntryFile(
  rootFolder: TemplateFolder
): { file: TemplateFile; path: string } | null {
  const preferredPaths = [
    "src/App.tsx",
    "app/page.tsx",
    "src/App.vue",
    "src/app/app.component.ts",
    "src/index.ts",
    "index.js",
    "index.html",
  ];

  const allFiles: Array<{ file: TemplateFile; path: string }> = [];
  const walk = (folder: TemplateFolder, prefix: string) => {
    for (const item of folder.items) {
      if ("folderName" in item) {
        walk(item, prefix ? `${prefix}/${item.folderName}` : item.folderName);
      } else {
        const name = formatFileName(item.filename, item.fileExtension);
        allFiles.push({ file: item, path: prefix ? `${prefix}/${name}` : name });
      }
    }
  };
  walk(rootFolder, "");

  for (const preferred of preferredPaths) {
    const found = allFiles.find((entry) => entry.path === preferred);
    if (found) return found;
  }

  return allFiles[0] ?? null;
}
