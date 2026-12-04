import { execFileSync, spawn } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import stripAnsi from "strip-ansi"

const workdir = mkdtempSync(join(tmpdir(), "opencode-plugin-debugger-tui-"))
const configHome = join(workdir, "config")
const settingsPath = join(configHome, "opencode", "oppdebugger.json")
const fixture = join(workdir, "fixture")
const wrapper = fileURLToPath(new URL("../bin/opencode-debug.js", import.meta.url))
let output = ""
let child
let launchNumber = 0

function clean(value) {
  return stripAnsi(value)
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function waitUntil(predicate, description, timeout = 15000) {
  const started = Date.now()
  while (!predicate()) {
    if (Date.now() - started > timeout) throw new Error(`Timed out waiting for ${description}`)
    await delay(100)
  }
}

function waitFor(text, timeout = 15000) {
  return waitUntil(() => clean(output).includes(text), `launch ${launchNumber}: ${JSON.stringify(text)}`, timeout)
}

function launch() {
  output = ""
  launchNumber += 1
  const rawPath = join(workdir, `smoke-${launchNumber}.raw`)
  child = spawn("script", ["-q", "-c", `node ${JSON.stringify(wrapper)}`, rawPath], {
    cwd: workdir,
    env: {
      ...process.env,
      TERM: "xterm-256color",
      XDG_CONFIG_HOME: configHome,
      XDG_STATE_HOME: join(workdir, `state-${launchNumber}`),
      XDG_DATA_HOME: join(workdir, "data"),
      XDG_CACHE_HOME: join(workdir, "cache"),
      OPENCODE_CONFIG_CONTENT: JSON.stringify({ plugins: [fixture] }),
    },
    detached: true,
    stdio: ["pipe", "pipe", "pipe"],
  })
  child.stdout.on("data", (chunk) => {
    output += chunk.toString()
  })
  child.stderr.on("data", (chunk) => {
    output += chunk.toString()
  })
}

function processTree(root) {
  const rows = execFileSync("ps", ["-eo", "pid=,ppid="], { encoding: "utf8" })
  const children = new Map()
  for (const row of rows.trim().split("\n")) {
    const [pid, parent] = row.trim().split(/\s+/).map(Number)
    if (!children.has(parent)) children.set(parent, [])
    children.get(parent).push(pid)
  }
  const result = []
  function visit(pid) {
    for (const current of children.get(pid) || []) visit(current)
    result.push(pid)
  }
  visit(root)
  return result
}

async function stopChild() {
  if (!child || child.exitCode !== null) return
  const exited = new Promise((resolve) => child.once("exit", resolve))
  for (const pid of processTree(child.pid)) {
    try {
      process.kill(pid, "SIGTERM")
    } catch {}
  }
  await Promise.race([exited, delay(3000)])
}

async function openDialog() {
  await waitFor("OpenCode")
  await delay(1000)
  child.stdin.write("\x1b")
  await delay(500)
  child.stdin.write("/plugin-debugger")
  await waitFor("Plugin Debugger", 10000)
  child.stdin.write("\r")
  const opened = await Promise.race([
    waitFor("Search plugins", 2000)
      .then(() => true)
      .catch(() => false),
    delay(2200).then(() => false),
  ])
  if (!opened) child.stdin.write("\r")
  await waitFor("Search plugins")
}

function disabledIds() {
  if (!existsSync(settingsPath)) return []
  return JSON.parse(readFileSync(settingsPath, "utf8")).disabled
}

function assertDisabled(id, expected) {
  const actual = disabledIds().includes(id)
  if (actual !== expected) throw new Error(`Persisted disabled=${actual} for ${id}, expected ${expected}`)
}

async function cleanup() {
  clearTimeout(watchdog)
  await stopChild()
  rmSync(workdir, { recursive: true, force: true })
}

const watchdog = setTimeout(() => {
  console.error("TUI smoke test timed out")
  void cleanup().then(() => process.exit(1))
}, 60000)

try {
  mkdirSync(fixture, { recursive: true })
  writeFileSync(
    join(fixture, "package.json"),
    `${JSON.stringify({ name: "plugin-debugger-tui-fixture", type: "module", exports: { ".": "./server.ts", "./tui": "./tui.ts" } })}\n`,
  )
  writeFileSync(
    join(fixture, "server.ts"),
    `import { Plugin } from "@opencode/plugin"\nexport default Plugin.define({ id: "fixture.alpha", setup() {} })\n`,
  )
  writeFileSync(join(fixture, "tui.ts"), `export default { id: "fixture.alpha", setup() {} }\n`)

  launch()
  await openDialog()
  child.stdin.write("local")
  await waitFor("local.single")
  child.stdin.write("\x1b[B")
  child.stdin.write(".alpha")
  await waitFor("local.alpha")
  for (let index = 0; index < "local.alpha".length; index++) child.stdin.write("\x7f")
  child.stdin.write("fixture.alpha")
  await waitFor("fixture.alpha · local")
  child.stdin.write("\r")
  await waitUntil(() => disabledIds().includes("fixture.alpha"), "fixture.alpha to be disabled")
  await stopChild()
  assertDisabled("fixture.alpha", true)

  launch()
  await openDialog()
  child.stdin.write("fixture.alpha")
  await waitUntil(
    () => clean(output).includes("fixture.alpha") && clean(output).includes("disabled or removed"),
    "inactive fixture row",
  )
  await delay(500)
  child.stdin.write("\r")
  await waitUntil(() => disabledIds().length === 0, "fixture.alpha to be enabled")

  await stopChild()
  assertDisabled("fixture.alpha", false)
  launch()
  await openDialog()
  child.stdin.write("fixture.alpha")
  await waitFor("fixture.alpha · local")
  if (clean(output).includes("inactive.single")) throw new Error("fixture.alpha still has an inactive section")

  const rendered = clean(output)
  writeFileSync("/tmp/opencode-plugin-debugger-smoke.txt", rendered)
  console.log(rendered.slice(-6000))
  console.log("\nTUI disable/restart/enable smoke test passed")
  await cleanup()
  process.exit(0)
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  console.error("Persisted disabled IDs:", disabledIds())
  console.error(clean(output).slice(-6000))
  await cleanup()
  process.exit(1)
}
