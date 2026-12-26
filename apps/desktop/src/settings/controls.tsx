import { ArrowDown01Icon } from "@hugeicons/core-free-icons"
import type { ReactNode } from "react"
import { Icon } from "../Icon"

export function Section({
  title,
  footer,
  children,
}: {
  title?: string
  footer?: ReactNode
  children: ReactNode
}) {
  return (
    <section>
      {title && <h2>{title}</h2>}
      <div className="group">{children}</div>
      {footer && <div className="footer">{footer}</div>}
    </section>
  )
}

export function Value({ label, value }: { label: string; value: string }) {
  return (
    <div className="line">
      <span>{label}</span>
      <span className="value">{value}</span>
    </div>
  )
}

export function Select({
  label,
  value,
  onChange,
  children,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  children: ReactNode
}) {
  return (
    <label className="line">
      <span>{label}</span>
      <span className="select">
        <select value={value} onChange={(e) => onChange(e.target.value)}>
          {children}
        </select>
        <Icon icon={ArrowDown01Icon} size={13} strokeWidth={2} />
      </span>
    </label>
  )
}

export function Switch({
  label,
  checked,
  describe,
  onChange,
}: {
  label: string
  checked: boolean
  describe?: string
  onChange: (checked: boolean) => void
}) {
  return (
    <label className="switch">
      <span>{label}</span>
      <input
        type="checkbox"
        role="switch"
        aria-label={describe}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  )
}
