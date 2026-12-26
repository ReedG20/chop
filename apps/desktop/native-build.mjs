import { execFileSync } from "node:child_process"
import { Resvg } from "@resvg/resvg-js"
import {
  CommandIcon,
  Settings01Icon,
  AiBrain01Icon,
  LibraryBigIcon,
  HardDriveIcon,
  WrenchIcon,
  ArrowDown01Icon,
  Search01Icon,
  Cancel01Icon,
} from "@hugeicons/core-free-icons"
import {
  writeFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
} from "node:fs"
import { dirname, join } from "node:path"
import { tmpdir } from "node:os"
if (process.platform === "darwin") {
  // The SDK on the build machine may be newer than the Macs we support.
  const target =
    (process.arch === "arm64" ? "arm64" : "x86_64") + "-apple-macos14.0"
  const headers = join(dirname(process.execPath), "../include/node")
  if (!existsSync(join(headers, "node_api.h")))
    throw Error(
      "Install Node.js with its development headers to build the Mac controls."
    )
  const tmp = mkdtempSync(join(tmpdir(), "chop-native-"))
  const obj = join(tmp, "bridge.o")
  try {
    mkdirSync("dist", { recursive: true })
    // Bake the same Hugeicons as the renderer into AppKit template images.
    const icons = {
      General: Settings01Icon,
      Agents: AiBrain01Icon,
      Library: LibraryBigIcon,
      Storage: HardDriveIcon,
      Tools: WrenchIcon,
      Shortcuts: CommandIcon,
      disclosure: ArrowDown01Icon,
      search: Search01Icon,
      clearSearch: Cancel01Icon,
    }
    const source = Object.entries(icons).map(([name, shapes]) => {
      const body = shapes
        .map(
          ([tag, props]) =>
            "<" +
            tag +
            " " +
            Object.entries(props)
              .filter(([k]) => k !== "key")
              .map(
                ([key, value]) =>
                  key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()) +
                  '="' +
                  value +
                  '"'
              )
              .join(" ") +
            "/>"
        )
        .join("")
      const png = new Resvg(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="48" height="48" fill="none" stroke-linecap="round" stroke-linejoin="round">' +
          body +
          "</svg>"
      )
        .render()
        .asPng()
      return '"' + name + '":"' + png.toString("base64") + '"'
    })
    writeFileSync(
      join(tmp, "Icons.swift"),
      "let iconData = [" + source.join(",") + "]\n"
    )

    execFileSync(
      "xcrun",
      [
        "clang",
        "-target",
        target,
        "-c",
        "-I",
        headers,
        "native/bridge.c",
        "-o",
        obj,
      ],
      { stdio: "inherit" }
    )
    execFileSync(
      "xcrun",
      [
        "swiftc",
        "-target",
        target,
        "-emit-library",
        "native/MediaPopover.swift",
        "native/Glass.swift",
        "native/Search.swift",
        "native/Settings.swift",
        join(tmp, "Icons.swift"),
        obj,
        "-Xlinker",
        "-undefined",
        "-Xlinker",
        "dynamic_lookup",
        "-o",
        "dist/controls.node",
      ],
      { stdio: "inherit" }
    )
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}
