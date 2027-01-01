import { GripVertical } from "lucide-react";
import {
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { cn } from "../../lib/cn.ts";
import { Button } from "../button/Button.tsx";
import { List, ListRow, type ListRowProps } from "../list-row/ListRow.tsx";

export type SortableListItem = {
  id: number;
  /** The name of the thing, such as "Run 6 miles", for its handle and for a screen reader. */
  name: string;
  /** What a `ListRow` shows. The handle goes ahead of its `before`. */
  row: Pick<ListRowProps, "title" | "detail" | "before" | "after" | "finished">;
};

export type SortableListProps = {
  /** The rows, first to last. */
  items: SortableListItem[];
  /** Gets every id in the new order, once for each drop that changed it. */
  onReorder: (ids: number[]) => void;
  /**
   * A row that isn't saved yet, after the others. It has no handle, and while it
   * is there no row can be moved, since it has no place in an order yet.
   */
  pending?: SortableListItem["row"];
};

/** The room a handle takes in its row, which a row without one keeps, to stay in line. */
const handleRoom = [
  // In the row it takes the room of its icon, and its target reaches past that.
  "mx-[calc((--spacing(4)-var(--control-h))/2)]",
  // A finger's target goes as far as the row's padding and the gap before the box.
  "pointer-coarse:-ml-3 pointer-coarse:-mr-2",
  "pointer-coarse:md:-ml-4 pointer-coarse:md:-mr-3",
];

/** Where a row was when one was picked up. */
type Place = { top: number; height: number };

/** The row that is picked up. */
type Lift = {
  id: number;
  /** The order it was picked up in. */
  ids: number[];
  places: Place[];
  from: number;
  to: number;
  /** How far it is drawn from where it began. */
  offset: number;
  /** The pointer that drags it and where on the page that began, or nothing by keyboard. */
  pointer?: { id: number; startY: number };
};

/** How long a dropped order shows while the caller's items still have the old one. */
const HOLD_MS = 250;

const sameIds = (a: number[], b: number[]) =>
  a.length === b.length && a.every((id, index) => id === b[index]);

const middle = ({ top, height }: Place) => top + height / 2;

function moved(ids: number[], from: number, to: number): number[] {
  const rest = ids.filter((_, index) => index !== from);
  return [...rest.slice(0, to), ...ids.slice(from, from + 1), ...rest.slice(to)];
}

/** The lift once its row is dragged this far, and no further than the list's edges. */
function dragged(lift: Lift, distance: number): Lift {
  const { places, from } = lift;
  const own = places[from];
  const first = places[0];
  const last = places.at(-1);
  if (!own || !first || !last) {
    return lift;
  }
  const foot = own.top + own.height;
  const offset = Math.min(Math.max(distance, first.top - own.top), last.top + last.height - foot);
  // It passes a row once its leading edge is over that row's middle.
  const above = places.slice(0, from).filter((place) => own.top + offset < middle(place)).length;
  const below = places.slice(from + 1).filter((place) => foot + offset > middle(place)).length;
  return { ...lift, offset, to: from - above + below };
}

/** The lift once its row is moved to this place by keyboard. */
function steppedTo(lift: Lift, to: number): Lift {
  const { places, from } = lift;
  const passed = to > from ? places.slice(from + 1, to + 1) : places.slice(to, from);
  const distance = passed.reduce((sum, { height }) => sum + height, 0);
  return { ...lift, to, offset: to > from ? distance : -distance };
}

/** How far the row at this index is drawn from where it stands. */
function shiftOf(lift: Lift, index: number): number {
  const { from, to, offset, places } = lift;
  const height = places[from]?.height ?? 0;
  if (index === from) {
    return offset;
  }
  if (index > from && index <= to) {
    return -height;
  }
  return index < from && index >= to ? height : 0;
}

/**
 * A `List` whose rows John puts in his own order, each by the handle at its
 * start: dragged by a mouse or a finger, or moved by keyboard. Until the drop
 * the rows only look moved, since moving the handle's own element could end a touch.
 */
export function SortableList({ items, onReorder, pending }: SortableListProps) {
  const list = useRef<HTMLUListElement>(null);
  const [lifted, setLift] = useState<Lift | null>(null);
  const [dropped, setDropped] = useState<{ over: number[]; ids: number[] } | null>(null);
  // What a screen reader hears: the place of the row that was moved last.
  const [heard, setHeard] = useState("");

  // A caller may show the new order a moment after the drop. Until then the old one would flash.
  const given = items.map(({ id }) => id);
  const held = dropped && sameIds(dropped.over, given) ? dropped : null;
  if (dropped && !held) {
    setDropped(null);
  }
  const ids = held?.ids ?? given;
  const shown = ids.flatMap((id) => items.find((item) => item.id === id) ?? []);

  // A list that changed has no place for the row that was picked up from the old one.
  const lift = lifted && !pending && sameIds(lifted.ids, ids) ? lifted : null;
  if (lifted && !lift) {
    setLift(null);
  }

  useEffect(() => {
    if (!dropped) {
      return;
    }
    const timer = setTimeout(() => setDropped(null), HOLD_MS);
    return () => clearTimeout(timer);
  }, [dropped]);

  useLayoutEffect(() => {
    if (lift && !lift.pointer) {
      list.current?.children[lift.from]?.scrollIntoView({ block: "nearest" });
    }
  }, [lift]);

  const say = (name: string, index: number) => setHeard(`${name}, ${index + 1} of ${ids.length}`);

  function pickUp({ id, name }: SortableListItem, pointer?: Lift["pointer"]) {
    const from = ids.indexOf(id);
    const places = [...(list.current?.children ?? [])].map((row) => {
      const { top, height } = row.getBoundingClientRect();
      return { top, height };
    });
    setLift({ id, ids, places, from, to: from, offset: 0, pointer });
    say(name, from);
  }

  function move(name: string, next: Lift) {
    setLift(next);
    say(name, next.to);
  }

  function putBack(name: string, from: number) {
    setLift(null);
    say(name, from);
  }

  function drop(name: string, { from, to }: Lift) {
    setLift(null);
    say(name, to);
    if (to !== from) {
      const next = moved(ids, from, to);
      setDropped({ over: given, ids: next });
      onReorder(next);
    }
  }

  function handleProps(item: SortableListItem) {
    const { id, name } = item;
    const own = lift?.id === id ? lift : null;
    /** The lift where this event has dragged it, or nothing when another pointer sent it. */
    const draggedBy = (event: PointerEvent) =>
      own?.pointer?.id === event.pointerId
        ? dragged(own, event.clientY + window.scrollY - own.pointer.startY)
        : null;
    const endDrag = (event: PointerEvent) => {
      if (own?.pointer?.id === event.pointerId) {
        putBack(name, own.from);
      }
    };

    return {
      "aria-label": `Move ${name}`,
      "aria-pressed": own !== null,
      onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
        // A Control-click opens the context menu on a Mac, though it is the primary button.
        if (lift || event.button !== 0 || event.ctrlKey || !event.isPrimary) {
          return;
        }
        event.currentTarget.setPointerCapture(event.pointerId);
        pickUp(item, { id: event.pointerId, startY: event.clientY + window.scrollY });
      },
      onPointerMove: (event: PointerEvent) => {
        const next = draggedBy(event);
        if (event.buttons === 0) {
          // It was let go where the page didn't hear of it, such as over a menu.
          endDrag(event);
        } else if (next) {
          move(name, next);
        }
      },
      onPointerUp: (event: PointerEvent) => {
        const last = draggedBy(event);
        if (last) {
          drop(name, last);
        }
      },
      onPointerCancel: endDrag,
      // This comes after every drag. Once the row was dropped, there is nothing left to put back.
      onLostPointerCapture: endDrag,
      onBlur: () => {
        if (own && !own.pointer) {
          putBack(name, own.from);
        }
      },
      onKeyDown: (event: KeyboardEvent) => {
        if (own && event.key === "Escape") {
          putBack(name, own.from);
        } else if (event.key === " " || event.key === "Enter") {
          event.preventDefault();
          if (event.repeat || lift?.pointer) {
            return;
          }
          if (own) {
            drop(name, own);
          } else {
            pickUp(item);
          }
        } else if (own && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
          event.preventDefault();
          const to = own.to + (event.key === "ArrowUp" ? -1 : 1);
          if (!own.pointer && to >= 0 && to < ids.length) {
            move(name, steppedTo(own, to));
          }
        }
      },
    };
  }

  return (
    <>
      {/* Isolated, so that a lifted row stays under the phone's tab bar. */}
      <List ref={list} className="isolate">
        {shown.map((item, index) => {
          const own = lift?.id === item.id;
          const shift = lift ? shiftOf(lift, index) : 0;
          return (
            <ListRow
              key={item.id}
              {...item.row}
              className={cn(
                lift && !own && "transition-transform duration-(--duration-fast)",
                own && "relative z-10 rounded-lg bg-accent shadow-raised",
              )}
              style={shift === 0 ? undefined : { transform: `translateY(${shift}px)` }}
              before={
                <>
                  <Button
                    variant="ghost"
                    size="icon"
                    className={cn(
                      "touch-none text-muted-foreground",
                      handleRoom,
                      own ? "cursor-grabbing" : "cursor-grab",
                    )}
                    disabled={pending !== undefined}
                    {...handleProps(item)}
                  >
                    <GripVertical />
                  </Button>
                  {item.row.before}
                </>
              }
            />
          );
        })}
        {pending && (
          <ListRow
            {...pending}
            before={
              <>
                <span
                  aria-hidden="true"
                  data-slot="handle-room"
                  className={cn("w-(--control-h) shrink-0 pointer-coarse:min-w-11", handleRoom)}
                />
                {pending.before}
              </>
            }
          />
        )}
      </List>
      <div aria-live="assertive" className="sr-only">
        {heard}
      </div>
    </>
  );
}
