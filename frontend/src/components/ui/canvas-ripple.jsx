import React, { useRef, useEffect } from "react";
import { cn } from "@/lib/utils";

export const CanvasRipple = ({ className }) => {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = (canvas.width = canvas.parentElement?.clientWidth || 300);
    let height = (canvas.height = canvas.parentElement?.clientHeight || 200);

    const ripples = [];

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = canvas.parentElement?.clientWidth || 300;
      height = canvas.height = canvas.parentElement?.clientHeight || 200;
    };

    window.addEventListener("resize", handleResize);

    const prefersReducedMotion = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let isLooping = false;
    let animationId = null;

    const animate = () => {
      if (document.hidden) {
        isLooping = false;
        return;
      }

      ctx.clearRect(0, 0, width, height);

      const isLight = typeof document !== 'undefined' && document.body?.classList?.contains('light-theme');
      const strokeColor = isLight ? "#71717a" : "#fafafa";

      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i];
        r.radius += r.speed;
        r.opacity *= 0.95;

        ctx.beginPath();
        ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
        ctx.strokeStyle = strokeColor;
        ctx.globalAlpha = Math.max(0, r.opacity);
        ctx.lineWidth = 1;
        ctx.stroke();

        if (r.radius >= r.maxRadius || r.opacity <= 0.01) {
          ripples.splice(i, 1);
        }
      }

      if (ripples.length > 0) {
        animationId = requestAnimationFrame(animate);
      } else {
        isLooping = false;
        ctx.clearRect(0, 0, width, height);
      }
    };

    const triggerRipple = (clientX, clientY) => {
      if (prefersReducedMotion) return;
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      if (Math.random() > 0.6) {
        ripples.push({
          x,
          y,
          radius: 1,
          maxRadius: Math.random() * 40 + 30,
          opacity: 0.22,
          speed: Math.random() * 1.5 + 1,
        });

        if (!isLooping) {
          isLooping = true;
          animationId = requestAnimationFrame(animate);
        }
      }
    };

    const handleMouseMove = (e) => triggerRipple(e.clientX, e.clientY);
    const handleTouchMove = (e) => {
      if (e.touches && e.touches[0]) {
        triggerRipple(e.touches[0].clientX, e.touches[0].clientY);
      }
    };

    const parent = canvas.parentElement;
    if (parent) {
      parent.addEventListener("mousemove", handleMouseMove);
      parent.addEventListener("touchmove", handleTouchMove, { passive: true });
    }

    return () => {
      window.removeEventListener("resize", handleResize);
      if (parent) {
        parent.removeEventListener("mousemove", handleMouseMove);
        parent.removeEventListener("touchmove", handleTouchMove);
      }
      if (animationId) {
        cancelAnimationFrame(animationId);
      }
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className={cn("pointer-events-none absolute inset-0 w-full h-full", className)}
    />
  );
};
