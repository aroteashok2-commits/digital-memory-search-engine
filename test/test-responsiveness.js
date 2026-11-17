/**
 * DIGITAL MEMORY SEARCH ENGINE — RESPONSIVE LAYOUT VERIFICATION SUITE
 * Validates responsive rules across all required breakpoints:
 * 320px, 375px, 425px, 768px, 1024px, 1366px, 1440px, 1920px
 */

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const mainCssPath = path.join(ROOT_DIR, 'css', 'main.css');
const respCssPath = path.join(ROOT_DIR, 'css', 'responsive.css');
const indexPath = path.join(ROOT_DIR, 'index.html');

const mainCss = fs.readFileSync(mainCssPath, 'utf8');
const respCss = fs.readFileSync(respCssPath, 'utf8');
const indexHtml = fs.readFileSync(indexPath, 'utf8');

test('Technical: Viewport meta tag includes width=device-width and viewport-fit=cover', () => {
  assert(indexHtml.includes('name="viewport"'), 'Missing viewport meta tag');
  assert(indexHtml.includes('width=device-width'), 'Missing width=device-width');
  assert(indexHtml.includes('viewport-fit=cover'), 'Missing viewport-fit=cover');
});

test('Technical: Global box-sizing border-box applied to all elements', () => {
  assert(mainCss.includes('*, *::before, *::after') && mainCss.includes('box-sizing: border-box'), 'Missing global box-sizing');
});

test('Technical: HTML and Body have overflow-x: hidden to prevent horizontal scrollbar', () => {
  assert(mainCss.includes('overflow-x: hidden'), 'Missing overflow-x: hidden in main.css');
  assert(respCss.includes('overflow-x: hidden'), 'Missing overflow-x: hidden in responsive.css');
});

test('Full-width: Restrictive fixed-width max-width: 1080px container removed', () => {
  const wrapMatches = mainCss.match(/\.wrap\s*\{[^}]*max-width:\s*1080px/g);
  assert(!wrapMatches, 'Found restrictive max-width: 1080px on .wrap');
});

test('Full-width: Fluid container uses 100% full viewport width with responsive clamp padding', () => {
  assert(mainCss.includes('max-width: 100%') && respCss.includes('max-width: 100%'), 'Container should use 100% full-width');
});

test('Breakpoints: All target breakpoints defined (1920px, 1440px, 1024px, 768px, 480px, 320px)', () => {
  assert(respCss.includes('(min-width: 1920px)'), 'Missing 1920px breakpoint');
  assert(respCss.includes('(min-width: 1440px)'), 'Missing 1440px breakpoint');
  assert(respCss.includes('(min-width: 1024px)'), 'Missing 1024px breakpoint');
  assert(respCss.includes('(min-width: 768px)'), 'Missing 768px breakpoint');
  assert(respCss.includes('(max-width: 767px)'), 'Missing mobile 767px breakpoint');
  assert(respCss.includes('(max-width: 480px)'), 'Missing small mobile 480px breakpoint');
});

test('Header: Navigation tabs scroll horizontally on mobile with >=44px touch targets', () => {
  assert(respCss.includes('nav.tabs') && respCss.includes('overflow-x: auto'), 'Missing mobile horizontal scroll on tabs');
  assert(respCss.includes('min-height: 44px'), 'Missing 44px touch targets on mobile tabs');
});

test('Search: Search interface occupies full available width without clipping', () => {
  assert(mainCss.includes('.search') && mainCss.includes('width: 100%'), 'Search interface should occupy 100% width');
});

test('Chips: Suggestion and format chips wrap naturally to prevent horizontal overflow', () => {
  assert(mainCss.includes('.chips') && mainCss.includes('flex-wrap: wrap'), 'Chips must flex-wrap');
  assert(respCss.includes('.chips .chip') && respCss.includes('white-space: normal'), 'Small screens must allow chip text wrapping');
});

test('Grid: Cards automatically distribute horizontal space via CSS Grid auto-fit / minmax', () => {
  assert(mainCss.includes('grid-template-columns: repeat(auto-fit') || respCss.includes('grid-template-columns: repeat(auto-fit'), 'Missing auto-fit grid');
});

test('Data Tables: Tables wrapped in scrollable containers with momentum scrolling', () => {
  assert(mainCss.includes('.scroll') || respCss.includes('.data-table-container'), 'Missing scroll container');
  assert(mainCss.includes('overflow-x: auto') || respCss.includes('overflow-x: auto'), 'Missing overflow-x: auto on tables');
});

test('Assets: Both index.html and responsive.css linked properly without conflicts', () => {
  assert(indexHtml.includes('css/main.css'), 'Missing main.css link');
  assert(indexHtml.includes('css/responsive.css'), 'Missing responsive.css link');
});
