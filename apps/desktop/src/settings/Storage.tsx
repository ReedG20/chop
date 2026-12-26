import { useEffect, useState } from "react"
import type { DownloadItem } from "../library"
import { device, platform, trash } from "../platform"
import { Section, Select, Switch, Value } from "./controls"
import { send, type Preferences } from "./preferences"

// Match the sizes the file manager shows. Windows counts in 1024s.
const step = platform === "win32" ? 1024 : 1000
function bytes(n: number) {
  if (!n) return "0 bytes"
  let unit = 0
  let size = n / step
  while (size >= step && unit < 3) {
    size /= step
    unit++
  }
  const number = Math.max(size, unit ? 0 : 1).toLocaleString("en", {
    maximumFractionDigits: Math.min(unit, 2),
  })
  return number + " " + ["KB", "MB", "GB", "TB"][unit]
}
const total = (items: DownloadItem[]) =>
  bytes(items.reduce((sum, item) => sum + item.size, 0))
function host(url: string) {
  try {
    return new URL(url).host || "Open link"
  } catch {
    return "Open link"
  }
}

function Row({ item, pending }: { item: DownloadItem; pending: string }) {
  return (
    <div className="line download">
      <div className="about">
        <span className="name" title={item.name}>
          {item.name}
        </span>
        <small>
          <button
            className="link"
            title={item.url}
            onClick={() => send("storage.open", item.id)}
          >
            {host(item.url)}
          </button>
          {item.present && <span>{bytes(item.size)}</span>}
          {item.inUse && <span>In use</span>}
        </small>
      </div>
      {item.present ? (
        <Switch
          label="Keep offline"
          describe={"Keep " + item.name + " offline"}
          checked={item.keep}
          onChange={(keep) =>
            send(keep ? "storage.keep" : "storage.release", item.id)
          }
        />
      ) : pending === item.id ? (
        <>
          <i className="spinner" role="status" aria-label="Downloading" />
          <button onClick={() => send("storage.cancel", item.id)}>
            Cancel
          </button>
        </>
      ) : (
        <>
          {!item.inUse && (
            <button
              title="Remove this link from download history"
              onClick={() => send("storage.forget", item.id)}
            >
              Forget
            </button>
          )}
          <button
            disabled={!!pending}
            onClick={() => send("storage.download", item.id)}
          >
            Download again
          </button>
        </>
      )}
    </div>
  )
}

function Unused({ items, busy }: { items: DownloadItem[]; busy: boolean }) {
  const [confirming, setConfirming] = useState<boolean>()
  const cancel = () => setConfirming(false)
  return (
    <div
      className="line"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !confirming) return
        e.preventDefault()
        cancel()
      }}
    >
      <span>{total(items)} unused</span>
      {confirming ? (
        <span className="actions">
          <button autoFocus onClick={cancel}>
            Cancel
          </button>
          <button
            className="danger"
            onClick={() => {
              setConfirming(false)
              send("storage.clear", items.map((item) => item.id).join(","))
            }}
          >
            Move to {trash}
          </button>
        </span>
      ) : (
        <button
          // Take focus back after cancelling, but not when the page opens.
          autoFocus={confirming === false}
          disabled={!items.length || busy}
          onClick={() => setConfirming(true)}
        >
          Clear unused downloads…
        </button>
      )}
    </div>
  )
}

export function Storage({ state }: { state: Preferences }) {
  const { days, items, message, pending } = state.storage
  const local = items.filter((item) => item.present)
  const cleared = items.filter((item) => !item.present)
  const unused = local.filter((item) => !item.keep && !item.inUse)
  useEffect(() => send("storage.refresh"), [])
  return (
    <>
      <Section
        title="Downloads"
        footer={
          <>
            <p>
              Cleanup skips drafts and files kept offline. Project media, saved
              styles and originals stay in place. Shared files may free less
              space than shown.
            </p>
            <p className="message" role="status">
              {message}
            </p>
          </>
        }
      >
        <Select
          label={"Move unused downloads to " + trash}
          value={days}
          onChange={(value) => send("storage.days", value)}
        >
          <option value="7">After 7 days</option>
          <option value="30">After 30 days</option>
          <option value="90">After 90 days</option>
          <option value="0">Never</option>
        </Select>
        <Value label="Downloaded files" value={total(local)} />
        {/* A different set of files needs a new confirmation. */}
        <Unused
          key={unused.map((item) => item.id).join()}
          items={unused}
          busy={!!pending}
        />
      </Section>
      <Section title="In this library">
        {!local.length && (
          <div className="line quiet">No downloaded files in this library.</div>
        )}
        {local.map((item) => (
          <Row key={item.id} item={item} pending={pending} />
        ))}
      </Section>
      {cleared.length > 0 && (
        <Section
          title="Previous downloads"
          footer={
            <p>
              Links are saved on this {device}. A download may become
              unavailable if the original is removed.
            </p>
          }
        >
          {cleared.map((item) => (
            <Row key={item.id} item={item} pending={pending} />
          ))}
        </Section>
      )}
    </>
  )
}
