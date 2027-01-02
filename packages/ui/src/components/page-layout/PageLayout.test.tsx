import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PageLayout, type PageLayoutItem, type PageLayoutProps } from "./PageLayout.tsx";

/** Stands in for the router's link, which the web app passes. */
function TestLink({ href, children, ...props }: ComponentProps<"a">) {
  return (
    <a href={href} {...props}>
      {children}
    </a>
  );
}

function item(id: string, label: string): PageLayoutItem {
  return {
    id,
    label,
    icon: <svg data-icon={id} />,
    link: <TestLink href={`#${id}`} className={`from-caller-${id}`} data-caller={id} />,
  };
}

const items = [item("today", "Today"), item("goals", "Goals")];
const footItems = [item("settings", "Settings")];

function render(props: Partial<PageLayoutProps> = {}) {
  const html = renderToStaticMarkup(
    <PageLayout items={items} footItems={footItems} {...props}>
      <p>2 of 6 tasks done.</p>
    </PageLayout>,
  );
  return {
    html,
    rail: part(html, "page-layout-rail"),
    tabBar: part(html, "page-layout-tab-bar"),
    topBar: part(html, "page-layout-top-bar"),
  };
}

/** The markup of the one `<nav>` or `<header>` with this data-slot, split into its tag and its content. */
function part(html: string, slot: string) {
  const found = html.match(
    new RegExp(`<(nav|header)\\b([^>]*data-slot="${slot}"[^>]*)>(.*?)</\\1>`, "s"),
  );
  if (!found) {
    throw new Error(`no ${slot} in ${html}`);
  }
  const [, element = "", attributes = "", content = ""] = found;
  return { element, attributes, content, classes: classesOf(attributes) };
}

function classesOf(attributes: string): string[] {
  return attributes.match(/class="([^"]*)"/)?.[1]?.split(" ") ?? [];
}

/** Every link in some markup, by the id that the caller put on it. */
function links(html: string) {
  return [...html.matchAll(/<a\b([^>]*)>(.*?)<\/a>/gs)].map(
    ([, attributes = "", content = ""]) => ({
      id: attributes.match(/data-caller="([^"]*)"/)?.[1],
      attributes,
      content,
      classes: classesOf(attributes),
    }),
  );
}

const ids = (html: string) => links(html).map((link) => link.id);
const text = (html: string) =>
  html
    .replace(/<[^>]*>/g, " ")
    .trim()
    .split(/\s+/);

describe("PageLayout", () => {
  it("has a rail with the brand, the main items and then the foot items, from 768px only", () => {
    const { rail, tabBar, topBar } = render();
    expect(rail.element).toBe("nav");
    expect(rail.attributes).toContain('aria-label="Main"');
    expect(text(rail.content)).toEqual(["Enzo", "Today", "Goals", "Settings"]);
    expect(rail.classes).toEqual(expect.arrayContaining(["hidden", "md:flex"]));
    expect(tabBar.classes).toContain("md:hidden");
    expect(topBar.classes).toContain("md:hidden");
  });

  it("has a tab bar with the main items and a top bar with the foot items as named icons", () => {
    const { html, tabBar, topBar } = render();
    expect(tabBar.element).toBe("nav");
    expect(tabBar.attributes).toContain('aria-label="Main"');
    expect(tabBar.classes).toEqual(expect.arrayContaining(["sticky", "bottom-0"]));
    expect(text(tabBar.content)).toEqual(["Today", "Goals"]);

    expect(topBar.element).toBe("header");
    expect(html.indexOf("<header")).toBeLessThan(html.indexOf("<main"));
    expect(html).toMatch(/<main\b[^>]*><p>2 of 6 tasks done\.<\/p><\/main>/);
    expect(text(topBar.content)).toEqual(["Enzo", "Settings"]);
    expect(topBar.content).toMatch(/<span class="[^"]*\bsr-only\b[^"]*">Settings<\/span>/);
    expect(topBar.content).toMatch(/<span[^>]*aria-hidden="true"[^>]*><svg data-icon="settings">/);
  });

  it("keeps both of the phone's bars in view, clear of its status bar and home indicator", () => {
    const { html, tabBar, topBar } = render();
    expect(topBar.classes).toEqual(
      expect.arrayContaining([
        "sticky",
        "top-0",
        "z-10",
        "bg-background",
        "pt-[env(safe-area-inset-top)]",
        // The row is 44px at least, below the inset.
        "min-h-[calc(--spacing(11)+env(safe-area-inset-top))]",
        "md:hidden",
        // iOS writes the time in white there, also in light mode.
        "before:absolute",
        "before:inset-x-0",
        "before:top-0",
        "before:h-[env(safe-area-inset-top)]",
        "before:bg-status-bar",
      ]),
    );
    expect(tabBar.classes).toEqual(
      expect.arrayContaining([
        "bg-sidebar",
        "h-(--tabbar-space)",
        "pb-[env(safe-area-inset-bottom)]",
        "md:hidden",
      ]),
    );
    // Nothing in the screen can show over the bars, whatever its own z-index.
    expect(classesOf(html.match(/<main\b([^>]*)>/)?.[1] ?? "")).toContain("isolate");
  });

  it("keeps the rail and the screen clear of the phone's notch when it is turned sideways", () => {
    const { html, rail } = render();
    expect(rail.classes).toEqual(
      expect.arrayContaining([
        "pt-3",
        "pr-3",
        "pb-[calc(--spacing(3)+env(safe-area-inset-bottom))]",
        "pl-[calc(--spacing(3)+env(safe-area-inset-left))]",
        // Wider by the inset, so that the labels keep their room.
        "w-[calc(var(--sidebar-width)+env(safe-area-inset-left))]",
      ]),
    );
    expect(classesOf(html.match(/<main\b([^>]*)>/)?.[1] ?? "")).toEqual(
      expect.arrayContaining(["md:p-8", "md:pr-[calc(--spacing(8)+env(safe-area-inset-right))]"]),
    );
  });

  it("keeps the brand in the top bar when there are no foot items", () => {
    const { topBar } = render({ footItems: undefined });
    expect(text(topBar.content)).toEqual(["Enzo"]);
    expect(links(topBar.content)).toEqual([]);
  });

  it.each([
    { name: "rail", sizeClass: "size-6" },
    { name: "topBar", sizeClass: "size-5" },
  ] as const)("has one dial before the word in the $name, for the eye only", (expected) => {
    const { content } = render()[expected.name];
    const dials = content.match(/<svg\b[^>]*data-slot="dial"[^>]*>/g) ?? [];
    expect(dials).toHaveLength(1);
    const dial = dials[0] ?? "";
    expect(dial).toContain('aria-hidden="true"');
    // At rest, since the OpeningScreen plays the rev.
    expect(dial).not.toContain("data-startup");
    expect(classesOf(dial)).toContain(expected.sizeClass);
    expect(content.indexOf(dial)).toBeLessThan(content.indexOf("</svg>Enzo<"));
  });

  it("renders each item as the caller's own link, with the icon and the label inside", () => {
    const { html, rail, tabBar, topBar } = render();
    expect(ids(rail.content)).toEqual(["today", "goals", "settings"]);
    expect(ids(tabBar.content)).toEqual(["today", "goals"]);
    expect(ids(topBar.content)).toEqual(["settings"]);

    const labels: Record<string, string> = { today: "Today", goals: "Goals", settings: "Settings" };
    for (const { id = "", attributes, classes, content } of links(html)) {
      expect(attributes).toContain(`href="#${id}"`);
      expect(classes).toContain(`from-caller-${id}`);
      expect(content).toContain(`<svg data-icon="${id}">`);
      expect(text(content)).toEqual([labels[id]]);
    }
  });

  it.each<{
    name: string;
    current: string | undefined;
    rail: string[];
    tabBar: string[];
    topBar: string[];
  }>([
    { name: "a main item", current: "goals", rail: ["goals"], tabBar: ["goals"], topBar: [] },
    {
      name: "a foot item",
      current: "settings",
      rail: ["settings"],
      tabBar: [],
      topBar: ["settings"],
    },
    { name: "no item", current: undefined, rail: [], tabBar: [], topBar: [] },
  ])("marks only the current item, with $name current", ({ current, ...expected }) => {
    const parts = render({ current });
    for (const name of ["rail", "tabBar", "topBar"] as const) {
      const all = links(parts[name].content);
      const idsWhere = (test: (link: (typeof all)[number]) => boolean) =>
        all.filter(test).map((link) => link.id);
      const others = all.map((link) => link.id).filter((id) => !expected[name].includes(id ?? ""));

      expect(idsWhere((link) => link.attributes.includes('aria-current="page"'))).toEqual(
        expected[name],
      );
      expect(idsWhere((link) => link.content.includes("bg-brand"))).toEqual(expected[name]);

      // In the top bar an icon is never muted: only its ground and its mark change.
      const muted = name === "topBar" ? [] : others;
      expect(idsWhere((link) => link.classes.includes("text-muted-foreground"))).toEqual(muted);
      expect(idsWhere((link) => !link.classes.includes("text-foreground"))).toEqual(muted);
    }

    const topLinks = links(parts.topBar.content);
    expect(topLinks).toHaveLength(1);
    for (const { id = "", classes } of topLinks) {
      const isCurrent = expected.topBar.includes(id);
      expect(classes.includes("bg-sidebar-accent")).toBe(isCurrent);
      expect(classes.includes("hover:bg-accent")).toBe(!isCurrent);
      expect(classes).not.toContain("hover:bg-sidebar-accent");
    }
  });

  it("keeps a rail-only item out of the tab bar, where nothing is marked while it is current", () => {
    const { rail, tabBar, topBar } = render({
      items: [item("today", "Today"), { ...item("work", "Work"), railOnly: true }],
      current: "work",
    });
    expect(ids(rail.content)).toEqual(["today", "work", "settings"]);
    expect(ids(tabBar.content)).toEqual(["today"]);
    expect(ids(topBar.content)).toEqual(["settings"]);
    expect(rail.content).toContain('aria-current="page"');
    expect(tabBar.content).not.toContain("aria-current");
  });

  it("lets every item be reached by Tab, show the focus ring and fit a finger", () => {
    const all = links(render().html);
    expect(all).toHaveLength(6);
    for (const { attributes, classes } of all) {
      expect(attributes).toContain("href=");
      expect(attributes).not.toMatch(/tabindex/i);
      expect(classes).toEqual(
        expect.arrayContaining([
          "focus-visible:ring-2",
          "focus-visible:ring-ring",
          "pointer-coarse:min-h-11",
        ]),
      );
    }
  });
});
