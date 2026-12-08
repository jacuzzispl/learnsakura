import { describe, expect, it } from 'vitest';
import {
  computeWritingRating,
  matchStroke,
  parseSvgPathToPolyline,
  resamplePolyline,
} from '../handwritingMatcher.ts';

// KanjiVG strokes for 一 (one) and 火 (fire)
const STROKE_ONE = 'M 12.5,54.5 L 96.5,54.5';
const FIRE_STROKES = [
  'M 24.5,33.75 C 27.62,40.38 30.88,48.5 31.75,54.5',
  'M 82.75,27.5 C 83.25,29.12 82.65,30.75 81.25,32.25 C 76.12,37.75 70.5,43.25 65.5,46.75',
  'M 52.5,14.25 C 54.12,16.12 54.5,18.75 54.5,21.5 C 54.5,58.5 41.25,79.5 18.25,92.25',
  'M 52.25,52.25 C 62.5,67.5 74.5,80.25 89.25,89.75',
];

const CANVAS_SIZE = 327; // 3x KanjiVG 109

function toCanvasPoints(d: string, canvasSize = CANVAS_SIZE) {
  const poly = resamplePolyline(parseSvgPathToPolyline(d), 24);
  const scale = canvasSize / 109;
  return poly.map((p) => ({ x: p.x * scale, y: p.y * scale }));
}

describe('handwritingMatcher deterministic geometric validation', () => {
  it('accepts an accurate stroke in Stage 1, 2, and 3', () => {
    const pts = toCanvasPoints(FIRE_STROKES[2]);
    for (const stage of [1, 2, 3] as const) {
      const result = matchStroke(pts, FIRE_STROKES[2], stage, CANVAS_SIZE);
      expect(result.matched).toBe(true);
      expect(result.reason).toBe('ok');
    }
  });

  it('rejects a reversed stroke (drawn from end to start)', () => {
    const reversed = toCanvasPoints(STROKE_ONE).reverse();
    const result = matchStroke(reversed, STROKE_ONE, 1, CANVAS_SIZE);
    expect(result.matched).toBe(false);
    expect(result.reason).toBe('wrong_direction');
  });

  it('rejects an out-of-order stroke (drawing stroke 2 when stroke 1 is expected)', () => {
    const stroke2 = toCanvasPoints(FIRE_STROKES[1]);
    const result = matchStroke(stroke2, FIRE_STROKES[0], 1, CANVAS_SIZE);
    expect(result.matched).toBe(false);
  });

  it('accepts a sloppy-but-valid stroke with natural hand wobble', () => {
    const pts = toCanvasPoints(STROKE_ONE).map((p, idx) => ({
      x: p.x + Math.sin(idx) * 4,
      y: p.y + (idx % 2 === 0 ? 6 : -5) + 4,
    }));
    const result = matchStroke(pts, STROKE_ONE, 2, CANVAS_SIZE);
    expect(result.matched).toBe(true);
  });

  it('rejects a stroke drawn in the completely wrong position', () => {
    const shifted = toCanvasPoints(STROKE_ONE).map((p) => ({
      x: p.x,
      y: p.y - 140, // top edge instead of middle
    }));
    const result = matchStroke(shifted, STROKE_ONE, 1, CANVAS_SIZE);
    expect(result.matched).toBe(false);
    expect(result.reason).toBe('wrong_position');
  });

  it('rejects a tiny accidental tap', () => {
    const tap = [
      { x: 160, y: 160 },
      { x: 162, y: 161 },
    ];
    const result = matchStroke(tap, STROKE_ONE, 1, CANVAS_SIZE);
    expect(result.matched).toBe(false);
    expect(result.reason).toBe('too_short');
  });

  it('scores writing FSRS rating based on mistakes and hints', () => {
    expect(computeWritingRating(0, 0, 4)).toBe(4); // Easy
    expect(computeWritingRating(1, 0, 4)).toBe(3); // Good
    expect(computeWritingRating(2, 0, 4)).toBe(2); // Hard
    expect(computeWritingRating(5, 1, 4)).toBe(1); // Again
  });
});
