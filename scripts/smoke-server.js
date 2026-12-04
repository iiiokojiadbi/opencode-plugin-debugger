import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { randomUUID } from "node:crypto"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const workdir = mkdtempSync(join(tmpdir(), "opencode-plugin-debugger-server-"))
const configHome = join(workdir, "config")
const fixture = join(workdir, "fixture")
const catalog = join(workdir, "catalog")
const importedMarker = join(workdir, "imported")
const setupMarker = join(workdir, "setup")
const wrapper = fileURLToPath(new URL("../bin/opencode-debug.js", import.meta.url))
const serverPassword = randomUUID()
let child

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function freePort() {
  const server = createServer()
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
  const address = server.address()
  assert(address && typeof address === "object")
  const port = address.port
  await new Promise((resolve) => server.close(resolve))
  return port
}

async function inventory(port) {
  const response = await fetch(`http://127.0.0.1:${port}/api/plugin`, {
    headers: { authorization: `Basic ${Buffer.from(`opencode:${serverPassword}`).toString("base64")}` },
    signal: AbortSignal.timeout(2000),
  })
  if (!response.ok) throw new Error(`Inventory returned ${response.status}`)
  return response.json()
}

async function integrations(port) {
  const response = await fetch(`http://127.0.0.1:${port}/api/integration`, {
    headers: { authorization: `Basic ${Buffer.from(`opencode:${serverPassword}`).toString("base64")}` },
    signal: AbortSignal.timeout(2000),
  })
  if (!response.ok) throw new Error(`Integration inventory returned ${response.status}`)
  return response.json()
}

async function waitForIntegrations(port, ready) {
  const started = Date.now()
  while (Date.now() - started < 20000) {
    try {
      const value = await integrations(port)
      if (ready(value.data)) return value.data
    } catch {}
    await delay(200)
  }
  throw new Error("OpenCode integrations did not reach the expected state")
}

async function waitForInventory(port, ready) {
  const started = Date.now()
  while (Date.now() - started < 20000) {
    try {
      const value = await inventory(port)
      if (ready(value.data)) return value.data
    } catch {}
    await delay(200)
  }
  throw new Error("OpenCode inventory did not reach the expected state")
}

async function stop() {
  if (!child || child.exitCode !== null) return
  const exited = new Promise((resolve) => child.once("exit", resolve))
  try {
    process.kill(-child.pid, "SIGTERM")
  } catch {}
  await Promise.race([exited, delay(3000)])
}

async function launch(disabled) {
  writeFileSync(join(configHome, "opencode", "oppdebugger.json"), `${JSON.stringify({ version: 1, disabled })}\n`)
  const port = await freePort()
  child = spawn(wrapper, ["serve", "--hostname", "127.0.0.1", "--port", String(port)], {
    cwd: workdir,
    env: {
      ...process.env,
      XDG_CONFIG_HOME: configHome,
      OPENCODE_SERVER_PASSWORD: serverPassword,
      OPENCODE_CONFIG_CONTENT: JSON.stringify({ plugins: [fixture, catalog] }),
    },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  })
  let logs = ""
  child.stdout.on("data", (chunk) => {
    logs += chunk.toString()
  })
  child.stderr.on("data", (chunk) => {
    logs += chunk.toString()
  })
  return { port, logs: () => logs }
}

try {
  mkdirSync(join(configHome, "opencode"), { recursive: true })
  mkdirSync(fixture, { recursive: true })
  writeFileSync(
    join(fixture, "package.json"),
    `${JSON.stringify({ name: "plugin-debugger-fixture", type: "module", exports: { ".": "./server.ts", "./tui": "./tui.ts" } })}\n`,
  )
  writeFileSync(
    join(fixture, "server.ts"),
    `
import { writeFileSync } from "node:fs"
import { Plugin } from "@opencode/plugin"
writeFileSync(${JSON.stringify(importedMarker)}, "imported")
export default Plugin.define({ id: "fixture.alpha", setup() { writeFileSync(${JSON.stringify(setupMarker)}, "setup") } })
`,
  )
  writeFileSync(join(fixture, "tui.ts"), `export default { id: "fixture.alpha", setup() {} }\n`)
  mkdirSync(catalog, { recursive: true })
  writeFileSync(
    join(catalog, "package.json"),
    `${JSON.stringify({ name: "plugin-debugger-catalog", type: "module", exports: { ".": "./server.ts" } })}\n`,
  )
  writeFileSync(
    join(catalog, "server.ts"),
    `
import { Plugin } from "@opencode/plugin"
export default Plugin.define({
  id: "fixture.catalog",
  async setup(ctx) {
    await ctx.integration.transform((editor) => {
      for (const id of ["fixture.alpha", "fixture-normalized"]) {
        editor.update(id, (integration) => { integration.name = id })
        editor.method.update({ integrationID: id, method: { type: "key" } })
      }
    })
  },
})
`,
  )

  const disabledRun = await launch([
    "fixture.alpha",
    "opencode.provider.fixture-normalized",
    "opencode.fork-notice",
    "opencode-plugin-debugger",
    "opencode.config.policy",
  ])
  const disabled = await waitForInventory(disabledRun.port, (plugins) =>
    plugins.some((plugin) => plugin.id === "opencode-plugin-debugger"),
  )
  const disabledIds = new Set(disabled.map((plugin) => plugin.id))
  assert(!disabledIds.has("fixture.alpha"))
  assert(!disabledIds.has("opencode.fork-notice"))
  assert(disabledIds.has("opencode-plugin-debugger"))
  assert(disabledIds.has("opencode.config.policy"))
  await waitForInventory(disabledRun.port, () => {
    try {
      return readFileSync(importedMarker, "utf8") === "imported"
    } catch {
      return false
    }
  })
  assert.throws(() => readFileSync(setupMarker), /ENOENT/)
  const disabledAuth = await integrations(disabledRun.port)
  assert(!disabledAuth.data.some((integration) => integration.id === "fixture.alpha"))
  assert(!disabledAuth.data.some((integration) => integration.id === "fixture-normalized"))
  await stop()

  const enabledRun = await launch([])
  const enabled = await waitForInventory(
    enabledRun.port,
    (plugins) =>
      plugins.some((plugin) => plugin.id === "fixture.alpha") &&
      plugins.some((plugin) => plugin.id === "opencode.fork-notice"),
  )
  const enabledIds = new Set(enabled.map((plugin) => plugin.id))
  assert(enabledIds.has("fixture.alpha"))
  assert(enabledIds.has("opencode.fork-notice"))
  await waitForInventory(enabledRun.port, () => {
    try {
      return readFileSync(setupMarker, "utf8") === "setup"
    } catch {
      return false
    }
  })
  await waitForIntegrations(enabledRun.port, (items) =>
    ["fixture.alpha", "fixture-normalized"].every((id) => items.some((item) => item.id === id)),
  )

  console.log("Server disable/import/auth/enable smoke test passed")
  await stop()
  rmSync(workdir, { recursive: true, force: true })
} catch (error) {
  console.error(error instanceof Error ? error.stack : String(error))
  await stop()
  rmSync(workdir, { recursive: true, force: true })
  process.exit(1)
}
