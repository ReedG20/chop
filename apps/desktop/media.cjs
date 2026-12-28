const { createReadStream } = require("node:fs")
const { open, stat } = require("node:fs/promises")
const { extname } = require("node:path")
const { Readable } = require("node:stream")
const { windows } = require("./platform.cjs")
const types = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  mkv: "video/x-matroska",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  aac: "audio/aac",
  flac: "audio/flac",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  opus: "audio/ogg",
}
function mediaType(path) {
  const ext = extname(path).slice(1).toLowerCase()
  return Object.hasOwn(types, ext) ? types[ext] : undefined
}
// A paused player leaves its response half read. Windows can't move or trash a
// folder while a file inside it is open, so only hold the file during a read.
function readParts(path, start, end) {
  return new ReadableStream({
    async pull(controller) {
      const file = await open(path)
      try {
        const part = Buffer.allocUnsafe(Math.min(end - start + 1, 512 * 1024))
        const { bytesRead } = await file.read(part, 0, part.length, start)
        if (!bytesRead) throw Error("This file changed while it was playing.")
        start += bytesRead
        controller.enqueue(new Uint8Array(part.subarray(0, bytesRead)))
      } finally {
        await file.close()
      }
      if (start > end) controller.close()
    },
  })
}
// Chromium seeks by requesting byte ranges. A full file response to every
// request makes larger sources behave like a non-seekable live stream.
async function streamMedia(path, request) {
  const file = await stat(path)
  if (!file.isFile()) return new Response(null, { status: 404 })
  const size = file.size
  const headers = new Headers({
    "Content-Type": mediaType(path),
    "Accept-Ranges": "bytes",
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "no-store",
  })
  let start = 0,
    end = size - 1
  const range = request.headers.get("range")
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(range)
    if (match) {
      start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
      if (match[1] && match[2]) end = Math.min(end, Number(match[2]))
    }
    if (!match || start > end) {
      headers.set("Content-Range", "bytes */" + size)
      return new Response(null, { headers, status: 416 })
    }
    headers.set("Content-Range", `bytes ${start}-${end}/${size}`)
  }
  headers.set("Content-Length", String(end - start + 1))
  const body =
    request.method === "HEAD" || !size
      ? null
      : windows
        ? readParts(path, start, end)
        : Readable.toWeb(createReadStream(path, { start, end }), {
            strategy: { highWaterMark: 2 },
          })
  return new Response(body, { headers, status: range ? 206 : 200 })
}
module.exports = { mediaType, streamMedia }
