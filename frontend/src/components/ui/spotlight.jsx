import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export function Spotlight({ className, fill = "currentColor" }) {
  return (
    <svg
      className={cn(
        "pointer-events-none absolute z-[1] h-[169%] w-[138%] lg:w-[84%] opacity-0 animate-spotlight text-[var(--text-primary)]",
        className
      )}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 3787 2842"
      fill="none"
    >
      <g filter="url(#filter)">
        <ellipse
          cx="1924.71"
          cy="273.501"
          rx="1924.71"
          ry="273.501"
          transform="matrix(-0.822377 -0.568943 -0.568943 0.822377 3631.88 2291.09)"
          fill={fill}
          fillOpacity="0.10"
        />
      </g>
      <defs>
        <filter
          id="filter"
          x="0.860352"
          y="0.838989"
          width="3785.16"
          height="2840.26"
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feFlood floodOpacity="0" result="BackgroundImageFix" />
          <feBlend
            mode="normal"
            in="SourceGraphic"
            in2="BackgroundImageFix"
            result="shape"
          />
          <feGaussianBlur
            stdDeviation="151"
            result="effect1_foregroundBlur_1065_8"
          />
        </filter>
      </defs>
    </svg>
  );
}

export function SpotlightCard({
  children,
  className = "",
  spotlightColor,
  ...props
}) {
  const divRef = useRef(null);
  const glowRef = useRef(null);
  const frameRef = useRef(null);
  const pointerRef = useRef({ x: -200, y: -200 });

  const updateCoordinates = (clientX, clientY) => {
    if (document.documentElement.classList.contains('pmo-scrolling')) return;
    pointerRef.current = { x: clientX, y: clientY };
    if (frameRef.current != null) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      if (!divRef.current || !glowRef.current) return;
      const rect = divRef.current.getBoundingClientRect();
      glowRef.current.style.setProperty('--spotlight-x', `${pointerRef.current.x - rect.left}px`);
      glowRef.current.style.setProperty('--spotlight-y', `${pointerRef.current.y - rect.top}px`);
    });
  };

  useEffect(() => () => {
    if (frameRef.current != null) cancelAnimationFrame(frameRef.current);
  }, []);

  const setGlowOpacity = value => {
    if (glowRef.current) glowRef.current.style.opacity = String(value);
  };
  const activeSpotlight = spotlightColor || "var(--accent-dim)";

  return (
    <div
      ref={divRef}
      onMouseMove={e => updateCoordinates(e.clientX, e.clientY)}
      onFocus={() => setGlowOpacity(1)}
      onBlur={() => setGlowOpacity(0)}
      onMouseEnter={() => setGlowOpacity(1)}
      onMouseLeave={() => setGlowOpacity(0)}
      className={cn(
        "relative rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-primary)] overflow-hidden transition-[border-color,background-color] duration-150 motion-reduce:transition-none hover:border-[var(--border-hover)]",
        className
      )}
      {...props}
    >
      <div
        ref={glowRef}
        className="spotlight-card-glow pointer-events-none absolute -inset-px opacity-0 transition duration-300 z-0"
        style={{
          background: `radial-gradient(360px circle at var(--spotlight-x, -200px) var(--spotlight-y, -200px), ${activeSpotlight}, transparent 45%)`,
        }}
      />
      {children}
    </div>
  );
}
