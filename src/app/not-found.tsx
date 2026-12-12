import Link from "next/link"
import { PageMessage } from "@/components/page-message"

export default function NotFound() {
  return (
    <PageMessage title="No encontramos esa página">
      <Link href="/" className="text-teal-800 underline">
        Volver al inicio
      </Link>
    </PageMessage>
  )
}
