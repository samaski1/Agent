import React from "react";
import { cn } from "@/lib/utils";

export const BentoGrid = ({
  className,
  children,
}) => {
  return (
    <div
      className={cn(
        "grid md:auto-rows-[18rem] grid-cols-1 md:grid-cols-3 gap-4 max-w-7xl mx-auto",
        className
      )}
    >
      {children}
    </div>
  );
};

export const BentoGridItem = ({
  className,
  title,
  description,
  header,
  icon,
  children,
  onClick,
}) => {
  return (
    <div
      onClick={onClick}
      className={cn(
        "row-span-1 rounded-xl group/bento hover:shadow-lg transition duration-200 p-5 bg-[var(--bg-card)] border border-[var(--border)] justify-between flex flex-col space-y-4 hover:border-[var(--border-hover)] relative overflow-hidden text-[var(--text-primary)]",
        onClick ? "cursor-pointer" : "",
        className
      )}
    >
      {header && <div className="w-full flex-1 min-h-[6rem]">{header}</div>}
      <div className="group-hover/bento:translate-x-1 transition duration-200 z-10">
        {icon && <div className="mb-2 text-[var(--text-primary)]">{icon}</div>}
        {title && (
          <div className="font-semibold text-[var(--text-primary)] mb-1 text-sm tracking-tight">
            {title}
          </div>
        )}
        {description && (
          <div className="font-normal text-[var(--text-secondary)] text-xs leading-relaxed">
            {description}
          </div>
        )}
        {children}
      </div>
      <div className="absolute inset-0 bg-gradient-to-t from-[var(--bg-page)]/30 via-transparent to-transparent pointer-events-none" />
    </div>
  );
};
