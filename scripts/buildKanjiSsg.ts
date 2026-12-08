import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';
import type { CompiledKanji } from './compileKanjiDataset.ts';
import { cleanReadingsArray } from '../src/types/kanji.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const OUT_DIR = path.resolve(process.cwd(), 'dist-ssg');

const BASE_URL = (process.env.APP_URL || '').replace(/\/+$/, '');

function fullUrl(routePath: string): string {
  return BASE_URL ? `${BASE_URL}${routePath}` : routePath;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function gradeLabel(g: number | null): string {
  if (!g) return '';
  return g === 8 ? 'Secondary (Grade 8)' : `Grade ${g}`;
}

const SHARED_CSS = `
:root {
  color-scheme: dark;
  --bg: #0B0B0C;
  --surface: #131315;
  --surface-2: #1A1A1D;
  --line: #26262A;
  --line-strong: #38383E;
  --text: #ECE8E1;
  --text-muted: #8C8982;
  --accent: #C98B9B;
  --error: #B5544F;
  --font-kanji: 'Klee One', 'Noto Sans JP', serif;
  --font-ui: 'Lora', Georgia, 'Times New Roman', serif;
  --radius: 6px;
}
*, *::before, *::after { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  background-color: var(--bg);
  background-image:
    radial-gradient(ellipse 65% 55% at 88% 8%, rgba(201, 139, 155, 0.07), transparent 70%),
    radial-gradient(ellipse 60% 55% at 10% 92%, rgba(236, 232, 225, 0.035), transparent 70%);
  background-attachment: fixed;
  color: var(--text);
  font-family: var(--font-ui);
  font-size: 17px;
  font-weight: 400;
  line-height: 1.55;
  -webkit-font-smoothing: antialiased;
}
a { color: inherit; text-decoration: none; }
a:hover { color: var(--text); }
button, input, select { font-family: var(--font-ui); color: inherit; }
button:focus-visible, a:focus-visible, input:focus-visible, select:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.shell-header {
  max-width: 1120px;
  margin: 0 auto;
  padding: 28px 56px 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
}
.brand-link {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  white-space: nowrap;
  flex-shrink: 0;
}
.sakura-seal {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 6px;
  background: var(--accent);
  color: var(--bg);
  font-family: var(--font-kanji);
  font-size: 17px;
  font-weight: 500;
  line-height: 1;
  transform: rotate(-4deg);
}
.brand-wordmark {
  font-family: var(--font-kanji);
  font-size: 20px;
  font-weight: 400;
}
.top-nav {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 24px;
  font-size: 14px;
}
.nav-link { color: var(--text-muted); transition: color 180ms ease; white-space: nowrap; }
.nav-link:hover, .nav-link.is-current { color: var(--text); }
.italic { font-style: italic; }

.page-main {
  max-width: 1120px;
  margin: 0 auto;
  padding: 44px 56px 80px;
}
@media (max-width: 768px) {
  .shell-header { padding: 20px 20px 0; }
  .page-main { padding: 28px 20px 64px; }
}

.breadcrumb {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-style: italic;
  color: var(--text-muted);
  margin-bottom: 32px;
}
.breadcrumb a:hover { color: var(--text); text-decoration: underline; text-underline-offset: 4px; }

/* Kanji Page Sections */
.hero-section {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding-bottom: 40px;
  border-bottom: 1px solid var(--line);
}
.hero-top-row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 36px;
}
.hero-kanji {
  margin: 0;
  font-family: var(--font-kanji);
  font-size: clamp(130px, 18vw, 200px);
  font-weight: 400;
  line-height: 1;
  color: var(--text);
}
.hero-meaning-wrap { flex: 1; min-width: 240px; }
.hero-meaning {
  margin: 0;
  font-size: 34px;
  font-weight: 400;
  line-height: 1.25;
  color: var(--text);
}
.hero-alt-meanings {
  margin: 8px 0 0;
  font-size: 17px;
  font-style: italic;
  color: var(--text-muted);
}
.hero-meta {
  margin-top: 18px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
  font-size: 14px;
  font-style: italic;
  color: var(--text-muted);
}
.hero-meta a:hover { color: var(--text); text-decoration: underline; text-underline-offset: 4px; }
.kanji-user-badge {
  display: inline-block;
  margin-top: 14px;
  font-size: 14px;
  font-style: italic;
  color: var(--accent);
}

.section-block {
  padding: 40px 0;
  border-bottom: 1px solid var(--line);
}
.section-heading {
  margin: 0 0 20px;
  font-size: 20px;
  font-weight: 400;
  color: var(--text);
}
.section-subhead {
  font-size: 14px;
  font-style: italic;
  color: var(--text-muted);
}

/* Readings 2 columns */
.readings-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 32px;
}
@media (max-width: 640px) { .readings-grid { grid-template-columns: 1fr; } }
.reading-label {
  font-size: 14px;
  font-style: italic;
  color: var(--text-muted);
  margin: 0 0 8px;
}
.reading-list {
  font-family: var(--font-kanji);
  font-size: 20px;
  color: var(--text);
  margin: 0 0 12px;
}
.reading-examples {
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 14px;
  color: var(--text-muted);
}
.reading-examples li { margin-bottom: 4px; }
.reading-examples .jp { font-family: var(--font-kanji); color: var(--text); margin-right: 8px; }

/* Practice + Stroke Animation Two-Column Row */
.practice-anim-grid {
  display: grid;
  grid-template-columns: 1.15fr 0.85fr;
  gap: 48px;
  align-items: start;
}
@media (max-width: 780px) { .practice-anim-grid { grid-template-columns: 1fr; gap: 36px; } }

#writing-practice-root { min-height: 430px; }
.writing-practice-shell { display: flex; flex-direction: column; align-items: flex-start; }
.wp-topbar {
  width: 100%;
  max-width: 340px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}
.wp-modes { display: flex; gap: 16px; border-bottom: 1px solid var(--line); }
.wp-tab {
  background: none;
  border: none;
  border-bottom: 2px solid transparent;
  padding: 0 0 8px;
  margin-bottom: -1px;
  font-size: 14px;
  color: var(--text-muted);
  cursor: pointer;
}
.wp-tab.is-active { color: var(--text); border-bottom-color: var(--accent); }
.wp-toggle {
  background: none;
  border: none;
  font-size: 14px;
  font-style: italic;
  color: var(--text-muted);
  cursor: pointer;
  padding: 0;
}
.wp-toggle.is-active { color: var(--accent); }
.wp-canvas-frame {
  width: 100%;
  max-width: 340px;
  aspect-ratio: 1 / 1;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  background: var(--surface);
  overflow: hidden;
}
.wp-svg {
  width: 100%;
  height: 100%;
  display: block;
  cursor: crosshair;
  touch-action: none;
  user-select: none;
}
.wp-feedback {
  margin-top: 10px;
  min-height: 24px;
  font-size: 14px;
  font-style: italic;
  color: var(--text-muted);
  display: flex;
  align-items: center;
  gap: 12px;
}
.wp-feedback.is-error { color: var(--error); font-style: normal; }
.wp-hint-offer {
  background: none;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  padding: 2px 10px;
  font-size: 14px;
  color: var(--text);
  cursor: pointer;
}
.wp-controls {
  margin-top: 12px;
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.wp-btn {
  background: transparent;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  padding: 7px 14px;
  font-size: 14px;
  color: var(--text);
  cursor: pointer;
  transition: background-color 150ms ease;
}
.wp-btn:hover:not(:disabled) { background: var(--surface-2); }
.wp-btn:disabled { opacity: 0.4; cursor: default; }
.wp-key-hint {
  margin: 10px 0 0;
  font-size: 13px;
  font-style: italic;
  color: var(--text-muted);
}

.anim-box {
  width: 220px;
  aspect-ratio: 1 / 1;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--surface);
}
.anim-controls { margin-top: 14px; display: flex; align-items: center; gap: 10px; }

/* Components & Confounders */
.chip-row { display: flex; flex-wrap: wrap; gap: 14px; align-items: center; }
.comp-link {
  display: inline-flex;
  align-items: baseline;
  gap: 8px;
  padding: 6px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  font-size: 14px;
}
a.comp-link:hover { border-color: var(--line-strong); background: var(--surface-2); }
.comp-sym { font-family: var(--font-kanji); font-size: 20px; color: var(--text); }
.comp-name { font-style: italic; color: var(--text-muted); }

/* Example sentences */
.sentences-header { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 20px; }
.sentence-item { padding: 14px 0; border-top: 1px solid var(--line); }
.sentence-item:first-child { border-top: none; padding-top: 0; }
.sentence-jp { font-family: var(--font-kanji); font-size: 20px; margin: 0; line-height: 1.9; }
.sentence-jp rt { font-size: 12px; color: var(--text-muted); }
.furigana-hidden rt { display: none; }
.furigana-hidden .reading-fallback { display: none; }
.sentence-en { margin: 4px 0 0; font-size: 17px; color: var(--text-muted); }
.sentence-src { margin: 4px 0 0; font-size: 14px; font-style: italic; color: var(--text-muted); }

/* Vocabulary list */
.vocab-list { display: flex; flex-direction: column; }
.vocab-row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 0;
  border-top: 1px solid var(--line);
}
.vocab-row:first-child { border-top: none; padding-top: 0; }
.vocab-expr { font-family: var(--font-kanji); font-size: 20px; color: var(--text); }
.vocab-reading { margin-left: 12px; font-size: 14px; font-style: italic; color: var(--text-muted); }
.vocab-meaning { font-size: 17px; color: var(--text); }
.vocab-links { display: flex; gap: 8px; font-size: 14px; font-style: italic; color: var(--text-muted); }
.vocab-links a { font-family: var(--font-kanji); font-style: normal; color: var(--text); text-decoration: underline; text-decoration-color: var(--line-strong); text-underline-offset: 4px; }
.vocab-links a:hover { text-decoration-color: var(--accent); }

/* Primary action + Prev/Next */
.action-footer {
  padding-top: 40px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
}
.primary-cta {
  background: transparent;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  padding: 14px 26px;
  font-size: 17px;
  color: var(--text);
  cursor: pointer;
  transition: background-color 180ms ease;
}
.primary-cta:hover:not(:disabled) { background: var(--surface-2); }
.primary-cta:disabled { border-color: var(--accent); color: var(--accent); cursor: default; }
.prev-next { display: flex; align-items: center; gap: 28px; font-size: 17px; }
.prev-next a { display: inline-flex; align-items: center; gap: 8px; color: var(--text-muted); }
.prev-next a:hover { color: var(--text); }
.prev-next .pn-char { font-family: var(--font-kanji); font-size: 20px; color: var(--text); }

/* Library Index & Hub Pages */
.lib-header {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.lib-title {
  margin: 0;
  font-size: clamp(28px, 3.2vw, 36px);
  font-weight: 400;
  letter-spacing: -0.01em;
  color: var(--text);
  text-wrap: balance;
}
.lib-subtitle {
  margin: 0;
  font-size: 16px;
  font-style: italic;
  color: var(--text-muted);
}
.hub-links {
  margin-top: 8px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 24px;
  font-size: 13.5px;
  color: var(--text-muted);
}
.hub-group {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
}
.hub-label {
  font-style: italic;
  color: var(--text-muted);
  opacity: 0.72;
  margin-right: 2px;
}
.hub-links a {
  transition: color 150ms ease;
  white-space: nowrap;
}
.hub-links a:hover {
  color: var(--text);
  text-decoration: underline;
  text-underline-offset: 4px;
  text-decoration-color: var(--accent);
}

.lib-toolbar {
  margin-top: 26px;
  padding-bottom: 18px;
  border-bottom: 1px solid var(--line);
}
.filter-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
}
.search-field {
  position: relative;
  flex: 1 1 260px;
  display: flex;
  align-items: center;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 8px;
  transition: border-color 150ms ease, background-color 150ms ease;
}
.search-field:focus-within {
  border-color: var(--line-strong);
  background: var(--surface-2);
}
.search-icon {
  position: absolute;
  left: 12px;
  color: var(--text-muted);
  pointer-events: none;
  flex-shrink: 0;
}
.filter-input {
  width: 100%;
  background: transparent;
  border: none;
  padding: 9px 12px 9px 36px;
  font-size: 14px;
  color: var(--text);
}
.filter-input:focus { outline: none; }
.filter-input::placeholder { color: var(--text-muted); font-style: italic; }

.filter-select, .filter-toggle-btn {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 9px 12px;
  font-size: 13.5px;
  color: var(--text);
  white-space: nowrap;
  cursor: pointer;
  transition: border-color 150ms ease, background-color 150ms ease;
}
.filter-select:hover, .filter-toggle-btn:hover {
  border-color: var(--line-strong);
  background: var(--surface-2);
}
.filter-select option { background: var(--surface); color: var(--text); }
.filter-toggle-btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: var(--text-muted);
}
.filter-toggle-btn.is-active,
.filter-toggle-btn[aria-expanded="true"] {
  color: var(--text);
  border-color: var(--line-strong);
}
.filter-toggle-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--accent);
}
.filter-secondary {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid rgba(255, 255, 255, 0.04);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}
.filter-secondary[hidden] { display: none; }
.filter-reset-btn {
  background: transparent;
  border: none;
  padding: 6px 4px;
  font-size: 13px;
  font-style: italic;
  color: var(--text-muted);
  cursor: pointer;
  margin-left: auto;
  transition: color 150ms ease;
}
.filter-reset-btn:hover { color: var(--text); }
.filter-reset-btn[hidden] { display: none; }

.lib-meta-strip {
  margin-top: 14px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 13.5px;
  font-style: italic;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}
.lib-legend {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}
.lib-legend[hidden] { display: none; }
.lib-legend-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--accent);
  display: inline-block;
}

.kanji-grid {
  margin-top: 20px;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
  gap: 10px;
}
.kanji-tile {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 18px 8px 14px;
  text-align: center;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 8px;
  transition: background-color 160ms ease, border-color 160ms ease, transform 160ms cubic-bezier(0.16, 1, 0.3, 1);
}
.kanji-tile:hover {
  background: var(--surface-2);
  border-color: var(--line-strong);
  transform: translateY(-1px);
}
.k-char {
  font-family: var(--font-kanji);
  font-size: 34px;
  font-weight: 400;
  line-height: 1.1;
  color: var(--text);
}
.k-meaning {
  margin-top: 8px;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  font-style: italic;
  color: var(--text-muted);
}
.k-dot {
  position: absolute;
  top: 9px;
  right: 9px;
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--accent);
}
.lib-empty {
  grid-column: 1 / -1;
  padding: 48px 16px;
  text-align: center;
  font-size: 15px;
  font-style: italic;
  color: var(--text-muted);
}

.lib-pager {
  margin-top: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 20px;
}
.pager-btn {
  background: var(--surface);
  border: 1px solid var(--line-strong);
  border-radius: 8px;
  padding: 8px 18px;
  font-size: 13.5px;
  cursor: pointer;
  transition: background-color 150ms ease, border-color 150ms ease;
}
.pager-btn:hover:not(:disabled):not(.is-disabled) { background: var(--surface-2); }
.pager-btn:disabled, .pager-btn.is-disabled { opacity: 0.38; cursor: default; pointer-events: none; }
.pager-info {
  font-size: 13.5px;
  font-style: italic;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}

.site-footer {
  max-width: 1120px;
  margin: 0 auto;
  padding: 20px 56px 36px;
  border-top: 1px solid var(--line);
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 16px;
  font-size: 14px;
  font-style: italic;
  color: var(--text-muted);
}
@media (max-width: 768px) {
  .site-footer { padding: 20px; }
  .kanji-grid { grid-template-columns: repeat(auto-fill, minmax(88px, 1fr)); gap: 8px; }
}

@keyframes stroke-shake {
  0%, 100% { transform: translateX(0); opacity: 0.9; }
  25% { transform: translateX(-3px); }
  50% { transform: translateX(3px); }
  75% { transform: translateX(-2px); opacity: 0.45; }
}
@keyframes stroke-draw {
  from { stroke-dashoffset: 220; }
  to { stroke-dashoffset: 0; }
}
.animate-stroke-shake { animation: stroke-shake 0.45s ease-out forwards; }
.animate-stroke-draw { animation: stroke-draw 0.75s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
@media (prefers-reduced-motion: reduce) {
  .animate-stroke-shake, .animate-stroke-draw { animation: none !important; }
}
`;

function renderPageShell(opts: {
  title: string;
  description: string;
  canonicalPath: string;
  currentNav?: 'kanji';
  extraHead?: string;
  bodyHtml: string;
  includeIslandScript?: boolean;
}): string {
  const canonicalUrl = fullUrl(opts.canonicalPath);
  return `<!doctype html>
<html lang="en" class="dark">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(opts.title)}</title>
  <meta name="description" content="${escapeHtml(opts.description)}" />
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="Sakura" />
  <meta property="og:title" content="${escapeHtml(opts.title)}" />
  <meta property="og:description" content="${escapeHtml(opts.description)}" />
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(opts.title)}" />
  <meta name="twitter:description" content="${escapeHtml(opts.description)}" />
  <meta name="theme-color" content="#0B0B0C" />
  <link rel="icon" type="image/svg+xml" href="/icon.svg" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Klee+One:wght@400;600&family=Lora:ital,wght@0,400..500;1,400..500&family=Noto+Sans+JP:wght@400;500&display=swap" rel="stylesheet" />
  <style>${SHARED_CSS}</style>
  ${opts.extraHead ?? ''}
</head>
<body>
  <header class="shell-header">
    <a href="/" class="brand-link">
      <span class="sakura-seal" aria-hidden="true">桜</span>
      <span class="brand-wordmark">Sakura</span>
    </a>
    <nav aria-label="Primary" class="top-nav">
      <a href="/kanji" class="nav-link ${opts.currentNav === 'kanji' ? 'is-current' : ''}">Library</a>
      <a href="/?view=kana" class="nav-link">Kana</a>
      <a href="/?view=statistics" class="nav-link">Statistics</a>
      <a href="/?view=settings" class="nav-link">Settings</a>
      <span id="nav-auth-slot"><a href="/?signin=1" class="nav-link italic">Sign in</a></span>
    </nav>
  </header>

  <main class="page-main">
    ${opts.bodyHtml}
  </main>

  <footer class="site-footer">
    <div>
      <a href="/">Study studio</a> · <a href="/kanji">Kanji library</a> · <a href="/credits">Credits &amp; Licenses</a>
    </div>
    <div>
      Data: <a href="/credits">KANJIDIC2</a> · <a href="/credits">KanjiVG (CC BY-SA 3.0)</a> · <a href="/credits">JMdict</a> · <a href="/credits">Tatoeba (CC BY 2.0 FR)</a>
    </div>
  </footer>
  ${opts.includeIslandScript ? '<script type="module" defer src="/kanji-island.js"></script>' : ''}
</body>
</html>`;
}

function renderKanjiDetailPage(
  k: CompiledKanji,
  strokesSvg: string[],
  byChar: Map<string, CompiledKanji>
): string {
  const primaryMeaning = k.meanings[0] ?? 'kanji';
  const altMeanings = k.meanings.slice(1).join(', ');
  const readingsPair = [k.kunyomi[0], k.onyomi[0]].filter(Boolean).join('・');
  const title = readingsPair
    ? `${k.character} - kanji meaning "${primaryMeaning}", readings ${readingsPair}, stroke order | Sakura`
    : `${k.character} - kanji meaning "${primaryMeaning}", stroke order | Sakura`;

  const metaDescParts = [
    `Learn the Japanese kanji ${k.character} (${primaryMeaning})`,
    readingsPair ? `readings ${readingsPair}` : '',
    `${k.strokes} strokes`,
    k.jlpt ? `JLPT ${k.jlpt}` : '',
    'with stroke order animation, writing practice, words, and example sentences.',
  ].filter(Boolean);
  const description = metaDescParts.join(', ').slice(0, 160);

  const canonicalPath = `/kanji/${encodeURIComponent(k.character)}`;

  // BreadcrumbList JSON-LD
  const crumbItems: Array<{ name: string; item: string }> = [
    { name: 'Kanji', item: fullUrl('/kanji') },
  ];
  if (k.jlpt) {
    crumbItems.push({
      name: k.jlpt,
      item: fullUrl(`/kanji/jlpt/${k.jlpt.toLowerCase()}`),
    });
  } else if (k.grade) {
    crumbItems.push({
      name: `Grade ${k.grade}`,
      item: fullUrl(`/kanji/grade/${k.grade}`),
    });
  }
  crumbItems.push({ name: k.character, item: fullUrl(canonicalPath) });

  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbItems.map((c, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: c.name,
      item: c.item,
    })),
  });

  const payloadJson = JSON.stringify({
    character: k.character,
    strokesSvg,
    meanings: k.meanings,
    jlpt: k.jlpt,
  }).replace(/</g, '\\u003c');

  // Matching words split into on'yomi vs kun'yomi examples where simple, or general examples
  const onExamples = k.words.slice(0, 2);
  const kunExamples = k.words.slice(2, 4);

  const metaBits: string[] = [];
  if (k.jlpt) {
    metaBits.push(`<a href="/kanji/jlpt/${k.jlpt.toLowerCase()}">JLPT ${k.jlpt}</a>`);
  }
  if (k.grade) {
    metaBits.push(`<a href="/kanji/grade/${k.grade}">${gradeLabel(k.grade)}</a>`);
  }
  metaBits.push(`<span>${k.strokes} strokes</span>`);
  if (k.freq) {
    metaBits.push(`<span>Frequency rank #${k.freq}</span>`);
  }

  const bodyHtml = `
    <nav aria-label="Breadcrumb" class="breadcrumb">
      <a href="/kanji">Kanji</a>
      ${
        k.jlpt
          ? `<span aria-hidden="true">/</span><a href="/kanji/jlpt/${k.jlpt.toLowerCase()}">${k.jlpt}</a>`
          : k.grade
            ? `<span aria-hidden="true">/</span><a href="/kanji/grade/${k.grade}">Grade ${k.grade}</a>`
            : ''
      }
      <span aria-hidden="true">/</span>
      <span>${escapeHtml(k.character)}</span>
    </nav>

    <!-- 1. Hero -->
    <section class="hero-section">
      <div class="hero-top-row">
        <h1 class="hero-kanji">${escapeHtml(k.character)}</h1>
        <div class="hero-meaning-wrap">
          <p class="hero-meaning">${escapeHtml(primaryMeaning)}</p>
          ${altMeanings ? `<p class="hero-alt-meanings">${escapeHtml(altMeanings)}</p>` : ''}
          <div class="hero-meta">
            ${metaBits.join('<span aria-hidden="true">·</span>')}
          </div>
          <span id="kanji-user-status" class="kanji-user-badge" hidden></span>
        </div>
      </div>
    </section>

    <!-- 2. Readings -->
    <section class="section-block" aria-labelledby="sec-readings">
      <h2 id="sec-readings" class="section-heading">Readings</h2>
      <div class="readings-grid">
        <div>
          <p class="reading-label">On'yomi (katakana)</p>
          <p class="reading-list">${escapeHtml(k.onyomi.join('・') || '—')}</p>
          ${
            onExamples.length > 0
              ? `<ul class="reading-examples">${onExamples
                  .map(
                    (w) =>
                      `<li><span class="jp">${escapeHtml(w.expression)}</span><span>${escapeHtml(w.reading)} — ${escapeHtml(w.meanings[0] ?? '')}</span></li>`
                  )
                  .join('')}</ul>`
              : ''
          }
        </div>
        <div>
          <p class="reading-label">Kun'yomi (hiragana)</p>
          <p class="reading-list">${escapeHtml(k.kunyomi.join('・') || '—')}</p>
          ${
            kunExamples.length > 0
              ? `<ul class="reading-examples">${kunExamples
                  .map(
                    (w) =>
                      `<li><span class="jp">${escapeHtml(w.expression)}</span><span>${escapeHtml(w.reading)} — ${escapeHtml(w.meanings[0] ?? '')}</span></li>`
                  )
                  .join('')}</ul>`
              : ''
          }
        </div>
      </div>
    </section>

    <!-- 3 & 4. Writing Practice + Stroke Order Animation -->
    <section class="section-block" aria-labelledby="sec-writing">
      <div class="practice-anim-grid">
        <div>
          <h2 id="sec-writing" class="section-heading">Writing practice</h2>
          <div id="writing-practice-root">
            <p class="section-subhead">Loading interactive writing canvas for ${escapeHtml(k.character)} (${k.strokes} strokes)...</p>
          </div>
        </div>

        <div id="stroke-anim-panel">
          <h2 class="section-heading">Stroke order</h2>
          <div id="stroke-anim-content">
            <div class="anim-box">
              <svg id="stroke-anim-svg" viewBox="0 0 109 109" width="100%" height="100%" role="img" aria-label="Stroke order diagram for ${escapeHtml(k.character)}">
                <line x1="54.5" y1="0" x2="54.5" y2="109" stroke="var(--line)" stroke-width="0.6" />
                <line x1="0" y1="54.5" x2="109" y2="54.5" stroke="var(--line)" stroke-width="0.6" />
                ${strokesSvg
                  .map(
                    (d, idx) =>
                      `<path data-stroke-idx="${idx}" d="${escapeHtml(d)}" fill="none" stroke="var(--text)" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" />`
                  )
                  .join('')}
              </svg>
            </div>
            <p id="stroke-anim-status" class="section-subhead" style="margin: 10px 0 0;">${strokesSvg.length} strokes</p>
            <div class="anim-controls">
              <button type="button" id="stroke-anim-replay" class="wp-btn">Replay</button>
              <button type="button" id="stroke-anim-slow" class="wp-btn">Slow</button>
            </div>
          </div>
          <p id="stroke-anim-hidden-note" class="section-subhead" hidden>Hidden during check mode.</p>
        </div>
      </div>
    </section>

    <!-- 5. Components, Mnemonic, Commonly Confused With -->
    <section class="section-block" aria-labelledby="sec-components">
      <h2 id="sec-components" class="section-heading">Components &amp; structure</h2>
      <div class="chip-row">
        ${
          k.components.length === 0
            ? '<span class="section-subhead">Single foundational character form.</span>'
            : k.components
                .map((c) =>
                  c.linkChar && byChar.has(c.linkChar)
                    ? `<a href="/kanji/${encodeURIComponent(c.linkChar)}" class="comp-link"><span class="comp-sym">${escapeHtml(c.symbol)}</span><span class="comp-name">${escapeHtml(c.name)}</span></a>`
                    : `<span class="comp-link"><span class="comp-sym">${escapeHtml(c.symbol)}</span><span class="comp-name">${escapeHtml(c.name)}</span></span>`
                )
                .join('')
        }
      </div>
      <p style="margin: 20px 0 0; font-size: 17px; color: var(--text);">${escapeHtml(k.mnemonic)}</p>

      ${
        k.confounders.length > 0
          ? `<div style="margin-top: 28px;">
              <p class="reading-label">Commonly confused with</p>
              <div class="chip-row">
                ${k.confounders
                  .map((cf) => {
                    const target = byChar.get(cf);
                    return target
                      ? `<a href="/kanji/${encodeURIComponent(cf)}" class="comp-link"><span class="comp-sym">${escapeHtml(cf)}</span><span class="comp-name">${escapeHtml(target.meanings[0] ?? '')}</span></a>`
                      : '';
                  })
                  .join('')}
              </div>
            </div>`
          : ''
      }
    </section>

    <!-- 6. Example Sentences -->
    <section class="section-block" aria-labelledby="sec-sentences">
      <div class="sentences-header">
        <h2 id="sec-sentences" class="section-heading" style="margin: 0;">Example sentences</h2>
        ${
          k.sentences.length > 0
            ? `<button type="button" id="furigana-toggle-btn" aria-pressed="true" class="wp-btn">Hide furigana</button>`
            : ''
        }
      </div>
      <div id="sentences-list">
        ${
          k.sentences.length === 0
            ? '<p class="section-subhead">No example sentences indexed for this character yet.</p>'
            : k.sentences
                .map(
                  (s) => `
                  <article class="sentence-item">
                    <p class="sentence-jp">${s.readingHtml}</p>
                    <p class="sentence-en">${escapeHtml(s.english)}</p>
                  </article>
                `
                )
                .join('')
        }
      </div>
    </section>

    <!-- 7. Vocabulary -->
    <section class="section-block" aria-labelledby="sec-vocab">
      <h2 id="sec-vocab" class="section-heading">Vocabulary</h2>
      <div class="vocab-list">
        ${
          k.words.length === 0
            ? '<p class="section-subhead">No common compound words indexed.</p>'
            : k.words
                .map((w) => {
                  const charLinks = Array.from(new Set(w.chars))
                    .filter((ch) => byChar.has(ch))
                    .map(
                      (ch) =>
                        `<a href="/kanji/${encodeURIComponent(ch)}" title="${escapeHtml(byChar.get(ch)?.meanings[0] ?? '')}">${escapeHtml(ch)}</a>`
                    )
                    .join(' ');
                  return `
                    <div class="vocab-row">
                      <div>
                        <span class="vocab-expr">${escapeHtml(w.expression)}</span>
                        <span class="vocab-reading">${escapeHtml(w.reading)}</span>
                      </div>
                      <div style="display: flex; align-items: baseline; gap: 18px; flex-wrap: wrap;">
                        <span class="vocab-meaning">${escapeHtml(w.meanings.join(', '))}</span>
                        ${charLinks ? `<span class="vocab-links">Kanji: ${charLinks}</span>` : ''}
                      </div>
                    </div>
                  `;
                })
                .join('')
        }
      </div>
    </section>

    <!-- 8. Primary Action & Prev / Next -->
    <section class="action-footer">
      <button type="button" id="add-to-reviews-btn" class="primary-cta">
        Add to my reviews
      </button>

      <nav aria-label="Adjacent kanji" class="prev-next">
        ${
          k.prevChar
            ? `<a href="/kanji/${encodeURIComponent(k.prevChar)}"><span aria-hidden="true">←</span> <span class="pn-char">${escapeHtml(k.prevChar)}</span> <span>${escapeHtml(byChar.get(k.prevChar)?.meanings[0] ?? '')}</span></a>`
            : '<span></span>'
        }
        ${
          k.nextChar
            ? `<a href="/kanji/${encodeURIComponent(k.nextChar)}"><span>${escapeHtml(byChar.get(k.nextChar)?.meanings[0] ?? '')}</span> <span class="pn-char">${escapeHtml(k.nextChar)}</span> <span aria-hidden="true">→</span></a>`
            : ''
        }
      </nav>
    </section>

    <script id="kanji-page-data" type="application/json">${payloadJson}</script>
  `;

  return renderPageShell({
    title,
    description,
    canonicalPath,
    currentNav: 'kanji',
    extraHead: `<script type="application/ld+json">${jsonLd}</script>`,
    bodyHtml,
    includeIslandScript: true,
  });
}

function renderLibraryIndexPage(allKanji: CompiledKanji[]): string {
  const firstPage = allKanji.slice(0, 120);
  const totalPages = Math.max(1, Math.ceil(allKanji.length / 120));
  const themes = Array.from(new Set(allKanji.map((k) => k.theme))).sort();

  const bodyHtml = `
    <header class="lib-header">
      <h1 class="lib-title">Kanji Library</h1>
      <p class="lib-subtitle">All ${allKanji.length.toLocaleString()} official jōyō kanji — search by character, meaning, kana, or romaji.</p>
      <div class="hub-links" aria-label="Browse collections">
        <div class="hub-group">
          <span class="hub-label">JLPT</span>
          ${(['N5', 'N4', 'N3', 'N2', 'N1'] as const)
            .map((l) => `<a href="/kanji/jlpt/${l.toLowerCase()}">${l}</a>`)
            .join('')}
        </div>
        <div class="hub-group">
          <span class="hub-label">Grade</span>
          ${[1, 2, 3, 4, 5, 6, 8]
            .map((g) => `<a href="/kanji/grade/${g}">${g === 8 ? 'Secondary' : g}</a>`)
            .join('')}
        </div>
      </div>
    </header>

    <section id="kanji-library-app" aria-label="Kanji search and directory">
      <div class="lib-toolbar">
        <div class="filter-bar">
          <div class="search-field">
            <svg class="search-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            <input id="lib-search" type="search" placeholder="Search kanji, meaning, reading, or romaji..." aria-label="Search kanji" class="filter-input" />
          </div>
          <select id="lib-jlpt" aria-label="Filter by JLPT level" class="filter-select">
            <option value="all">All JLPT</option>
            <option value="N5">N5</option>
            <option value="N4">N4</option>
            <option value="N3">N3</option>
            <option value="N2">N2</option>
            <option value="N1">N1</option>
            <option value="none">Non-JLPT jōyō</option>
          </select>
          <select id="lib-sort" aria-label="Sort kanji" class="filter-select">
            <option value="jlpt">Sort: JLPT order</option>
            <option value="strokes">Sort: Stroke count</option>
            <option value="freq">Sort: Frequency</option>
          </select>
          <button type="button" id="lib-more-toggle" aria-expanded="false" aria-controls="lib-more-filters" class="filter-toggle-btn">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <line x1="4" y1="6" x2="20" y2="6"></line>
              <line x1="7" y1="12" x2="17" y2="12"></line>
              <line x1="10" y1="18" x2="14" y2="18"></line>
            </svg>
            <span id="lib-more-label">Filters</span>
            <span id="lib-more-dot" class="filter-toggle-dot" hidden></span>
          </button>
        </div>

        <div id="lib-more-filters" class="filter-secondary" hidden>
          <select id="lib-grade" aria-label="Filter by school grade" class="filter-select">
            <option value="all">All grades</option>
            <option value="1">Grade 1</option>
            <option value="2">Grade 2</option>
            <option value="3">Grade 3</option>
            <option value="4">Grade 4</option>
            <option value="5">Grade 5</option>
            <option value="6">Grade 6</option>
            <option value="8">Secondary (8)</option>
          </select>
          <select id="lib-theme" aria-label="Filter by theme" class="filter-select">
            <option value="all">All themes</option>
            ${themes.map((t) => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join('')}
          </select>
          <select id="lib-strokes" aria-label="Filter by stroke count" class="filter-select">
            <option value="all">Any strokes</option>
            <option value="1-4">1–4 strokes</option>
            <option value="5-8">5–8 strokes</option>
            <option value="9-12">9–12 strokes</option>
            <option value="13+">13+ strokes</option>
          </select>
          <span id="lib-status-wrap" hidden>
            <select id="lib-status" aria-label="Filter by learning status" class="filter-select">
              <option value="all">All statuses</option>
              <option value="learned">Learned</option>
              <option value="due">Due</option>
              <option value="learning">Learning</option>
              <option value="mastered">Mastered</option>
              <option value="new">Not learned</option>
            </select>
          </span>
          <button type="button" id="lib-reset" class="filter-reset-btn" hidden>Reset filters</button>
        </div>
      </div>

      <div class="lib-meta-strip">
        <span id="lib-count">${allKanji.length.toLocaleString()} kanji</span>
        <span id="lib-legend" class="lib-legend" hidden>
          <span class="lib-legend-dot" aria-hidden="true"></span>
          <span id="lib-legend-text">Learned</span>
        </span>
      </div>

      <div id="kanji-library-grid" class="kanji-grid">
        ${firstPage
          .map(
            (k) => `<a href="/kanji/${encodeURIComponent(k.character)}" class="kanji-tile">
              <span class="k-char">${escapeHtml(k.character)}</span>
              <span class="k-meaning">${escapeHtml(k.meanings[0] ?? '')}</span>
            </a>`
          )
          .join('')}
      </div>

      <div id="lib-pager" class="lib-pager">
        <span class="pager-btn is-disabled" aria-disabled="true">Previous</span>
        <span class="pager-info">Page 1 of ${totalPages}</span>
        <a href="/kanji?page=2" class="pager-btn">Next</a>
      </div>
    </section>
  `;

  return renderPageShell({
    title: 'Japanese Kanji Library — All 2,136 Jōyō Kanji | Sakura',
    description:
      'Browse all 2,136 official Japanese jōyō kanji with JLPT levels, school grades, stroke order animations, writing practice, readings, and example sentences.',
    canonicalPath: '/kanji',
    currentNav: 'kanji',
    bodyHtml,
    includeIslandScript: true,
  });
}

function renderHubPage(opts: {
  heading: string;
  subtitle: string;
  title: string;
  description: string;
  canonicalPath: string;
  kanjiItems: CompiledKanji[];
  crumbName: string;
}): string {
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Kanji', item: fullUrl('/kanji') },
      { '@type': 'ListItem', position: 2, name: opts.crumbName, item: fullUrl(opts.canonicalPath) },
    ],
  });

  const bodyHtml = `
    <nav aria-label="Breadcrumb" class="breadcrumb">
      <a href="/kanji">Kanji</a>
      <span aria-hidden="true">/</span>
      <span>${escapeHtml(opts.crumbName)}</span>
    </nav>

    <header class="lib-header">
      <h1 class="lib-title">${escapeHtml(opts.heading)}</h1>
      <p class="lib-subtitle">${escapeHtml(opts.subtitle)}</p>
      <div class="hub-links" aria-label="Browse collections">
        <div class="hub-group">
          <a href="/kanji">← All jōyō</a>
        </div>
        <div class="hub-group">
          <span class="hub-label">JLPT</span>
          ${(['N5', 'N4', 'N3', 'N2', 'N1'] as const)
            .map((l) => `<a href="/kanji/jlpt/${l.toLowerCase()}">${l}</a>`)
            .join('')}
        </div>
        <div class="hub-group">
          <span class="hub-label">Grade</span>
          ${[1, 2, 3, 4, 5, 6, 8]
            .map((g) => `<a href="/kanji/grade/${g}">${g === 8 ? 'Secondary' : g}</a>`)
            .join('')}
        </div>
      </div>
    </header>

    <div class="lib-meta-strip">
      <span>${opts.kanjiItems.length.toLocaleString()} kanji</span>
      <span id="lib-legend" class="lib-legend" hidden>
        <span class="lib-legend-dot" aria-hidden="true"></span>
        <span id="lib-legend-text">Learned</span>
      </span>
    </div>

    <div class="kanji-grid" id="kanji-library-grid">
      ${opts.kanjiItems
        .map(
          (k) => `<a href="/kanji/${encodeURIComponent(k.character)}" class="kanji-tile">
            <span class="k-char">${escapeHtml(k.character)}</span>
            <span class="k-meaning">${escapeHtml(k.meanings[0] ?? '')}</span>
          </a>`
        )
        .join('')}
    </div>
  `;

  return renderPageShell({
    title: opts.title,
    description: opts.description,
    canonicalPath: opts.canonicalPath,
    currentNav: 'kanji',
    extraHead: `<script type="application/ld+json">${jsonLd}</script>`,
    bodyHtml,
    includeIslandScript: true,
  });
}

function renderCreditsPage(): string {
  const bodyHtml = `
    <nav aria-label="Breadcrumb" class="breadcrumb">
      <a href="/">Home</a>
      <span aria-hidden="true">/</span>
      <a href="/kanji">Kanji</a>
      <span aria-hidden="true">/</span>
      <span>Credits &amp; Licenses</span>
    </nav>

    <h1 class="lib-title">Credits &amp; Data Licenses</h1>
    <p class="lib-subtitle">Sakura builds upon open Japanese linguistic and stroke-order datasets curated by community maintainers.</p>

    <section class="section-block">
      <h2 class="section-heading">KANJIDIC2 &amp; JMdict</h2>
      <p>Character meanings, readings, school grade assignments, newspaper frequency rankings, and vocabulary entries are derived from <strong>KANJIDIC2</strong> and <strong>JMdict</strong>, curated by the Electronic Dictionary Research and Development Group (EDRDG) and released under CC BY-SA 4.0.</p>
    </section>

    <section class="section-block">
      <h2 class="section-heading">KanjiVG</h2>
      <p>Vector stroke order paths and sub-element structural decompositions are provided by <strong>KanjiVG</strong> (© Ulrich Apel), licensed under Creative Commons Attribution-ShareAlike 3.0 (CC BY-SA 3.0).</p>
    </section>

    <section class="section-block">
      <h2 class="section-heading">Tatoeba</h2>
      <p>Japanese–English example sentences and sentence ID attributions are sourced from the <strong>Tatoeba</strong> project corpus, distributed under CC BY 2.0 FR.</p>
    </section>

    <section class="section-block" style="border-bottom: none;">
      <h2 class="section-heading">KRADFILE &amp; Community JLPT Mappings</h2>
      <p>Radical decomposition data comes from <strong>KRADFILE</strong> (EDRDG). JLPT level classifications follow standard community reference lists (davidluzgouveia / KANJIDIC2 community mappings).</p>
    </section>
  `;

  return renderPageShell({
    title: 'Credits & Data Licenses | Sakura',
    description:
      'Attributions and open licenses for KANJIDIC2, KanjiVG, JMdict, Tatoeba, and KRADFILE used across Sakura.',
    canonicalPath: '/credits',
    bodyHtml,
    includeIslandScript: false,
  });
}

export async function buildKanjiSsg() {
  const start = Date.now();
  const rawList: CompiledKanji[] = JSON.parse(
    fs.readFileSync(path.join(DATA_DIR, 'joyo-kanji.json'), 'utf8')
  );
  const kanjiList: CompiledKanji[] = rawList.map((k) => ({
    ...k,
    onyomi: cleanReadingsArray(k.onyomi),
    kunyomi: cleanReadingsArray(k.kunyomi),
  }));
  const strokesMap: Record<string, string[]> = JSON.parse(
    fs.readFileSync(path.join(DATA_DIR, 'joyo-strokes.json'), 'utf8')
  );

  const byChar = new Map(kanjiList.map((k) => [k.character, k]));

  fs.mkdirSync(OUT_DIR, { recursive: true });

  // 1. Bundle interactive client island JS via esbuild
  await esbuild.build({
    entryPoints: [path.resolve(process.cwd(), 'src/kanji-island/main.ts')],
    bundle: true,
    minify: true,
    format: 'esm',
    target: ['es2020'],
    outfile: path.join(OUT_DIR, 'kanji-island.js'),
    define: {
      'import.meta.env.DEV': 'false',
      'import.meta.env.PROD': 'true',
    },
  });

  // 2. Emit compact /kanji-index.json (~350KB) for fast client library filtering
  const compactIndex = kanjiList.map((k) => ({
    c: k.character,
    m: k.meanings[0] ?? '',
    ms: k.meanings,
    on: k.onyomi,
    kun: k.kunyomi,
    rom: k.romaji,
    jlpt: k.jlpt,
    grade: k.grade,
    strokes: k.strokes,
    freq: k.freq,
    theme: k.theme,
  }));
  fs.writeFileSync(
    path.join(OUT_DIR, 'kanji-index.json'),
    JSON.stringify(compactIndex),
    'utf8'
  );

  // 3. Emit /kanji/index.html
  const libDir = path.join(OUT_DIR, 'kanji');
  fs.mkdirSync(libDir, { recursive: true });
  fs.writeFileSync(
    path.join(libDir, 'index.html'),
    renderLibraryIndexPage(kanjiList),
    'utf8'
  );

  // 4. Emit all 2,136 /kanji/<character>/index.html pages (yielding periodically so dev requests stay responsive)
  for (let i = 0; i < kanjiList.length; i++) {
    const k = kanjiList[i];
    const charDir = path.join(libDir, k.character);
    fs.mkdirSync(charDir, { recursive: true });
    const html = renderKanjiDetailPage(k, strokesMap[k.character] ?? [], byChar);
    fs.writeFileSync(path.join(charDir, 'index.html'), html, 'utf8');
    if (i % 40 === 39) {
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
  }

  // 5. Emit JLPT Hub Pages (/kanji/jlpt/n5 .. n1)
  const jlptLevels = ['N5', 'N4', 'N3', 'N2', 'N1'] as const;
  for (const lvl of jlptLevels) {
    const items = kanjiList.filter((k) => k.jlpt === lvl);
    const dir = path.join(libDir, 'jlpt', lvl.toLowerCase());
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'index.html'),
      renderHubPage({
        heading: `JLPT ${lvl} Kanji`,
        subtitle: `${items.length} jōyō kanji classified under JLPT ${lvl}.`,
        title: `JLPT ${lvl} Kanji List (${items.length} Characters) | Sakura`,
        description: `Complete list of ${items.length} JLPT ${lvl} Japanese kanji with readings, meanings, stroke order animations, and writing practice.`,
        canonicalPath: `/kanji/jlpt/${lvl.toLowerCase()}`,
        kanjiItems: items,
        crumbName: lvl,
      }),
      'utf8'
    );
  }

  // 6. Emit School Grade Hub Pages (/kanji/grade/1..6, 8)
  const grades = [1, 2, 3, 4, 5, 6, 8] as const;
  for (const g of grades) {
    const items = kanjiList.filter((k) => k.grade === g);
    const dir = path.join(libDir, 'grade', String(g));
    fs.mkdirSync(dir, { recursive: true });
    const gName = g === 8 ? 'Secondary School (Grade 8)' : `Grade ${g}`;
    fs.writeFileSync(
      path.join(dir, 'index.html'),
      renderHubPage({
        heading: `${gName} Kanji`,
        subtitle: `${items.length} official kyōiku / jōyō kanji taught in ${gName.toLowerCase()}.`,
        title: `${gName} Japanese Kanji (${items.length} Characters) | Sakura`,
        description: `Browse all ${items.length} Japanese kanji taught in ${gName.toLowerCase()}, with stroke order, readings, words, and writing practice.`,
        canonicalPath: `/kanji/grade/${g}`,
        kanjiItems: items,
        crumbName: g === 8 ? 'Grade 8' : `Grade ${g}`,
      }),
      'utf8'
    );
  }

  // 7. Emit /credits/index.html
  const creditsDir = path.join(OUT_DIR, 'credits');
  fs.mkdirSync(creditsDir, { recursive: true });
  fs.writeFileSync(path.join(creditsDir, 'index.html'), renderCreditsPage(), 'utf8');

  // 8. Emit /sitemap.xml & /robots.txt
  const sitemapUrls = [
    fullUrl('/'),
    fullUrl('/kanji'),
    fullUrl('/credits'),
    ...jlptLevels.map((l) => fullUrl(`/kanji/jlpt/${l.toLowerCase()}`)),
    ...grades.map((g) => fullUrl(`/kanji/grade/${g}`)),
    ...kanjiList.map((k) => fullUrl(`/kanji/${encodeURIComponent(k.character)}`)),
  ];

  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapUrls.map((u) => `  <url><loc>${escapeHtml(u)}</loc></url>`).join('\n')}
</urlset>
`;
  fs.writeFileSync(path.join(OUT_DIR, 'sitemap.xml'), sitemapXml, 'utf8');

  const robotsTxt = `User-agent: *
Allow: /

Sitemap: ${fullUrl('/sitemap.xml')}
`;
  fs.writeFileSync(path.join(OUT_DIR, 'robots.txt'), robotsTxt, 'utf8');

  console.log(
    `Generated SSG site in dist-ssg/ (${kanjiList.length} kanji pages, 12 hub pages, sitemap.xml) in ${((Date.now() - start) / 1000).toFixed(2)}s`
  );
}

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  process.argv[1].endsWith('buildKanjiSsg.ts')
) {
  buildKanjiSsg().catch((err) => {
    console.error('SSG build failed:', err);
    process.exit(1);
  });
}
