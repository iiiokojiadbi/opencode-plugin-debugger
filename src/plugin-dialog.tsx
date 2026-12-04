import type { Plugin } from "@opencode/plugin/tui"

type Context = Plugin.Context

import { useKeyboard } from "@opentui/solid"
import { createEffect, createMemo, createResource, createSignal, onCleanup, Show } from "solid-js"
import { groupRows } from "./grouping.js"
import { loadInventory, type PluginRow, projectInventory } from "./inventory.js"
import { PluginList } from "./plugin-list.js"
import { readSettings, setPluginDisabled } from "./settings.js"

export function PluginDialog(context: Context) {
  const initial = readSettings()
  const theme = () => context.theme.surface("dialog")
  const [disabled, setDisabled] = createSignal(initial.settings.disabled)
  const [settingsError, setSettingsError] = createSignal(initial.error)
  const [query, setQuery] = createSignal("")
  const [selectedKey, setSelectedKey] = createSignal<string>()
  const [inventory, { refetch }] = createResource(() => loadInventory(context))
  onCleanup(
    context.data.on("plugin.updated", () => {
      void refetch()
    }),
  )

  const rows = createMemo(() => {
    const all = projectInventory(inventory.latest || inventory() || [], disabled())
    const term = query().trim().toLowerCase()
    return all.filter(
      (row) =>
        !term ||
        row.name.toLowerCase().includes(term) ||
        row.id?.toLowerCase().includes(term) ||
        row.sourceKind.includes(term),
    )
  })
  const entries = createMemo(() => groupRows(rows()))
  const visibleRows = createMemo(() => entries().flatMap((entry) => ("row" in entry ? [entry.row] : [])))
  const selectedRow = () => visibleRows().find((row) => row.key === selectedKey())

  createEffect(() => {
    const items = visibleRows()
    if (!items.length) {
      if (selectedKey() !== undefined) setSelectedKey(undefined)
      return
    }
    if (!items.some((row) => row.key === selectedKey())) setSelectedKey(items[0].key)
  })

  async function toggle(row?: PluginRow, target?: boolean) {
    if (!row) return
    const next = target ?? !row.disabled
    if (next === row.disabled) return
    if (row.locked || !row.id) {
      context.ui.toast.show({
        title: "Plugin Debugger",
        message: row.lockReason || "Cannot change this plugin",
        variant: "info",
      })
      return
    }
    if (settingsError()) {
      context.ui.toast.show({
        title: "Plugin Debugger",
        message: "Fix oppdebugger.json before changing settings",
        variant: "error",
      })
      return
    }
    try {
      const settings = setPluginDisabled(row.id, next)
      setDisabled(settings.disabled)
      context.ui.toast.show({
        title: "Plugin Debugger",
        message: "Saved. Restart OpenCode to apply.",
        variant: "success",
        duration: 3000,
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      setSettingsError(message)
      context.ui.toast.show({ title: "Plugin Debugger", message, variant: "error" })
    }
  }

  useKeyboard((key) => {
    const items = visibleRows()
    const current = items.findIndex((row) => row.key === selectedKey())
    if (key.name === "up" || key.name === "down") {
      key.preventDefault()
      key.stopPropagation()
      if (!items.length) return
      const delta = key.name === "up" ? -1 : 1
      setSelectedKey(items[(Math.max(0, current) + delta + items.length) % items.length].key)
      return
    }
    if (key.name === "home" || key.name === "end") {
      key.preventDefault()
      key.stopPropagation()
      if (items.length) setSelectedKey(items[key.name === "home" ? 0 : items.length - 1].key)
      return
    }
    if (key.name === "tab") {
      key.preventDefault()
      key.stopPropagation()
      return
    }
    if (key.name === "left" || key.name === "right") {
      key.preventDefault()
      key.stopPropagation()
      void toggle(selectedRow(), key.name === "left")
      return
    }
    if (key.name === "return" || key.name === "enter") {
      key.preventDefault()
      key.stopPropagation()
      void toggle(selectedRow())
      return
    }
    if (key.name === "escape") {
      key.preventDefault()
      key.stopPropagation()
      context.ui.dialog.clear()
    }
  })

  return (
    <box flexDirection="column" width="100%" paddingLeft={3} paddingRight={3} paddingBottom={1} gap={1}>
      <box flexDirection="row" flexShrink={0} gap={1} paddingLeft={1} paddingRight={1}>
        <input
          flexGrow={1}
          value={query()}
          focused
          onInput={(value) => {
            setQuery(value)
            setSelectedKey(undefined)
          }}
          placeholder="Search plugins"
          placeholderColor={theme().text.muted}
          cursorColor={theme().text.base}
          focusedBackgroundColor={theme().background.formfield.focused}
          focusedTextColor={theme().text.formfield.base}
        />
        {/* biome-ignore lint/a11y/noStaticElementInteractions: OpenTUI text is an interactive terminal renderable, not a DOM element. */}
        <text fg={theme().text.muted} flexShrink={0} onMouseUp={() => context.ui.dialog.clear()}>
          esc
        </text>
      </box>
      <Show when={settingsError()}>
        <box marginLeft={-3} marginRight={-3} paddingLeft={4} paddingRight={4}>
          <text fg={theme().text.feedback.error.base}>
            {initial.path}: {settingsError()}. File is read-only.
          </text>
        </box>
      </Show>
      <Show when={inventory.error}>
        <box marginLeft={-3} marginRight={-3} paddingLeft={4} paddingRight={4}>
          <text fg={theme().text.feedback.error.base}>Inventory error: {String(inventory.error)}</text>
        </box>
      </Show>
      <Show
        when={!inventory.loading && !inventory.error}
        fallback={
          <box marginLeft={-3} marginRight={-3} paddingLeft={4}>
            <text fg={theme().text.muted}>Loading plugins…</text>
          </box>
        }
      >
        <PluginList
          context={context}
          entries={entries()}
          selectedKey={selectedKey()}
          onSelect={setSelectedKey}
          onToggle={(row) => {
            void toggle(row)
          }}
        />
      </Show>
    </box>
  )
}
