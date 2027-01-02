import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/cn.ts";

export type SettingRowProps = Omit<ComponentProps<"div">, "children"> & {
  /** What the setting is called. */
  name: ReactNode;
  /** One sentence under the name on what the setting does. */
  caption?: ReactNode;
  /** The setting's control, or its value where there is nothing to change. */
  children: ReactNode;
};

/**
 * One setting, with its control on the right, or below the text where both don't fit.
 * It draws its own hairline above it, so it goes straight into a `Card`.
 */
export function SettingRow({ name, caption, children, className, ...props }: SettingRowProps) {
  return (
    <div
      data-slot="setting-row"
      className={cn(
        "flex min-h-(--row-h) flex-wrap items-center justify-between gap-4 border-t px-3 py-3 md:px-4",
        className,
      )}
      {...props}
    >
      {/* The basis is the width that the text keeps before the control goes below it. */}
      <div
        data-slot="setting-row-text"
        className="flex min-w-0 grow basis-65 flex-col wrap-anywhere"
      >
        <div data-slot="setting-row-name" className="text-ui font-medium">
          {name}
        </div>
        {caption ? (
          <div data-slot="setting-row-caption" className="text-xs text-muted-foreground">
            {caption}
          </div>
        ) : null}
      </div>
      <div
        data-slot="setting-row-control"
        className={cn(
          "flex min-w-0 items-center gap-2 text-ui font-medium",
          // A field beside a value keeps its width when an error that is wider shows under it,
          // and the value and the button then stay beside the field itself.
          "has-data-[slot=setting-value]:*:data-[slot=field]:w-56 has-data-[slot=field-error]:items-start",
          // With a second button they are wider than a phone, so the buttons go below the field there.
          "has-[[data-slot=button]~[data-slot=button]]:flex-wrap",
        )}
      >
        {children}
      </div>
    </div>
  );
}

export type SettingValueProps = ComponentProps<"span">;

/** How a setting is now, in a word or two, in front of the field that changes it. As high as the field. */
export function SettingValue({ className, ...props }: SettingValueProps) {
  return (
    <span
      data-slot="setting-value"
      className={cn(
        "flex h-(--control-h) shrink-0 items-center whitespace-nowrap pointer-coarse:min-h-11",
        className,
      )}
      {...props}
    />
  );
}

export type SettingCountProps = ComponentProps<"span">;

/** How many things the list under a `SettingRow` holds, small and muted as the row's caption is. */
export function SettingCount({ className, ...props }: SettingCountProps) {
  return (
    <span
      data-slot="setting-count"
      className={cn("text-xs font-normal text-muted-foreground", className)}
      {...props}
    />
  );
}

export type SettingTimeProps = ComponentProps<"span">;

/** A moment that a `SettingRow` states as its value, small and muted. */
export function SettingTime({ className, ...props }: SettingTimeProps) {
  return (
    <span
      data-slot="setting-time"
      className={cn("font-mono text-xs font-normal text-muted-foreground", className)}
      {...props}
    />
  );
}
