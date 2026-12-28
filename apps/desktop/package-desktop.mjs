// Build unsigned Windows or Linux installers. Nothing here publishes.
// See package-mac.mjs for the Mac app and its release channel.
import { execFileSync } from "node:child_process"
import {
  chmod,
  cp,
  mkdir,
  mkdtemp,
  open,
  readFile,
  readdir,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { basename, join, resolve } from "node:path"
import { packager } from "@electron/packager"
import { appIcon, ico } from "./app-icon.mjs"
import { packageMedia } from "./media-package.mjs"

const require = createRequire(import.meta.url)
const root = import.meta.dirname
const target = process.argv[2]
const windows = target === "win32"
if (!["win32", "linux"].includes(target)) throw Error("Pass win32 or linux")
if (process.platform !== target)
  throw Error(
    windows
      ? "Build the Windows installer on Windows."
      : "Build the Linux packages on Linux or inside WSL."
  )
if (process.arch !== "x64") throw Error("These packages target x64 only.")

const { build, Arch, Platform } = require("electron-builder")
const version =
  process.env.CHOP_RELEASE_VERSION || require("./package.json").version
if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error("Expected a stable version")
// These aren't official builds. Community stays off unless the builder
// brings a deployment of their own.
const chopCloud = process.env.CHOP_CONVEX_URL || undefined
if (chopCloud && new URL(chopCloud).protocol !== "https:")
  throw Error("CHOP_CONVEX_URL must be an https URL")

const appId = "app.chop.desktop"
const summary = "Video editor for Claude Code and Codex"
const executable = windows ? "Chop" : "chop"
const tmp = await mkdtemp(join(tmpdir(), "chop-build-"))
const out = resolve(root, "../../release")
const dir = join(tmp, "app")
const run = (cmd, args, options) =>
  execFileSync(cmd, args, { cwd: tmp, stdio: "inherit", ...options })
// Bun's global shim on Windows can't be started without a shell.
const parent = process.env.npm_execpath
const bun = /^bun(\.exe)?$/i.test(basename(parent ?? "")) ? parent : "bun"

async function stage() {
  const env = {
    ...process.env,
    NODE_ENV: "production",
    // An empty value still wins over an individual developer's .env.local.
    VITE_CONVEX_URL: chopCloud ?? "",
  }
  const node = (args) => run(process.execPath, args, { cwd: root, env })
  await mkdir(dir)
  node(["node_modules/typescript/bin/tsc", "-b"])
  node([
    "node_modules/vite/bin/vite.js",
    "build",
    "--emptyOutDir",
    "--outDir",
    join(dir, "dist"),
  ])
  for (const file of await readdir(root))
    if (file.endsWith(".cjs") || file === "style-name.mjs")
      await cp(join(root, file), join(dir, file))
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
      description: summary,
      author: "Unofficial build",
      license: "AGPL-3.0-only",
      homepage: "https://github.com/ReedG20/chop",
      main: "main.cjs",
      version,
      signedRelease: false,
      // Chromium uses this as the Wayland app ID and X11 window class.
      desktopName: "chop.desktop",
      chopCloud,
      dependencies,
    })
  )
  run(
    bun,
    ["install", "--production", "--ignore-scripts", "--linker", "hoisted"],
    { cwd: dir }
  )
  await packageMedia(dir, tmp, false)
}

// Someone may install into a folder that holds other files, including their
// video library. Remove what the installer added and nothing else.
async function uninstallScript(folder) {
  // A plain RMDir leaves a folder that still holds something.
  async function list(folder, target) {
    const entries = await readdir(folder, { withFileTypes: true })
    const lines = await Promise.all(
      entries.map(async (entry) => {
        // NSIS expands variables in strings.
        const path = target + "\\" + entry.name.replaceAll("$", "$$$$")
        if (!entry.isDirectory()) return [`Delete "${path}"`]
        // Thousands of files, deep inside the app's own folder.
        if (["node_modules", "media"].includes(entry.name))
          return [`RMDir /r "${path}"`]
        return [
          ...(await list(join(folder, entry.name), path)),
          `RMDir "${path}"`,
        ]
      })
    )
    return lines.flat()
  }
  const remove = await list(folder, "$INSTDIR")
  return `!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend
!macro customInstall
  ; electron-builder keeps a copy of the installer for its updater. Chop has none.
  Delete "$LOCALAPPDATA\\\${APP_INSTALLER_STORE_FILE}"
  RMDir "$LOCALAPPDATA\\\${APP_PACKAGE_NAME}-updater"
!macroend
!macro customRemoveFiles
  SetOutPath $TEMP
  ${remove.join("\n  ")}
  Delete "$INSTDIR\\\${UNINSTALL_FILENAME}"
  Delete "$INSTDIR\\uninstallerIcon.ico"
  RMDir "$INSTDIR"
!macroend
`
}

// Chromium needs a sandbox helper owned by root wherever unprivileged user
// namespaces are off. Ubuntu 23.10 and later allow them by AppArmor profile.
const afterInstall = `#!/bin/sh
chown root:root '/opt/Chop/chrome-sandbox'
chmod 4755 '/opt/Chop/chrome-sandbox'
profile='/opt/Chop/resources/apparmor-profile'
if command -v apparmor_parser >/dev/null 2>&1 && [ -d /etc/apparmor.d ] &&
  apparmor_parser --skip-kernel-load --skip-cache "$profile" >/dev/null 2>&1; then
  cp -f "$profile" /etc/apparmor.d/chop
  chmod 0644 /etc/apparmor.d/chop
  if [ -d /sys/kernel/security/apparmor ]; then
    apparmor_parser --replace --write-cache --skip-read-cache /etc/apparmor.d/chop || true
  fi
fi
true
`
const afterRemove = `#!/bin/sh
if [ -f /etc/apparmor.d/chop ]; then
  if [ -d /sys/kernel/security/apparmor ]; then
    apparmor_parser --remove /etc/apparmor.d/chop >/dev/null 2>&1 || true
  fi
  rm -f /etc/apparmor.d/chop
fi
true
`
const desktopEntry = {
  Name: "Chop",
  GenericName: "Video Editor",
  Keywords: "video;editor;clips;",
  StartupWMClass: "chop",
}

// electron-builder's launcher turns Chromium's sandbox off when user
// namespaces are blocked, and exposes its libraries to agents and media tools.
// Use its tools with a plain launcher instead.
async function buildAppImage(folder, images, file) {
  const builder = createRequire(require.resolve("electron-builder"))
  const { getAppImageTools } = builder("app-builder-lib/out/toolsets/linux.js")
  const { mksquashfs, runtime } = await getAppImageTools("1.0.3", Arch.x64)
  const appDir = join(tmp, "Chop.AppDir")
  await cp(folder, appDir, { recursive: true, verbatimSymlinks: true })
  await writeFile(
    join(appDir, "AppRun"),
    `#!/bin/sh
here=$(dirname "$(readlink -f "$0")")
if ! unshare -Ur true 2>/dev/null; then
  message="Chop needs unprivileged user namespaces for its sandbox, and this system blocks them for AppImages. Install the deb or pacman package instead."
  echo "$message" >&2
  zenity --error --text "$message" 2>/dev/null ||
    kdialog --error "$message" 2>/dev/null ||
    notify-send Chop "$message" 2>/dev/null
  exit 1
fi
exec "$here/chop" "$@"
`,
    { mode: 0o755 }
  )
  await writeFile(
    join(appDir, "chop.desktop"),
    "[Desktop Entry]\n" +
      Object.entries({
        ...desktopEntry,
        Comment: summary,
        Exec: "AppRun %U",
        Icon: "chop",
        Type: "Application",
        Terminal: "false",
        Categories: "AudioVideo;Video;AudioVideoEditing;",
        "X-AppImage-Version": version,
      })
        .map(([key, value]) => key + "=" + value + "\n")
        .join("")
  )
  for (const { size, png } of images) {
    const icons = join(appDir, `usr/share/icons/hicolor/${size}x${size}/apps`)
    await mkdir(icons, { recursive: true })
    await writeFile(join(icons, "chop.png"), png)
    if (size === 256) await writeFile(join(appDir, "chop.png"), png)
  }
  await symlink("chop.png", join(appDir, ".DirIcon"))
  await rm(file, { force: true })
  const head = await readFile(runtime)
  run(mksquashfs, [
    appDir,
    file,
    ...["-offset", String(head.length)],
    ...["-comp", "zstd"],
    ...["-all-root", "-noappend", "-no-progress", "-quiet", "-no-xattrs"],
  ])
  const image = await open(file, "r+")
  await image.write(head, 0, head.length, 0)
  await image.close()
  await chmod(file, 0o755)
}

try {
  await stage()
  const images = await appIcon(
    windows
      ? [16, 20, 24, 32, 40, 48, 64, 128, 256]
      : [16, 24, 32, 48, 64, 128, 256, 512]
  )
  let icon
  if (windows) {
    icon = join(tmp, "Chop.ico")
    await writeFile(icon, ico(images))
  } else {
    icon = join(tmp, "icons")
    await mkdir(icon)
    for (const { size, png } of images)
      await writeFile(join(icon, `${size}x${size}.png`), png)
  }
  const electronVersion = require("electron/package.json").version
  const [folder] = await packager({
    dir,
    out,
    platform: target,
    arch: "x64",
    electronVersion,
    overwrite: true,
    name: "Chop",
    executableName: executable,
    appVersion: version,
    ...(windows && {
      icon,
      win32metadata: {
        CompanyName: "Unofficial build",
        FileDescription: "Chop",
        InternalName: "Chop",
        OriginalFilename: "Chop.exe",
        ProductName: "Chop",
      },
    }),
    prune: false,
    asar: false,
  })
  // A shared Windows folder or a strict umask can leave odd permissions.
  if (!windows) run("chmod", ["-R", "u+rwX,go+rX,go-w", folder])

  const name = (ext) => `Chop-${version}-${windows ? "win" : "linux"}-x64${ext}`
  const files = windows
    ? [name("-setup.exe")]
    : [name(".deb"), name(".pkg.tar.zst"), name(".AppImage")]
  const config = {
    appId,
    productName: "Chop",
    electronVersion,
    npmRebuild: false,
    publish: null,
    directories: { output: out, buildResources: join(tmp, "resources") },
  }
  if (windows) {
    const include = join(tmp, "installer.nsh")
    await writeFile(include, await uninstallScript(folder))
    Object.assign(config, {
      win: {
        icon,
        executableName: executable,
        // The packaged executable already has its icon and version.
        signAndEditExecutable: false,
      },
      nsis: {
        artifactName: files[0],
        include,
        oneClick: false,
        perMachine: false,
        allowElevation: false,
        packElevateHelper: false,
        allowToChangeInstallationDirectory: true,
        createStartMenuShortcut: true,
        createDesktopShortcut: true,
        shortcutName: "Chop",
        uninstallDisplayName: "Chop",
        deleteAppDataOnUninstall: false,
        differentialPackage: false,
      },
    })
  } else {
    const install = join(tmp, "after-install.sh")
    const remove = join(tmp, "after-remove.sh")
    await writeFile(install, afterInstall)
    await writeFile(remove, afterRemove)
    const link = join(tmp, "chop")
    await symlink("/opt/Chop/chop", link)
    const scripts = {
      afterInstall: install,
      afterRemove: remove,
      maintainer: "Unofficial Chop build <unofficial@localhost>",
      vendor: "Unofficial build",
    }
    const command = link + "=/usr/bin/chop"
    // The media tools link against this system's C library.
    const glibc = execFileSync("getconf", ["GNU_LIBC_VERSION"], {
      encoding: "utf8",
    }).match(/\d+\.\d+/)[0]
    Object.assign(config, {
      linux: {
        icon,
        executableName: executable,
        syncDesktopName: true,
        category: "AudioVideo;Video;AudioVideoEditing",
        synopsis: summary,
        description:
          "Edit video by asking your own Claude Code or Codex CLI, or by hand in a timeline. Unofficial build.",
        desktop: { entry: desktopEntry },
      },
      deb: {
        ...scripts,
        artifactName: files[0],
        packageName: "chop",
        packageCategory: "video",
        depends: [
          `libc6 (>= ${glibc})`,
          "zlib1g",
          "libgtk-3-0t64 | libgtk-3-0",
          "libnss3",
          "libgbm1",
          "libasound2t64 | libasound2",
          "libcups2t64 | libcups2",
          "libatspi2.0-0t64 | libatspi2.0-0",
          "libxkbcommon0",
          "xdg-utils",
        ],
        recommends: ["libnotify4", "libsecret-1-0"],
        fpm: [command],
      },
      pacman: {
        ...scripts,
        artifactName: files[1],
        packageName: "chop",
        compression: "zstd",
        depends: [
          "gtk3",
          "nss",
          "alsa-lib",
          "at-spi2-core",
          "libcups",
          "libxkbcommon",
          "mesa",
          "zlib",
          "xdg-utils",
          "hicolor-icon-theme",
        ],
        fpm: [
          "--after-upgrade",
          install,
          // Pacman reads only one line, and the default spans two.
          "--description",
          summary + " (unofficial build)",
          command,
        ],
      },
    })
  }
  // The compressors default to a single core.
  process.env.XZ_DEFAULTS ||= "--threads=0"
  process.env.ZSTD_NBTHREADS ||= "0"
  const installers = () =>
    build({
      projectDir: dir,
      prepackaged: folder,
      publish: "never",
      targets: (windows ? Platform.WINDOWS : Platform.LINUX).createTarget(
        windows ? ["nsis"] : ["deb", "pacman"],
        Arch.x64
      ),
      config,
    })
  if (!windows) await buildAppImage(folder, images, join(out, files[2]))
  await installers()
  await rm(join(out, "builder-debug.yml"), { force: true })
  console.log(folder)
  for (const file of files) {
    const { size } = await stat(join(out, file))
    console.log(join(out, file), (size / 1e6).toFixed(1) + " MB")
  }
} finally {
  await rm(tmp, { recursive: true, force: true, maxRetries: 5 })
}
