import { create } from "zustand";
import { toast } from "sonner";
import type { WebContainer } from "@webcontainer/api";

import type { TemplateFile, TemplateFolder } from "../lib/path-to-json";
import { formatFileName, generateFileId } from "../lib";

export interface OpenFile extends TemplateFile {
  id: string;
  hasUnsavedChanges: boolean;
  content: string;
  originalContent: string;
}

type SaveFn = (data: TemplateFolder, options?: { silent?: boolean }) => Promise<void>;

interface FileExplorerState {
  playgroundId: string;
  templateData: TemplateFolder | null;
  openFiles: OpenFile[];
  activeFileId: string | null;
  editorContent: string;

  setPlaygroundId: (id: string) => void;
  setTemplateData: (data: TemplateFolder | null) => void;
  setEditorContent: (content: string) => void;
  setOpenFiles: (files: OpenFile[]) => void;
  setActiveFileId: (fileId: string | null) => void;

  openFile: (file: TemplateFile, explicitPath?: string) => void;
  closeFile: (fileId: string) => void;
  closeAllFiles: () => void;

  handleAddFile: (
    newFile: TemplateFile,
    parentPath: string,
    writeFileSync: (filePath: string, content: string) => Promise<void>,
    instance: WebContainer | null,
    saveTemplateData: SaveFn
  ) => Promise<void>;

  handleAddFolder: (
    newFolder: TemplateFolder,
    parentPath: string,
    instance: WebContainer | null,
    saveTemplateData: SaveFn
  ) => Promise<void>;

  handleDeleteFile: (
    file: TemplateFile,
    parentPath: string,
    saveTemplateData: SaveFn,
    instance?: WebContainer | null
  ) => Promise<void>;

  handleDeleteFolder: (
    folder: TemplateFolder,
    parentPath: string,
    saveTemplateData: SaveFn,
    instance?: WebContainer | null
  ) => Promise<void>;

  handleRenameFile: (
    file: TemplateFile,
    newFilename: string,
    newExtension: string,
    parentPath: string,
    saveTemplateData: SaveFn,
    instance?: WebContainer | null
  ) => Promise<void>;

  handleRenameFolder: (
    folder: TemplateFolder,
    newFolderName: string,
    parentPath: string,
    saveTemplateData: SaveFn,
    instance?: WebContainer | null
  ) => Promise<void>;

  updateFileContent: (fileId: string, content: string) => void;
}

function resolveFolder(
  root: TemplateFolder,
  parentPath: string
): TemplateFolder | null {
  let currentFolder = root;
  const pathParts = parentPath.split("/").filter(Boolean);

  for (const part of pathParts) {
    const nextFolder = currentFolder.items.find(
      (item): item is TemplateFolder =>
        "folderName" in item && item.folderName === part
    );
    if (!nextFolder) return null;
    currentFolder = nextFolder;
  }
  return currentFolder;
}

function joinPath(parentPath: string, name: string): string {
  return parentPath ? `${parentPath}/${name}` : name;
}

export const useFileExplorer = create<FileExplorerState>((set, get) => ({
  templateData: null,
  playgroundId: "",
  openFiles: [],
  activeFileId: null,
  editorContent: "",

  setTemplateData: (data) => set({ templateData: data }),

  setPlaygroundId(id) {
    if (get().playgroundId === id) return;
    set({
      playgroundId: id,
      templateData: null,
      openFiles: [],
      activeFileId: null,
      editorContent: "",
    });
  },

  setEditorContent: (content) => set({ editorContent: content }),
  setOpenFiles: (files) => set({ openFiles: files }),

  setActiveFileId: (fileId) => {
    const match = fileId ? get().openFiles.find((f) => f.id === fileId) : null;
    set({
      activeFileId: fileId,
      editorContent: match?.content ?? "",
    });
  },

  openFile: (file, explicitPath) => {
    const fileId =
      explicitPath?.replace(/^\/+/, "") ||
      generateFileId(file, get().templateData);
    const { openFiles } = get();
    const existingFile = openFiles.find((f) => f.id === fileId);

    if (existingFile) {
      set({ activeFileId: fileId, editorContent: existingFile.content });
      return;
    }

    const content = file.content ?? "";
    const newOpenFile: OpenFile = {
      ...file,
      id: fileId,
      hasUnsavedChanges: false,
      content,
      originalContent: content,
    };

    set((state) => ({
      openFiles: [...state.openFiles, newOpenFile],
      activeFileId: fileId,
      editorContent: content,
    }));
  },

  closeFile: (fileId) => {
    const { openFiles, activeFileId } = get();
    const newFiles = openFiles.filter((f) => f.id !== fileId);

    let newActiveFileId = activeFileId;
    let newEditorContent = get().editorContent;

    if (activeFileId === fileId) {
      if (newFiles.length > 0) {
        const lastFile = newFiles[newFiles.length - 1];
        newActiveFileId = lastFile.id;
        newEditorContent = lastFile.content;
      } else {
        newActiveFileId = null;
        newEditorContent = "";
      }
    }

    set({
      openFiles: newFiles,
      activeFileId: newActiveFileId,
      editorContent: newEditorContent,
    });
  },

  closeAllFiles: () => {
    set({
      openFiles: [],
      activeFileId: null,
      editorContent: "",
    });
  },

  handleAddFile: async (
    newFile,
    parentPath,
    writeFileSync,
    instance,
    saveTemplateData
  ) => {
    const { templateData } = get();
    if (!templateData) return;

    const cleanExt = newFile.fileExtension.trim().replace(/^\.+/, "");
    const normalizedFile: TemplateFile = {
      filename: newFile.filename.trim(),
      fileExtension: cleanExt,
      content: newFile.content ?? "",
    };
    const displayName = formatFileName(
      normalizedFile.filename,
      normalizedFile.fileExtension
    );

    const updatedTemplateData = JSON.parse(
      JSON.stringify(templateData)
    ) as TemplateFolder;
    const currentFolder = resolveFolder(updatedTemplateData, parentPath);
    if (!currentFolder) {
      toast.error("Target folder not found.");
      return;
    }

    const exists = currentFolder.items.some(
      (item) =>
        "filename" in item &&
        formatFileName(item.filename, item.fileExtension) === displayName
    );
    if (exists) {
      toast.error(`File "${displayName}" already exists.`);
      return;
    }

    const previousTemplateData = templateData;
    currentFolder.items.push(normalizedFile);
    set({ templateData: updatedTemplateData });

    try {
      await saveTemplateData(updatedTemplateData, { silent: true });

      const filePath = joinPath(parentPath, displayName);
      if (instance && writeFileSync) {
        try {
          await writeFileSync(filePath, normalizedFile.content);
        } catch (wcError) {
          console.warn("Could not sync new file to WebContainer:", wcError);
        }
      }

      get().openFile(normalizedFile, filePath);
      toast.success(`Created file: ${displayName}`);
    } catch (error) {
      set({ templateData: previousTemplateData });
      console.error("Error adding file:", error);
      toast.error("Failed to create file");
    }
  },

  handleAddFolder: async (newFolder, parentPath, instance, saveTemplateData) => {
    const { templateData } = get();
    if (!templateData) return;

    const folderName = newFolder.folderName.trim();
    const updatedTemplateData = JSON.parse(
      JSON.stringify(templateData)
    ) as TemplateFolder;
    const currentFolder = resolveFolder(updatedTemplateData, parentPath);
    if (!currentFolder) {
      toast.error("Target folder not found.");
      return;
    }

    const exists = currentFolder.items.some(
      (item) => "folderName" in item && item.folderName === folderName
    );
    if (exists) {
      toast.error(`Folder "${folderName}" already exists.`);
      return;
    }

    const previousTemplateData = templateData;
    currentFolder.items.push({ folderName, items: [] });
    set({ templateData: updatedTemplateData });

    try {
      await saveTemplateData(updatedTemplateData, { silent: true });

      if (instance?.fs) {
        const folderPath = joinPath(parentPath, folderName);
        try {
          await instance.fs.mkdir(folderPath, { recursive: true });
        } catch (wcError) {
          console.warn("Could not sync new folder to WebContainer:", wcError);
        }
      }

      toast.success(`Created folder: ${folderName}`);
    } catch (error) {
      set({ templateData: previousTemplateData });
      console.error("Error adding folder:", error);
      toast.error("Failed to create folder");
    }
  },

  handleDeleteFile: async (file, parentPath, saveTemplateData, instance) => {
    const { templateData, openFiles } = get();
    if (!templateData) return;

    const displayName = formatFileName(file.filename, file.fileExtension);
    const filePath = joinPath(parentPath, displayName);

    const updatedTemplateData = JSON.parse(
      JSON.stringify(templateData)
    ) as TemplateFolder;
    const currentFolder = resolveFolder(updatedTemplateData, parentPath);
    if (!currentFolder) return;

    currentFolder.items = currentFolder.items.filter(
      (item) =>
        !("filename" in item) ||
        item.filename !== file.filename ||
        item.fileExtension !== file.fileExtension
    );

    const previousTemplateData = templateData;
    set({ templateData: updatedTemplateData });

    try {
      await saveTemplateData(updatedTemplateData, { silent: true });

      if (openFiles.some((f) => f.id === filePath)) {
        get().closeFile(filePath);
      }

      if (instance?.fs) {
        try {
          await instance.fs.rm(filePath, { force: true });
        } catch (wcError) {
          console.warn("Could not remove file from WebContainer:", wcError);
        }
      }

      toast.success(`Deleted file: ${displayName}`);
    } catch (error) {
      set({ templateData: previousTemplateData });
      console.error("Error deleting file:", error);
      toast.error("Failed to delete file");
    }
  },

  handleDeleteFolder: async (folder, parentPath, saveTemplateData, instance) => {
    const { templateData } = get();
    if (!templateData) return;

    const folderPath = joinPath(parentPath, folder.folderName);
    const updatedTemplateData = JSON.parse(
      JSON.stringify(templateData)
    ) as TemplateFolder;
    const currentFolder = resolveFolder(updatedTemplateData, parentPath);
    if (!currentFolder) return;

    currentFolder.items = currentFolder.items.filter(
      (item) =>
        !("folderName" in item) || item.folderName !== folder.folderName
    );

    const previousTemplateData = templateData;
    set({ templateData: updatedTemplateData });

    try {
      await saveTemplateData(updatedTemplateData, { silent: true });

      const prefix = `${folderPath}/`;
      get()
        .openFiles.filter((f) => f.id.startsWith(prefix))
        .forEach((f) => get().closeFile(f.id));

      if (instance?.fs) {
        try {
          await instance.fs.rm(folderPath, { recursive: true, force: true });
        } catch (wcError) {
          console.warn("Could not remove folder from WebContainer:", wcError);
        }
      }

      toast.success(`Deleted folder: ${folder.folderName}`);
    } catch (error) {
      set({ templateData: previousTemplateData });
      console.error("Error deleting folder:", error);
      toast.error("Failed to delete folder");
    }
  },

  handleRenameFile: async (
    file,
    newFilename,
    newExtension,
    parentPath,
    saveTemplateData,
    instance
  ) => {
    const { templateData, openFiles, activeFileId } = get();
    if (!templateData) return;

    const cleanName = newFilename.trim();
    const cleanExt = newExtension.trim().replace(/^\.+/, "");
    const oldDisplayName = formatFileName(file.filename, file.fileExtension);
    const newDisplayName = formatFileName(cleanName, cleanExt);
    const oldFileId = joinPath(parentPath, oldDisplayName);
    const newFileId = joinPath(parentPath, newDisplayName);

    if (oldFileId === newFileId) return;

    const updatedTemplateData = JSON.parse(
      JSON.stringify(templateData)
    ) as TemplateFolder;
    const currentFolder = resolveFolder(updatedTemplateData, parentPath);
    if (!currentFolder) return;

    const duplicate = currentFolder.items.some(
      (item) =>
        "filename" in item &&
        formatFileName(item.filename, item.fileExtension) === newDisplayName
    );
    if (duplicate) {
      toast.error(`File "${newDisplayName}" already exists.`);
      return;
    }

    const fileIndex = currentFolder.items.findIndex(
      (item) =>
        "filename" in item &&
        item.filename === file.filename &&
        item.fileExtension === file.fileExtension
    );
    if (fileIndex === -1) return;

    const previousTemplateData = templateData;
    const previousOpenFiles = openFiles;
    const previousActiveFileId = activeFileId;

    const target = currentFolder.items[fileIndex] as TemplateFile;
    currentFolder.items[fileIndex] = {
      ...target,
      filename: cleanName,
      fileExtension: cleanExt,
    };

    const updatedOpenFiles = openFiles.map((f) =>
      f.id === oldFileId
        ? { ...f, id: newFileId, filename: cleanName, fileExtension: cleanExt }
        : f
    );

    set({
      templateData: updatedTemplateData,
      openFiles: updatedOpenFiles,
      activeFileId: activeFileId === oldFileId ? newFileId : activeFileId,
    });

    try {
      await saveTemplateData(updatedTemplateData, { silent: true });

      if (instance?.fs) {
        try {
          await instance.fs.rename(oldFileId, newFileId);
        } catch (wcError) {
          console.warn("Could not rename file in WebContainer:", wcError);
        }
      }

      toast.success(`Renamed file to: ${newDisplayName}`);
    } catch (error) {
      set({
        templateData: previousTemplateData,
        openFiles: previousOpenFiles,
        activeFileId: previousActiveFileId,
      });
      console.error("Error renaming file:", error);
      toast.error("Failed to rename file");
    }
  },

  handleRenameFolder: async (
    folder,
    newFolderName,
    parentPath,
    saveTemplateData,
    instance
  ) => {
    const { templateData, openFiles, activeFileId } = get();
    if (!templateData) return;

    const cleanName = newFolderName.trim();
    if (cleanName === folder.folderName) return;

    const updatedTemplateData = JSON.parse(
      JSON.stringify(templateData)
    ) as TemplateFolder;
    const currentFolder = resolveFolder(updatedTemplateData, parentPath);
    if (!currentFolder) return;

    const duplicate = currentFolder.items.some(
      (item) => "folderName" in item && item.folderName === cleanName
    );
    if (duplicate) {
      toast.error(`Folder "${cleanName}" already exists.`);
      return;
    }

    const folderIndex = currentFolder.items.findIndex(
      (item) => "folderName" in item && item.folderName === folder.folderName
    );
    if (folderIndex === -1) return;

    const previousTemplateData = templateData;
    const previousOpenFiles = openFiles;
    const previousActiveFileId = activeFileId;

    const target = currentFolder.items[folderIndex] as TemplateFolder;
    currentFolder.items[folderIndex] = { ...target, folderName: cleanName };

    const oldFolderPath = joinPath(parentPath, folder.folderName);
    const newFolderPath = joinPath(parentPath, cleanName);
    const oldPrefix = `${oldFolderPath}/`;
    const newPrefix = `${newFolderPath}/`;

    const updatedOpenFiles = openFiles.map((file) =>
      file.id.startsWith(oldPrefix)
        ? { ...file, id: `${newPrefix}${file.id.slice(oldPrefix.length)}` }
        : file
    );
    const updatedActiveFileId = activeFileId?.startsWith(oldPrefix)
      ? `${newPrefix}${activeFileId.slice(oldPrefix.length)}`
      : activeFileId;

    set({
      templateData: updatedTemplateData,
      openFiles: updatedOpenFiles,
      activeFileId: updatedActiveFileId,
    });

    try {
      await saveTemplateData(updatedTemplateData, { silent: true });

      if (instance?.fs) {
        try {
          await instance.fs.rename(oldFolderPath, newFolderPath);
        } catch (wcError) {
          console.warn("Could not rename folder in WebContainer:", wcError);
        }
      }

      toast.success(`Renamed folder to: ${cleanName}`);
    } catch (error) {
      set({
        templateData: previousTemplateData,
        openFiles: previousOpenFiles,
        activeFileId: previousActiveFileId,
      });
      console.error("Error renaming folder:", error);
      toast.error("Failed to rename folder");
    }
  },

  updateFileContent: (fileId, content) => {
    set((state) => ({
      openFiles: state.openFiles.map((file) =>
        file.id === fileId
          ? {
              ...file,
              content,
              hasUnsavedChanges: content !== file.originalContent,
            }
          : file
      ),
      editorContent:
        fileId === state.activeFileId ? content : state.editorContent,
    }));
  },
}));
