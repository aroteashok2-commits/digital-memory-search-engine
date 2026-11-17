/**
 * DIGITAL MEMORY SEARCH ENGINE — P2P ENCRYPTED SESSION & CIPHERS
 * Phase 04: Ephemeral X25519 Diffie-Hellman + HKDF + ChaCha20-Poly1305 authenticated encryption.
 */

const crypto = require('crypto');

class P2PCryptoSession {
  /**
   * Generates ephemeral X25519 keypair for Perfect Forward Secrecy (PFS).
   */
  static generateEphemeral() {
    const pair = crypto.generateKeyPairSync('x25519');
    return {
      privateKey: pair.privateKey,
      publicKeyPem: pair.publicKey.export({ type: 'spki', format: 'pem' })
    };
  }

  /**
   * Derives a 256-bit symmetric key from shared secret using RFC 5869 HKDF-SHA256.
   */
  static deriveKeyFromEphemeral(myPrivateKey, peerPublicKeyPem, salt = 'DMSE_P2P_SALT_V1') {
    const peerPublicKey = crypto.createPublicKey(peerPublicKeyPem);
    const sharedSecret = crypto.diffieHellman({
      privateKey: myPrivateKey,
      publicKey: peerPublicKey
    });

    const derivedKey = crypto.hkdfSync(
      'sha256',
      sharedSecret,
      Buffer.from(salt, 'utf8'),
      Buffer.from('dmse-session-key-v1', 'utf8'),
      32
    );

    return derivedKey;
  }

  /**
   * Encrypts arbitrary data using ChaCha20-Poly1305 with unique 12-byte IV and AEAD tag.
   */
  static encrypt(data, keyBuffer, aad = 'DMSE_SYNC_PAYLOAD') {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('chacha20-poly1305', keyBuffer, iv, {
      authTagLength: 16
    });

    if (aad) {
      cipher.setAAD(Buffer.from(aad, 'utf8'));
    }

    const payloadStr = typeof data === 'string' ? data : JSON.stringify(data);
    let ciphertext = cipher.update(payloadStr, 'utf8', 'hex');
    ciphertext += cipher.final('hex');
    const tag = cipher.getAuthTag();

    return {
      iv: iv.toString('hex'),
      ciphertext,
      tag: tag.toString('hex'),
      aad,
      timestamp: new Date().toISOString()
    };
  }

  /**
   * Decrypts and verifies ChaCha20-Poly1305 packet.
   * Throws Error if payload or tag has been tampered with or corrupted.
   */
  static decrypt(packet, keyBuffer) {
    if (!packet || !packet.iv || !packet.ciphertext || !packet.tag) {
      throw new Error('Malformed encrypted packet');
    }

    const iv = Buffer.from(packet.iv, 'hex');
    const tag = Buffer.from(packet.tag, 'hex');
    const decipher = crypto.createDecipheriv('chacha20-poly1305', keyBuffer, iv, {
      authTagLength: 16
    });

    if (packet.aad) {
      decipher.setAAD(Buffer.from(packet.aad, 'utf8'));
    }

    decipher.setAuthTag(tag);

    let decrypted = decipher.update(packet.ciphertext, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    try {
      return JSON.parse(decrypted);
    } catch {
      return decrypted;
    }
  }
}

module.exports = { P2PCryptoSession };

