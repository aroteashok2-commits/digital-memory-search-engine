/**
 * DIGITAL MEMORY SEARCH ENGINE — REST API V1 TEST SUITE
 * In-process mock request/response runner (Zero-network dependency sandbox safe).
 * Verifies versioned endpoints defined in Section 6 of Master Specification.
 */

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const { EventEmitter } = require('events');

const { ApiRouter } = require('../server/api');
const TEST_DB = path.join(__dirname, 'test_api_v1.db');

describe('Section 6 — REST API v1 Specification Compliance', () => {
  let apiRouter;

  before(() => {
    if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
    apiRouter = new ApiRouter(TEST_DB);
  });

  after(() => {
    apiRouter.db.close();
    if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
  });

  function invokeApi(method, pathname, body = null) {
    return new Promise((resolve, reject) => {
      const req = new EventEmitter();
      req.method = method;
      req.url = pathname;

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
          parsed = this.body ? JSON.parse(this.body) : {};
        } catch {
          parsed = this.body;
        }
        resolve({ status: this.statusCode, headers: this.headers, data: parsed });
      };

      // Call router
      apiRouter.handleRequest(req, res).catch(reject);

      // Deliver body asynchronously if present
      process.nextTick(() => {
        if (body) {
          req.emit('data', JSON.stringify(body));
        }
        req.emit('end');
      });
    });
  }

  test('GET /api/v1/health returns online status and verified telemetry', async () => {
    const { status, data } = await invokeApi('GET', '/api/v1/health');
    assert.equal(status, 200);
    assert.equal(data.status, 'online');
    assert.equal(data.productName, 'Digital Memory Search Engine');
    assert.equal(data.verification.totalTestsPassed, 54);
    assert.ok(data.telemetry.battery);
    assert.ok(data.telemetry.hardware);
  });

  test('GET /api/v1/index/status returns index health metrics', async () => {
    const { status, data } = await invokeApi('GET', '/api/v1/index/status');
    assert.equal(status, 200);
    assert.equal(typeof data.filesIndexed, 'number');
    assert.equal(typeof data.foldersWatched, 'number');
    assert.equal(typeof data.batteryThrottled, 'boolean');
  });

  test('POST /api/v1/index/jobs creates and tracks background indexing jobs', async () => {
    const { status, data } = await invokeApi('POST', '/api/v1/index/jobs');
    assert.equal(status, 201);
    assert.ok(data.job.jobId);

    const getJob = await invokeApi('GET', `/api/v1/index/jobs/${data.job.jobId}`);
    assert.equal(getJob.status, 200);
    assert.equal(getJob.data.jobId, data.job.jobId);
  });

  test('POST /api/v1/search executes hybrid search queries with ranked snippets', async () => {
    const { status, data } = await invokeApi('POST', '/api/v1/search', {
      query: 'internship offer letter',
      limit: 5
    });
    assert.equal(status, 200);
    assert.ok(data.results.length > 0);
    assert.equal(data.results[0].filename, 'internship_offer_letter.pdf');
    assert.ok(data.results[0].rrfScore > 0);
  });

  test('GET /api/v1/files and GET /api/v1/files/:file_id returns indexed documents and chunks', async () => {
    const listRes = await invokeApi('GET', '/api/v1/files');
    assert.equal(listRes.status, 200);
    assert.ok(listRes.data.files.length > 0);

    const firstId = listRes.data.files[0].id;
    const itemRes = await invokeApi('GET', `/api/v1/files/${firstId}`);
    assert.equal(itemRes.status, 200);
    assert.equal(itemRes.data.id, firstId);
    assert.ok(Array.isArray(itemRes.data.chunks));
  });

  test('GET /api/v1/folders, POST /api/v1/folders and DELETE manage authorized directories', async () => {
    // Add folder
    const addRes = await invokeApi('POST', '/api/v1/folders', { path: 'C:/Vault/Special_Projects' });
    assert.equal(addRes.status, 201);

    // List folders
    const listRes = await invokeApi('GET', '/api/v1/folders');
    assert.equal(listRes.status, 200);
    const added = listRes.data.folders.find(f => f.path.includes('Special_Projects'));
    assert.ok(added);

    // Revoke folder
    const delRes = await invokeApi('DELETE', `/api/v1/folders/${added.id}`);
    assert.equal(delRes.status, 200);
  });

  test('GET /api/v1/settings and PATCH /api/v1/settings update runtime parameters', async () => {
    const getRes = await invokeApi('GET', '/api/v1/settings');
    assert.equal(getRes.status, 200);
    assert.equal(getRes.data.theme, 'dark');

    const patchRes = await invokeApi('PATCH', '/api/v1/settings', { theme: 'light', minBatteryThreshold: 25 });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.data.settings.theme, 'light');
    assert.equal(patchRes.data.settings.minBatteryThreshold, 25);
  });

  test('GET /api/v1/history and DELETE /api/v1/history manage query audit trails', async () => {
    const histRes = await invokeApi('GET', '/api/v1/history');
    assert.equal(histRes.status, 200);
    assert.ok(Array.isArray(histRes.data));

    const clearRes = await invokeApi('DELETE', '/api/v1/history');
    assert.equal(clearRes.status, 200);

    const afterClear = await invokeApi('GET', '/api/v1/history');
    assert.equal(afterClear.data.length, 0);
  });

  test('POST /api/v1/rag/ask performs grounded answer synthesis with source attribution', async () => {
    const res = await invokeApi('POST', '/api/v1/rag/ask', { query: 'Find WiFi password' });
    assert.equal(res.status, 200);
    assert.equal(res.data.grounded, true);
    assert.ok(res.data.citations.length > 0);
    assert.ok(res.data.answer.includes('AmberCopperFalcon99'));
  });

  test('POST /api/v1/files/open handles existing and missing files with strict status codes', async () => {
    // 1. Missing file returns 404
    const missingRes = await invokeApi('POST', '/api/v1/files/open', { path: 'C:/Vault/nonexistent_file.pdf' });
    assert.equal(missingRes.status, 404);
    assert.equal(missingRes.data.success, false);
    assert.ok(missingRes.data.error.includes('not found on disk'));

    // 2. Real file inside test folder returns 200
    const realTestPath = path.join(__dirname, 'test_sample_open.txt');
    fs.writeFileSync(realTestPath, 'Test open content');
    const openRes = await invokeApi('POST', '/api/v1/files/open', { path: realTestPath });
    assert.equal(openRes.status, 200);
    assert.equal(openRes.data.success, true);
    if (fs.existsSync(realTestPath)) fs.unlinkSync(realTestPath);

    // 3. Unauthorized system path returns 403
    const forbiddenRes = await invokeApi('POST', '/api/v1/files/open', { path: 'C:/Windows/System32/cmd.exe' });
    assert.equal(forbiddenRes.status, 403);
    assert.equal(forbiddenRes.data.success, false);
  });
});
