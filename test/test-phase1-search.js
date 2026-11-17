/**
 * TEST SUITE: PHASE 01 — HYBRID SEARCH, RRF RANKING & TEMPORAL ENGINE
 */

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const { MemoryDatabase } = require('../server/db');
const { MemoryIndexer } = require('../server/indexer');
const { HybridSearchEngine } = require('../server/search');
const { parseTemporalIntent } = require('../server/temporal');

test('Phase 01 — Temporal Intent Parsing', () => {
  const refDate = new Date(2026, 10, 3); // Nov 3, 2026
  
  const lastMonth = parseTemporalIntent('Show me documents from last month', refDate);
  assert.ok(lastMonth !== null);
  assert.ok(lastMonth.label.includes('last month'));
  assert.strictEqual(lastMonth.start.getMonth(), 9); // Oct 2026

  const yesterday = parseTemporalIntent('Find the file I saved yesterday', refDate);
  assert.ok(yesterday !== null);
  assert.strictEqual(yesterday.start.getDate(), 2);

  const noDate = parseTemporalIntent('Find the WiFi password', refDate);
  assert.strictEqual(noDate, null);
});

test('Phase 01 — Hybrid Search Engine & RRF Ranker', async (t) => {
  const testDbPath = path.join(__dirname, 'test_search_memory.db');
  if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);

  const db = new MemoryDatabase(testDbPath);
  const indexer = new MemoryIndexer(db);
  const searchEngine = new HybridSearchEngine(db);

  // Setup test directory with representative files
  const tempDir = path.join(__dirname, 'temp_search_docs');
  if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });

  const file1 = path.join(tempDir, 'Internship_Offer_Letter_Acme.txt');
  fs.writeFileSync(file1, 'Software Engineering Intern offer at Acme Labs. Stipend: ₹40,000 per month starting January 5.');

  const file2 = path.join(tempDir, 'Router_Screenshot.txt');
  fs.writeFileSync(file2, 'Wi-Fi network configuration: Home_5G. Password: maple-river-2291. Router IP: 192.168.1.1.');

  const file3 = path.join(tempDir, 'Meeting_Chat.txt');
  fs.writeFileSync(file3, 'Rahul: The project meeting is moved to Thursday 4 pm, room B-204. Bring the slides.');

  // Index files
  indexer.indexFile(file1);
  indexer.indexFile(file2);
  indexer.indexFile(file3);

  await t.test('Natural language search retrieves exact document', () => {
    const res = searchEngine.search('Show me the internship PDF offer with stipend');
    assert.ok(res.totalHits > 0);
    assert.strictEqual(res.results[0].filename, 'Internship_Offer_Letter_Acme.txt');
    assert.ok(res.results[0].rrfScore > 0);
    assert.ok(/<mark>intern/i.test(res.results[0].snippet) || /<mark>stipend/i.test(res.results[0].snippet));
  });

  await t.test('Semantic synonym matching finds concept without literal keyword', () => {
    // "salary" and "compensation" match "stipend" via semantic vector embeddings
    const res = searchEngine.search('What is my compensation and salary at Acme?');
    assert.ok(res.totalHits > 0);
    assert.strictEqual(res.results[0].filename, 'Internship_Offer_Letter_Acme.txt');
  });

  await t.test('Search finds credentials in screenshot text', () => {
    const res = searchEngine.search('Find the screenshot with the WiFi password');
    assert.ok(res.totalHits > 0);
    assert.strictEqual(res.results[0].filename, 'Router_Screenshot.txt');
    assert.ok(res.results[0].content.includes('maple-river-2291'));
  });

  await t.test('Search history logs queries and supports clearing', () => {
    const history = db.getHistory();
    assert.ok(history.length >= 3);
    assert.ok(history[0].query.includes('WiFi password') || history[0].query.includes('salary'));

    db.clearHistory();
    assert.strictEqual(db.getHistory().length, 0);
  });

  await t.test('Empty search query returns clean empty state without throwing', () => {
    const res = searchEngine.search('   ');
    assert.strictEqual(res.totalHits, 0);
    assert.strictEqual(res.results.length, 0);
  });

  // Cleanup
  db.close();
  if (fs.existsSync(file1)) fs.unlinkSync(file1);
  if (fs.existsSync(file2)) fs.unlinkSync(file2);
  if (fs.existsSync(file3)) fs.unlinkSync(file3);
  if (fs.existsSync(tempDir)) fs.rmdirSync(tempDir);
  if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
});
