/**
 * DIGITAL MEMORY SEARCH ENGINE — P2P IDENTITY & PAIRING
 * Phase 04: Cryptographic device identity (Ed25519), signing, SAS verification & pairing tokens.
 */

const crypto = require('crypto');
const os = require('os');

class DeviceIdentity {
  constructor(options = {}) {
    this.deviceName = options.deviceName || `${os.hostname()} (Digital Memory)`;
    this.platform = options.platform || os.platform();

    if (options.privateKey && options.publicKey) {
      this.privateKey = options.privateKey;
      this.publicKey = options.publicKey;
    } else {
      const pair = crypto.generateKeyPairSync('ed25519');
      this.privateKey = pair.privateKey;
      this.publicKey = pair.publicKey;
    }

    this.publicKeyPem = this.publicKey.export({ type: 'spki', format: 'pem' });
    this.publicKeyRaw = this.publicKey.export({ type: 'spki', format: 'der' });
    this.deviceId = crypto.createHash('sha256').update(this.publicKeyRaw).digest('hex').slice(0, 16);
  }

  getDeviceId() {
    return this.deviceId;
  }

  getPublicKeyPem() {
    return this.publicKeyPem;
  }

  getSummary() {
    return {
      deviceId: this.deviceId,
      deviceName: this.deviceName,
      platform: this.platform,
      publicKey: this.publicKeyPem
    };
  }

  signPayload(data) {
    const serialized = typeof data === 'string' ? data : JSON.stringify(data);
    const signature = crypto.sign(null, Buffer.from(serialized, 'utf8'), this.privateKey);
    return signature.toString('base64');
  }

  static verifyPayload(data, signatureBase64, publicKeyPem) {
    try {
      const pubKey = crypto.createPublicKey(publicKeyPem);
      const serialized = typeof data === 'string' ? data : JSON.stringify(data);
      return crypto.verify(
        null,
        Buffer.from(serialized, 'utf8'),
        pubKey,
        Buffer.from(signatureBase64, 'base64')
      );
    } catch {
      return false;
    }
  }

  /**
   * Generates out-of-band Short Authentication String (SAS) numeric verification code.
   * Both devices compute this from sorted public keys to confirm no MITM.
   */
  static generateSAS(pubKeyPemA, pubKeyPemB) {
    const sorted = [pubKeyPemA.trim(), pubKeyPemB.trim()].sort().join('::');
    const hash = crypto.createHash('sha256').update(sorted).digest();
    const num = (hash.readUInt32BE(0) % 900000) + 100000;
    const str = num.toString();
    return `${str.slice(0, 3)}-${str.slice(3, 6)}`;
  }

  /**
   * Creates an authenticated pairing invitation payload (e.g. for QR Code display).
   */
  createPairingInvite(port = 3000, ttlSeconds = 300) {
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();
    const nonce = crypto.randomBytes(16).toString('hex');
    
    const inviteData = {
      action: 'DMSE_P2P_PAIR',
      protocolVersion: '1.0',
      deviceId: this.deviceId,
      deviceName: this.deviceName,
      platform: this.platform,
      publicKey: this.publicKeyPem,
      port,
      nonce,
      expiresAt
    };

    const signature = this.signPayload(inviteData);
    return {
      ...inviteData,
      signature
    };
  }

  static verifyPairingInvite(invite) {
    if (!invite || invite.action !== 'DMSE_P2P_PAIR') {
      return { valid: false, error: 'Invalid pairing format' };
    }

    if (new Date(invite.expiresAt).getTime() < Date.now()) {
      return { valid: false, error: 'Pairing invitation has expired' };
    }

    const { signature, ...data } = invite;
    const validSig = DeviceIdentity.verifyPayload(data, signature, invite.publicKey);
    if (!validSig) {
      return { valid: false, error: 'Invalid invitation signature' };
    }

    // Verify derived deviceId matches public key hash
    const pubKey = crypto.createPublicKey(invite.publicKey);
    const raw = pubKey.export({ type: 'spki', format: 'der' });
    const expectedDeviceId = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16);
    if (expectedDeviceId !== invite.deviceId) {
      return { valid: false, error: 'Device ID mismatch' };
    }

    return { valid: true, invite };
  }
}

module.exports = { DeviceIdentity };

