import { Ban, Pencil, Plus } from "lucide-react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { Button } from "../button/Button.tsx";
import { List, ListRow } from "../list-row/ListRow.tsx";
import { Menu } from "../menu/Menu.tsx";
import { ProgressBar } from "../progress-bar/ProgressBar.tsx";
import { RunningMark, StatusLabel } from "../status-label/StatusLabel.tsx";
import { Card, CardBody, CardGrid, CardNote, CardStack, CardSubheading } from "./Card.tsx";

/** The menu of a goal's card. Its items do nothing here. */
function GoalMenu({ title }: { title: string }) {
  return (
    <Menu
      label={`Open the menu for ${title}`}
      items={[
        { label: "Edit goal", icon: <Pencil />, onSelect: () => {} },
        { label: "Drop goal", icon: <Ban />, onSelect: () => {} },
      ]}
    />
  );
}

export const cardGallery: GalleryEntry = {
  name: "Card",
  summary:
    "The box a screen's content sits in, with an optional title, caption, status, actions and footer.",
  examples: [
    {
      label: "Title and caption, with lines that reach the edges",
      render: () => (
        <div className="w-full">
          <Card title="Tasks" caption="2 of 6 done">
            <ul className="divide-y border-t">
              <li className="px-3 py-2 text-ui md:px-4">Write 800 words of chapter 3</li>
              <li className="px-3 py-2 text-ui md:px-4">Run 8 km at an easy pace</li>
              <li className="px-3 py-2 text-ui md:px-4">Book the Spanish exam</li>
            </ul>
          </Card>
        </div>
      ),
    },
    {
      label: "Title only, with a body",
      render: () => (
        <div className="w-full">
          <Card title="This week">
            <CardBody>
              <p>14 of 24 tasks done so far.</p>
              <p>Not yet frozen.</p>
            </CardBody>
          </Card>
        </div>
      ),
    },
    {
      label: "No heading row",
      render: () => (
        <div className="w-full">
          <Card>
            <CardBody>
              <p>Chapter 3 draft moved from 12 Jan to 19 Jan.</p>
            </CardBody>
          </Card>
        </div>
      ),
    },
    {
      label: "One row and no heading",
      render: () => (
        <div className="w-full">
          <Card aria-label="Work clock">
            <List>
              <ListRow
                title={<a href="#work">Clocked in since 13:05</a>}
                detail="1h 37m this session · 5h 12m today"
                before={<RunningMark />}
              />
            </List>
          </Card>
        </div>
      ),
    },
    {
      label: "Caption wrapped below the title",
      render: () => (
        <div className="w-full max-w-64">
          <Card title="Finish the first draft of the book" caption="by 30 Apr">
            <CardBody>
              <p>3 of 7 deliverables finished.</p>
            </CardBody>
          </Card>
        </div>
      ),
    },
    {
      label: "A caption that is a link",
      render: () => (
        <div className="w-full max-w-80">
          <Card title="Goals" caption={<a href="#goals">2 active</a>}>
            <List>
              <ListRow
                title={<a href="#half-marathon">Run a half marathon</a>}
                detail={<ProgressBar done={2} total={5} label="Deliverables finished" />}
                after={<StatusLabel status="on-pace" />}
              />
              <ListRow
                title={<a href="#spanish">Pass the Spanish B1 exam</a>}
                detail={<ProgressBar done={1} total={5} label="Deliverables finished" />}
                after={<StatusLabel status="off-pace" />}
              />
            </List>
          </Card>
        </div>
      ),
    },
    {
      label: "A list, with a footer for the button that adds to it",
      render: () => (
        <div className="w-full">
          <Card
            title="Run a half marathon"
            caption="by 28 Mar"
            footer={
              <Button variant="ghost">
                <Plus />
                Add deliverable
              </Button>
            }
          >
            <List>
              <ListRow
                title="Buy race shoes"
                detail="4 to 10 Jan"
                finished
                after={<StatusLabel status="finished" detail="8 Jan" />}
              />
              <ListRow
                title="Run a 15 km race"
                detail="15 Feb to 7 Mar"
                after={<StatusLabel status="upcoming" />}
              />
            </List>
          </Card>
        </div>
      ),
    },
    {
      label: "Two lists, each under a small heading",
      render: () => (
        <div className="w-full">
          <Card title="Tasks" caption="0 of 3 done">
            <CardSubheading>Planned</CardSubheading>
            <List>
              <ListRow title="Run 8 miles" detail="Sat 16 Jan" />
              <ListRow title="Run 9 miles" detail="Sat 23 Jan" />
            </List>
            <CardSubheading>Unplanned</CardSubheading>
            <List>
              <ListRow title="Book a sports massage" detail="No day" />
            </List>
          </Card>
        </div>
      ),
    },
    {
      label: "A grid of cards, each with a linked title, a status, a menu and a note",
      render: () => (
        <div className="w-full">
          <CardGrid>
            <Card
              title={<a href="#half-marathon">Run a half marathon</a>}
              caption="by 28 Mar"
              status={<StatusLabel status="on-pace" />}
              actions={<GoalMenu title="Run a half marathon" />}
            >
              <CardBody>
                <CardNote>To prove I can train for something for three months.</CardNote>
                <ProgressBar done={2} total={5} label="Deliverables finished" />
              </CardBody>
            </Card>
            <Card
              title={<a href="#spanish">Pass the Spanish B1 exam</a>}
              caption="by 12 Jun"
              status={<StatusLabel status="off-pace" />}
              actions={<GoalMenu title="Pass the Spanish B1 exam" />}
            >
              <CardBody>
                <CardNote>To talk with Lucía's family in their own language.</CardNote>
                <ProgressBar done={1} total={5} label="Deliverables finished" />
              </CardBody>
            </Card>
          </CardGrid>
        </div>
      ),
    },
    {
      label: "A stack of cards, 720px wide at most",
      render: () => (
        <div className="w-full">
          <CardStack>
            <Card title="Days and weeks">
              <CardBody>
                <p>A day stays open until 12:00 the next day.</p>
              </CardBody>
            </Card>
            <Card title="Data">
              <CardBody>
                <p>Last backup Thu 14 Jan, 02:00.</p>
              </CardBody>
            </Card>
          </CardStack>
        </div>
      ),
    },
  ],
};
