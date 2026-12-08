import { onAuthStateChanged, signInWithPopup, type User } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import {
  matchStroke,
  parseSvgPathToPolyline,
  smoothPointsToSvgPath,
  type Point,
} from '../lib/handwritingMatcher.ts';

interface KanjiPagePayload {
  character: string;
  strokesSvg: string[];
  meanings: string[];
  jlpt: string | null;
}

interface IndexItem {
  c: string; // character
  m: string; // primary meaning
  ms: string[]; // all meanings
  on: string[];
  kun: string[];
  rom: string[];
  jlpt: string | null;
  grade: number | null;
  strokes: number;
  freq: number | null;
  theme: string;
}

interface ServerSkill {
  itemType: string;
  itemId: number;
  skillFacet: string;
  status: string;
  due: string;
}

interface LearnedCharMap {
  byChar: Map<string, { status: 'new' | 'learning' | 'mastered' | 'due'; learned: boolean }>;
}

const KANJIVG_SIZE = 109;
const SHARED_PREFS_KEY = 'sakura_prefs_v1';
const GUEST_STORAGE_KEY = 'sakura_kanji_guest_v1';

function readDrawHoldKey(): string {
  try {
    const raw = localStorage.getItem(SHARED_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { drawHoldKey?: string };
      if (parsed.drawHoldKey && /^[a-zA-Z]$/.test(parsed.drawHoldKey)) {
        return parsed.drawHoldKey.toLowerCase();
      }
    }
    const guestRaw = localStorage.getItem(GUEST_STORAGE_KEY);
    if (guestRaw) {
      const guest = JSON.parse(guestRaw) as { settings?: { drawHoldKey?: string } };
      const k = guest?.settings?.drawHoldKey;
      if (k && /^[a-zA-Z]$/.test(k)) {
        return k.toLowerCase();
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return 'd';
}

// ---------------------------------------------------------------------------
// 1. Furigana Toggle (Example Sentences on /kanji/<character>)
// ---------------------------------------------------------------------------
function initFuriganaToggle() {
  const btn = document.getElementById('furigana-toggle-btn');
  const container = document.getElementById('sentences-list');
  if (!btn || !container) return;

  let enabled = true;
  btn.addEventListener('click', () => {
    enabled = !enabled;
    container.classList.toggle('furigana-hidden', !enabled);
    btn.textContent = enabled ? 'Hide furigana' : 'Show furigana';
    btn.setAttribute('aria-pressed', String(enabled));
  });
}

// ---------------------------------------------------------------------------
// 2. Stroke Order Animation (Reliable RAF animation for Replay & Slow)
// ---------------------------------------------------------------------------
function initStrokeAnimation(payload: KanjiPagePayload) {
  const svg = document.getElementById('stroke-anim-svg') as SVGSVGElement | null;
  const replayBtn = document.getElementById('stroke-anim-replay');
  const slowBtn = document.getElementById('stroke-anim-slow');
  const statusEl = document.getElementById('stroke-anim-status');
  if (!svg || !payload.strokesSvg.length) return;

  const paths = Array.from(svg.querySelectorAll('path[data-stroke-idx]')) as SVGPathElement[];
  let rafId: number | null = null;
  let pauseTimerId: number | null = null;
  let runToken = 0;

  const stopPlayback = () => {
    runToken += 1;
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (pauseTimerId !== null) {
      window.clearTimeout(pauseTimerId);
      pauseTimerId = null;
    }
  };

  const getPathLengthSafe = (p: SVGPathElement): number => {
    try {
      if (typeof p.getTotalLength === 'function') {
        const len = p.getTotalLength();
        if (Number.isFinite(len) && len > 0) {
          return Math.max(4, Math.ceil(len) + 2);
        }
      }
    } catch {
      // Fallback below
    }
    return 120;
  };

  const playSequence = (stepMs: number) => {
    stopPlayback();
    const token = runToken;

    const lengths = paths.map((p) => getPathLengthSafe(p));
    paths.forEach((p, idx) => {
      const len = lengths[idx];
      p.style.transition = 'none';
      p.style.stroke = 'var(--line)';
      p.style.strokeDasharray = `${len} ${len}`;
      p.style.strokeDashoffset = `${len}`;
    });

    const animateStroke = (idx: number) => {
      if (token !== runToken) return;
      if (idx >= paths.length) {
        paths.forEach((p) => {
          p.style.stroke = 'var(--text)';
          p.style.strokeDasharray = 'none';
          p.style.strokeDashoffset = '0';
        });
        if (statusEl) statusEl.textContent = `Complete · ${paths.length} strokes`;
        return;
      }

      const p = paths[idx];
      const len = lengths[idx];
      const drawMs = Math.max(180, Math.round(stepMs * 0.78));
      const pauseMs = Math.max(60, Math.round(stepMs * 0.22));
      const startTime = performance.now();

      p.style.stroke = 'var(--accent)';
      if (statusEl) statusEl.textContent = `Stroke ${idx + 1} of ${paths.length}`;

      const tick = (now: number) => {
        if (token !== runToken) return;
        const t = Math.min(1, (now - startTime) / drawMs);
        // Smooth ease-out cubic
        const eased = 1 - Math.pow(1 - t, 3);
        const offset = len * (1 - eased);
        p.style.strokeDashoffset = `${offset}`;

        if (t < 1) {
          rafId = window.requestAnimationFrame(tick);
        } else {
          rafId = null;
          p.style.stroke = 'var(--text)';
          p.style.strokeDasharray = 'none';
          p.style.strokeDashoffset = '0';
          pauseTimerId = window.setTimeout(() => {
            animateStroke(idx + 1);
          }, pauseMs);
        }
      };

      rafId = window.requestAnimationFrame(tick);
    };

    animateStroke(0);
  };

  replayBtn?.addEventListener('click', () => playSequence(480));
  slowBtn?.addEventListener('click', () => playSequence(950));
}

// ---------------------------------------------------------------------------
// 3. Interactive Writing Practice Island (Trace / Recall / Check)
// ---------------------------------------------------------------------------
function initWritingPractice(payload: KanjiPagePayload) {
  const root = document.getElementById('writing-practice-root');
  if (!root || payload.strokesSvg.length === 0) return;

  type PracticeMode = 'trace' | 'recall' | 'check';
  let mode: PracticeMode = 'trace';
  let showOrderOverlay = true;
  let completedPaths: string[] = [];
  let drawnUserPaths: string[] = [];
  let currentPoints: Point[] = [];
  let isDrawing = false;
  let keyDrawActive = false;
  let activePointerId: number | null = null;
  let activePointerType: string | null = null;
  let failedStrokeD: string | null = null;
  let hintStrokeIdx: number | null = null;
  let showHintButton = false;
  let answerRevealed = false;
  let feedbackText = `Stroke 1 of ${payload.strokesSvg.length}`;
  let feedbackIsError = false;
  let lastCursorClient: { x: number; y: number } | null = null;
  let drawHoldKey = readDrawHoldKey();

  const totalStrokes = payload.strokesSvg.length;

  root.innerHTML = `
    <div class="writing-practice-shell">
      <div class="wp-topbar">
        <div class="wp-modes" role="tablist" aria-label="Writing practice mode">
          <button type="button" role="tab" data-mode="trace" aria-selected="true" class="wp-tab is-active">Trace</button>
          <button type="button" role="tab" data-mode="recall" aria-selected="false" class="wp-tab">Recall</button>
          <button type="button" role="tab" data-mode="check" aria-selected="false" class="wp-tab">Check</button>
        </div>
        <button type="button" id="wp-toggle-order" aria-pressed="true" class="wp-toggle">
          Show stroke order
        </button>
      </div>

      <div class="wp-canvas-frame">
        <svg id="wp-svg" viewBox="0 0 109 109" class="wp-svg" role="img" aria-label="Kanji writing practice canvas for ${payload.character}">
          <line x1="54.5" y1="0" x2="54.5" y2="109" stroke="var(--line)" stroke-width="0.6" stroke-dasharray="2.5 2.5" />
          <line x1="0" y1="54.5" x2="109" y2="54.5" stroke="var(--line)" stroke-width="0.6" stroke-dasharray="2.5 2.5" />
          <line x1="0" y1="0" x2="109" y2="109" stroke="var(--line)" stroke-opacity="0.45" stroke-width="0.4" />
          <line x1="109" y1="0" x2="0" y2="109" stroke="var(--line)" stroke-opacity="0.45" stroke-width="0.4" />
          <g id="wp-ghost-layer"></g>
          <g id="wp-done-layer"></g>
          <g id="wp-hint-layer"></g>
          <g id="wp-fail-layer"></g>
          <g id="wp-live-layer"></g>
          <g id="wp-marker-layer"></g>
        </svg>
      </div>

      <div id="wp-feedback" class="wp-feedback" aria-live="polite">
        <span id="wp-feedback-text">Stroke 1 of ${totalStrokes}</span>
        <button type="button" id="wp-hint-offer" class="wp-hint-offer" hidden>Show hint</button>
      </div>

      <div id="wp-key-hint" class="wp-key-hint"></div>

      <div class="wp-controls">
        <button type="button" id="wp-undo" class="wp-btn" disabled>Undo stroke</button>
        <button type="button" id="wp-clear" class="wp-btn">Clear</button>
        <button type="button" id="wp-reveal" class="wp-btn">Show answer</button>
      </div>
    </div>
  `;

  const svg = document.getElementById('wp-svg') as unknown as SVGSVGElement;
  const ghostLayer = document.getElementById('wp-ghost-layer')!;
  const doneLayer = document.getElementById('wp-done-layer')!;
  const hintLayer = document.getElementById('wp-hint-layer')!;
  const failLayer = document.getElementById('wp-fail-layer')!;
  const liveLayer = document.getElementById('wp-live-layer')!;
  const markerLayer = document.getElementById('wp-marker-layer')!;
  const feedbackWrap = document.getElementById('wp-feedback')!;
  const feedbackSpan = document.getElementById('wp-feedback-text')!;
  const keyHintEl = document.getElementById('wp-key-hint')!;
  const hintOfferBtn = document.getElementById('wp-hint-offer') as HTMLButtonElement;
  const undoBtn = document.getElementById('wp-undo') as HTMLButtonElement;
  const clearBtn = document.getElementById('wp-clear') as HTMLButtonElement;
  const revealBtn = document.getElementById('wp-reveal') as HTMLButtonElement;
  const orderBtn = document.getElementById('wp-toggle-order') as HTMLButtonElement;
  const modeTabs = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-mode]'));

  const animContentEl = document.getElementById('stroke-anim-content');
  const animHiddenNoteEl = document.getElementById('stroke-anim-hidden-note');

  const isInsideSvg = (clientX: number, clientY: number): boolean => {
    const rect = svg.getBoundingClientRect();
    return (
      clientX >= rect.left &&
      clientX <= rect.right &&
      clientY >= rect.top &&
      clientY <= rect.bottom
    );
  };

  const getLocalPoint = (clientX: number, clientY: number): Point => {
    const rect = svg.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(rect.width, clientX - rect.left)),
      y: Math.max(0, Math.min(rect.height, clientY - rect.top)),
    };
  };

  const toViewBoxPoints = (pts: Point[]): Point[] => {
    const size = svg.getBoundingClientRect().width || 300;
    const scale = KANJIVG_SIZE / size;
    return pts.map((p) => ({ x: p.x * scale, y: p.y * scale }));
  };

  const render = () => {
    const activeIdx = mode === 'check' || mode === 'trace' ? completedPaths.length : drawnUserPaths.length;

    // Hide right-hand reference stroke order image when Check mode is selected (until answer revealed)
    const shouldHideRightPanel = mode === 'check' && !answerRevealed;
    if (animContentEl) animContentEl.hidden = shouldHideRightPanel;
    if (animHiddenNoteEl) animHiddenNoteEl.hidden = !shouldHideRightPanel;

    // 1. Ghost overlay
    const shouldShowGhost = answerRevealed || showOrderOverlay || mode === 'trace';
    if (shouldShowGhost) {
      ghostLayer.innerHTML = payload.strokesSvg
        .map(
          (d) =>
            `<path d="${d}" fill="none" stroke="var(--text)" stroke-opacity="${
              answerRevealed ? '0.45' : mode === 'trace' ? '0.26' : '0.16'
            }" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round" />`
        )
        .join('');
    } else {
      ghostLayer.innerHTML = '';
    }

    // 2. Completed / freehand strokes
    const strokesToRender = mode === 'recall' ? drawnUserPaths : completedPaths;
    doneLayer.innerHTML = strokesToRender
      .map(
        (d) =>
          `<path d="${d}" fill="none" stroke="var(--text)" stroke-width="4.8" stroke-linecap="round" stroke-linejoin="round" style="transition: stroke 180ms ease-out;" />`
      )
      .join('');

    // 3. Hint stroke highlight
    if (hintStrokeIdx !== null && payload.strokesSvg[hintStrokeIdx]) {
      hintLayer.innerHTML = `<path d="${payload.strokesSvg[hintStrokeIdx]}" fill="none" stroke="var(--accent)" stroke-width="4.8" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="220" class="animate-stroke-draw" />`;
    } else {
      hintLayer.innerHTML = '';
    }

    // 4. Failed stroke
    if (failedStrokeD) {
      failLayer.innerHTML = `<path d="${failedStrokeD}" fill="none" stroke="var(--error)" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round" class="animate-stroke-shake" />`;
    } else {
      failLayer.innerHTML = '';
    }

    // 5. Live active ink
    if (currentPoints.length > 0) {
      const liveD = smoothPointsToSvgPath(toViewBoxPoints(currentPoints));
      liveLayer.innerHTML = `<path d="${liveD}" fill="none" stroke="var(--text)" stroke-width="4.8" stroke-linecap="round" stroke-linejoin="round" />`;
    } else {
      liveLayer.innerHTML = '';
    }

    // 6. Start badge AND End target marker when ghost order overlay is active
    if (
      (mode === 'trace' || showOrderOverlay) &&
      activeIdx < totalStrokes &&
      !answerRevealed
    ) {
      const poly = parseSvgPathToPolyline(payload.strokesSvg[activeIdx], 8);
      if (poly.length > 0) {
        const start = poly[0];
        const end = poly[poly.length - 1];
        markerLayer.innerHTML = `
          <circle cx="${end.x}" cy="${end.y}" r="3.2" fill="var(--bg)" stroke="var(--accent)" stroke-width="1.4" />
          <circle cx="${end.x}" cy="${end.y}" r="1.15" fill="var(--text)" />
          <circle cx="${start.x}" cy="${start.y}" r="4.2" fill="var(--accent)" />
          <text x="${start.x}" y="${start.y + 1.5}" text-anchor="middle" font-size="4.4" font-weight="500" fill="var(--bg)">${activeIdx + 1}</text>
        `;
      } else {
        markerLayer.innerHTML = '';
      }
    } else {
      markerLayer.innerHTML = '';
    }

    // 7. Feedback line, key hint & Undo state
    feedbackWrap.classList.toggle('is-error', feedbackIsError);
    if (feedbackIsError) {
      feedbackSpan.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" style="display:inline;vertical-align:-2px;margin-right:4px;"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>${feedbackText}`;
    } else {
      feedbackSpan.textContent = feedbackText;
    }
    keyHintEl.textContent = `Hold ${drawHoldKey.toUpperCase()} on trackpad or drag to draw`;
    hintOfferBtn.hidden = !showHintButton;
    undoBtn.disabled = strokesToRender.length === 0;
  };

  const resetCanvas = () => {
    completedPaths = [];
    drawnUserPaths = [];
    currentPoints = [];
    failedStrokeD = null;
    hintStrokeIdx = null;
    showHintButton = false;
    answerRevealed = false;
    revealBtn.textContent = 'Show answer';
    feedbackIsError = false;
    feedbackText =
      mode === 'recall'
        ? `Free recall · ${totalStrokes} strokes`
        : `Stroke 1 of ${totalStrokes}`;
    render();
  };

  modeTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const nextMode = tab.dataset.mode as PracticeMode;
      mode = nextMode;
      modeTabs.forEach((t) => {
        const active = t === tab;
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-selected', String(active));
      });
      if (mode === 'trace') {
        showOrderOverlay = true;
      } else if (mode === 'recall' || mode === 'check') {
        showOrderOverlay = false;
      }
      orderBtn.setAttribute('aria-pressed', String(showOrderOverlay));
      orderBtn.classList.toggle('is-active', showOrderOverlay);
      resetCanvas();
    });
  });

  orderBtn.addEventListener('click', () => {
    showOrderOverlay = !showOrderOverlay;
    orderBtn.setAttribute('aria-pressed', String(showOrderOverlay));
    orderBtn.classList.toggle('is-active', showOrderOverlay);
    render();
  });

  undoBtn.addEventListener('click', () => {
    if (mode === 'recall') {
      drawnUserPaths.pop();
      feedbackText = `${drawnUserPaths.length} of ${totalStrokes} strokes drawn`;
    } else {
      completedPaths.pop();
      feedbackText = `Stroke ${completedPaths.length + 1} of ${totalStrokes}`;
    }
    feedbackIsError = false;
    showHintButton = false;
    render();
  });

  clearBtn.addEventListener('click', resetCanvas);

  revealBtn.addEventListener('click', () => {
    answerRevealed = !answerRevealed;
    revealBtn.textContent = answerRevealed ? 'Hide answer' : 'Show answer';
    render();
  });

  hintOfferBtn.addEventListener('click', () => {
    const idx = completedPaths.length;
    if (idx < totalStrokes) {
      hintStrokeIdx = idx;
      render();
      window.setTimeout(() => {
        hintStrokeIdx = null;
        render();
      }, 950);
    }
  });

  const commitStroke = () => {
    if (!isDrawing) return;
    isDrawing = false;
    activePointerId = null;
    const raw = currentPoints;
    currentPoints = [];

    if (raw.length < 2) {
      render();
      return;
    }

    if (mode === 'recall') {
      const vbD = smoothPointsToSvgPath(toViewBoxPoints(raw));
      drawnUserPaths.push(vbD);
      feedbackIsError = false;
      feedbackText = `${drawnUserPaths.length} of ${totalStrokes} strokes drawn`;
      render();
      return;
    }

    const activeIdx = completedPaths.length;
    if (activeIdx >= totalStrokes) {
      render();
      return;
    }

    const canvasSize = svg.getBoundingClientRect().width || 300;
    const expectedD = payload.strokesSvg[activeIdx];
    const stage = mode === 'trace' ? 1 : 3;
    const match = matchStroke(raw, expectedD, stage, canvasSize);

    if (match.matched) {
      completedPaths.push(expectedD);
      feedbackIsError = false;
      showHintButton = false;
      feedbackText =
        completedPaths.length >= totalStrokes
          ? `Complete · ${totalStrokes} strokes`
          : `Stroke ${completedPaths.length + 1} of ${totalStrokes}`;
    } else {
      failedStrokeD = smoothPointsToSvgPath(toViewBoxPoints(raw));
      feedbackIsError = true;
      showHintButton = true;
      feedbackText =
        match.reason === 'wrong_direction'
          ? 'Wrong stroke direction'
          : 'Wrong stroke order';
      window.setTimeout(() => {
        failedStrokeD = null;
        render();
      }, 650);
    }

    render();
  };

  const beginStrokeAt = (clientX: number, clientY: number) => {
    if (mode !== 'recall' && completedPaths.length >= totalStrokes) return;
    isDrawing = true;
    const pt = getLocalPoint(clientX, clientY);
    currentPoints = [pt];
    failedStrokeD = null;
    feedbackIsError = false;
    showHintButton = false;
    render();
  };

  svg.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'pen') {
      activePointerType = 'pen';
    } else if (activePointerType === 'pen' && e.pointerType === 'touch') {
      return;
    }

    if (mode !== 'recall' && completedPaths.length >= totalStrokes) return;
    e.preventDefault();
    svg.setPointerCapture(e.pointerId);
    activePointerId = e.pointerId;
    beginStrokeAt(e.clientX, e.clientY);
  });

  svg.addEventListener('pointermove', (e) => {
    lastCursorClient = { x: e.clientX, y: e.clientY };
    if (!isDrawing || e.pointerId !== activePointerId) return;
    e.preventDefault();
    const pt = getLocalPoint(e.clientX, e.clientY);
    const last = currentPoints[currentPoints.length - 1];
    if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 2.2) {
      currentPoints.push(pt);
      render();
    }
  });

  const onPointerFinish = (e: PointerEvent) => {
    if (!isDrawing || e.pointerId !== activePointerId) return;
    commitStroke();
  };

  svg.addEventListener('pointerup', onPointerFinish);
  svg.addEventListener('pointercancel', onPointerFinish);

  // Keyboard hold-key trackpad drawing (default 'd', synced with user settings)
  window.addEventListener('mousemove', (e) => {
    lastCursorClient = { x: e.clientX, y: e.clientY };
    if (!keyDrawActive) return;
    if (mode !== 'recall' && completedPaths.length >= totalStrokes) return;

    if (!isDrawing) {
      if (isInsideSvg(e.clientX, e.clientY)) {
        activePointerId = null;
        beginStrokeAt(e.clientX, e.clientY);
      }
      return;
    }

    const pt = getLocalPoint(e.clientX, e.clientY);
    const last = currentPoints[currentPoints.length - 1];
    if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 2.2) {
      currentPoints.push(pt);
      render();
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    const active = document.activeElement;
    if (
      active &&
      (active.tagName === 'INPUT' ||
        active.tagName === 'TEXTAREA' ||
        active.tagName === 'SELECT')
    ) {
      return;
    }
    if (e.key.toLowerCase() !== drawHoldKey) return;

    keyDrawActive = true;
    if (lastCursorClient && isInsideSvg(lastCursorClient.x, lastCursorClient.y) && !isDrawing) {
      activePointerId = null;
      beginStrokeAt(lastCursorClient.x, lastCursorClient.y);
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.key.toLowerCase() !== drawHoldKey) return;
    if (keyDrawActive) {
      keyDrawActive = false;
      commitStroke();
    }
  });

  window.addEventListener('blur', () => {
    if (keyDrawActive) {
      keyDrawActive = false;
      commitStroke();
    }
  });

  window.addEventListener('sakura:prefs-updated', () => {
    drawHoldKey = readDrawHoldKey();
    render();
  });

  render();
}

// ---------------------------------------------------------------------------
// 4. Library Index Live Filtering (/kanji & hub grids)
// ---------------------------------------------------------------------------
function initLibraryIndex(userSkillMap: LearnedCharMap | null) {
  const root = document.getElementById('kanji-library-app');
  const grid = document.getElementById('kanji-library-grid');
  if (!grid) return;

  const searchInput = document.getElementById('lib-search') as HTMLInputElement | null;
  const jlptSelect = document.getElementById('lib-jlpt') as HTMLSelectElement | null;
  const gradeSelect = document.getElementById('lib-grade') as HTMLSelectElement | null;
  const themeSelect = document.getElementById('lib-theme') as HTMLSelectElement | null;
  const strokesSelect = document.getElementById('lib-strokes') as HTMLSelectElement | null;
  const statusSelect = document.getElementById('lib-status') as HTMLSelectElement | null;
  const statusWrap = document.getElementById('lib-status-wrap');
  const sortSelect = document.getElementById('lib-sort') as HTMLSelectElement | null;
  const countEl = document.getElementById('lib-count');
  const pagerEl = document.getElementById('lib-pager');
  const moreToggleBtn = document.getElementById('lib-more-toggle') as HTMLButtonElement | null;
  const moreLabelEl = document.getElementById('lib-more-label');
  const moreDotEl = document.getElementById('lib-more-dot');
  const morePanelEl = document.getElementById('lib-more-filters');
  const resetBtn = document.getElementById('lib-reset') as HTMLButtonElement | null;
  const legendEl = document.getElementById('lib-legend');
  const legendTextEl = document.getElementById('lib-legend-text');

  let indexData: IndexItem[] | null = null;
  let currentSkillMap = userSkillMap;
  const PAGE_SIZE = 120;

  if (statusWrap && currentSkillMap) {
    statusWrap.hidden = false;
  }

  const syncLegend = (skillMap: LearnedCharMap | null) => {
    if (!legendEl) return;
    if (!skillMap) {
      legendEl.hidden = true;
      return;
    }
    let learnedCount = 0;
    for (const v of skillMap.byChar.values()) {
      if (v.learned) learnedCount += 1;
    }
    legendEl.hidden = false;
    if (legendTextEl) {
      legendTextEl.textContent =
        learnedCount > 0 ? `${learnedCount.toLocaleString()} learned` : 'Learned';
    }
  };

  const decorateVisibleTiles = (skillMap: LearnedCharMap) => {
    grid.querySelectorAll<HTMLAnchorElement>('.kanji-tile').forEach((tile) => {
      const ch = tile.querySelector('.k-char')?.textContent?.trim();
      if (!ch) return;
      const st = skillMap.byChar.get(ch);
      const existingDot = tile.querySelector('.k-dot');
      if (st?.learned) {
        if (!existingDot) {
          const dot = document.createElement('span');
          dot.className = 'k-dot';
          dot.setAttribute('aria-label', 'Learned');
          dot.setAttribute('title', 'Learned');
          tile.prepend(dot);
        }
      } else if (existingDot) {
        existingDot.remove();
      }
    });
    syncLegend(skillMap);
  };

  // Hub pages (/kanji/jlpt/*, /kanji/grade/*) only have #kanji-library-grid without #kanji-library-app
  if (!root) {
    return {
      updateUserSkills(nextMap: LearnedCharMap) {
        currentSkillMap = nextMap;
        decorateVisibleTiles(nextMap);
      },
    };
  }

  const updateMetaRobots = (isFilteredOrPaged: boolean) => {
    let meta = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    if (isFilteredOrPaged) {
      if (!meta) {
        meta = document.createElement('meta');
        meta.name = 'robots';
        document.head.appendChild(meta);
      }
      meta.content = 'noindex,follow';
    } else if (meta) {
      meta.content = 'index,follow';
    }
  };

  const syncSecondaryFilterBadge = () => {
    const activeSecondary = [
      gradeSelect && gradeSelect.value !== 'all',
      themeSelect && themeSelect.value !== 'all',
      strokesSelect && strokesSelect.value !== 'all',
      statusSelect && statusSelect.value !== 'all',
    ].filter(Boolean).length;

    if (moreLabelEl) {
      moreLabelEl.textContent = activeSecondary > 0 ? `Filters (${activeSecondary})` : 'Filters';
    }
    if (moreDotEl) {
      moreDotEl.hidden = activeSecondary === 0;
    }
    if (moreToggleBtn) {
      moreToggleBtn.classList.toggle('is-active', activeSecondary > 0);
    }

    const anyFilterActive =
      Boolean((searchInput?.value ?? '').trim()) ||
      (jlptSelect?.value ?? 'all') !== 'all' ||
      (sortSelect?.value ?? 'jlpt') !== 'jlpt' ||
      activeSecondary > 0;
    if (resetBtn) {
      resetBtn.hidden = !anyFilterActive;
    }
  };

  const setMoreOpen = (open: boolean) => {
    if (!morePanelEl || !moreToggleBtn) return;
    morePanelEl.hidden = !open;
    moreToggleBtn.setAttribute('aria-expanded', String(open));
  };

  moreToggleBtn?.addEventListener('click', () => {
    if (!morePanelEl) return;
    setMoreOpen(Boolean(morePanelEl.hidden));
  });

  const ensureData = async (): Promise<IndexItem[]> => {
    if (indexData) return indexData;
    const res = await fetch('/kanji-index.json');
    indexData = await res.json();
    return indexData!;
  };

  const applyFilter = async (pushHistory = true) => {
    const q = (searchInput?.value ?? '').trim().toLowerCase();
    const jlpt = jlptSelect?.value ?? 'all';
    const grade = gradeSelect?.value ?? 'all';
    const theme = themeSelect?.value ?? 'all';
    const strokes = strokesSelect?.value ?? 'all';
    const status = statusSelect?.value ?? 'all';
    const sort = sortSelect?.value ?? 'jlpt';
    const urlParams = new URLSearchParams(window.location.search);
    const page = Math.max(1, parseInt(urlParams.get('page') || '1', 10) || 1);

    syncSecondaryFilterBadge();

    const hasActiveFilter =
      Boolean(q) ||
      jlpt !== 'all' ||
      grade !== 'all' ||
      theme !== 'all' ||
      strokes !== 'all' ||
      status !== 'all' ||
      sort !== 'jlpt' ||
      page > 1;

    updateMetaRobots(hasActiveFilter);

    if (pushHistory) {
      const nextParams = new URLSearchParams();
      if (q) nextParams.set('q', q);
      if (jlpt !== 'all') nextParams.set('jlpt', jlpt);
      if (grade !== 'all') nextParams.set('grade', grade);
      if (theme !== 'all') nextParams.set('theme', theme);
      if (strokes !== 'all') nextParams.set('strokes', strokes);
      if (status !== 'all') nextParams.set('status', status);
      if (sort !== 'jlpt') nextParams.set('sort', sort);
      if (page > 1) nextParams.set('page', String(page));
      const qs = nextParams.toString();
      window.history.replaceState(null, '', qs ? `/kanji?${qs}` : '/kanji');
    }

    const items = await ensureData();

    const filtered = items.filter((it) => {
      if (jlpt !== 'all') {
        if (jlpt === 'none' && it.jlpt !== null) return false;
        if (jlpt !== 'none' && it.jlpt !== jlpt) return false;
      }
      if (grade !== 'all' && String(it.grade ?? '') !== grade) return false;
      if (theme !== 'all' && it.theme !== theme) return false;
      if (strokes !== 'all') {
        if (strokes === '1-4' && it.strokes > 4) return false;
        if (strokes === '5-8' && (it.strokes < 5 || it.strokes > 8)) return false;
        if (strokes === '9-12' && (it.strokes < 9 || it.strokes > 12)) return false;
        if (strokes === '13+' && it.strokes < 13) return false;
      }
      if (status !== 'all' && currentSkillMap) {
        const entry = currentSkillMap.byChar.get(it.c);
        if (status === 'learned') {
          if (!entry?.learned) return false;
        } else {
          const st = entry?.status ?? 'new';
          if (st !== status) return false;
        }
      }
      if (q) {
        const hit =
          it.c.includes(q) ||
          it.ms.some((m) => m.includes(q)) ||
          it.on.some((r) => r.toLowerCase().includes(q)) ||
          it.kun.some((r) => r.toLowerCase().includes(q)) ||
          it.rom.some((r) => r.includes(q));
        if (!hit) return false;
      }
      return true;
    });

    if (sort === 'strokes') {
      filtered.sort((a, b) => a.strokes - b.strokes);
    } else if (sort === 'freq') {
      filtered.sort((a, b) => (a.freq ?? 9999) - (b.freq ?? 9999));
    }

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * PAGE_SIZE;
    const slice = filtered.slice(start, start + PAGE_SIZE);

    if (countEl) {
      countEl.textContent = `${filtered.length.toLocaleString()} kanji`;
    }

    if (slice.length === 0) {
      grid.innerHTML = `<div class="lib-empty">No kanji match those filters.</div>`;
    } else {
      grid.innerHTML = slice
        .map((it) => {
          const userSt = currentSkillMap?.byChar.get(it.c);
          const dotHtml = userSt?.learned
            ? `<span class="k-dot" aria-label="Learned" title="Learned"></span>`
            : '';
          return `<a href="/kanji/${encodeURIComponent(it.c)}" class="kanji-tile">
            ${dotHtml}
            <span class="k-char">${it.c}</span>
            <span class="k-meaning">${it.m}</span>
          </a>`;
        })
        .join('');
    }

    syncLegend(currentSkillMap);

    if (pagerEl) {
      if (totalPages <= 1) {
        pagerEl.innerHTML = '';
      } else {
        pagerEl.innerHTML = `
          <button type="button" data-page="${safePage - 1}" ${safePage <= 1 ? 'disabled' : ''} class="pager-btn">Previous</button>
          <span class="pager-info">Page ${safePage} of ${totalPages}</span>
          <button type="button" data-page="${safePage + 1}" ${safePage >= totalPages ? 'disabled' : ''} class="pager-btn">Next</button>
        `;
        pagerEl.querySelectorAll<HTMLButtonElement>('[data-page]').forEach((b) => {
          b.addEventListener('click', () => {
            const targetP = parseInt(b.dataset.page || '1', 10);
            const np = new URLSearchParams(window.location.search);
            if (targetP <= 1) np.delete('page');
            else np.set('page', String(targetP));
            const qs = np.toString();
            window.history.replaceState(null, '', qs ? `/kanji?${qs}` : '/kanji');
            applyFilter(false);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          });
        });
      }
    }
  };

  // Restore controls from URL query string on load
  const initialParams = new URLSearchParams(window.location.search);
  if (searchInput && initialParams.get('q')) searchInput.value = initialParams.get('q')!;
  if (jlptSelect && initialParams.get('jlpt')) jlptSelect.value = initialParams.get('jlpt')!;
  if (gradeSelect && initialParams.get('grade')) gradeSelect.value = initialParams.get('grade')!;
  if (themeSelect && initialParams.get('theme')) themeSelect.value = initialParams.get('theme')!;
  if (strokesSelect && initialParams.get('strokes')) strokesSelect.value = initialParams.get('strokes')!;
  if (sortSelect && initialParams.get('sort')) sortSelect.value = initialParams.get('sort')!;

  if (
    initialParams.get('grade') ||
    initialParams.get('theme') ||
    initialParams.get('strokes') ||
    initialParams.get('status')
  ) {
    setMoreOpen(true);
  }
  syncSecondaryFilterBadge();

  const onControlChange = () => {
    const np = new URLSearchParams(window.location.search);
    np.delete('page');
    const qs = np.toString();
    window.history.replaceState(null, '', qs ? `/kanji?${qs}` : '/kanji');
    applyFilter(true);
  };

  searchInput?.addEventListener('input', onControlChange);
  jlptSelect?.addEventListener('change', onControlChange);
  gradeSelect?.addEventListener('change', onControlChange);
  themeSelect?.addEventListener('change', onControlChange);
  strokesSelect?.addEventListener('change', onControlChange);
  statusSelect?.addEventListener('change', onControlChange);
  sortSelect?.addEventListener('change', onControlChange);

  resetBtn?.addEventListener('click', () => {
    if (searchInput) searchInput.value = '';
    if (jlptSelect) jlptSelect.value = 'all';
    if (gradeSelect) gradeSelect.value = 'all';
    if (themeSelect) themeSelect.value = 'all';
    if (strokesSelect) strokesSelect.value = 'all';
    if (statusSelect) statusSelect.value = 'all';
    if (sortSelect) sortSelect.value = 'jlpt';
    window.history.replaceState(null, '', '/kanji');
    applyFilter(false);
  });

  if (initialParams.toString().length > 0) {
    applyFilter(false);
  }

  return {
    updateUserSkills(nextMap: LearnedCharMap) {
      currentSkillMap = nextMap;
      if (statusWrap) statusWrap.hidden = false;
      if (statusSelect && initialParams.get('status')) {
        statusSelect.value = initialParams.get('status')!;
        setMoreOpen(true);
      }
      syncSecondaryFilterBadge();
      if (indexData || initialParams.toString().length > 0) {
        applyFilter(false);
      } else {
        decorateVisibleTiles(nextMap);
      }
    },
  };
}

// ---------------------------------------------------------------------------
// 5. Logged-in Learning State Hydration & "Add to my reviews" Action
// ---------------------------------------------------------------------------
function initAuthHydration(
  pagePayload: KanjiPagePayload | null,
  libraryCtrl: ReturnType<typeof initLibraryIndex> | undefined
) {
  const addBtn = document.getElementById('add-to-reviews-btn') as HTMLButtonElement | null;
  const charStatusBadge = document.getElementById('kanji-user-status');
  const authNavEl = document.getElementById('nav-auth-slot');

  let activeUser: User | null = null;
  let activeToken: string | null = null;

  const hydrateForUser = async (fbUser: User) => {
    activeUser = fbUser;
    activeToken = await fbUser.getIdToken();

    if (authNavEl) {
      authNavEl.innerHTML = `<a href="/?screen=dashboard" class="nav-link italic">Dashboard</a>`;
    }

    try {
      const [meRes, currRes] = await Promise.all([
        fetch('/api/me', { headers: { Authorization: `Bearer ${activeToken}` } }),
        fetch('/api/curriculum', { headers: { Authorization: `Bearer ${activeToken}` } }),
      ]);
      if (!meRes.ok || !currRes.ok) return;
      const meData = await meRes.json();
      const currData = await currRes.json();

      // Sync user settings into shared prefs so custom hold-key applies immediately on /kanji/<char>
      if (meData.settings) {
        try {
          localStorage.setItem(
            SHARED_PREFS_KEY,
            JSON.stringify({
              audioEnabled: meData.settings.audioEnabled ?? true,
              drawHoldKey: (meData.settings.drawHoldKey || 'd').slice(0, 1).toLowerCase(),
            })
          );
          window.dispatchEvent(new Event('sakura:prefs-updated'));
        } catch {
          // Ignore
        }
      }

      const kanjiById = new Map<number, string>();
      for (const k of currData.kanji ?? []) {
        kanjiById.set(k.id, k.character);
      }

      const nowMs = Date.now();
      const skillsByChar = new Map<string, ServerSkill[]>();
      for (const s of (meData.skills ?? []) as ServerSkill[]) {
        if (s.itemType !== 'kanji') continue;
        const ch = kanjiById.get(s.itemId);
        if (!ch) continue;
        if (!skillsByChar.has(ch)) skillsByChar.set(ch, []);
        skillsByChar.get(ch)!.push(s);
      }

      const byChar = new Map<
        string,
        { status: 'new' | 'learning' | 'mastered' | 'due'; learned: boolean }
      >();

      for (const [ch, kSkills] of skillsByChar.entries()) {
        const anyActive = kSkills.some((s) => s.status !== 'new');
        const isDue =
          anyActive && kSkills.some((s) => new Date(s.due).getTime() <= nowMs);
        const allMastered =
          kSkills.length >= 3 && kSkills.every((s) => s.status === 'mastered');
        const st: 'new' | 'learning' | 'mastered' | 'due' = isDue
          ? 'due'
          : allMastered
            ? 'mastered'
            : anyActive
              ? 'learning'
              : 'new';
        byChar.set(ch, { status: st, learned: anyActive });
      }

      if (pagePayload && charStatusBadge) {
        const cur = byChar.get(pagePayload.character);
        if (cur && cur.status !== 'new') {
          charStatusBadge.textContent = cur.status;
          charStatusBadge.className = `kanji-user-badge badge-${cur.status}`;
          charStatusBadge.hidden = false;
        }
        if (addBtn && cur?.learned) {
          addBtn.textContent = 'In your reviews';
          addBtn.disabled = true;
        }
      }

      libraryCtrl?.updateUserSkills({ byChar });
    } catch (err) {
      console.error('Auth hydration failed:', err);
    }
  };

  onAuthStateChanged(auth, (fbUser) => {
    if (fbUser) {
      hydrateForUser(fbUser);
    }
  });

  if (addBtn && pagePayload) {
    addBtn.addEventListener('click', async () => {
      if (!activeUser || !activeToken) {
        try {
          const cred = await signInWithPopup(auth, googleAuthProvider);
          await hydrateForUser(cred.user);
        } catch {
          window.location.assign('/?signin=1');
          return;
        }
      }

      if (!activeToken) return;
      addBtn.disabled = true;
      addBtn.textContent = 'Adding...';
      try {
        const res = await fetch('/api/lesson/learn', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${activeToken}`,
          },
          body: JSON.stringify({ character: pagePayload.character }),
        });
        const data = await res.json();
        if (!res.ok) {
          addBtn.disabled = false;
          addBtn.textContent = data.error || 'Add to my reviews';
          return;
        }
        addBtn.textContent = 'In your reviews';
        if (charStatusBadge) {
          charStatusBadge.textContent = 'learning';
          charStatusBadge.className = 'kanji-user-badge badge-learning';
          charStatusBadge.hidden = false;
        }
      } catch {
        addBtn.disabled = false;
        addBtn.textContent = 'Add to my reviews';
      }
    });
  }
}

// ---------------------------------------------------------------------------
// Bootstrap on DOMContentLoaded
// ---------------------------------------------------------------------------
function bootstrap() {
  let payload: KanjiPagePayload | null = null;
  const dataEl = document.getElementById('kanji-page-data');
  if (dataEl?.textContent) {
    try {
      payload = JSON.parse(dataEl.textContent) as KanjiPagePayload;
    } catch {
      payload = null;
    }
  }

  initFuriganaToggle();
  if (payload) {
    initStrokeAnimation(payload);
    initWritingPractice(payload);
  }
  const libraryCtrl = initLibraryIndex(null);
  initAuthHydration(payload, libraryCtrl);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
