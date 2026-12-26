import {
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react"
import { Cancel01Icon, Search01Icon } from "@hugeicons/core-free-icons"
import { Icon } from "./Icon"
import { useGlass } from "./useGlass"

export function SearchField({
  placeholder,
  value,
  onChange,
  autoFocus,
  command,
  label = placeholder,
  fieldRef,
  maxLength,
}: {
  placeholder: string
  value: string
  onChange: (value: string) => void
  autoFocus?: boolean
  command?: string
  label?: string
  fieldRef?: RefObject<HTMLDivElement | null>
  maxLength?: number
}) {
  const local = useRef<HTMLDivElement>(null)
  const field = fieldRef ?? local
  const [id] = useState(() => crypto.randomUUID())
  const [native, setNative] = useState(!!window.chop.glass)
  const revision = useRef(0)
  function search(query: string) {
    const row = field.current?.closest(".style-filters") ?? field.current
    row?.nextElementSibling?.scrollTo(0, 0)
    onChange(query)
  }
  useLayoutEffect(() => {
    if (autoFocus) field.current?.focus({ preventScroll: true })
  }, [field, autoFocus])
  const edit = useEffectEvent(search)
  useLayoutEffect(
    () =>
      window.chop.onSearch?.((key, change) => {
        if (key !== id) return
        revision.current = change.revision
        if (change.focus) field.current?.focus({ preventScroll: true })
        else edit(change.value)
      }),
    [field, id]
  )
  function sync(focus = false) {
    window.chop.updateSearch({ id, value, revision: revision.current, focus })
  }
  const update = useEffectEvent(sync)
  useLayoutEffect(() => {
    if (native) update()
  }, [native, value])
  useGlass(field, "field", {
    id,
    value,
    placeholder,
    label,
    maxLength,
    mounted: setNative,
    revision: () => revision.current,
  })
  return (
    <div
      className="search-field"
      ref={field}
      tabIndex={native ? 0 : -1}
      data-native-search={native || undefined}
      data-command={native ? command : undefined}
      onFocus={(e) => {
        if (e.currentTarget !== e.target) return
        if (native) sync(true)
        else e.currentTarget.querySelector("input")?.focus()
      }}
    >
      {!native && (
        <>
          <label>
            <Icon icon={Search01Icon} size={18} />
            <input
              type="search"
              autoFocus={autoFocus}
              aria-label={label}
              placeholder={placeholder}
              value={value}
              onChange={(e) => search(e.target.value)}
              data-command={command}
              maxLength={maxLength}
            />
          </label>
          {value && (
            <button
              type="button"
              aria-label="Clear query"
              onClick={() => {
                search("")
                field.current?.querySelector("input")?.focus()
              }}
            >
              <Icon icon={Cancel01Icon} size={14} strokeWidth={2} />
            </button>
          )}
        </>
      )}
    </div>
  )
}
