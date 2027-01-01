import { useEffect, useState } from "react";
import { Button } from "../components/button/Button.tsx";
import { colorTokens } from "../tokens/colors.ts";
import { entries } from "./entries.ts";

type Mode = "dark" | "light";
type Density = "compact" | "comfortable";

/** The design system on one page: the tokens, then every component, in either mode and density. */
export function Gallery() {
  const [mode, setMode] = useState<Mode>("dark");
  const [density, setDensity] = useState<Density>("compact");

  useEffect(() => {
    document.documentElement.classList.toggle("dark", mode === "dark");
    document.documentElement.dataset.density = density;
  }, [mode, density]);

  return (
    <div className="mx-auto flex max-w-(--content-max) flex-col gap-8 p-8">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b pb-4">
        <div>
          <p className="text-xs font-medium text-muted-foreground">@enzo/ui</p>
          <h1 className="text-2xl font-semibold tracking-tight">Gallery</h1>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => setMode(mode === "dark" ? "light" : "dark")}>
            {mode === "dark" ? "Switch to light" : "Switch to dark"}
          </Button>
          <Button onClick={() => setDensity(density === "compact" ? "comfortable" : "compact")}>
            {density === "compact" ? "Switch to comfortable" : "Switch to compact"}
          </Button>
        </div>
      </header>

      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold tracking-tight">Colours</h2>
        {colorTokens.map(({ group, names }) => (
          <div key={group} className="flex flex-col gap-2">
            <h3 className="text-xs font-medium text-muted-foreground">{group}</h3>
            <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-2 p-0">
              {names.map((name) => (
                <li key={name} className="flex flex-col gap-1">
                  <span
                    className="h-10 rounded-sm border"
                    style={{ backgroundColor: `var(--${name})` }}
                  />
                  <span className="font-mono text-xs text-muted-foreground">{name}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold tracking-tight">Type</h2>
        <div className="flex flex-col gap-2 rounded-xl border bg-card p-4">
          <p className="text-display font-semibold">31 of 38</p>
          <p className="text-display-sm font-semibold">31 of 38</p>
          <p className="text-figure font-semibold">14 of 24</p>
          <p className="text-2xl font-semibold tracking-tight">Today</p>
          <p className="text-lg font-semibold tracking-tight">Run a half marathon</p>
          <p className="text-ui font-medium">Write 800 words of chapter 3</p>
          <p className="text-ui">Chapter 3 draft moved from 12 Jan to 19 Jan.</p>
          <p className="text-xs text-muted-foreground">Weekly snapshot · 4 to 10 Jan</p>
          <p className="font-mono text-xs text-muted-foreground">Frozen 11 Jan 12:00</p>
        </div>
      </section>

      {entries.map((entry) => (
        <section key={entry.name} className="flex flex-col gap-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">{entry.name}</h2>
            <p className="text-ui text-muted-foreground">{entry.summary}</p>
          </div>
          {entry.examples.map((example) => (
            <div key={example.label} className="flex flex-col gap-2">
              <h3 className="text-xs font-medium text-muted-foreground">{example.label}</h3>
              <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-4">
                {example.render()}
              </div>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
