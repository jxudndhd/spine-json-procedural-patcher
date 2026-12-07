import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  applyPatchManifest,
  validateSkeletonIntegrity,
} from '../src/patcher.js';

console.log('=== Running spine-json-procedural-patcher verification suite ===');

const skeleton = JSON.parse(
  fs.readFileSync(new URL('../examples/sample-skeleton.json', import.meta.url), 'utf8')
);
const manifest = JSON.parse(
  fs.readFileSync(new URL('../examples/sample-patch.json', import.meta.url), 'utf8')
);

const baselineBones = skeleton.bones.map((b) => b.name);
assert.equal(baselineBones.length, 3);

const summary = applyPatchManifest(skeleton, manifest);
assert.deepEqual(summary.addedBones, ['sensor_core', 'sensor_core_osc']);
assert.deepEqual(summary.insertedSlots, ['scanner_sensor_core']);
assert.equal(summary.addedAttachments, 1);
assert.deepEqual(summary.addedAnimations, ['sensor_slide_deep', 'sensor_oscillate']);

// Verify original bone indices [0..2] remained 100% untouched
for (let i = 0; i < baselineBones.length; i++) {
  assert.equal(skeleton.bones[i].name, baselineBones[i]);
}
assert.equal(skeleton.bones[3].name, 'sensor_core');
assert.equal(skeleton.bones[4].name, 'sensor_core_osc');

// Verify slot sits strictly inside clipping mask [scanner_clip .. scanner_beam]
const clipIdx = skeleton.slots.findIndex((s) => s.name === 'scanner_clip');
const beamIdx = skeleton.slots.findIndex((s) => s.name === 'scanner_beam');
const coreIdx = skeleton.slots.findIndex((s) => s.name === 'scanner_sensor_core');
assert.ok(coreIdx > clipIdx && coreIdx < beamIdx, `Slot index ${coreIdx} must be strictly between ${clipIdx} and ${beamIdx}`);

// Run full structural validator
const report = validateSkeletonIntegrity(skeleton, baselineBones);
assert.equal(report.ok, true, JSON.stringify(report.errors));
assert.equal(report.boneCount, 5);
assert.equal(report.slotCount, 6);
assert.equal(report.animationCount, 3);

// Negative test: verify validator catches shifted bone index
const broken = structuredClone(skeleton);
broken.bones.splice(1, 0, { name: 'illegal_mid_insert', parent: 'root' });
const brokenReport = validateSkeletonIntegrity(broken, baselineBones);
assert.equal(brokenReport.ok, false);

console.log('[PASS] Safe bone appending, clipping mask insertion, and integrity validator');
console.log('=== ALL spine-json-procedural-patcher TESTS PASSED ===');
