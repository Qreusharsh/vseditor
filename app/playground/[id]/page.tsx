"use client";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { Separator } from "@/components/ui/separator";
import { SidebarInset, SidebarTrigger } from "@/components/ui/sidebar";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import LoadingStep from "@/modules/playground/components/loader";
import { PlaygroundEditor } from "@/modules/playground/components/playground-editor";
import { TemplateFileTree } from "@/modules/playground/components/playground-explorer";
import ToggleAI from "@/modules/playground/components/toggle-ai";
import { useAISuggestions } from "@/modules/playground/hooks/useAISuggestion";
import { useFileExplorer } from "@/modules/playground/hooks/useFileExplorer";
import { usePlayground } from "@/modules/playground/hooks/usePlayground";
import {
  findFilePath,
  findFirstEntryFile,
  formatFileName,
} from "@/modules/playground/lib";
import type {
  TemplateFile,
  TemplateFolder,
  TemplateItem,
} from "@/modules/playground/lib/path-to-json";
import { useWebContainer } from "@/modules/webcontainers/hooks/useWebContainer";
import {
  AlertCircle,
  ArrowLeft,
  FileText,
  FolderOpen,
  Save,
  Settings,
  X,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import dynamic from "next/dynamic";

const WebContainerPreview = dynamic(
  () => import("@/modules/webcontainers/components/webcontainer-preview"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
        Loading preview...
      </div>
    ),
  }
);

function applyContentUpdates(
  items: TemplateItem[],
  updates: Map<string, string>,
  parentPath = ""
): TemplateItem[] {
  return items.map((item) => {
    if ("folderName" in item) {
      const folderPath = parentPath
        ? `${parentPath}/${item.folderName}`
        : item.folderName;
      return {
        ...item,
        items: applyContentUpdates(item.items, updates, folderPath),
      };
    }

    const itemName = formatFileName(item.filename, item.fileExtension);
    const itemPath = parentPath ? `${parentPath}/${itemName}` : itemName;
    if (updates.has(itemPath)) {
      return { ...item, content: updates.get(itemPath)! };
    }
    return item;
  });
}

const MainPlaygroundPage = () => {
  const { id } = useParams<{ id: string }>();
  const [isPreviewVisible, setIsPreviewVisible] = useState(true);
  const autoOpenedForIdRef = useRef<string | null>(null);

  const {
    playgroundData,
    templateData,
    isLoading,
    error,
    loadPlayground,
    saveTemplateData,
  } = usePlayground(id);

  const aiSuggestions = useAISuggestions();

  const {
    templateData: explorerTemplateData,
    setTemplateData,
    setActiveFileId,
    setPlaygroundId,
    setOpenFiles,
    activeFileId,
    closeAllFiles,
    closeFile,
    openFile,
    openFiles,
    handleAddFile,
    handleAddFolder,
    handleDeleteFile,
    handleDeleteFolder,
    handleRenameFile,
    handleRenameFolder,
    updateFileContent,
  } = useFileExplorer();

  const {
    isLoading: containerLoading,
    error: containerError,
    instance,
    writeFileSync,
  } = useWebContainer(id);

  useEffect(() => {
    setPlaygroundId(id);
    autoOpenedForIdRef.current = null;
  }, [id, setPlaygroundId]);

  useEffect(() => {
    if (!templateData) return;
    setTemplateData(templateData);

    // Auto-open the entry file once per playground load so the editor is ready right away
    if (autoOpenedForIdRef.current !== id) {
      autoOpenedForIdRef.current = id;
      const entry = findFirstEntryFile(templateData);
      if (entry) {
        openFile(entry.file, entry.path);
      }
    }
  }, [id, templateData, setTemplateData, openFile]);

  const wrappedHandleAddFile = useCallback(
    (newFile: TemplateFile, parentPath: string) =>
      handleAddFile(
        newFile,
        parentPath,
        writeFileSync,
        instance,
        saveTemplateData
      ),
    [handleAddFile, writeFileSync, instance, saveTemplateData]
  );

  const wrappedHandleAddFolder = useCallback(
    (newFolder: TemplateFolder, parentPath: string) =>
      handleAddFolder(newFolder, parentPath, instance, saveTemplateData),
    [handleAddFolder, instance, saveTemplateData]
  );

  const wrappedHandleDeleteFile = useCallback(
    (file: TemplateFile, parentPath: string) =>
      handleDeleteFile(file, parentPath, saveTemplateData, instance),
    [handleDeleteFile, saveTemplateData, instance]
  );

  const wrappedHandleDeleteFolder = useCallback(
    (folder: TemplateFolder, parentPath: string) =>
      handleDeleteFolder(folder, parentPath, saveTemplateData, instance),
    [handleDeleteFolder, saveTemplateData, instance]
  );

  const wrappedHandleRenameFile = useCallback(
    (
      file: TemplateFile,
      newFilename: string,
      newExtension: string,
      parentPath: string
    ) =>
      handleRenameFile(
        file,
        newFilename,
        newExtension,
        parentPath,
        saveTemplateData,
        instance
      ),
    [handleRenameFile, saveTemplateData, instance]
  );

  const wrappedHandleRenameFolder = useCallback(
    (folder: TemplateFolder, newFolderName: string, parentPath: string) =>
      handleRenameFolder(
        folder,
        newFolderName,
        parentPath,
        saveTemplateData,
        instance
      ),
    [handleRenameFolder, saveTemplateData, instance]
  );

  const activeFile = useMemo(
    () => openFiles.find((file) => file.id === activeFileId),
    [openFiles, activeFileId]
  );
  const hasUnsavedChanges = useMemo(
    () => openFiles.some((file) => file.hasUnsavedChanges),
    [openFiles]
  );

  const handleFileSelect = (file: TemplateFile, path: string) => {
    openFile(file, path);
  };

  const handleSave = useCallback(
    async (fileId?: string) => {
      const currentState = useFileExplorer.getState();
      const targetFileId = fileId || currentState.activeFileId;
      if (!targetFileId) return;

      const fileToSave = currentState.openFiles.find(
        (file) => file.id === targetFileId
      );
      if (!fileToSave) return;

      const latestTemplateData = currentState.templateData;
      if (!latestTemplateData) return;

      const fileDisplayName = formatFileName(
        fileToSave.filename,
        fileToSave.fileExtension
      );

      try {
        const filePath =
          fileToSave.id || findFilePath(fileToSave, latestTemplateData);
        if (!filePath) {
          toast.error(`Could not find path for file: ${fileDisplayName}`);
          return;
        }

        const updatedTemplateData = JSON.parse(
          JSON.stringify(latestTemplateData)
        ) as TemplateFolder;
        updatedTemplateData.items = applyContentUpdates(
          updatedTemplateData.items,
          new Map([[filePath, fileToSave.content]])
        );

        await saveTemplateData(updatedTemplateData, { silent: true });
        setTemplateData(updatedTemplateData);

        if (instance) {
          try {
            await writeFileSync(filePath, fileToSave.content);
          } catch (wcError) {
            console.warn("Could not sync saved file to WebContainer:", wcError);
          }
        }

        const updatedOpenFiles = useFileExplorer
          .getState()
          .openFiles.map((f) =>
            f.id === targetFileId
              ? {
                  ...f,
                  content: fileToSave.content,
                  originalContent: fileToSave.content,
                  hasUnsavedChanges: false,
                }
              : f
          );
        setOpenFiles(updatedOpenFiles);

        toast.success(`Saved ${fileDisplayName}`);
      } catch (saveError) {
        console.error("Error saving file:", saveError);
        toast.error(
          saveError instanceof Error
            ? `Failed to save ${fileDisplayName}: ${saveError.message}`
            : `Failed to save ${fileDisplayName}`
        );
      }
    },
    [instance, writeFileSync, saveTemplateData, setTemplateData, setOpenFiles]
  );

  const handleSaveAll = useCallback(async () => {
    const currentState = useFileExplorer.getState();
    const unsavedFiles = currentState.openFiles.filter(
      (f) => f.hasUnsavedChanges
    );
    if (unsavedFiles.length === 0) {
      toast.info("No unsaved changes");
      return;
    }

    const latestTemplateData = currentState.templateData;
    if (!latestTemplateData) return;

    try {
      const updates = new Map<string, string>();
      for (const file of unsavedFiles) {
        updates.set(file.id, file.content);
      }

      const updatedTemplateData = JSON.parse(
        JSON.stringify(latestTemplateData)
      ) as TemplateFolder;
      updatedTemplateData.items = applyContentUpdates(
        updatedTemplateData.items,
        updates
      );

      await saveTemplateData(updatedTemplateData, { silent: true });
      setTemplateData(updatedTemplateData);

      if (instance) {
        for (const file of unsavedFiles) {
          try {
            await writeFileSync(file.id, file.content);
          } catch (wcError) {
            console.warn(`Failed to sync ${file.id} to WebContainer:`, wcError);
          }
        }
      }

      const savedIds = new Set(unsavedFiles.map((f) => f.id));
      const updatedOpenFiles = useFileExplorer
        .getState()
        .openFiles.map((f) =>
          savedIds.has(f.id)
            ? { ...f, originalContent: f.content, hasUnsavedChanges: false }
            : f
        );
      setOpenFiles(updatedOpenFiles);

      toast.success(`Saved ${unsavedFiles.length} file(s)`);
    } catch (saveError) {
      console.error("Error saving files:", saveError);
      toast.error(
        saveError instanceof Error
          ? saveError.message
          : "Failed to save files"
      );
    }
  }, [instance, writeFileSync, saveTemplateData, setTemplateData, setOpenFiles]);

  // Ctrl+S / Cmd+S and Ctrl+Shift+S / Cmd+Shift+S
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") {
        return;
      }
      event.preventDefault();
      if (event.shiftKey) {
        void handleSaveAll();
      } else {
        void handleSave();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleSave, handleSaveAll]);

  // Warn before closing tab with unsaved changes
  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsavedChanges]);

  const displayedTemplateData = explorerTemplateData ?? templateData;

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen w-full p-4 text-center">
        <div className="max-w-md w-full rounded-xl border bg-card p-6 space-y-4">
          <AlertCircle className="h-12 w-12 text-red-500 mx-auto" />
          <h2 className="text-xl font-semibold text-red-600 dark:text-red-400">
            Something went wrong
          </h2>
          <p className="text-sm text-muted-foreground break-words">{error}</p>
          <div className="flex items-center justify-center gap-3">
            <Button onClick={() => void loadPlayground()} variant="destructive">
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

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen w-full p-4">
        <div className="w-full max-w-md p-6 rounded-xl shadow-sm border bg-card">
          <h2 className="text-xl font-semibold mb-4 text-center">
            Loading Playground
          </h2>
          <LoadingStep
            currentStep={1}
            step={1}
            label="Loading playground data"
          />
          <LoadingStep
            currentStep={1}
            step={2}
            label="Setting up environment"
          />
          <LoadingStep currentStep={1} step={3} label="Ready to code" />
        </div>
      </div>
    );
  }

  if (!displayedTemplateData) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen w-full p-4 text-center">
        <FolderOpen className="h-12 w-12 text-amber-500 mb-4" />
        <h2 className="text-xl font-semibold text-amber-600 mb-2">
          No template data available
        </h2>
        <Button onClick={() => void loadPlayground()} variant="outline">
          Reload Template
        </Button>
      </div>
    );
  }

  return (
    <TooltipProvider>
      <TemplateFileTree
        data={displayedTemplateData}
        onFileSelect={handleFileSelect}
        selectedFileId={activeFileId}
        title="File Explorer"
        onAddFile={wrappedHandleAddFile}
        onAddFolder={wrappedHandleAddFolder}
        onDeleteFile={wrappedHandleDeleteFile}
        onDeleteFolder={wrappedHandleDeleteFolder}
        onRenameFile={wrappedHandleRenameFile}
        onRenameFolder={wrappedHandleRenameFolder}
      />
      <SidebarInset>
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-1 h-4" />
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8" asChild>
                <Link href="/dashboard">
                  <ArrowLeft className="h-4 w-4" />
                </Link>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Back to Dashboard</TooltipContent>
          </Tooltip>

          <div className="flex flex-1 items-center gap-2 min-w-0">
            <div className="flex flex-col flex-1 min-w-0">
              <h1 className="text-sm font-medium truncate">
                {playgroundData?.title || "Code Playground"}
              </h1>
              <p className="text-xs text-muted-foreground truncate">
                {openFiles.length} File(s) Open
                {hasUnsavedChanges && " • Unsaved changes"}
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void handleSave()}
                    disabled={!activeFile || !activeFile.hasUnsavedChanges}
                  >
                    <Save className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Save (Ctrl+S)</TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void handleSaveAll()}
                    disabled={!hasUnsavedChanges}
                  >
                    <Save className="h-4 w-4 mr-1" /> All
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Save All (Ctrl+Shift+S)</TooltipContent>
              </Tooltip>

              <ToggleAI
                isEnabled={aiSuggestions.isEnabled}
                onToggle={aiSuggestions.toggleEnabled}
                suggestionLoading={aiSuggestions.isLoading}
                playgroundId={id}
                activeFile={
                  activeFile
                    ? { name: activeFile.id, content: activeFile.content }
                    : undefined
                }
              />

              <div className="px-1">
                <ThemeToggle />
              </div>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="outline">
                    <Settings className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onClick={() => setIsPreviewVisible((prev) => !prev)}
                  >
                    {isPreviewVisible ? "Hide" : "Show"} Preview
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={closeAllFiles}>
                    Close All Files
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </header>

        <div className="h-[calc(100vh-3.5rem)] min-h-0 min-w-0 overflow-hidden">
          <ResizablePanelGroup
            direction="horizontal"
            className="h-full min-h-0 min-w-0"
          >
            <ResizablePanel
              defaultSize={isPreviewVisible ? 50 : 100}
              minSize={20}
              className="min-h-0 min-w-0 overflow-hidden"
            >
              {openFiles.length > 0 ? (
                <div className="h-full flex flex-col min-h-0">
                  <div className="border-b bg-muted/30 shrink-0 overflow-x-auto">
                    <Tabs
                      value={activeFileId || ""}
                      onValueChange={setActiveFileId}
                    >
                      <div className="flex items-center justify-between px-2 py-1.5 gap-2">
                        <TabsList className="h-8 bg-transparent p-0">
                          {openFiles.map((file) => (
                            <TabsTrigger
                              key={file.id}
                              value={file.id}
                              className="relative h-8 px-3 data-[state=active]:bg-background data-[state=active]:shadow-sm group"
                            >
                              <div className="flex items-center gap-2">
                                <FileText className="h-3 w-3 shrink-0" />
                                <span className="text-xs">
                                  {formatFileName(
                                    file.filename,
                                    file.fileExtension
                                  )}
                                </span>
                                {file.hasUnsavedChanges && (
                                  <span className="h-2 w-2 rounded-full bg-orange-500 shrink-0" />
                                )}
                                <span
                                  role="button"
                                  aria-label={`Close ${file.filename}`}
                                  className="ml-1 h-4 w-4 hover:bg-destructive hover:text-destructive-foreground rounded-sm flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    closeFile(file.id);
                                  }}
                                >
                                  <X className="h-3 w-3" />
                                </span>
                              </div>
                            </TabsTrigger>
                          ))}
                        </TabsList>

                        {openFiles.length > 1 && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={closeAllFiles}
                            className="h-6 px-2 text-xs shrink-0"
                          >
                            Close All
                          </Button>
                        )}
                      </div>
                    </Tabs>
                  </div>
                  <div className="flex-1 min-h-0 min-w-0 overflow-hidden">
                    <PlaygroundEditor
                      activeFile={activeFile}
                      content={activeFile?.content || ""}
                      aiEnabled={aiSuggestions.isEnabled}
                      onContentChange={(value) =>
                        activeFileId && updateFileContent(activeFileId, value)
                      }
                      suggestion={aiSuggestions.suggestion}
                      suggestionLoading={aiSuggestions.isLoading}
                      suggestionPosition={aiSuggestions.position}
                      onAcceptSuggestion={(editor, monaco) =>
                        aiSuggestions.acceptSuggestion(editor, monaco)
                      }
                      onRejectSuggestion={(editor) =>
                        aiSuggestions.rejectSuggestion(editor)
                      }
                      onTriggerSuggestion={(type, editor, fileName) =>
                        void aiSuggestions.fetchSuggestion(
                          type,
                          editor,
                          fileName
                        )
                      }
                    />
                  </div>
                </div>
              ) : (
                <div className="flex flex-col h-full items-center justify-center text-muted-foreground gap-3 p-6 text-center">
                  <FileText className="h-14 w-14 opacity-40" />
                  <p className="text-base font-medium">No files open</p>
                  <p className="text-sm">
                    Select a file from the explorer sidebar to start editing.
                  </p>
                </div>
              )}
            </ResizablePanel>

            {isPreviewVisible && (
              <>
                <ResizableHandle withHandle />
                <ResizablePanel
                  defaultSize={50}
                  minSize={20}
                  className="min-h-0 min-w-0 overflow-hidden"
                >
                  <WebContainerPreview
                    key={id}
                    templateData={displayedTemplateData}
                    instance={instance}
                    isLoading={containerLoading}
                    error={containerError}
                  />
                </ResizablePanel>
              </>
            )}
          </ResizablePanelGroup>
        </div>
      </SidebarInset>
    </TooltipProvider>
  );
};

export default MainPlaygroundPage;
