import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// The sizes and shadows that theme.css adds to Tailwind's own. Without them here,
// tailwind-merge takes `text-ui` and `shadow-raised` for colours.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["ui", "display", "display-sm", "figure"],
      shadow: ["ring", "raised", "overlay"],
    },
  },
});

/** Joins class names, and lets a later Tailwind class win over an earlier one. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
