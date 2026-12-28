import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { Resvg } from "@resvg/resvg-js"

// The same enamel tile as package-mac.mjs. Windows and Linux don't reserve
// room for a shadow around the tile, so crop to its edge.
export async function appIcon(sizes) {
  const mark = await readFile(
    join(import.meta.dirname, "native/Chop.icon/Assets/Chop.svg"),
    "utf8"
  )
  return sizes.map((size) => {
    const width = size <= 32 ? 920 : 824
    const inset = (1024 - width) / 2
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="88 88 848 848">
      <defs>
        <linearGradient id="enamel" x2=".18" y2="1">
          <stop stop-color="#fff"/><stop offset="1" stop-color="#eeeef2"/>
        </linearGradient>
      </defs>
      <path fill="url(#enamel)" stroke="#dedee2" stroke-width="3"
        d="M386 100H638C736 100 785 100 834 126Q876 148 898 190C924 239 924 288 924 386V638C924 736 924 785 898 834Q876 876 834 898C785 924 736 924 638 924H386C288 924 239 924 190 898Q148 876 126 834C100 785 100 736 100 638V386C100 288 100 239 126 190Q148 148 190 126C239 100 288 100 386 100Z"/>
      <g transform="translate(${inset} ${inset}) scale(${width / 1024})">${mark}</g>
    </svg>`
    return { size, png: new Resvg(svg).render().asPng() }
  })
}

export function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)
  let offset = header.length
  images.forEach(({ size, png }, i) => {
    const entry = 6 + 16 * i
    // A zero stands for 256 pixels.
    header.writeUInt8(size % 256, entry)
    header.writeUInt8(size % 256, entry + 1)
    header.writeUInt16LE(1, entry + 4)
    header.writeUInt16LE(32, entry + 6)
    header.writeUInt32LE(png.length, entry + 8)
    header.writeUInt32LE(offset, entry + 12)
    offset += png.length
  })
  return Buffer.concat([header, ...images.map(({ png }) => png)])
}
