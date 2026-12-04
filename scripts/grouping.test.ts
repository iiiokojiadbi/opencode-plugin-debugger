import { describe, expect, test } from "bun:test"
import { groupRows, type SourceKind } from "../src/grouping.js"

function row(id: string, sourceKind: SourceKind) {
  return { key: `${sourceKind}:${id}`, id, name: id, sourceKind }
}

function headers(rows: ReturnType<typeof groupRows>) {
  return rows.filter((entry) => "header" in entry).map((entry) => entry.header)
}

describe("groupRows", () => {
  test("forms dynamic namespaces and singles", () => {
    const result = groupRows([
      row("opencode.provider.alpha", "builtin"),
      row("opencode.provider.beta", "builtin"),
      row("opencode.warming", "builtin"),
      row("opencode.tools", "builtin"),
      row("opencode.tools.events", "builtin"),
    ])
    expect(headers(result)).toEqual(["opencode.provider", "opencode.tools", "opencode.single"])
    expect(result.filter((entry) => "row" in entry).map((entry) => entry.row.name)).toEqual([
      "alpha",
      "beta",
      "(base)",
      "events",
      "warming",
    ])
  })

  test("keeps sdk, package and local out of genuine built-in groups", () => {
    const result = groupRows([
      row("opencode.provider.alpha", "builtin"),
      row("opencode.provider.fake", "package"),
      row("opencode.provider.embedded", "sdk"),
      row("opencode.provider.local", "local"),
    ])
    expect(headers(result)).toEqual(["opencode.single", "sdk.single", "package.single", "local.single"])
  })

  test("groups custom package IDs independently", () => {
    const result = groupRows([
      row("acme.tool.alpha", "package"),
      row("acme.tool.beta", "package"),
      row("shift", "package"),
    ])
    expect(headers(result)).toEqual(["package.acme.tool", "package.single"])
  })

  test("joins inactive OpenCode IDs to their normal namespace", () => {
    const result = groupRows([
      row("opencode.provider.alpha", "inactive"),
      row("opencode.provider.beta", "inactive"),
      row("opencode.provider.active", "package"),
    ])
    expect(headers(result)).toEqual(["opencode.provider", "package.single"])
  })

  test("uses a unique active sibling origin for custom inactive IDs", () => {
    const result = groupRows([row("acme.tool.alpha", "inactive"), row("acme.tool.beta", "local")])
    expect(headers(result)).toEqual(["local.acme.tool"])
  })

  test("uses custom for an inactive ID without an origin sibling", () => {
    const result = groupRows([row("shift", "inactive")])
    expect(headers(result)).toEqual(["custom.single"])
  })
})
