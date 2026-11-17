/**
 * DIGITAL MEMORY SEARCH ENGINE — TEST SUITE: PHASE 04
 * Encrypted Peer-to-Peer Synchronization, Ed25519 Identity, ChaCha20-Poly1305, SAS & Revocation.
 */

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { MemoryDatabase } = require('../server/db');
const { DeviceIdentity } = require('../server/p2p/identity');
const { P2PCryptoSession } = require('../server/p2p/crypto');
const { SyncManager } = require('../server/p2p/sync');

const TEST_DB_PATH = path.join(__dirname, 'test_phase4.db');

describe('Phase 04 — Cryptographic Identity & Out-of-Band SAS Verification', () => {
  let devA;
  let devB;

  before(() => {
    devA = new DeviceIdentity({ deviceName: 'MacBook Pro' });
    devB = new DeviceIdentity({ deviceName: 'Pixel 8' });
  });

  test('Ed25519 device identities generate unique valid 16-hex IDs', () => {
    assert.match(devA.getDeviceId(), /^[a-f0-9]{16}$/);
    assert.match(devB.getDeviceId(), /^[a-f0-9]{16}$/);
    assert.notEqual(devA.getDeviceId(), devB.getDeviceId());
  });

  test('Signatures are verified by peer and reject tampered content', () => {
    const payload = { action: 'SYNC_REQUEST', nonce: 'abc-123' };
    const sig = devA.signPayload(payload);

    // Valid verification
    const ok = DeviceIdentity.verifyPayload(payload, sig, devA.getPublicKeyPem());
    assert.equal(ok, true);

    // Tampered verification
    const tampered = { action: 'SYNC_REQUEST', nonce: 'abc-999' };
    const bad = DeviceIdentity.verifyPayload(tampered, sig, devA.getPublicKeyPem());
    assert.equal(bad, false);
  });

  test('Short Authentication String (SAS) produces identical 6-digit codes regardless of order', () => {
    const sas1 = DeviceIdentity.generateSAS(devA.getPublicKeyPem(), devB.getPublicKeyPem());
    const sas2 = DeviceIdentity.generateSAS(devB.getPublicKeyPem(), devA.getPublicKeyPem());

    assert.match(sas1, /^\d{3}-\d{3}$/);
    assert.equal(sas1, sas2, 'SAS code must be commutative and match on both screens');
  });

  test('Pairing invitation contains valid signature, expiry, and matches device ID', () => {
    const invite = devA.createPairingInvite(3000, 120);
    assert.equal(invite.action, 'DMSE_P2P_PAIR');
    assert.equal(invite.deviceId, devA.getDeviceId());

    const result = DeviceIdentity.verifyPairingInvite(invite);
    assert.equal(result.valid, true);

    // Expired invite rejection
    const expiredInvite = { ...invite, expiresAt: new Date(Date.now() - 1000).toISOString() };
    const expiredRes = DeviceIdentity.verifyPairingInvite(expiredInvite);
    assert.equal(expiredRes.valid, false);
    assert.match(expiredRes.error, /expired/i);
  });
});

describe('Phase 04 — Authenticated Ciphers & Tamper Resistance', () => {
  test('X25519 key exchange + ChaCha20-Poly1305 encrypts and decrypts payloads', () => {
    const alice = P2PCryptoSession.generateEphemeral();
    const bob = P2PCryptoSession.generateEphemeral();

    const keyAlice = P2PCryptoSession.deriveKeyFromEphemeral(alice.privateKey, bob.publicKeyPem);
    const keyBob = P2PCryptoSession.deriveKeyFromEphemeral(bob.privateKey, alice.publicKeyPem);

    assert.equal(keyAlice.toString('hex'), keyBob.toString('hex'), 'Shared keys must be identical');

    const secretData = { chunks: [{ id: 1, text: 'Sensitive WiFi credentials' }] };
    const encrypted = P2PCryptoSession.encrypt(secretData, keyAlice);

    assert.ok(encrypted.ciphertext);
    assert.ok(encrypted.tag);
    assert.equal(encrypted.iv.length, 24); // 12 bytes hex = 24 chars

    const decrypted = P2PCryptoSession.decrypt(encrypted, keyBob);
    assert.deepEqual(decrypted, secretData);
  });

  test('Tampered ciphertext or altered authentication tag immediately throws', () => {
    const alice = P2PCryptoSession.generateEphemeral();
    const bob = P2PCryptoSession.generateEphemeral();
    const key = P2PCryptoSession.deriveKeyFromEphemeral(alice.privateKey, bob.publicKeyPem);

    const encrypted = P2PCryptoSession.encrypt({ data: 'Confidential' }, key);

    // Alter one byte of ciphertext
    const tamperedCipher = encrypted.ciphertext.slice(0, -2) + (encrypted.ciphertext.slice(-2) === 'aa' ? 'bb' : 'aa');
    const badPacket = { ...encrypted, ciphertext: tamperedCipher };

    assert.throws(() => {
      P2PCryptoSession.decrypt(badPacket, key);
    }, /unable to authenticate data|Unsupported state/i);
  });
});

describe('Phase 04 — CRDT / Vector Sync, Selective Sync, and Device Revocation', () => {
  let db;
  let syncMgr;
  let devLocal;
  let devRemote;

  before(() => {
    if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
    db = new MemoryDatabase(TEST_DB_PATH);
    devLocal = new DeviceIdentity({ deviceName: 'Host Server' });
    devRemote = new DeviceIdentity({ deviceName: 'Phone Client' });
    syncMgr = new SyncManager(db, devLocal);

    // Insert dummy files into db
    db.upsertFile({
      filePath: 'C:/Vault/notes.txt',
      filename: 'notes.txt',
      type: 'txt',
      size: 1024,
      hash: 'h-111',
      mtime: new Date('2026-05-01T10:00:00Z').toISOString()
    });

    const file = db.getFileByPath('C:/Vault/notes.txt');
    db.insertChunk({
      fileId: file.id,
      chunkIndex: 0,
      content: 'Standard project notes',
      tokenCount: 4,
      metadata: { tag: 'work' },
      embedding: [0.1, 0.2, 0.3]
    });

    // Insert a confidential file (should be excluded by selective sync)
    db.upsertFile({
      filePath: 'C:/Vault/confidential_keys.txt',
      filename: 'confidential_keys.txt',
      type: 'txt',
      size: 2048,
      hash: 'h-222',
      mtime: new Date('2026-05-01T11:00:00Z').toISOString()
    });

    const confFile = db.getFileByPath('C:/Vault/confidential_keys.txt');
    db.insertChunk({
      fileId: confFile.id,
      chunkIndex: 0,
      content: 'Private API secret keys',
      tokenCount: 4,
      metadata: { tag: 'confidential' },
      embedding: [0.9, 0.9, 0.9]
    });
  });

  after(() => {
    db.close();
    if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
  });

  test('Pairing peer device with SAS code succeeds and records in database', () => {
    const invite = devRemote.createPairingInvite(4000);
    const sas = DeviceIdentity.generateSAS(devLocal.getPublicKeyPem(), devRemote.getPublicKeyPem());

    const paired = syncMgr.pairPeer(invite, sas);
    assert.equal(paired.device_id, devRemote.getDeviceId());
    assert.equal(paired.revoked, 0);
    assert.equal(syncMgr.isPeerAllowed(devRemote.getDeviceId()), true);
  });

  test('Selective sync delta excludes confidential items and returns authorized chunks', () => {
    const delta = syncMgr.generateSyncDelta(devRemote.getDeviceId());
    assert.equal(delta.version, '1.0');
    assert.equal(delta.itemCount, 1, 'Confidential file should be excluded by selective sync policy');
    assert.equal(delta.items[0].filename, 'notes.txt');
  });

  test('LWW Conflict resolution merges incoming delta accurately', () => {
    const remoteDelta = {
      items: [
        {
          filePath: 'C:/Vault/notes.txt',
          mtime: new Date('2026-05-02T10:00:00Z').toISOString(), // Newer than local
          content: 'Updated project notes from mobile'
        },
        {
          filePath: 'C:/Vault/old_note.txt',
          mtime: new Date('2026-04-01T10:00:00Z').toISOString(),
          content: 'Brand new incoming file'
        }
      ]
    };

    const res = syncMgr.applySyncDelta(devRemote.getDeviceId(), remoteDelta);
    assert.equal(res.success, true);
    assert.equal(res.mergedCount, 2);
    assert.equal(res.conflictResolvedCount, 1);
  });

  test('Device revocation immediately blocks device from sync generation and merging', () => {
    const revoked = syncMgr.revokePeer(devRemote.getDeviceId());
    assert.equal(revoked, true);
    assert.equal(syncMgr.isPeerAllowed(devRemote.getDeviceId()), false);

    // Delta generation blocked
    assert.throws(() => {
      syncMgr.generateSyncDelta(devRemote.getDeviceId());
    }, /Unauthorized or revoked/i);

    // Applying delta blocked
    assert.throws(() => {
      syncMgr.applySyncDelta(devRemote.getDeviceId(), { items: [] });
    }, /revoked or unauthorized/i);
  });
});
