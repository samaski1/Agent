import * as React from "react"
import { cva } from "class-variance-authority"
import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-zinc-100 text-zinc-900 shadow hover:bg-zinc-200",
        secondary:
          "border-zinc-800 bg-zinc-800/80 text-zinc-300 hover:bg-zinc-800",
        destructive:
          "border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700",
        outline: "border-zinc-800 text-zinc-300",
        success:
          "border-zinc-700/60 bg-zinc-800/80 text-zinc-200 hover:bg-zinc-800",
        warning:
          "border-zinc-700/60 bg-zinc-800/80 text-zinc-300 hover:bg-zinc-800",
        info:
          "border-zinc-700/60 bg-zinc-800/80 text-zinc-300 hover:bg-zinc-800",
        indigo:
          "border-zinc-700/60 bg-zinc-800/80 text-zinc-200 hover:bg-zinc-800",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({ className, variant, ...props }) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  )
}

export { Badge, badgeVariants }
