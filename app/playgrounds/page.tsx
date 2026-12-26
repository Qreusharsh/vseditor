import {
  deleteProjectById,
  duplicateProjectById,
  editProjectById,
  getAllPlaygroundForUser,
} from "@/modules/dashboard/actions";
import PlaygroundsBrowser from "@/modules/dashboard/components/playgrounds-browser";

export default async function PlaygroundsPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const [{ filter }, playgrounds] = await Promise.all([
    searchParams,
    getAllPlaygroundForUser(),
  ]);

  return (
    <PlaygroundsBrowser
      projects={playgrounds || []}
      initialFilter={filter}
      onDeleteProject={deleteProjectById}
      onUpdateProject={editProjectById}
      onDuplicateProject={duplicateProjectById}
    />
  );
}
