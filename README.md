# spine-json-procedural-patcher

[![CI](https://github.com/jxudndhd/spine-json-procedural-patcher/actions/workflows/ci.yml/badge.svg)](https://github.com/jxudndhd/spine-json-procedural-patcher/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A zero-dependency Node.js library and CLI for programmatically extending exported **Spine 3.8+ JSON** skeletons—adding new bones, clipping-mask-aware slots, atlas region attachments, and procedural animations—without opening the Spine Editor and **without corrupting existing weighted mesh vertex indices**.

---

## Why This Tool Exists

In exported Spine JSON files:
1. **Weighted Mesh vertices reference bones by numeric array index** (not by name). Inserting a new bone anywhere other than the very end of `bones[]` silently breaks every skinned mesh in the rig.
2. **Clipping attachments** (`type: "clipping"`) clip all slots strictly between the clipping slot and its named `end` slot, while `drawOrder` timelines use relative slot offsets that must be checked before inserting slots.
3. **Multi-track Spine playback** with default `MixBlend.replace` overwrites bone transforms if two tracks animate the same bone—requiring clean **parent-child bone pairs** (e.g. parent bone for depth/position, child bone for procedural oscillation/shake).

`spine-json-procedural-patcher` automates all of these invariants and runs a structural integrity validator before writing output.

---

## Features

- **`appendBonesSafely(skeleton, bones)`** — Appends new bones strictly to the tail of `bones[]`, validating parent bone existence and preserving every original bone index (`0..N-1`).
- **`insertSlotsInClippingMask(skeleton, clippingSlotName, newSlots)`** — Locates a Spine clipping attachment's `[start..end]` slot window, verifies draw-order safety, and inserts new slots strictly inside the mask.
- **`addSkinAttachment(skeleton, slotName, attachmentName, data, skinName)`** — Registers region/mesh attachments cleanly across Spine 3.8 array-style or legacy object-style `skins`.
- **`addProceduralAnimation(skeleton, name, timeline)`** — Adds procedural keyframe timelines (position slides, scale transitions, oscillation loops) with duration-hold support.
- **`validateSkeletonIntegrity(skeleton, baselineBoneNames)`** — Verifies zero original bone index shifts, valid parent chains, valid slot-to-bone bindings, and valid clipping mask boundaries.

---

## CLI Usage

```bash
# Apply a declarative JSON patch manifest and print validation summary
node src/cli.js patch examples/sample-skeleton.json examples/sample-patch.json --out examples/patched-out.json

# Validate any Spine JSON file
node src/cli.js validate examples/sample-skeleton.json
```

## Programmatic API

```js
import { applyPatchManifest, validateSkeletonIntegrity } from './src/patcher.js';

const baseline = skeleton.bones.map((b) => b.name);
applyPatchManifest(skeleton, patchManifest);

const report = validateSkeletonIntegrity(skeleton, baseline);
if (!report.ok) {
  throw new Error(report.errors.join('\n'));
}
```

## Design Trade-offs & Limitations

- **Tail-only bone appending:** `appendBonesSafely()` intentionally forbids inserting bones before existing entries because weighted mesh vertices in Spine JSON store integer indices into `bones[]`. If you need to re-order bone hierarchy indexes, export from the Spine Editor instead.
- **`drawOrder` timeline offsets:** Inserting new slots inside a clipping mask shifts the array indices of subsequent slots. Before patching a production rig, verify that existing `drawOrder` animations do not apply relative slot offsets crossing the insertion index (otherwise those offsets must be adjusted by `+insertedCount`).
- **JSON-only format:** Operates on Spine 3.8+ `.json` exports (`skins` array or legacy object map). Binary `.skel` exports are not supported.
- **Atlas coupling:** Skin attachments added via `addSkinAttachment()` must reference region names that already exist in the companion `.atlas` file; this tool does not repack PNG texture atlases.

---

## Running Tests

```bash
npm test
```

## License

MIT
