/**
 * DIGITAL MEMORY SEARCH ENGINE — TEST SUITE: PHASE 05
 * Grounded RAG Generation, Anti-Hallucination Guardrails, and Retrieval Benchmark.
 */

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { MemoryDatabase } = require('../server/db');
const { HybridSearchEngine } = require('../server/search');
const { LocalLLMClient } = require('../server/rag/llm');
const { RAGGenerator } = require('../server/rag/generator');
const { RAGBenchmark } = require('../server/rag/benchmark');

const TEST_DB_PATH = path.join(__dirname, 'test_phase5.db');

describe('Phase 05 — Grounded Synthesis & Citations', () => {
  let db;
  let searchEngine;
  let ragGen;

  before(() => {
    if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
    db = new MemoryDatabase(TEST_DB_PATH);
    searchEngine = new HybridSearchEngine(db);
    ragGen = new RAGGenerator(searchEngine);

    // Seed test corpus
    // 1. Internship letter
    db.upsertFile({
      filePath: 'C:/Vault/internship_offer.pdf',
      filename: 'internship_offer.pdf',
      type: 'pdf',
      size: 5120,
      hash: 'h-pdf-1',
      mtime: new Date('2026-04-10T10:00:00Z').toISOString()
    });
    const f1 = db.getFileByPath('C:/Vault/internship_offer.pdf');
    db.insertChunk({
      fileId: f1.id,
      chunkIndex: 0,
      content: 'Offer of Internship: We are pleased to offer you the role of AI Research Intern starting June 1st. The monthly stipend is $4,500 USD.',
      tokenCount: 28,
      metadata: { page: 1 }
    });

    // 2. WiFi credentials screenshot
    db.upsertFile({
      filePath: 'C:/Vault/wifi_creds.png',
      filename: 'wifi_creds.png',
      type: 'png',
      size: 2048,
      hash: 'h-img-1',
      mtime: new Date('2026-04-12T10:00:00Z').toISOString()
    });
    const f2 = db.getFileByPath('C:/Vault/wifi_creds.png');
    db.insertChunk({
      fileId: f2.id,
      chunkIndex: 0,
      content: 'Network Details: SSID: Guest_Lounge_5G Password: AmberCopperFalcon99 Gateway: 192.168.1.1',
      tokenCount: 16,
      metadata: { ssid: 'Guest_Lounge_5G' }
    });

    // 3. WhatsApp chat
    db.upsertFile({
      filePath: 'C:/Vault/whatsapp_rahul.txt',
      filename: 'whatsapp_rahul.txt',
      type: 'whatsapp',
      size: 1024,
      hash: 'h-chat-1',
      mtime: new Date('2026-04-15T10:00:00Z').toISOString()
    });
    const f3 = db.getFileByPath('C:/Vault/whatsapp_rahul.txt');
    db.insertChunk({
      fileId: f3.id,
      chunkIndex: 0,
      content: '[15/04/2026, 14:30] Rahul: Hey, let us meet tomorrow at 11 AM at Blue Tokai to review the product architecture roadmap.',
      tokenCount: 22,
      metadata: { sender: 'Rahul' }
    });
  });

  after(() => {
    db.close();
    if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
  });

  test('LocalLLMClient provides deterministic extractive synthesis offline', async () => {
    const client = new LocalLLMClient();
    const passages = [
      {
        content: 'The monthly stipend is $4,500 USD for the internship role.',
        score: 1.2
      }
    ];

    const res = await client.complete('stipend internship', passages);
    assert.ok(res.text.includes('$4,500 USD'));
    assert.ok(res.text.includes('[1]'));
  });

  test('RAGGenerator synthesizes grounded answer with clickable citations', async () => {
    const result = await ragGen.answer('What is the stipend for the internship?');
    assert.equal(result.grounded, true);
    assert.ok(result.citations.length > 0, 'Answer must cite at least one source');
    assert.equal(result.citations[0].filename, 'internship_offer.pdf');
    assert.ok(result.confidence > 0.4);
    assert.ok(result.answer.includes('[1]'));
  });

  test('WiFi password query retrieves OCR credentials accurately', async () => {
    const result = await ragGen.answer('Find WiFi password');
    assert.equal(result.grounded, true);
    assert.ok(result.citations.some(c => c.filename === 'wifi_creds.png'));
    assert.ok(result.answer.includes('AmberCopperFalcon99'));
  });

  test('Anti-hallucination guardrail strictly refuses ungrounded / out-of-domain query', async () => {
    const result = await ragGen.answer('Explain quantum interstellar warp drive coordinates');
    assert.equal(result.grounded, true);
    assert.equal(result.confidence, 0);
    assert.equal(result.citations.length, 0);
    assert.match(result.answer, /No matching information found/i);
  });
});

describe('Phase 05 — Precision, Recall & Attribution Evaluation Benchmark', () => {
  let db;
  let searchEngine;
  let ragGen;
  let benchmark;

  before(() => {
    if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
    db = new MemoryDatabase(TEST_DB_PATH);
    searchEngine = new HybridSearchEngine(db);
    ragGen = new RAGGenerator(searchEngine);
    benchmark = new RAGBenchmark(searchEngine, ragGen);

    // Setup benchmark corpus
    db.upsertFile({
      filePath: 'C:/Vault/doc1.txt',
      filename: 'contract.pdf',
      type: 'pdf',
      size: 1000,
      hash: 'h1',
      mtime: new Date().toISOString()
    });
    const f1 = db.getFileByPath('C:/Vault/doc1.txt');
    db.insertChunk({
      fileId: f1.id,
      chunkIndex: 0,
      content: 'Contract agreement clause 4 regarding non-disclosure and intellectual property assignment.',
      tokenCount: 15
    });

    db.upsertFile({
      filePath: 'C:/Vault/doc2.txt',
      filename: 'flight_ticket.pdf',
      type: 'pdf',
      size: 1000,
      hash: 'h2',
      mtime: new Date().toISOString()
    });
    const f2 = db.getFileByPath('C:/Vault/doc2.txt');
    db.insertChunk({
      fileId: f2.id,
      chunkIndex: 0,
      content: 'Flight booking confirmation: Indigo 6E-204 from Delhi to Bangalore departing 08:30 AM.',
      tokenCount: 15
    });
  });

  after(() => {
    db.close();
    if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
  });

  test('RAGBenchmark calculates metric formulas accurately', () => {
    const retrieved = ['docA.pdf', 'docB.pdf', 'docC.pdf'];
    const relevant = ['docB.pdf'];

    const p1 = RAGBenchmark.precisionAtK(retrieved, relevant, 1);
    const p3 = RAGBenchmark.precisionAtK(retrieved, relevant, 3);
    const r3 = RAGBenchmark.recallAtK(retrieved, relevant, 3);
    const rr = RAGBenchmark.reciprocalRank(retrieved, relevant);

    assert.equal(p1, 0); // docA is not in relevant
    assert.equal(p3, 1 / 3);
    assert.equal(r3, 1); // docB was retrieved in top 3
    assert.equal(rr, 0.5); // docB is at index 1 -> 1 / (1 + 1) = 0.5
  });

  test('Full benchmark evaluation achieves high MRR and 100% anti-hallucination rate', async () => {
    const goldenDataset = [
      {
        query: 'flight booking confirmation Delhi to Bangalore',
        relevantFiles: ['flight_ticket.pdf'],
        isUngrounded: false
      },
      {
        query: 'contract agreement intellectual property clause',
        relevantFiles: ['contract.pdf'],
        isUngrounded: false
      },
      {
        query: 'intergalactic asteroid mining laser schematics',
        relevantFiles: [],
        isUngrounded: true
      }
    ];

    const report = await benchmark.runEvaluation(goldenDataset);
    assert.equal(report.testsEvaluated, 3);
    assert.ok(report.metrics.mrr >= 0.8, `MRR ${report.metrics.mrr} should be >= 0.8`);
    assert.equal(report.metrics.antiHallucinationRate, 1.0, 'Must refuse 100% of ungrounded queries');
    assert.equal(report.metrics.attributionAccuracy, 1.0, 'Attributions must point to valid files');
  });
});

