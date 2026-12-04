import { Plugin } from "@opencode/plugin/tui"
import { PluginDialog } from "./plugin-dialog.js"
import { MANAGER_ID, readSettings } from "./settings.js"

function notifySettingsError(context: Plugin.Context) {
  const state = readSettings()
  if (state.error) {
    context.ui.toast.show({
      title: "Plugin Debugger",
      message: `Invalid oppdebugger.json: ${state.error}. Debugger disable rules are inactive.`,
      variant: "error",
    })
  }
}

export default Plugin.define({
  id: MANAGER_ID,
  setup(context) {
    notifySettingsError(context)
    context.keymap.layer(() => ({
      mode: "global",
      commands: [
        {
          id: "opencode-plugin-debugger.open",
          title: "Plugin Debugger",
          palette: true,
          slash: { name: "plugin-debugger" },
          run: () => {
            context.ui.dialog.show(() => <PluginDialog {...context} />)
            context.ui.dialog.set({ size: "medium", centered: true })
          },
        },
      ],
    }))
  },
})
