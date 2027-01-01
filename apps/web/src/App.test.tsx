import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App } from "./App.tsx";

describe("App", () => {
  it("shows Enzo and today's date", () => {
    const html = renderToStaticMarkup(<App now={new Date(2027, 2, 10, 9, 0)} />);

    expect(html).toContain("Enzo");
    expect(html).toContain("Today is 2027-03-10.");
  });
});
