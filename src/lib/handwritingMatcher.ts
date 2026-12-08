import type { FsrsRating } from './fsrsEngine.ts';

export interface Point {
  x: number;
  y: number;
}

export interface StrokeMatchResult {
  matched: boolean;
  reason: 'ok' | 'too_short' | 'wrong_direction' | 'wrong_position' | 'shape_mismatch';
  frechetDistance: number;
  dtwDistance: number;
  directionCosine: number;
  startDistance: number;
}

const KANJIVG_SIZE = 109;

/**
 * Parse an SVG path `d` attribute (KanjiVG M, L, C, Q, H, V, Z commands)
 * into a dense sequence of 2D points in the 109x109 coordinate space.
 */
export function parseSvgPathToPolyline(d: string, samplesPerCurve = 16): Point[] {
  const tokens = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi);
  if (!tokens) return [];

  const points: Point[] = [];
  let i = 0;
  let cmd = '';
  let cx = 0;
  let cy = 0;
  let startX = 0;
  let startY = 0;

  const isCommand = (t: string) => /^[a-zA-Z]$/.test(t);
  const nextNum = () => parseFloat(tokens[i++]);

  while (i < tokens.length) {
    if (isCommand(tokens[i])) {
      cmd = tokens[i++];
    }

    switch (cmd) {
      case 'M': {
        cx = nextNum();
        cy = nextNum();
        startX = cx;
        startY = cy;
        points.push({ x: cx, y: cy });
        cmd = 'L';
        break;
      }
      case 'm': {
        cx += nextNum();
        cy += nextNum();
        startX = cx;
        startY = cy;
        points.push({ x: cx, y: cy });
        cmd = 'l';
        break;
      }
      case 'L': {
        const x = nextNum();
        const y = nextNum();
        for (let s = 1; s <= 4; s++) {
          const t = s / 4;
          points.push({ x: cx + (x - cx) * t, y: cy + (y - cy) * t });
        }
        cx = x;
        cy = y;
        break;
      }
      case 'l': {
        const x = cx + nextNum();
        const y = cy + nextNum();
        for (let s = 1; s <= 4; s++) {
          const t = s / 4;
          points.push({ x: cx + (x - cx) * t, y: cy + (y - cy) * t });
        }
        cx = x;
        cy = y;
        break;
      }
      case 'H': {
        const x = nextNum();
        points.push({ x, y: cy });
        cx = x;
        break;
      }
      case 'h': {
        const x = cx + nextNum();
        points.push({ x, y: cy });
        cx = x;
        break;
      }
      case 'V': {
        const y = nextNum();
        points.push({ x: cx, y });
        cy = y;
        break;
      }
      case 'v': {
        const y = cy + nextNum();
        points.push({ x: cx, y });
        cy = y;
        break;
      }
      case 'C': {
        const x1 = nextNum();
        const y1 = nextNum();
        const x2 = nextNum();
        const y2 = nextNum();
        const x = nextNum();
        const y = nextNum();
        for (let s = 1; s <= samplesPerCurve; s++) {
          const t = s / samplesPerCurve;
          const mt = 1 - t;
          points.push({
            x: mt * mt * mt * cx + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * x,
            y: mt * mt * mt * cy + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * y,
          });
        }
        cx = x;
        cy = y;
        break;
      }
      case 'c': {
        const x1 = cx + nextNum();
        const y1 = cy + nextNum();
        const x2 = cx + nextNum();
        const y2 = cy + nextNum();
        const x = cx + nextNum();
        const y = cy + nextNum();
        for (let s = 1; s <= samplesPerCurve; s++) {
          const t = s / samplesPerCurve;
          const mt = 1 - t;
          points.push({
            x: mt * mt * mt * cx + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * x,
            y: mt * mt * mt * cy + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * y,
          });
        }
        cx = x;
        cy = y;
        break;
      }
      case 'Q': {
        const x1 = nextNum();
        const y1 = nextNum();
        const x = nextNum();
        const y = nextNum();
        for (let s = 1; s <= samplesPerCurve; s++) {
          const t = s / samplesPerCurve;
          const mt = 1 - t;
          points.push({
            x: mt * mt * cx + 2 * mt * t * x1 + t * t * x,
            y: mt * mt * cy + 2 * mt * t * y1 + t * t * y,
          });
        }
        cx = x;
        cy = y;
        break;
      }
      case 'q': {
        const x1 = cx + nextNum();
        const y1 = cy + nextNum();
        const x = cx + nextNum();
        const y = cy + nextNum();
        for (let s = 1; s <= samplesPerCurve; s++) {
          const t = s / samplesPerCurve;
          const mt = 1 - t;
          points.push({
            x: mt * mt * cx + 2 * mt * t * x1 + t * t * x,
            y: mt * mt * cy + 2 * mt * t * y1 + t * t * y,
          });
        }
        cx = x;
        cy = y;
        break;
      }
      case 'Z':
      case 'z': {
        points.push({ x: startX, y: startY });
        cx = startX;
        cy = startY;
        i++;
        break;
      }
      default: {
        i++;
        break;
      }
    }
  }

  return points;
}

export function pathLength(points: Point[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    len += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return len;
}

/**
 * Resample a polyline to N equidistant points.
 */
export function resamplePolyline(points: Point[], n = 32): Point[] {
  if (points.length === 0) return [];
  if (points.length === 1) return Array.from({ length: n }, () => ({ ...points[0] }));

  const totalLen = pathLength(points);
  if (totalLen < 1e-6) {
    return Array.from({ length: n }, () => ({ ...points[0] }));
  }

  const step = totalLen / (n - 1);
  const resampled: Point[] = [{ ...points[0] }];
  let accumulated = 0;
  let prev = points[0];

  for (let i = 1; i < points.length; i++) {
    let curr = points[i];
    let segLen = Math.hypot(curr.x - prev.x, curr.y - prev.y);

    while (accumulated + segLen >= step && resampled.length < n) {
      const ratio = (step - accumulated) / segLen;
      const nx = prev.x + ratio * (curr.x - prev.x);
      const ny = prev.y + ratio * (curr.y - prev.y);
      const newPt = { x: nx, y: ny };
      resampled.push(newPt);
      prev = newPt;
      segLen = Math.hypot(curr.x - prev.x, curr.y - prev.y);
      accumulated = 0;
    }
    accumulated += segLen;
    prev = curr;
  }

  while (resampled.length < n) {
    resampled.push({ ...points[points.length - 1] });
  }
  return resampled;
}

/**
 * Normalize a point sequence around its centroid and scale by bounding diagonal
 * (preserving aspect ratio so straight horizontal/vertical strokes stay distinct).
 */
export function normalizePoints(points: Point[]): Point[] {
  if (points.length === 0) return [];
  let sumX = 0;
  let sumY = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const p of points) {
    sumX += p.x;
    sumY += p.y;
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  const cx = sumX / points.length;
  const cy = sumY / points.length;
  const diag = Math.max(1e-3, Math.hypot(maxX - minX, maxY - minY));

  return points.map((p) => ({
    x: (p.x - cx) / diag,
    y: (p.y - cy) / diag,
  }));
}

/**
 * Discrete Fréchet distance between two polylines of equal/arbitrary length.
 */
export function discreteFrechetDistance(p: Point[], q: Point[]): number {
  const n = p.length;
  const m = q.length;
  if (n === 0 || m === 0) return Infinity;

  const ca = Array.from({ length: n }, () => new Float64Array(m).fill(-1));

  const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      const d = dist(p[i], q[j]);
      if (i === 0 && j === 0) {
        ca[i][j] = d;
      } else if (i > 0 && j === 0) {
        ca[i][j] = Math.max(ca[i - 1][0], d);
      } else if (i === 0 && j > 0) {
        ca[i][j] = Math.max(ca[0][j - 1], d);
      } else {
        ca[i][j] = Math.max(
          Math.min(ca[i - 1][j], ca[i - 1][j - 1], ca[i][j - 1]),
          d
        );
      }
    }
  }
  return ca[n - 1][m - 1];
}

/**
 * Normalized Dynamic Time Warping (DTW) distance.
 */
export function dtwDistance(p: Point[], q: Point[]): number {
  const n = p.length;
  const m = q.length;
  if (n === 0 || m === 0) return Infinity;

  const dp = Array.from({ length: n + 1 }, () =>
    new Float64Array(m + 1).fill(Infinity)
  );
  dp[0][0] = 0;

  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const cost = Math.hypot(p[i - 1].x - q[j - 1].x, p[i - 1].y - q[j - 1].y);
      dp[i][j] = cost + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[n][m] / (n + m);
}

/**
 * Deterministic geometric matcher validating a user stroke against a KanjiVG SVG path.
 * Scales user points from canvasSize into 109x109 KanjiVG coordinates, verifies
 * minimum length, stroke direction, position in kanji box, and Fréchet/DTW shape.
 */
export function matchStroke(
  rawUserPoints: Point[],
  referenceSvgPath: string,
  stage: 1 | 2 | 3,
  canvasSize: number
): StrokeMatchResult {
  const refPolyline = parseSvgPathToPolyline(referenceSvgPath);
  if (refPolyline.length === 0 || rawUserPoints.length < 2) {
    return {
      matched: false,
      reason: 'too_short',
      frechetDistance: Infinity,
      dtwDistance: Infinity,
      directionCosine: 0,
      startDistance: Infinity,
    };
  }

  // Scale raw user points into 109x109 KanjiVG coordinate space
  const scale = KANJIVG_SIZE / Math.max(1, canvasSize);
  const userInRefSpace = rawUserPoints.map((p) => ({
    x: p.x * scale,
    y: p.y * scale,
  }));

  const refLength = pathLength(refPolyline);
  const userLength = pathLength(userInRefSpace);
  if (userLength < Math.max(4, refLength * 0.25)) {
    return {
      matched: false,
      reason: 'too_short',
      frechetDistance: Infinity,
      dtwDistance: Infinity,
      directionCosine: 0,
      startDistance: Infinity,
    };
  }

  const N = 32;
  const userResampled = resamplePolyline(userInRefSpace, N);
  const refResampled = resamplePolyline(refPolyline, N);

  // Check overall start-to-end stroke direction (reject reversed strokes!)
  const uStart = userResampled[0];
  const uEnd = userResampled[N - 1];
  const rStart = refResampled[0];
  const rEnd = refResampled[N - 1];

  const uVec = { x: uEnd.x - uStart.x, y: uEnd.y - uStart.y };
  const rVec = { x: rEnd.x - rStart.x, y: rEnd.y - rStart.y };
  const uMag = Math.hypot(uVec.x, uVec.y);
  const rMag = Math.hypot(rVec.x, rVec.y);

  let directionCosine = 1;
  if (uMag > 2 && rMag > 2) {
    directionCosine = (uVec.x * rVec.x + uVec.y * rVec.y) / (uMag * rMag);
  }

  // Tolerance settings tighten slightly from Stage 1 -> Stage 3
  const minCosine = stage === 1 ? 0.35 : stage === 2 ? 0.4 : 0.45;
  const maxPositionDrift = stage === 1 ? 30 : stage === 2 ? 34 : 38; // Independent recall allows slight centering drift
  const maxFrechetNorm = stage === 1 ? 0.48 : stage === 2 ? 0.44 : 0.4;
  const maxDtwNorm = stage === 1 ? 0.22 : stage === 2 ? 0.2 : 0.18;

  const startDistance = Math.hypot(uStart.x - rStart.x, uStart.y - rStart.y);
  const endDistance = Math.hypot(uEnd.x - rEnd.x, uEnd.y - rEnd.y);

  // Midpoint proximity check prevents drawing a parallel stroke on the wrong side
  const uMid = userResampled[Math.floor(N / 2)];
  const rMid = refResampled[Math.floor(N / 2)];
  const midDistance = Math.hypot(uMid.x - rMid.x, uMid.y - rMid.y);

  // Direction check (also checks if user started at end & ended at start)
  if (directionCosine < minCosine) {
    return {
      matched: false,
      reason: 'wrong_direction',
      frechetDistance: Infinity,
      dtwDistance: Infinity,
      directionCosine,
      startDistance,
    };
  }

  if (
    startDistance > maxPositionDrift ||
    endDistance > maxPositionDrift * 1.15 ||
    midDistance > maxPositionDrift
  ) {
    return {
      matched: false,
      reason: 'wrong_position',
      frechetDistance: Infinity,
      dtwDistance: Infinity,
      directionCosine,
      startDistance,
    };
  }

  // Shape comparison via normalized Fréchet & DTW
  const userNorm = normalizePoints(userResampled);
  const refNorm = normalizePoints(refResampled);
  const frechet = discreteFrechetDistance(userNorm, refNorm);
  const dtw = dtwDistance(userNorm, refNorm);

  // Check absolute length ratio (reject wildly oversized/undersized strokes)
  const lenRatio = userLength / Math.max(1, refLength);
  if (lenRatio < 0.45 || lenRatio > 2.2) {
    return {
      matched: false,
      reason: 'shape_mismatch',
      frechetDistance: frechet,
      dtwDistance: dtw,
      directionCosine,
      startDistance,
    };
  }

  const shapeOk = frechet <= maxFrechetNorm && dtw <= maxDtwNorm;

  return {
    matched: shapeOk,
    reason: shapeOk ? 'ok' : 'shape_mismatch',
    frechetDistance: frechet,
    dtwDistance: dtw,
    directionCosine,
    startDistance,
  };
}

export function computeWritingRating(
  mistakes: number,
  hintsUsed: number,
  totalStrokes: number
): FsrsRating {
  const penalty = mistakes + hintsUsed * 2;
  if (penalty === 0) return 4; // Easy
  if (penalty <= Math.max(1, Math.floor(totalStrokes * 0.25))) return 3; // Good
  if (penalty <= Math.max(3, Math.floor(totalStrokes * 0.75))) return 2; // Hard
  return 1; // Again
}

/**
 * Render smooth quadratic Bezier SVG path string from raw pointer points
 * for visual ink polish without distorting validation.
 */
export function smoothPointsToSvgPath(points: Point[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  }

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const midX = (points[i].x + points[i + 1].x) / 2;
    const midY = (points[i].y + points[i + 1].y) / 2;
    d += ` Q ${points[i].x.toFixed(1)} ${points[i].y.toFixed(1)}, ${midX.toFixed(1)} ${midY.toFixed(1)}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}
