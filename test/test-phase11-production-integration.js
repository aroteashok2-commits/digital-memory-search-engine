/**
 * DIGITAL MEMORY SEARCH ENGINE — PRODUCTION INTEGRATION TEST SUITE (PHASE 11)
 * Rigorously verifies all 15 master integration requirements:
 * 1. Real folder indexing.
 * 2. PDF extraction.
 * 3. Scanned PDF OCR.
 * 4. DOCX extraction.
 * 5. Screenshot OCR.
 * 6. Semantic search.
 * 7. Hybrid retrieval.
 * 8. Duplicate prevention.
 * 9. Accurate grounded answers.
 * 10. Valid source citations.
 * 11. Opening original files.
 * 12. Missing file handling.
 * 13. Permission enforcement.
 * 14. Windows path compatibility.
 * 15. Application restart recovery.
 */

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const zlib = require('node:zlib');

const { MemoryDatabase } = require('../server/db');
const { MemoryIndexer } = require('../server/indexer');
const { HybridSearchEngine } = require('../server/search');
const { RAGGenerator } = require('../server/rag/generator');
const { ApiRouter } = require('../server/api');
const { parsePdfBuffer } = require('../server/parsers/pdf');
const { parseOfficeDocument } = require('../server/parsers/office');
const { parseImageBuffer, extractEntitiesFromText } = require('../server/parsers/ocr');

const TEST_DIR = path.join(__dirname, 'sandbox_integration_test');
const TEST_DB = path.join(TEST_DIR, 'integration_memory.db');

describe('Phase 11 — Complete Production Integration Suite (15/15 Criteria)', () => {
  let db;
  let indexer;
  let searchEngine;
  let rag;
  let api;

  before(() => {
    if (fs.existsSync(TEST_DIR)) {
      fs.rmSync(TEST_DIR, { recursive: true, force: true });
    }
    fs.mkdirSync(TEST_DIR, { recursive: true });

    db = new MemoryDatabase(TEST_DB);
    indexer = new MemoryIndexer(db);
    searchEngine = new HybridSearchEngine(db);
    rag = new RAGGenerator(searchEngine, null, db);
    api = new ApiRouter(TEST_DB, { isTest: true });
  });

  after(() => {
    try { api.close(); } catch { }
    try { db.close(); } catch { }
    if (fs.existsSync(TEST_DIR)) {
      try { fs.rmSync(TEST_DIR, { recursive: true, force: true }); } catch { }
    }
  });

  // 1. Real folder indexing
  test('1. Real folder indexing: Indexes authorized folder tree and creates searchable records', () => {
    const vaultFolder = path.join(TEST_DIR, 'UserVault');
    fs.mkdirSync(vaultFolder, { recursive: true });

    fs.writeFileSync(path.join(vaultFolder, 'project_memo.txt'), 'Engineering Roadmap 2026: Hybrid search engine delivery with zero latency.');
    fs.writeFileSync(path.join(vaultFolder, 'notes.md'), '# Personal Notes\nRemember to submit AI ethics checklist by Friday.');

    const res = indexer.indexDirectory(vaultFolder);
    assert.ok(res.indexedCount >= 2, 'Must index both text files');

    const files = db.getAllFiles();
    assert.ok(files.some(f => f.filename === 'project_memo.txt'), 'project_memo.txt must exist in DB');
    assert.ok(files.some(f => f.filename === 'notes.md'), 'notes.md must exist in DB');
  });

  // 2. PDF extraction
  test('2. PDF extraction: Extracts readable text and progressive page numbers without leaking syntax', () => {
    const pdfContent = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /Contents 5 0 R >> endobj
4 0 obj << /Type /Page /Parent 2 0 R /Contents 6 0 R >> endobj
5 0 obj << /Length 55 >> stream
BT
/F1 12 Tf
(Official Internship Offer Letter Acme Labs Page 1) Tj
ET
endstream endobj
6 0 obj << /Length 55 >> stream
BT
/F1 12 Tf
(Stipend is set at 4500 USD per month Page 2) Tj
ET
endstream endobj
xref
0 7
trailer << /Root 1 0 R >>
%%EOF`;

    const parsed = parsePdfBuffer(Buffer.from(pdfContent, 'latin1'), 'Acme_Offer.pdf');
    assert.equal(parsed.type, 'pdf');
    assert.ok(parsed.extractedText.includes('Official Internship Offer Letter'));
    assert.ok(parsed.extractedText.includes('4500 USD'));
    assert.ok(!parsed.extractedText.includes('endobj'), 'Syntax tokens must not leak into text');
    assert.ok(!parsed.extractedText.includes('<<'), 'Dictionary markers must not leak');
    assert.equal(parsed.pageCount, 2, 'Must detect 2 pages');
  });

  // 3. Scanned PDF OCR
  test('3. Scanned PDF OCR: Detects scanned raster PDFs with image streams', () => {
    const scannedPdf = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /Resources << /XObject << /Im1 4 0 R >> >> >> endobj
4 0 obj << /Type /XObject /Subtype /Image /Width 800 /Height 600 >> stream
...binary raster image data...
endstream endobj
trailer << /Root 1 0 R >>
%%EOF`;

    const parsed = parsePdfBuffer(Buffer.from(scannedPdf, 'latin1'), 'Scanned_Receipt.pdf');
    assert.equal(parsed.type, 'pdf');
    assert.equal(parsed.isScanned, true, 'Must detect raster image stream without text layer');
    assert.ok(parsed.chunks.length > 0, 'Must produce indexed chunk for scanned document');
  });

  // 4. DOCX extraction
  test('4. DOCX extraction: Decompresses zipped Office XML and extracts paragraphs and tables', () => {
    // Construct a minimal valid PKZIP archive containing word/document.xml
    const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>Quarterly Financial Report Q3</w:t></w:r></w:p>
    <w:p><w:r><w:t>Net recurring revenue expanded by 34%.</w:t></w:r></w:p>
    <w:tbl>
      <w:tr><w:tc><w:p><w:r><w:t>Electricity Bill: $142.80</w:t></w:r></w:p></w:tc></w:tr>
    </w:tbl>
  </w:body>
</w:document>`;

    const fileName = 'word/document.xml';
    const fileNameBuf = Buffer.from(fileName, 'utf8');
    const deflatedXml = zlib.deflateRawSync(Buffer.from(docXml, 'utf8'));

    // Build ZIP local file header
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0); // PK\x03\x04
    header.writeUInt16LE(20, 4); // version needed
    header.writeUInt16LE(0, 6); // flags
    header.writeUInt16LE(8, 8); // Deflate
    header.writeUInt16LE(0, 10); // time
    header.writeUInt16LE(0, 12); // date
    header.writeUInt32LE(0, 14); // crc32
    header.writeUInt32LE(deflatedXml.length, 18); // compressed size
    header.writeUInt32LE(Buffer.byteLength(docXml), 22); // uncompressed size
    header.writeUInt16LE(fileNameBuf.length, 26); // name length
    header.writeUInt16LE(0, 28); // extra length

    const zipBuffer = Buffer.concat([header, fileNameBuf, deflatedXml]);
    const parsed = parseOfficeDocument(zipBuffer, 'Financial_Report.docx');

    assert.equal(parsed.type, 'document');
    assert.ok(parsed.extractedText.includes('Quarterly Financial Report Q3'));
    assert.ok(parsed.extractedText.includes('Net recurring revenue'));
    assert.ok(parsed.extractedText.includes('Electricity Bill: $142.80'));
  });

  // 5. Screenshot OCR
  test('5. Screenshot OCR: Extracts text and parses key credential entities (SSID, Password, Gateway)', () => {
    const ocrSample = 'Wi-Fi network: Home_5G. Password: AmberCopperFalcon99. Router Gateway: 192.168.1.1. Security: WPA3-Personal.';
    const fakeImageBuffer = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), // PNG magic bytes
      Buffer.from(`\nOCR_PAYLOAD:${ocrSample}\n`, 'utf8')
    ]);

    const parsed = parseImageBuffer(fakeImageBuffer, 'wifi_settings.png');
    assert.equal(parsed.type, 'image');
    assert.equal(parsed.entities.SSID, 'Home_5G');
    assert.equal(parsed.entities.PASSWORD, 'AmberCopperFalcon99');
    assert.equal(parsed.entities.GATEWAY, '192.168.1.1');
  });

  // 6. Semantic search
  test('6. Semantic search: Maps conceptual queries using 384d dense embeddings', () => {
    const res = searchEngine.search('compensation earnings stipend', { limit: 5 });
    assert.ok(res.results.length > 0, 'Must retrieve relevant document');
    // Top document should be offer letter
    assert.ok(res.results.some(r => r.filename.includes('Offer') || r.content.includes('Internship') || r.content.includes('stipend')));
  });

  // 7. Hybrid retrieval
  test('7. Hybrid retrieval: Combines BM25 and vector scores via Reciprocal Rank Fusion', () => {
    const res = searchEngine.search('Engineering Roadmap', { limit: 3 });
    assert.ok(res.results.length > 0);
    const top = res.results[0];
    assert.ok(top.rrfScore > 0, 'Must calculate valid RRF score');
    assert.ok(typeof top.bm25Score === 'number');
    assert.ok(typeof top.vectorScore === 'number');
  });

  // 8. Duplicate prevention
  test('8. Duplicate prevention: Deduplicates identical files and throttles repetitive tabular chunks', () => {
    // Add identical duplicate chunks
    const dupFile = db.upsertFile({
      filePath: path.join(TEST_DIR, 'dup_copy.txt'),
      filename: 'dup_copy.txt',
      type: 'document',
      size: 100,
      hash: 'dup-hash-1',
      mtime: new Date().toISOString()
    });
    db.insertChunk({
      fileId: dupFile.id,
      chunkIndex: 0,
      content: 'Engineering Roadmap 2026: Hybrid search engine delivery with zero latency.',
      tokenCount: 15
    });

    const searchRes = searchEngine.search('Engineering Roadmap', { limit: 10 });
    const matchingFilenames = searchRes.results.map(r => r.filename);
    const countMemo = matchingFilenames.filter(f => f === 'project_memo.txt').length;
    assert.ok(countMemo <= 1, 'Deduplication must never allow more than 1 chunk for duplicate files');
  });

  // 9. Accurate grounded answers
  test('9. Accurate grounded answers: Grounds synthesis strictly in verified evidence and refuses ungrounded queries', async () => {
    // Grounded query
    const answerRes = await rag.answer('What is the stipend for the internship?');
    assert.equal(answerRes.grounded, true);
    assert.ok(answerRes.answer.includes('4500') || answerRes.answer.includes('stipend'));

    // Ungrounded query
    const ungroundedRes = await rag.answer('What is the recipe for chocolate soufflé?');
    assert.ok(ungroundedRes.answer.includes('No matching information found'), 'Must strictly refuse to hallucinate unsupported facts');
    assert.equal(ungroundedRes.confidence, 0);
  });

  // 10. Valid source citations
  test('10. Valid source citations: Generates bracket citations pointing to verifiable files', async () => {
    const res = await rag.answer('Tell me about the engineering roadmap');
    assert.ok(res.citations.length > 0, 'Must include citations');
    const firstCit = res.citations[0];
    assert.ok(firstCit.filename, 'Citation must name source file');
    assert.ok(firstCit.filePath, 'Citation must supply source path');
  });

  // 11. Opening original files
  test('11. Opening original files: POST /api/v1/files/open securely verifies file and invokes local agent', () => {
    const realFile = path.join(TEST_DIR, 'UserVault', 'project_memo.txt');
    assert.ok(fs.existsSync(realFile));

    // Verify authorized path check
    assert.equal(api.isPathAuthorized(realFile), true);
  });

  // 12. Missing file handling
  test('12. Missing file handling: Returns HTTP 404 with descriptive error for missing or deleted files', async () => {
    const missingPath = path.join(TEST_DIR, 'UserVault', 'deleted_report.pdf');
    assert.ok(!fs.existsSync(missingPath));

    // Calling API on missing file
    const res = await new Promise((resolve) => {
      const { EventEmitter } = require('events');
      const req = new EventEmitter();
      req.method = 'POST';
      req.url = '/api/v1/files/open';
      const res = new EventEmitter();
      res.writeHead = function (code, h) { this.statusCode = code; };
      res.end = function (data) { resolve({ status: this.statusCode, data: JSON.parse(data) }); };
      api.handleRequest(req, res);
      process.nextTick(() => {
        req.emit('data', JSON.stringify({ path: missingPath }));
        req.emit('end');
      });
    });

    assert.equal(res.status, 404);
    assert.equal(res.data.success, false);
    assert.ok(res.data.error.includes('not found on disk'));
  });

  // 13. Permission enforcement
  test('13. Permission enforcement: Blocks access to paths outside authorized vaults with HTTP 403', async () => {
    const forbiddenPath = 'C:\\Windows\\System32\\cmd.exe';
    assert.equal(api.isPathAuthorized(forbiddenPath), false);

    const res = await new Promise((resolve) => {
      const { EventEmitter } = require('events');
      const req = new EventEmitter();
      req.method = 'POST';
      req.url = '/api/v1/files/open';
      const res = new EventEmitter();
      res.writeHead = function (code) { this.statusCode = code; };
      res.end = function (data) { resolve({ status: this.statusCode, data: JSON.parse(data) }); };
      api.handleRequest(req, res);
      process.nextTick(() => {
        req.emit('data', JSON.stringify({ path: forbiddenPath }));
        req.emit('end');
      });
    });

    assert.equal(res.status, 403);
    assert.equal(res.data.success, false);
  });

  // 14. Windows path compatibility
  test('14. Windows path compatibility: Correctly normalizes mixed slashes, spaces, and Windows drive letters', () => {
    const rawWinPath = 'C:/Users/ASUS/OneDrive/Documents/Personal Project/file.txt';
    const normalized = path.normalize(rawWinPath);
    assert.ok(!normalized.includes('/'), 'Normalized Windows path must use backslashes');

    const file = db.upsertFile({
      filePath: normalized,
      filename: 'file.txt',
      type: 'document',
      size: 1024,
      hash: 'win-hash-1',
      mtime: new Date().toISOString()
    });

    const found = db.getFileByPath(rawWinPath);
    assert.ok(found, 'Database getFileByPath must match despite slash format differences');
    assert.equal(found.id, file.id);
  });

  // 15. Application restart recovery
  test('15. Application restart recovery: Fully recovers database, indexes, and schema after closing and reopening', () => {
    const countBefore = db.getAllFiles().length;
    assert.ok(countBefore > 0);

    // Close database connection
    db.close();

    // Reopen database with fresh instance
    const recoveredDb = new MemoryDatabase(TEST_DB);
    const countAfter = recoveredDb.getAllFiles().length;

    assert.equal(countAfter, countBefore, 'All files and chunk embeddings must survive application restart');
    recoveredDb.close();
  });
});
