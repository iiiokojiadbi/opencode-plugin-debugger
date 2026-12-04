import { randomUUID } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join } from "node:path"

export const MANAGER_ID = "opencode-plugin-debugger"
export const GUARDED_IDS = new Set([MANAGER_ID, "opencode.config.policy", "opencode.provider.opencode"])

export const SETTINGS_PATH = join(
  process.env.XDG_CONFIG_HOME?.trim() || join(homedir(), ".config"),
  "opencode",
  "oppdebugger.json",
)

function validSettings(value) {
  if (!value || Array.isArray(value) || typeof value !== "object") {
    throw new Error("settings root must be an object")
  }
  const keys = Object.keys(value)
  if (keys.some((key) => key !== "version" && key !== "disabled")) {
    throw new Error("settings contain unknown fields")
  }
  if (value.version !== 1) {
    throw new Error("settings version must be 1")
  }
  if (!Array.isArray(value.disabled) || value.disabled.some((id) => typeof id !== "string" || !id.trim())) {
    throw new Error("disabled must be an array of non-empty strings")
  }
  if (new Set(value.disabled).size !== value.disabled.length) {
    throw new Error("disabled must not contain duplicates")
  }
  return { version: 1, disabled: [...value.disabled] }
}

export function readSettings(path = SETTINGS_PATH) {
  if (!existsSync(path)) return { path, settings: { version: 1, disabled: [] }, error: undefined }
  try {
    return { path, settings: validSettings(JSON.parse(readFileSync(path, "utf8"))), error: undefined }
  } catch (error) {
    return {
      path,
      settings: { version: 1, disabled: [] },
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

export function effectiveDisabled(settings) {
  return settings.disabled.filter((id) => !GUARDED_IDS.has(id))
}

function writeSettings(path, settings) {
  mkdirSync(dirname(path), { recursive: true })
  const temporary = `${path}.${process.pid}.${randomUUID()}.tmp`
  try {
    writeFileSync(temporary, `${JSON.stringify(settings, null, 2)}\n`, { mode: 0o600 })
    renameSync(temporary, path)
  } finally {
    if (existsSync(temporary)) rmSync(temporary, { force: true })
  }
}

export function setPluginDisabled(id, disabled, path = SETTINGS_PATH) {
  if (GUARDED_IDS.has(id)) throw new Error(`${id} is protected`)
  const current = readSettings(path)
  if (current.error) throw new Error(`Refusing to overwrite invalid settings: ${current.error}`)
  const values = new Set(current.settings.disabled)
  if (disabled) values.add(id)
  else values.delete(id)
  const settings = { version: 1, disabled: [...values].sort() }
  writeSettings(path, settings)
  return settings
}
