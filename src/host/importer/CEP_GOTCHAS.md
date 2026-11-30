# CEP / ExtendScript / Lottie Gotchas

Hard-won lessons from building [host/index.jsx](host/index.jsx). Read this before touching layer creation, parenting, transforms, or easing code.

---

## 1. Parenting MUST happen BEFORE transforms

**Symptom:** Parented child layers appear in wrong positions; animation looks shifted; layer may go off-screen.

**Why:** Lottie stores child layer positions in **parent-local space**. When you do `aeLayer.parent = parent` in AE, AE **auto-compensates** the child's transform values to maintain visual position. If transforms were set first (in comp space), AE corrupts them when the parent assignment happens.

**Solution:** Use the 3-pass structure in `processLayers`:

1. Pass 1: Create all layers (no transforms)
2. Pass 2: Resolve parenting via `layerByIndex` map
3. Pass 3: Apply transforms (now interpreted in parent-local space)

See [host/index.jsx:181-285](host/index.jsx#L181).

---

## 2. Layer timing: startTime + inPoint/outPoint order matters

**Symptom:** Precomp layers play from the wrong frame; layers visible at wrong times.

**Why:** `startTime` controls when the layer's frame 0 maps to in comp time — critical for precomp playback offset. `inPoint`/`outPoint` trim visibility. Setting `startTime` shifts both `inPoint` and `outPoint`, so you must set `startTime` FIRST, then override `inPoint`/`outPoint` to exact values.

**Critical:** `startTime` must be set BEFORE transforms. Setting startTime shifts all existing keyframes — so if transforms are applied first, keyframes move by the startTime offset. Setting startTime first means subsequent `setValueAtTime()` calls place keyframes at correct absolute comp times.

**Solution:**

```javascript
// 1. startTime FIRST — before any keyframes exist
aeLayer.startTime = layerData.st / frameRate;
// 2. Transforms — keyframes land at correct comp times
applyTransform(aeLayer, layerData.ks, frameRate);
// 3. outPoint BEFORE inPoint (avoid constraint violations)
aeLayer.outPoint = layerData.op / frameRate;
// 4. inPoint last
aeLayer.inPoint = layerData.ip / frameRate;
```

---

## 3. Lottie easing values: scalar vs array

**Symptom:** `FATAL ERROR: Unable to call "Constructor" because of parameter 2. Array is not a number.`

**Why:** Lottie easing fields `.x` and `.y` can be:

- A scalar: `"x": 0.167`
- A 1-element array: `"x": [0.167]`
- A multi-element array (per-dimension easing): `"x": [0.167, 0.167, 0.167]`

ExtendScript (ES3) does not coerce arrays to numbers like modern JS. Passing `[0.167]` directly into `new KeyframeEase(speed, inf)` crashes.

**Solution:** Always wrap with `easeScalar()` ([host/index.jsx:131-136](host/index.jsx#L131)) before arithmetic or passing to constructors:

```javascript
var inf = easeScalar(oObj.x) * 100; // safe
var ease = new KeyframeEase(0, inf);
```

Used in: `applyProperty` inline `isLinearEase`, `isLinearEaseLottie`, `setAnimatorPositionValue`.

---

## 4. Mask Feather: AE throws "divide by zero" but value applies anyway

**Symptom:** Log shows `[Warn] Mask Feather failed: Error: invalid numeric result (divide by zero?)` but the feather IS visible in AE.

**Why:** `ADBE Mask Feather` is a 2D property `[x, y]`. AE internally throws on `setValue` (likely a precision/initialization quirk) but commits the value. `[0, 0]` (the default) reliably crashes — non-zero values throw but apply.

**Solution:**

- Skip `[0, 0]` (it's the default anyway, no need to set).
- For non-zero values, wrap in try/catch — the warning is cosmetic.
- Pass the full 2D array; do NOT extract a scalar (gets "Value is not an array" instead).

See [host/index.jsx:445-475](host/index.jsx#L445).

---

## 5. Mask mode must be set AFTER the path

**Symptom:** Mask modes (Intersect, etc.) appear ignored — mask behaves as if Add.

**Why:** Setting `maskMode` on a freshly-created mask atom (no path yet) can be silently reset when the path is applied later.

**Solution:** Apply mask properties in this order:

1. Path (`ADBE Mask Shape`)
2. Opacity, Expansion, Feather
3. Mode (`maskMode`)
4. Inverted (`inverted`)

See [host/index.jsx:418-481](host/index.jsx#L418).

---

## 6. Reverse-iterate Lottie layers when adding to AE

**Symptom:** Layer stacking order is inverted relative to the Lottie source.

**Why:** Lottie's `layers[]` array is ordered top-to-bottom (index 0 = topmost). AE's `comp.layers.add()` puts new layers on top. Iterating forward would reverse the stack.

**Solution:** Loop from `layers.length - 1` down to `0` in Pass 1.

---

## 7. Property dimension mismatch = uncatchable "divide by zero"

**Symptom:** Setting a value on an AE property crashes the entire script with "invalid numeric result (divide by zero?)" — and it's NOT catchable inside `applyProperty`.

**Why:** AE properties have a strict expected dimensionality (1D, 2D, or 3D). Passing a mismatched array (e.g. `[100]` to a 1D prop, or `[100, 100]` to a 3D prop) triggers an internal error that often isn't a normal exception.

**Solution:** Detect dimensions BEFORE calling `setValue`:

- Use `getPropertyDimensions(aeProp)` ([host/index.jsx:140-149](host/index.jsx#L140)) — reads `propertyValueType` (safe metadata).
- Use `normalizeValueDimensions(val, expectedDims)` ([host/index.jsx:152-159](host/index.jsx#L152)) — pads/trims to match.
- Unwrap single-element arrays for 1D properties.

---

## 8. Text animator Position requires 3D layer

**Symptom:** Adding `ADBE Text Position 3D` to an animator silently fails or crashes.

**Why:** AE requires the text layer's `threeDLayer = true` flag set before this property can be added.

**Solution:** Temporarily enable 3D, add the property, then restore:

```javascript
var was3D = aeLayer.threeDLayer;
aeLayer.threeDLayer = true;
// ... add ADBE Text Position 3D ...
aeLayer.threeDLayer = was3D;
```

See [buildTextAnimators in host/index.jsx](host/index.jsx).

---

## 9. Linear easing in Lottie = magic numbers 0.167 / 0.833

**Symptom:** Animations have unexpected ease curves where Lottie shows linear interpolation.

**Why:** Lottie encodes "linear" easing as control points `(0.167, 0.167)` / `(0.833, 0.833)` — NOT as a special flag. AE has a true LINEAR keyframe type (constant 6612), distinct from a bezier that approximates linearity.

**Solution:** Detect these magic numbers (with tolerance ~0.02) and call `setInterpolationTypeAtKey(keyIndex, 6612, 6612)` instead of building bezier easing. See `isLinearEase` inside `applyProperty`.

---

## 10. Image asset path heuristics

**Symptom:** Image assets fail to import even though files exist on disk.

**Why:** Lottie's `asset.u` (subfolder) + `asset.p` (filename) sometimes doesn't match the actual disk layout (e.g. `u: "images/"` when assetsPath already ends in `/images`).

**Solution:** Try multiple candidate paths in priority order. See [host/index.jsx:35-51](host/index.jsx#L35).

---

## 11. Spatial tangent detection — use `PropertyValueType` enum, never magic numbers

**Symptom:** `This property does not have a spatial PropertyValueType (ThreeD_SPATIAL or TwoD_SPATIAL)` thrown from `setSpatialTangentsAtKey` on a COLOR property.

**Why:** Earlier code used hardcoded `pType === 6414 || pType === 6415` to detect spatial properties. These numbers are NOT stable across AE versions — `PropertyValueType.COLOR` (or any other type) may collide with them, causing non-spatial properties to be misclassified as spatial.

**Solution:** Always use the named enum:

```javascript
var pType = aeProp.propertyValueType;
var isSpatial = pType === PropertyValueType.TwoD_SPATIAL || pType === PropertyValueType.ThreeD_SPATIAL;
```

---

## 12. Spatial tangent dimensions must match the property

**Symptom:** `Unable to call "setSpatialTangentsAtKey" because of parameter 2. Value array does not have 2 elements.`

**Why:** Layer positions are typically 3D (`ThreeD_SPATIAL`), but shape group transforms use 2D (`TwoD_SPATIAL`). Passing a 3-element tangent `[x, y, 0]` to a 2D property — or a 2-element tangent to a 3D property — throws.

**Solution:** After detecting `isSpatial`, normalize tangents to the property's expected dim before calling `setSpatialTangentsAtKey`:

```javascript
var tanDims = aeProp.propertyValueType === PropertyValueType.TwoD_SPATIAL ? 2 : 3;
outTan = normalizeValueDimensions(outTan, tanDims);
inTan = normalizeValueDimensions(inTan, tanDims);
```

---

## 13. `$.evalFile()` does NOT process `#include` / `//@include`

**Symptom:** Edits to split `.jsx` files aren't reflected in AE; only `index.jsx` changes take effect.

**Why:** ExtendScript's preprocessor handles `#include` only when the ExtendScript Toolkit/engine parses the file normally. `$.evalFile()` (used by CEP via `csInterface.evalScript('$.evalFile(...)')`) evaluates the file as plain script — directive comments are ignored.

**Solution:** Two options:

1. **Runtime loading**: load sibling modules explicitly with `$.evalFile(new File(thisDir + "/foo.jsx"))` at the top of `index.jsx` (path resolved via `$.fileName`).
2. **Panel reload**: close the CEP panel and reopen from `Window > Extensions` to re-trigger `DOMContentLoaded` → `loadJSX()`. An AE project reload is NOT sufficient — the panel keeps its own JSX state.

---

## 14. Mask feather is 2D `[x,y]` but AE throws on `[0,0]`

**Symptom:** `[Warn] Mask Feather failed: invalid numeric result (divide by zero?)` for feather values like `[0,0]`, but the value actually applies.

**Why:** AE's `ADBE Mask Feather` requires a 2-element array — passing a scalar gives "Value is not an array", and `[0,0]` specifically triggers an internal divide-by-zero despite committing the value.

**Solution:** Skip `[0,0]` (it's the default anyway) and wrap the rest in try/catch — the warning is cosmetic, the value lands.

---

## 16. Property "Constructor parameter" errors are misleading

When you see `Unable to call "Constructor" because of parameter N`, it means an AE-side constructor (like `KeyframeEase` or `Shape`) received the wrong type. The error rarely points to the actual call site. Common culprits:

- Array passed where number expected (see Gotcha #3)
- `undefined`/`null` passed where object expected
- Wrong dimensionality (see Gotcha #7)

Wrap suspect calls in try/catch with descriptive logging to localize.

---

## 17. `a || b && c` means `(a || b) && c`, and `a ? b : c ? d : e` means `(a ? b : c) ? d : e`, in ExtendScript

**Symptom:** a condition that is plainly true in JavaScript is false in After Effects; static values silently never get set.

**Why:** ExtendScript gives `||` and `&&` the same precedence, left to right. `true || false && false` is `false`.

Chained ternaries group the same way, so `ca === 1 ? ALL : ca === 2 ? SMALL : NORMAL` picks SMALL for 1.

**Solution:** always parenthesise the `&&` side, and never nest ternaries (Prettier strips the parentheses that would protect them).
ESLint's `no-mixed-operators` and `no-nested-ternary` enforce both for `src/host`, Babel keeps the parentheses
(`parserOpts.createParenthesizedExpressions`), and the build fails if the compiled script still has either bare form.

---

## 18. Split panel chunks run the panel twice

**Symptom:** every exporter event is answered twice; exports crash in `saveNextImage` or on a removed helper comp.

**Why:** with Node enabled, a code-split chunk loads its parent through Node's `require` from the real path, so the panel's entry runs
a second time with its own listeners.

**Solution:** the panel is built as one file (`inlineDynamicImports` in `vite.config.ts`).

---

## 19. Node 17 takes the panel's `URL` for an options object

**Symptom:** Connect fails with "The "listener" argument must be of type function. Received an instance of Object".

**Cause:** in the panel, `URL` is Chromium's class. After Effects 2024–2026 ship Node 17, whose `http.request(url, options, callback)` only
recognises its own URL class, so it reads the URL as the options and the options as the callback. `http.get(url, cb)` silently requests `/`.
Unit tests run on a newer Node, which accepts any URL-like object, and cannot see this.

**Solution:** pass `url.href`, never the URL object, to Node's `http`/`https`.

---

## 20. Node 17 tries `::1` first, and leaves a piped file open

**Symptom:** uploads to the local stack fail with `ECONNREFUSED ::1:4566`; the upload's temp folder then fails to delete with `ENOTEMPTY`.

**Cause:** Node 17 resolves `localhost` in the order the system gives, IPv6 first, and the local storage container listens on IPv4 only. When
a request fails, a file piped into it stays open, and Windows cannot delete an open file.

**Solution:** requests to `localhost` set `family: 4`, and every streamed body is destroyed when its request closes (`src/core/net/http.ts`).

---

## General CEP architecture notes

- **JSX runs in AE's ExtendScript engine** (ES3 — no `let`, `const`, arrow functions, `Array.isArray` polyfills, template literals).
- **Panel JS runs in Chromium** with Node.js enabled — handles file I/O, dialogs, JSON parsing.
- **Bridge is `csInterface.evalScript()`** — passes a string of JSX code, returns a string. Pass JSON-stringified payloads.
- **Wrap all AE mutations in `app.beginUndoGroup()` / `app.endUndoGroup()`** so the user can undo a botched import in one step.
- **Use match names** (e.g. `"ADBE Mask Feather"`) NOT display names — display names are localized.
- **Property indices are 1-based**; selectedLayers and array indices are 0-based.
