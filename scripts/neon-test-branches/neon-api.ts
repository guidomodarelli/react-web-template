import { z } from "zod"
import type { NeonBranch } from "./branch-rules"
import { NEON_API_BASE_URL } from "./constants"

const REQUEST_TIMEOUT_MS = 15_000
const BRANCHES_PAGE_LIMIT = 100
const HTTP_NOT_FOUND = 404
const REQUEST_ID_HEADER = "x-neon-ret-request-id"

/** Branch operations the test-branch command needs from Neon. */
export interface NeonBranchesApi {
  listBranches(): Promise<NeonBranch[]>
  getBranch(branchId: string): Promise<NeonBranch | null>
  createBranch(name: string, expiresAt: string): Promise<NeonBranch>
  deleteBranch(branchId: string): Promise<void>
}

/** Failure talking to Neon. It keeps the method, path, status and request id, never the key or the body. */
export class NeonApiError extends Error {
  readonly code: string = "neon_api_failed"
  readonly operation: string
  readonly status: number | undefined
  readonly requestId: string | undefined
  constructor(
    operation: string,
    status: number | undefined,
    requestId: string | undefined,
    options?: ErrorOptions,
  ) {
    const statusText = status === undefined ? "sin respuesta" : `HTTP ${status}`
    const requestText = requestId ? `, request id ${requestId}` : ""
    super(
      `Neon no respondió a ${operation} (${statusText}${requestText}).`,
      options,
    )
    this.name = "NeonApiError"
    this.operation = operation
    this.status = status
    this.requestId = requestId
  }
}

/**
 * Neon answered 2xx with a body that lacks the fields the command relies on. The command decides what to delete
 * and what to forget from these answers, so an unexpected shape stops it instead of reading as «no branches».
 */
export class NeonUnexpectedResponseError extends NeonApiError {
  override readonly code = "neon_unexpected_response"
  constructor(operation: string, options?: ErrorOptions) {
    super(operation, undefined, undefined, options)
    this.name = "NeonUnexpectedResponseError"
    this.message = `Neon respondió a ${operation} con un formato inesperado. No se cambió el registro.`
  }
}

const branchSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  default: z.boolean(),
  primary: z.boolean().optional(),
  protected: z.boolean().optional(),
  created_at: z.iso.datetime({ offset: true }),
  expires_at: z.iso
    .datetime({ offset: true })
    .nullish()
    .transform((value) => value ?? undefined),
  parent_id: z
    .string()
    .nullish()
    .transform((value) => value ?? undefined),
})

const branchesPageSchema = z.object({
  branches: z.array(branchSchema),
  pagination: z.object({ next: z.string().optional() }).optional(),
})

const branchResponseSchema = z.object({ branch: branchSchema })

/** Parses a Neon body with `schema`, or fails with the operation and the zod issues as the cause. */
function parseResponse<Schema extends z.ZodType>(
  schema: Schema,
  body: unknown,
  operation: string,
): z.infer<Schema> {
  const result = schema.safeParse(body)
  if (!result.success)
    throw new NeonUnexpectedResponseError(operation, { cause: result.error })
  return result.data
}

/** Builds the authenticated request helper for the Neon API at `baseUrl`. */
function createNeonRequester(apiKey: string, baseUrl: string) {
  /** Returns the parsed body, or null when Neon answers 404. Any other failure becomes a NeonApiError. */
  async function send(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<unknown> {
    const operation = `${method} ${path.split("?")[0]}`
    let response: Response
    try {
      response = await fetch(baseUrl + path, {
        method,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })
    } catch (error) {
      throw new NeonApiError(operation, undefined, undefined, { cause: error })
    }
    if (response.ok) return response.json()
    await response.body?.cancel()
    if (response.status === HTTP_NOT_FOUND) return null
    throw new NeonApiError(
      operation,
      response.status,
      response.headers.get(REQUEST_ID_HEADER) ?? undefined,
    )
  }
  return send
}

/** Neon API v2 adapter. `baseUrl` points the adapter at a local fixture server in tests. */
export function createNeonBranchesApi(
  apiKey: string,
  projectId: string,
  baseUrl = NEON_API_BASE_URL,
): NeonBranchesApi {
  const send = createNeonRequester(apiKey, baseUrl)
  const projectPath = `/projects/${encodeURIComponent(projectId)}/branches`
  const branchPath = (branchId: string) =>
    `${projectPath}/${encodeURIComponent(branchId)}`

  return {
    async listBranches() {
      const branches: NeonBranch[] = []
      let cursor: string | undefined
      do {
        const query = new URLSearchParams({
          limit: String(BRANCHES_PAGE_LIMIT),
        })
        if (cursor) query.set("cursor", cursor)
        const body = await send("GET", `${projectPath}?${query.toString()}`)
        if (body === null)
          throw new NeonApiError(
            `GET ${projectPath}`,
            HTTP_NOT_FOUND,
            undefined,
          )
        const page = parseResponse(
          branchesPageSchema,
          body,
          `GET ${projectPath}`,
        )
        const pageBranches = page.branches
        branches.push(...pageBranches)
        cursor =
          pageBranches.length === BRANCHES_PAGE_LIMIT
            ? page.pagination?.next
            : undefined
      } while (cursor)
      return branches
    },
    async getBranch(branchId) {
      const body = await send("GET", branchPath(branchId))
      if (body === null) return null
      return parseResponse(
        branchResponseSchema,
        body,
        `GET ${branchPath(branchId)}`,
      ).branch
    },
    async createBranch(name, expiresAt) {
      const body = await send("POST", projectPath, {
        branch: { name, expires_at: expiresAt },
        endpoints: [{ type: "read_write" }],
      })
      if (body === null)
        throw new NeonApiError(`POST ${projectPath}`, HTTP_NOT_FOUND, undefined)
      return parseResponse(branchResponseSchema, body, `POST ${projectPath}`)
        .branch
    },
    async deleteBranch(branchId) {
      // A 404 means the branch is already gone, which is the outcome the caller wants. Any other answer must
      // describe the branch being deleted; the caller then waits until Neon no longer returns it.
      const body = await send("DELETE", branchPath(branchId))
      if (body !== null)
        parseResponse(
          branchResponseSchema,
          body,
          `DELETE ${branchPath(branchId)}`,
        )
    },
  }
}
