import { render } from "@testing-library/react";
import { expect, test } from "vitest";
import { Icon, ICONS, isOn, NAV, TABS } from "./ui";

test("every menu icon exists", () => {
  // a misspelt name would render an empty box without any error
  for (const [, , icon] of [...Object.values(NAV).flat(), ...Object.values(TABS).flat()]) {
    expect(ICONS[icon], icon).toBeTruthy();
  }
});

test("vehicle icons draw something", () => {
  for (const name of ["motorbike", "moped"]) {
    const { container } = render(<Icon name={name} />);
    // a real shape has path data or is a circle; an unknown name used to leave an empty <path>
    expect(container.querySelector("svg path[d], svg circle"), name).not.toBeNull();
  }
});

test("the Book tab lights for the booking steps but not for My bookings", () => {
  expect(isOn("/", "/book/10/3")).toBe(true);
  expect(isOn("/", "/bookings/1164")).toBe(false);
  expect(isOn("/bookings", "/bookings/1164")).toBe(true);
  expect(isOn("/admin", "/admin/users")).toBe(false); // "Today" stays dark on the other admin pages
  expect(isOn("/staff", "/staff/bikes")).toBe(false); // and "Desk" on Station vehicles
});
