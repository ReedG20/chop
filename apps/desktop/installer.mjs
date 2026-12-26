import { execFileSync } from "node:child_process"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { ArrowRight02Icon } from "@hugeicons/core-free-icons"
import { Resvg } from "@resvg/resvg-js"
import sharp from "sharp"

const width = 640
const height = 416
const left = 192
const right = width - left
const y = 192

// Finder supplies both icons and their labels. Leave room below each drop
// target for localized names, the selection highlight and the alias badge.
export async function installerArt(dir) {
  const photo = join(import.meta.dirname, "art/meadow.webp")
  const scene = await sharp(photo)
    .resize(2 * width, 2 * height)
    .png()
    .toBuffer()
  const glass = await sharp(scene).blur(28).png().toBuffer()
  const arrow = ArrowRight02Icon.map(([, { d }]) => `<path d="${d}"/>`).join("")
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width * 2}" height="${height * 2}" viewBox="0 0 ${width} ${height}">
    <defs>
      <linearGradient id="light" x2="0" y2="1">
        <stop stop-color="#fff" stop-opacity=".5"/>
        <stop offset=".6" stop-color="#fff" stop-opacity="0"/>
      </linearGradient>
      <rect id="panel" x="90" y="113" width="460" height="182" rx="39"/>
      <clipPath id="clip"><use xlink:href="#panel"/></clipPath>
    </defs>
    <image width="640" height="416" xlink:href="data:image/png;base64,${scene.toString("base64")}"/>
    <rect width="640" height="416" fill="url(#light)"/>
    <image width="640" height="416" clip-path="url(#clip)" xlink:href="data:image/png;base64,${glass.toString("base64")}"/>
    <use xlink:href="#panel" fill="#fff" fill-opacity=".62" stroke="#fff" stroke-opacity=".9"/>
    <g transform="translate(284 ${y - 36}) scale(3)" fill="none" stroke="#375269" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">${arrow}</g>
    <g font-family="Helvetica Neue" text-anchor="middle" fill="#142f46">
      <text x="320" y="55" font-size="30" font-weight="700" letter-spacing="-1">Install Chop</text>
      <text x="320" y="82" font-size="15" font-weight="500">Drag Chop to Applications, then open it from there.</text>
    </g>
  </svg>`
  const png = new Resvg(svg).render().asPng()
  await writeFile(join(dir, "Install@2x.png"), png)
  const background = join(dir, "Install.png")
  await sharp(png).resize(width, height).toFile(background)
  return background
}

export async function buildInstaller(app, dir, dmg) {
  const spec = {
    title: "Chop",
    icon: join(dir, "Chop.icns"),
    background: await installerArt(dir),
    "icon-size": 108,
    window: { position: { x: 240, y: 160 }, size: { width, height } },
    contents: [
      { x: left, y, path: app },
      { x: right, y, type: "link", path: "/Applications" },
    ],
  }
  const settings = join(dir, "installer.json")
  await writeFile(settings, JSON.stringify(spec))
  // Write Finder metadata directly. No Apple Events or visible Finder windows.
  execFileSync(
    "uvx",
    ["--from", "dmgbuild==1.6.7", "dmgbuild", "-s", settings, "Chop", dmg],
    { stdio: "inherit" }
  )
}
