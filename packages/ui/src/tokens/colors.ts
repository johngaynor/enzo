/**
 * The names of the colour tokens in theme.css, grouped as they are there.
 * The gallery draws its swatches from this list, and a test checks that it and
 * theme.css name the same tokens.
 */
export const colorTokens: { group: string; names: string[] }[] = [
  {
    group: "Grounds and text",
    names: ["background", "foreground", "card", "card-foreground", "popover", "popover-foreground"],
  },
  {
    group: "Controls",
    names: [
      "primary",
      "primary-foreground",
      "secondary",
      "secondary-foreground",
      "muted",
      "muted-foreground",
      "accent",
      "accent-foreground",
      "destructive",
      "border",
      "input",
      "ring",
    ],
  },
  {
    group: "Sidebar and phone tab bar",
    names: ["sidebar", "sidebar-foreground", "sidebar-accent", "sidebar-border"],
  },
  { group: "Behind the phone's status bar", names: ["status-bar"] },
  { group: "Brand", names: ["brand", "brand-foreground", "brand-subtle"] },
  {
    group: "Feedback after an action",
    names: ["success", "success-subtle", "warning", "warning-subtle", "info", "info-subtle"],
  },
  {
    group: "Plan states, always shown with an icon and a word",
    names: [
      "state-on-track",
      "state-at-risk",
      "state-off-track",
      "state-done",
      "state-paused",
      "state-skipped",
    ],
  },
  {
    group: "Data marks",
    names: [
      "mark",
      "mark-muted",
      "baseline-band",
      "tick",
      "needle",
      "chart-1",
      "chart-2",
      "chart-3",
      "chart-4",
      "chart-5",
    ],
  },
  { group: "Surfaces", names: ["surface-sunken", "surface-frozen", "scrim"] },
];
