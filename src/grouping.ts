export type SourceKind = "builtin" | "sdk" | "package" | "local" | "unknown" | "inactive"

export type Groupable = {
  key: string
  id?: string
  name: string
  sourceKind: SourceKind
}

export type GroupedEntry<Value extends Groupable> = { key: string; header: string } | { key: string; row: Value }

type Candidate = {
  section: SourceKind
  prefix?: string
  singleLabel: string
}

const sectionOrder: readonly SourceKind[] = ["builtin", "sdk", "package", "local", "unknown", "inactive"]

function sectionName(kind: SourceKind) {
  return kind === "builtin" ? "opencode" : kind === "unknown" ? "custom" : kind
}

function candidate(row: Groupable, section = row.sourceKind): Candidate {
  const id = row.id?.trim()
  if (!id) return { section, singleLabel: row.name }
  const parts = id.split(".").filter(Boolean)
  if (!parts.length) return { section, singleLabel: row.name }
  return {
    section,
    prefix: parts.slice(0, Math.min(2, parts.length)).join("."),
    singleLabel: section === "builtin" && id.startsWith("opencode.") ? id.slice(9) : id,
  }
}

function groupTitle(section: SourceKind, prefix: string | undefined, single: boolean) {
  const root = sectionName(section)
  if (single || !prefix) return `${root}.single`
  return prefix === root || prefix.startsWith(`${root}.`) ? prefix : `${root}.${prefix}`
}

export function groupRows<Value extends Groupable>(rows: readonly Value[]): GroupedEntry<Value>[] {
  const candidates = new Map<string, Candidate>()
  for (const row of rows) {
    if (row.sourceKind !== "inactive") candidates.set(row.key, candidate(row))
  }
  for (const row of rows) {
    if (row.sourceKind !== "inactive") continue
    const base = candidate(row, "unknown")
    const siblings = new Set(
      [...candidates.values()]
        .filter((value) => value.prefix && value.prefix === base.prefix)
        .map((value) => value.section),
    )
    const isOpenCode = row.id?.startsWith("opencode.")
    const section = isOpenCode ? "builtin" : siblings.size === 1 ? [...siblings][0] : "unknown"
    candidates.set(row.key, candidate(row, section))
  }
  const frequencies = new Map<string, number>()
  for (const value of candidates.values()) {
    const key = `${value.section}:${value.prefix || ""}`
    frequencies.set(key, (frequencies.get(key) || 0) + 1)
  }

  const groups = new Map<
    string,
    { title: string; section: SourceKind; single: boolean; rows: { row: Value; label: string }[] }
  >()
  for (const row of rows) {
    const value = candidates.get(row.key)
    if (!value) throw new Error(`Missing grouping candidate for ${row.key}`)
    const single = !value.prefix || frequencies.get(`${value.section}:${value.prefix || ""}`) === 1
    const title = groupTitle(value.section, value.prefix, single)
    let group = groups.get(title)
    if (!group) {
      group = { title, section: value.section, single, rows: [] }
      groups.set(title, group)
    }
    const prefix = value.prefix || ""
    const label = single
      ? value.singleLabel
      : row.id === prefix
        ? "(base)"
        : row.id?.slice(prefix.length + 1) || row.name
    group.rows.push({ row, label })
  }

  return [...groups.values()]
    .sort(
      (left, right) =>
        sectionOrder.indexOf(left.section) - sectionOrder.indexOf(right.section) ||
        Number(left.single) - Number(right.single) ||
        left.title.localeCompare(right.title),
    )
    .flatMap((group) => [
      { key: `header:${group.title}`, header: group.title },
      ...group.rows
        .sort((left, right) => left.label.localeCompare(right.label))
        .map(({ row, label }) => ({ key: row.key, row: { ...row, name: label } })),
    ])
}
