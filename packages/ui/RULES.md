# Design system rules

When to use each component. Hive's agents follow this file, so keep it beside the code and change it in the same pull request as the component.

The look isn't chosen yet, so this file is a stub. `Button` is a placeholder with no styling.

## Standing rules

- Screens in `apps/web` are built only from this package's components. No styling lives outside `packages/ui`.
- Each component has its own folder under `src/components/`, holding its code, its test and its gallery entry.
- Colour, type, spacing, radius and shadow come from the tokens in `src/tokens/`, never from a value typed into a component.
- Components take plain values. They know nothing about goals, deliverables, tasks or the server.
- Every control works by keyboard and shows a visible focus.
