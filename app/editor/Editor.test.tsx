import { FakeEventSource, fakeServer } from "../test/dom.ts";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Editor } from "./Editor.tsx";
import { EditorStore } from "./store.ts";

const resume = {
  basics: { name: "Alex Example", label: "Engineer" },
  work: [
    { name: "First Co", position: "Engineer" },
    { name: "Second Co", position: "Lead" },
  ],
};

afterEach(() => {
  cleanup();
  localStorage.clear();
});

async function openEditor(files: Record<string, unknown> = { resume }) {
  const server = fakeServer(files);
  render(<Editor store={new EditorStore({ standalone: true, search: "" })} />);
  await screen.findByText("All changes saved.");
  return server;
}

const section = (id: string) => document.getElementById(`section-${id}`)!;
const status = () => document.getElementById("save-status")!.textContent;
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));
const type = (element: HTMLElement, value: string) =>
  fireEvent.input(element, { target: { value } });
const titles = () =>
  [...section("work").querySelectorAll(".item-title")].map((title) => title.textContent);

test("saving an added entry leaves out the fields that weren't filled in", async () => {
  const server = await openEditor();
  const work = within(section("work"));
  fireEvent.click(work.getByRole("button", { name: "Add role" }));
  const entries = section("work").querySelectorAll(".item-list > li");
  assert.equal(entries.length, 3);
  // The new entry opens with its first field focused.
  assert.equal(
    document.activeElement,
    within(entries[2] as HTMLElement).getAllByRole("textbox")[0],
  );
  type(document.activeElement as HTMLElement, "Third Co");
  assert.equal(status(), "Unsaved changes in resume.json");

  save();
  await waitFor(() => assert.match(status(), /^Saved\. Removed 1 empty entry\./));
  assert.deepEqual(server.saves.at(-1)?.data, {
    ...resume,
    work: [...resume.work, { name: "Third Co" }],
  });
  assert.equal(screen.getByRole("button", { name: "Save" }).hasAttribute("disabled"), true);
});

test("moving and removing entries updates their order, titles and the section nav", async () => {
  await openEditor();
  fireEvent.click(screen.getByRole("button", { name: "Move down: Role 1" }));
  assert.deepEqual(titles(), ["Second Co", "First Co"]);
  // Focus follows the moved entry, to its button that still works at the end of the list.
  assert.equal(document.activeElement, screen.getByRole("button", { name: "Move up: Role 2" }));
  const nav = within(screen.getByRole("navigation", { name: "Sections" }));
  assert.deepEqual(
    nav.getAllByRole("link").map((link) => link.textContent),
    ["Basics", "Work", "Second Co", "First Co"],
  );

  fireEvent.click(screen.getByRole("button", { name: "Remove: Role 1" }));
  assert.deepEqual(titles(), ["First Co"]);
  assert.equal(section("work").querySelector(".section-count")?.textContent, "1 entry");
});

test("a change on disk during unsaved edits asks before replacing either version", async () => {
  const server = await openEditor();
  type(within(section("basics")).getByLabelText("Name"), "Alex Edited");
  const hash = server.writeOnDisk("resume", { ...resume, basics: { name: "Disk Name" } });
  act(() => FakeEventSource.latest!.send({ phase: "ready", sources: [{ id: "resume", hash }] }));

  const conflict = await screen.findByRole("alert");
  await waitFor(() => assert.equal(conflict.hidden, false));
  assert.match(conflict.textContent!, /resume\.json changed on disk after you started editing/);

  fireEvent.click(screen.getByRole("button", { name: "Keep my edits" }));
  await waitFor(() =>
    assert.equal(status(), "Your edits will replace resume.json on disk when you save."),
  );
  assert.equal(conflict.hidden, true);
  save();
  await waitFor(() => assert.match(status(), /^Saved\./));
  assert.equal((server.saves.at(-1)?.data as typeof resume).basics.name, "Alex Edited");
});

test("a save that finds the file changed on disk fails and offers to reload it", async () => {
  const server = await openEditor();
  type(within(section("basics")).getByLabelText("Name"), "Alex Edited");
  server.writeOnDisk("resume", { ...resume, basics: { name: "Disk Name" } });

  save();
  await waitFor(() =>
    assert.equal(status(), "Save failed: resume.json changed on disk since it was loaded."),
  );
  assert.equal(server.saves.length, 0);
  fireEvent.click(screen.getByRole("button", { name: "Reload from disk" }));
  await waitFor(() =>
    assert.equal(
      within(section("basics")).getByLabelText<HTMLInputElement>("Name").value,
      "Disk Name",
    ),
  );
  assert.equal(status(), "Reloaded resume.json from disk.");
});

test("an invalid number blocks saving and moves focus to it", async () => {
  const server = await openEditor({ resume: { basics: { name: "Alex", years: 5 } } });
  type(within(section("basics")).getByLabelText("Name"), "Alex Edited");
  const years = within(section("basics")).getByLabelText("Years");
  type(years, "");
  assert.equal(years.getAttribute("aria-invalid"), "true");

  save();
  assert.equal(status(), "Fix the highlighted field before saving.");
  assert.equal(document.activeElement, years);
  assert.equal(server.saves.length, 0);
});
