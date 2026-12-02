//#region src/model.ts
var e = [
	{
		id: "linearLight",
		label: "Linear Light"
	},
	{
		id: "overlay",
		label: "Overlay"
	},
	{
		id: "softLight",
		label: "Soft Light"
	},
	{
		id: "hardLight",
		label: "Hard Light"
	}
], t = Object.fromEntries(e.map((e, t) => [e.id, t])), n = {
	amount: 0,
	radius: .5,
	mode: t.linearLight,
	monochrome: !1
}, r = {
	amount: {
		min: 0,
		max: 100,
		step: 1
	},
	radius: {
		min: .1,
		max: 5,
		step: .05
	},
	mode: {
		min: 0,
		max: e.length - 1,
		step: 1
	}
}, i = [
	.2126,
	.7152,
	.0722
], a = (e) => +(e.amount > 0), o = "high-pass-sharpen", s = `${o}.layer`, c = [
	"amount",
	"radius",
	"mode",
	"monochrome"
], l = "draws", u = (e) => `${s}.${e}`, d = (e, t) => Math.min(Math.max(e, r[t].min), r[t].max);
function f(e, t) {
	let r = e[u(t)];
	return typeof r == "number" && Number.isFinite(r) ? r : n[t];
}
function p(e) {
	let t = { ...n };
	t.amount = d(f(e, "amount"), "amount"), t.radius = d(f(e, "radius"), "radius"), t.mode = d(Math.round(f(e, "mode")), "mode");
	let r = e[u("monochrome")];
	return typeof r == "boolean" && (t.monochrome = r), t;
}
function m(e) {
	let t = {};
	for (let n of c) t[u(n)] = e[n];
	return t[u(l)] = a(e), t;
}
function h(e) {
	if (!c.some((t) => u(t) in e) && !(u("draws") in e)) return null;
	let t = a(p(e));
	return e[u("draws")] === t ? null : { [u(l)]: t };
}
var g = () => m(n), _, v;
function y(e) {
	v = e, _ = e.react;
}
//#endregion
//#region src/glsl.ts
var b = (e) => Number.isInteger(e) ? `${e}.0` : String(e), x = (e) => `clamp(${e}, ${b(r[e].min)}, ${b(r[e].max)})`, S = "\n\nfloat hpUlp(float v) {\n  highp int e = ((floatBitsToInt(v) >> 23) & 255) - 127;\n  return intBitsToFloat((max(e - 10, -24) + 127) << 23);\n}\nfloat hpHalfRound(float v) {\n  float x = clamp(v, -65504.0, 65504.0);\n  float q = hpUlp(x);\n  return roundEven(x / q) * q;\n}\nvec4 hpHalf4(vec4 v) { return vec4(hpHalfRound(v.x), hpHalfRound(v.y), hpHalfRound(v.z), hpHalfRound(v.w)); }\n\nfloat hpSigma(float r, vec2 texel, vec2 sourceSize) {\n  float source = max(sourceSize.x, sourceSize.y);\n  float render = max(1.0 / texel.x, 1.0 / texel.y);\n  return source > 0.0 ? r * render / source : r;\n}\nint hpReach(float sigma) { return clamp(int(ceil(3.0 * sigma + 0.5)), 1, 16); }\nfloat hpErf(float x) {\n  float a = abs(x);\n  float t = 1.0 / (1.0 + 0.3275911 * a);\n  float poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));\n  return sign(x) * (1.0 - poly * exp(-a * a));\n}\nfloat hpTap(int n, float scale) {\n  return 0.5 * (hpErf((float(n) + 0.5) * scale) - hpErf((float(n) - 0.5) * scale));\n}\n", C = `
ivec2 q = ivec2(gl_FragCoord.xy);
float sigma = hpSigma(${x("radius")}, uTexel, uSourceSize);
int reach = hpReach(sigma);
float scale = 1.0 / (max(sigma, 0.001) * 1.4142135624);
float weight = hpErf(0.5 * scale);`, w = `${C}
vec3 total = weight * fetchInput(q);
for (int n = 1; n <= 16; n++) {
  if (n > reach) break;
  float w = hpTap(n, scale);
  total += w * (fetchInput(q - ivec2(n, 0)) + fetchInput(q + ivec2(n, 0)));
  weight += 2.0 * w;
}
c = hpHalf4(vec4(total / weight, 1.0));
`, T = `${C}
int last = int(floor(1.0 / uTexel.y + 0.5)) - 1;
vec3 total = weight * fetchPrev4(q).rgb;
for (int n = 1; n <= 16; n++) {
  if (n > reach) break;
  float w = hpTap(n, scale);
  total += w * (fetchPrev4(ivec2(q.x, max(q.y - n, 0))).rgb + fetchPrev4(ivec2(q.x, min(q.y + n, last))).rgb);
  weight += 2.0 * w;
}
vec3 layer = fetchInput(q) - total / weight;
if (monochrome) layer = vec3(dot(layer, vec3(${i.join(", ")})));
c = hpHalf4(vec4(layer, 1.0));
`, E = [{
	name: "blur x",
	glsl: w,
	keys: ["radius"]
}, {
	name: "blur y, high pass",
	glsl: T,
	keys: ["radius", "monochrome"]
}], D = `
float hpHard(float cb, float cs) {
  return cs <= 0.5 ? cb * 2.0 * cs : cb + (2.0 * cs - 1.0) - cb * (2.0 * cs - 1.0);
}
float hpSoft(float cb, float cs) {
  float d = cb <= 0.25 ? ((16.0 * cb - 12.0) * cb + 4.0) * cb : sqrt(max(cb, 0.0));
  return cs <= 0.5 ? cb - (1.0 - 2.0 * cs) * cb * (1.0 - cb) : cb + (2.0 * cs - 1.0) * (d - cb);
}
float hpBlendOne(int m, float cb, float cs) {
  if (m == ${t.overlay}) return hpHard(cs, cb);
  if (m == ${t.softLight}) return hpSoft(cb, cs);
  if (m == ${t.hardLight}) return hpHard(cb, cs);
  return cb + 2.0 * cs - 1.0;
}
vec3 hpBlend(int m, vec3 cb, vec3 cs) {
  return vec3(hpBlendOne(m, cb.x, cs.x), hpBlendOne(m, cb.y, cs.y), hpBlendOne(m, cb.z, cs.z));
}
`, O = `
if (draws > 0) {
  vec3 blended = hpBlend(clamp(mode, ${r.mode.min}, ${r.mode.max}), c, 0.5 + stageResult);
  blended = clamp(blended, min(c, vec3(0.0)), max(c, vec3(1.0)));
  c = mix(c, blended, ${x("amount")} / 100.0);
}
`, k = {
	amount: "Amount",
	radius: "Radius",
	mode: "Blend mode",
	monochrome: "Monochrome"
};
function A(e) {
	if (e === "monochrome") return {
		key: e,
		glslType: "bool",
		default: n.monochrome,
		label: k.monochrome
	};
	let t = e;
	return {
		key: e,
		glslType: t === "mode" ? "int" : "float",
		default: n[t],
		range: r[t],
		label: k[t]
	};
}
var j = {
	key: l,
	glslType: "int",
	default: 0
};
function M() {
	return {
		id: s,
		name: "High Pass Sharpen",
		phase: "display-adjust",
		priority: 150,
		reads: "current",
		space: {
			encoding: "perceptual",
			primaries: "rec709"
		},
		glsl: O,
		helpers: D,
		uniforms: [j, ...c.map(A)],
		passes: E.map((e) => ({
			channels: 4,
			glsl: e.glsl,
			helpers: S,
			iterations: {
				key: l,
				max: 1
			},
			uniforms: e.keys.map(A)
		})),
		dormantWhen: { [l]: 0 },
		mask: { maskable: !0 }
	};
}
//#endregion
//#region src/Panel.tsx
var N = ["amount", "radius"], P = "High Pass Sharpen", F = e.map((e, t) => ({
	value: String(t),
	label: e.label
}));
function I(e, t) {
	let { min: n, step: i } = r[t], a = (String(i).split(".")[1] ?? "").length;
	return Number((Math.round((e - n) / i) * i + n).toFixed(a));
}
function L() {
	let { Slider: e } = v.components, { Field: t, Select: i, Stack: o, Toggle: s } = v.ui, c = v.develop.useParamScope(), m = c.getParams(), h = p(m), g = (e) => `${c.maskId === null ? "" : "Mask "}${P}: ${k[e]}`, y = _.useRef({}), b = (e, t) => {
		let n = f(c.getParams(), e), r = y.current[e], i = r !== void 0 && r.wrote === n && t === I(r.from, e), o = i ? r.from : d(t, e);
		y.current[e] = i ? void 0 : {
			from: r?.wrote === n ? r.from : n,
			wrote: o
		};
		let s = {
			...p(c.getParams()),
			[e]: o
		};
		c.setParams({
			[u(e)]: o,
			[u(l)]: a(s)
		});
	}, x = (e) => {
		y.current[e] = void 0, c.commit(g(e));
	};
	return /* @__PURE__ */ _.createElement(o, { gap: 6 }, /* @__PURE__ */ _.createElement(o, { gap: 2 }, N.map((t) => /* @__PURE__ */ _.createElement(e, {
		key: t,
		label: k[t],
		value: I(f(m, t), t),
		min: r[t].min,
		max: r[t].max,
		step: r[t].step,
		defaultValue: n[t],
		onChange: (e) => b(t, e),
		onCommit: () => x(t)
	}))), /* @__PURE__ */ _.createElement(t, { label: k.mode }, /* @__PURE__ */ _.createElement(i, {
		ariaLabel: k.mode,
		value: String(h.mode),
		options: F,
		onChange: (e) => {
			c.setParams({ [u("mode")]: Number(e) }), c.commit(g("mode"));
		}
	})), /* @__PURE__ */ _.createElement(s, {
		label: k.monochrome,
		checked: h.monochrome,
		onChange: (e) => {
			c.setParams({ [u("monochrome")]: e }), c.commit(g("monochrome"));
		}
	}));
}
function R() {
	let { Panel: e } = v.components;
	return /* @__PURE__ */ _.createElement(e, { title: P }, /* @__PURE__ */ _.createElement(L, null));
}
function z() {
	return /* @__PURE__ */ _.createElement(L, null);
}
//#endregion
//#region src/index.tsx
var B = `${o}.panel`, V = null;
function H() {
	let e = v.stores.useDevelopStore.getState();
	e.setDynParams(g()), e.commitEdit("High Pass Sharpen reset");
}
function U(e) {
	y(e), e.registerProcessingStage(M()), e.registerPanel({
		id: B,
		title: "High Pass Sharpen",
		component: R,
		defaultDock: {
			module: "develop",
			direction: "right",
			width: 280
		},
		modules: ["develop"],
		onReset: H,
		mask: {
			component: z,
			owns: [...c, l].map(u)
		}
	}), V?.(), V = e.stores.useDevelopStore.subscribe((e, t) => {
		if (e.params.masks !== t.params.masks) for (let n of e.params.masks) {
			if (t.params.masks.some((e) => e.id === n.id && e.bag === n.bag)) continue;
			let r = n.bag ? h(n.bag) : null;
			r && e.updateMaskBag(n.id, r);
		}
		if (e.paramBag === t.paramBag) return;
		let n = h(e.paramBag);
		n && e.setDynParams(n);
	});
}
function W() {
	V?.(), V = null;
}
//#endregion
export { B as PANEL_ID, U as activate, W as deactivate };

//# sourceMappingURL=index.js.map