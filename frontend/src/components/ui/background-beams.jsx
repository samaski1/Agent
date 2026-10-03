import React from "react";
import { cn } from "@/lib/utils";

export const BackgroundBeams = ({ className }) => {
  return (
    <div
      className={cn(
        "absolute inset-0 pointer-events-none overflow-hidden [mask-image:radial-gradient(ellipse_at_center,transparent_20%,black)]",
        className
      )}
    >
      <svg
        className="absolute top-0 left-0 w-full h-full opacity-20"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern
            id="beam-grid"
            width="40"
            height="40"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 40 0 L 0 0 0 40"
              fill="none"
              stroke="var(--border)"
              strokeWidth="0.8"
            />
          </pattern>
          <radialGradient id="beam-radial" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--text-primary)" stopOpacity="0.08" />
            <stop offset="100%" stopColor="var(--text-primary)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="100%" height="100%" fill="url(#beam-grid)" />
        <circle cx="50%" cy="30%" r="600" fill="url(#beam-radial)" />
      </svg>
    </div>
  );
};
