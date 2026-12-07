#!/usr/bin/env node
import fs from 'node:fs';
import { applyPatchManifest, validateSkeletonIntegrity } from './patcher.js';

function usage() {
  console.log('Usage:');
  console.log('  spine-patch patch <skeleton.json> <patch.json> [--out <output.json>]');
  console.log('  spine-patch validate <skeleton.json>');
}

const args = process.argv.slice(2);
const command = args[0];

if (!command || command === '--help' || command === '-h') {
  usage();
  process.exit(0);
}

if (command === 'validate') {
  const file = args[1];
  if (!file) {
    usage();
    process.exit(1);
  }
  const skeleton = JSON.parse(fs.readFileSync(file, 'utf8'));
  const report = validateSkeletonIntegrity(skeleton);
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.ok ? 0 : 1);
}

if (command === 'patch') {
  const skelPath = args[1];
  const patchPath = args[2];
  const outFlag = args.indexOf('--out');
  const outPath = outFlag >= 0 ? args[outFlag + 1] : null;

  if (!skelPath || !patchPath) {
    usage();
    process.exit(1);
  }

  const skeleton = JSON.parse(fs.readFileSync(skelPath, 'utf8'));
  const manifest = JSON.parse(fs.readFileSync(patchPath, 'utf8'));
  const baselineBones = skeleton.bones.map((b) => b.name);

  const summary = applyPatchManifest(skeleton, manifest);
  const report = validateSkeletonIntegrity(skeleton, baselineBones);

  console.log('Patch Summary:', JSON.stringify(summary, null, 2));
  console.log('Validation:', JSON.stringify(report, null, 2));

  if (!report.ok) {
    process.exit(1);
  }
  if (outPath) {
    fs.writeFileSync(outPath, JSON.stringify(skeleton, null, 2), 'utf8');
    console.log('Written patched skeleton to:', outPath);
  }
  process.exit(0);
}

console.error(`Unknown command: ${command}`);
usage();
process.exit(1);
