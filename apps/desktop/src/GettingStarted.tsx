import { useEffect, useId, useState } from "react"
import {
  ArrowLeft01Icon,
  ArrowRight02Icon,
  ArrowUpRight01Icon,
  ChatGptIcon,
  ClaudeIcon,
  Copy01Icon,
  RefreshIcon,
  Tick02Icon,
  Film01Icon,
} from "@hugeicons/core-free-icons"
import appIcon from "../art/chop.png"
import { Icon } from "./Icon"
import { WorkspacePage } from "./WorkspacePage"
import type { Provider } from "./library"
import "./getting-started.css"

const antigravityPath =
  "M89.6992 93.695C94.3659 97.195 101.366 94.8617 94.9492 88.445C75.6992 69.7783 79.7825 18.445 55.8659 18.445C31.9492 18.445 36.0325 69.7783 16.7825 88.445C9.78251 95.445 17.3658 97.195 22.0325 93.695C40.1159 81.445 38.9492 59.8617 55.8659 59.8617C72.7825 59.8617 71.6159 81.445 89.6992 93.695Z"

function AntigravityMark({ size }: { size: number }) {
  const id = useId()
  const maskId = id + "-m"
  const f = (n: number) => id + "-f" + n
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="8 11 96 96"
      fill="none"
    >
      <path d={antigravityPath} fill="#3186FF" />
      <mask
        id={maskId}
        style={{ maskType: "alpha" }}
        maskUnits="userSpaceOnUse"
        x="13"
        y="18"
        width="85"
        height="78"
      >
        <path d={antigravityPath} fill="white" />
      </mask>
      <g mask={`url(#${maskId})`}>
        <g filter={`url(#${f(0)})`}>
          <ellipse
            cx="22.7873"
            cy="26.8098"
            rx="22.7873"
            ry="26.8098"
            transform="matrix(-0.112784 0.99362 -0.99362 -0.112781 66.2473 -15.5344)"
            fill="#FFE432"
          />
        </g>
        <g filter={`url(#${f(1)})`}>
          <ellipse
            cx="96.491"
            cy="35.1231"
            rx="29.5007"
            ry="30.1492"
            transform="rotate(76.9243 96.491 35.1231)"
            fill="#FC413D"
          />
        </g>
        <g filter={`url(#${f(2)})`}>
          <ellipse
            cx="9.02988"
            cy="41.6647"
            rx="30.832"
            ry="39.9417"
            transform="rotate(74.1257 9.02988 41.6647)"
            fill="#00B95C"
          />
        </g>
        <g filter={`url(#${f(3)})`}>
          <ellipse
            cx="11.2212"
            cy="42.8915"
            rx="30.22"
            ry="33.2695"
            transform="rotate(45.6065 11.2212 42.8915)"
            fill="#00B95C"
          />
        </g>
        <g filter={`url(#${f(4)})`}>
          <ellipse
            cx="75.7546"
            cy="104.822"
            rx="29.0177"
            ry="27.943"
            transform="rotate(76.9243 75.7546 104.822)"
            fill="#3186FF"
          />
        </g>
        <g filter={`url(#${f(5)})`}>
          <ellipse
            cx="33.5661"
            cy="35.4043"
            rx="33.5661"
            ry="35.4043"
            transform="matrix(-0.409539 0.912293 -0.912294 -0.409537 101.25 -15.1674)"
            fill="#FBBC04"
          />
        </g>
        <g filter={`url(#${f(6)})`}>
          <path
            d="M2.56802 149.695C-15.8116 142.48 15.5987 83.1163 23.4093 63.2203C31.22 43.3244 52.4514 33.0447 70.831 40.26C89.2107 47.4753 110.996 87.2162 103.185 107.112C95.3742 127.008 20.9477 156.91 2.56802 149.695Z"
            fill="#3186FF"
          />
        </g>
        <g filter={`url(#${f(7)})`}>
          <path
            d="M113.934 75.8079C109.013 81.5509 96.1724 78.6224 85.253 69.2667C74.3335 59.911 69.4704 47.6711 74.391 41.928C79.3116 36.185 92.1525 39.1136 103.072 48.4692C113.991 57.8249 118.855 70.0648 113.934 75.8079Z"
            fill="#749BFF"
          />
        </g>
        <g filter={`url(#${f(8)})`}>
          <ellipse
            cx="92.611"
            cy="23.7962"
            rx="44.2411"
            ry="27.5016"
            transform="rotate(34.0763 92.611 23.7962)"
            fill="#FC413D"
          />
        </g>
        <g filter={`url(#${f(9)})`}>
          <ellipse
            cx="23.4949"
            cy="29.5887"
            rx="23.7071"
            ry="13.7869"
            transform="rotate(112.516 23.4949 29.5887)"
            fill="#FFEE48"
          />
        </g>
      </g>
      <defs>
        <filter
          id={f(0)}
          x="2.49348"
          y="-26.5423"
          width="69.0899"
          height="61.2525"
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feGaussianBlur stdDeviation="3.89034" />
        </filter>
        <filter
          id={f(1)}
          x="28.7524"
          y="-32.0333"
          width="135.477"
          height="134.313"
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feGaussianBlur stdDeviation="18.8078" />
        </filter>
        <filter
          id={f(2)}
          x="-62.2884"
          y="-21.9253"
          width="142.637"
          height="127.18"
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feGaussianBlur stdDeviation="15.9884" />
        </filter>
        <filter
          id={f(3)}
          x="-52.5697"
          y="-20.8346"
          width="127.582"
          height="127.452"
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feGaussianBlur stdDeviation="15.9884" />
        </filter>
        <filter
          id={f(4)}
          x="17.3619"
          y="45.4646"
          width="116.786"
          height="118.715"
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feGaussianBlur stdDeviation="15.1937" />
        </filter>
        <filter
          id={f(5)}
          x="-7.44765"
          y="-60.4737"
          width="125.303"
          height="122.858"
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feGaussianBlur stdDeviation="13.7698" />
        </filter>
        <filter
          id={f(6)}
          x="-27.7086"
          y="13.3597"
          width="157.119"
          height="162.029"
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feGaussianBlur stdDeviation="12.297" />
        </filter>
        <filter
          id={f(7)}
          x="50.4638"
          y="16.981"
          width="87.3973"
          height="83.7738"
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feGaussianBlur stdDeviation="11.0036" />
        </filter>
        <filter
          id={f(8)}
          x="34.2604"
          y="-28.457"
          width="116.701"
          height="104.506"
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feGaussianBlur stdDeviation="9.29385" />
        </filter>
        <filter
          id={f(9)}
          x="-15.1522"
          y="-15.9493"
          width="77.2941"
          height="91.076"
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feGaussianBlur stdDeviation="11.5027" />
        </filter>
      </defs>
    </svg>
  )
}

const agents: {
  id: Provider
  name: string
  icon?: typeof ChatGptIcon
}[] = [
  { id: "codex", name: "Codex", icon: ChatGptIcon },
  { id: "claude", name: "Claude Code", icon: ClaudeIcon },
  { id: "agy", name: "Antigravity" },
]
const guides: Record<Provider, string> = {
  codex: "https://developers.openai.com/codex/cli/",
  claude: "https://code.claude.com/docs/en/quickstart",
  agy: "https://antigravity.google/docs/getting-started?tab=cli",
}
const login: Record<Provider, string> = {
  codex: "codex login",
  claude: "claude auth login",
  agy: "agy login",
}
const install: Record<Provider, string> = {
  codex: "curl -fsSL https://chatgpt.com/codex/install.sh | sh",
  claude: "curl -fsSL https://claude.ai/install.sh | bash",
  agy: "curl -fsSL https://antigravity.google/cli/install.sh | bash",
}

type Setup = {
  sample: () => Promise<void>
  tools: Record<string, boolean>
  refresh: () => Promise<void>
  agent: string
  choose: (agent: Provider) => void
  useDefault: boolean
  locked: boolean
  hasComposer: boolean
}
export type GuidePage = "welcome" | "setup"

function GuideLink({ href, children }: { href: string; children: string }) {
  return (
    <button className="guide-link" onClick={() => window.chop.openLink(href)}>
      {children}
      <Icon icon={ArrowUpRight01Icon} size={13} />
    </button>
  )
}

function TerminalHint({ installed }: { installed: boolean }) {
  const [failed, setFailed] = useState(false)
  return (
    <p className="terminal-hint">
      {installed ? "Sign in" : "Install the agent"} by running this command in{" "}
      <button
        className="guide-link"
        onClick={async () => {
          const opened = await window.chop.openTerminal().catch(() => false)
          setFailed(!opened)
        }}
      >
        Terminal
        <Icon icon={ArrowUpRight01Icon} size={13} />
      </button>
      .{failed && <span role="alert"> Open Terminal from Spotlight.</span>}
    </p>
  )
}

function Command({ value }: { value: string }) {
  const [result, setResult] = useState("")
  useEffect(() => {
    if (!result) return
    const timer = setTimeout(() => setResult(""), 2200)
    return () => clearTimeout(timer)
  }, [result])
  return (
    <button
      className="guide-command"
      aria-label={"Copy " + value}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          setResult("Copied")
        } catch {
          setResult("Copy failed")
        }
      }}
    >
      <code>{value}</code>
      <span aria-live="polite">{result || "Copy"}</span>
      <Icon icon={result === "Copied" ? Tick02Icon : Copy01Icon} size={14} />
    </button>
  )
}

function Readiness({ ready, label }: { ready: boolean; label: string }) {
  return (
    <span className={ready ? "guide-ready" : "guide-status"} role="status">
      {ready && <Icon icon={Tick02Icon} size={15} strokeWidth={2.5} />}
      {label}
    </span>
  )
}

function ToolSetup({
  setup: { tools, agent, choose, refresh, useDefault, locked, hasComposer },
  close,
  firstRun,
}: {
  setup: Setup
  close: () => void
  firstRun: boolean
}) {
  const [auth, setAuth] = useState<{
    agent: string
    tools: Setup["tools"]
    status: string
  }>()
  const [checking, setChecking] = useState("")
  const installed = !!tools[agent]
  const loaded = Object.keys(tools).length > 0
  const chosen = agents.find((choice) => choice.name === agent) ?? agents[0]
  const status = !loaded
    ? "Checking…"
    : !installed
      ? "Not installed"
      : auth?.agent === agent && auth.tools === tools
        ? auth.status
        : "Checking…"
  useEffect(() => {
    if (!installed) return
    let cancelled = false
    void window.chop
      .authStatus(agent)
      .catch(() => "Check in Terminal")
      .then((status) => {
        if (!cancelled) setAuth({ agent, tools, status })
      })
    return () => {
      cancelled = true
    }
  }, [agent, installed, tools])
  useEffect(() => {
    const check = () =>
      void refresh().catch(() => setChecking("Couldn’t check tools"))
    check()
    window.addEventListener("focus", check)
    return () => window.removeEventListener("focus", check)
  }, [refresh])
  const signedIn = status === "Signed in"
  const needsLogin = status !== "Checking…" && !signedIn
  return (
    <div className="guide-checks">
      <h1>Set up Chop</h1>
      <p>
        {locked
          ? "Wait for this task to finish to switch agents."
          : useDefault
            ? "Choose an agent to edit with."
            : "Choose an agent for this video."}{" "}
        The agent receives your prompt and project context. By default it has
        full access: it can run commands and change any file on your Mac without
        asking. Limit this in Settings → Agents.
      </p>
      <div className="agent-tabs" role="group" aria-label="Editing agent">
        {agents.map((choice) => (
          <button
            key={choice.id}
            data-agent={choice.id}
            disabled={locked}
            aria-pressed={chosen.id === choice.id}
            onClick={() => choose(choice.id)}
          >
            {choice.icon ? (
              <Icon icon={choice.icon} size={19} />
            ) : (
              <AntigravityMark size={19} />
            )}
            {choice.name}
          </button>
        ))}
      </div>
      <section>
        <div className="guide-row">
          <GuideLink href={guides[chosen.id]}>{agent + " CLI"}</GuideLink>
          <Readiness ready={signedIn} label={status} />
        </div>
        {needsLogin && (
          <div className="guide-steps" key={agent}>
            <TerminalHint installed={installed} />
            <Command
              value={installed ? login[chosen.id] : install[chosen.id]}
            />
            <p>Return here when you’re done. Chop will check again.</p>
          </div>
        )}
        {signedIn && (
          <p className="guide-connected">You’re ready to edit with {agent}.</p>
        )}
      </section>
      <div className="guide-footer">
        <button
          onClick={async () => {
            setChecking("Checking…")
            try {
              await refresh()
              setChecking("Checked just now")
            } catch {
              setChecking("Couldn’t check tools")
            }
          }}
        >
          <Icon icon={RefreshIcon} size={16} />
          Check again
        </button>
        <button className="guide-primary" autoFocus onClick={close}>
          {firstRun
            ? signedIn
              ? "Start editing"
              : "Continue for now"
            : hasComposer
              ? "Back to video"
              : "Back to editor"}
          <Icon icon={ArrowRight02Icon} size={17} />
        </button>
      </div>
      <div className="guide-feedback" role="status">
        {checking === "Couldn’t check tools" || status !== "Checking…"
          ? checking
          : ""}
      </div>
    </div>
  )
}

export function GettingStarted({
  setup,
  close,
  page,
  change,
  firstRun,
}: {
  setup: Setup
  close: () => void
  page: GuidePage
  change: (page: GuidePage) => void
  firstRun: boolean
}) {
  const [loading, setLoading] = useState(false)
  const [issue, setIssue] = useState("")
  const welcome = page === "welcome"
  const back = () => {
    if (loading) return
    if (!welcome && firstRun) change("welcome")
    else close()
  }
  return (
    <WorkspacePage inline close={back}>
      <div className="guide">
        <div className="guide-scene" aria-hidden />
        <div className="guide-pane">
          <div className="guide-bar">
            {!welcome && (
              <button onClick={() => change("welcome")} disabled={loading}>
                <Icon icon={ArrowLeft01Icon} size={15} />
                Welcome
              </button>
            )}
            {welcome && (
              <button onClick={close} disabled={loading}>
                {firstRun ? "Skip setup" : "Back to editor"}
              </button>
            )}
          </div>
          <div className="guide-content" key={page}>
            {welcome ? (
              <div className="guide-intro">
                <img src={appIcon} alt="" width="94" draggable={false} />
                <h1>Welcome to Chop</h1>
                <p>
                  Turn an idea or your own footage into a first cut, then
                  fine-tune it on the timeline.
                </p>
                <button
                  className="guide-primary"
                  disabled={loading}
                  autoFocus
                  onClick={() => change("setup")}
                >
                  Set up Chop
                  <Icon icon={ArrowRight02Icon} size={20} />
                </button>
                <button
                  className="guide-sample"
                  disabled={loading}
                  onClick={async () => {
                    setLoading(true)
                    setIssue("")
                    try {
                      await setup.sample()
                    } catch {
                      setIssue(
                        "Couldn’t create the sample. Check library access."
                      )
                      setLoading(false)
                    }
                  }}
                >
                  <Icon icon={Film01Icon} size={18} />
                  {loading ? "Opening…" : "Open sample project"}
                </button>
                {issue ? (
                  <p role="alert">{issue}</p>
                ) : (
                  <small>
                    Try the sample without an account or extra tools.
                  </small>
                )}
              </div>
            ) : (
              <ToolSetup setup={setup} firstRun={firstRun} close={close} />
            )}
          </div>
        </div>
      </div>
    </WorkspacePage>
  )
}
