import { useState } from "react"

import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import type { PendingRequest, Question } from "@shared/types"

import { useApp } from "@/store/app"
import { useChat } from "@/store/chat"

import type { DoodleName } from "@/lib/ink/doodles"

import { Doodle } from "../ink"
import { permissionTitle, summarizeTool } from "./tools"
import { describe } from "./work"

function doodleFor(name: string, input: Record<string, unknown>, projectPath: string): DoodleName {
  return describe(
    { id: "", kind: "tool", toolUseId: "", name, input, status: "running", result: null },
    { projectPath, media: [] }
  ).doodle
}

function PermissionCard({ request }: { request: Extract<PendingRequest, { kind: "permission" }> }) {
  const respond = useChat((state) => state.respond)
  const projectPath = useApp((state) => state.project?.path ?? "")
  const summary = summarizeTool(request.toolName, request.input, projectPath)
  const code = summary.detail ?? (summary.code ? summary.target : null)
  return (
    <div className="flex flex-col gap-3 rounded-[22px] bg-muted p-4" data-testid="permission-request">
      <div className="flex items-start gap-3">
        {/* The same drawing the work will have in the chat once it is allowed. */}
        <Doodle name={doodleFor(request.toolName, request.input, projectPath)} size={24} className="mt-px" />
        <div className="min-w-0 flex-1">
          <div className="text-base font-semibold">{permissionTitle(request.toolName)}</div>
          {summary.target && !summary.code && (
            <div className="selectable mt-0.5 text-sm [overflow-wrap:anywhere] text-muted-foreground">
              {summary.target}
            </div>
          )}
        </div>
      </div>
      {code && (
        <pre className="selectable max-h-40 overflow-auto rounded-xl bg-card p-3 font-mono text-2xs leading-relaxed whitespace-pre-wrap">
          {code}
        </pre>
      )}
      {request.reason && <p className="selectable text-xs text-muted-foreground">{request.reason}</p>}
      <div className="flex items-center justify-between gap-1.5">
        <Button
          variant="ghost"
          className="-ml-2 hover:bg-foreground/[0.07]"
          data-testid="deny"
          onClick={() => respond(request.id, { kind: "permission", decision: "deny" })}
        >
          Don't allow
        </Button>
        <Button
          className="px-4"
          data-testid="allow"
          onClick={() => respond(request.id, { kind: "permission", decision: "allow" })}
        >
          Allow once
        </Button>
      </div>
      <button
        type="button"
        data-testid="allow-session"
        onClick={() => respond(request.id, { kind: "permission", decision: "allow-session" })}
        className="-mt-1 self-end rounded pr-1 text-xs text-muted-foreground underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:text-foreground focus-visible:underline"
      >
        Always allow this in this chat
      </button>
    </div>
  )
}

function QuestionBlock({
  question,
  chosen,
  other,
  onChoose,
  onOther,
}: {
  question: Question
  chosen: string[]
  other: string
  onChoose: (label: string) => void
  onOther: (text: string) => void
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="selectable mb-2.5 text-base font-semibold">{question.question}</legend>
      <div className="flex flex-col gap-1.5">
        {question.options.map((option) => {
          const selected = chosen.includes(option.label)
          return (
            <button
              key={option.label}
              type="button"
              role={question.multiSelect ? "checkbox" : "radio"}
              aria-checked={selected}
              onClick={() => onChoose(option.label)}
              className={cn(
                "flex items-start gap-3 rounded-2xl px-3.5 py-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                selected
                  ? "bg-primary text-primary-foreground"
                  : "bg-card hover:bg-[color-mix(in_oklch,var(--card),var(--foreground)_5%)]"
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "mt-[3px] flex size-4 shrink-0 items-center justify-center",
                  question.multiSelect ? "rounded-[5px]" : "rounded-full",
                  selected ? "bg-primary-foreground" : "bg-foreground/15"
                )}
              >
                {selected && <span className={cn("size-1.5 bg-primary", question.multiSelect ? "rounded-[1px]" : "rounded-full")} />}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium">{option.label}</span>
                {option.description && (
                  <span className={cn("block text-sm", selected ? "text-primary-foreground/70" : "text-muted-foreground")}>
                    {option.description}
                  </span>
                )}
              </span>
            </button>
          )
        })}
        <input
          value={other}
          placeholder="Something else"
          aria-label={`Another answer to: ${question.question}`}
          onChange={(event) => onOther(event.target.value)}
          className="selectable h-10 rounded-2xl bg-card px-3.5 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-foreground/20"
        />
      </div>
    </fieldset>
  )
}

function QuestionCard({ request }: { request: Extract<PendingRequest, { kind: "question" }> }) {
  const respond = useChat((state) => state.respond)
  const [chosen, setChosen] = useState<Record<number, string[]>>({})
  const [other, setOther] = useState<Record<number, string>>({})

  function answerFor(index: number): string {
    const typed = (other[index] ?? "").trim()
    return [...(chosen[index] ?? []), ...(typed ? [typed] : [])].join(", ")
  }
  const complete = request.questions.every((_, index) => answerFor(index).length > 0)

  return (
    <form
      className="flex max-h-[55vh] flex-col gap-4 overflow-y-auto rounded-[22px] bg-muted p-4"
      data-testid="question-request"
      onSubmit={(event) => {
        event.preventDefault()
        if (!complete) return
        const answers: Record<string, string> = {}
        request.questions.forEach((question, index) => {
          answers[question.question] = answerFor(index)
        })
        respond(request.id, { kind: "question", answers })
      }}
    >
      {request.questions.map((question, index) => (
        <QuestionBlock
          key={index}
          question={question}
          chosen={chosen[index] ?? []}
          other={other[index] ?? ""}
          onChoose={(label) =>
            setChosen((current) => {
              const now = current[index] ?? []
              const next = question.multiSelect
                ? now.includes(label)
                  ? now.filter((item) => item !== label)
                  : [...now, label]
                : now.includes(label)
                  ? []
                  : [label]
              return { ...current, [index]: next }
            })
          }
          onOther={(text) => {
            setOther((current) => ({ ...current, [index]: text }))
            // Typing an answer replaces a single choice rather than adding to it.
            if (!question.multiSelect && text.trim()) setChosen((current) => ({ ...current, [index]: [] }))
          }}
        />
      ))}
      <div className="flex justify-end gap-1.5">
        <Button type="button" variant="ghost" className="hover:bg-foreground/[0.07]" onClick={() => respond(request.id, { kind: "cancel" })}>
          Skip
        </Button>
        <Button type="submit" className="px-4" disabled={!complete}>
          Answer
        </Button>
      </div>
    </form>
  )
}

/** Whatever Chop is waiting on the user for. One at a time, oldest first. */
export function Requests({ requests }: { requests: PendingRequest[] }) {
  const request = requests[0]
  if (!request) return null
  return (
    <div className="flex flex-col gap-1.5">
      {request.kind === "permission" ? (
        <PermissionCard key={request.id} request={request} />
      ) : (
        <QuestionCard key={request.id} request={request} />
      )}
      {requests.length > 1 && (
        <p className="px-3 text-xs text-muted-foreground">
          {requests.length - 1} more {requests.length === 2 ? "request" : "requests"} after this one.
        </p>
      )}
    </div>
  )
}
