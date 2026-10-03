import * as React from "react"
import { cn } from "@/lib/utils"

function Tabs({ className, ...props }) {
  return <div data-slot="tabs" className={cn("flex flex-col gap-2", className)} {...props} />
}

function TabsList({ className, ...props }) {
  return (
    <div
      data-slot="tabs-list"
      className={cn(
        "inline-flex h-9 items-center justify-center rounded-lg bg-zinc-900/90 p-1 text-zinc-400 border border-zinc-800/80 shadow-inner",
        className
      )}
      {...props}
    />
  )
}

function TabsTrigger({ className, active, ...props }) {
  return (
    <button
      data-slot="tabs-trigger"
      className={cn(
        "inline-flex items-center justify-center whitespace-nowrap rounded-md px-3 py-1 text-xs font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-500 disabled:pointer-events-none disabled:opacity-50",
        active
          ? "bg-zinc-800 text-zinc-100 shadow-sm font-semibold border border-zinc-700/50"
          : "hover:bg-zinc-800/50 hover:text-zinc-200",
        className
      )}
      {...props}
    />
  )
}

export { Tabs, TabsList, TabsTrigger }
