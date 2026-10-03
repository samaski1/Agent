import React from "react";
import { cn } from "@/lib/utils";

export const ShimmerButton = React.forwardRef(
  (
    {
      children,
      className,
      borderRadius = "8px",
      shimmerDuration = "3s",
      background = "var(--bg-card)",
      onClick,
      type = "button",
      disabled = false,
      ...props
    },
    ref
  ) => {
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled}
        onClick={onClick}
        style={{
          borderRadius,
        }}
        className={cn(
          "group relative z-0 flex cursor-pointer items-center justify-center overflow-hidden whitespace-nowrap border border-[var(--border)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] transition-all duration-300 hover:border-[var(--border-hover)] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 shadow-sm",
          className
        )}
        {...props}
      >
        {/* Shimmer light sweep */}
        <div
          className="absolute inset-0 -z-10 overflow-hidden motion-reduce:hidden"
          style={{ borderRadius: `calc(${borderRadius} - 1px)` }}
        >
          <div
            className="absolute inset-0 h-[100%] w-[200%] animate-shimmer"
            style={{
              animationDuration: shimmerDuration,
              background: `linear-gradient(90deg, transparent 0%, var(--accent-dim) 50%, transparent 100%)`,
            }}
          />
        </div>
        <div
          className="absolute inset-px -z-10 transition-colors group-hover:bg-[var(--bg-elevated)]"
          style={{
            background,
            borderRadius: `calc(${borderRadius} - 1px)`,
          }}
        />
        <span className="relative z-10 flex items-center gap-1.5">{children}</span>
      </button>
    );
  }
);

ShimmerButton.displayName = "ShimmerButton";
