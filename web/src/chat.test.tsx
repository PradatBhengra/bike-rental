import { fireEvent, render, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { expect, test, vi } from "vitest";
import { ChatPanel } from "./chat";

test("chat panel survives a scrollIntoView that returns a Promise", () => {
  // Chrome 158 returns a Promise here; an effect that returns it hands React a non-function cleanup and crashes the page
  Element.prototype.scrollIntoView = vi.fn(() => Promise.resolve()) as never;
  const view = render(
    <MemoryRouter>
      <ChatPanel />
    </MemoryRouter>,
  );
  expect(() => view.unmount()).not.toThrow();
});

test("a suggested question is sent as soon as it is clicked", async () => {
  Element.prototype.scrollIntoView = vi.fn() as never;
  const fetch = vi.fn(() => Promise.reject(new Error("offline")));
  vi.stubGlobal("fetch", fetch);
  const q = "How much did I spend last month?";
  const view = render(
    <MemoryRouter>
      <ChatPanel />
    </MemoryRouter>,
  );
  fireEvent.click(view.getByRole("button", { name: q }));
  expect(view.queryByRole("button", { name: q })).toBeNull(); // the suggestions give way to the conversation
  expect(view.getByText(q)).toBeTruthy(); // shown as the rider's message, with no Send press
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  vi.unstubAllGlobals();
});
