const assert = require('assert');
const path = require('path');
const fs = require('fs');
const { EventEmitter } = require('events');
const { ApiRouter } = require('../server/api');

async function runTests() {
  console.log('🧪 Running Phase 4 & 5 Integration Tests: Auth, Devices, Sync, Indexer...');
  const testDb = path.join(__dirname, 'test_auth_sync.db');
  if (fs.existsSync(testDb)) fs.unlinkSync(testDb);

  const api = new ApiRouter(testDb, { isTest: true });

  function invokeApi(method, pathname, body = null, token = null) {
    return new Promise((resolve, reject) => {
      const req = new EventEmitter();
      req.method = method;
      req.url = pathname;
      req.headers = {};
      if (token) req.headers['authorization'] = `Bearer ${token}`;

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
        resolve({ status: this.statusCode, headers: this.headers, body: parsed });
      };

      api.handleRequest(req, res).catch(reject);

      if (body) {
        req.emit('data', JSON.stringify(body));
      }
      req.emit('end');
    });
  }

  try {
    // 1. Auth: Register
    console.log('1. Testing User Registration...');
    const regRes = await invokeApi('POST', '/api/v1/auth/register', {
      email: 'alex@example.com',
      password: 'SecurePassword123!',
      name: 'Alex Developer'
    });
    assert.strictEqual(regRes.status, 201);
    assert.strictEqual(regRes.body.user.email, 'alex@example.com');
    assert.ok(regRes.body.token);
    const token = regRes.body.token;

    // 2. Auth: Duplicate Register Prevention
    console.log('2. Testing Duplicate Email Registration...');
    const dupRes = await invokeApi('POST', '/api/v1/auth/register', {
      email: 'alex@example.com',
      password: 'AnotherPassword'
    });
    assert.strictEqual(dupRes.status, 409);

    // 3. Auth: Login
    console.log('3. Testing User Login...');
    const loginRes = await invokeApi('POST', '/api/v1/auth/login', {
      email: 'alex@example.com',
      password: 'SecurePassword123!'
    });
    assert.strictEqual(loginRes.status, 200);
    assert.ok(loginRes.body.token);

    // 4. Auth: Profile me
    console.log('4. Testing GET /api/v1/auth/me...');
    const meRes = await invokeApi('GET', '/api/v1/auth/me', null, token);
    assert.strictEqual(meRes.status, 200);
    assert.strictEqual(meRes.body.user.email, 'alex@example.com');

    // 5. Indexing: Start and Stop controls
    console.log('5. Testing Indexing Pause & Resume...');
    const stopRes = await invokeApi('POST', '/api/v1/index/stop');
    assert.strictEqual(stopRes.status, 200);
    assert.strictEqual(stopRes.body.status, 'paused');

    const startRes = await invokeApi('POST', '/api/v1/index/start');
    assert.strictEqual(startRes.status, 200);
    assert.strictEqual(startRes.body.status, 'running');

    // 6. Multi-Device: List and Register
    console.log('6. Testing Device Registration & Listing...');
    const devList1 = await invokeApi('GET', '/api/v1/devices');
    assert.strictEqual(devList1.status, 200);
    assert.ok(devList1.body.devices.length >= 1);

    const regDev = await invokeApi('POST', '/api/v1/devices/register', {
      id: 'pixel-9-pro-test',
      name: 'Pixel 9 Pro Mobile',
      type: 'mobile',
      os: 'Android'
    });
    assert.strictEqual(regDev.status, 201);
    assert.strictEqual(regDev.body.device.name, 'Pixel 9 Pro Mobile');

    // 7. Sync: Privacy Mode Toggling
    console.log('7. Testing Privacy Mode Toggling...');
    const syncStatus1 = await invokeApi('GET', '/api/v1/sync/status');
    assert.strictEqual(syncStatus1.status, 200);
    assert.strictEqual(syncStatus1.body.privacyMode, 'local_only');

    // Trying to sync in local_only must be blocked (air-gapped guarantee)
    const blockedSync = await invokeApi('POST', '/api/v1/sync/start');
    assert.strictEqual(blockedSync.status, 403);

    // Switch to private_sync
    const setSyncMode = await invokeApi('POST', '/api/v1/sync/privacy-mode', { mode: 'private_sync' });
    assert.strictEqual(setSyncMode.status, 200);
    assert.strictEqual(setSyncMode.body.privacyMode, 'private_sync');

    // Push encrypted delta chunks
    const pushRes = await invokeApi('POST', '/api/v1/sync/push', {
      chunks: [
        {
          id: 'chunk-phone-1',
          deviceId: 'pixel-9-pro-test',
          deviceName: 'Pixel 9 Pro Mobile',
          deviceType: 'mobile',
          filePath: '/storage/emulated/0/Documents/flight_itinerary.pdf',
          fileName: 'flight_itinerary.pdf',
          fileType: 'pdf',
          content: 'Flight booking to San Francisco departing 10:00 AM on Flight AI-101 seat 14B.',
          embedding: null,
          metadata: { app: 'Gmail' },
          updatedAt: new Date().toISOString()
        }
      ]
    });
    assert.strictEqual(pushRes.status, 200);
    assert.strictEqual(pushRes.body.receivedChunks, 1);

    // 8. Cross-Device Search Query Merging
    console.log('8. Testing Cross-Device Search Query Merging...');
    const searchRes = await invokeApi('POST', '/api/v1/search', { query: 'flight booking San Francisco' });
    assert.strictEqual(searchRes.status, 200);
    assert.ok(searchRes.body.results.length >= 1);
    const flightResult = searchRes.body.results.find(r => r.fileName === 'flight_itinerary.pdf');
    assert.ok(flightResult, 'Cross-device file must be retrieved in search');
    assert.strictEqual(flightResult.deviceName, 'Pixel 9 Pro Mobile');
    assert.strictEqual(flightResult.isLocal, false);

    // 9. Device Revocation & Purge
    console.log('9. Testing Device Revocation & Purging...');
    const revokeRes = await invokeApi('DELETE', '/api/v1/devices/pixel-9-pro-test');
    assert.strictEqual(revokeRes.status, 200);

    // Verify cross-device search no longer returns purged device files
    const postRevokeSearch = await invokeApi('POST', '/api/v1/search', { query: 'flight booking San Francisco' });
    const revokedHit = postRevokeSearch.body.results.find(r => r.fileName === 'flight_itinerary.pdf');
    assert.strictEqual(revokedHit, undefined, 'Revoked device records must be completely purged');

    // 10. Auth: Logout
    console.log('10. Testing User Logout...');
    const logoutRes = await invokeApi('POST', '/api/v1/auth/logout', null, token);
    assert.strictEqual(logoutRes.status, 200);

    const postLogoutMe = await invokeApi('GET', '/api/v1/auth/me', null, token);
    assert.strictEqual(postLogoutMe.status, 401);

    console.log('\n🎉 ALL 10 AUTH, DEVICE, SYNC & CROSS-DEVICE SEARCH TESTS PASSED (100%)!');
  } finally {
    api.close();
    try {
      if (fs.existsSync(testDb)) fs.unlinkSync(testDb);
    } catch {}
  }
}

runTests().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
