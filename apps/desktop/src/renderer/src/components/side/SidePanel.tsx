import { cn } from "@workspace/ui/lib/utils"

import { useApp } from "@/store/app"
import { useEditor } from "@/store/editor"

import { Inspector } from "./Inspector"
import { MediaBin } from "./MediaBin"

export function SidePanel() {
  const side = useEditor((state) => state.side)
  // Their own media: what Chop made along the way is not theirs to count.
  const count = useApp((state) => state.project?.media.filter((asset) => !asset.generated).length ?? 0)
  const tabs = [
    { value: "media" as const, label: count > 0 ? `Media ${count}` : "Media" },
    { value: "inspector" as const, label: "Inspector" },
  ]
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="side-panel">
      <div className="flex h-12 shrink-0 items-center px-2">
        <div role="tablist" className="flex h-8 flex-1 gap-0.5 rounded-full bg-muted p-0.5">
          {tabs.map((tab) => (
            <button
              key={tab.value}
              role="tab"
              aria-selected={side === tab.value}
              data-testid={`tab-${tab.value}`}
              onClick={() => useEditor.setState({ side: tab.value })}
              className={cn(
                "flex-1 rounded-full px-2.5 text-sm whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                side === tab.value
                  ? "bg-card font-medium text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.08)] dark:bg-foreground/15 dark:shadow-none"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {side === "media" ? <MediaBin /> : <Inspector />}
      </div>
    </div>
  )
}
