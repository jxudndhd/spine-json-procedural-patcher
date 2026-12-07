/**
 * Spine 3.8+ JSON Procedural Patcher & Integrity Validator
 *
 * Guarantees safe programmatic modifications to exported Spine JSON files:
 *  - Original bone indices [0..N-1] are NEVER shifted (mesh vertex bone weights stay intact).
 *  - Clipped slots are placed strictly inside the target clipping attachment's [start..end] span.
 *  - Supports both Spine 3.8 array-format skins and legacy map-format skins.
 */

function getSkinAttachments(skeleton, skinName = 'default') {
  if (Array.isArray(skeleton.skins)) {
    let skin = skeleton.skins.find((s) => s.name === skinName);
    if (!skin) {
      skin = { name: skinName, attachments: {} };
      skeleton.skins.push(skin);
    }
    if (!skin.attachments) skin.attachments = {};
    return skin.attachments;
  }
  if (!skeleton.skins) skeleton.skins = {};
  if (!skeleton.skins[skinName]) skeleton.skins[skinName] = {};
  return skeleton.skins[skinName];
}

/**
 * Append bones strictly to the end of `skeleton.bones[]` so weighted mesh
 * vertex bone indices are never invalidated.
 */
export function appendBonesSafely(skeleton, newBones) {
  if (!Array.isArray(skeleton.bones)) {
    throw new Error('Invalid Spine JSON: missing bones[] array.');
  }
  const existing = new Set(skeleton.bones.map((b) => b.name));
  const added = [];

  for (const bone of newBones) {
    if (existing.has(bone.name)) continue;
    if (bone.parent && !existing.has(bone.parent)) {
      throw new Error(`Parent bone "${bone.parent}" not found for "${bone.name}".`);
    }
    skeleton.bones.push({ ...bone });
    existing.add(bone.name);
    added.push(bone.name);
  }
  return added;
}

/**
 * Find the clipping attachment's `[clipIdx, endIdx]` slot range and insert
 * new slots right before `endSlot` (or an explicit `beforeSlot` inside the range).
 */
export function insertSlotsInClippingMask(skeleton, clippingSlotName, newSlots, options = {}) {
  const slots = skeleton.slots;
  if (!Array.isArray(slots)) {
    throw new Error('Invalid Spine JSON: missing slots[] array.');
  }

  const clipIdx = slots.findIndex((s) => s.name === clippingSlotName);
  if (clipIdx < 0) {
    throw new Error(`Clipping slot "${clippingSlotName}" not found.`);
  }

  const defSkin = getSkinAttachments(skeleton, options.skinName || 'default');
  const clipSlotAtts = defSkin[clippingSlotName];
  if (!clipSlotAtts) {
    throw new Error(`No skin attachment found for clipping slot "${clippingSlotName}".`);
  }
  const clipAtt = Object.values(clipSlotAtts).find((a) => a && a.type === 'clipping');
  if (!clipAtt || !clipAtt.end) {
    throw new Error(`Slot "${clippingSlotName}" does not contain a valid clipping attachment with an "end" slot.`);
  }

  const endIdx = slots.findIndex((s) => s.name === clipAtt.end);
  if (endIdx <= clipIdx) {
    throw new Error(`Clipping end slot "${clipAtt.end}" is missing or precedes "${clippingSlotName}".`);
  }

  let insertIdx = endIdx;
  if (options.beforeSlot) {
    const customIdx = slots.findIndex((s) => s.name === options.beforeSlot);
    if (customIdx <= clipIdx || customIdx > endIdx) {
      throw new Error(`beforeSlot "${options.beforeSlot}" is outside clipping range (${clipIdx}..${endIdx}).`);
    }
    insertIdx = customIdx;
  }

  const boneSet = new Set(skeleton.bones.map((b) => b.name));
  const existingSlots = new Set(slots.map((s) => s.name));
  const toInsert = [];

  for (const s of newSlots) {
    if (existingSlots.has(s.name)) continue;
    if (!boneSet.has(s.bone)) {
      throw new Error(`Slot "${s.name}" references unknown bone "${s.bone}".`);
    }
    toInsert.push({ ...s });
    existingSlots.add(s.name);
  }

  if (toInsert.length > 0) {
    slots.splice(insertIdx, 0, ...toInsert);
  }
  return {
    inserted: toInsert.map((s) => s.name),
    insertIdx,
    clipRange: [clipIdx, endIdx + toInsert.length],
  };
}

/**
 * Add or update a skin attachment for a slot.
 */
export function addSkinAttachment(skeleton, slotName, attachmentName, data, skinName = 'default') {
  const skin = getSkinAttachments(skeleton, skinName);
  if (!skin[slotName]) skin[slotName] = {};
  skin[slotName][attachmentName] = { ...data };
}

/**
 * Add a procedural animation timeline to `skeleton.animations`.
 */
export function addProceduralAnimation(skeleton, animName, timeline) {
  if (!skeleton.animations) skeleton.animations = {};
  skeleton.animations[animName] = structuredClone(timeline);
}

/**
 * Apply a declarative patch manifest (bones, clippedSlots, attachments, animations)
 * to a Spine JSON skeleton in-place.
 */
export function applyPatchManifest(skeleton, manifest) {
  const summary = {
    addedBones: [],
    insertedSlots: [],
    addedAttachments: 0,
    addedAnimations: [],
  };

  if (Array.isArray(manifest.appendBones)) {
    summary.addedBones = appendBonesSafely(skeleton, manifest.appendBones);
  }

  if (Array.isArray(manifest.clippedSlotGroups)) {
    for (const group of manifest.clippedSlotGroups) {
      const res = insertSlotsInClippingMask(
        skeleton,
        group.clippingSlot,
        group.slots,
        { beforeSlot: group.beforeSlot, skinName: group.skinName }
      );
      summary.insertedSlots.push(...res.inserted);
    }
  }

  if (Array.isArray(manifest.attachments)) {
    for (const att of manifest.attachments) {
      addSkinAttachment(skeleton, att.slot, att.name, att.data, att.skin || 'default');
      summary.addedAttachments++;
    }
  }

  if (manifest.animations && typeof manifest.animations === 'object') {
    for (const [animName, timeline] of Object.entries(manifest.animations)) {
      addProceduralAnimation(skeleton, animName, timeline);
      summary.addedAnimations.push(animName);
    }
  }

  return summary;
}

/**
 * Validate structural integrity of a Spine JSON skeleton.
 * Optionally compares against `baselineBoneNames` to guarantee zero bone-index shifts.
 */
export function validateSkeletonIntegrity(skeleton, baselineBoneNames = null) {
  const errors = [];
  const bones = skeleton.bones || [];
  const slots = skeleton.slots || [];

  // 1. Check baseline bone index preservation
  if (Array.isArray(baselineBoneNames)) {
    for (let i = 0; i < baselineBoneNames.length; i++) {
      if (!bones[i] || bones[i].name !== baselineBoneNames[i]) {
        errors.push(`Bone index ${i} shifted: expected "${baselineBoneNames[i]}", got "${bones[i]?.name}"`);
      }
    }
  }

  // 2. Verify bone parent references & uniqueness
  const boneNames = new Set();
  for (let i = 0; i < bones.length; i++) {
    const b = bones[i];
    if (boneNames.has(b.name)) errors.push(`Duplicate bone name "${b.name}" at index ${i}`);
    if (b.parent && !boneNames.has(b.parent)) {
      errors.push(`Bone "${b.name}" references missing or forward-declared parent "${b.parent}"`);
    }
    boneNames.add(b.name);
  }

  // 3. Verify slot bone references & uniqueness
  const slotNames = new Set();
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    if (slotNames.has(s.name)) errors.push(`Duplicate slot name "${s.name}" at index ${i}`);
    if (!boneNames.has(s.bone)) errors.push(`Slot "${s.name}" references unknown bone "${s.bone}"`);
    slotNames.add(s.name);
  }

  // 4. Verify animation slot & bone references
  if (skeleton.animations) {
    for (const [animName, anim] of Object.entries(skeleton.animations)) {
      if (anim.bones) {
        for (const bn of Object.keys(anim.bones)) {
          if (!boneNames.has(bn)) errors.push(`Animation "${animName}" references unknown bone "${bn}"`);
        }
      }
      if (anim.slots) {
        for (const sn of Object.keys(anim.slots)) {
          if (!slotNames.has(sn)) errors.push(`Animation "${animName}" references unknown slot "${sn}"`);
        }
      }
    }
  }

  return {
    ok: errors.length === 0,
    boneCount: bones.length,
    slotCount: slots.length,
    animationCount: Object.keys(skeleton.animations || {}).length,
    errors,
  };
}
