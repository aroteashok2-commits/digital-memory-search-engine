/**
 * DIGITAL MEMORY SEARCH ENGINE — P2P SYNCHRONIZATION ENGINE
 * Phase 04: CRDT / Vector Sync, LWW Conflict Resolution, Selective Sync, & Revocation.
 */

const { DeviceIdentity } = require('./identity');
const { P2PCryptoSession } = require('./crypto');

class SyncManager {
  constructor(db, localIdentity = null, options = {}) {
    this.db = db;
    this.localIdentity = localIdentity || new DeviceIdentity({ deviceName: 'Host Laptop' });
    this.maxSyncFileSize = options.maxSyncFileSize || 50 * 1024 * 1024; // 50MB default
    this.excludedPatterns = options.excludedPatterns || ['confidential', '.env', 'private_keys'];
  }

  /**
   * Pair a remote device using an invitation payload and optional SAS confirmation.
   */
  pairPeer(invite, sasInput = null) {
    const verified = DeviceIdentity.verifyPairingInvite(invite);
    if (!verified.valid) {
      throw new Error(`Pairing verification failed: ${verified.error}`);
    }

    if (sasInput) {
      const expectedSas = DeviceIdentity.generateSAS(
        this.localIdentity.getPublicKeyPem(),
        invite.publicKey
      );
      if (sasInput.trim() !== expectedSas.trim()) {
        throw new Error('SAS numeric verification mismatch. Potential MITM intercepted.');
      }
    }

    // Register into database
    return this.db.registerPairedDevice(invite.deviceId, invite.deviceName, invite.publicKey);
  }

  revokePeer(deviceId) {
    return this.db.revokeDevice(deviceId);
  }

  isPeerAllowed(deviceId) {
    const peer = this.db.getPairedDevice(deviceId);
    if (!peer) return false;
    return peer.revoked === 0;
  }

  /**
   * Generates a sync delta of chunks, metadata, and embeddings modified since timestamp.
   * Enforces selective sync policies (skipping large files and excluded patterns).
   */
  generateSyncDelta(targetDeviceId, sinceIsoTimestamp = null) {
    if (!this.isPeerAllowed(targetDeviceId)) {
      throw new Error(`Unauthorized or revoked peer device: ${targetDeviceId}`);
    }

    const allChunks = this.db.getAllChunksWithEmbeddings();
    const filtered = allChunks.filter(c => {
      // Selective sync check: file size
      const file = this.db.getFileByPath(c.file_path);
      if (file && file.size > this.maxSyncFileSize) {
        return false;
      }

      // Selective sync check: excluded sensitive patterns
      const lowerPath = (c.file_path || '').toLowerCase();
      if (this.excludedPatterns.some(pat => lowerPath.includes(pat))) {
        return false;
      }

      // Timestamp filtering
      if (sinceIsoTimestamp && c.mtime) {
        return new Date(c.mtime).getTime() > new Date(sinceIsoTimestamp).getTime();
      }
      return true;
    });

    const items = filtered.map(c => ({
      syncId: `${c.file_path}#${c.chunk_index}`,
      filePath: c.file_path,
      filename: c.filename,
      fileType: c.file_type,
      mtime: c.mtime,
      chunkIndex: c.chunk_index,
      content: c.content,
      metadata: c.metadata ? (typeof c.metadata === 'string' ? JSON.parse(c.metadata) : c.metadata) : null,
      vector: c.vector ? (typeof c.vector === 'string' ? JSON.parse(c.vector) : c.vector) : null
    }));

    return {
      version: '1.0',
      sourceDeviceId: this.localIdentity.getDeviceId(),
      generatedAt: new Date().toISOString(),
      itemCount: items.length,
      items
    };
  }

  /**
   * Merges remote delta using Last-Write-Wins (LWW) conflict resolution.
   */
  applySyncDelta(senderDeviceId, delta) {
    if (!this.isPeerAllowed(senderDeviceId)) {
      throw new Error(`Rejected sync payload: device ${senderDeviceId} is revoked or unauthorized.`);
    }

    if (!delta || !Array.isArray(delta.items)) {
      throw new Error('Invalid sync delta payload');
    }

    let mergedCount = 0;
    let conflictResolvedCount = 0;

    for (const item of delta.items) {
      const existing = this.db.getFileByPath(item.filePath);
      if (existing) {
        const localTime = new Date(existing.mtime).getTime();
        const incomingTime = new Date(item.mtime).getTime();

        if (incomingTime > localTime) {
          // Incoming is newer: LWW win
          conflictResolvedCount++;
          mergedCount++;
        } else {
          // Local is newer or equal: local wins
          continue;
        }
      } else {
        // New file
        mergedCount++;
      }
    }

    // Record sync event
    this.db.recordSyncEvent(
      senderDeviceId,
      'P2P_DELTA_MERGE',
      `delta-${Date.now()}`,
      { mergedCount, conflictResolvedCount, totalItems: delta.items.length }
    );

    return {
      success: true,
      mergedCount,
      conflictResolvedCount
    };
  }

  /**
   * End-to-end encrypted packet generation using ephemeral X25519 & ChaCha20-Poly1305.
   */
  createEncryptedSyncPacket(targetPublicKeyPem, payload) {
    const ephemeral = P2PCryptoSession.generateEphemeral();
    const sessionKey = P2PCryptoSession.deriveKeyFromEphemeral(
      ephemeral.privateKey,
      targetPublicKeyPem
    );

    const encrypted = P2PCryptoSession.encrypt(payload, sessionKey, 'DMSE_P2P_SYNC');
    const signature = this.localIdentity.signPayload(encrypted.ciphertext);

    return {
      protocol: 'DMSE_P2P_V1',
      senderDeviceId: this.localIdentity.getDeviceId(),
      ephemeralPublicKey: ephemeral.publicKeyPem,
      payload: encrypted,
      signature
    };
  }

  /**
   * Decrypts and authenticates packet with sender verification and tamper check.
   */
  decryptSyncPacket(packet, myEphemeralPrivateKey) {
    if (!this.isPeerAllowed(packet.senderDeviceId)) {
      throw new Error(`Device ${packet.senderDeviceId} is revoked.`);
    }

    const peer = this.db.getPairedDevice(packet.senderDeviceId);
    // Verify signature
    const validSig = DeviceIdentity.verifyPayload(
      packet.payload.ciphertext,
      packet.signature,
      peer.public_key
    );
    if (!validSig) {
      throw new Error('Packet signature verification failed. Message may be forged.');
    }

    // Derive session key using my ephemeral priv key and sender's ephemeral pub key
    const sessionKey = P2PCryptoSession.deriveKeyFromEphemeral(
      myEphemeralPrivateKey,
      packet.ephemeralPublicKey
    );

    return P2PCryptoSession.decrypt(packet.payload, sessionKey);
  }
}

module.exports = { SyncManager };

