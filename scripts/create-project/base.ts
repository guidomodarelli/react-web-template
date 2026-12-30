import { readFileSync } from "node:fs"
import { dependencies, devDependencies, scripts } from "../../package.json"
import components from "../../components.json"
import type { Preset, ProjectOptions } from "./contract"

const SHARED_FILES = [
  ".bun-version",
  ".github/actions/setup/action.yml",
  "CLAUDE.md",
  "eslint.config.js",
  "knip.config.js",
  "scripts/lint/harness-rules.js",
  "scripts/lint/layer-boundaries.js",
  "src/components/ui/alert.tsx",
  "src/components/ui/alert.test.tsx",
  "src/lib/utils.ts",
  "src/styles.css",
]

const ROOT = new URL("../../", import.meta.url)

function sharedFiles() {
  return Object.fromEntries(
    SHARED_FILES.map((file) => [
      file,
      readFileSync(new URL(file, ROOT), "utf8"),
    ]),
  )
}

export const frameworkName = (options: ProjectOptions) =>
  options.framework === "tanstack" ? "TanStack Start" : "Next.js"

export const targetName = (options: ProjectOptions) =>
  options.target === "cloudflare" ? "Cloudflare Workers" : "Vercel"

function home(options: ProjectOptions) {
  return `export function Home() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-16 sm:py-24">
      <p className="mb-4 text-sm font-semibold text-teal-800">
        ${frameworkName(options)} · ${targetName(options)}
      </p>
      <h1 className="text-4xl font-semibold tracking-tight wrap-anywhere sm:text-6xl">
        ${options.name}
      </h1>
      <p className="mt-6 text-base leading-7 text-slate-700">
        Editá <code>src/components/home.tsx</code> para empezar.
      </p>
    </main>
  )
}
`
}

/** Lista explícita para que el proyecto nuevo nunca herede datos locales ni la demo. */
export function basePreset(options: ProjectOptions): Preset {
  return {
    files: {
      ...sharedFiles(),
      ".github/workflows/ci.yml": readFileSync(
        new URL("ci.yml.tpl", import.meta.url),
        "utf8",
      ),
      ".gitignore":
        readFileSync(new URL(".gitignore", ROOT), "utf8") +
        ".vercel/\n.tanstack/\nsrc/routeTree.gen.ts\n",
      "components.json":
        JSON.stringify(
          { ...components, rsc: options.framework === "next" },
          null,
          2,
        ) + "\n",
      "src/components/home.tsx": home(options),
      "public/robots.txt": "User-agent: *\nAllow: /\nDisallow: /api/\n",
    },
    scripts: {
      check: scripts.check,
      "check:types": scripts["check:types"],
      "check:tsrs": scripts["check:tsrs"],
      test: "bun test --no-env-file src",
      lint: "bun lint --type-aware",
      shadcn: "shadcn",
    },
    dependencies: {
      "@ui-sdk/core": dependencies["@ui-sdk/core"],
      "@ui-sdk/react": dependencies["@ui-sdk/react"],
      react: dependencies.react,
      "react-dom": dependencies["react-dom"],
      "class-variance-authority": dependencies["class-variance-authority"],
      cnfast: dependencies.cnfast,
      "lucide-react": dependencies["lucide-react"],
      zod: dependencies.zod,
      tailwindcss: dependencies.tailwindcss,
      "tw-animate-css": dependencies["tw-animate-css"],
    },
    devDependencies: {
      "@types/node": devDependencies["@types/node"],
      "@types/react": devDependencies["@types/react"],
      "@types/react-dom": devDependencies["@types/react-dom"],
      "@testing-library/dom": devDependencies["@testing-library/dom"],
      "@testing-library/react": devDependencies["@testing-library/react"],
      "@golfo/lint": devDependencies["@golfo/lint"],
      "@interfere/landmines": devDependencies["@interfere/landmines"],
      eslint: devDependencies.eslint,
      jsdom: devDependencies.jsdom,
      shadcn: devDependencies.shadcn,
      tsrs: devDependencies.tsrs,
      typescript: devDependencies.typescript,
      vitest: devDependencies.vitest,
    },
  }
}
