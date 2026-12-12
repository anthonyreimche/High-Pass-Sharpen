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
var h = (e) => a(p(e));
function g(e) {
	if (!c.some((t) => u(t) in e) && !(u("draws") in e)) return null;
	let t = a(p(e));
	return e[u("draws")] === t ? null : { [u(l)]: t };
}
var _ = () => m(n), v, y;
function b(e) {
	y = e, v = e.react;
}
//#endregion
//#region src/glsl.ts
var x = (e) => Number.isInteger(e) ? `${e}.0` : String(e), S = (e) => `clamp(${e}, ${x(r[e].min)}, ${x(r[e].max)})`, C = "\n\nfloat hpUlp(float v) {\n  highp int e = ((floatBitsToInt(v) >> 23) & 255) - 127;\n  return intBitsToFloat((max(e - 10, -24) + 127) << 23);\n}\nfloat hpHalfRound(float v) {\n  float x = clamp(v, -65504.0, 65504.0);\n  float q = hpUlp(x);\n  return roundEven(x / q) * q;\n}\nvec4 hpHalf4(vec4 v) { return vec4(hpHalfRound(v.x), hpHalfRound(v.y), hpHalfRound(v.z), hpHalfRound(v.w)); }\n\nfloat hpSigma(float r, vec2 texel, vec2 sourceSize) {\n  float source = max(sourceSize.x, sourceSize.y);\n  float render = max(1.0 / texel.x, 1.0 / texel.y);\n  return source > 0.0 ? r * render / source : r;\n}\nint hpReach(float sigma) { return clamp(int(ceil(3.0 * sigma + 0.5)), 1, 16); }\nfloat hpErf(float x) {\n  float a = abs(x);\n  float t = 1.0 / (1.0 + 0.3275911 * a);\n  float poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));\n  return sign(x) * (1.0 - poly * exp(-a * a));\n}\nfloat hpTap(int n, float scale) {\n  return 0.5 * (hpErf((float(n) + 0.5) * scale) - hpErf((float(n) - 0.5) * scale));\n}\n", w = `
ivec2 q = ivec2(gl_FragCoord.xy);
float sigma = hpSigma(${S("radius")}, uTexel, uSourceSize);
int reach = hpReach(sigma);
float scale = 1.0 / (max(sigma, 0.001) * 1.4142135624);
float weight = hpErf(0.5 * scale);`, T = `${w}
vec3 total = weight * fetchInput(q);
for (int n = 1; n <= 16; n++) {
  if (n > reach) break;
  float w = hpTap(n, scale);
  total += w * (fetchInput(q - ivec2(n, 0)) + fetchInput(q + ivec2(n, 0)));
  weight += 2.0 * w;
}
c = hpHalf4(vec4(total / weight, 1.0));
`, E = `${w}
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
`, D = [{
	name: "blur x",
	glsl: T,
	keys: ["radius"]
}, {
	name: "blur y, high pass",
	glsl: E,
	keys: ["radius", "monochrome"]
}], O = `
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
`, k = `
if (draws > 0) {
  vec3 blended = hpBlend(clamp(mode, ${r.mode.min}, ${r.mode.max}), c, 0.5 + stageResult);
  blended = clamp(blended, min(c, vec3(0.0)), max(c, vec3(1.0)));
  c = mix(c, blended, ${S("amount")} / 100.0);
}
`, A = {
	amount: "Amount",
	radius: "Radius",
	mode: "Blend mode",
	monochrome: "Monochrome"
};
function j(t) {
	if (t === "monochrome") return {
		key: t,
		glslType: "bool",
		default: n.monochrome,
		label: A.monochrome
	};
	let i = t, a = {
		key: t,
		glslType: i === "mode" ? "int" : "float",
		default: n[i],
		range: r[i],
		label: A[i]
	};
	return i === "mode" ? {
		...a,
		display: { options: e.map((e) => e.label) }
	} : a;
}
var M = {
	key: l,
	glslType: "int",
	default: 0,
	computed: !0
};
function N() {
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
		glsl: k,
		helpers: O,
		uniforms: [M, ...c.map(j)],
		passes: D.map((e) => ({
			channels: 4,
			glsl: e.glsl,
			helpers: C,
			iterations: {
				key: l,
				max: 1
			},
			uniforms: e.keys.map(j)
		})),
		computeUniforms: ({ paramBag: e }) => ({ [l]: h(e) }),
		dormantWhen: { [l]: 0 },
		mask: { maskable: !0 }
	};
}
//#endregion
//#region src/Panel.tsx
var P = ["amount", "radius"], F = "High Pass Sharpen", I = e.map((e, t) => ({
	value: String(t),
	label: e.label
}));
function L(e, t) {
	let { min: n, step: i } = r[t], a = (String(i).split(".")[1] ?? "").length;
	return Number((Math.round((e - n) / i) * i + n).toFixed(a));
}
function R() {
	let { Slider: e } = y.components, { Field: t, Select: i, Stack: o, Toggle: s } = y.ui, c = y.develop.useParamScope(), m = y.i18n.useT(), h = c.getParams(), g = p(h), _ = (e) => `${c.maskId === null ? "" : "Mask "}${F}: ${A[e]}`, b = v.useRef({}), x = (e, t) => {
		let n = f(c.getParams(), e), r = b.current[e], i = r !== void 0 && r.wrote === n && t === L(r.from, e), o = i ? r.from : d(t, e);
		b.current[e] = i ? void 0 : {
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
	}, S = (e) => {
		b.current[e] = void 0, c.commit(_(e));
	};
	return /* @__PURE__ */ v.createElement(o, { gap: 6 }, /* @__PURE__ */ v.createElement(o, { gap: 2 }, P.map((t) => /* @__PURE__ */ v.createElement(e, {
		key: t,
		label: m(A[t]),
		value: L(f(h, t), t),
		min: r[t].min,
		max: r[t].max,
		step: r[t].step,
		defaultValue: n[t],
		onChange: (e) => x(t, e),
		onCommit: () => S(t)
	}))), /* @__PURE__ */ v.createElement(t, { label: m(A.mode) }, /* @__PURE__ */ v.createElement(i, {
		ariaLabel: m(A.mode),
		value: String(g.mode),
		options: I.map((e) => ({
			...e,
			label: m(e.label)
		})),
		onChange: (e) => {
			c.setParams({ [u("mode")]: Number(e) }), c.commit(_("mode"));
		}
	})), /* @__PURE__ */ v.createElement(s, {
		label: m(A.monochrome),
		checked: g.monochrome,
		onChange: (e) => {
			c.setParams({ [u("monochrome")]: e }), c.commit(_("monochrome"));
		}
	}));
}
function z() {
	let { Panel: e } = y.components, t = y.i18n.useT();
	return /* @__PURE__ */ v.createElement(e, {
		id: F,
		title: t(F)
	}, /* @__PURE__ */ v.createElement(R, null));
}
function B() {
	return /* @__PURE__ */ v.createElement(R, null);
}
//#endregion
//#region src/index.tsx
var V = `${o}.panel`, H = null;
function U() {
	let e = y.stores.useDevelopStore.getState();
	e.setDynParams(_()), e.commitEdit("High Pass Sharpen reset", { detail: "All settings" });
}
function W(e) {
	b(e), e.registerProcessingStage(N()), e.registerPanel({
		id: V,
		title: "High Pass Sharpen",
		component: z,
		defaultDock: {
			module: "develop",
			direction: "right",
			width: 280
		},
		modules: ["develop"],
		onReset: U,
		mask: {
			component: B,
			owns: [...c, l].map(u)
		}
	}), H?.(), H = e.stores.useDevelopStore.subscribe((e, t) => {
		if (e.params.masks !== t.params.masks) for (let n of e.params.masks) {
			if (t.params.masks.some((e) => e.id === n.id && e.bag === n.bag)) continue;
			let r = n.bag ? g(n.bag) : null;
			r && e.updateMaskBag(n.id, r);
		}
		if (e.paramBag === t.paramBag) return;
		let n = g(e.paramBag);
		n && e.setDynParams(n);
	});
}
function G() {
	H?.(), H = null;
}
//#endregion
export { V as PANEL_ID, W as activate, G as deactivate };

//# sourceMappingURL=index.js.map