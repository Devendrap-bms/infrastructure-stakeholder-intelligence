"use client";

import { motion, useReducedMotion } from "motion/react";

type WordRevealProps = {
  text: string;
  className?: string;
  /** Seconds between each word. */
  stagger?: number;
};

/** Reveals a headline word by word. Static when reduced motion is requested. */
export function WordReveal({
  text,
  className,
  stagger = 0.06,
}: WordRevealProps) {
  const reduce = useReducedMotion();
  if (reduce) return <span className={className}>{text}</span>;
  const words = text.split(" ");
  return (
    <span className={className}>
      <span className="sr-only">{text}</span>
      {words.map((word, index) => (
        <motion.span
          // Words never reorder: they are fixed text split once
          // biome-ignore lint/suspicious/noArrayIndexKey: static list
          key={`${word}-${index}`}
          aria-hidden
          className="inline-block"
          initial={{ opacity: 0, y: 12, filter: "blur(4px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          transition={{
            duration: 0.5,
            delay: index * stagger,
            ease: [0.22, 1, 0.36, 1],
          }}
        >
          {word}
          {index < words.length - 1 ? "\u00A0" : ""}
        </motion.span>
      ))}
    </span>
  );
}