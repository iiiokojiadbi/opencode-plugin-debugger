import { execFileSync } from "node:child_process"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

const ROOT = join(import.meta.dirname, "..")
const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"))
const reference = `${manifest.name}@${manifest.version}`
const tag = `v${manifest.version}`
const publish = process.argv.includes("--publish")
const otpIndex = process.argv.indexOf("--otp")
const otp = otpIndex >= 0 ? process.argv[otpIndex + 1] : undefined
if (otpIndex >= 0 && !otp) throw new Error("--otp requires a code")

const run = (command: string, args: string[], cwd = ROOT) =>
  execFileSync(command, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] })
const show = (command: string, args: string[], cwd = ROOT) => execFileSync(command, args, { cwd, stdio: "inherit" })

const sourceFiles = readdirSync(join(ROOT, "src"), { recursive: true, encoding: "utf8" })
  .filter((path) => /\.(?:ts|tsx|js)$/.test(path))
  .map((path) => `src/${path}`)
const required = ["LICENSE", "README.md", "bin/opencode-debug.js", "package.json", ...sourceFiles]
const maxTarballKb = 150

function isNotFound(error: unknown) {
  const text = String((error as { stderr?: string }).stderr ?? error)
  return /npm (?:error|ERR!) code E404/i.test(text)
}

function registryVersions() {
  try {
    const listed = JSON.parse(run("npm", ["view", manifest.name, "versions", "--json"]).trim() || "null")
    return Array.isArray(listed) ? listed : typeof listed === "string" ? [listed] : []
  } catch (error) {
    if (isNotFound(error)) return []
    throw error
  }
}

console.log(`preparing ${reference}`)
for (const script of ["check", "smoke:server", "smoke:tui"]) show("bun", ["run", script])

const packed = JSON.parse(run("npm", ["pack", "--dry-run", "--json"], ROOT))[0] ?? {}
const shipped: string[] = (packed.files ?? []).map((file: { path: string }) => file.path).sort()
console.log("\nwhat would be uploaded:")
for (const path of shipped) console.log(`  ${path}`)
const unexpected = shipped.filter((path) => !required.includes(path))
const missing = required.filter((path) => !shipped.includes(path))
if (unexpected.length) throw new Error(`Unexpected package files: ${unexpected.join(", ")}`)
if (missing.length) throw new Error(`Missing package files: ${missing.join(", ")}`)
const sizeKb = (packed.size ?? 0) / 1024
console.log(`files: ${shipped.length}, tarball: ${sizeKb.toFixed(0)} KB`)
if (sizeKb > maxTarballKb) throw new Error(`Tarball is over ${maxTarballKb} KB`)

const versions = registryVersions()
if (versions.includes(manifest.version) && !publish) {
  throw new Error(`${reference} is already published: bump the version`)
}
console.log(
  versions.includes(manifest.version) ? `${reference} is already in the registry` : `${reference} is available`,
)

if (!publish) {
  console.log("dry run: nothing was published. Pass --publish after approval.")
  process.exit(0)
}

if (run("git", ["status", "--porcelain"]).trim()) throw new Error("The tree has uncommitted changes")
run("git", ["fetch", "--quiet", "origin", "main"])
try {
  run("git", ["merge-base", "--is-ancestor", "HEAD", "origin/main"])
} catch {
  throw new Error("HEAD is not on origin/main")
}
const commit = run("git", ["rev-parse", "HEAD"]).trim()

if (versions.includes(manifest.version)) {
  const remoteTag = run("git", ["ls-remote", "--tags", "origin", `refs/tags/${tag}`]).trim()
  if (remoteTag) throw new Error(`${reference} and ${tag} are already released`)
  const gitHead = run("npm", ["view", reference, "gitHead"]).trim()
  if (!gitHead) throw new Error(`${reference} has no gitHead; create and push ${tag} manually`)
  run("git", ["tag", "--force", tag, gitHead])
  run("git", ["push", "--quiet", "origin", tag])
  console.log(`${reference} was published already; recovered ${tag}`)
  process.exit(0)
}

const publishArgs = ["publish", "--access", "public", "--tag", "latest", ...(otp ? ["--otp", otp] : [])]
show("npm", publishArgs, ROOT)

let latest = ""
for (let attempt = 0; attempt < 60 && latest !== manifest.version; attempt++) {
  if (attempt > 0) await Bun.sleep(10_000)
  try {
    latest = run("npm", ["view", manifest.name, "dist-tags.latest"]).trim()
  } catch {}
}
if (latest !== manifest.version) throw new Error(`Published, but latest is still ${JSON.stringify(latest)}`)

if (run("git", ["rev-parse", "HEAD"]).trim() !== commit || run("git", ["status", "--porcelain"]).trim()) {
  throw new Error("The checkout changed during publish")
}
run("git", ["tag", "--force", tag, commit])
run("git", ["push", "--quiet", "origin", tag])
console.log(`published ${reference}; pushed ${tag}`)
