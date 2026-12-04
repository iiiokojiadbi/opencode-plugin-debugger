#!/usr/bin/env node

import { spawn } from "node:child_process"
import { fileURLToPath } from "node:url"
import { parse } from "jsonc-parser"
import { effectiveDisabled, readSettings } from "../src/settings.js"

const packageRoot = fileURLToPath(new URL("../", import.meta.url)).replace(/[\\/]$/, "")
const originalContent = process.env.OPENCODE_CONFIG_CONTENT
const state = readSettings()

if (state.error) {
  console.error(`[plugin-debugger] ${state.path}: ${state.error}`)
  console.error("[plugin-debugger] Starting without debugger disable rules; fix the file before using the UI.")
}

let base = {}
let canInject = true
if (originalContent?.trim()) {
  const errors = []
  base = parse(originalContent, errors, { allowTrailingComma: true })
  if (errors.length || !base || Array.isArray(base) || typeof base !== "object") {
    console.error("[plugin-debugger] Existing OPENCODE_CONFIG_CONTENT is not a valid JSONC object.")
    console.error("[plugin-debugger] Starting OpenCode unchanged; plugin management is inactive for this launch.")
    canInject = false
  }
}

if (canInject && base.plugins !== undefined && !Array.isArray(base.plugins)) {
  console.error("[plugin-debugger] Existing OPENCODE_CONFIG_CONTENT has a non-array plugins field.")
  console.error("[plugin-debugger] Starting OpenCode unchanged; plugin management is inactive for this launch.")
  canInject = false
}

const env = { ...process.env }
if (canInject) {
  const plugins = [...(base.plugins || []), packageRoot]
  if (!state.error) {
    for (const id of effectiveDisabled(state.settings)) plugins.push(`-${id}`)
  }
  env.OPENCODE_CONFIG_CONTENT = JSON.stringify({ ...base, plugins })
}

const executable = process.env.OPENCODE_BIN || (process.platform === "win32" ? "opencode.cmd" : "opencode")
const args = process.argv.slice(2)
const child = spawn(executable, args[0] === "serve" ? args : ["--standalone", ...args], {
  env,
  stdio: "inherit",
})

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => {
    child.kill(signal)
  })
}
child.on("error", (error) => {
  console.error(`[plugin-debugger] Failed to start ${executable}: ${error.message}`)
  process.exitCode = 1
})
child.on("exit", (code) => {
  process.exitCode = code ?? 1
})
