import type {
  Fetcher as WorkerFetcher,
  R2Bucket as WorkerR2Bucket,
} from "@cloudflare/workers-types"

// Wrangler genera los bindings sin redefinir las APIs del DOM de Next.js.
// Files SDK y la aplicación comparten así los mismos tipos de Workers.
declare global {
  type R2Bucket = WorkerR2Bucket
  type Fetcher = WorkerFetcher
}
