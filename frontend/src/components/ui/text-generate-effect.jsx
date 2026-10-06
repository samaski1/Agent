import { useEffect } from "react";
import { motion, useAnimate, stagger } from "motion/react";
import { cn } from "@/lib/utils";

export const TextGenerateEffect = ({
  words,
  className,
  filter = true,
  duration = 0.5,
}) => {
  const [scope, animate] = useAnimate();
  const wordsArray = words ? words.split(" ") : [];

  const prefersReducedMotion = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    if (scope.current) {
      if (prefersReducedMotion) {
        animate("span", { opacity: 1, filter: "none" }, { duration: 0.05 });
        return;
      }
      animate(
        "span",
        {
          opacity: 1,
          filter: filter ? "blur(0px)" : "none",
        },
        {
          duration: duration || 0.5,
          delay: stagger(0.08),
        }
      );
    }
  }, [scope, animate, words, duration, filter, prefersReducedMotion]);

  const renderWords = () => {
    return (
      <motion.div ref={scope}>
        {wordsArray.map((word, idx) => {
          return (
            <motion.span
              key={word + idx}
              className="opacity-0 inline-block mr-1 text-[var(--text-primary)]"
              style={{
                filter: filter && !prefersReducedMotion ? "blur(8px)" : "none",
              }}
            >
              {word}{" "}
            </motion.span>
          );
        })}
      </motion.div>
    );
  };

  return (
    <div className={cn("font-medium", className)}>
      <div className="leading-snug tracking-wide">{renderWords()}</div>
    </div>
  );
};
