import type {
  TemplateFile,
  TemplateFolder,
  TemplateItem,
} from "@/modules/playground/lib/path-to-json";

type TemplateName = "REACT" | "NEXTJS" | "EXPRESS" | "VUE" | "HONO" | "ANGULAR";

const file = (
  filename: string,
  fileExtension: string,
  content: string
): TemplateFile => ({ filename, fileExtension, content });

const jsonFile = (name: string, value: object) =>
  file(name, "json", JSON.stringify(value, null, 2));

const folder = (folderName: string, ...items: TemplateItem[]): TemplateFolder => ({
  folderName,
  items,
});

const templates: Record<TemplateName, TemplateFolder> = {
  REACT: folder(
    "react-ts",
    jsonFile("package", {
      name: "vibecode-react",
      private: true,
      version: "1.0.0",
      type: "module",
      scripts: { start: "vite --host 0.0.0.0" },
      dependencies: { react: "^19.1.0", "react-dom": "^19.1.0" },
      devDependencies: {
        "@vitejs/plugin-react": "^4.7.0",
        typescript: "^5.8.3",
        vite: "^6.4.6",
      },
    }),
    file(
      "index",
      "html",
      `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>VibeCode React Starter</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>`
    ),
    file(
      "vite.config",
      "ts",
      `import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({ plugins: [react()] });`
    ),
    jsonFile("tsconfig", {
      compilerOptions: {
        target: "ES2022",
        lib: ["ES2022", "DOM", "DOM.Iterable"],
        module: "ESNext",
        moduleResolution: "Bundler",
        jsx: "react-jsx",
        strict: true,
        skipLibCheck: true,
        noEmit: true,
      },
      include: ["src"],
    }),
    folder(
      "src",
      file(
        "main",
        "tsx",
        `import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./style.css";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);`
      ),
      file(
        "App",
        "tsx",
        `import { useState } from "react";

export default function App() {
  const [count, setCount] = useState(0);

  return (
    <main>
      <p className="eyebrow">VIBECODE STARTER</p>
      <h1>Build something great.</h1>
      <p>Edit <code>src/App.tsx</code> to get started.</p>
      <button onClick={() => setCount((value) => value + 1)}>
        Count: {count}
      </button>
    </main>
  );
}`
      ),
      file(
        "style",
        "css",
        `:root { font-family: Inter, system-ui, sans-serif; color: #172033; background: #f5f7fb; }
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; display: grid; place-items: center; }
main { max-width: 680px; padding: 3rem; text-align: center; }
.eyebrow { color: #e93f3f; font-size: .75rem; font-weight: 700; letter-spacing: .12em; }
h1 { margin: .5rem 0; font-size: clamp(2rem, 7vw, 4rem); }
button { margin-top: 1.5rem; border: 0; border-radius: .75rem; padding: .8rem 1.2rem; color: white; background: #e93f3f; cursor: pointer; }`
      )
    )
  ),
  NEXTJS: folder(
    "nextjs",
    jsonFile("package", {
      name: "vibecode-nextjs",
      private: true,
      version: "1.0.0",
      scripts: { start: "next dev --hostname 0.0.0.0" },
      dependencies: {
        next: "^15.4.5",
        react: "^19.1.0",
        "react-dom": "^19.1.0",
      },
      devDependencies: {
        "@types/node": "^22.0.0",
        "@types/react": "^19.0.0",
        "@types/react-dom": "^19.0.0",
        typescript: "^5.8.3",
      },
    }),
    jsonFile("tsconfig", {
      compilerOptions: {
        target: "ES2017",
        lib: ["dom", "dom.iterable", "esnext"],
        allowJs: true,
        skipLibCheck: true,
        strict: true,
        noEmit: true,
        esModuleInterop: true,
        module: "esnext",
        moduleResolution: "bundler",
        resolveJsonModule: true,
        isolatedModules: true,
        jsx: "preserve",
        incremental: true,
        plugins: [{ name: "next" }],
      },
      include: ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
      exclude: ["node_modules"],
    }),
    file("next-env", "d.ts", '/// <reference types="next" />\n/// <reference types="next/image-types/global" />'),
    folder(
      "app",
      file(
        "layout",
        "tsx",
        `import type { ReactNode } from "react";
import "./globals.css";

export const metadata = { title: "VibeCode Next.js Starter" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}`
      ),
      file(
        "page",
        "tsx",
        `export default function Home() {
  return (
    <main>
      <p>VIBECODE STARTER</p>
      <h1>Build something great.</h1>
      <p>Edit app/page.tsx to get started.</p>
    </main>
  );
}`
      ),
      file(
        "globals",
        "css",
        `* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; display: grid; place-items: center; font-family: system-ui, sans-serif; color: #172033; background: #f5f7fb; }
main { padding: 3rem; text-align: center; }
h1 { font-size: clamp(2rem, 7vw, 4rem); }`
      )
    )
  ),
  EXPRESS: folder(
    "express",
    jsonFile("package", {
      name: "vibecode-express",
      private: true,
      version: "1.0.0",
      scripts: { start: "node index.js" },
      dependencies: { express: "^5.1.0" },
    }),
    file(
      "index",
      "js",
      `const express = require("express");
const app = express();
const port = process.env.PORT || 3000;

app.get("/api/health", (_request, response) => {
  response.json({ status: "ok" });
});

app.get("/", (_request, response) => {
  response.send("<main><h1>VibeCode Express Starter</h1><p>Edit index.js to get started.</p><a href='/api/health'>Check API health</a></main>");
});

app.listen(port, "0.0.0.0", () => {
  console.log("Express server listening on port " + port);
});`
    )
  ),
  VUE: folder(
    "vue",
    jsonFile("package", {
      name: "vibecode-vue",
      private: true,
      version: "1.0.0",
      type: "module",
      scripts: { start: "vite --host 0.0.0.0" },
      dependencies: { vue: "^3.5.13" },
      devDependencies: {
        "@vitejs/plugin-vue": "^5.2.4",
        vite: "^6.4.6",
      },
    }),
    file(
      "index",
      "html",
      `<!doctype html>
<html lang="en">
  <head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>VibeCode Vue Starter</title></head>
  <body><div id="app"></div><script type="module" src="/src/main.js"></script></body>
</html>`
    ),
    file(
      "vite.config",
      "js",
      `import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

export default defineConfig({ plugins: [vue()] });`
    ),
    folder(
      "src",
      file(
        "main",
        "js",
        `import { createApp } from "vue";
import App from "./App.vue";
import "./style.css";

createApp(App).mount("#app");`
      ),
      file(
        "App",
        "vue",
        `<script setup>
import { ref } from "vue";

const count = ref(0);
</script>

<template>
  <main>
    <p class="eyebrow">VIBECODE STARTER</p>
    <h1>Build something great.</h1>
    <p>Edit <code>src/App.vue</code> to get started.</p>
    <button @click="count++">Count: {{ count }}</button>
  </main>
</template>`
      ),
      file(
        "style",
        "css",
        `:root { font-family: Inter, system-ui, sans-serif; color: #172033; background: #f5f7fb; }
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; display: grid; place-items: center; }
main { max-width: 680px; padding: 3rem; text-align: center; }
.eyebrow { color: #42b883; font-size: .75rem; font-weight: 700; letter-spacing: .12em; }
h1 { margin: .5rem 0; font-size: clamp(2rem, 7vw, 4rem); }
button { margin-top: 1.5rem; border: 0; border-radius: .75rem; padding: .8rem 1.2rem; color: white; background: #42b883; cursor: pointer; }`
      )
    )
  ),
  HONO: folder(
    "hono",
    jsonFile("package", {
      name: "vibecode-hono",
      private: true,
      version: "1.0.0",
      scripts: { start: "tsx src/index.ts" },
      dependencies: {
        "@hono/node-server": "^1.13.8",
        hono: "^4.7.0",
      },
      devDependencies: { tsx: "^4.19.2" },
    }),
    folder(
      "src",
      file(
        "index",
        "ts",
        `import { serve } from "@hono/node-server";
import { Hono } from "hono";

const app = new Hono();
const port = Number(process.env.PORT) || 3000;

app.get("/", (context) => context.html("<main><h1>VibeCode Hono Starter</h1><p>Edit src/index.ts to get started.</p><a href='/api/health'>Check API health</a></main>"));
app.get("/api/health", (context) => context.json({ status: "ok" }));

serve({ fetch: app.fetch, port, hostname: "0.0.0.0" }, (info) => {
  console.log("Hono server listening on port " + info.port);
});`
      )
    )
  ),
  ANGULAR: folder(
    "angular",
    jsonFile("package", {
      name: "vibecode-angular",
      private: true,
      version: "1.0.0",
      scripts: { start: "ng serve --host 0.0.0.0 --port 4200" },
      dependencies: {
        "@angular/common": "^20.3.0",
        "@angular/compiler": "^20.3.0",
        "@angular/core": "^20.3.0",
        "@angular/platform-browser": "^20.3.0",
        rxjs: "^7.8.2",
        tslib: "^2.8.1",
        "zone.js": "^0.15.1",
      },
      devDependencies: {
        "@angular/build": "^20.3.0",
        "@angular/cli": "^20.3.0",
        "@angular/compiler-cli": "^20.3.0",
        typescript: "~5.9.3",
      },
    }),
    jsonFile("angular", {
      "$schema": "./node_modules/@angular/cli/lib/config/schema.json",
      newProjectRoot: "projects",
      projects: {
        "vibecode-angular": {
          projectType: "application",
          root: "",
          sourceRoot: "src",
          architect: {
            build: {
              builder: "@angular/build:application",
              options: {
                browser: "src/main.ts",
                index: "src/index.html",
                tsConfig: "tsconfig.app.json",
                styles: ["src/styles.css"],
              },
            },
            serve: {
              builder: "@angular/build:dev-server",
              options: { buildTarget: "vibecode-angular:build" },
            },
          },
        },
      },
    }),
    jsonFile("tsconfig", {
      compilerOptions: {
        target: "ES2022",
        module: "preserve",
        moduleResolution: "bundler",
        lib: ["ES2022", "DOM"],
        useDefineForClassFields: false,
        strict: true,
        skipLibCheck: true,
        experimentalDecorators: true,
      },
    }),
    jsonFile("tsconfig.app", {
      extends: "./tsconfig.json",
      compilerOptions: { outDir: "./out-tsc/app", types: [] },
      files: ["src/main.ts"],
      include: ["src/**/*.d.ts"],
    }),
    folder(
      "src",
      file(
        "index",
        "html",
        `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><title>VibeCode Angular Starter</title><base href="/"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
  <body><app-root></app-root></body>
</html>`
      ),
      file(
        "main",
        "ts",
        `import "zone.js";
import { bootstrapApplication } from "@angular/platform-browser";
import { AppComponent } from "./app/app.component";

bootstrapApplication(AppComponent).catch((error) => console.error(error));`
      ),
      file(
        "styles",
        "css",
        `body { margin: 0; min-height: 100vh; display: grid; place-items: center; font-family: system-ui, sans-serif; color: #172033; background: #f5f7fb; }
main { padding: 3rem; text-align: center; }
h1 { font-size: clamp(2rem, 7vw, 4rem); }
button { border: 0; border-radius: .75rem; padding: .8rem 1.2rem; color: white; background: #dd0031; cursor: pointer; }`
      ),
      folder(
        "app",
        file(
          "app.component",
          "ts",
          `import { Component } from "@angular/core";

@Component({
  selector: "app-root",
  standalone: true,
  template: \`
    <main>
      <p>VIBECODE STARTER</p>
      <h1>Build something great.</h1>
      <p>Edit src/app/app.component.ts to get started.</p>
      <button (click)="count = count + 1">Count: {{ count }}</button>
    </main>
  \`,
})
export class AppComponent {
  count = 0;
}`
        )
      )
    )
  ),
};

export function getStarterTemplate(template: TemplateName): TemplateFolder {
  return templates[template];
}
