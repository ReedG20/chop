import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { request } from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { PREVIEW_QUERY, PreviewServer, withLocalGsap, withRuntime } from "./previewServer"

describe("withRuntime", () => {
  it("adds the runtime once, before the head closes", () => {
    const html = "<html><head><title>x</title></head><body></body></html>"
    const out = withRuntime(html)
    expect(out).toMatch(/data-hyperframes-preview-runtime="1"[^>]*><\/script>\s*<\/head>/)
    expect(withRuntime(out)).toBe(out)
  })

  it("copes with pages that have no head", () => {
    expect(withRuntime("<body><p>hi</p></body>")).toMatch(/^<body>\n<script[^>]+preview-runtime/)
    expect(withRuntime("<p>hi</p>")).toMatch(/^<script[^>]+preview-runtime[^>]+><\/script>\n<p>hi<\/p>$/)
  })
})

describe("withLocalGsap", () => {
  it("serves GSAP from the app instead of the CDN", () => {
    const html = `<script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>`
    expect(withLocalGsap(html)).toBe(`<script src="/__chop/gsap/gsap.min.js"></script>`)
  })

  it("leaves scripts it doesn't have alone", () => {
    const unknown = `<script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/NotARealPlugin.min.js"></script>`
    expect(withLocalGsap(unknown)).toBe(unknown)
    const other = `<script src="https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js"></script>`
    expect(withLocalGsap(other)).toBe(other)
  })
})

describe("PreviewServer", () => {
  const dir = mkdtempSync(join(tmpdir(), "chop-preview-test-"))
  const outside = mkdtempSync(join(tmpdir(), "chop-preview-outside-"))
  const server = new PreviewServer()
  let base = ""

  function get(
    url: string,
    headers: Record<string, string> = {}
  ): Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: string }> {
    return new Promise((done, fail) => {
      // Not fetch: the Host header has to be settable, and the path sent as written.
      const target = new URL(url)
      const call = request(
        { host: target.hostname, port: target.port, path: url.slice(target.origin.length), headers },
        (response) => {
          const chunks: Buffer[] = []
          response.on("data", (chunk: Buffer) => chunks.push(chunk))
          response.on("end", () =>
            done({ status: response.statusCode ?? 0, headers: response.headers, body: Buffer.concat(chunks).toString() })
          )
        }
      )
      call.on("error", fail)
      call.end()
    })
  }

  beforeAll(async () => {
    writeFileSync(join(dir, "index.html"), "<html><head></head><body>comp</body></html>")
    mkdirSync(join(dir, "assets"))
    writeFileSync(join(dir, "assets", "clip.bin"), "0123456789")
    mkdirSync(join(dir, ".chop", "threads"), { recursive: true })
    mkdirSync(join(dir, ".chop", "cache"), { recursive: true })
    writeFileSync(join(dir, ".chop", "threads", "chat.json"), "{}")
    writeFileSync(join(dir, ".chop", "cache", "film.jpg"), "jpg")
    writeFileSync(join(outside, "secret.txt"), "secret")
    await server.start()
    base = server.mount(dir).baseUrl
  })

  afterAll(() => {
    server.stop()
    rmSync(dir, { recursive: true, force: true })
    rmSync(outside, { recursive: true, force: true })
  })

  it("serves the composition with the runtime only when asked as a preview", async () => {
    const preview = await get(`${base}index.html?${PREVIEW_QUERY}=1`)
    expect(preview.status).toBe(200)
    expect(preview.body).toContain("data-hyperframes-preview-runtime")
    expect(preview.headers["cache-control"]).toBe("no-store")
    const raw = await get(`${base}index.html`)
    expect(raw.body).toBe("<html><head></head><body>comp</body></html>")
  })

  it("serves the runtime and bundled GSAP", async () => {
    const origin = new URL(base).origin
    expect((await get(`${origin}/__chop/runtime.js`)).status).toBe(200)
    expect((await get(`${origin}/__chop/gsap/gsap.min.js`)).status).toBe(200)
    expect((await get(`${origin}/__chop/gsap/..%2Fpackage.json`)).status).toBe(404)
  })

  it("answers byte ranges, which video playback depends on", async () => {
    const part = await get(`${base}assets/clip.bin`, { Range: "bytes=2-5" })
    expect(part.status).toBe(206)
    expect(part.body).toBe("2345")
    expect(part.headers["content-range"]).toBe("bytes 2-5/10")
    const tail = await get(`${base}assets/clip.bin`, { Range: "bytes=-3" })
    expect(tail.body).toBe("789")
    const beyond = await get(`${base}assets/clip.bin`, { Range: "bytes=50-60" })
    expect(beyond.status).toBe(416)
  })

  it("keeps chats private but lets the media cache through", async () => {
    expect((await get(`${base}.chop/threads/chat.json`)).status).toBe(404)
    expect((await get(`${base}.chop/cache/film.jpg`)).status).toBe(200)
  })

  it("refuses to leave the project folder", async () => {
    const name = outside.split("/").pop()
    expect((await get(`${base}..%2F${name}%2Fsecret.txt`)).status).toBe(403)
    expect((await get(`${base}%2E%2E/%2E%2E/etc/hosts`)).status).not.toBe(200)
  })

  it("needs the project's own token", async () => {
    const origin = new URL(base).origin
    expect((await get(`${origin}/p/${"0".repeat(32)}/index.html`)).status).toBe(404)
    expect((await get(`${origin}/index.html`)).status).toBe(404)
  })

  it("refuses requests that arrive under another hostname", async () => {
    const rebound = await get(`${base}index.html`, { Host: "evil.example:80" })
    expect(rebound.status).toBe(403)
  })

  it("stops serving a project once it is closed", async () => {
    const mounted = server.mount(dir)
    expect((await get(`${mounted.baseUrl}index.html`)).status).toBe(200)
    server.unmount(mounted.token)
    expect((await get(`${mounted.baseUrl}index.html`)).status).toBe(404)
  })
})
