import type { Day, DeliverableWithState } from "@enzo/shared";
import { ListRow, StatusLabel } from "@enzo/ui";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { dayRange, shortDay } from "../days.ts";
import { states } from "./statuses.ts";

type DeliverableRowProps = {
  deliverable: DeliverableWithState;
  today: Day;
  /** The box that finishes it. */
  before?: ReactNode;
  /** Its menu, after its state. */
  menu?: ReactNode;
};

/** A deliverable in a list: its name, which links to its own screen, its dates and its state. */
export function DeliverableRow({ deliverable, today, before, menu }: DeliverableRowProps) {
  const { id, title, startDate, dueDate, finishedOn, state, dueAfterGoalTarget } = deliverable;
  const dates = dayRange(startDate, dueDate, today);
  return (
    <ListRow
      before={before}
      title={
        <Link to="/deliverables/$deliverableId" params={{ deliverableId: id }}>
          {title}
        </Link>
      }
      detail={dueAfterGoalTarget ? `${dates} · Due after the goal's target date` : dates}
      finished={state === "finished"}
      after={
        <>
          <StatusLabel
            status={states[state]}
            detail={finishedOn ? shortDay(finishedOn, today) : undefined}
          />
          {menu}
        </>
      }
    />
  );
}
