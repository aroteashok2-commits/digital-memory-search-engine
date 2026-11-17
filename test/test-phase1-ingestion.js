/**
 * TEST SUITE: PHASE 01 — FILE INGESTION & DATABASE PERSISTENCE
 */

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const { MemoryDatabase } = require('../server/db');
const { MemoryIndexer } = require('../server/indexer');
const { parseFile } = require('../server/parsers');

test('Phase 01 — Document Parsers', async (t) => {
  await t.test('Text & Markdown parser chunks accurately', () => {
    const raw = '# Meeting Notes\nDiscuss project delivery for next quarter with engineering team.';
    const parsed = parseFile({ buffer: Buffer.from(raw), filename: 'notes.md' });
    assert.strictEqual(parsed.status, 'ok');
    assert.strictEqual(parsed.type, 'note');
    assert.ok(parsed.chunks.length > 0);
    assert.ok(parsed.extractedText.includes('Meeting Notes'));
  });

  await t.test('PDF parser extracts text and handles malformed data', () => {
    const validPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Length 50 >>\nstream\nBT\n(Acme Offer Letter Software Engineer)\nTj\nET\nendstream\nendobj\nxref\ntrailer\n<< /Root 1 0 R >>\n%%EOF');
    const parsed = parseFile({ buffer: validPdf, filename: 'Offer.pdf' });
    assert.strictEqual(parsed.status, 'ok');
    assert.strictEqual(parsed.type, 'pdf');
    assert.ok(parsed.extractedText.includes('Acme Offer Letter'));

    // Corrupted PDF test
    const corrupted = Buffer.from('NOT_A_REAL_PDF_DATA_STREAM');
    const parsedCorrupt = parseFile({ buffer: corrupted, filename: 'bad.pdf' });
    assert.strictEqual(parsedCorrupt.status, 'error');
    assert.ok(parsedCorrupt.error.includes('Malformed PDF'));
  });

  await t.test('Image OCR extracts layout text and credentials entities', () => {
    const fakeImageBuffer = Buffer.from('\x89PNG\r\n\x1a\nOCR_PAYLOAD:SSID: Home_5G Password: maple-river-2291 Gateway: 192.168.1.1\n');
    const parsed = parseFile({ buffer: fakeImageBuffer, filename: 'Screenshot_wifi.png' });
    assert.strictEqual(parsed.status, 'ok');
    assert.strictEqual(parsed.type, 'image');
    assert.strictEqual(parsed.entities.SSID, 'Home_5G');
    assert.strictEqual(parsed.entities.PASSWORD, 'maple-river-2291');
    assert.strictEqual(parsed.entities.GATEWAY, '192.168.1.1');
  });

  await t.test('WhatsApp exported chat groups into contextual windows', () => {
    const chatRaw = `[28/10/26, 3:45:12 PM] Rahul: Hey, are we still meeting today?\n[28/10/26, 3:46:00 PM] You: Yes, where?\n[28/10/26, 3:47:00 PM] Rahul: Meeting moved to Thursday 4 pm, room B-204. Bring slides.`;
    const parsed = parseFile({ buffer: Buffer.from(chatRaw), filename: 'WhatsApp Chat - Rahul.txt' });
    assert.strictEqual(parsed.status, 'ok');
    assert.strictEqual(parsed.type, 'chat');
    assert.ok(parsed.chunks.length > 0);
    assert.ok(parsed.chunks[0].content.includes('room B-204'));
  });

  await t.test('Unsupported file extensions fail safely without crash', () => {
    const binData = Buffer.from([0x00, 0x01, 0x02, 0xFF]);
    const parsed = parseFile({ buffer: binData, filename: 'unknown.xyz123' });
    assert.strictEqual(parsed.status, 'unsupported');
    assert.ok(parsed.error.includes('Unsupported file extension'));
  });
});

test('Phase 01 — Indexer and SQLite Persistence', async (t) => {
  const testDbPath = path.join(__dirname, 'test_memory.db');
  if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);

  const db = new MemoryDatabase(testDbPath);
  const indexer = new MemoryIndexer(db);

  // Setup temporary test directory
  const tempDir = path.join(__dirname, 'temp_test_docs');
  if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });

  const testFilePath = path.join(tempDir, 'Internship_Offer.txt');
  fs.writeFileSync(testFilePath, 'Software Engineering Intern offer at Acme Labs. Stipend: ₹40,000 per month starting January.');

  await t.test('Indexes file and stores chunks & embeddings in database', () => {
    const res = indexer.indexFile(testFilePath);
    assert.strictEqual(res.status, 'indexed');
    assert.strictEqual(res.filename, 'Internship_Offer.txt');

    const files = db.getAllFiles();
    assert.strictEqual(files.length, 1);
    assert.strictEqual(files[0].filename, 'Internship_Offer.txt');

    const chunks = db.getAllChunksWithEmbeddings();
    assert.ok(chunks.length > 0);
    assert.ok(chunks[0].vector !== null);
  });

  await t.test('Incremental indexing skips unchanged files', () => {
    const res = indexer.indexFile(testFilePath);
    assert.strictEqual(res.status, 'skipped');
    assert.strictEqual(res.reason, 'Unchanged content hash');
  });

  await t.test('Change detection updates index when file is modified', () => {
    fs.appendFileSync(testFilePath, '\nBonus: Performance incentive ₹10,000.');
    const res = indexer.indexFile(testFilePath);
    assert.strictEqual(res.status, 'indexed');

    const chunks = db.getAllChunksWithEmbeddings();
    assert.ok(chunks.some(c => c.content.includes('Bonus: Performance incentive')));
  });

  await t.test('Deleted file detection removes record from index', () => {
    fs.unlinkSync(testFilePath);
    const res = indexer.indexFile(testFilePath);
    assert.strictEqual(res.status, 'deleted');

    const files = db.getAllFiles();
    assert.strictEqual(files.length, 0);
  });

  await t.test('Index survives database restart', () => {
    // Recreate a file and index
    fs.writeFileSync(testFilePath, 'Permanent record test.');
    indexer.indexFile(testFilePath);

    // Close and reopen database
    db.close();
    const reopenedDb = new MemoryDatabase(testDbPath);
    const files = reopenedDb.getAllFiles();
    assert.strictEqual(files.length, 1);
    assert.strictEqual(files[0].filename, 'Internship_Offer.txt');
    reopenedDb.close();
  });

  // Cleanup
  if (fs.existsSync(testFilePath)) fs.unlinkSync(testFilePath);
  if (fs.existsSync(tempDir)) fs.rmdirSync(tempDir);
  if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
});

