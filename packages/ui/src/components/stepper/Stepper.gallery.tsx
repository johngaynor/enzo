import type { ComponentProps } from "react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { Stepper } from "./Stepper.tsx";

/** Stands in for the router's link, which the web app passes. */
function GalleryLink({ href, children, ...props }: ComponentProps<"a">) {
  return (
    <a href={href} {...props}>
      {children}
    </a>
  );
}

const before = { label: "Show the day before", link: <GalleryLink href="#day-before" /> };
const after = { label: "Show the day after", link: <GalleryLink href="#day-after" /> };

export const stepperGallery: GalleryEntry = {
  name: "Stepper",
  summary: "Shows one thing out of a row of them, such as a day, between a step back and forward.",
  examples: [
    {
      label: "Both steps",
      render: () => <Stepper value="Tue 12 Jan" before={before} after={after} />,
    },
    {
      label: "At the current day",
      render: () => (
        <Stepper value="Thu 14 Jan" before={before} after={{ label: "Show the day after" }} />
      ),
    },
  ],
};
