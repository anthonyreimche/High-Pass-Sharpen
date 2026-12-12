// A stand-in Safelight API for unit tests, over real React and zustand. It has
// only what this extension uses: reading any other member throws, naming it,
// so a test shows what to add here when the extension starts using more.
//
// The photo's edit is a param bag in a zustand store, so a panel re-renders
// when it changes. Reads fall back to the defaults of the registered stages'
// uniforms, as Safelight's do. Core's Slider is a stub that keeps the props it
// was last drawn with, so a test can drive a drag and its release; the
// Panel, Field, Select, Stack and Toggle are plain DOM. The develop store holds the bag and the masks, for
// the extension's re-derive subscription. With `mask`, useParamScope edits that mask's bag, as
// the Masking panel's Adjust tab scopes a sub-panel. `getParams` reads the bag as it is now, as
// the host's does, which a drag faster than React's renders relies on. A commit is an undo step
// only when the edit changed since the last one, as core's commitEdit skips an unchanged edit.

import * as React from "react";
import { create } from "zustand";
import type {
  PanelContribution,
  ParamScope,
  PanelProps,
  ProcessingStageContribution,
  SafelightAPI,
  FieldProps,
  SelectProps,
  StackProps,
  SliderProps,
  ToggleProps,
} from "../../src/safelight";
import { EXT_ID as EXTENSION_ID } from "../../src/params";

/** The members of SafelightAPI this fake implements, typed against the real thing. */
type FakeMembers = Pick<
  SafelightAPI,
  "version" | "extensionId" | "react" | "registerPanel" | "registerProcessingStage" | "unregisterProcessingStage" | "i18n"
> & {
  components: Pick<SafelightAPI["components"], "Panel" | "Slider">;
  develop: Pick<SafelightAPI["develop"], "useParamScope">;
  ui: Pick<SafelightAPI["ui"], "Field" | "Select" | "Stack" | "Toggle">;
  stores: Pick<SafelightAPI["stores"], "create" | "useDevelopStore">;
};

/** The develop store's members this extension touches. */
interface FakeDevelop {
  paramBag: Record<string, unknown>;
  params: { masks: { id: string; bag?: Record<string, unknown> }[] };
  setDynParams(patch: Record<string, unknown>): void;
  updateMaskBag(id: string, patch: Record<string, unknown>): void;
  commitEdit(label: string): Promise<void>;
}

export interface Rig {
  api: SafelightAPI;
  panels: PanelContribution[];
  stages: ProcessingStageContribution[];
  /** The photo's param bag, by qualified key, without defaults. */
  params(): Readonly<Record<string, unknown>>;
  /** The labels of the undo steps the extension made, in order. */
  commits: string[];
  /** Steps back to the edit before the last undo step, as Ctrl+Z does. */
  undo(): void;
  /** The latest props of each slider drawn in `root`, in document order. */
  sliders(root: ParentNode): SliderProps[];
  /** The stage ids unregistered, in order. */
  unregistered: string[];
  /** Replaces the photo's bag from outside the panel, as an undo or a paste would. */
  replace(params: Record<string, unknown>): void;
  /** Replaces the photo's masks, as adding one or pasting into one would. */
  setMasks(masks: { id: string; bag?: Record<string, unknown> }[]): void;
  /** A mask's bag. */
  maskBag(id: string): Readonly<Record<string, unknown>> | undefined;
  /** Every key the extension asked api.i18n for, in any language. */
  asked: Set<string>;
}

/** Fills `{name}` placeholders the way core does; plural forms aren't needed here. */
const fill = (text: string, values?: Readonly<Record<string, string | number>>): string =>
  text.replace(/\{(\w+)\}/g, (token, name: string) => (values?.[name] === undefined ? token : String(values[name])));

export function fakeApi(
  initial: Record<string, unknown> = {},
  options: { mask?: string; language?: string; messages?: Record<string, string> } = {},
): Rig {
  const { language = "en", messages = {} } = options;
  const asked = new Set<string>();
  const t = (key: string, values?: Readonly<Record<string, string | number>>): string => {
    asked.add(key);
    return fill(messages[key] ?? key, values);
  };
  const panels: PanelContribution[] = [];
  const stages: ProcessingStageContribution[] = [];
  const commits: string[] = [];
  const defaults = new Map<string, unknown>();
  const mask = options.mask;
  type Edit = Pick<FakeDevelop, "paramBag" | "params">;
  const develop = create<FakeDevelop>()((set) => ({
    paramBag: mask === undefined ? { ...initial } : {},
    params: { masks: mask === undefined ? [] : [{ id: mask, bag: { ...initial } }] },
    setDynParams: (patch) =>
      set((s) => {
        const next = { ...s.paramBag, ...patch };
        for (const [key, value] of Object.entries(patch)) if (value === undefined) delete next[key];
        return { paramBag: next };
      }),
    updateMaskBag: (id, patch) =>
      set((s) => ({
        params: { masks: s.params.masks.map((m) => (m.id === id ? { ...m, bag: { ...m.bag, ...patch } } : m)) },
      })),
    commitEdit: async (label) => commit(label),
  }));
  const editOf = (s: FakeDevelop): Edit => ({ paramBag: s.paramBag, params: s.params });
  const steps: Edit[] = [editOf(develop.getState())];
  function commit(label: string): void {
    const edit = editOf(develop.getState());
    if (JSON.stringify(edit) === JSON.stringify(steps[steps.length - 1])) return;
    steps.push(edit);
    commits.push(label);
  }
  const sliderProps = new Map<number, SliderProps>();
  const unregistered: string[] = [];
  let nextSlider = 0;

  const scopedBag = (s: FakeDevelop): Record<string, unknown> =>
    mask === undefined ? s.paramBag : (s.params.masks.find((m) => m.id === mask)?.bag ?? NO_BAG);

  function useParamScope(): ParamScope {
    const params = develop(scopedBag);
    return {
      maskId: mask ?? null,
      getParam: (key) => (key in params ? params[key] : defaults.get(key)),
      getParams: () => scopedBag(develop.getState()),
      setParams: (patch) =>
        mask === undefined ? develop.getState().setDynParams(patch) : develop.getState().updateMaskBag(mask, patch),
      commit: (label) => commit(label),
    };
  }

  const Panel = (props: PanelProps) => e("section", { "data-panel": props.title }, props.children);

  function Slider(props: SliderProps) {
    const id = React.useRef(nextSlider++).current;
    sliderProps.set(id, props);
    return React.createElement("div", { "data-slider": id }, `${props.label} ${props.value}`);
  }

  const members: FakeMembers = {
    version: 1,
    extensionId: EXTENSION_ID,
    react: React,
    registerPanel: (c) => void panels.push(c),
    registerProcessingStage: (c) => {
      stages.push(c);
      for (const u of c.uniforms) defaults.set(`${c.id}.${u.key}`, u.default);
    },
    unregisterProcessingStage: (id) => void unregistered.push(id),
    i18n: {
      t,
      useT: () => t,
      language: () => language,
      useLanguage: () => language,
      onChange: () => () => {},
    },
    components: { Panel, Slider },
    develop: { useParamScope },
    ui: ui as unknown as FakeMembers["ui"],
    stores: { create, useDevelopStore: develop as unknown as SafelightAPI["stores"]["useDevelopStore"] },
  };

  return {
    api: strict(members, "api") as unknown as SafelightAPI,
    panels,
    stages,
    params: () => develop.getState().paramBag,
    commits,
    undo: () => {
      if (steps.length > 1) steps.pop();
      develop.setState(steps[steps.length - 1]);
    },
    unregistered,
    replace: (params) => develop.setState({ paramBag: { ...params } }),
    setMasks: (masks) => develop.setState({ params: { masks } }),
    maskBag: (id) => develop.getState().params.masks.find((m) => m.id === id)?.bag,
    asked,
    sliders: (root) =>
      [...root.querySelectorAll("[data-slider]")].map((el) => {
        const props = sliderProps.get(Number(el.getAttribute("data-slider")));
        if (!props) throw new Error("a slider without props");
        return props;
      }),
  };
}

const e = React.createElement;
const NO_BAG: Record<string, unknown> = {};

const ui = {
  Field: (props: FieldProps) => e("label", null, e("span", null, props.label), props.children),
  Select: (props: SelectProps) =>
    e(
      "select",
      {
        "aria-label": props.ariaLabel,
        value: props.value,
        onChange: (event: { target: { value: string } }) => props.onChange(event.target.value),
      },
      (props.options ?? []).map((o) => e("option", { key: o.value, value: o.value }, o.label)),
    ),
  Stack: (props: StackProps) => e("div", { "data-gap": props.gap, style: props.style }, props.children),
  Toggle: (props: ToggleProps) =>
    e("input", {
      type: "checkbox",
      role: "switch",
      "aria-label": props.ariaLabel ?? String(props.label),
      checked: props.checked,
      onChange: (event: { target: { checked: boolean } }) => props.onChange(event.target.checked),
    }),
};

/** Wraps a plain object so reading a member it lacks throws, naming the member. */
function strict<T extends object>(target: T, path: string): T {
  return new Proxy(target, {
    get(obj, key, receiver) {
      if (typeof key === "symbol" || key === "then" || key === "toJSON") return Reflect.get(obj, key, receiver);
      if (!(key in obj)) throw new Error(`The fake API has no ${path}.${key}. Add it to test/support/fake-api.ts.`);
      const value: unknown = Reflect.get(obj, key, receiver);
      const isPlainObject = typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype;
      return isPlainObject && key !== "react" ? strict(value, `${path}.${key}`) : value;
    },
  });
}
