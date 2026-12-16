import { useState, type CSSProperties } from "react"

/** Which way a change rolls: 1 later or larger (up), -1 earlier or smaller (down), 0 not at all. */
export type Roll = -1 | 0 | 1

/** Between one changed column starting and the next, counted from the right. */
const STAGGER_MS = 18

const DIGIT = /\d/

/**
 * Text whose digits roll like an odometer when it changes, if `roll` says so
 * for that change: each digit that changed rolls the old one out and the new
 * one in, a hair after the column to its right. Everything else stays still.
 *
 * The element's text is always exactly `text`, mid-roll too: the outgoing digit
 * is drawn by a pseudo-element (see `styles/transport.css`). Set it in a
 * monospaced or tabular face so the width holds.
 */
export function RollingText({ text, roll, className }: { text: string; roll: Roll; className?: string }) {
  const [shown, setShown] = useState({ text, previous: text, roll: 0 as Roll, generation: 0 })
  if (shown.text !== text) {
    setShown({ text, previous: shown.text, roll, generation: shown.generation + 1 })
  }
  if (shown.roll === 0 || shown.text !== text) return <span className={className}>{text}</span>

  // Columns are lined up from the right, so 9:59.99 to 10:00.00 still matches digit to digit.
  const offset = text.length - shown.previous.length
  const chars = [...text]
  const before = chars.map((_, index) => shown.previous[index - offset] ?? "")
  const order: number[] = []
  let next = 0
  for (let index = chars.length - 1; index >= 0; index--) {
    order[index] = DIGIT.test(chars[index]!) && before[index] !== chars[index] ? next++ : -1
  }

  return (
    <span className={className}>
      {chars.map((char, index) =>
        order[index] === -1 ? (
          <span key={index}>{char}</span>
        ) : (
          <span
            // A new key for every change, so a roll interrupted by another starts again.
            key={`${shown.generation}:${index}`}
            className="roll-col"
            data-roll={shown.roll > 0 ? "up" : "down"}
            data-prev={DIGIT.test(before[index]!) ? before[index] : ""}
            style={{ "--roll-delay": `${order[index]! * STAGGER_MS}ms` } as CSSProperties}
          >
            <span>{char}</span>
          </span>
        )
      )}
    </span>
  )
}

/**
 * Which way a number last moved, for things that change only now and then (a
 * length, a percentage): every change rolls, up if it grew.
 */
export function useChangeRoll(value: number): Roll {
  const [seen, setSeen] = useState({ value, roll: 0 as Roll })
  if (!Object.is(seen.value, value)) {
    const roll: Roll = value > seen.value ? 1 : value < seen.value ? -1 : 0
    setSeen({ value, roll })
    return roll
  }
  return seen.roll
}
