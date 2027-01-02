import type { ComponentProps, ReactElement, ReactNode } from "react";
import { cn } from "../../lib/cn.ts";

export type FullPageMessageProps = Omit<ComponentProps<"main">, "title"> & {
  /** An icon element, such as `<WifiOff />`. */
  icon: ReactElement;
  /** What has happened, in a few words, shown as the page's one `h1`. */
  title: string;
  /** A button, shown below the sentence. */
  action?: ReactNode;
  /** A small last line that holds a time, such as "Last tried 09:41". */
  caption?: ReactNode;
};

/**
 * What the whole window says when no screen can be shown: one sentence, as
 * `children`, under a title. It stands in place of the page layout, so it
 * brings the brand and the page's `<main>` itself.
 */
export function FullPageMessage({
  icon,
  title,
  action,
  caption,
  className,
  children,
  ...props
}: FullPageMessageProps) {
  return (
    <main
      data-slot="full-page-message"
      // The same padding and gap as a screen in the page layout, but no maximum
      // width, so that the message is in the centre of a wide window too.
      className={cn(
        "flex min-h-dvh w-full flex-col gap-5 bg-background px-5 text-foreground md:gap-6 md:p-8",
        // No bars stand around it, so it keeps clear of the phone's status bar and home indicator itself.
        "pt-[calc(--spacing(4)+env(safe-area-inset-top))] pb-[calc(--spacing(6)+env(safe-area-inset-bottom))]",
        "before:fixed before:inset-x-0 before:top-0 before:h-[env(safe-area-inset-top)] before:bg-status-bar",
        className,
      )}
      {...props}
    >
      <span className="text-lg font-semibold">Enzo</span>
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-12 text-center text-muted-foreground">
        <span aria-hidden="true" className="[&_svg]:size-4 [&_svg]:stroke-[1.75]">
          {icon}
        </span>
        <h1 className="text-lg font-semibold text-foreground">{title}</h1>
        <p>{children}</p>
        {action}
        {caption ? <span className="font-mono text-xs">{caption}</span> : null}
      </div>
    </main>
  );
}
