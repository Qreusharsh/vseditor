"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Project } from "../types";
import ProjectTable from "./project-table";
import EmptyState from "./empty-state";
import AddNewButton from "./add-new";

interface PlaygroundsBrowserProps {
  projects: Project[];
  initialFilter?: string;
  onDeleteProject: (id: string) => Promise<unknown>;
  onUpdateProject: (
    id: string,
    data: { title: string; description: string }
  ) => Promise<unknown>;
  onDuplicateProject: (id: string) => Promise<unknown>;
}

const TEMPLATES = ["ALL", "REACT", "NEXTJS", "EXPRESS", "VUE", "HONO", "ANGULAR"];

export default function PlaygroundsBrowser({
  projects,
  initialFilter,
  onDeleteProject,
  onUpdateProject,
  onDuplicateProject,
}: PlaygroundsBrowserProps) {
  const [search, setSearch] = useState("");
  const [scope, setScope] = useState<"all" | "starred">(
    initialFilter === "starred" ? "starred" : "all"
  );
  const [templateFilter, setTemplateFilter] = useState("ALL");

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return projects.filter((project) => {
      if (scope === "starred" && !project.Starmark?.[0]?.isMarked) return false;
      if (templateFilter !== "ALL" && project.template !== templateFilter) {
        return false;
      }
      if (!query) return true;
      return (
        project.title.toLowerCase().includes(query) ||
        (project.description ?? "").toLowerCase().includes(query) ||
        project.template.toLowerCase().includes(query)
      );
    });
  }, [projects, scope, templateFilter, search]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">All Playgrounds</h1>
          <p className="text-sm text-muted-foreground">
            {filtered.length} of {projects.length} project(s)
          </p>
        </div>
      </div>

      <div className="max-w-xl">
        <AddNewButton />
      </div>

      <div className="flex flex-col md:flex-row gap-3 md:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by title, description, or template..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Tabs
            value={scope}
            onValueChange={(value) => setScope(value as "all" | "starred")}
          >
            <TabsList>
              <TabsTrigger value="all">All</TabsTrigger>
              <TabsTrigger value="starred">Starred</TabsTrigger>
            </TabsList>
          </Tabs>

          <select
            value={templateFilter}
            onChange={(e) => setTemplateFilter(e.target.value)}
            aria-label="Filter by template"
            className="h-9 rounded-md border bg-background px-3 text-sm"
          >
            {TEMPLATES.map((template) => (
              <option key={template} value={template}>
                {template === "ALL" ? "All Templates" : template}
              </option>
            ))}
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState />
      ) : (
        <ProjectTable
          projects={filtered}
          onDeleteProject={onDeleteProject}
          onUpdateProject={onUpdateProject}
          onDuplicateProject={onDuplicateProject}
        />
      )}
    </div>
  );
}
