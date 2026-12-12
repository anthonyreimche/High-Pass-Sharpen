// The panel, in the order the technique is set up: the layer's opacity and
// the High Pass radius, then the layer's blend mode and whether it is grey.
//
// It edits whatever useParamScope hands it: the photo's bag in the dock, a
// mask's in the Masking panel. A drag writes the value and the draw count
// live and commits on release, so one gesture is one undo step; each change
// reads the bag the scope holds now, as drags outrun renders. A typed value
// past a slider's range is stored at its end, as the stage renders it. A
// value already past it (an older edit, a paste) is shown as stored, which
// core's Slider reads red as core's Detail panel does, and left as is until a
// change, so a release that changes nothing makes no undo step, and Escape in
// a value box puts it back as stored.

import { BLEND_MODES, DEFAULT_PARAMS, RANGES, drawCount } from "./model";
import { DRAWS_KEY, clamp, qualified, readParams, storedValue } from "./params";
import { React, api } from "./rt";
import { LABELS } from "./stage";

const SLIDERS = ["amount", "radius"] as const;
const TITLE = "High Pass Sharpen";
const MODE_OPTIONS = BLEND_MODES.map((m, i) => ({ value: String(i), label: m.label }));

type SliderKey = (typeof SLIDERS)[number];

// Core's Slider prints its value as given and snaps only what it writes, so a
// value off the step (a typed fraction, a preset) is snapped for display the
// way the Slider snaps, as core's Detail panel does. The bag keeps it as is.
function snapTo(v: number, key: SliderKey): number {
  const { min, step } = RANGES[key];
  const decimals = (String(step).split(".")[1] ?? "").length;
  return Number((Math.round((v - min) / step) * step + min).toFixed(decimals));
}

// An edit not yet committed: the value the bag held as it began, and the last
// value it wrote. Core's Escape sends back the value the box showed as it was
// focused, snapped and past the range as shown; a change back to that value
// puts the stored one back as it was, so Escape changes nothing. A write that
// finds the bag changed from outside (an undo, another photo) starts afresh.
// A first change never puts anything back, so a reset of a value that shows
// as the default stores the default.
interface OpenEdit {
  from: number;
  wrote: number;
}

function Controls() {
  const { Slider } = api.components;
  const { Field, Select, Stack, Toggle } = api.ui;
  const scope = api.develop.useParamScope();
  const t = api.i18n.useT();
  const bag = scope.getParams();
  const params = readParams(bag);
  // Core names a mask's undo steps "Mask …", so History tells them from the photo's.
  const undo = (key: keyof typeof LABELS): string => `${scope.maskId === null ? "" : "Mask "}${TITLE}: ${LABELS[key]}`;
  const edits = React.useRef<Partial<Record<SliderKey, OpenEdit>>>({});
  const write = (key: SliderKey, typed: number): void => {
    const stored = storedValue(scope.getParams(), key);
    const open = edits.current[key];
    const back = open !== undefined && open.wrote === stored && typed === snapTo(open.from, key);
    const value = back ? open.from : clamp(typed, key);
    edits.current[key] = back ? undefined : { from: open?.wrote === stored ? open.from : stored, wrote: value };
    const next = { ...readParams(scope.getParams()), [key]: value };
    scope.setParams({ [qualified(key)]: value, [qualified(DRAWS_KEY)]: drawCount(next) });
  };
  const commit = (key: SliderKey): void => {
    edits.current[key] = undefined;
    scope.commit(undo(key));
  };

  return (
    <Stack gap={6}>
      <Stack gap={2}>
        {SLIDERS.map((key) => (
          <Slider
            key={key}
            label={t(LABELS[key])}
            value={snapTo(storedValue(bag, key), key)}
            min={RANGES[key].min}
            max={RANGES[key].max}
            step={RANGES[key].step}
            defaultValue={DEFAULT_PARAMS[key]}
            onChange={(typed) => write(key, typed)}
            onCommit={() => commit(key)}
          />
        ))}
      </Stack>
      <Field label={t(LABELS.mode)}>
        <Select
          ariaLabel={t(LABELS.mode)}
          value={String(params.mode)}
          options={MODE_OPTIONS.map((o) => ({ ...o, label: t(o.label) }))}
          onChange={(value) => {
            scope.setParams({ [qualified("mode")]: Number(value) });
            scope.commit(undo("mode"));
          }}
        />
      </Field>
      <Toggle
        label={t(LABELS.monochrome)}
        checked={params.monochrome}
        onChange={(checked) => {
          scope.setParams({ [qualified("monochrome")]: checked });
          scope.commit(undo("monochrome"));
        }}
      />
    </Stack>
  );
}

/** The dock panel, in the kit's Panel so its rows line up with core's. */
export function HighPassPanel() {
  const { Panel } = api.components;
  const t = api.i18n.useT();
  return (
    <Panel id={TITLE} title={t(TITLE)}>
      <Controls />
    </Panel>
  );
}

/** A mask's sub-panel: the Masking card already frames and pads it. */
export function HighPassMaskPanel() {
  return <Controls />;
}
