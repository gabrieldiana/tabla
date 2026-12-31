import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UnsavedSeatingDialog } from "@/components/seating/UnsavedSeatingDialog";

vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ tr: (en: string) => en }) }));
afterEach(cleanup);
function setup(onSave = vi.fn<() => Promise<unknown>>().mockResolvedValue(undefined)) {
  const onStay = vi.fn();
  const onLeave = vi.fn();
  render(<UnsavedSeatingDialog onStay={onStay} onLeave={onLeave} onSave={onSave} />);
  return { onStay, onLeave, onSave };
}
describe("unsaved seating navigation", () => {
  it("Stay keeps the draft and does not save or leave", () => {
    const c = setup(); fireEvent.click(screen.getByRole("button", { name: "Stay" }));
    expect(c.onStay).toHaveBeenCalledOnce(); expect(c.onSave).not.toHaveBeenCalled(); expect(c.onLeave).not.toHaveBeenCalled();
  });
  it("Leave without saving proceeds without writing", () => {
    const c = setup(); fireEvent.click(screen.getByRole("button", { name: "Leave without saving" }));
    expect(c.onLeave).toHaveBeenCalledOnce(); expect(c.onSave).not.toHaveBeenCalled();
  });
  it("Save and leave waits for saving to finish before proceeding", async () => {
    let finish: () => void = () => {};
    const c = setup(vi.fn(() => new Promise<void>((resolve) => { finish = resolve; })));
    fireEvent.click(screen.getByRole("button", { name: "Save and leave" }));
    expect(c.onSave).toHaveBeenCalledOnce(); expect(c.onLeave).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Stay" })).toBeDisabled();
    finish(); await waitFor(() => expect(c.onLeave).toHaveBeenCalledOnce());
  });
  it("failed saving preserves the draft and permits retry without navigating", async () => {
    const onSave = vi.fn<() => Promise<unknown>>().mockRejectedValueOnce(new Error("failed")).mockResolvedValueOnce(undefined);
    const c = setup(onSave); fireEvent.click(screen.getByRole("button", { name: "Save and leave" }));
    await screen.findByRole("alert"); expect(c.onLeave).not.toHaveBeenCalled(); expect(c.onStay).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save and leave" }));
    await waitFor(() => expect(c.onLeave).toHaveBeenCalledOnce()); expect(onSave).toHaveBeenCalledTimes(2);
  });
  it("Escape keeps the unsaved draft", () => {
    const c = setup(); fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
    expect(c.onStay).toHaveBeenCalledOnce(); expect(c.onLeave).not.toHaveBeenCalled();
  });
});