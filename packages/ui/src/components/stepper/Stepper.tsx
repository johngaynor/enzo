import { useRender } from "@base-ui/react/use-render";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactElement } from "react";
import { cn } from "../../lib/cn.ts";
import { Button, buttonVariants } from "../button/Button.tsx";

/** One of the two ways to go. */
export type StepperStep = {
  /** What shows next, such as "Show the day before". Only a screen reader hears it. */
  label: string;
  /**
   * A link element with its address and no content, such as the router's link.
   * Left out, the step is disabled.
   */
  link?: ReactElement;
};

export type StepperProps = {
  /** What shows now, such as "Tue 12 Jan". */
  value: string;
  /** The step back, at the left. */
  before: StepperStep;
  /** The step forward, at the right. */
  after: StepperStep;
  className?: string;
};

/** Puts a ghost icon button's look, the label and the icon onto the caller's link. */
function StepLink({
  label,
  link,
  icon,
}: {
  label: string;
  link: ReactElement;
  icon: ReactElement;
}) {
  return useRender({
    render: link,
    props: {
      className: buttonVariants({ variant: "ghost", size: "icon" }),
      "aria-label": label,
      children: icon,
    },
  });
}

function Step({ step: { label, link }, icon }: { step: StepperStep; icon: ReactElement }) {
  return link ? (
    <StepLink label={label} link={link} icon={icon} />
  ) : (
    <Button variant="ghost" size="icon" disabled aria-label={label}>
      {icon}
    </Button>
  );
}

/**
 * Shows one thing out of a row of them, such as a day, between a step back and
 * a step forward. It fills the width below 768px, with the steps at its edges.
 */
export function Stepper({ value, before, after, className }: StepperProps) {
  return (
    <div
      data-slot="stepper"
      className={cn("flex w-full items-center justify-between gap-1 md:w-fit", className)}
    >
      <Step step={before} icon={<ChevronLeft />} />
      <span className="min-w-28 text-center text-ui font-medium whitespace-nowrap">{value}</span>
      <Step step={after} icon={<ChevronRight />} />
    </div>
  );
}
