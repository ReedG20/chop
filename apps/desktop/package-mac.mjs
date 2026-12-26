import { createHash } from "node:crypto"
import { packageMedia } from "./media-package.mjs"
import { buildInstaller } from "./installer.mjs"
import { packager } from "@electron/packager"
import { Resvg } from "@resvg/resvg-js"
import { execFileSync, spawnSync } from "node:child_process"
import {
  cp,
  readFile,
  writeFile,
  mkdtemp,
  mkdir,
  rm,
  readdir,
  readlink,
} from "node:fs/promises"
import { join, resolve } from "node:path"
import { release, tmpdir } from "node:os"
import { createRequire } from "node:module"
const require = createRequire(import.meta.url)
const root = import.meta.dirname
const { manifest, asset } = require("./updates.cjs")
const signedRelease = process.argv.includes("--release")
const version =
  (signedRelease && process.env.CHOP_RELEASE_VERSION) ||
  require("./package.json").version
if (!/^\d+\.\d+\.\d+$/.test(version))
  throw Error("Expected a stable Mac version")
const keychain = process.env.CHOP_SIGNING_KEYCHAIN
const chopCloud = "https://judicious-kiwi-541.convex.cloud"
const profile = process.env.CHOP_NOTARY_PROFILE || "Chop"
let identity
if (signedRelease) {
  if (process.arch !== "arm64")
    throw Error("The Mac release channel requires Apple silicon.")
  const identities = execFileSync(
    "security",
    ["find-identity", "-v", "-p", "codesigning"],
    { encoding: "utf8" }
  )
  const matches = Array.from(
    identities.matchAll(/"(Developer ID Application: [^"]+)"/g),
    (m) => m[1]
  )
  identity =
    process.env.CHOP_SIGN_IDENTITY || (matches.length === 1 && matches[0])
  if (!matches.includes(identity))
    throw Error(
      "Install a valid Developer ID Application identity. If several are available set CHOP_SIGN_IDENTITY to the exact name."
    )
  execFileSync(
    "xcrun",
    [
      "notarytool",
      "history",
      "--keychain-profile",
      profile,
      ...(keychain ? ["--keychain", keychain] : []),
    ],
    { stdio: ["ignore", "ignore", "inherit"] }
  )
}
const tmp = await mkdtemp(join(tmpdir(), "chop-build-"))
const out = resolve(root, "../../release", signedRelease ? "v" + version : ".")
const dir = join(tmp, "app")
const run = (cmd, args, cwd = tmp) =>
  execFileSync(cmd, args, { cwd, stdio: "inherit" })
try {
  // Never inherit an individual developer’s .env.local in a package.
  execFileSync("bun", ["run", "build"], {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, VITE_CONVEX_URL: chopCloud },
  })
  await mkdir(dir)
  for (const file of await readdir(root))
    if (file.endsWith(".cjs") || file === "style-name.mjs" || file === "dist")
      await cp(join(root, file), join(dir, file), { recursive: true })
  await cp(resolve(root, "../../LICENSE"), join(dir, "LICENSE"))
  const dependencies = Object.fromEntries(
    [
      "@hyperframes/sdk",
      "@hyperframes/player",
      "hyperframes",
      "parse5",
      "smol-toml",
    ].map((name) => [
      name,
      require("./node_modules/" + name + "/package.json").version,
    ])
  )
  await writeFile(
    join(dir, "package.json"),
    JSON.stringify({
      name: "chop-desktop",
      productName: "Chop",
      main: "main.cjs",
      version,
      signedRelease,
      chopCloud,
      dependencies,
    })
  )
  run(
    "bun",
    ["install", "--production", "--ignore-scripts", "--linker", "hoisted"],
    dir
  )
  await packageMedia(dir, tmp, signedRelease)
  // Packager picks up the sibling .icon and .icns together. Keep builds
  // working with just Command Line Tools, which lack Icon Composer.
  const composer = join(root, "native/Chop.icon")
  if (
    Number.parseInt(release(), 10) >= 25 &&
    spawnSync("xcrun", ["--find", "ictool"]).status === 0
  ) {
    await cp(composer, join(tmp, "Chop.icon"), { recursive: true })
  }
  const mark = await readFile(join(composer, "Assets/Chop.svg"), "utf8")
  const icon = join(tmp, "Chop.iconset")
  await mkdir(icon)
  for (const size of [16, 32, 128, 256, 512])
    for (const scale of [1, 2]) {
      const px = size * scale
      // Keep the mark slightly larger at small Finder sizes in the .icns.
      const width = px <= 32 ? 920 : 824
      const inset = (1024 - width) / 2
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 1024 1024">
        <defs>
          <linearGradient id="enamel" x2=".18" y2="1">
            <stop stop-color="#fff"/><stop offset="1" stop-color="#eeeef2"/>
          </linearGradient>
        </defs>
        <path fill="url(#enamel)" stroke="#dedee2" stroke-width="3"
          d="M386 100H638C736 100 785 100 834 126Q876 148 898 190C924 239 924 288 924 386V638C924 736 924 785 898 834Q876 876 834 898C785 924 736 924 638 924H386C288 924 239 924 190 898Q148 876 126 834C100 785 100 736 100 638V386C100 288 100 239 126 190Q148 148 190 126C239 100 288 100 386 100Z"/>
        <g transform="translate(${inset} ${inset}) scale(${width / 1024})">${mark}</g>
      </svg>`
      await writeFile(
        join(
          icon,
          "icon_" + size + "x" + size + (scale === 2 ? "@2x" : "") + ".png"
        ),
        new Resvg(svg).render().asPng()
      )
    }
  run("iconutil", ["-c", "icns", icon])
  const [folder] = await packager({
    dir,
    out,
    platform: "darwin",
    arch: process.arch,
    electronVersion: require("electron/package.json").version,
    icon: join(tmp, "Chop.icns"),
    overwrite: true,
    name: "Chop",
    appBundleId: "app.chop.desktop",
    appVersion: version,
    extendInfo: { LSMinimumSystemVersion: "14.0" },
    ...(signedRelease && {
      osxSign: { identity, continueOnError: false, hardenedRuntime: true },
      osxNotarize: { keychainProfile: profile, ...(keychain && { keychain }) },
    }),
    appCategoryType: "public.app-category.video",
    prune: false,
    asar: false,
  })
  const app = join(folder, "Chop.app")
  if (!signedRelease) run("codesign", ["--force", "--deep", "--sign", "-", app])
  run("codesign", ["--verify", "--deep", "--strict", app])
  if (signedRelease) {
    run("xcrun", ["stapler", "validate", app])
    run("spctl", ["--assess", "--type", "execute", "--verbose=2", app])
  }
  const zip = join(out, signedRelease ? asset : "Chop-" + process.arch + ".zip")
  await rm(zip, { force: true })
  run("ditto", ["-c", "-k", "--keepParent", app, zip])
  const installer = signedRelease
    ? "Chop-mac-arm64.dmg"
    : "Chop-" + process.arch + ".dmg"
  const dmg = join(out, installer)
  await rm(dmg, { force: true })
  await buildInstaller(app, tmp, dmg)
  if (signedRelease) {
    run("codesign", ["--sign", identity, "--timestamp", dmg])
    run("xcrun", [
      "notarytool",
      "submit",
      dmg,
      "--wait",
      "--keychain-profile",
      profile,
      ...(keychain ? ["--keychain", keychain] : []),
    ])
    run("xcrun", ["stapler", "staple", dmg])
    run("xcrun", ["stapler", "validate", dmg])
    run("spctl", [
      "--assess",
      "--type",
      "open",
      "--context",
      "context:primary-signature",
      dmg,
    ])
  }
  run("hdiutil", ["verify", dmg])
  const mount = join(tmp, "mounted")
  run("hdiutil", [
    "attach",
    "-nobrowse",
    "-readonly",
    "-mountpoint",
    mount,
    dmg,
  ])
  try {
    run("codesign", ["--verify", "--deep", "--strict", join(mount, "Chop.app")])
    run("test", ["-s", join(mount, ".DS_Store")])
    run("test", ["-s", join(mount, ".background.tiff")])
    if ((await readlink(join(mount, "Applications"))) !== "/Applications")
      throw Error("The installer needs an Applications shortcut")
  } finally {
    run("hdiutil", ["detach", mount])
  }
  if (signedRelease) {
    const installerHash = createHash("sha256")
      .update(await readFile(dmg))
      .digest("hex")
    const bytes = await readFile(zip)
    const sha = createHash("sha256").update(bytes).digest("hex")
    await writeFile(
      join(out, "SHA256SUMS"),
      sha + "  " + asset + "\n" + installerHash + "  " + installer + "\n"
    )
    await writeFile(
      join(out, "releases.json"),
      JSON.stringify(manifest(version, sha, bytes.length), null, 2)
    )
  }
  console.log(app)
} finally {
  await rm(tmp, { recursive: true, force: true })
}
