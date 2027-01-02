import type { ComponentProps } from "react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { SectionNav, type SectionNavItem } from "./SectionNav.tsx";

/** Stands in for the router's link, which the web app passes. */
function GalleryLink({ href, children, ...props }: ComponentProps<"a">) {
  return (
    <a href={href} {...props}>
      {children}
    </a>
  );
}

const items: SectionNavItem[] = [
  { id: "overview", label: "Overview", link: <GalleryLink href="#overview" /> },
  { id: "month-end", label: "Month-end", link: <GalleryLink href="#month-end" /> },
  { id: "transactions", label: "Transactions", link: <GalleryLink href="#transactions" /> },
  { id: "import", label: "Import", link: <GalleryLink href="#import" /> },
  { id: "spending", label: "Spending", link: <GalleryLink href="#spending" /> },
  { id: "accounts", label: "Accounts", link: <GalleryLink href="#accounts" /> },
  { id: "categories", label: "Categories", link: <GalleryLink href="#categories" /> },
  { id: "targets", label: "Targets", link: <GalleryLink href="#targets" /> },
];

export const sectionNavGallery: GalleryEntry = {
  name: "SectionNav",
  summary: "Links to the screens of one area, with the open one marked.",
  examples: [
    {
      label: "Three links",
      render: () => <SectionNav label="Finance" items={items.slice(0, 3)} current="overview" />,
    },
    {
      label: "Eight links",
      render: () => <SectionNav label="Finance" items={items} current="overview" />,
    },
  ],
};
