import { ChevronLeft, ChevronRight } from "lucide-react";
import { type KeyboardEvent, type RefObject, useId, useLayoutEffect, useRef } from "react";
import { cn } from "../../lib/cn.ts";
import { Button, buttonVariants } from "../button/Button.tsx";
import { moveDay, showDay, showMonth, weekdays, weeksOf } from "./days.ts";

export type MonthProps = {
  today: string;
  /** The picked day. Empty text, or text that isn't a real day, picks none. */
  value: string;
  /** The day that the keyboard is at. Its month is the one that shows. */
  at: string;
  onAtChange: (day: string) => void;
  onPick: (day: string) => void;
  /** Gets the button of the day at `at`, so that the popover can open on it. */
  dayRef: RefObject<HTMLButtonElement | null>;
};

/**
 * Stops the click that a browser makes again and again while Enter is held. The
 * one key press that opens the month would otherwise pick the day it opens at.
 */
export function ignoreHeldEnter(event: Pick<KeyboardEvent, "key" | "repeat" | "preventDefault">) {
  if (event.key === "Enter" && event.repeat) {
    event.preventDefault();
  }
}

/** The month inside an open date picker.Only the date picker uses it. */
export function Month({ today, value, at, onAtChange, onPick, dayRef }: MonthProps) {
  const nameId = useId();
  const movedByKey = useRef(false);

  // The day to focus may be in a month that wasn't there when the key was
  // pressed. The month buttons move the day too, and keep the focus themselves.
  useLayoutEffect(() => {
    if (movedByKey.current) {
      movedByKey.current = false;
      dayRef.current?.focus();
    }
  });

  /** Moves as a key does, and says whether the key is one that moves. */
  const move = (key: string) => {
    const day = moveDay(at, key);
    if (day !== undefined && day !== at) {
      onAtChange(day);
    }
    return { moves: day !== undefined, moved: day !== undefined && day !== at };
  };

  // Enter and Space are left to the button's own click. Picking on key down would
  // give the field the focus before the key is up, which would open it again.
  const onKeyDown = (event: KeyboardEvent) => {
    ignoreHeldEnter(event);
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    const { moves, moved } = move(event.key);
    if (moves) {
      event.preventDefault();
    }
    if (moved) {
      movedByKey.current = true;
    }
  };

  return (
    <div data-slot="date-picker-month" className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Show the month before"
          onClick={() => move("PageUp")}
        >
          <ChevronLeft aria-hidden="true" strokeWidth={1.75} />
        </Button>
        <p id={nameId} aria-live="polite" className="text-ui font-medium">
          {showMonth(at)}
        </p>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Show the month after"
          onClick={() => move("PageDown")}
        >
          <ChevronRight aria-hidden="true" strokeWidth={1.75} />
        </Button>
      </div>
      {/* biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: the arrow keys move in it, which makes a table a grid. */}
      <table role="grid" aria-labelledby={nameId}>
        <thead>
          <tr>
            {weekdays.map((name) => (
              <th
                key={name}
                scope="col"
                className="px-1 pb-1 text-center text-xs font-medium text-muted-foreground"
              >
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeksOf(at).map((week) => (
            <tr key={week.find(Boolean)}>
              {weekdays.map((name, place) => {
                const day = week[place];
                return (
                  <td key={name} className="relative px-0 pt-0 pb-2">
                    {day ? (
                      <button
                        type="button"
                        ref={day === at ? dayRef : undefined}
                        tabIndex={day === at ? 0 : -1}
                        aria-label={showDay(day, today)}
                        aria-pressed={day === value || undefined}
                        aria-current={day === today ? "date" : undefined}
                        className={cn(
                          buttonVariants({
                            variant: day === value ? "primary" : "ghost",
                            size: "icon",
                          }),
                          // The ring of one day shows over the days beside it.
                          "relative mx-auto flex font-normal focus-visible:z-10",
                        )}
                        onClick={() => onPick(day)}
                        onKeyDown={onKeyDown}
                      >
                        {Number(day.slice(-2))}
                      </button>
                    ) : null}
                    {/* Under the day and never on its fill, where brand is too faint to see. */}
                    {day === today ? (
                      <span
                        data-slot="date-picker-today"
                        aria-hidden="true"
                        className="absolute inset-x-0 bottom-0 mx-auto h-0.5 w-4 bg-brand"
                      />
                    ) : null}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
