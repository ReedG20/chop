import { randomBytes } from "node:crypto"
import { createReadStream, existsSync } from "node:fs"
import { readFile, stat } from "node:fs/promises"
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http"
import { createRequire } from "node:module"
import type { AddressInfo } from "node:net"
import { dirname, extname, join, resolve, sep } from "node:path"

// Not named `require`: the bundler declares its own for ESM output.
const nodeRequire = createRequire(import.meta.url)

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".vtt": "text/vtt; charset=utf-8",
  ".srt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".mkv": "video/x-matroska",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  ".ogg": "audio/ogg",
  ".flac": "audio/flac",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".wasm": "application/wasm",
}

const RUNTIME_PATH = "/__chop/runtime.js"
const RUNTIME_TAG = `<script data-hyperframes-preview-runtime="1" src="${RUNTIME_PATH}"></script>`

/** Marks the request for the composition the player shows, which gets the runtime. */
export const PREVIEW_QUERY = "chop-preview"

function runtimeFile(): string {
  const manifest = nodeRequire.resolve("@hyperframes/core/package.json")
  return join(dirname(manifest), "dist", "hyperframe.runtime.iife.js").replace(
    "app.asar",
    "app.asar.unpacked"
  )
}

const GSAP_PATH = "/__chop/gsap/"
/** GSAP as HyperFrames compositions load it: any version, the core or a plugin, from jsDelivr. */
const GSAP_CDN = /https:\/\/cdn\.jsdelivr\.net\/npm\/gsap@[^/"'\s]+\/dist\/([A-Za-z0-9]+(?:\.min)?\.js)/g

function gsapFile(name: string): string | null {
  if (!/^[A-Za-z0-9]+(?:\.min)?\.js$/.test(name)) return null
  const manifest = nodeRequire.resolve("gsap/package.json")
  const file = join(dirname(manifest), "dist", name).replace("app.asar", "app.asar.unpacked")
  return existsSync(file) ? file : null
}

/**
 * Points GSAP's CDN scripts at the copy that ships with Chop, so the preview
 * works with no network. The file on disk keeps the CDN address, which is
 * what HyperFrames writes and what its renderer expects.
 */
export function withLocalGsap(html: string): string {
  return html.replace(GSAP_CDN, (url: string, name: string) => (gsapFile(name) ? `${GSAP_PATH}${name}` : url))
}

/** Adds the HyperFrames runtime so the composition can be seeked and played. */
export function withRuntime(html: string): string {
  if (html.includes("data-hyperframes-preview-runtime")) return html
  const head = /<\/head\s*>/i.exec(html)
  if (head) return html.slice(0, head.index) + RUNTIME_TAG + "\n" + html.slice(head.index)
  const body = /<body[^>]*>/i.exec(html)
  if (body) {
    const at = body.index + body[0].length
    return html.slice(0, at) + "\n" + RUNTIME_TAG + html.slice(at)
  }
  return RUNTIME_TAG + "\n" + html
}

/**
 * Serves open project folders to the preview over loopback HTTP.
 *
 * A composition is a web page that plays video, so it needs a real origin
 * with byte-range support; it also runs code the agent wrote, so that origin
 * is deliberately not the app's own. Each project is mounted under a random
 * token, which is the only thing that grants access to it.
 */
export class PreviewServer {
  private server: Server | null = null
  private port = 0
  private readonly mounts = new Map<string, string>()

  async start(): Promise<void> {
    if (this.server) return
    const server = createServer((request, response) => {
      this.handle(request, response).catch(() => {
        if (!response.headersSent) response.writeHead(500)
        response.end()
      })
    })
    await new Promise<void>((done, fail) => {
      server.once("error", fail)
      server.listen(0, "127.0.0.1", () => done())
    })
    this.port = (server.address() as AddressInfo).port
    this.server = server
  }

  stop(): void {
    this.server?.close()
    this.server?.closeAllConnections()
    this.server = null
  }

  /** Makes a folder reachable and returns the URL it is served from. */
  mount(dir: string): { token: string; baseUrl: string } {
    const token = randomBytes(16).toString("hex")
    this.mounts.set(token, resolve(dir))
    return { token, baseUrl: `http://127.0.0.1:${this.port}/p/${token}/` }
  }

  unmount(token: string): void {
    this.mounts.delete(token)
  }

  private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    // Refuses requests that reached loopback through another hostname, which
    // is how a web page would try to read local files via DNS rebinding.
    const host = request.headers.host ?? ""
    if (host !== `127.0.0.1:${this.port}` && host !== `localhost:${this.port}`) {
      response.writeHead(403).end()
      return
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD" }).end()
      return
    }
    const url = new URL(request.url ?? "/", `http://127.0.0.1:${this.port}`)
    if (url.pathname === RUNTIME_PATH) {
      await this.sendFile(request, response, runtimeFile(), true)
      return
    }
    if (url.pathname.startsWith(GSAP_PATH)) {
      const file = gsapFile(url.pathname.slice(GSAP_PATH.length))
      if (file) await this.sendFile(request, response, file, true)
      else response.writeHead(404).end()
      return
    }
    const match = /^\/p\/([0-9a-f]{32})\/(.*)$/.exec(url.pathname)
    const root = match ? this.mounts.get(match[1]!) : undefined
    if (!match || !root) {
      response.writeHead(404).end()
      return
    }
    let relative: string
    try {
      relative = decodeURIComponent(match[2]!)
    } catch {
      response.writeHead(400).end()
      return
    }
    const target = resolve(root, relative || "index.html")
    if (target !== root && !target.startsWith(root + sep)) {
      response.writeHead(403).end()
      return
    }
    // Chat transcripts and other private state live under .chop; only the
    // media cache in there is meant to be fetched.
    const inside = target.slice(root.length + 1).split(sep)
    const hidden = inside.some((part) => part.startsWith("."))
    const cache = inside[0] === ".chop" && inside[1] === "cache"
    if (hidden && !cache) {
      response.writeHead(404).end()
      return
    }

    const type = MIME[extname(target).toLowerCase()]
    if (type?.startsWith("text/html") && url.searchParams.has(PREVIEW_QUERY)) {
      let html: string
      try {
        html = await readFile(target, "utf8")
      } catch {
        response.writeHead(404).end()
        return
      }
      const body = Buffer.from(withRuntime(withLocalGsap(html)), "utf8")
      response.writeHead(200, {
        "Content-Type": type,
        "Content-Length": body.byteLength,
        "Cache-Control": "no-store",
      })
      response.end(request.method === "HEAD" ? undefined : body)
      return
    }
    await this.sendFile(request, response, target, false)
  }

  private async sendFile(
    request: IncomingMessage,
    response: ServerResponse,
    path: string,
    immutable: boolean
  ): Promise<void> {
    let size: number
    let modified: Date
    try {
      const info = await stat(path)
      if (!info.isFile()) throw new Error("not a file")
      size = info.size
      modified = info.mtime
    } catch {
      response.writeHead(404).end()
      return
    }
    const headers: Record<string, string | number> = {
      "Content-Type": MIME[extname(path).toLowerCase()] ?? "application/octet-stream",
      "Accept-Ranges": "bytes",
      "Last-Modified": modified.toUTCString(),
      // Files change under the player as the agent works, so nothing may be
      // served stale; the runtime is the one file that never changes.
      "Cache-Control": immutable ? "max-age=3600" : "no-cache",
      "Access-Control-Allow-Origin": "*",
    }

    const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? "")
    if (range && (range[1] || range[2])) {
      let start: number
      let end: number
      if (range[1] === "") {
        // A suffix range: the last N bytes.
        start = Math.max(0, size - Number(range[2]))
        end = size - 1
      } else {
        start = Number(range[1])
        end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1
      }
      if (start >= size || start > end) {
        response.writeHead(416, { "Content-Range": `bytes */${size}` }).end()
        return
      }
      response.writeHead(206, {
        ...headers,
        "Content-Range": `bytes ${start}-${end}/${size}`,
        "Content-Length": end - start + 1,
      })
      if (request.method === "HEAD") {
        response.end()
        return
      }
      this.pipe(createReadStream(path, { start, end }), response)
      return
    }

    response.writeHead(200, { ...headers, "Content-Length": size })
    if (request.method === "HEAD" || size === 0) {
      response.end()
      return
    }
    this.pipe(createReadStream(path), response)
  }

  private pipe(stream: ReturnType<typeof createReadStream>, response: ServerResponse): void {
    stream.on("error", () => response.destroy())
    response.on("close", () => stream.destroy())
    stream.pipe(response)
  }
}
