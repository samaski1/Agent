import React, { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/utils";

export const HoverEffect = ({
  items,
  className,
  onItemClick,
}) => {
  const [hoveredIndex, setHoveredIndex] = useState(null);

  return (
    <div
      className={cn(
        "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 py-4 gap-4",
        className
      )}
    >
      {items.map((item, idx) => (
        <div
          key={item?.id || idx}
          className="relative group block p-2 h-full w-full cursor-pointer"
          onMouseEnter={() => setHoveredIndex(idx)}
          onMouseLeave={() => setHoveredIndex(null)}
          onClick={() => onItemClick && onItemClick(item)}
        >
          <AnimatePresence>
            {hoveredIndex === idx && (
              <motion.span
                className="absolute inset-0 h-full w-full bg-[var(--bg-subtle)] block rounded-2xl -z-1 opacity-70"
                layoutId="hoverBackground"
                initial={{ opacity: 0 }}
                animate={{
                  opacity: 0.7,
                  transition: { duration: 0.15 },
                }}
                exit={{
                  opacity: 0,
                  transition: { duration: 0.15, delay: 0.1 },
                }}
              />
            )}
          </AnimatePresence>
          <div className="rounded-xl h-full w-full p-4 overflow-hidden bg-[var(--bg-card)] border border-[var(--border)] group-hover:border-[var(--border-hover)] relative z-20 transition duration-200 shadow-sm text-[var(--text-primary)]">
            <div className="relative z-50">
              <div className="p-2">
                {item.icon && <div className="mb-3 text-[var(--text-primary)]">{item.icon}</div>}
                <h4 className="text-[var(--text-primary)] font-semibold tracking-wide text-sm">
                  {item.title}
                </h4>
                <p className="mt-2 text-[var(--text-secondary)] tracking-wide leading-relaxed text-xs">
                  {item.description}
                </p>
                {item.extra && <div className="mt-3">{item.extra}</div>}
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};
