import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import { dirname } from "node:path"
import { z } from "zod"
import { UsageError, type RegisteredBranch } from "./branch-rules"

const registrySchema = z.object({
  version: z.literal(1),
  branches: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      projectId: z.string().min(1),
      reason: z.string(),
      registeredAt: z.string(),
      expiresAt: z.string(),
    }),
  ),
})

/** Storage port for the local registry, so the command can run against a temporary file in tests. */
export interface BranchRegistry {
  read(): Promise<RegisteredBranch[]>
  write(branches: readonly RegisteredBranch[]): Promise<void>
}

/** Registry stored as JSON in a git-ignored file of the checkout. A missing file is an empty registry. */
export function createFileRegistry(path: string): BranchRegistry {
  return {
    async read() {
      let content: string
      try {
        content = await readFile(path, "utf8")
      } catch (error) {
        if (
          error instanceof Error &&
          "code" in error &&
          error.code === "ENOENT"
        )
          return []
        throw new UsageError(
          "registry_unreadable",
          `No se pudo leer el registro de ramas de prueba en ${path}.`,
          { cause: error },
        )
      }
      let parsed: unknown
      try {
        parsed = JSON.parse(content)
      } catch (error) {
        throw new UsageError(
          "registry_invalid",
          `El registro ${path} no es JSON válido. Revisalo o borralo si ya no hay ramas de prueba.`,
          { cause: error },
        )
      }
      const result = registrySchema.safeParse(parsed)
      if (!result.success) {
        throw new UsageError(
          "registry_invalid",
          `El registro ${path} no tiene el formato esperado. Revisalo o borralo si ya no hay ramas de prueba.`,
          { cause: result.error },
        )
      }
      return result.data.branches
    },
    async write(branches) {
      await mkdir(dirname(path), { recursive: true })
      const temporaryPath = `${path}.tmp`
      await writeFile(
        temporaryPath,
        JSON.stringify({ version: 1, branches }, null, 2) + "\n",
      )
      await rename(temporaryPath, path)
    },
  }
}
