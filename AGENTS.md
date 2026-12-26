<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Project instructions

- This is a Next.js 15 App Router app using React 19, TypeScript, NextAuth, Prisma with MongoDB, and WebContainers.
- Keep route pages and handlers in `app/`; feature UI, actions, and hooks belong under the matching `modules/` folder. Reuse shared UI from `components/ui/`.
- Use `@/` for repository-root imports and `@/lib/utils` for the shared `cn` helper.
- The Prisma schema is `prisma/schema.prisma`. After changing it, run `npx prisma validate` and `npx prisma generate`; use `npx prisma db push` only when intentionally syncing a configured database.
- Keep secrets in the ignored `.env` file. Do not log environment values or commit credentials. Auth needs `AUTH_SECRET` and at least one configured OAuth provider.
- Run `npm run lint`, `npm run typecheck`, and `npm run build` after code changes. Run `npm run dev` for local development.
- Ollama features expect a local Ollama service at `http://localhost:11434` with the `codellama:latest` model; keep service failures visible to callers.
