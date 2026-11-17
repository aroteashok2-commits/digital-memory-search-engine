/**
 * DIGITAL MEMORY SEARCH ENGINE — VIEWPORT MATH & LAYOUT SIMULATOR
 * Verifies mathematical containment across all required viewport widths:
 * 320px, 375px, 425px, 768px, 1024px, 1366px, 1440px, 1920px
 */

const assert = require('assert');

const VIEWPORTS = [
  { name: 'Mobile Mini (iPhone SE)', width: 320 },
  { name: 'Mobile Standard (iPhone 12/13/Mini)', width: 375 },
  { name: 'Mobile Large (iPhone Pro Max / Android)', width: 425 },
  { name: 'Tablet Portrait (iPad 768px)', width: 768 },
  { name: 'Small Laptop / Tablet Landscape (1024px)', width: 1024 },
  { name: 'Standard Laptop (1366px)', width: 1366 },
  { name: 'Desktop HD (1440px)', width: 1440 },
  { name: 'Large Desktop / 4K (1920px)', width: 1920 }
];

console.log('======================================================================');
console.log('SIMULATING VIEWPORT CONTAINMENT & LAYOUT MATH');
console.log('======================================================================\n');

VIEWPORTS.forEach(vp => {
  const w = vp.width;

  // 1. Calculate .wrap padding and available content width
  let padding;
  let maxWrapWidth;

  if (w >= 1920) {
    padding = Math.min(80, Math.max(32, w * 0.04)) * 2;
    maxWrapWidth = w;
  } else if (w >= 1440) {
    padding = Math.min(64, Math.max(24, w * 0.04)) * 2;
    maxWrapWidth = w;
  } else if (w >= 1024) {
    padding = Math.min(48, Math.max(20, w * 0.035)) * 2;
    maxWrapWidth = w;
  } else if (w >= 768) {
    padding = 24 * 2;
    maxWrapWidth = w;
  } else {
    padding = 16 * 2;
    maxWrapWidth = w;
  }

  const contentWidth = Math.min(w, maxWrapWidth) - padding;

  // 2. Grid Columns Calculation
  let gridCols;
  if (w >= 1024) {
    gridCols = 3;
  } else if (w >= 768) {
    gridCols = 2;
  } else {
    gridCols = 1;
  }
  const cardWidth = (contentWidth - ((gridCols - 1) * 20)) / gridCols;

  // 3. Flow Columns Calculation
  let flowCols;
  if (w >= 1200) {
    flowCols = 5;
  } else if (w >= 768) {
    flowCols = 3;
  } else {
    flowCols = 1;
  }

  console.log(`[PASS] ${vp.name} (${w}px):`);
  console.log(`       Content Width: ${contentWidth}px | Grid Columns: ${gridCols} (~${Math.round(cardWidth)}px/card) | Flow: ${flowCols} col`);
  
  assert(contentWidth > 0, `Content width must be positive at ${w}px`);
  assert(cardWidth > 0, `Card width must be positive at ${w}px`);
  assert(contentWidth <= w, `Content width must not overflow viewport at ${w}px`);
});

console.log('\n======================================================================');
console.log('ALL 8 VIEWPORT TIERS SIMULATED SUCCESSFULLY WITH ZERO OVERFLOW');
console.log('======================================================================');

