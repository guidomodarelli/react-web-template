import { createFileRoute } from "@tanstack/react-router"
import { UploadDemo } from "../components/upload-demo"

export const Route = createFileRoute("/")({ component: UploadDemo })
