# Enzo's design system

Rules for building `packages/ui`. They add to the root `CLAUDE.md`. `RULES.md` beside this file says when to use each token and component, and changes in the same pull request as the thing it describes.

The look is Warm Graphite with a racing red accent, which John chose on December 31, 2026. It is a shadcn/ui theme: Tailwind 4, Base UI primitives, and components copied in from shadcn and then owned here.

## The shape of the package

```text
packages/ui/
  src/
    index.ts             everything an app may import
    icons.ts             the Lucide icons that an app uses
    styles.css           the one stylesheet an app imports
    tokens/
      theme.css          every colour, size, radius, shadow and motion value
      colors.ts          the colour token names, for the gallery and a test
    lib/cn.ts            joins class names
    components/
      button/            one folder per component
        Button.tsx
        Button.test.tsx
        Button.gallery.tsx
      field/             the label, hint and error that controls share; not exported
      clear-of-edges/    the phone's insets, for what a menu, select or date picker opens; not exported
      dialog-frame/      the scrim, box, title and actions that dialogs share; not exported
      dial-ticks/        the ticks that the Loader and the Dial share; not exported
      slip/              how far a date moved, as rows, lists and tables show it; not exported
    gallery/             the page that shows every token and component
  index.html             the gallery's page
  vite.config.ts         only the gallery uses it
```

- **The package has no build step.** An app imports `@enzo/ui` and `@enzo/ui/styles.css`, and compiles them with the `@tailwindcss/vite` plugin.
- **Nothing loads from outside.** Inter comes from the `@fontsource-variable/inter` package. Never add a font, script or stylesheet by URL.
- **`ui` imports nothing from Enzo.** Components take plain values and know nothing about goals, tasks, routes or the server. `just lint` enforces this.

## Tokens

- **`src/tokens/theme.css` is the source of truth** for every value. The design system page John reviews is a copy of this file, never the other way round.
- **A colour token has three parts:** a value under `:root` (light), a value under `.dark`, and a line in `@theme inline` that makes its Tailwind utility. Add its name to `colors.ts` too. A test fails if any part is missing.
- **Colours are written in `oklch()`.** Text must hold 4.5:1 on every ground it is used on, in both modes. Control edges, focus rings and brand marks must hold 3:1.
- **Use the shadcn name when shadcn has one** (`background`, `card`, `primary`, `muted`, `border`, `ring`, `sidebar`), with the same meaning. Enzo's own tokens sit beside them (`brand`, `state-*`, `mark`, `needle`, `surface-frozen`).
- **Density is a set of variables,** `--row-h`, `--control-h`, `--control-px`, `--ui-text` and `--ui-leading`, switched by `data-density="comfortable"` on `<html>`. Compact is the default. Don't override Tailwind's `--spacing` for this.
- **Dark mode is a `dark` class on `<html>`.** Write `dark:` only where a token can't do the job, which is rare.

## Components

`Button` is the worked example. Copy its folder.

- **Start from shadcn's Base UI version of the component,** not the Radix one. Copy its source, then make it fit the rules here. Don't run `shadcn add` into this package: it writes one flat file per component and its own tokens.
- **One folder per component,** named in lower case, holding `Name.tsx`, `Name.test.tsx` and `Name.gallery.tsx`. Export the component and its props type from `src/index.ts`.
- **A part that several controls share,** such as `field/`, has a folder too, but is not exported and has no gallery entry. The controls that use it test and show it.
- **Style with Tailwind utilities made from tokens:** `bg-card`, `text-muted-foreground`, `rounded-lg`, `h-(--control-h)`, `text-ui`. Never a hex, an `oklch()` or a pixel size typed into a component. Tailwind's spacing scale (`gap-2`, `p-4`) is fine, since it is the 4px grid.
- **Variants use `cva`,** and the class names go through `cn` so that a `className` from the caller wins.
- **Controls take their height from `--control-h` and rows from `--row-h`,** so that they follow the density without a size prop.
- **Every control works by keyboard and shows the focus ring:** `focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background`.
- **Touch targets are at least 44px** on a coarse pointer, with `pointer-coarse:min-h-11`.
- **Motion uses the duration and easing tokens,** and nothing runs longer than `--duration-slow`. The tokens drop to zero under reduced motion, so a component needs no media query of its own. The two exceptions are the Loader, whose loop lasts 1.6s, and the Dial, whose startup lasts 3.57s and plays once, only in the OpeningScreen. The tokens can't time or stop them, so each has its own reduced-motion rule, beside its keyframes in `src/styles.css`. The OpeningScreen is also the one component that asks for reduced motion in its code, since no animation end comes then to say that the startup is over.
- **A component that acts as a link stays a plain element here.** The web app wraps it with the router's `createLink`.
- **Icons are Lucide,** added as `lucide-react` with the first component that needs one. No emoji and no second icon set.

## The gallery

`npm run gallery --workspace @enzo/ui` opens it. It shows the tokens, then every component, and switches between dark and light and between compact and comfortable.

- **Every component has a `Name.gallery.tsx`** that exports a `GalleryEntry`, listed in `src/gallery/entries.ts`.
- **Show each variant and state once,** with made-up Enzo content such as "Add task", never "Lorem ipsum" or "Button".
- **Look at the gallery in both modes and both densities** before opening a pull request for a component.

## Tests

- **Tests render to a string** with `renderToStaticMarkup` and run in Node, like the rest of the repo. Test what a component promises: its label, its default, its disabled state, the token classes a rule depends on.
- **A part that shows only once it is opened,** such as a select's list, isn't in a string render. Test it in `Name.dom.test.tsx`, which starts with `// @vitest-environment jsdom` and uses Testing Library.
- **Don't test what Tailwind or Base UI already guarantee.**
