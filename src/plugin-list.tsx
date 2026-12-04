import type { Plugin } from "@opencode/plugin/tui"

type Context = Plugin.Context

import { type Renderable, RGBA, type ScrollBoxRenderable, TextAttributes } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import { createEffect, createMemo, For, onCleanup } from "solid-js"
import type { GroupedEntry } from "./grouping.js"
import type { PluginRow } from "./inventory.js"

type PluginListProps = {
  context: Context
  entries: GroupedEntry<PluginRow>[]
  selectedKey?: string
  onSelect: (key: string) => void
  onToggle: (row: PluginRow) => void
}

export function PluginList(props: PluginListProps) {
  const theme = () => props.context.theme.surface("dialog")
  const visibleRows = createMemo(() => props.entries.flatMap((entry) => ("row" in entry ? [entry.row] : [])))
  const selectedRow = () => visibleRows().find((row) => row.key === props.selectedKey)
  const rowRefs = new Map<string, Renderable>()
  let scroll: ScrollBoxRenderable | undefined
  onCleanup(() => rowRefs.clear())

  const dimensions = useTerminalDimensions()
  const contentRows = createMemo(() =>
    props.entries.reduce((count, entry, index) => count + 1 + ("header" in entry && index > 0 ? 1 : 0), 0),
  )
  const listHeight = createMemo(() => Math.max(1, Math.min(contentRows(), Math.floor(dimensions().height / 2) - 6)))

  createEffect(() => {
    const row = selectedRow()
    const target = row ? rowRefs.get(row.key) : undefined
    if (target && scroll) scroll.scrollChildIntoView(target, { align: "nearest", inset: 1 })
  })

  function selectedDescription() {
    const row = selectedRow()
    if (!row) return "No plugin selected"
    const states = [row.id || row.name, row.detail]
    if (row.missing) states.push("disabled or removed")
    if (row.locked) states.push(row.lockReason || "protected")
    if (row.plugin?.state.status === "failed") states.push(`failed: ${row.plugin.state.error}`)
    if (row.plugin?.state.status === "active" && row.disabled) states.push("currently active; off after restart")
    if (!row.plugin && !row.missing) states.push("source unavailable")
    return states.join(" · ")
  }

  return (
    <box marginLeft={-3} marginRight={-3}>
      <scrollbox
        maxHeight={listHeight()}
        scrollbarOptions={{ visible: false }}
        ref={(value: ScrollBoxRenderable) => {
          scroll = value
        }}
      >
        <For
          each={props.entries}
          fallback={
            <box paddingLeft={4}>
              <text fg={theme().text.muted}>No plugins found.</text>
            </box>
          }
        >
          {(entry, index) => {
            if ("header" in entry) {
              return (
                <box paddingTop={index() === 0 ? 0 : 1} paddingLeft={4} flexShrink={0}>
                  <text fg={theme().text.muted} attributes={TextAttributes.BOLD}>
                    {entry.header}
                  </text>
                </box>
              )
            }
            const row = entry.row
            const active = () => props.selectedKey === row.key
            const state = row.locked ? "locked" : row.disabled ? "off" : "on"
            const value = row.locked ? state : active() ? `‹ ${state} ›` : `  ${state}  `
            return (
              // biome-ignore lint/a11y/noStaticElementInteractions: OpenTUI boxes are interactive terminal renderables, not static DOM elements.
              <box
                flexDirection="row"
                flexShrink={0}
                backgroundColor={active() ? theme().background.action.primary.focused : RGBA.fromInts(0, 0, 0, 0)}
                ref={(node: Renderable) => {
                  rowRefs.set(row.key, node)
                }}
                onMouseUp={() => {
                  props.onSelect(row.key)
                  props.onToggle(row)
                }}
              >
                <text width={1} flexShrink={0} fg={theme().text.formfield.focused}>
                  {active() ? "┃" : " "}
                </text>
                <box flexDirection="row" flexGrow={1} paddingLeft={3} paddingRight={4} gap={1}>
                  <text
                    flexGrow={1}
                    fg={active() ? theme().text.action.primary.focused : theme().text.base}
                    overflow="hidden"
                    wrapMode="none"
                  >
                    {row.name}
                  </text>
                  <text
                    flexShrink={0}
                    marginRight={row.locked ? undefined : -2}
                    fg={active() ? theme().text.action.secondary.focused : theme().text.muted}
                  >
                    {value}
                  </text>
                </box>
              </box>
            )
          }}
        </For>
      </scrollbox>
      <box flexShrink={0} paddingTop={1} paddingLeft={4} paddingRight={4}>
        <text fg={props.context.theme.surface("dialog.footer").text.muted} wrapMode="word">
          {selectedDescription()}
        </text>
      </box>
    </box>
  )
}
