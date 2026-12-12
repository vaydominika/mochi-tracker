import { z } from "zod";

// Points and levels (gentle progress for finished tasks). Kept small on
// purpose: points only come from finishing things, and nothing is ever lost
// except by undoing a completion, which takes back exactly what it gave.
export const taskPoints = { low: 10, normal: 10, high: 15 } as const;

/** Points a finished task earns: a small bonus for important ones. */
export function pointsForPriority(priority: keyof typeof taskPoints): number {
  return taskPoints[priority];
}

/** Points needed to go from this level to the next: 50, then 25 more each level. */
export function pointsForLevel(level: number): number {
  return 50 + 25 * (level - 1);
}

export type LevelProgress = { level: number; points: number; into: number; needed: number };

/** Where a points total sits: the level, and how far into it. */
export function levelProgress(points: number): LevelProgress {
  let level = 1;
  let into = Math.max(0, Math.floor(points));
  while (into >= pointsForLevel(level)) { into -= pointsForLevel(level); level += 1; }
  return { level, points: Math.max(0, Math.floor(points)), into, needed: pointsForLevel(level) };
}

export const progressSchema = z.object({ points: z.number().int().nonnegative(), showLevel: z.boolean() }).strict();
export type Progress = z.infer<typeof progressSchema>;
