import type { Plugin } from "@opencode/plugin/tui"

type Context = Plugin.Context

import { basename } from "node:path"
import type { SourceKind } from "./grouping.js"
import { GUARDED_IDS, MANAGER_ID } from "./settings.js"

export type Inventory = Awaited<ReturnType<Context["client"]["plugin"]["list"]>>["data"]
export type InventoryPlugin = Inventory[number]

export type PluginRow = {
  key: string
  id?: string
  name: string
  detail: string
  disabled: boolean
  missing: boolean
  locked: boolean
  sourceKind: SourceKind
  lockReason?: string
  plugin?: InventoryPlugin
}

function pluginKey(plugin: InventoryPlugin) {
  if (plugin.id) return plugin.id
  if (plugin.source.type === "package") return `package:${plugin.source.target}`
  if (plugin.source.type === "local") return `local:${plugin.source.path}`
  return `${plugin.source.type}:${plugin.state.status}`
}

function pluginName(plugin: InventoryPlugin) {
  if (plugin.id) return plugin.id
  if (plugin.source.type === "package") return plugin.source.target
  if (plugin.source.type === "local") return basename(plugin.source.path)
  return plugin.source.type
}

function pluginDetail(plugin: InventoryPlugin) {
  if (plugin.source.type === "package") return plugin.source.version || "package"
  if (plugin.source.type === "local") return "local"
  if (plugin.source.type === "builtin") return "built-in"
  return "sdk"
}

export function projectInventory(inventory: Inventory, disabled: readonly string[]): PluginRow[] {
  const disabledNow = new Set(disabled)
  const installed = inventory.map((plugin): PluginRow => {
    const locked = !plugin.id || GUARDED_IDS.has(plugin.id)
    return {
      key: pluginKey(plugin),
      id: plugin.id,
      name: pluginName(plugin),
      detail: pluginDetail(plugin),
      disabled: plugin.id ? disabledNow.has(plugin.id) : false,
      missing: false,
      locked,
      sourceKind: plugin.source.type,
      lockReason: !plugin.id
        ? "No server id"
        : plugin.id === MANAGER_ID
          ? "Manager is protected"
          : GUARDED_IDS.has(plugin.id)
            ? "OpenCode protects this plugin"
            : undefined,
      plugin,
    }
  })
  const present = new Set(installed.map((row) => row.id).filter(Boolean))
  const missing = disabled
    .filter((id) => !GUARDED_IDS.has(id) && !present.has(id))
    .map(
      (id): PluginRow => ({
        key: `inactive:${id}`,
        id,
        name: id,
        detail: "inactive",
        disabled: true,
        missing: true,
        locked: false,
        sourceKind: "inactive",
      }),
    )
  return [...installed, ...missing]
}

export async function loadInventory(context: Context): Promise<Inventory> {
  const listed = await context.client.plugin.list()
  return listed.data
}
