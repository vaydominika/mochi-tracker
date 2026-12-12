import assert from "node:assert/strict";
import { test } from "node:test";
import { levelProgress, pointsForLevel, pointsForPriority } from "@mochi/api-contracts";

test("finished tasks earn a few points, with a small bonus for important ones", () => {
  assert.equal(pointsForPriority("low"), 10);
  assert.equal(pointsForPriority("normal"), 10);
  assert.equal(pointsForPriority("high"), 15);
});

test("levels start at 1 and each one needs a little more than the last", () => {
  assert.deepEqual([1, 2, 3, 10].map(pointsForLevel), [50, 75, 100, 275]);
  assert.deepEqual(levelProgress(0), { level: 1, points: 0, into: 0, needed: 50 });
  assert.deepEqual(levelProgress(49), { level: 1, points: 49, into: 49, needed: 50 });
  assert.deepEqual(levelProgress(50), { level: 2, points: 50, into: 0, needed: 75 });
  assert.deepEqual(levelProgress(124), { level: 2, points: 124, into: 74, needed: 75 });
  assert.deepEqual(levelProgress(125), { level: 3, points: 125, into: 0, needed: 100 });
  // Never below level 1, even for a nonsense total.
  assert.deepEqual(levelProgress(-5), { level: 1, points: 0, into: 0, needed: 50 });
});
