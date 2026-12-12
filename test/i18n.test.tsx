// High Pass Sharpen in the interface's language (Safelight 3.2.11, #326). Its
// text is keyed by the English: the panel reads it through api.i18n, and what
// it registers (the panel's title) Safelight translates under the same key.
// Every locale file translates every key the extension shows.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { activate, deactivate } from "../src/index";
import { HighPassMaskPanel, HighPassPanel } from "../src/Panel";
import { React } from "../src/rt";
import manifest from "../safelight.json";
import { fakeApi } from "./support/fake-api";

const LOCALES = join(dirname(fileURLToPath(import.meta.url)), "..", "locales");
const locale = (code: string): Record<string, string> =>
  JSON.parse(readFileSync(join(LOCALES, `${code}.json`), "utf8"));
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

afterEach(() => {
  cleanup();
  deactivate();
});

/** Every key High Pass Sharpen shows: what it registers, and what its panels
 *  ask for, the photo's and a mask's. */
function shownKeys(): Set<string> {
  const keys = new Set<string>([manifest.name]);
  const rig = fakeApi();
  activate(rig.api);
  for (const p of rig.panels) keys.add(p.title);
  render(<HighPassPanel />);
  cleanup();
  const masked = fakeApi({}, { mask: "m1" });
  activate(masked.api);
  render(<HighPassMaskPanel />);
  for (const k of [...rig.asked, ...masked.asked]) keys.add(k);
  return keys;
}

describe("High Pass Sharpen in other languages", () => {
  it("declares the languages it ships, and needs the Safelight that reads them", () => {
    const files = readdirSync(LOCALES).map((f) => f.replace(/\.json$/, "")).sort();
    expect([...manifest.languages.available].sort()).toEqual(files);
    expect(manifest.minAppVersion).toBe("3.2.11");
  });

  it("translates every key it shows, in every language, with the same placeholders", () => {
    const keys = [...shownKeys()].sort();
    for (const code of manifest.languages.available) {
      const table = locale(code);
      expect(keys.filter((k) => !(k in table)), `${code} is missing`).toEqual([]);
      expect(Object.keys(table).filter((k) => !keys.includes(k)), `${code} has unused`).toEqual([]);
      for (const k of keys) expect(placeholders(table[k]), `${code} ${k}`).toEqual(placeholders(k));
    }
  });

  it("labels the panel in the language in use, and keeps Undo's step names in English", () => {
    const fr = locale("fr");
    const rig = fakeApi({}, { language: "fr", messages: fr });
    activate(rig.api);
    const view = render(<HighPassPanel />);
    expect(view.container.querySelector("[data-panel]")?.getAttribute("data-panel")).toBe(fr["High Pass Sharpen"]);
    const amount = rig.sliders(view.container)[0];
    expect(amount.label).toBe(fr.Amount);
    const select = view.getByRole("combobox", { name: fr["Blend mode"] }) as HTMLSelectElement;
    expect([...select.options].map((o) => o.text)).toContain(fr["Linear Light"]);
    expect(view.getByRole("switch", { name: fr.Monochrome })).toBeTruthy();
    act(() => amount.onChange(30));
    rig.sliders(view.container)[0].onCommit?.();
    expect(rig.commits).toEqual(["High Pass Sharpen: Amount"]);
  });
});
