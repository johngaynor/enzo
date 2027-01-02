# Design system rules

When to use each token and component. Hive's agents follow this file, so keep it beside the code and change it in the same pull request as the component. `CLAUDE.md` beside it says how to build one.

## Standing rules

- Screens in `apps/web` are built only from this package's components. No styling lives outside `packages/ui`.
- Each component has its own folder under `src/components/`, holding its code, its test and its gallery entry.
- Colour, type, spacing, radius and shadow come from the tokens in `src/tokens/`, never from a value typed into a component.
- Components take plain values. They know nothing about goals, deliverables, tasks or the server.
- Every control works by keyboard and shows a visible focus.

## What Enzo looks like

A calm console: warm graphite greys, compact rows, ink for data, and one racing red mark that means "you are here" everywhere but on the dial, Enzo's logo. Enzo shows facts. It never scores a day, celebrates or nudges.

## Words

- Plain, specific and calm: "Chapter 3 draft moved from 12 Jan to 19 Jan." No exclamation marks, emoji or praise.
- Sentence case everywhere, including buttons, labels and tabs. Nothing is in all caps.
- A button is a verb with its object: "Add task", "Freeze snapshot", "Delete goal".
- Counts read "4 of 7" in sentences and headline figures, and "4/7" in charts and tables.
- Dates put the day first: "Thu 14 Jan", "by 1 June", "4 to 10 Jan". Times use the 24-hour clock.
- A slip is a signed fact in the normal text colour: "+7 days".
- An empty value is an en dash, with the reason where there is one.

## Colour

- **Grounds:** `background` is the page. `card` and `popover` sit on it. `sidebar` is the navigation rail and the phone tab bar. `surface-sunken` is an inset well. `surface-frozen` is the ground of a frozen snapshot. `muted` is the ground of a question in a chat. `status-bar` is only the strip behind the phone's status bar. It is dark in light mode too, since iOS writes the time there in white.
- **Text has two levels:** `foreground` for names, values and headings, and `muted-foreground` for labels, dates, context and finished work. Nothing lighter.
- **`primary` is ink, not the accent.** It fills the one primary button on a screen, a checked box, the picked day in a date picker, the pressed rating in a rating row and the pressed choices in a choice picker.
- **`brand` is racing red and means where you are:** the focus ring, the active navigation mark, the in-progress deliverable, the running work session, the running recording, the today marker, the needle on a gauge. It is a small mark. It is never text, never a button fill and never a status. The one other meaning of red is on the `Dial`, where `needle` is effort near the limit.
- **`destructive` is a rose and is always words with an icon.** It is for delete actions and errors only. A late or missed item is never `destructive`.
- **Plan states** (`state-on-track`, `state-at-risk`, `state-off-track`, `state-done`, `state-paused`, `state-skipped`) describe a goal or deliverable against its dates, never a single day. Each shows with its icon and its word. Off pace is amber, never red.
- **`success`, `warning` and `info`** report on what the app did ("Snapshot frozen"), not on the person. `success` is also the colour of "Connected", and `info` on `info-subtle` is the look of a `Note`.
- **Data is ink.** One series is `mark` on `mark-muted`, except in day bars of one amount per day or per month and in a line chart, where it is `mark` alone, with nothing behind it. `baseline-band` is your own usual range, `tick` draws scales, other than that of a line chart, the target mark on a progress bar and the target line of a line chart, and `needle` is the one position mark on a chart, and is used nowhere else but on the `Dial`. `chart-1` to `chart-5` are only for comparing goals, and each series is labelled directly.
- **`border` is a decorative hairline,** and draws the scale of a line chart. `input` is the edge of a control, and the underline of a link in a detail list or a card's caption.

## Type

- One family, Inter. `font-mono` is for timestamps and identifiers only.
- Numbers are tabular everywhere, which the base styles set.
- `text-ui` is the working size: 13px in compact and 14px in comfortable. `text-xs` (12px) is the floor.
- `text-sm` (14px) is for what is read and typed in a chat, in both densities. Only the chat components use it.
- `text-display` (56px) is the one headline figure of a record or of a time clock, and `text-display-sm` (44px) is the same below 768px. `text-figure` (26px) is one of several figures, or one alone in a card or in a section of a record. All three are semibold, and only `Figure` uses them.
- One page title per screen (`text-2xl font-semibold`), with card headings at `text-lg font-semibold`. The one exception is the `h1` of a `FullPageMessage`, which is `text-lg font-semibold` too. The word "Enzo" of the `OpeningScreen` is also `text-2xl font-semibold`, and is no page title.
- Weights are 400, 500 and 600 only.

## Space and shape

- Spacing is Tailwind's 4px scale.
- `rounded-lg` for buttons, inputs, menus, toasts, notes, navigation items, the ground of a `current` row and a lifted row, `rounded-sm` for checkboxes, badges, chart bars and the focus ring of a link in a title, an eyebrow, a detail list or a card's caption, and `rounded-xl` for cards, popovers, dialogs, and the question and the box of a chat. `rounded-full` is for state dots, the dots of a line chart, rings and the buttons of a choice picker only.
- `rounded-md` is for a choice inside Tabs or a select's list, an item in a menu, and a link in a section navigation. `shadow-ring` is the thin edge of the picked one in Tabs and of the open one in a section navigation.
- Cards have a `border` hairline. Only menus, popovers, dialogs and sheets take `shadow-overlay`. A toast has a card's hairline and `shadow-raised`, and a lifted row has `shadow-raised`.

## Components

### Button

Starts an action.

- **One `primary` per screen,** for the thing the screen is for, such as "Add task". A screen may have none. An open dialog has one of its own, and so has a confirmation that isn't a delete.
- **`secondary` is the default,** for every other action.
- **`outline`** sits beside a `secondary` button when the two need telling apart. It is also a confirmation's other way out, such as "Drop goal". **`ghost`** is for quiet actions inside a row or a toolbar, and for "Cancel".
- **`destructive`** is for deleting. It shows its label in the `destructive` colour and has no fill. On a screen it opens a confirmation and never deletes at once. The one inside the confirmation is the one that does delete.
- **`size="icon"`** is a square button holding one icon, and needs an `aria-label`.
- The label is a verb with its object. A button never holds a value, a date or a count.
- To go somewhere, use a link. A button does something.

### Checkbox

Checks off a task or a deliverable, or turns a setting on.

- **It takes effect at once,** with no button to save it. For an action, use a button.
- **`label`** is the name of what it checks, such as "Run 6 miles". Only a screen reader hears it, so the name always shows beside the box too.
- **A checked box is `primary`,** never `brand`.
- In a `ListRow`, a checked box goes with `finished`, which mutes the title.

### Page layout

Puts the navigation around a screen: a rail on the left from 768px wide, and a tab bar with a top bar below that.

- **Every screen sits in one.** The web app's shell renders it once, around whichever screen is open.
- **It shows the `Dial` before the word "Enzo",** at 24px in the rail and 20px in the phone's top bar. The dial is at rest there, and a screen never adds another.
- **`items` are the places John goes every day,** such as Today and Goals. Five tabs on the phone, and the rail may hold one more, such as Mentals. That one has `railOnly`, which keeps it out of the tab bar, and no tab is marked while it is open.
- **`footItems` are for the rest,** such as Settings. They sit at the foot of the rail, and on the phone as icons at the top right.
- **A label is one word** in sentence case, and its icon is from Lucide.
- **An app imports its icons from `@enzo/ui`,** never from `lucide-react`. Add one that is missing to `src/icons.ts` and `src/index.ts`.
- **`link` is a link element with an address** and no content, class or `aria-current` of its own. The layout adds those.
- **`current` is the id of the item that the screen belongs to.** Leave it out when the screen belongs to none, such as a page that isn't found.
- **A screen brings no outer padding or width,** since the layout gives both, with the gap between the screen's parts.
- **The top bar stays at the top of the phone's screen,** and the tab bar at the bottom, while the screen scrolls between them. They keep clear of the phone's status bar and home indicator by themselves, so a screen adds no inset of its own. With the phone turned sideways, the layout keeps clear of its notch too.

### Dial

Enzo's logo: eleven rev ticks around a core.

- **One per screen, beside the word "Enzo".** The `PageLayout` already has it. A `FullPageMessage` shows the word alone. The `OpeningScreen` is the one place where the dial stands by itself, large, with the word under it.
- **Never smaller than 16px.** Its `className` gives its size, and it is 24px with none.
- **Red on the dial means effort near the limit.** This is the one place where `needle` is not a position on a chart.
- **It covers a load only in the `OpeningScreen`,** while the first screen loads. Everywhere else the `Loader` shows that something is loading.
- **`startup`** plays one rev, only in the `OpeningScreen`, and never loops. It lasts 3.57s, longer than `--duration-slow`, as only the Loader's loop also does. Under reduced motion it doesn't play, and the dial shows at rest.
- **A screen reader hears "Enzo".** Where the word stands beside it, hide the dial with `aria-hidden`, so that the name isn't read twice.

### Card

Groups a screen's content under a heading.

- **`title`** is a short name in sentence case, such as "Tasks". Leave it out only when the page title already names the content, or in a card of a single row whose own title says what it is, such as the work clock on Today. That card has an `aria-label` instead.
- **A `title` that is a link** is a plain link element with no class. The card gives it an underline on hover and the focus ring.
- **`caption`** is a count, a date or a `FrozenMark`, such as "2 of 6 done". It may be a link to the screen that it sums up, such as "4 active" to Goals, or name where the rest of what it lists is, such as "All snapshots": a plain link element with no class, which the card gives the focus ring and an underline that always shows. It is never a button.
- **`status`** is a `StatusLabel`, which stands after the caption, or two of them, such as a goal's status and its pace. Leave it out when the thing has no status.
- **`actions`** is a `Menu` for the thing that the card shows, such as a goal. It keeps the top right corner at every width, and the title, caption and status wrap beside it.
- **Text and other loose content go in a `CardBody`,** which has the card's padding. Below setting rows it draws a hairline above itself, as they do.
- **A `CardNote`** is a muted paragraph in a `CardBody` or in a section of a `FrozenRecord`, for the thing's context in John's own words, such as a goal's why in its card on Goals. Where it needs a label, use a labelled text. It may also be one plain fact about the thing, such as "Due after the goal's target date", or say what the `DetailList` under it counts, such as "How many check-ins named each contributor".
- **A `CardSubheading`** names one of several lists in a card, in a word or two in sentence case, such as "Planned" and "Unplanned". It goes straight into the card with its `List` after it. Leave it out with a list that has no rows.
- **Several cards of one kind go in a `CardGrid`,** such as the active goals. It sets them side by side where each has at least 480px, and in one column otherwise. Cards of different kinds go one under the other, without it.
- **The cards of a screen of settings go in a `CardStack`.** It sets them one under the other, 720px wide at most, and as wide as the screen on a phone.
- **A list goes straight into the card,** so that its lines run the full width. With nothing above it in the card, it draws no line at its top, where the card's edge is.
- **`footer`** is one `ghost` button under a hairline, for adding to what the card holds, such as "Add deliverable". Leave it out when there is nothing to add.
- Never put a card in a card.
- Its shadow is `shadow-raised`, never `shadow-overlay`.

### EmptyState

Says that a card or a screen has nothing to show.

- **One plain sentence** saying what there is none of, with a full stop: "No tasks planned for today." No praise and no nudge.
- **At most one `action`,** the next useful step. When it goes somewhere, such as "Open goals", it is a link styled with `buttonVariants()`.
- It goes straight into a `Card`, not in a `CardBody`, since it has padding of its own.
- **A card whose content can't be shown any more uses it too,** such as for a day that is frozen: "Yesterday is frozen. Nothing here can be changed." Its action is a link to where the content is now, such as "Open daily snapshot".
- **A screen that is loading or has failed uses it too.** Loading has the 24px `Loader` as its `mark`, says "Loading…" and has no `PageHeader`. A failed screen says the error's own message, with "Try again" as its action.
- **In a `ChatLayout` with nothing asked yet,** it stands with no card. It may then add a sentence with a few example questions in quotation marks, as plain text and never as buttons.
- **`mark`** is a `Loader` above the sentence, only while the content is loading. Leave it out otherwise.

### Loader

Shows that content is on its way, as a run of lit ticks that travels round the dial.

- **It goes in place, where the content is loading,** never in the navigation. It never stands in for the logo.
- **Travelling ticks mean a wait of unknown length.** They never fill, so they say nothing of how far along it is.
- **The Loader is for a wait, and a `ProgressBar` is for data,** such as how many deliverables are finished.
- **For a wait under about 300ms nothing shows.** The router's `defaultPendingMs` already does this for a screen.
- **`size`** is `small` (16px) beside a line of text, the default (24px) in a card, and `large` (48px) on an empty screen.
- **`label`** says what is loading, such as "Loading today". Only a screen reader hears it.
- **Its loop lasts 1.6s,** longer than `--duration-slow`, as only the `Dial`'s startup also does. Under reduced motion it stands still.

### Note

Says how a screen works right now, where John would otherwise not know, such as until when yesterday can be changed.

- **One or two plain sentences** of text, each with a full stop: "Yesterday stays open until 12:00 today, then it is frozen."
- **It goes under the `PageHeader`,** above the cards and never in one, first in the main column of a `Columns`. A screen has one at most.
- **In a `ChatLayout` whose conversation is full,** it stands after the last answer instead, in the place of the box, with a `secondary` button "New conversation" below it, which keeps what was typed in the box.
- **In a `ChatLayout` while the AI is off,** it stands in the place of the box too: "The AI is off, so nothing can be asked." Below it is a link "Open settings", styled with `buttonVariants()`. It goes before the note of a full conversation, which is then left out, and so is "Ask again".
- **Leave it out once it is no longer true,** such as when the day is frozen.
- **For what went wrong** use an `ErrorMessage`, and for what the app just did a toast.

### FullPageMessage

Says why no screen can be shown, in the centre of the whole window. The one use today is when the Mac Studio can't be reached.

- **It stands in place of the page layout,** never inside it, and brings the word "Enzo" and the page's `main` itself. For one screen that can't be shown, use an `EmptyState` inside the layout.
- **It keeps clear of the phone's status bar and home indicator by itself,** as the page layout's bars do.
- **`icon`** is from Lucide, such as `WifiOff`.
- **`title`** says what has happened in a few words, such as "Can't reach the Mac Studio". It is the page's one `h1`, at `text-lg` and not the `text-2xl` of a page title.
- **`children`** is a sentence or two on what that means and what to check.
- **`action`** is the one thing to do about it, a `primary` button such as "Try again".
- **`caption`** is a small last line that holds a time, such as "Last tried 09:41".

### OpeningScreen

Covers the whole window while Enzo opens: the dial at 96px, which revs once, with the word "Enzo" under it.

- **Once for each load of the page,** over the first screen while it loads. Moving to another screen never shows it. The `Loader` shows that wait.
- **It goes when its rev has ended and the first screen is ready,** or has failed. When the rev ends first, the dial stays at rest until then.
- **It shows for as long as it is rendered.** The app takes it away, and makes what is under it `inert` until then.
- **`onRevEnd`** is called once, when the rev has ended. That is at once under reduced motion, where the dial is at rest from the start, and after 5 seconds at the latest.
- **Nothing else goes on it:** no navigation, no progress and no other text. A screen reader hears "Opening Enzo".
- **It keeps the strip behind the phone's status bar dark by itself,** as a `FullPageMessage` does.

### PageHeader

The top of every screen.

- **One per screen,** since its title is the page's one `h1`.
- **`title`** is the name of the screen, or of the goal it shows.
- **`eyebrow`** is the small line above the title: a date, a period or the way back, such as "Thu 14 Jan". Leave it out when there is nothing to say.
- **The way back in an `eyebrow`** is a plain link element with no class, then a `ChevronRight`, then where John is now: "Today", the icon and "Wed 13 Jan". Where the way back has two steps, as from a deliverable to its goal and to Goals, each is a link with the icon after it. The header gives the link the focus ring and the `foreground` colour on hover, with no underline, and the icon its size.
- **`actions`** are buttons, or links where they go somewhere, with at most one `primary`. They wrap below the title when they don't fit beside it.
- **A `PageHeaderButton`** is a `secondary` button that is only its icon on the phone, below 768px, with the look of a `ghost` one. Use it where the icon says enough there, such as a plus for "New conversation". A screen reader still hears its `label`. Two can stand side by side. The last one is the last thing in the header, with no `caption` after it, since its icon lines up with the right edge of the content there.
- **`narrowOnly`** hides a `PageHeaderButton` from 1024px wide. Use it for one that opens what a wider window shows on the screen itself, such as "Past conversations".
- **`caption`** is a few small, muted words after the actions that say something about them, such as "Open until 12:00". It is never an action.

### Columns

Splits a screen into what it is for, in the main column, and secondary facts at the side.

- **The phone drops the side column,** below 768px, so nothing may be only there. Whatever is in it must also be reachable elsewhere.
- **`keepSide`** keeps it on the phone, below the main column. Use it where the side column holds what is nowhere else, such as the About card of a goal.
- On a wider window the side column sits to the right of the main one, or below it where both don't fit.
- **Leave out `side` when there is nothing for it.** The main column then stands alone, which sets a `Note` close above the card it is about. A screen that needs neither doesn't use it.

### Status label

Says what state something is in, by an icon and its word. The caller says which status it is.

- **A goal that is still running** is `on-pace` or `off-pace`, against its dates. Where its status shows too, as on its own screen, `active` stands before the pace. It stands alone in a record of what became of each goal, such as a quarterly snapshot, which has no pace.
- **A goal that is over** is `achieved`, `missed` when its date passed without it, or `dropped` when it was given up on purpose.
- **A deliverable** is `upcoming` before its dates begin, `in-progress` during them, `overdue` when they have passed and it isn't finished, and `finished` once it is done.
- **`connected`** is for the connection to the Mac Studio, never for a goal or deliverable.
- **`not-shared`** is for data that is kept on the Mac Studio and never sent to a model, in the row of Settings that says so.
- **`clocked-in`** is for a work session that is running, with when it began as its `detail`: "Clocked in since 13:05". A clock that isn't running has no status label.
- **`running`** is for that same session where it is a row in a list, beside its length. A finished session has no status label.
- **A `RunningMark`** is the ring alone, for the `before` of a row whose title already says that the clock runs: "Clocked in since 13:05". A screen reader doesn't hear it. The chat box's mic button shows it too while it records. Everywhere else the ring comes with its word, in a status label.
- Off pace and Overdue are amber, never `destructive`. The ring of In progress, of Clocked in and of Running is `brand`, and the words are not.
- **`detail`** is a short fact after the word, most often a date: "Finished 2 Jan". Leave it out when the row shows the date already.
- It is not a control. For an action, use a button.

### List row

Shows one task, deliverable, goal, conversation or work session in a list. A `ListRow` always sits inside a `List`, which draws the hairlines.

- **`title`** is the thing's name, as text or a link. A long one wraps. A link is a plain link element with no class, and the row gives it an underline on hover and the focus ring.
- **`detail`** is one line of context, such as "Carried over 1 time", or a `ProgressBar`.
- **`before`** is for a checkbox or a `RunningMark`. **`after`** is for a button, a status, a `ListRowValue`, or a `MoneyField` with a hidden label in a list of amounts to fill in, where the row's title shows the name. The caller brings these controls, and each works by keyboard and is named after its row: "Open the menu for Run 6 miles".
- **A `ListRowValue`** is a short figure in `after`, such as how long a work session was: "3h 35m". It goes after a status and before a menu, so that the figures of a list line up. It is data, so it is ink.
- **`afterWide`** is for a button before those in `after`, such as "Plan for today". The phone drops it, below 768px, so what it does must also be in the row's menu.
- **A drag handle** comes from a `SortableList`, never from the caller.
- **`finished`** mutes the title. It is never the only sign, so the row's box is checked too, or its status says so.
- **`current`** gives the row a `rounded-lg` ground of `sidebar-accent` between its hairlines, which stay straight, for the thing that is open beside the list. Its link then has `aria-current` too, which a router link sets itself.
- **`oneLine`** cuts a long title with an ellipsis. Use it only where the whole text shows once the row is chosen, such as the first question of a conversation.

### Date change row

Shows one time that a date was changed, such as a goal's target date: what moved and how far, over when.

- **It goes in a `List`,** one row for each change. Nothing in it can be pressed. For a task, deliverable or goal, use a list row.
- **`text`** is one sentence with both dates and a full stop: "Target date moved from 14 Mar to 28 Mar."
- **`slip`** is how far it moved in days, always signed: "+14 days", "+1 day", or "−7 days" for an earlier date, with a minus sign and not a hyphen. It is a fact in the normal text colour, whichever way the date moved, and never takes a state colour.
- **`time`** is when it was changed, always with its year: "Changed 6 Dec 2026, 19:42".

### Amount row

Shows one amount with its name, over a bar where it has a target, such as the hours worked in a past week.

- **It goes in a `List`,** one row for each amount. Nothing in it can be pressed. For a task, deliverable or goal, or for a length beside a menu, use a list row.
- **`name`** says what the amount is of, such as the week "4 to 10 Jan".
- **`amount`** stands at its right, in the words of the caller: "41h 10m of 40h", or "22h 30m" with no target. Pass "–" when it is empty.
- **`bar`** is a `ProgressBar` with a `target`, across the full width under both, whose `valueText` is the same as `amount`. Leave it out when there is no target.
- **`dayBars`** is small `DayBars` of the days that the amount is the sum of, under the bar, or under the line when there is no bar. Use it in a record, such as for each week of a monthly snapshot. Leave it out in a side column, and for a week that the month's edge cuts.
- **In a `FrozenRecord` the row has no side padding,** since each section of the record has its own.
- **It is data, so it is ink,** and looks the same under, at and over the target. It has no word for either.

### Level row

Shows one rated entry, such as a check-in of the day: when it was, how high it was rated, and a few words on it.

- **It goes in a `List`,** one row for each entry. For a task, deliverable or goal, use a list row. To ask for a rating, use a rating row.
- **`time`** is on the 24-hour clock with two digits for the hour, such as "07:15", so that the rows line up.
- **`label`** is what is rated, such as "Stress". Only a screen reader hears it.
- **`level`** is a whole number from 1 to 5. The row shows it as a level meter and as the number.
- **`lines`** are up to three short texts, one under the other, such as "Adding: Work". A long one wraps. Leave it out when there is nothing to say.
- **`after`** is a `Menu`, named after the row: "Open the menu for the check-in at 14:20". Leave it out when nothing can be done with the entry.
- **It is data, so the level is ink** at every number. None is good or bad.

### Sortable list

A list whose rows John puts in his own order, such as today's tasks. It brings its own `List`, `ListRow`s and handles.

- **Use it only where the order is John's to choose** and is saved. For any other list, use a `List`.
- **It goes straight into a `Card`,** as a `List` does.
- **`items`** are the rows, first to last. Each has an `id`, a `name` and a `row`, which is what a `ListRow` takes: `title`, `detail`, `before`, `after` and `finished`.
- **`name`** is the thing's name as plain text. The handle is named after it, "Move Run 6 miles", and a screen reader hears it with each place: "Run 6 miles, 2 of 6".
- **`onReorder`** gets every id in the new order, once for each drop that changed it. The screen shows that order at once, without waiting for the server, and puts the old one back when the server refuses. The list goes back by itself a moment after the drop if the screen doesn't take the new order.
- **By mouse or finger,** the handle alone drags the row, so a finger anywhere else still scrolls the page.
- **By keyboard,** Space or Enter on the handle picks the row up and drops it, and the up and down arrows move it. Escape puts it back, and so does leaving the handle.
- **The lifted row** sits on `accent`, above the others.
- **`pending`** is a row that isn't saved yet, such as a task just added. It takes what a `ListRow` takes, shows after the others with no handle, and while it is there every handle is disabled, since an order can't name it.

### Setting row

Shows one setting: its name and caption on the left, and its control on the right, or below them where both don't fit.

- **It goes straight into a `Card` with a title,** not in a `CardBody` or a `List`, since it has its own padding and hairline.
- **`name`** is the setting in a few words, in sentence case, such as "Export". A long one wraps.
- **`caption`** is one plain sentence on what the setting does. Leave it out when the name says it all.
- **`children`** is the one control, or a `StatusLabel` or plain text where there is nothing to change.
- **A moment that the row states goes in a `SettingTime`,** such as "Last backup Thu 14 Jan, 02:00". Where there is none yet, the row has an en dash and the reason in plain text: "– No backup made yet".
- **How many things the list under the row holds goes in a `SettingCount`,** such as "8 in the list". It is small and muted, as the caption is.
- **The caller names the control for a screen reader,** since the row doesn't. A button's own label does, such as "Export data". Any other control takes the setting's name as its label.
- **A `TextField` in a row saves on Enter and on leaving it,** with no button, and only when its value has changed. What is wrong with the value is the field's `error`. Why the server refused it goes in an `ErrorMessage` above the rows, and the field keeps what was typed.
- **A secret, such as a key, is the exception.** The row never shows it, so it has a `SettingValue` that says "Set" or "Not set", then a `TextField` of type `password`, then a `secondary` button such as "Save key". It saves by the button or Enter, and never on leaving the field. The field is empty again once the secret is saved. Leaving the screen before that stays once, and the field says that it isn't saved, or that it may not be when the save got no answer. While the value is "Set", a `destructive` button such as "Remove key" comes last, and opens a confirmation.
- For a task, deliverable or goal, use a list row.

### Progress bar

Shows how many of a set are finished, such as the deliverables of a goal, or an amount against a target, such as the hours worked in a week.

- **It always shows its count,** "2 of 5", and never a percentage. The one exception is a bar with a `target`, which shows no count: the screen puts the words as text above it.
- **`label`** says what is counted, such as "Deliverables finished". Only a screen reader hears it.
- **It is data, so it is ink,** and takes no state colour. A status beside it says whether the goal is on pace.
- Over the total the bar stays full, and the count still gives the real numbers: "7 of 5".
- **`target`** is for an amount that may go over what was aimed for, not for a set to finish. It is a thin `tick` mark on the bar, which the ink can run past.
- **`valueText`** comes with every `target`. It is what a screen reader hears, in the same words as the text above the bar, such as "41h 10m of 40h".
- **With a `target`, `total` is where the bar ends.** It is above 0 and no smaller than the target. Leave room past the mark, such as 50 hours for a target of 40 or 45.
- **The colours are the same under, at and over the target,** since neither is good or bad.

### Level meter

Shows a rating of 1 to 5 at a glance in a row, as five small marks with the first ones filled. For how many of a set are finished, use a progress bar.

- **The number always shows as text beside it,** since the marks alone are hard to count. A level row brings the number itself, and anywhere else the screen does.
- **`label`** says what is rated, such as "Stress". Only a screen reader hears it, followed by "3 of 5".
- **`level`** is a whole number from 1 to 5. Something that isn't rated has no meter.
- **It is data, so it is ink,** the same at every level. No level has a good or bad colour.
- It only shows a rating. It is not a control.

### Frozen record

Shows a record that freezes, such as a snapshot, and says whether it can still change. Once it is frozen it sits on `surface-frozen`, and until then on `card`.

- **Use it only for a record that freezes.** For everything else, use a card.
- **`frozenAt` and `freezesAt`** are text from the caller, a day and a 24-hour time such as "Mon 11 Jan, 12:00". Leave out `freezesAt` when the screen says it elsewhere.
- **`heading`** is shown as it is, so it brings its own text style and heading element.
- **Each child is one section,** with its own padding and hairline, so it needs no `CardBody`.
- **A `FrozenRecordTitle`** heads a section that isn't a fact list, such as "Tasks by day" over its day bars. It goes in the same child as what it heads, since each child is a section. A fact list brings its own title.
- Never put a `FrozenRecord` in a card.
- **`FrozenMark` stands alone** in a card's `caption` where the card isn't the record itself, as for yesterday.
- The mark is words with an icon, never colour alone. It is not a control.

### Timeline

Shows what runs when over a month or a few, such as a quarter, and where today falls in it.

- **Use it for things with a first and a last day,** such as deliverables. For how many are finished, use a progress bar.
- **It goes straight into a `Card`,** not in a `CardBody`, since it has padding of its own.
- **`label`** says what the timeline shows, such as "Deliverables by date". Only a screen reader hears it. **`heading`** is the text over the names, such as "Deliverables".
- **Days are text** in the form `2027-03-10`. `from`, `to` and a bar's `start` and `end` are all included. The screen makes sure that each, and a bar's `movedFrom`, is a real day and that none ends before it starts.
- **`scale`** is what each column is. Leave it out for months, such as for a quarter. Use `"weeks"` to look at one month: each column is a week from Monday to Sunday, headed by its first day in the range, such as "4 Jan". A week with only one or two days in the range has no heading, since it wouldn't fit.
- **`today`** comes from the screen. It is marked by a `needle` line with its day, and not at all when it is outside the range.
- **A row's `name`** is text or a link, on one line. A long one is cut, and the whole name must show where the link goes.
- **`status`** is a `StatusLabel`. The phone hides it, so nothing may be only there.
- **A bar's `label`** is the name of what runs. Only a screen reader hears it, with the bar's state and days.
- **A bar's `state`** gives its colour: `in-progress` is `brand`, `overdue` is amber and never red, `finished` is `mark-muted`, and `upcoming` is an empty box. The legend is always there, since it gives each colour its word.
- **A bar with no `state`** is a thin `tick` line. Use it for the span of a group. Neither the line nor what a screen reader hears says how the group is doing, and the phone hides its `status`, so the screen must say that somewhere else too, such as on the page that the name links to.
- **A bar's `link`** is a link element with an address and no content or class of its own, as in the stepper. It goes where the row's `name` goes. Keep the name a link too, since a short bar is a narrow target. A bar with no `link` can't be pressed, and a thin line takes none.
- **A row's `target`** is the one day that it is meant to be reached, such as a goal's target date. It is an ink diamond at the end of that day, and isn't drawn when the day is outside the range. The legend names it when a row has one.
- **`level`** is for a list in two levels, such as goals over their deliverables: `group` for a row that heads the ones under it, and `item` for each of those. Leave it out where no row heads another. It is only a look, so a screen reader hears one flat list.
- **A bar's `movedFrom`** is the day it was due before its due date moved. It is an ink tick at the end of that day, heard after the bar's days and named in the legend. Leave it out when the date never moved.
- **A bar that runs past the range is cut,** with square corners. One outside it isn't drawn, and its row stays.
- On a narrow window it scrolls sideways inside itself, names included.

### Day bars

Compares the days of a week, each as a bar of what was done out of what was planned, or of one amount, such as hours worked. Or compares the months of a year, each by one amount. For one set, such as the deliverables of a goal, use a progress bar.

- **Use one amount per day** where nothing was planned to compare it with. Each day then has an `amount`, in any unit, and a `text` from the caller that says how it reads, such as "8h 05". The tallest day fills the height. Never mix the two kinds of day.
- **Use months** to compare the months of a year, such as the savings rate for each. A month goes in `day` in the form `2026-12`. It has one amount and its `text`, never done out of planned. Never mix days and months.
- **`label`** says what is counted, such as "Tasks done out of tasks planned" or "Hours worked". Only a screen reader hears it, followed by every day's numbers. It hears a month with its year, such as "Dec 2026 33%".
- **Days are text** in the form `2027-01-04`, in the order they are shown.
- **`today`** comes from the screen. Without it, or when it isn't among the days, as in a week that is over, no day is marked. With months it is the month to mark, which need not be the current one, so a screen reader hears "marked" and not "today".
- **`size="small"`** is for a side column, such as "This week" on Today. It is also for hours in a snapshot, where "10h 05" has to fit under each bar on a phone. Done out of planned shows no counts there, so the week's total stands in words beside it. One amount per day does show its text there.
- **Twelve months on a phone need `size="small"`,** since the default has no room for them there. Each then reads "D" below 768px and "Dec" from there. Its text has room for two or three characters, so name the unit beside the title, such as "in percent", and not in each text.
- **A day with nothing planned or done has no bar,** and its count is an en dash. So is the text of an amount of 0, which a screen reader hears as "none". When more was done than planned the bar is full, and the count gives the real numbers: "7/5".
- **It is data, so it is ink.** Only the mark of today, or of the marked month, is red, a `needle` line under its bar.

### Line chart

Shows one amount over time, such as net worth by month, as a line over a scale.

- **Use it for one amount over a row of periods.** For the days of a week compared with each other, use day bars. For one amount against one target, and not over time, use an amount row with a progress bar.
- **It goes in a `CardBody`,** since it has no padding of its own. It fills the width.
- **`label`** says what the amounts are of, such as "Net worth". A screen reader hears it, followed by every period with its amount and its target. It shows only in the key of a chart with a target.
- **`periods`** are in order, at least one. Each has a short `label`, such as "Jan", which shows under its place. Below 768px only every second one shows, counted back from the last.
- **A period's `amount` and `text` go together.** The amount is in any unit, and the text says how it reads, such as "$84,200.00". Only a screen reader hears the text, so an amount that John must read exactly also shows elsewhere, such as the latest in a `Figure`.
- **Leave out both for a period with no amount,** such as a month that isn't finished. The line then has a gap, and a screen reader hears "none". Never pass 0 for it, since 0 is an amount and is drawn. An amount with a gap on both sides is a small ink dot.
- **Give a period's `target` and `targetText`** when there was an amount aimed for in each period, such as the net worth aimed for by month. They go together, like `amount` and `text`, and a dashed `tick` line joins them under the ink. Leave out both for a period that had no target, which leaves a gap. A target with a gap on both sides is a small `tick` dot. A period can have a target and no amount, such as a month still to come.
- **The key shows only with a target.** It names the ink line by the `label`, the dashed line as "Target" and the red dot by **`latestLabel`**, such as "Latest finalised month". Without one it says "Latest".
- **The colours are the same over and under the target,** since neither is good or bad.
- **`scale`** is three or four lines, each with its `value` and a short `label`, such as "80k". No two have the same value. Pick round values around the amounts and targets. One outside them still shows, since the chart makes room for it.
- **It is data, so it is ink.** Only the dot on the last amount is red, in `needle`.

### Figure

Shows a count large over its label, such as "14 of 24" over "Tasks done".

- **`size="large"`** is for the one headline of a record, such as a snapshot, and a `TimeClock` brings its own. The default is for one of several side by side, or for one alone in a card or in a section of a record, over its bar, such as the week's hours on Work and in a weekly snapshot, or over a list of what it is the sum of, such as the month's hours in a monthly snapshot.
- **`value`** is written by the caller, as "14 of 24" or a number. Pass "–" when it is empty.
- **`label`** says what is counted, in sentence case, such as "Tasks done". Under the headline of a record, or alone in a card or in a section of a record, it may read on from the value in lower case: "4 of 6" over "tasks done".
- **`eyebrow`** is the small line above the value. It names the record and its period, such as "Weekly snapshot · 4 to 10 Jan". Leave it out when there is nothing to say.
- **It is data, so it is ink,** and takes no state colour.
- **Several figures of one record go in a `FigureRow`,** such as the counts of a day. It sets them side by side, each at least 132px wide, and wraps those that don't fit.

### Time clock

Shows whether John is clocked in and the time worked, as one large figure, with the button that clocks in or out at its right, or below it where both don't fit.

- **It goes straight into a `Card`,** not in a `CardBody`, since it has padding of its own. A screen has one.
- **`status`** is a `StatusLabel` `clocked-in` while a session runs. Otherwise it is plain text with no icon, which the clock mutes: "Clocked out at 17:50" or "Not clocked in".
- **`value`** is a length in hours and minutes, always with two digits for the minutes, such as "1h 05m" or "0h 45m". Pass "–" when there is none.
- **`label`** reads on from the value in lower case: "this session · 5h 12m today", "worked today, in 2 sessions" or "no sessions today".
- **`action`** is one `Button` with its icon: "Clock in" with `Play`, or "Clock out" with `Square`. It is `primary` where clocking is what the screen is for, and disabled while a press is being saved and for a moment after, so that a double press doesn't undo itself.
- **It is data, so it is ink.** Only the ring of the status is red, and no length is good or bad.

### Fact list

Shows a few facts to read, such as the tasks done on a day, each a name with a muted detail at the right.

- **Use it in a record,** such as a snapshot, where nothing can be pressed. For things that John opens, checks off or moves, use list rows in a card.
- **`title`** says what the facts have in common, in sentence case, such as "Carried over or moved".
- **A fact's `detail`** is what there is to say of it, such as "Moved to Thu 14 Jan" or what it belongs to. Leave it out when there is nothing to say.
- **A fact's `slip`** is how far a date in its detail moved, always signed: "Due 7 Feb to 14 Feb" and then "+7 days". It is in the normal text colour, whichever way the date moved, and never takes a state colour. Leave it out when no date moved.
- **`empty`** stands in place of the list when there are no facts. It is an en dash and what there is none of, with no full stop: "– No tasks done".
- **Several lists of one record go in a `FactColumns`.** It sets them side by side where each has at least 280px, and in one column otherwise, as on the phone.

### Table

Shows several facts about each of a few things, such as the progress, pace and target date of each goal, under a heading for each column.

- **Use it to read and compare,** where nothing can be pressed. For one fact about each thing, use a fact list. For things that John opens, checks off or moves, use list rows in a card.
- **`label`** says what the table shows, such as "Goals and how they stand". Only a screen reader hears it. The table brings no heading, so in a `FrozenRecord` a `FrozenRecordTitle` stands over it.
- **`columns`** are the headings, each a word or two in sentence case, such as "Target date". No two are the same.
- **A row's `cells`** are one for each column: short text, a `StatusLabel` or a `TextWithSlip`. The first is the thing's name. It wraps, and is at least 168px wide. The others stay on one line.
- **A `TextWithSlip`** is for a cell that says a date moved: "Target date 14 Mar to 28 Mar" and then "+14 days". Its `slip` is always signed and looks as it does in a fact list, in the normal text colour, whichever way the date moved.
- **An empty cell** is an en dash, and a count reads "2/5".
- **`empty`** stands in place of the table when there are no rows. It is an en dash and what there is none of, with no full stop: "– No goals".
- On a narrow window it scrolls sideways inside itself, names included, and takes the focus so that the arrow keys scroll it too.

### Detail list

Shows labelled facts about the one thing that a card is about, such as a goal's target date, each a muted label with its value at the right.

- **It goes in a `CardBody`,** or in a section of a `FrozenRecord`. For a list of things, such as the tasks done on a day, use a fact list.
- **`label`** is a short noun in sentence case, such as "Target date". No two in one list are the same.
- **`value`** is short text, such as "Sun 28 Mar", or a link. A link is a plain link element with no class, and the list gives it the focus ring and an underline that always shows, since the values beside it are plain text.
- For a sentence or more, use a labelled text.

### Labelled text

Shows a paragraph to read under a small label, such as a goal's why.

- **Use it among other facts,** as in the About card of a goal, where the text needs its label to say what it is. Where the place makes that plain, use a `CardNote`.
- **`label`** is a word or two in sentence case, such as "Why".
- **`children`** is the text in John's own words. Leave the whole part out when there is none.

### Count list

Shows a few counts to read, one under the other, such as how yesterday stands so far. Each is a muted label with its count at the right.

- **Use it in a `CardBody` of a narrow card,** such as one in the side column. For the counts of a record side by side, use figures. For things with names, such as the tasks done, use a fact list.
- **It brings no heading.** The card's `title` says what the counts are of.
- **A `label`** says what is counted, in sentence case, such as "Carried over to Thu 14 Jan". No two in a list are the same.
- **A `count`** is a number. The list writes 0 as an en dash itself.
- **`caption`** is one small, muted sentence under the counts that says something about them all, such as "Freezes Thu 14 Jan, 12:00." Leave it out when there is nothing to say.

### Text field

Asks for one line of text, such as the title of a task.

- **`label`** is a short noun in sentence case, such as "Title", and is always given. Add "(optional)" where the field may stay empty.
- **`hideLabel`** keeps the label for a screen reader only. Use it only where the field's place makes its purpose plain, such as adding a task on Today, or where the name shows beside it, as in a setting row. A placeholder never stands in for the label.
- **`hint`** says what John needs to know before he types.
- **`error`** says what is wrong and how to put it right, in one plain sentence with a full stop: "Enter a title." It shows under the hint and doesn't replace it. The screen decides when there is one.
- **`unit`** is what a short number in a setting row is counted in, such as "hours a week". It stands muted after the input, which is then narrow with its text at the right, and a screen reader hears it with the field. The hint and the error keep the whole width.
- It fills the width of what it sits in. A `className` goes around the label, field, hint and error together.

### Money field

Asks for an amount in dollars and cents, such as the balance of an account at the end of a month.

- **Use it for an amount of money,** or a percentage beside such amounts. For a number in a setting row, such as hours a week, use a text field with a `unit`.
- **`value` is text,** and `onValueChange` gives it just as it was typed. The screen checks and rounds it.
- **`unit`,** such as "%", stands muted after the field in place of the dollar sign before it. A screen reader hears either with the field.
- **`label`, `hint`, `error` and `className`** work as they do on a text field.
- **`hideLabel`** is for where the name shows beside it, as in a list row. The field then stands at the right, and a long hint or error wraps under it. Under a visible label it stands at the left.
- **The placeholder** is "0.00", or none with a `unit`, unless the screen gives another.

### Quick add

Adds one thing to a list by its title alone, such as a task on Today. It is a text field and its button, on one line at every width unless it has `controls`.

- **Use it where the title is all that is needed,** or the title and one choice that has a good first pick, such as the day of a deliverable's task. To ask for more, such as a goal's target date, use a dialog.
- **It goes under the `PageHeader`,** above the cards, or in a `CardBody` at the top of the card that it adds to.
- **In a card of settings that keeps a list under other rows,** such as the stress contributors in Settings, it goes in a `CardBody` under that list, and its button is `secondary`.
- **Its button is the screen's one `primary`.** Where the screen has another, such as "Finish deliverable", set `submitVariant` to `secondary`.
- **`controls`** is that one choice: a `Select`, with a `DatePicker` after it while "Pick a day" is picked. Each has `hideLabel`. They stand between the field and the button. On the phone, below 768px, the field has a line of its own and they go under it. On a wider window, the field and the controls share the line equally, and what doesn't fit wraps. They need no `className`.
- **`label`** says what the field adds, such as "New task for today". Only a screen reader hears it, so **`placeholder`** says the same as an invitation: "Add a task for today".
- **`submitLabel`** is a verb with its object, such as "Add task". The button brings its own plus icon.
- **The screen holds the `value`,** and empties it in `onSubmit`, which Enter and the button both call.
- **`error`** works as it does on a text field. The screen decides when there is one. It is also where a refused title says why, and the title then goes back in the field.
- **`pending`** is for while the last one is being saved. The button is disabled and Enter does nothing, and the next title can be typed already.

### Text area

Asks for a few sentences, such as a goal's why or a deliverable's notes.

- **Use it where the answer may run past one line.** For a name or a title that fits on one, use a text field.
- **`label`, `hideLabel`, `hint`, `error` and `className`** work as they do on a text field.
- **It is 3 rows tall.** Set `rows` to suit the answer you expect. John can drag it taller but not wider, and it doesn't grow as he types.

### Select

Picks one from a short list, such as the goal that a deliverable belongs to.

- **Use it** for a list that can grow, has long labels or is seldom changed, such as a deliverable's goal or the day the week starts on.
- **Use a row of tabs instead** for two to four short choices that John switches between often, such as daily, weekly, monthly or quarterly.
- **`label`** is a short noun in sentence case, such as "Goal", and is always given. **`hideLabel`** keeps it for a screen reader only. Use it only where the name shows beside the select, as in a setting row, or in the `controls` of a quick add.
- **`placeholder`** says what to pick while nothing is picked, such as "Pick a goal". It never stands in for the label.
- **A choice that may stay empty** has an option that says so, such as "None", since a pick can't be cleared.
- It fills a form, and at the end of a row it is as wide as its content, so it needs no `className` for either. A `className` goes around the label and the control together.

### Date picker

Asks for one day, such as the target date of a goal. It shows the day, and opens a month to pick another from.

- **`label`** is a short noun in sentence case, such as "Target date", and is always given. **`hideLabel`** keeps it for a screen reader only. Use it only in the `controls` of a quick add.
- **`today`** comes from the screen, since the picker never asks what the time is. It is always a real day.
- **Days are text** in the form `2027-03-10`, both in `value` and in what `onValueChange` gives. With an empty `value` it shows "Pick a day".
- **The year shows only when it isn't this one:** "Thu 14 Jan", and "Fri 14 Jan 2028".
- **The picked day is `primary`,** and today has a small `brand` mark under it.
- A pick takes effect at once and closes the month.
- **`error`** works as it does on a text field: "Pick a target date."
- It fills the width of what it sits in. A `className` goes around the label, field and error together.

### Time field

Asks for a time of day, such as when a work session started. It is the device's own time field, with Enzo's edge, label and error.

- **Use it for a time on the clock,** and not for a length such as "1h 05m". It asks for no day, so where the day can differ, a `DatePicker` stands before it.
- **`label`** is a short noun in sentence case, such as "Start time", and always shows.
- **Times are text** in the form `13:05`, on the 24-hour clock, both in `value` and in what `onValueChange` gives. Empty text is no time, and is also what a half-filled field gives.
- **The device decides how the time looks** in the field and while it is picked, so a device set to a 12-hour clock shows "01:05 PM". Everywhere else, Enzo writes the 24-hour clock itself.
- **`error`** works as it does on a text field: "Enter a start time."
- It fills the width of what it sits in. A `className` goes around the label, field and error together.

### Rating row

Asks for a rating from 1 to 5, such as stress right now. Five buttons, with at most one pressed.

- **`label`** always shows. It says what is rated and which end is which: "Stress right now, from 1 (lowest) to 5 (highest)".
- **`name`** is what is rated, in a word, such as "Stress". A screen reader hears it in each button: "Stress 4 of 5".
- **`value`** is `null` until a number is pressed. A rating can be changed, but not cleared.
- **The pressed button is `primary`,** whichever number it is. No rating is good or bad.
- **`disabled`** is for a rating that can't be changed right now, such as while it is being saved. All five fade and none can be pressed, and the pressed one still shows.
- **A press saves nothing.** It gives `onValueChange` the number, and the screen saves it with a button of its own.
- Below 768px the five share the full width.

### Choice picker

Asks for any number of choices out of a few that all show at once, or none, such as what is adding to stress. A button for each, which a press turns on and the next press turns off.

- **Use it for several choices** out of a few with short names. For only one, use a select or tabs.
- **`label`** always shows. It says what is asked: "What is adding to it".
- **`choices`** are the names, each a word or two in sentence case, such as "Work". No two are the same. They wrap onto more lines where they don't fit.
- **`value`** is the pressed names, and `onValueChange` gets the whole new list on each press, in the order the choices are shown.
- **A pressed button is `primary`,** whichever choice it is. No choice is good or bad.
- **A press saves nothing.** The screen saves the list with a button of its own.
- **`unavailable`** names the choices that can't be pressed now. Each is faded and stays in its place, and one that was pressed already stays pressed and in the list.

### Error message

Says why the server refused something, beside what John was doing, such as a save in a dialog.

- **`children`** is the server's own sentence, as it came. When no answer came, it is the screen's own, and says what may have happened.
- **It is the last thing in the body of a dialog,** under the fields. It goes when John saves again.
- **Where no dialog is open any more,** as after a refused drop, it goes under the `PageHeader`, above the content. It stays until the next write.
- **For a change in a row that was taken back,** it goes in that list's card, in a `CardBody` between the heading and the list. It first names what failed, and then gives the server's sentence: "Call the dentist couldn't be checked off. That day is frozen." It stays until the next write, with one for each that failed. When that card is gone, since its list is empty, it goes in the card of the `EmptyState` that took its place, above it, or under the `PageHeader` where there is none.
- **For a change to a row that was made in a dialog,** it names what failed in the same way, and shows in the dialog alone.
- **For something asked for in a card of settings,** such as an export, it goes in that card, in a `CardBody` between the heading and the rows. It names what failed, and then gives the server's sentence. It stays until the next press.
- **For a question in a chat that got no finished answer,** it goes under what was written of the answer, and stays there. After the last question, a `secondary` button "Ask again" stands below it. A sentence that says how things are now, such as "The AI is off. Turn it on in Settings.", gives way to one about the past once it is no longer true: "The AI was off, so there is no finished answer."
- **What is wrong with one field** is that field's `error` instead.
- **It looks like a field's error,** words with an icon in `destructive`, and a screen reader announces it when it shows.
- It is never a toast, since a toast goes by itself.

### Menu

Holds the actions of a row or a card behind one small button at its end.

- **Use it for two or more actions** on one thing, such as a task. One action alone is a button.
- **`label`** names the button after its row, or after the card's title, such as "Open the menu for Run 6 miles". Only a screen reader hears it.
- **An item is a verb with its object,** such as "Edit task", with an icon from Lucide. Its `onSelect` runs once, and the menu closes.
- **The `destructive` item is the last one,** and there is at most one. It brings its own bin icon, and a hairline parts it from the items above.
- **A destructive item opens a confirmation and never deletes at once.**
- It goes in the `after` of a `ListRow` or a `LevelRow`, or the `actions` of a `Card`, and its list opens inwards from the end of the row.

### Tabs

Switches between two to four views or looks that all show at once, such as Dark and Light. One is always picked.

- **`label`** names the set, such as "Period". Only a screen reader hears it.
- **Each choice is one word** in sentence case, such as "Weekly".
- **`onValueChange`** gets the new value. A screen that keeps its view in the address changes it there.
- It shows no panel of its own. The screen shows what the picked choice stands for.
- To start an action, use a button. To go to another screen of the same area, use a section navigation. To go to one of the main places, use the page layout's navigation.

### Section navigation

Links to the screens of one area, such as Overview, Month-end and Transactions in Finance, with the open one marked. It sits below the page header.

- **Use it for the screens of one area.** For views of one screen, use tabs. For the main places, use the page layout.
- **Up to eight links.** They stay on one line, and the row scrolls sideways inside itself when they don't fit.
- **`label`** names the area, such as "Finance". Only a screen reader hears it.
- **Each item's label is short** and in sentence case, such as "Month-end".
- **`link` is a link element with an address** and no content, class or `aria-current` of its own, as in the page layout.
- **`current` is the id of the open screen.** Leave it out when none of them is open.

### Stepper

Shows one thing out of a row of them, such as a day, between a step back and a step forward. Below 768px it fills the width, with the steps at its edges.

- **`value`** is what shows now, such as "Tue 12 Jan".
- **`before` and `after`** each have a `label` and a `link`. The label says what shows next, such as "Show the day before". Only a screen reader hears it.
- **`link` is a link element with an address** and no content or class of its own, as in the page layout.
- **A step that can't be taken has no `link`.** It stays in its place, disabled.
- To pick from a few choices that all show at once, use tabs. To jump to any day in a form, use a date picker.

### Toolbar

The line that picks what a screen shows. It sits below the page header.

- **Tabs go first,** at the left, and a stepper last, at the right. They wrap where both don't fit, and below 768px each fills the width.
- With only one part, that part stands at the left.
- Actions such as "Add goal" go in the page header, not here.

### Dialog

Asks for what a screen needs to add or edit something, without leaving the page. Below 768px it is a sheet along the bottom edge, and from there a centred box.

- **`title`** is a verb with its object, such as "Add goal".
- **`actions`** are a `ghost` "Cancel", then one `primary` button with `type="submit"`. That one repeats the title, or says "Save" and the object when editing, such as "Save task".
- **A dialog that only lists things to pick** has what it lists as its `title`, such as "Past conversations", and a `ghost` "Close" as its one action. Picking one closes it.
- **`onSubmit`** makes the body and the actions one form. Without a submit button, Enter does nothing in a form of several fields.
- **The screen closes it:** when `onOpenChange` gives `false`, on "Cancel", and after a submit that worked. A submit that fails leaves it open, with the `error` on its field, or an `ErrorMessage` for what the server refused.
- **A press outside doesn't close it,** so that typed text isn't lost. Escape does.
- **The body is one column** of fields. It scrolls when it is taller than the window, and the title and actions stay in view.
- **The sheet keeps clear of the phone's status bar and home indicator by itself,** and so does a confirmation's.

### Confirmation

Asks before something that is hard to take back, and says what goes with it. It looks like a dialog, and is a sheet below 768px too.

- **Every delete goes through one.** Use it also for another big step, such as dropping a goal. To ask for a value, use a dialog.
- **`title`** is the question, such as "Delete this goal?".
- **`children`** name the thing, and say what goes with it and what stays: "Complete a 10-mile run will be deleted. Its 7 tasks stay as standalone tasks." It is plain text, or `<p>`s with no class. Each paragraph after the first is muted, and is for a side note such as "To keep the goal in the records, drop it instead."
- **`confirmLabel`** is a verb with its object, and repeats the title's verb: "Delete goal". The button brings its own bin icon.
- **`destructive={false}`** is for what isn't a delete. The button is then `primary`, with no bin.
- **`alternative`** is one other way out at most, such as "Drop goal" beside "Delete goal". It acts at once and closes the confirmation.
- **Only the confirming button calls `onConfirm`.** "Cancel" has the focus when it opens, so that Enter alone deletes nothing. Escape closes it, and a press outside does nothing.
- **It closes at once,** through `onOpenChange`, and has no busy state. When the delete then fails, the screen says so.

### Toast

Reports what the app just did, at the bottom of the window, and then goes by itself.

- **It states a fact and never praises or nudges:** "Spanish lesson 14 moved to Fri 15 Jan.", not "Nice work!" or "Time to plan Friday".
- **`text`** is one short sentence with a full stop. A long one wraps.
- **`action`** is one button at most, which undoes what the toast reports. Its label is a verb with its object, such as "Undo move".
- **Nothing may be only there,** since it is gone after 5 seconds, or 10 with an action. The time stands still while the pointer or the focus is on it. What it reports also shows on the screen, and what it undoes can be undone elsewhere.
- **One shows at a time.** A new one takes the place of the one before.
- **A failure isn't a toast.** It shows where it happened, such as the `error` of a text field or an `ErrorMessage` in a dialog.
- **One `ToastProvider`** goes around the whole app. `useToast()` inside it gives the function that shows a toast.

### Chat question

Shows what John asked in a chat, at the right of the column.

- **`children`** is the text as he typed it, with its lines.
- **Its place and its ground say who spoke,** so it has no avatar, name or time. It is never wider than 80 percent of the column.

### Chat answer

Shows Enzo's answer to a chat question, as plain text on the page with no bubble.

- **`children`** are plain `<p>`s and `<ul>`s with no class, which the answer styles itself.
- **An `<li>` is a short text,** or two `<span>`s: a name, and its detail at the right, such as "Run the race" and "Due 1 June · no tasks yet".
- **`children` may hold a `<strong>`,** in a `<p>` or straight in an `<li>`, which shows in medium weight. A `<p>` that holds only a `<strong>` is a label above a list, such as "Done", with no colon.
- **`source`** is one small line under the answer that says what it was made from: "From: your goals, and the deliverables of Run a half marathon". Leave it out when the answer was made from nothing of John's.
- While an answer is in progress, a chat status says what is being done.

### Chat proposal

Lists what a chat answer would change, with "Confirm" and "Cancel" for all of it at once, and then "Undo". It goes straight under its `ChatAnswer`.

- **`changes`** each say in one short line what would happen, with no full stop, such as "Add the task "Book the physio" on Wed 6 Jan".
- **Confirm is `secondary`,** since the chat box has the screen's `primary`. Cancel is `ghost`.
- **`busy`** disables every button while a press is carried out.
- **`outcome`** is "Confirmed", "Cancelled" or "Undone", and takes the place of Confirm and Cancel for good.
- **`onUndo`** puts a `ghost` button "Undo" beside "Confirmed". Give it only when what was confirmed can be undone, and never with another `outcome`.
- **`error`** is one sentence on why the last press came to nothing. It goes with the next press. Beside an `outcome` it is only ever about Undo.
- For a question that must be answered before anything else, use a confirmation.

### Chat status

Says in one line what is being done while an answer is in progress, such as "Reading Run a half marathon".

- **`children`** starts with a verb and names the thing, with no full stop and no dots.
- **It stands where the answer will be,** and goes once there is something to read. There is no spinner beside it.
- **A screen reader announces it** each time that it changes.
- For the state that a goal or a deliverable is in, use a status label.

### Chat box

Asks for a question in a chat. It is a text area with a button that sends the question, or stops the answer while one is in progress. Where a question can be dictated, a mic button stands before it.

- **Return sends, and Shift and Return adds a line.** A box with nothing but spaces can't be sent.
- **Send is the screen's one `primary`.** Stop is `secondary`.
- **`label`** says what the box is for, such as "Ask Enzo". Only a screen reader hears it, so **`placeholder`** invites: "Ask about your goals and tasks". Keep that short enough for one line on a phone.
- **The screen holds the `value`,** and empties it in `onSend`, which gets the text as it was typed.
- **`busy`** is for while an answer is in progress. The next question can be typed already, but Return does nothing, and only the button calls `onStop`.
- **`note`** is one or two small, plain sentences under the box on what John should know before he asks, such as "Enzo changes your data only after you confirm." A long path in it wraps. Leave it out when there is nothing to say. When a dictation came to nothing, a sentence on why takes its place until the next press of the mic button, such as "Enzo heard nothing. Try again."
- **`dictation`** brings the mic button: its `state`, and what a press does in it. Leave it out where nothing can be dictated. While `idle` it is a `ghost` mic. While `recording` it is `secondary` with the ring of a `RunningMark`, since a square beside it stops the answer. While `transcribing` it holds the small `Loader` and can't be pressed. A screen reader hears "Dictate a question", "Stop recording" and "Transcribing".
- **What was dictated goes into the box** after what is there, and is never sent by itself. The screen then gives the box the focus, through `textRef`. The box can be typed in and sent meanwhile.
- **It starts at one line,** grows with the text to six, and then scrolls. For a few sentences in a form, use a text area.

### Chat layout

Puts a conversation over the chat box, which stays in view at the bottom of the window.

- **It goes straight under the `PageHeader`,** as the last thing on the screen, since the box reaches into the page layout's padding below it. It is 720px wide at most.
- **`children`** are the chat questions and answers, oldest first, each with its chat status or error message. With nothing asked yet it is an `EmptyState`.
- **`box`** is the `ChatBox`, and nothing else. Leave it out when nothing more can be asked.
- **`side`** is a `title` and a list that belongs beside the conversation, such as "Past conversations". It shows at the right from 1024px wide, stays in view and scrolls by itself. A narrower window drops it, so a `PageHeaderButton` with `narrowOnly` opens the same list in a dialog.
- **`conversation`** is a key for the conversation that shows. When it changes, the page stays where it is. Keep it the same when a new conversation is saved, and when a question is asked in an earlier one.
- **`label`** names the whole part, such as "Conversation". Only a screen reader hears it.
- **`turns`** is how many questions were asked. A new one scrolls the page to its end. After that the page follows the answer as it grows, unless John has scrolled up to read.
