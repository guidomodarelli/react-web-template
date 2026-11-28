import {
  paint,
  STATUS_STYLE,
  STATUS_SYMBOL,
  type StatusKind,
} from "../terminal"
import {
  buildDeleteCommand,
  formatMinutes,
  minutesBetween,
  type LeftoverBranch,
  type RegisteredBranch,
} from "./branch-rules"
import { CHECK_COMMAND } from "./constants"

const HEADER_TITLE = "Ramas de prueba en Neon"
const HEADER_PADDING = 2

/** Leftover branch as agents read it in `--json`. */
export interface LeftoverReport {
  id: string
  name: string
  source: LeftoverBranch["source"]
  createdAt: string
  ageMinutes: number
  expiresAt: string | null
  expired: boolean
  deleteCommand: string
}

export interface CheckReport {
  ok: boolean
  status: "clean" | "leftovers"
  projectId: string
  leftovers: LeftoverReport[]
  deleted: { id: string; name: string }[]
  forgotten: { id: string; name: string }[]
}

export function describeLeftovers(
  leftovers: readonly LeftoverBranch[],
  now: Date,
): LeftoverReport[] {
  return leftovers.map(({ branch, source, expiresAt }) => ({
    id: branch.id,
    name: branch.name,
    source,
    createdAt: branch.created_at,
    ageMinutes: minutesBetween(new Date(branch.created_at), now),
    expiresAt: expiresAt ?? null,
    expired:
      expiresAt !== undefined && new Date(expiresAt).getTime() <= now.getTime(),
    deleteCommand: buildDeleteCommand(CHECK_COMMAND, branch.id),
  }))
}

function describeExpiry(leftover: LeftoverReport, now: Date) {
  if (leftover.expiresAt === null) return "sin vencimiento"
  if (leftover.expired) return "vencida"
  return `vence en ${formatMinutes(minutesBetween(now, new Date(leftover.expiresAt)))}`
}

/** Plain or colored lines for people. Color never changes the words, so both modes read the same. */
export function createPrinter(colors: boolean) {
  return {
    header() {
      if (!colors) return HEADER_TITLE
      const border = "─".repeat(HEADER_TITLE.length + HEADER_PADDING)
      return [
        `╭${border}╮`,
        `│ ${paint(HEADER_TITLE, "heading", true)} │`,
        `╰${border}╯`,
      ].join("\n")
    },
    step(index: number, total: number, label: string) {
      return paint(`[${index}/${total}]`, "muted", colors) + " " + label
    },
    status(kind: StatusKind, text: string) {
      return paint(STATUS_SYMBOL[kind], STATUS_STYLE[kind], colors) + " " + text
    },
    leftover(leftover: LeftoverReport, now: Date) {
      const origin =
        leftover.source === "registered"
          ? "registrada en este equipo"
          : "con prefijo de agente"
      return [
        this.status(
          "error",
          `${leftover.name} ${paint(`(${leftover.id})`, "muted", colors)}`,
        ),
        `    creada hace ${formatMinutes(leftover.ageMinutes)} · ${describeExpiry(leftover, now)} · ${origin}`,
        `    Borrala con: ${paint(leftover.deleteCommand, "heading", colors)}`,
      ].join("\n")
    },
    summary(kind: StatusKind, text: string) {
      return "\n" + this.status(kind, paint(text, STATUS_STYLE[kind], colors))
    },
  }
}

export function forgottenLine(entry: Pick<RegisteredBranch, "id" | "name">) {
  return `${entry.name} (${entry.id}) ya no existe en Neon. Se quitó del registro.`
}
