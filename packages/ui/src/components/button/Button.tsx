import type { ButtonHTMLAttributes } from "react";

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement>;

/**
 * A placeholder that proves the package is wired up. It has no look yet:
 * the tokens and the real components come with the design system.
 */
export function Button({ type = "button", ...rest }: ButtonProps) {
  return <button type={type} {...rest} />;
}
