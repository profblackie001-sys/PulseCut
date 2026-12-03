import {
  applyEasing,
  evaluateKeyframeValue,
  upsertKeyframe,
  removeKeyframe,
  findClosestKeyframe,
  generateKenBurnsPreset,
  generateFadePreset,
} from '../utils/keyframeEngine';
import { ClipKeyframe } from '../types';

interface TestResult {
  name: string;
  passed: boolean;
  message: string;
}

const results: TestResult[] = [];

function assert(condition: boolean, name: string, message: string) {
  results.push({
    name,
    passed: condition,
    message: condition ? message : `FAIL: ${message}`,
  });
  const symbol = condition ? '✅ PASS:' : '❌ FAIL:';
  console.log(`  ${symbol} ${name} --- ${message}`);
}

console.log('======================================================');
console.log('  RUNNING TIMELINE KEYFRAME ENGINE TESTS');
console.log('======================================================\n');

// ---------------------------------------------------------------------------
// TEST 1: Mathematical Easing Curves
// ---------------------------------------------------------------------------
console.log('--- TEST 1: Easing Mathematics ---');
{
  const lin0 = applyEasing(0, 'linear');
  const lin50 = applyEasing(0.5, 'linear');
  const lin100 = applyEasing(1, 'linear');
  const easeInOutMid = applyEasing(0.5, 'easeInOut');
  const easeInOutQuarter = applyEasing(0.25, 'easeInOut');

  const linOk = lin0 === 0 && lin50 === 0.5 && lin100 === 1;
  const easeOk = easeInOutMid === 0.5 && easeInOutQuarter === 0.125;

  assert(
    linOk && easeOk,
    'Easing Math',
    `Linear and S-curve easeInOut formulas evaluate correctly (linear mid=${lin50}, eased quarter=${easeInOutQuarter})`
  );
}

// ---------------------------------------------------------------------------
// TEST 2: Multi-Keyframe Interpolation & Boundary Clamping
// ---------------------------------------------------------------------------
console.log('--- TEST 2: Multi-Keyframe Value Evaluation ---');
{
  const kfs: ClipKeyframe[] = [
    { id: '1', property: 'scale', timeOffset: 2.0, value: 1.0, easing: 'linear' },
    { id: '2', property: 'scale', timeOffset: 6.0, value: 2.0, easing: 'linear' },
  ];

  const beforeVal = evaluateKeyframeValue(kfs, 'scale', 0.5, 0.5); // should clamp to first: 1.0
  const midVal = evaluateKeyframeValue(kfs, 'scale', 4.0, 0.5); // halfway between 1.0 and 2.0: 1.5
  const afterVal = evaluateKeyframeValue(kfs, 'scale', 8.0, 0.5); // should clamp to last: 2.0
  const fallbackVal = evaluateKeyframeValue(kfs, 'opacity', 4.0, 0.85); // no opacity kfs: fallback 0.85

  const evalOk =
    Math.abs(beforeVal - 1.0) < 0.001 &&
    Math.abs(midVal - 1.5) < 0.001 &&
    Math.abs(afterVal - 2.0) < 0.001 &&
    Math.abs(fallbackVal - 0.85) < 0.001;

  assert(
    evalOk,
    'Interpolation & Boundary Clamping',
    `Before first=${beforeVal}, Midway=${midVal}, After last=${afterVal}, Isolated fallback=${fallbackVal}`
  );
}

// ---------------------------------------------------------------------------
// TEST 3: Keyframe Snapping, Upsert, and Removal
// ---------------------------------------------------------------------------
console.log('--- TEST 3: Upsert and Removal Mutators ---');
{
  let list = upsertKeyframe([], { property: 'volume', timeOffset: 4.0, value: 0.5 });
  list = upsertKeyframe(list, { property: 'volume', timeOffset: 1.0, value: 0.2 });
  // Should sort ascending: [1.0s, 4.0s]
  const isSorted = list.length === 2 && list[0].timeOffset === 1.0 && list[1].timeOffset === 4.0;

  // Update existing within 0.05s tolerance
  list = upsertKeyframe(list, { property: 'volume', timeOffset: 1.02, value: 0.85 }, 0.05);
  const isUpdated = list.length === 2 && list[0].value === 0.85;

  // Remove keyframe
  const removed = removeKeyframe(list, list[0].id);
  const isRemoved = removed.length === 1 && removed[0].timeOffset === 4.0;

  // Closest lookup
  const closest = findClosestKeyframe(removed, 4.03, 'volume', 0.08);
  const lookupOk = !!closest && closest.timeOffset === 4.0;

  assert(
    isSorted && isUpdated && isRemoved && lookupOk,
    'Keyframe Mutations',
    'Upsert sorting, near-tolerance updating, ID deletion, and time proximity lookups passed'
  );
}

// ---------------------------------------------------------------------------
// TEST 4: Ken Burns & Audio Fade Animation Presets
// ---------------------------------------------------------------------------
console.log('--- TEST 4: Animation Presets ---');
{
  const duration = 8.0;
  const zoomIn = generateKenBurnsPreset(duration, 'zoomIn');
  const zoomOut = generateKenBurnsPreset(duration, 'zoomOut');
  const fadeCurve = generateFadePreset(duration, 'volume', 1.0, 1.0, 1.0);

  const zoomInOk =
    zoomIn.length === 2 &&
    zoomIn[0].property === 'scale' &&
    zoomIn[0].value === 1.0 &&
    zoomIn[1].timeOffset === duration &&
    zoomIn[1].value === 1.15;

  const zoomOutOk =
    zoomOut.length === 2 &&
    zoomOut[0].value === 1.15 &&
    zoomOut[1].value === 1.0;

  const fadeOk =
    fadeCurve.length >= 3 &&
    fadeCurve[0].value === 0.0 &&
    fadeCurve[fadeCurve.length - 1].value === 0.0;

  assert(
    zoomInOk && zoomOutOk && fadeOk,
    'Ken Burns & Audio Presets',
    `Zoom In (1.0 -> 1.15), Zoom Out (1.15 -> 1.0), Audio Fade curve points verified`
  );
}

console.log('\n======================================================');
const passed = results.filter((r) => r.passed).length;
console.log(`  TOTAL TESTS: ${results.length}`);
console.log(`  PASSED:      ${passed}`);
console.log(`  FAILED:      ${results.length - passed}`);
console.log('======================================================\n');

if (passed !== results.length) {
  process.exit(1);
}
