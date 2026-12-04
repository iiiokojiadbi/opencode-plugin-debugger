import { Plugin } from "@opencode/plugin"
import { effectiveDisabled, MANAGER_ID, readSettings } from "./settings.js"

const PROVIDER_PLUGIN_PREFIX = "opencode.provider."

function integrationIDs(disabled: readonly string[]) {
  const ids = new Set<string>()
  for (const id of disabled) {
    ids.add(id)
    if (id.startsWith(PROVIDER_PLUGIN_PREFIX)) {
      ids.add(id.slice(PROVIDER_PLUGIN_PREFIX.length).replaceAll(".", "-"))
    }
  }
  return ids
}

export default Plugin.define({
  id: MANAGER_ID,
  async setup(ctx) {
    const state = readSettings()
    if (state.error) return
    const ids = integrationIDs(effectiveDisabled(state.settings))
    if (!ids.size) return

    const registration = await ctx.integration.transform((editor) => {
      for (const id of ids) editor.remove(id)
    })
    return registration.dispose
  },
})
