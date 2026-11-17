/**
 * DIGITAL MEMORY SEARCH ENGINE — PHASE 04 UNIVERSAL USER DATA NODE TEST SUITE
 * Validates Knowledge Graph schema, multi-source discovery, 13-category extraction pipeline,
 * fact provenance history, UserMemoryIntelligence QA, and Phase 4 REST API endpoints.
 */

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');

const { MemoryDatabase } = require('../server/db');
const { MultiSourceDiscovery } = require('../server/discovery');
const { UniversalExtractionPipeline } = require('../server/extraction/pipeline');
const { UserMemoryIntelligence } = require('../server/graph/intelligence');
const { ApiRouter } = require('../server/api');

describe('Phase 04 — Universal User Data Node & Knowledge Graph Suite', () => {
  let db;
  let discovery;
  let pipeline;
  let intelligence;
  let apiRouter;
  const TEST_DB_PATH = path.join(__dirname, 'test_user_node.db');

  before(async () => {
    try {
      if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
    } catch (e) {}
    db = new MemoryDatabase(TEST_DB_PATH);
    discovery = new MultiSourceDiscovery(db);
    pipeline = new UniversalExtractionPipeline(db);
    intelligence = new UserMemoryIntelligence(db);
    apiRouter = new ApiRouter(TEST_DB_PATH, { isTest: true });
    apiRouter.db = db;
    apiRouter.multiSourceDiscovery = discovery;
    apiRouter.memoryIntelligence = intelligence;
  });

  after(() => {
    if (apiRouter) {
      try { apiRouter.close(); } catch (e) {}
    }
    if (db) {
      try { db.close(); } catch (e) {}
    }
    try {
      if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
    } catch (e) {}
  });

  function invokeApi(method, pathname, body = null) {
    return new Promise((resolve, reject) => {
      const req = new EventEmitter();
      req.method = method;
      req.url = pathname;
      req.headers = {};

      const res = new EventEmitter();
      res.statusCode = 200;
      res.headers = {};
      res.body = '';

      res.setHeader = function (k, v) { this.headers[k.toLowerCase()] = v; };
      res.writeHead = function (code, headers = {}) {
        this.statusCode = code;
        for (const [k, v] of Object.entries(headers)) {
          this.headers[k.toLowerCase()] = v;
        }
      };
      res.end = function (data) {
        if (data) this.body += data;
        let parsed = null;
        try {
          parsed = JSON.parse(this.body);
        } catch (e) {
          parsed = this.body;
        }
        resolve({
          status: this.statusCode,
          headers: this.headers,
          data: parsed
        });
      };

      apiRouter.handleRequest(req, res);

      if (body) {
        process.nextTick(() => {
          req.emit('data', typeof body === 'string' ? body : JSON.stringify(body));
          req.emit('end');
        });
      } else {
        process.nextTick(() => {
          req.emit('end');
        });
      }
    });
  }

  // -------------------------------------------------------------------------
  // 1. Root User Node & Schema
  // -------------------------------------------------------------------------
  test('1. Root User Node: Initializes default user with root metadata', () => {
    const user = db.getOrCreateDefaultUser();
    assert.ok(user && user.id, 'User record must exist');
    assert.ok(user.privacy_mode === 'local_only' || user.privacy_mode === 'air_gapped_local', 'Privacy mode must be local-first');

    const node = db.db.prepare('SELECT * FROM user_nodes WHERE user_id = ?').get(user.id);
    assert.ok(node, 'user_nodes table must have root node record');
    assert.strictEqual(node.root_node_type, 'PRIMARY_USER_ROOT');
  });

  // -------------------------------------------------------------------------
  // 2. Entities & Directed Relationships
  // -------------------------------------------------------------------------
  test('2. Knowledge Graph: Upserts entities and directed relationships', () => {
    const user = db.getOrCreateDefaultUser();
    const rahul = db.upsertEntity({
      userId: user.id,
      entityId: 'person-rahul',
      entityType: 'PERSON',
      displayName: 'Rahul Sharma',
      canonicalName: 'rahul sharma',
      metadata: { relationship: 'colleague', contact: '+91 98765 43210' }
    });
    assert.ok(rahul && rahul.id, 'Entity should be upserted');

    const rel = db.upsertRelationship({
      userId: user.id,
      fromEntityId: 'user-self',
      toEntityId: 'person-rahul',
      relationType: 'COLLEAGUE_OF',
      confidenceScore: 0.98,
      sourceContext: 'Project collaboration in Room B-204'
    });
    assert.ok(rel && rel.id, 'Relationship should be upserted');

    const entities = db.getEntities(user.id);
    assert.ok(entities.length >= 1, 'Should retrieve entities');
  });

  // -------------------------------------------------------------------------
  // 3. Multi-Source Discovery
  // -------------------------------------------------------------------------
  test('3. Multi-Source Discovery: Discovers filesystem, bookmarks, and hardware telemetry', () => {
    const user = db.getOrCreateDefaultUser();
    const results = discovery.discoverAllSources(user.id);
    assert.ok(Array.isArray(results.windowsFolders), 'Should scan Windows folders');
    assert.ok(Array.isArray(results.hardwareTelemetry), 'Should discover hardware telemetry');

    const sources = db.getDataSources(user.id);
    assert.ok(sources.length >= 2, 'Should register multiple authorized sources');
  });

  // -------------------------------------------------------------------------
  // 4. Universal Extraction Pipeline (All Major Categories)
  // -------------------------------------------------------------------------
  test('4. Universal Extraction: Extracts personal identity, birthday, career, bills, travel, and Wi-Fi', () => {
    const user = db.getOrCreateDefaultUser();

    // Document 1: Career & Offer Letter
    const careerText = `
      Acme Labs Inc.
      Offer of Employment: Software Engineering Intern
      Start Date: January 5, 2026.
      Monthly Stipend: $4,500 / month.
      Contact: recruiter@acmelabs.io
    `;
    const careerFacts = pipeline.processContent({
      userId: user.id,
      content: careerText,
      filename: 'Internship_Offer_Letter_Acme.pdf',
      fileType: 'pdf'
    });
    assert.ok(careerFacts.some(f => f.category === 'CAREER'), 'Must extract career facts');
    assert.ok(careerFacts.some(f => f.category === 'IDENTITY'), 'Must extract identity email');

    // Document 2: WhatsApp Chat with Rahul (Person & Birthday)
    const chatText = `
      Rahul's birthday is on November 15!
      Meeting moved to Thursday 4 pm in room B-204.
    `;
    const chatFacts = pipeline.processContent({
      userId: user.id,
      content: chatText,
      filename: 'Chat_with_Rahul.txt',
      fileType: 'chat'
    });
    assert.ok(chatFacts.some(f => f.category === 'PEOPLE' || f.category === 'CALENDAR'), 'Must extract birthday/calendar facts');

    // Document 3: Utility Statement (Financial)
    const billText = `
      Maharashtra State Electricity Distribution Co. Ltd.
      Consumer No: 02158941029
      Electricity Bill Amount Due: ₹1,840
      Payment Due Date: October 12, 2026
    `;
    const billFacts = pipeline.processContent({
      userId: user.id,
      content: billText,
      filename: 'Electricity_Bill_Statement.pdf',
      fileType: 'pdf'
    });
    assert.ok(billFacts.some(f => f.category === 'FINANCIAL'), 'Must extract electricity bill facts');

    // Document 4: Travel Ticket
    const travelText = `
      IRCTC Electronic Reservation Slip
      train tickets to Pune for Diwali. PNR: 8421948210
      Leave on the 6th morning from platform 3
    `;
    const travelFacts = pipeline.processContent({
      userId: user.id,
      content: travelText,
      filename: 'IRCTC_Train_Ticket_Diwali.pdf',
      fileType: 'pdf'
    });
    assert.ok(travelFacts.some(f => f.category === 'TRAVEL'), 'Must extract travel facts');

    // Document 5: OCR Wi-Fi Screenshot
    const wifiText = `
      Router Setup Portal
      Wi-Fi Network: Home_5G
      Password: AmberCopperFalcon99
      Security: WPA3-Personal
    `;
    const wifiFacts = pipeline.processContent({
      userId: user.id,
      content: wifiText,
      filename: 'Screenshot_2026-10-21.png',
      fileType: 'image'
    });
    assert.ok(wifiFacts.some(f => f.category === 'PHOTOS_OCR'), 'Must extract Wi-Fi credentials OCR');
  });

  // -------------------------------------------------------------------------
  // 5. Fact History & Provenance Tracking
  // -------------------------------------------------------------------------
  test('5. Fact Provenance: Records audit history on fact corrections', () => {
    const user = db.getOrCreateDefaultUser();
    const fact = db.upsertFact({
      userId: user.id,
      entityId: 'user-self',
      category: 'IDENTITY',
      attribute: 'date_of_birth',
      value: '1999-04-12',
      normalizedValue: '1999-04-12',
      confidenceScore: 0.95
    });

    const updated = db.updateFact(fact.id, user.id, {
      value: '2000-04-12',
      normalizedValue: '2000-04-12',
      verificationStatus: 'user_verified'
    }, 'User explicit correction');

    assert.strictEqual(updated.value, '2000-04-12');
    assert.strictEqual(updated.verification_status, 'user_verified');

    const history = db.getFactHistory(fact.id, user.id);
    assert.ok(history.length >= 1, 'History must record previous value');
    assert.strictEqual(history[0].previous_value, '1999-04-12');
    assert.strictEqual(history[0].new_value, '2000-04-12');
  });

  // -------------------------------------------------------------------------
  // 6. Direct Knowledge Graph QA Intelligence Queries
  // -------------------------------------------------------------------------
  test('6. User Memory Intelligence: Answers specific questions with verified facts', async () => {
    // A. Rahul's birthday
    const bdayRes = await intelligence.answerGraphQuery("When is Rahul's birthday?");
    assert.ok(bdayRes && bdayRes.isKnowledgeGraphAnswer, 'Must resolve birthday via graph');
    assert.ok(bdayRes.answer.includes('Rahul') && bdayRes.answer.includes('November 15'), 'Must contain birthday date');

    // B. Electricity bill
    const billRes = await intelligence.answerGraphQuery("How much was my electricity bill?");
    assert.ok(billRes && billRes.isKnowledgeGraphAnswer, 'Must resolve bill via graph');
    assert.ok(billRes.answer.includes('1,840'), 'Must contain bill amount');

    // C. Internship
    const internRes = await intelligence.answerGraphQuery("Find my internship certificate");
    assert.ok(internRes && internRes.isKnowledgeGraphAnswer, 'Must resolve internship via graph');
    assert.ok(internRes.answer.includes('Acme Labs') && internRes.answer.includes('Intern'), 'Must cite internship offer');

    // D. Wi-Fi screenshot
    const wifiRes = await intelligence.answerGraphQuery("Show me the screenshot where I saved my Wi-Fi information");
    assert.ok(wifiRes && wifiRes.isKnowledgeGraphAnswer, 'Must resolve Wi-Fi via graph');
    assert.ok(wifiRes.answer.includes('Home_5G') && wifiRes.answer.includes('AmberCopperFalcon99'), 'Must surface Wi-Fi details');

    // E. Laptop specifications
    const specRes = await intelligence.answerGraphQuery("What are my laptop specifications?");
    assert.ok(specRes && specRes.isKnowledgeGraphAnswer, 'Must resolve hardware telemetry');
    assert.ok(specRes.keyFacts.some(k => k.label === 'RAM' || k.label === 'CPU'), 'Must include hardware facts');

    // F. Train ticket
    const ticketRes = await intelligence.answerGraphQuery("Find the train ticket I downloaded last month");
    assert.ok(ticketRes && ticketRes.isKnowledgeGraphAnswer, 'Must resolve travel ticket');
    assert.ok(ticketRes.answer.includes('Pune') || ticketRes.answer.includes('8421948210'), 'Must cite train destination or PNR');
  });

  // -------------------------------------------------------------------------
  // 7. REST API v1 Phase 4 Endpoints
  // -------------------------------------------------------------------------
  test('7. REST API: GET /api/v1/user/node returns complete graph tree', async () => {
    const res = await invokeApi('GET', '/api/v1/user/node');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.status, 'success');
    assert.ok(res.data.summary.totalFacts > 0, 'Total facts must be positive');
    assert.ok(res.data.categories, 'Categories must be populated');
  });

  test('8. REST API: GET /api/v1/user/facts filters by category', async () => {
    const res = await invokeApi('GET', '/api/v1/user/facts?category=CAREER');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.status, 'success');
    assert.ok(res.data.facts.every(f => f.category === 'CAREER'), 'All returned facts must be in CAREER category');
  });

  test('9. REST API: POST /api/v1/user/facts adds custom fact with audit logging', async () => {
    const res = await invokeApi('POST', '/api/v1/user/facts', {
      category: 'ACTIVITIES',
      attribute: 'gym_goal',
      value: 'Daily 140g protein target and 5km morning run',
      privacyClassification: 'personal'
    });
    assert.strictEqual(res.status, 201);
    assert.ok(res.data.fact && res.data.fact.id);

    // Verify audit log
    const auditRes = await invokeApi('GET', '/api/v1/user/audit');
    assert.ok(auditRes.data.logs.some(l => l.action === 'CREATE_FACT'), 'Audit log must record fact creation');
  });

  test('10. REST API: GET /api/v1/user/export returns air-gapped JSON Knowledge Graph', async () => {
    const res = await invokeApi('GET', '/api/v1/user/export');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.version, '1.0.0');
    assert.ok(res.data.knowledgeGraph, 'Export must include knowledge graph');
  });
});
