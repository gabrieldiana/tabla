import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { GuestPicker, type PickedGuest } from "@/components/app/GuestPicker";
import { I18nProvider } from "@/lib/i18n";
import { demoRepository } from "@/lib/data/demo-adapter";
import { guestsQuery, tagsQuery } from "@/lib/data/queries";

function Form({ search = false }: { search?: boolean }) {
  const [guest, setGuest] = useState<PickedGuest | null>(null);
  return <><GuestPicker value={guest} onChange={setGuest} phoneOptional allowNew={!search} allowAnonymous={search} /><output data-testid="picked">{JSON.stringify(guest)}</output></>;
}
async function setup(search = false) {
  await demoRepository.resetDemo?.();
  await demoRepository.signIn("lilit@arenihouse.am", "demo");
  const guests = await demoRepository.listGuests();
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(guestsQuery().queryKey, guests);
  client.setQueryData(tagsQuery().queryKey, []);
  localStorage.setItem("tabla-lang", "en");
  render(<QueryClientProvider client={client}><I18nProvider><Form search={search} /></I18nProvider></QueryClientProvider>);
  return guests;
}
afterEach(cleanup);
describe("direct guest entry", () => {
  it("starts new guest details directly from a typed phone, without a separate new-guest action", async () => {
    await setup();
    fireEvent.change(screen.getByRole("textbox", { name: "Phone number or name" }), { target: { value: "033 00 09 99" } });
    expect(screen.getByLabelText("Phone (optional)")).toHaveValue("033 00 09 99");
    fireEvent.change(screen.getByLabelText("First name"), { target: { value: "Diana" } });
    expect(JSON.parse(screen.getByTestId("picked").textContent ?? "null")).toMatchObject({ kind: "new", phone: "033 00 09 99", firstName: "Diana" });
  });
  it("shows matching guests by name and selects their original profile and phone", async () => {
    const guests = await setup();
    const guest = guests.find((g) => g.phone);
    if (!guest) throw new Error("Need a guest with a phone");
    fireEvent.change(screen.getByRole("textbox", { name: "Phone number or name" }), { target: { value: guest.phone } });
    const name = `${guest.firstName} ${guest.lastName}`.trim();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${name}.*visits$`) }));
    expect(JSON.parse(screen.getByTestId("picked").textContent ?? "null")).toMatchObject({ kind: "existing", guest: { id: guest.id, phone: guest.phone } });
    fireEvent.click(screen.getByRole("button", { name: "Change guest" }));
    expect(screen.getByRole("textbox", { name: "Phone number or name" })).toHaveValue("");
    fireEvent.change(screen.getByRole("textbox", { name: "Phone number or name" }), { target: { value: "Diana Gabrielyan" } });
    expect(screen.getByLabelText("First name")).toHaveValue("Diana");
    expect(screen.getByLabelText("Last name")).toHaveValue("Gabrielyan");
  });
  it("lists no guests until staff search by name or number, then only matches", async () => {
    const guests = await setup(true);
    const guest = guests.find((g) => g.phone && g.firstName);
    if (!guest) throw new Error("Need a guest with a name and phone");
    expect(screen.queryAllByRole("button", { name: /visits$/ })).toHaveLength(0);
    fireEvent.change(screen.getByRole("textbox", { name: "Phone number or name" }), { target: { value: guest.phone } });
    const matches = screen.getAllByRole("button", { name: /visits$/ });
    expect(matches.length).toBeGreaterThan(0);
    expect(matches.length).toBeLessThan(guests.length);
    expect(screen.queryByLabelText("First name")).toBeNull();
  });
  it("suggests the existing profile when searching a local number without country code", async () => {
    await setup(true);
    fireEvent.change(screen.getByRole("textbox", { name: "Phone number or name" }), { target: { value: "091 234 567" } });
    fireEvent.click(screen.getByRole("button", { name: /^Armen Sargsyan.*visits$/ }));
    expect(JSON.parse(screen.getByTestId("picked").textContent ?? "null")).toMatchObject({ kind: "existing", guest: { phone: "+37491234567" } });
  });
  it("marks a guest anonymous without hiding search, and clears the choice when searching", async () => {
    await setup(true);
    const anonymous = screen.getByRole("button", { name: "Continue without guest details" });
    fireEvent.click(anonymous);
    expect(JSON.parse(screen.getByTestId("picked").textContent ?? "null")).toEqual({ kind: "anonymous" });
    expect(anonymous).toHaveAttribute("aria-pressed", "true");
    fireEvent.change(screen.getByRole("textbox", { name: "Phone number or name" }), { target: { value: "Ani" } });
    expect(anonymous).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByTestId("picked")).toHaveTextContent("null");
    expect(screen.getAllByRole("button", { name: /visits$/ }).length).toBeGreaterThan(0);
  });
  it("lets staff unmark an anonymous guest", async () => {
    await setup(true);
    const anonymous = screen.getByRole("button", { name: "Continue without guest details" });
    fireEvent.click(anonymous);
    fireEvent.click(anonymous);
    expect(anonymous).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByTestId("picked")).toHaveTextContent("null");
  });
});
