const assert = require('assert');
const path = require('path');
const fs = require('fs');
const http = require('http');
const { ApiRouter } = require('./server/api');
const { SystemSpecsManager } = require('./server/system-specs');

async function runAcceptanceTests() {
  console.log('====================================================');
  console.log('DIGITAL MEMORY SEARCH ENGINE — MASTER ACCEPTANCE RUN');
  console.log('====================================================');

  const api = new ApiRouter();

  // Helper for API dispatch
  function callApi(method, urlPath, body = null) {
    return new Promise((resolve) => {
      const { EventEmitter } = require('events');
      const req = new EventEmitter();
      req.method = method;
      req.url = urlPath;
      const res = new EventEmitter();
      res.writeHead = function (code, headers) { this.statusCode = code; this.headers = headers; };
      res.end = function (data) {
        resolve({
          status: this.statusCode,
          headers: this.headers,
          data: data ? JSON.parse(data) : null
        });
      };
      api.handleRequest(req, res);
      process.nextTick(() => {
        if (body) req.emit('data', JSON.stringify(body));
        req.emit('end');
      });
    });
  }

  // TEST A: Open real test file
  console.log('\n[TEST A] Open verified test document...');
  const testDoc = path.resolve(__dirname, 'data', 'DMSE-Test-Document.txt');
  fs.writeFileSync(testDoc, 'Verified DMSE Grounded Document');
  const resA = await callApi('POST', '/api/v1/files/open', { path: testDoc });
  assert.strictEqual(resA.status, 200);
  assert.strictEqual(resA.data.success, true);
  console.log('  -> PASS: File launch accepted for real document.');

  // TEST B: Open hardware settings via citation
  console.log('\n[TEST B] Open Hardware Settings via citation...');
  const resB = await callApi('POST', '/api/v1/files/open', { path: 'Hardware API / Windows Registry' });
  assert.strictEqual(resB.status, 200);
  assert.strictEqual(resB.data.success, true);
  assert.strictEqual(resB.data.sourceType, 'hardware');
  console.log('  -> PASS: Hardware registry citation successfully opened.');

  // TEST C: Missing file test
  console.log('\n[TEST C] Missing file test...');
  const missingPath = path.join(path.resolve(__dirname, 'data'), 'non_existent_file_12345.pdf');
  const resC = await callApi('POST', '/api/v1/files/open', { path: missingPath });
  console.log('resC status:', resC.status, 'data:', resC.data);
  assert.strictEqual(resC.status, 404);
  assert.strictEqual(resC.data.success, false);
  assert.ok(resC.data.error.includes('Original file is unavailable. It may have been moved or deleted.'));
  console.log('  -> PASS: Missing file returned 404 with exact expected error message.');

  // TEST D: Wi-Fi password privacy query
  console.log('\n[TEST D] Wi-Fi password query privacy protection...');
  const resD = await callApi('POST', '/api/v1/search', { query: 'Find my Wi-Fi password' });
  assert.strictEqual(resD.status, 200);
  assert.strictEqual(resD.data.isCredentialProtected, true);
  assert.strictEqual(resD.data.totalHits, 0);
  assert.strictEqual(resD.data.results.length, 0);
  assert.ok(resD.data.answer.includes("For your privacy, passwords and credentials are excluded from the Digital Memory Search Engine's index. No password can be verified through the indexed data."));
  console.log('  -> PASS: Zero credentials exposed, zero screenshots returned, strict privacy guard confirmed.');

  // TEST E: PC Specs query
  console.log('\n[TEST E] PC specs telemetry query...');
  const resE = await callApi('POST', '/api/v1/search', { query: 'Tell me my PC specs' });
  assert.strictEqual(resE.status, 200);
  assert.strictEqual(resE.data.category, 'COMPUTER_INFO');
  assert.ok(resE.data.answer.includes('ASUSTeK') || resE.data.answer.includes('ASUS'));
  assert.ok(resE.data.answer.includes('Ryzen 7 7435HS'));
  assert.ok(resE.data.visualEvidence && resE.data.visualEvidence.details.length === 6);
  console.log('  -> PASS: Authentic hardware telemetry dashboard returned with 6 cards.');

  // TEST F: Camera hardware query
  console.log('\n[TEST F] Camera detection API...');
  const resF = await callApi('GET', '/api/v1/system/camera');
  assert.strictEqual(resF.status, 200);
  assert.strictEqual(resF.data.available, true);
  assert.ok(resF.data.devices.some(d => d.name.includes('USB2.0 HD UVC WebCam') && d.isHealthy));
  assert.ok(resF.data.devices.some(d => d.name.includes('Wonder Camera') && !d.isHealthy));
  console.log('  -> PASS: Real Windows camera hardware detected (Healthy webcam + Degraded virtual camera distinguished).');

  // TEST G: PDF text syntax cleanup
  console.log('\n[TEST G] PDF text extraction syntax cleaning...');
  const { cleanPdfSyntax } = require('./server/parsers/pdf');
  const dirty = 'BT /F1 12 Tf 1 0 0 1 50 700 Tm (Student Name: Alex Doe) Tj ET /Filter /FlateDecode 14 0 R 15 0 obj endobj';
  const cleaned = cleanPdfSyntax(dirty);
  assert.ok(!cleaned.includes('/FlateDecode'));
  assert.ok(!cleaned.includes('14 0 R'));
  assert.ok(!cleaned.includes('15 0 obj'));
  assert.ok(cleaned.includes('Student Name: Alex Doe'));
  console.log('  -> PASS: PDF internal dictionary tokens stripped cleanly.');

  // TEST H: Clean production database (No synthetic files)
  console.log('\n[TEST H] Database production integrity...');
  const allDbFiles = api.db.getAllFiles();
  const synthFiles = allDbFiles.filter(f => f.path && (f.path.includes('Vault') || f.path.includes('Personal')));
  assert.strictEqual(synthFiles.length, 0);
  assert.ok(allDbFiles.length >= 700);
  console.log(`  -> PASS: Database contains ${allDbFiles.length} genuine user files and exactly 0 synthetic files.`);

  console.log('\n====================================================');
  console.log('ALL MASTER ACCEPTANCE TESTS PASSED (100%)');
  console.log('====================================================');
  process.exit(0);
}

runAcceptanceTests().catch(err => {
  console.error('Acceptance test failed:', err);
  process.exit(1);
});
