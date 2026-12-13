import { useEffect, useState } from "react"

/** True while `active`, and for `ms` after it stops, so what is leaving can be seen to leave. */
export function useLinger(active: boolean, ms: number): boolean {
  const [seen, setSeen] = useState(active)
  const [lingering, setLingering] = useState(false)
  if (seen !== active) {
    setSeen(active)
    setLingering(!active)
  }
  useEffect(() => {
    if (!lingering) return
    const timer = window.setTimeout(() => setLingering(false), ms)
    return () => window.clearTimeout(timer)
  }, [lingering, ms])
  return active || lingering
}
