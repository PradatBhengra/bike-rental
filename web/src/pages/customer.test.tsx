import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, test, vi } from "vitest";
import { FindBike } from "./customer";

// the real map needs WebGL and a Leaflet map around its markers; the legend is enough here
vi.mock("../map", async (real) => ({
  ...(await real<typeof import("../map")>()),
  BaseMap: ({ overlay }: { overlay?: ReactNode }) => <div>{overlay}</div>,
}));

const desk = {
  id: 1,
  name: "Doranda",
  lat: 23.3441,
  lng: 85.3096,
  opens_at: "06:00",
  closes_at: "21:00",
  free_bikes: 7,
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

function findAt(latitude: number, longitude: number) {
  const fetch = vi.fn<(url: string) => Promise<Response>>(
    async () => new Response(JSON.stringify([desk]), { status: 200 }),
  );
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("navigator", {
    ...navigator,
    geolocation: { getCurrentPosition: (ok: PositionCallback) => ok({ coords: { latitude, longitude } } as never) },
  });
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <FindBike />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { view, fetch };
}

test("a location far from every desk is not used to sort the list", async () => {
  const { view, fetch } = findAt(25.5941, 85.1376); // Patna, where browsers often place riders on a home connection
  await view.findByText("Doranda");
  fireEvent.click(view.getByRole("button", { name: "Find desks near me" }));
  expect(await view.findByText(/about \d+ km from our nearest desk/)).toBeTruthy();
  expect(sessionStorage.getItem("near")).toBeNull();
  expect(fetch.mock.calls.some(([url]) => url.includes("near="))).toBe(false);
});

test("a location in Ranchi sorts the list nearest first", async () => {
  const { view, fetch } = findAt(23.36, 85.33);
  await view.findByText("Doranda");
  fireEvent.click(view.getByRole("button", { name: "Find desks near me" }));
  await waitFor(() => expect(fetch.mock.calls.some(([url]) => url.includes("near=23.36000,85.33000"))).toBe(true));
});
