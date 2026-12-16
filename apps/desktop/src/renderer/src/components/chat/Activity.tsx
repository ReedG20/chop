import { memo, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react"
import { ArrowRight01Icon } from "@hugeicons/core-free-icons"

import { cn } from "@workspace/ui/lib/utils"

import type { ThreadItem, ThreadStatus } from "@shared/types"

import { useApp } from "@/store/app"

import { Doodle, Scribble, Scribbling, Trace } from "../ink"
import { Icon } from "../ui"
import {
  current,
  highlights,
  label,
  latestThought,
  seedFor,
  sentence,
  steps as stepsOf,
  type Step,
  type Surroundings,
  type Work,
} from "./work"
import { summarizeTool } from "./tools"

type Piece = Extract<ThreadItem, { kind: "tool" | "thinking" }>

/** What the project holds, for naming the things Chop works on. */
function useSurroundings(): Surroundings {
  const projectPath = useApp((state) => state.project?.path ?? "")
  const media = useApp((state) => state.project?.media)
  return useMemo(
    () => ({ projectPath, media: (media ?? []).map((file) => ({ name: file.name, kind: file.kind })) }),
    [projectPath, media]
  )
}

/** A step's words: what was done, then what to. */
function Words({ work, tense }: { work: Work; tense: "doing" | "done" }) {
  return <>{work.subject ? `${work[tense]} ${work.subject}` : work[tense]}</>
}

/** Everything one step ran and what came back, for someone who wants to see it. */
function detail(step: Step, projectPath: string): string {
  return step.items
    .map((item) => {
      if (item.kind === "thinking") return item.text.trim()
      const summary = summarizeTool(item.name, item.input, projectPath)
      const said = [summary.doing, summary.target].filter(Boolean).join(" ")
      const body = [summary.detail, item.result].filter(Boolean).join("\n\n")
      // A step made of several calls says which is which; one call needs no heading.
      return step.items.length > 1 ? [said, body].filter(Boolean).join("\n") : body || said
    })
    .filter(Boolean)
    .join("\n\n")
}

function StepRow({ step, live, projectPath }: { step: Step; live: boolean; projectPath: string }) {
  const [open, setOpen] = useState(false)
  const thought = step.work.kind === "think"
  const running = step.running && live
  const body = useMemo(() => (open ? detail(step, projectPath) : ""), [open, step, projectPath])
  // A thought that fits on its line has nothing more to show.
  const more = thought
    ? (step.items[0] as Extract<Piece, { kind: "thinking" }>).text.trim().length > step.work.done.length + 2
    : true
  return (
    <li data-step className="relative">
      <button
        disabled={!more}
        aria-expanded={more ? open : undefined}
        onClick={() => setOpen((value) => !value)}
        className="group flex w-full items-start gap-2.5 rounded-lg py-1 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        {/* The patch behind a doodle is the surface it sits on, so the line down the side stops at it. */}
        <span
          className={cn(
            "relative z-[1] flex h-[18px] w-5 shrink-0 items-center justify-center rounded-full bg-(--ground)",
            running ? "text-seal" : thought ? "text-muted-foreground/70" : "text-foreground/75"
          )}
        >
          {thought ? (
            running ? (
              <Scribbling size={18} seed={seedFor(step.id)} />
            ) : (
              <Scribble size={18} seed={seedFor(step.id)} />
            )
          ) : (
            <Doodle name={step.failed ? "cross" : step.work.doodle} size={18} live={running} seed={seedFor(step.id)} />
          )}
        </span>
        <span
          className={cn(
            "min-w-0 flex-1 leading-[18px]",
            thought ? "text-muted-foreground" : "text-foreground/85",
            !open && "truncate",
            more && "group-hover:text-foreground"
          )}
        >
          <Words work={step.work} tense={step.running ? "doing" : "done"} />
          {step.items.length > 1 && !thought && (
            <span className="tabular pl-1.5 text-xs text-muted-foreground">{step.items.length} times</span>
          )}
          {step.failed && <span className="pl-1.5 text-seal">didn't work</span>}
        </span>
        {more && (
          <Icon
            icon={ArrowRight01Icon}
            size={14}
            className={cn(
              "mt-0.5 shrink-0 text-muted-foreground opacity-0 transition-transform group-hover:opacity-100 group-focus-visible:opacity-100",
              open && "rotate-90 opacity-100"
            )}
          />
        )}
      </button>
      {open && body && (
        <pre
          className={cn(
            "selectable mt-1 mb-1.5 ml-[30px] max-h-56 overflow-auto rounded-xl bg-(--well) p-3 leading-relaxed whitespace-pre-wrap",
            thought ? "font-sans text-sm text-muted-foreground" : "font-mono text-2xs"
          )}
        >
          {body}
        </pre>
      )}
    </li>
  )
}

/** Every step of a block, joined down the side by a drawn line. */
function StepList({ steps, live, projectPath }: { steps: Step[]; live: boolean; projectPath: string }) {
  const list = useRef<HTMLOListElement>(null)
  const [reach, setReach] = useState(0)

  // The line runs from the first step's doodle to the last one's, however tall the rows between have grown.
  useLayoutEffect(() => {
    const node = list.current
    if (!node) return
    const measure = (): void => {
      const rows = node.querySelectorAll<HTMLElement>(":scope > [data-step]")
      const last = rows[rows.length - 1]
      setReach(last && rows.length > 1 ? last.offsetTop : 0)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [steps.length])

  return (
    <ol ref={list} className="relative mt-1.5 flex flex-col" data-testid="activity-steps">
      {reach > 0 && (
        <Trace
          height={reach}
          live={live}
          className="pointer-events-none absolute text-muted-foreground/70"
          style={{ left: 6, top: 15 }}
        />
      )}
      {steps.map((step) => (
        <StepRow key={step.id} step={step} live={live} projectPath={projectPath} />
      ))}
    </ol>
  )
}

function fallback(status: ThreadStatus, activity: string | null): string {
  return status === "stopping" ? "Stopping" : (activity ?? (status === "starting" ? "Starting" : "Working"))
}

/**
 * A stretch of Chop's work. While it is going on it is a card: a doodle of the
 * work in hand, boiling, with what Chop last said to itself and a mark for
 * each thing done so far. Afterwards it folds down to one line that says what
 * it came to. Either way, pressing it lists the steps, and each step opens on
 * the commands behind it.
 */
export const ActivityBlock = memo(
  function ActivityBlock({
    items,
    live = false,
    waiting = false,
    status = "idle",
    activity = null,
  }: {
    items: Piece[]
    /** Chop is at work and this is the latest thing in the thread. */
    live?: boolean
    /** Chop has stopped to ask something; nothing moves until it is answered. */
    waiting?: boolean
    status?: ThreadStatus
    activity?: string | null
  }) {
    const around = useSurroundings()
    const steps = useMemo(() => stepsOf(items, around), [items, around])
    const [open, setOpen] = useState(false)

    if (live) {
      const now = current(steps)
      const working = now && now.work.kind !== "think" ? now : null
      const thought = latestThought(items)
      const done = highlights(
        steps.filter((step) => !step.running),
        7
      )
      const moving = !waiting
      return (
        <div
          className="my-1 rounded-[20px] bg-muted px-3 py-2.5"
          style={{ "--ground": "var(--muted)", "--well": "color-mix(in oklch, var(--foreground) 7%, transparent)" } as CSSProperties}
          data-testid="activity"
          data-live
        >
          <button
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
            className="group flex w-full items-start gap-3 rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            <span className="flex size-10 shrink-0 items-center justify-center text-seal">
              {working ? (
                // Keyed, so each new piece of work is drawn on before it starts to boil.
                <Doodle key={working.id} name={working.work.doodle} size={34} live={moving} draw seed={seedFor(working.id)} />
              ) : moving ? (
                <Scribbling size={38} />
              ) : (
                <Scribble size={38} />
              )}
            </span>
            <span className="min-w-0 flex-1 pt-[9px]">
              <span
                className="block truncate text-sm leading-5 font-medium text-foreground"
                {...(moving ? { "data-testid": "working", role: "status" } : {})}
              >
                {status === "stopping" ? (
                  "Stopping"
                ) : working ? (
                  <Words work={working.work} tense="doing" />
                ) : now ? (
                  "Thinking"
                ) : (
                  fallback(status, activity)
                )}
              </span>
              {/* Opened up, the thought is there in the list. */}
              {thought && !open && (
                <span className="mt-0.5 line-clamp-2 block text-sm text-muted-foreground">{thought}</span>
              )}
            </span>
            <Icon
              icon={ArrowRight01Icon}
              size={14}
              className={cn(
                "mt-3 shrink-0 text-muted-foreground opacity-0 transition-transform group-hover:opacity-100 group-focus-visible:opacity-100",
                open && "rotate-90 opacity-100"
              )}
            />
          </button>
          {!open && done.length > 0 && (
            <div className="mt-1.5 flex items-center gap-2.5 pl-[52px] text-muted-foreground" aria-hidden data-testid="activity-trail">
              {done.map((step) => (
                <Doodle key={step.id} name={step.work.doodle} size={18} draw seed={seedFor(step.id)} />
              ))}
            </div>
          )}
          {open && (
            <div className="pl-1.5">
              <StepList steps={steps} live={moving} projectPath={around.projectPath} />
            </div>
          )}
        </div>
      )
    }

    const told = highlights(steps)
    const more = new Set(steps.filter((step) => step.work.kind !== "think").map((step) => label(step.work, "done"))).size - told.length
    return (
      <div
        style={{ "--ground": "var(--card)", "--well": "var(--muted)" } as CSSProperties}
        data-testid="activity"
      >
        <button
          disabled={steps.length === 0}
          aria-expanded={steps.length > 0 ? open : undefined}
          onClick={() => setOpen((value) => !value)}
          className="group flex max-w-full items-center gap-2.5 rounded-lg py-0.5 text-left text-sm text-muted-foreground outline-none enabled:hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <span className="flex shrink-0 items-center gap-1.5" aria-hidden>
            {told.length > 0 ? (
              told.map((step) => <Doodle key={step.id} name={step.work.doodle} size={18} seed={seedFor(step.id)} />)
            ) : (
              <Scribble size={18} seed={seedFor(steps[0]?.id ?? "")} />
            )}
          </span>
          <span className="min-w-0 truncate" data-testid="activity-summary">
            {sentence(steps)}
          </span>
          {more > 0 && <span className="tabular shrink-0 text-xs text-muted-foreground/80">+{more}</span>}
          <Icon
            icon={ArrowRight01Icon}
            size={14}
            className={cn(
              "shrink-0 opacity-0 transition-transform group-hover:opacity-100 group-focus-visible:opacity-100",
              open && "rotate-90 opacity-100"
            )}
          />
        </button>
        {open && <StepList steps={steps} live={false} projectPath={around.projectPath} />}
      </div>
    )
  },
  (before, after) =>
    before.live === after.live &&
    before.waiting === after.waiting &&
    before.status === after.status &&
    before.activity === after.activity &&
    before.items.length === after.items.length &&
    before.items.every((item, index) => item === after.items[index])
)

/** Chop at work with nothing yet to show for it: a pen going round while it thinks. */
export function Working({ status, activity }: { status: ThreadStatus; activity: string | null }) {
  return (
    <div className="flex items-center gap-2.5 py-1 text-sm text-muted-foreground" data-testid="working" role="status">
      <span className="flex size-8 shrink-0 items-center justify-center text-seal">
        <Scribbling size={30} />
      </span>
      {fallback(status, activity)}
    </div>
  )
}
