import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { activate, deactivate } from "../src/index";
import { HighPassPanel } from "../src/Panel";
import { qualified } from "../src/params";
import { React } from "../src/rt";
import type { SliderProps } from "../src/safelight";
import { fakeApi } from "./support/fake-api";

function setup(params: Record<string, unknown> = {}, mask?: string) {
  const rig = fakeApi(params, { mask });
  activate(rig.api);
  const Component = mask === undefined ? HighPassPanel : rig.panels[0].mask?.component;
  if (!Component) throw new Error("no mask sub-panel");
  const view = render(<Component />);
  const slider = (label: string) => {
    const found = rig.sliders(view.container).find((s) => s.label === label);
    if (!found) throw new Error(`no slider ${label}`);
    return found;
  };
  return { rig, view, slider };
}

// Core's value box sends onChange only for text that differs from what it shows (the
// browser fires no input event for a value set to what it already holds), then the
// commit as it loses focus.
function typeValue(props: SliderProps, typed: number): void {
  if (String(typed) !== String(props.value)) props.onChange(typed);
  props.onCommit?.();
}

// Core's value box on Escape: when the typing changed the value, it sends back the value it
// showed as it was focused, then blurs without a commit.
function typeThenEscape(get: () => SliderProps, typed: number): void {
  const shown = get().value;
  if (String(typed) !== String(shown)) act(() => get().onChange(typed));
  if (get().value !== shown) act(() => get().onChange(shown));
}

afterEach(() => {
  cleanup();
  deactivate();
});

describe("the panel", () => {
  it("lists Amount and Radius, then the blend mode and the monochrome switch", () => {
    const { rig, view } = setup();
    expect(rig.sliders(view.container).map((s) => s.label)).toEqual(["Amount", "Radius"]);
    const select = view.getByRole("combobox", { name: "Blend mode" }) as HTMLSelectElement;
    expect([...select.options].map((o) => o.text)).toEqual(["Linear Light", "Overlay", "Soft Light", "Hard Light"]);
    expect(select.value).toBe("0");
    expect(view.getByRole("switch", { name: "Monochrome" })).toBeTruthy();
  });

  it("groups the sliders in their own tight stack, apart from the blend mode and the switch", () => {
    const { view } = setup();
    const group = view.container.querySelector("[data-slider]")?.parentElement;
    expect(group?.getAttribute("data-gap")).toBe("2");
    expect(group?.querySelectorAll("[data-slider]")).toHaveLength(2);
    expect(group?.querySelector("select")).toBeNull();
    expect(group?.parentElement?.getAttribute("data-gap")).toBe("6");
  });

  it("sits in the kit's Panel in the dock, as core's panels do, with no padding of its own", () => {
    const { view } = setup();
    expect(view.container.querySelector('section[data-panel="High Pass Sharpen"]')).not.toBeNull();
    expect([...view.container.querySelectorAll<HTMLElement>("[style]")].map((el) => el.style.padding)).toEqual([]);
  });

  it("adds no panel or padding of its own inside a mask, where the Masking card frames it", () => {
    const { view } = setup({}, "m1");
    expect(view.container.querySelector("[data-panel]")).toBeNull();
    expect([...view.container.querySelectorAll<HTMLElement>("[style]")].map((el) => el.style.padding)).toEqual([]);
    expect(view.container.querySelectorAll("[data-slider]")).toHaveLength(2);
  });

  it("shows a value off the step snapped to it, as core's panels do, and keeps the value stored", () => {
    const { rig, slider } = setup({ [qualified("amount")]: 37.4, [qualified("radius")]: 0.333 });
    expect(slider("Amount").value).toBe(37);
    expect(slider("Radius").value).toBe(0.35);
    act(() => slider("Amount").onChange(33.33));
    act(() => slider("Radius").onChange(1.234));
    expect(slider("Amount").value).toBe(33);
    expect(slider("Radius").value).toBe(1.25);
    expect(rig.params()).toMatchObject({ [qualified("amount")]: 33.33, [qualified("radius")]: 1.234 });
  });

  it("snaps the shown value inside a mask too", () => {
    const { slider } = setup({ [qualified("amount")]: 12.6, [qualified("radius")]: 0.123 }, "m1");
    expect(slider("Amount").value).toBe(13);
    expect(slider("Radius").value).toBe(0.1);
  });

  it("stores a typed value past the range at its end, so what it shows is what it renders", () => {
    const { rig, slider } = setup();
    act(() => slider("Amount").onChange(250));
    expect(rig.params()).toMatchObject({ [qualified("amount")]: 100, [qualified("draws")]: 1 });
    act(() => slider("Radius").onChange(20));
    expect(rig.params()[qualified("radius")]).toBe(5);
    act(() => slider("Radius").onChange(0.01));
    expect(rig.params()[qualified("radius")]).toBe(0.1);
    act(() => slider("Amount").onChange(-3));
    expect(rig.params()).toMatchObject({ [qualified("amount")]: 0, [qualified("draws")]: 0 });
  });

  // Core's Slider reads a value past its range red, as core's Detail panel shows one.
  it.each([undefined, "m1"])("shows a bag value past the range as stored, so it reads as out of range (mask %s)", (mask) => {
    const { slider } = setup({ [qualified("amount")]: 250, [qualified("radius")]: 20, [qualified("draws")]: 1 }, mask);
    expect(slider("Amount").value).toBe(250);
    expect(slider("Radius").value).toBe(20);
  });

  it.each([undefined, "m1"])("stores the range's end in one undo step when it is typed over a past-range value (mask %s)", (mask) => {
    const { rig, slider } = setup({ [qualified("amount")]: 250, [qualified("radius")]: 20, [qualified("draws")]: 1 }, mask);
    const bag = () => (mask === undefined ? rig.params() : rig.maskBag(mask)) ?? {};
    act(() => typeValue(slider("Amount"), 100));
    expect(bag()[qualified("amount")]).toBe(100);
    expect(rig.commits).toHaveLength(1);
    act(() => typeValue(slider("Radius"), 5));
    expect(bag()[qualified("radius")]).toBe(5);
    expect(rig.commits).toHaveLength(2);
  });

  // Core's Slider sends only the commit for a click on the track or a value box focused and left.
  it.each([undefined, "m1"])("adds no undo step for a release that changes nothing on a past-range bag (mask %s)", (mask) => {
    const bag = { [qualified("amount")]: 250, [qualified("radius")]: 20, [qualified("draws")]: 1 };
    const { rig, slider } = setup(bag, mask);
    act(() => slider("Amount").onCommit?.());
    act(() => slider("Radius").onCommit?.());
    expect(mask === undefined ? rig.params() : rig.maskBag(mask)).toEqual(bag);
    expect(rig.commits).toEqual([]);
  });

  it.each([undefined, "m1"])("resets a past-range value in one undo step, and one undo brings it back (mask %s)", (mask) => {
    const { rig, slider } = setup({ [qualified("amount")]: 250, [qualified("radius")]: 20, [qualified("draws")]: 1 }, mask);
    const bag = () => (mask === undefined ? rig.params() : rig.maskBag(mask)) ?? {};
    // A double-click: the first click's release, then the reset and its release.
    act(() => slider("Radius").onCommit?.());
    act(() => slider("Radius").onChange(0.5));
    act(() => slider("Radius").onCommit?.());
    expect(bag()[qualified("radius")]).toBe(0.5);
    expect(rig.commits).toHaveLength(1);
    act(() => rig.undo());
    expect(bag()[qualified("radius")]).toBe(20);
  });

  it.each([undefined, "m1"])("puts a past-range value back as stored on Escape, with no undo step (mask %s)", (mask) => {
    const stored = { [qualified("amount")]: 250, [qualified("radius")]: 20, [qualified("draws")]: 1 };
    const { rig, view, slider } = setup(stored, mask);
    const bag = () => (mask === undefined ? rig.params() : rig.maskBag(mask)) ?? {};
    typeThenEscape(() => slider("Amount"), 42);
    typeThenEscape(() => slider("Radius"), 2);
    expect(bag()).toEqual(stored);
    expect(slider("Amount").value).toBe(250);
    expect(slider("Radius").value).toBe(20);
    expect(rig.commits).toEqual([]);
    fireEvent.click(view.getByRole("switch", { name: "Monochrome" }));
    expect(bag()).toEqual({ ...stored, [qualified("monochrome")]: true });
  });

  it.each([undefined, "m1"])("puts an in-range value off the step back as stored on Escape (mask %s)", (mask) => {
    const stored = { [qualified("amount")]: 37.4, [qualified("radius")]: 1.234, [qualified("draws")]: 1 };
    const { rig, slider } = setup(stored, mask);
    typeThenEscape(() => slider("Amount"), 42);
    typeThenEscape(() => slider("Radius"), 2);
    expect((mask === undefined ? rig.params() : rig.maskBag(mask)) ?? {}).toEqual(stored);
    expect(rig.commits).toEqual([]);
  });

  it("puts back the value a drag started from when it comes back to it, and carries on from there", () => {
    const { rig, slider } = setup({ [qualified("amount")]: 37.4, [qualified("draws")]: 1 });
    act(() => slider("Amount").onChange(40));
    act(() => slider("Amount").onChange(37));
    expect(rig.params()[qualified("amount")]).toBe(37.4);
    act(() => slider("Amount").onChange(35));
    act(() => slider("Amount").onCommit?.());
    expect(rig.params()[qualified("amount")]).toBe(35);
    expect(rig.commits).toEqual(["High Pass Sharpen: Amount"]);
  });

  // A double-click's reset sends the default after the first click's release.
  it("resets a value off the step that shows as the default to the default itself", () => {
    const { rig, slider } = setup({ [qualified("amount")]: 0.4, [qualified("draws")]: 1 });
    act(() => slider("Amount").onCommit?.());
    act(() => slider("Amount").onChange(0));
    act(() => slider("Amount").onCommit?.());
    expect(rig.params()).toEqual({ [qualified("amount")]: 0, [qualified("draws")]: 0 });
  });

  // A drag that ends on another photo sends no commit, so the next edit must not take its start.
  it("forgets an unfinished edit's start once the bag changes from outside", () => {
    const { rig, slider } = setup({ [qualified("amount")]: 250, [qualified("draws")]: 1 });
    act(() => slider("Amount").onChange(42));
    act(() => rig.replace({ [qualified("amount")]: 30, [qualified("draws")]: 1 }));
    act(() => slider("Amount").onChange(250));
    expect(rig.params()[qualified("amount")]).toBe(100);
  });

  it("keeps an in-range value off the step as it is on commit", () => {
    const { rig, slider } = setup({ [qualified("amount")]: 37.4, [qualified("draws")]: 1 });
    act(() => slider("Amount").onCommit?.());
    expect(rig.params()).toEqual({ [qualified("amount")]: 37.4, [qualified("draws")]: 1 });
  });

  it("edits a mask's bag inside a mask, and names its undo steps as mask steps", () => {
    const { rig, view, slider } = setup({}, "m1");
    act(() => slider("Amount").onChange(40));
    act(() => slider("Amount").onCommit?.());
    act(() => slider("Radius").onChange(1));
    act(() => slider("Radius").onCommit?.());
    fireEvent.change(view.getByRole("combobox", { name: "Blend mode" }), { target: { value: "1" } });
    fireEvent.click(view.getByRole("switch", { name: "Monochrome" }));
    expect(rig.maskBag("m1")).toMatchObject({
      [qualified("amount")]: 40,
      [qualified("radius")]: 1,
      [qualified("mode")]: 1,
      [qualified("monochrome")]: true,
      [qualified("draws")]: 1,
    });
    expect(rig.params()).toEqual({});
    expect(rig.commits).toEqual([
      "Mask High Pass Sharpen: Amount",
      "Mask High Pass Sharpen: Radius",
      "Mask High Pass Sharpen: Blend mode",
      "Mask High Pass Sharpen: Monochrome",
    ]);
  });

  it("starts idle with a half-pixel radius", () => {
    const { slider } = setup();
    expect(slider("Amount")).toMatchObject({ value: 0, min: 0, max: 100, step: 1, defaultValue: 0 });
    expect(slider("Radius")).toMatchObject({ value: 0.5, min: 0.1, max: 5, step: 0.05, defaultValue: 0.5 });
  });

  it("writes the value and the draw count as a slider moves, and one undo step on release", () => {
    const { rig, slider } = setup();
    act(() => slider("Amount").onChange(40));
    expect(rig.params()).toEqual({ [qualified("amount")]: 40, [qualified("draws")]: 1 });
    act(() => slider("Amount").onCommit?.());
    expect(rig.commits).toEqual(["High Pass Sharpen: Amount"]);
    act(() => slider("Amount").onChange(0));
    expect(rig.params()[qualified("draws")]).toBe(0);
  });

  it("writes the radius without changing whether the passes draw", () => {
    const { rig, slider } = setup({ [qualified("amount")]: 30, [qualified("draws")]: 1 });
    act(() => slider("Radius").onChange(0.3));
    expect(rig.params()).toMatchObject({ [qualified("radius")]: 0.3, [qualified("draws")]: 1 });
  });

  it("sets the blend mode and commits it", () => {
    const { rig, view } = setup({ [qualified("amount")]: 30 });
    fireEvent.change(view.getByRole("combobox", { name: "Blend mode" }), { target: { value: "2" } });
    expect(rig.params()[qualified("mode")]).toBe(2);
    expect(rig.commits).toEqual(["High Pass Sharpen: Blend mode"]);
  });

  it("switches monochrome and commits it", () => {
    const { rig, view } = setup({ [qualified("amount")]: 30 });
    fireEvent.click(view.getByRole("switch", { name: "Monochrome" }));
    expect(rig.params()[qualified("monochrome")]).toBe(true);
    expect(rig.commits).toEqual(["High Pass Sharpen: Monochrome"]);
  });
});
