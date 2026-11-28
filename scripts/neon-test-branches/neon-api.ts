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
  readonly code = "neon_api_failed"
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

interface BranchesPage {
  branches?: NeonBranch[]
  pagination?: { next?: string }
}

interface BranchResponse {
  branch?: NeonBranch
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
        const page = (await send(
          "GET",
          `${projectPath}?${query.toString()}`,
        )) as BranchesPage | null
        if (!page)
          throw new NeonApiError(
            `GET ${projectPath}`,
            HTTP_NOT_FOUND,
            undefined,
          )
        const pageBranches = page.branches ?? []
        branches.push(...pageBranches)
        cursor =
          pageBranches.length === BRANCHES_PAGE_LIMIT
            ? page.pagination?.next
            : undefined
      } while (cursor)
      return branches
    },
    async getBranch(branchId) {
      const response = (await send(
        "GET",
        branchPath(branchId),
      )) as BranchResponse | null
      return response?.branch ?? null
    },
    async createBranch(name, expiresAt) {
      const response = (await send("POST", projectPath, {
        branch: { name, expires_at: expiresAt },
        endpoints: [{ type: "read_write" }],
      })) as BranchResponse | null
      if (!response?.branch)
        throw new NeonApiError(`POST ${projectPath}`, HTTP_NOT_FOUND, undefined)
      return response.branch
    },
    async deleteBranch(branchId) {
      // A 404 means the branch is already gone, which is the outcome the caller wants.
      await send("DELETE", branchPath(branchId))
    },
  }
}
