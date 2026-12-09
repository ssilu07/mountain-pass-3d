import { BIOMES, LEVELS } from '../src/levels.ts';

let passed = 0;
const failures = [];

if (LEVELS.length !== 50) {
  failures.push(`Expected 50 chapters, got ${LEVELS.length}`);
}

const seenIds = new Set();
for (const lvl of LEVELS) {
  const errs = [];
  if (seenIds.has(lvl.id)) errs.push(`Duplicate id ${lvl.id}`);
  seenIds.add(lvl.id);

  if (!BIOMES[lvl.biome]) errs.push(`Invalid biome ${lvl.biome}`);
  if (lvl.ridgeWidth < 5.5) errs.push(`Ridge too narrow: ${lvl.ridgeWidth}`);
  if (lvl.goalZ < 250) errs.push(`Goal too close: ${lvl.goalZ}`);
  if (lvl.checkpointsZ.length < 2) errs.push(`Fewer than 2 checkpoints`);

  for (let i = 0; i < lvl.checkpointsZ.length; i++) {
    const cz = lvl.checkpointsZ[i];
    if (cz <= 25 || cz >= lvl.goalZ - 25) errs.push(`Checkpoint ${cz} out of bounds`);
    if (i > 0 && cz <= lvl.checkpointsZ[i - 1]) errs.push(`Checkpoints not ascending`);
  }

  for (let i = 0; i < lvl.bridges.length; i++) {
    const b = lvl.bridges[i];
    if (b.width < 4.6) errs.push(`Bridge width ${b.width} too narrow for 2.55m truck`);
    if (b.zStart < 25 || b.zEnd > lvl.goalZ - 25) errs.push(`Bridge [${b.zStart},${b.zEnd}] out of bounds`);
    if (i > 0 && b.zStart < lvl.bridges[i - 1].zEnd + 15) errs.push(`Overlapping bridges`);
  }

  for (const rock of lvl.boulders) {
    if (Math.abs(rock.offsetX) > lvl.ridgeWidth) errs.push(`Boulder offset ${rock.offsetX} outside ridge`);
    if (lvl.bridges.some((b) => rock.z >= b.zStart - 10 && rock.z <= b.zEnd + 10)) {
      errs.push(`Boulder at ${rock.z} too close to bridge`);
    }
  }

  if (lvl.type === 'courier' && (!lvl.courierPickupZ || lvl.courierPickupZ >= lvl.goalZ - 40)) {
    errs.push(`Invalid courierPickupZ ${lvl.courierPickupZ}`);
  }
  if (lvl.type === 'rescue' && (!lvl.rescueRoverZ || lvl.rescueRoverZ >= lvl.goalZ - 40)) {
    errs.push(`Invalid rescueRoverZ ${lvl.rescueRoverZ}`);
  }
  if (!Array.isArray(lvl.rockslides) || lvl.rockslides.length < 1) {
    errs.push(`Missing live rockslides`);
  }
  for (const ic of lvl.thinIceSpans) {
    if (ic.width < 5.5) errs.push(`Thin ice width ${ic.width} too narrow`);
    if (lvl.bridges.some((b) => ic.zStart < b.zEnd + 10 && ic.zEnd > b.zStart - 10)) {
      errs.push(`Thin ice overlaps bridge`);
    }
  }

  if (errs.length > 0) {
    failures.push(`${lvl.code} (${lvl.name}): ${errs.join('; ')}`);
  } else {
    passed++;
  }
}

console.log(`VERIFIED ${passed}/${LEVELS.length} CHAPTERS ACROSS 5 BIOMES.`);
if (failures.length > 0) {
  console.error('FAILURES:\n' + failures.join('\n'));
  process.exit(1);
}
