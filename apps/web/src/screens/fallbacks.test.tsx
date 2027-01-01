import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderApp } from "../test/renderApp.tsx";

describe("the screens that stand in for another", () => {
  it.each([
    {
      name: "loading",
      path: "/",
      answer: () => new Promise(() => {}),
      titles: [],
      text: "Loading…",
      waits: ["Loading"],
    },
    {
      name: "error",
      path: "/",
      answer: Response.json({ error: "Broken", code: "internal" }, { status: 500 }),
      titles: ["Something went wrong"],
      text: "Broken",
      waits: [],
    },
    {
      name: "not found",
      path: "/nowhere",
      answer: [],
      titles: ["Not found"],
      text: "Nothing lives at this address.",
      waits: [],
    },
  ])("shows the $name screen in Enzo's look, inside the navigation", async (row) => {
    renderApp({
      path: row.path,
      answers: { "/api/tasks": row.answer, "/api/deliverables": [], "/api/settings": [] },
    });

    const text = await screen.findByText(row.text);
    expect([...document.querySelectorAll("h1")].map((title) => title.textContent)).toEqual(
      row.titles,
    );
    expect(text.closest('[data-slot="card"] > [data-slot="empty-state"]')).not.toBeNull();
    const main = screen.getByRole("main");
    expect(main.contains(text)).toBe(true);
    expect(
      within(main)
        .queryAllByRole("progressbar")
        .map((wait) => wait.getAttribute("aria-label")),
    ).toEqual(row.waits);
    const rail = document.querySelector('[data-slot="page-layout-rail"]');
    expect(rail).not.toBeNull();
    expect(rail?.closest("[hidden]")).toBeNull();
  });
});

describe("the error screen", () => {
  it("shows when the server answers with an error, and loads again on request", async () => {
    const failure = Response.json({ error: "Broken", code: "internal" }, { status: 500 });
    const { server } = renderApp({
      path: "/",
      answers: { "/api/tasks": failure, "/api/deliverables": [], "/api/settings": [] },
    });

    expect(await screen.findByText("Something went wrong")).toBeTruthy();
    expect(screen.getByText("Broken")).toBeTruthy();

    server.answers["/api/tasks"] = [];
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("No tasks planned for today.")).toBeTruthy();
  });

  it("shows when an answer has the wrong shape, without blaming the connection", async () => {
    renderApp({
      path: "/",
      answers: { "/api/tasks": [{ id: 1 }], "/api/deliverables": [], "/api/settings": [] },
    });

    expect(await screen.findByText("Something went wrong")).toBeTruthy();
    expect(screen.queryByText("Can't reach the Mac Studio")).toBeNull();
  });
});

describe("the not found screen", () => {
  it("shows for an address with no screen", async () => {
    renderApp({ path: "/nowhere" });

    expect(await screen.findByText("Not found")).toBeTruthy();
  });
});
