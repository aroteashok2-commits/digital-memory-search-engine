/**
 * DIGITAL MEMORY SEARCH ENGINE — PERSISTENT SQLITE DATABASE
 * ACID transactions, relational tables, full-text indexing, vector store & sync tables.
 */

const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');

const DATA_DIR = path.join(__dirname, '..', 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'digital_memory.db');

class MemoryDatabase {
  constructor(dbPath = DB_PATH) {
    this.dbPath = dbPath;
    this.db = new DatabaseSync(this.dbPath);
    this.initSchema();
  }

  initSchema() {
    this.db.exec(`
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS folders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        path TEXT UNIQUE NOT NULL,
        active INTEGER DEFAULT 1,
        file_count INTEGER DEFAULT 0,
        last_scanned TEXT
      );

      CREATE TABLE IF NOT EXISTS files (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        path TEXT UNIQUE NOT NULL,
        filename TEXT NOT NULL,
        type TEXT NOT NULL,
        size INTEGER DEFAULT 0,
        hash TEXT NOT NULL,
        mtime TEXT NOT NULL,
        indexed_at TEXT NOT NULL,
        classification TEXT DEFAULT 'personal_document'
      );

      CREATE TABLE IF NOT EXISTS chunks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        file_id INTEGER NOT NULL,
        chunk_index INTEGER NOT NULL,
        content TEXT NOT NULL,
        token_count INTEGER NOT NULL,
        metadata TEXT,
        FOREIGN KEY (file_id) REFERENCES files (id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS embeddings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        chunk_id INTEGER NOT NULL,
        vector TEXT NOT NULL,
        dim INTEGER NOT NULL,
        FOREIGN KEY (chunk_id) REFERENCES chunks (id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS search_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        query TEXT NOT NULL,
        result_count INTEGER DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS paired_devices (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id TEXT UNIQUE NOT NULL,
        device_name TEXT NOT NULL,
        public_key TEXT NOT NULL,
        paired_at TEXT NOT NULL,
        last_sync TEXT,
        revoked INTEGER DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS sync_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id TEXT NOT NULL,
        change_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        salt TEXT NOT NULL,
        display_name TEXT,
        privacy_mode TEXT DEFAULT 'local_only',
        created_at TEXT NOT NULL,
        last_login TEXT
      );

      CREATE TABLE IF NOT EXISTS user_sessions (
        token TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL,
        device_id TEXT,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS devices (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id TEXT UNIQUE NOT NULL,
        user_id INTEGER,
        device_name TEXT NOT NULL,
        os TEXT NOT NULL,
        device_type TEXT NOT NULL,
        public_key TEXT,
        auth_token TEXT,
        sync_mode TEXT DEFAULT 'local_only',
        status TEXT DEFAULT 'online',
        last_seen TEXT,
        last_sync TEXT,
        files_indexed INTEGER DEFAULT 0,
        revoked INTEGER DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS cross_device_index (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id TEXT NOT NULL,
        file_path TEXT NOT NULL,
        filename TEXT NOT NULL,
        file_type TEXT NOT NULL,
        content TEXT NOT NULL,
        vector TEXT,
        mtime TEXT,
        synced_at TEXT NOT NULL
      );

      -- =========================================================================
      -- PHASE 4: UNIVERSAL USER DATA NODE & EXTENSIBLE KNOWLEDGE GRAPH
      -- =========================================================================
      CREATE TABLE IF NOT EXISTS user_nodes (
        user_id INTEGER PRIMARY KEY,
        root_node_type TEXT DEFAULT 'PRIMARY_USER_ROOT',
        storage_mode TEXT DEFAULT 'air_gapped_sqlite',
        node_version TEXT DEFAULT '1.0.0',
        primary_device_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS user_entities (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        entity_id TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        canonical_name TEXT NOT NULL,
        aliases TEXT,
        metadata TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (user_id, entity_id),
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS user_facts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        entity_id TEXT NOT NULL,
        category TEXT NOT NULL,
        attribute TEXT NOT NULL,
        value TEXT NOT NULL,
        normalized_value TEXT,
        source_file_id INTEGER,
        source_type TEXT NOT NULL,
        source_location TEXT NOT NULL,
        source_page_or_timestamp TEXT,
        extraction_method TEXT NOT NULL,
        confidence_score REAL NOT NULL DEFAULT 0.8,
        first_detected_at TEXT NOT NULL,
        last_verified_at TEXT NOT NULL,
        privacy_classification TEXT NOT NULL DEFAULT 'private',
        verification_status TEXT NOT NULL DEFAULT 'confirmed',
        active INTEGER DEFAULT 1,
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
        FOREIGN KEY (source_file_id) REFERENCES files (id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_user_facts_cat ON user_facts(user_id, category);
      CREATE INDEX IF NOT EXISTS idx_user_facts_attr ON user_facts(user_id, attribute);
      CREATE INDEX IF NOT EXISTS idx_user_facts_ent ON user_facts(user_id, entity_id);

      CREATE TABLE IF NOT EXISTS user_fact_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        fact_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        previous_value TEXT,
        new_value TEXT,
        change_reason TEXT,
        changed_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS user_relationships (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        source_entity_id TEXT NOT NULL,
        relationship_type TEXT NOT NULL,
        target_entity_id TEXT NOT NULL,
        metadata TEXT,
        confidence REAL DEFAULT 0.8,
        source_file_id INTEGER,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
        FOREIGN KEY (source_file_id) REFERENCES files (id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS data_sources (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        source_key TEXT NOT NULL,
        source_type TEXT NOT NULL,
        name TEXT NOT NULL,
        path_or_uri TEXT NOT NULL,
        status TEXT DEFAULT 'available',
        available INTEGER DEFAULT 1,
        last_scanned_at TEXT,
        items_count INTEGER DEFAULT 0,
        error_message TEXT,
        permissions_granted INTEGER DEFAULT 1,
        created_at TEXT NOT NULL,
        UNIQUE(user_id, source_key),
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        action TEXT NOT NULL,
        resource_type TEXT NOT NULL,
        resource_id TEXT,
        details TEXT,
        ip_address TEXT,
        timestamp TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
      );
    `);

    try {
      this.db.prepare(`ALTER TABLE user_nodes ADD COLUMN root_node_type TEXT DEFAULT 'PRIMARY_USER_ROOT'`).run();
    } catch (e) {}
    try {
      this.db.prepare(`ALTER TABLE user_nodes ADD COLUMN storage_mode TEXT DEFAULT 'air_gapped_sqlite'`).run();
    } catch (e) {}
    try {
      this.db.prepare(`ALTER TABLE files ADD COLUMN classification TEXT DEFAULT 'personal_document'`).run();
    } catch (e) {}
  }

  // --- Folder Management ---
  addFolder(folderPath) {
    const norm = path.normalize(folderPath);
    const stmt = this.db.prepare(`
      INSERT INTO folders (path, active, last_scanned)
      VALUES (?, 1, ?)
      ON CONFLICT(path) DO UPDATE SET active = 1
    `);
    stmt.run(norm, new Date().toISOString());
    return this.getFolders();
  }

  getFolders() {
    return this.db.prepare(`SELECT * FROM folders WHERE active = 1`).all();
  }

  revokeFolder(folderPath) {
    const norm = path.normalize(folderPath);
    this.db.prepare(`UPDATE folders SET active = 0 WHERE path = ?`).run(norm);
    // Delete files and cascade chunks/embeddings
    this.db.prepare(`DELETE FROM files WHERE path LIKE ?`).run(`${norm}%`);
    return this.getFolders();
  }

  deleteFolderById(folderId) {
    const folder = this.db.prepare(`SELECT * FROM folders WHERE id = ?`).get(folderId);
    if (!folder) return false;
    this.db.prepare(`UPDATE folders SET active = 0 WHERE id = ?`).run(folderId);
    this.db.prepare(`DELETE FROM files WHERE path LIKE ?`).run(`${folder.path}%`);
    return true;
  }

  // --- File & Chunk CRUD ---
  upsertFile({ filePath, filename, type, size, hash, mtime, classification = 'personal_document' }) {
    const norm = path.normalize(filePath);
    const existing = this.db.prepare(`SELECT * FROM files WHERE path = ?`).get(norm);

    if (existing && existing.hash === hash && existing.mtime === mtime) {
      if (classification && existing.classification !== classification) {
        try {
          this.db.prepare(`UPDATE files SET classification = ? WHERE id = ?`).run(classification, existing.id);
        } catch (e) {}
      }
      return { id: existing.id, updated: false };
    }

    if (existing) {
      // Re-indexing changed file: delete old chunks first
      this.db.prepare(`DELETE FROM chunks WHERE file_id = ?`).run(existing.id);
      this.db.prepare(`
        UPDATE files SET filename = ?, type = ?, size = ?, hash = ?, mtime = ?, indexed_at = ?, classification = ?
        WHERE id = ?
      `).run(filename, type, size, hash, mtime, new Date().toISOString(), classification || 'personal_document', existing.id);
      return { id: existing.id, updated: true };
    }

    const ins = this.db.prepare(`
      INSERT INTO files (path, filename, type, size, hash, mtime, indexed_at, classification)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    ins.run(norm, filename, type, size, hash, mtime, new Date().toISOString(), classification || 'personal_document');
    const inserted = this.db.prepare(`SELECT id FROM files WHERE path = ?`).get(norm);
    return { id: inserted.id, updated: true };
  }

  insertChunk({ fileId, chunkIndex, content, tokenCount, metadata, embedding }) {
    const stmtChunk = this.db.prepare(`
      INSERT INTO chunks (file_id, chunk_index, content, token_count, metadata)
      VALUES (?, ?, ?, ?, ?)
    `);
    stmtChunk.run(fileId, chunkIndex, content, tokenCount, JSON.stringify(metadata || {}));

    const lastChunk = this.db.prepare(`
      SELECT id FROM chunks WHERE file_id = ? AND chunk_index = ?
    `).get(fileId, chunkIndex);

    if (embedding && Array.isArray(embedding)) {
      const stmtEmb = this.db.prepare(`
        INSERT INTO embeddings (chunk_id, vector, dim)
        VALUES (?, ?, ?)
      `);
      stmtEmb.run(lastChunk.id, JSON.stringify(embedding), embedding.length);
    }

    return lastChunk.id;
  }

  getFileByPath(filePath) {
    if (!filePath) return null;
    const norm = path.normalize(filePath);
    return this.db.prepare(`SELECT * FROM files WHERE LOWER(path) = LOWER(?)`).get(norm);
  }

  getFileById(id) {
    return this.db.prepare(`SELECT * FROM files WHERE id = ?`).get(id);
  }

  deleteFileById(id) {
    const res = this.db.prepare(`DELETE FROM files WHERE id = ?`).run(id);
    return res.changes > 0;
  }

  getChunksForFile(fileId) {
    return this.db.prepare(`SELECT * FROM chunks WHERE file_id = ? ORDER BY chunk_index ASC`).all(fileId);
  }

  deleteFileByPath(filePath) {
    const norm = path.normalize(filePath);
    const res = this.db.prepare(`DELETE FROM files WHERE path = ?`).run(norm);
    return res.changes > 0;
  }

  getAllFiles() {
    return this.db.prepare(`SELECT * FROM files ORDER BY indexed_at DESC`).all();
  }

  getAllChunksWithEmbeddings() {
    return this.db.prepare(`
      SELECT 
        c.id as chunk_id,
        c.content,
        c.metadata,
        c.chunk_index,
        f.id as file_id,
        f.path as file_path,
        f.filename,
        f.type as file_type,
        f.classification,
        f.mtime,
        e.vector,
        e.dim
      FROM chunks c
      JOIN files f ON c.file_id = f.id
      LEFT JOIN embeddings e ON e.chunk_id = c.id
    `).all();
  }

  // --- Paired Devices & P2P Sync ---
  registerPairedDevice(deviceId, deviceName, publicKey) {
    const stmt = this.db.prepare(`
      INSERT INTO paired_devices (device_id, device_name, public_key, paired_at, last_sync, revoked)
      VALUES (?, ?, ?, ?, ?, 0)
      ON CONFLICT(device_id) DO UPDATE SET
        device_name = excluded.device_name,
        public_key = excluded.public_key,
        revoked = 0
    `);
    stmt.run(deviceId, deviceName, publicKey, new Date().toISOString(), new Date().toISOString());
    return this.getPairedDevice(deviceId);
  }

  getPairedDevices() {
    return this.db.prepare(`SELECT * FROM paired_devices ORDER BY paired_at DESC`).all();
  }

  getPairedDevice(deviceId) {
    return this.db.prepare(`SELECT * FROM paired_devices WHERE device_id = ?`).get(deviceId);
  }

  revokeDevice(deviceId) {
    try {
      this.db.prepare(`UPDATE paired_devices SET revoked = 1 WHERE device_id = ?`).run(deviceId);
    } catch (e) {}
    try {
      this.db.prepare(`UPDATE devices SET revoked = 1, status = 'revoked' WHERE device_id = ?`).run(deviceId);
    } catch (e) {}
    try {
      this.deleteCrossDeviceChunksByDevice(deviceId);
    } catch (e) {}
    return true;
  }

  recordSyncEvent(deviceId, changeType, entityId, payload) {
    const stmt = this.db.prepare(`
      INSERT INTO sync_events (device_id, change_type, entity_id, payload, synced_at)
      VALUES (?, ?, ?, ?, ?)
    `);
    const payloadStr = typeof payload === 'string' ? payload : JSON.stringify(payload);
    stmt.run(deviceId, changeType, entityId, payloadStr, new Date().toISOString());
  }

  getSyncEvents(deviceId = null, limit = 50) {
    if (deviceId) {
      return this.db.prepare(`
        SELECT * FROM sync_events WHERE device_id = ? ORDER BY id DESC LIMIT ?
      `).all(deviceId, limit);
    }
    return this.db.prepare(`SELECT * FROM sync_events ORDER BY id DESC LIMIT ?`).all(limit);
  }

  // --- Search History ---
  addHistory(query, resultCount = 0) {
    if (!query || !query.trim()) return;
    this.db.prepare(`
      INSERT INTO search_history (query, result_count, created_at)
      VALUES (?, ?, ?)
    `).run(query.trim(), resultCount, new Date().toISOString());
  }

  getHistory(limit = 10) {
    return this.db.prepare(`
      SELECT * FROM search_history ORDER BY id DESC LIMIT ?
    `).all(limit);
  }

  clearHistory() {
    this.db.exec(`DELETE FROM search_history`);
    return true;
  }

  // --- User & Authentication Management ---
  registerUser(email, passwordHash, salt, displayName) {
    return this.createUser({ email, passwordHash, salt, displayName });
  }

  createUser({ email, passwordHash, salt, displayName = null, privacyMode = 'local_only' }) {
    const stmt = this.db.prepare(`
      INSERT INTO users (email, password_hash, salt, display_name, privacy_mode, created_at, last_login)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const now = new Date().toISOString();
    const result = stmt.run(email.toLowerCase().trim(), passwordHash, salt, displayName || email.split('@')[0], privacyMode, now, now);
    return this.getUserById(result.lastInsertRowid);
  }

  getUserByEmail(email) {
    if (!email) return null;
    return this.db.prepare(`SELECT * FROM users WHERE email = ?`).get(email.toLowerCase().trim());
  }

  getUserById(id) {
    return this.db.prepare(`SELECT * FROM users WHERE id = ?`).get(id);
  }

  updateUserLastLogin(id) {
    this.db.prepare(`UPDATE users SET last_login = ? WHERE id = ?`).run(new Date().toISOString(), id);
  }

  updateUserPrivacyMode(userId, privacyMode) {
    this.db.prepare(`UPDATE users SET privacy_mode = ? WHERE id = ?`).run(privacyMode, userId);
    return this.getUserById(userId);
  }

  createSession(userId, token, deviceIdOrExpiresAt = null, expiresAt = null) {
    let deviceId = null;
    let exp = null;
    if (typeof deviceIdOrExpiresAt === 'string' && (deviceIdOrExpiresAt.includes('T') || deviceIdOrExpiresAt.includes('Z'))) {
      exp = deviceIdOrExpiresAt;
    } else {
      deviceId = deviceIdOrExpiresAt;
      exp = expiresAt;
    }
    const now = new Date().toISOString();
    const finalExp = exp || new Date(Date.now() + 30 * 86400000).toISOString();
    this.db.prepare(`
      INSERT INTO user_sessions (token, user_id, device_id, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(token, userId, deviceId, now, finalExp);
    return { token, userId, deviceId, expiresAt: finalExp };
  }

  getSession(token) {
    if (!token) return null;
    return this.db.prepare(`
      SELECT s.*, u.email, u.display_name, u.privacy_mode
      FROM user_sessions s
      JOIN users u ON s.user_id = u.id
      WHERE s.token = ? AND s.expires_at > ?
    `).get(token, new Date().toISOString());
  }

  deleteSession(token) {
    if (!token) return false;
    this.db.prepare(`DELETE FROM user_sessions WHERE token = ?`).run(token);
    return true;
  }

  // --- Registered Devices Management ---
  registerDevice(dev) {
    const deviceId = dev.deviceId || dev.id;
    const deviceName = dev.deviceName || dev.name || 'Unnamed Device';
    const deviceType = dev.deviceType || dev.type || 'desktop';
    const os = dev.os || 'Windows';
    const userId = dev.userId || null;
    const publicKey = dev.publicKey || null;
    const authToken = dev.authToken || null;
    const syncMode = dev.syncMode || 'local_only';

    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      INSERT INTO devices (device_id, user_id, device_name, os, device_type, public_key, auth_token, sync_mode, status, last_seen, last_sync, files_indexed, revoked, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'online', ?, ?, 0, 0, ?)
      ON CONFLICT(device_id) DO UPDATE SET
        device_name = excluded.device_name,
        os = excluded.os,
        device_type = excluded.device_type,
        public_key = COALESCE(excluded.public_key, devices.public_key),
        auth_token = COALESCE(excluded.auth_token, devices.auth_token),
        sync_mode = excluded.sync_mode,
        status = 'online',
        last_seen = excluded.last_seen,
        revoked = 0
    `);
    stmt.run(deviceId, userId, deviceName, os, deviceType, publicKey, authToken, syncMode, now, now, now);
    return this.getDeviceById(deviceId);
  }

  getDevices(userId = null) {
    if (userId) {
      return this.db.prepare(`SELECT * FROM devices WHERE user_id = ? AND revoked = 0 ORDER BY created_at DESC`).all(userId);
    }
    return this.db.prepare(`SELECT * FROM devices WHERE revoked = 0 ORDER BY created_at DESC`).all();
  }

  getDeviceById(deviceId) {
    return this.db.prepare(`SELECT * FROM devices WHERE device_id = ?`).get(deviceId);
  }

  updateDeviceHeartbeat(deviceId, filesIndexed = null, status = 'online') {
    const now = new Date().toISOString();
    if (filesIndexed !== null) {
      this.db.prepare(`
        UPDATE devices SET last_seen = ?, files_indexed = ?, status = ? WHERE device_id = ?
      `).run(now, filesIndexed, status, deviceId);
    } else {
      this.db.prepare(`
        UPDATE devices SET last_seen = ?, status = ? WHERE device_id = ?
      `).run(now, status, deviceId);
    }
  }

  revokeDeviceById(deviceId) {
    return this.revokeDevice(deviceId);
  }

  insertCrossDeviceChunks(chunks) {
    if (!Array.isArray(chunks)) return 0;
    for (const c of chunks) {
      this.upsertCrossDeviceChunk({
        deviceId: c.deviceId || c.device_id,
        filePath: c.filePath || c.file_path,
        filename: c.fileName || c.filename,
        fileType: c.fileType || c.file_type || 'txt',
        content: c.content || '',
        vector: c.vector || c.embedding || null,
        mtime: c.mtime || c.updatedAt
      });
    }
    return chunks.length;
  }

  // --- Cross-Device Synced Index ---
  upsertCrossDeviceChunk({ deviceId, filePath, filename, fileType, content, vector = null, mtime = null }) {
    const now = new Date().toISOString();
    const vecStr = typeof vector === 'object' && vector !== null ? JSON.stringify(vector) : (vector || null);
    const stmt = this.db.prepare(`
      INSERT INTO cross_device_index (device_id, file_path, filename, file_type, content, vector, mtime, synced_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    return stmt.run(deviceId, filePath, filename, fileType, content, vecStr, mtime || now, now);
  }

  getCrossDeviceChunks(excludeDeviceId = null) {
    if (excludeDeviceId) {
      return this.db.prepare(`
        SELECT c.*, d.device_name, d.device_type, d.os
        FROM cross_device_index c
        JOIN devices d ON c.device_id = d.device_id
        WHERE c.device_id != ? AND d.revoked = 0
      `).all(excludeDeviceId);
    }
    return this.db.prepare(`
      SELECT c.*, d.device_name, d.device_type, d.os
      FROM cross_device_index c
      JOIN devices d ON c.device_id = d.device_id
      WHERE d.revoked = 0
    `).all();
  }

  deleteCrossDeviceChunksByDevice(deviceId) {
    this.db.prepare(`DELETE FROM cross_device_index WHERE device_id = ?`).run(deviceId);
    return true;
  }

  // =========================================================================
  // UNIVERSAL USER DATA NODE & KNOWLEDGE GRAPH ENGINE
  // =========================================================================

  getOrCreateDefaultUser() {
    let existing = this.db.prepare(`SELECT * FROM users ORDER BY id ASC LIMIT 1`).get();
    if (!existing) {
      const crypto = require('crypto');
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = crypto.scryptSync('digital-memory-pass', salt, 64).toString('hex');
      const os = require('os');
      const username = (os.userInfo()?.username || 'Owner').trim();

      existing = this.createUser({
        email: `${username.toLowerCase()}@local.digital-memory`,
        passwordHash: hash,
        salt: salt,
        displayName: username,
        privacyMode: 'local_only'
      });
    }

    if (existing && existing.id) {
      const node = this.db.prepare(`SELECT user_id FROM user_nodes WHERE user_id = ?`).get(existing.id);
      if (!node) {
        const now = new Date().toISOString();
        this.db.prepare(`
          INSERT INTO user_nodes (user_id, root_node_type, storage_mode, created_at, updated_at)
          VALUES (?, 'PRIMARY_USER_ROOT', 'air_gapped_sqlite', ?, ?)
        `).run(existing.id, now, now);
      }
    }

    return existing;
  }

  upsertEntity({ userId, entityId, entityType, canonicalName, aliases = [], metadata = {} }) {
    const eid = entityId || ('ent-' + (canonicalName ? canonicalName.toLowerCase().replace(/[^a-z0-9_-]/g, '-') : crypto.randomUUID()));
    const now = new Date().toISOString();
    const aliasesJson = JSON.stringify(Array.isArray(aliases) ? aliases : []);
    const metaJson = JSON.stringify(metadata || {});

    this.db.prepare(`
      INSERT INTO user_entities (user_id, entity_id, entity_type, canonical_name, aliases, metadata, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, entity_id) DO UPDATE SET
        entity_type = excluded.entity_type,
        canonical_name = excluded.canonical_name,
        aliases = excluded.aliases,
        metadata = excluded.metadata,
        updated_at = excluded.updated_at
    `).run(userId, eid, entityType, canonicalName, aliasesJson, metaJson, now, now);

    return this.getEntity(userId, eid);
  }

  getEntity(userId, entityId) {
    const row = this.db.prepare(`SELECT * FROM user_entities WHERE user_id = ? AND entity_id = ?`).get(userId, entityId);
    if (!row) return null;
    return {
      ...row,
      aliases: JSON.parse(row.aliases || '[]'),
      metadata: JSON.parse(row.metadata || '{}')
    };
  }

  getEntities(userId, entityType = null) {
    let rows;
    if (entityType) {
      rows = this.db.prepare(`SELECT * FROM user_entities WHERE user_id = ? AND entity_type = ? ORDER BY canonical_name ASC`).all(userId, entityType);
    } else {
      rows = this.db.prepare(`SELECT * FROM user_entities WHERE user_id = ? ORDER BY created_at DESC`).all(userId);
    }
    return rows.map(r => ({
      ...r,
      aliases: JSON.parse(r.aliases || '[]'),
      metadata: JSON.parse(r.metadata || '{}')
    }));
  }

  upsertRelationship({ userId, sourceEntityId, fromEntityId, relationshipType, relationType, targetEntityId, toEntityId, metadata = {}, confidence = 0.85, confidenceScore, sourceContext, sourceFileId = null }) {
    const src = sourceEntityId || fromEntityId;
    const tgt = targetEntityId || toEntityId;
    const relType = relationshipType || relationType;
    const conf = confidenceScore !== undefined ? confidenceScore : (confidence !== undefined ? confidence : 0.85);
    const meta = metadata && Object.keys(metadata).length > 0 ? metadata : (sourceContext ? { context: sourceContext } : {});
    const now = new Date().toISOString();
    const metaJson = JSON.stringify(meta);

    const existing = this.db.prepare(`
      SELECT id FROM user_relationships
      WHERE user_id = ? AND source_entity_id = ? AND relationship_type = ? AND target_entity_id = ?
    `).get(userId, src, relType, tgt);

    if (existing) {
      this.db.prepare(`
        UPDATE user_relationships SET metadata = ?, confidence = ?, source_file_id = COALESCE(?, source_file_id)
        WHERE id = ?
      `).run(metaJson, conf, sourceFileId, existing.id);
      return { id: existing.id, userId, sourceEntityId: src, relationshipType: relType, targetEntityId: tgt };
    }

    const res = this.db.prepare(`
      INSERT INTO user_relationships (user_id, source_entity_id, relationship_type, target_entity_id, metadata, confidence, source_file_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(userId, src, relType, tgt, metaJson, conf, sourceFileId, now);

    return { id: res.lastInsertRowid, userId, sourceEntityId: src, relationshipType: relType, targetEntityId: tgt };
  }

  getRelationships(userId, sourceEntityId = null) {
    let rows;
    if (sourceEntityId) {
      rows = this.db.prepare(`
        SELECT r.*, e1.canonical_name AS source_name, e2.canonical_name AS target_name
        FROM user_relationships r
        LEFT JOIN user_entities e1 ON r.user_id = e1.user_id AND r.source_entity_id = e1.entity_id
        LEFT JOIN user_entities e2 ON r.user_id = e2.user_id AND r.target_entity_id = e2.entity_id
        WHERE r.user_id = ? AND (r.source_entity_id = ? OR r.target_entity_id = ?)
      `).all(userId, sourceEntityId, sourceEntityId);
    } else {
      rows = this.db.prepare(`
        SELECT r.*, e1.canonical_name AS source_name, e2.canonical_name AS target_name
        FROM user_relationships r
        LEFT JOIN user_entities e1 ON r.user_id = e1.user_id AND r.source_entity_id = e1.entity_id
        LEFT JOIN user_entities e2 ON r.user_id = e2.user_id AND r.target_entity_id = e2.entity_id
        WHERE r.user_id = ?
      `).all(userId);
    }
    return rows.map(r => ({
      ...r,
      metadata: JSON.parse(r.metadata || '{}')
    }));
  }

  upsertFact({
    userId,
    entityId,
    category,
    attribute,
    value,
    normalizedValue = null,
    sourceFileId = null,
    sourceType = 'document',
    sourceLocation = '',
    sourcePageOrTimestamp = '',
    extractionMethod = 'regex_parser',
    confidenceScore = 0.8,
    privacyClassification = 'private',
    verificationStatus = 'confirmed'
  }) {
    const now = new Date().toISOString();

    // Check for existing active fact
    const existing = this.db.prepare(`
      SELECT * FROM user_facts
      WHERE user_id = ? AND entity_id = ? AND category = ? AND attribute = ? AND active = 1
    `).get(userId, entityId, category, attribute);

    if (existing) {
      // If value is identical, just touch last_verified_at and boost confidence slightly
      if (existing.value === value) {
        this.db.prepare(`
          UPDATE user_facts
          SET last_verified_at = ?, confidence_score = MAX(confidence_score, ?)
          WHERE id = ?
        `).run(now, confidenceScore, existing.id);
        return this.getFactById(existing.id);
      }

      // If value is DIFFERENT, log to provenance history and update (never silent overwrite)
      this.db.prepare(`
        INSERT INTO user_fact_history (fact_id, user_id, previous_value, new_value, change_reason, changed_at)
        VALUES (?, ?, ?, ?, 're_extraction_update', ?)
      `).run(existing.id, userId, existing.value, value, now);

      this.db.prepare(`
        UPDATE user_facts
        SET value = ?, normalized_value = ?, source_file_id = ?, source_type = ?,
            source_location = ?, source_page_or_timestamp = ?, extraction_method = ?,
            confidence_score = ?, last_verified_at = ?, privacy_classification = ?,
            verification_status = ?
        WHERE id = ?
      `).run(
        value, normalizedValue || value, sourceFileId, sourceType,
        sourceLocation, sourcePageOrTimestamp, extractionMethod,
        confidenceScore, now, privacyClassification, verificationStatus,
        existing.id
      );

      return this.getFactById(existing.id);
    }

    // Insert new fact
    const res = this.db.prepare(`
      INSERT INTO user_facts (
        user_id, entity_id, category, attribute, value, normalized_value,
        source_file_id, source_type, source_location, source_page_or_timestamp,
        extraction_method, confidence_score, first_detected_at, last_verified_at,
        privacy_classification, verification_status, active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `).run(
      userId, entityId, category, attribute, value, normalizedValue || value,
      sourceFileId, sourceType, sourceLocation, sourcePageOrTimestamp,
      extractionMethod, confidenceScore, now, now,
      privacyClassification, verificationStatus
    );

    return this.getFactById(res.lastInsertRowid);
  }

  getFactById(id) {
    return this.db.prepare(`
      SELECT f.*, file.filename AS source_filename
      FROM user_facts f
      LEFT JOIN files file ON f.source_file_id = file.id
      WHERE f.id = ?
    `).get(id);
  }

  getFacts(userId, filters = {}) {
    if (typeof userId === 'object' && userId !== null) {
      filters = userId;
      userId = (filters && filters.userId) || this.getOrCreateDefaultUser().id;
    } else if (!userId) {
      userId = this.getOrCreateDefaultUser().id;
    }
    let sql = `
      SELECT f.*, file.filename AS source_filename
      FROM user_facts f
      LEFT JOIN files file ON f.source_file_id = file.id
      WHERE f.user_id = ? AND f.active = 1
    `;
    const params = [userId];

    if (filters.category) {
      sql += ` AND f.category = ?`;
      params.push(filters.category.toUpperCase());
    }
    if (filters.attribute) {
      sql += ` AND f.attribute = ?`;
      params.push(filters.attribute);
    }
    if (filters.entityId) {
      sql += ` AND f.entity_id = ?`;
      params.push(filters.entityId);
    }
    if (filters.verificationStatus) {
      sql += ` AND f.verification_status = ?`;
      params.push(filters.verificationStatus);
    }

    sql += ` ORDER BY f.category ASC, f.confidence_score DESC, f.id DESC`;
    return this.db.prepare(sql).all(...params);
  }

  getFactHistory(factId, userId) {
    return this.db.prepare(`
      SELECT * FROM user_fact_history
      WHERE fact_id = ? AND user_id = ?
      ORDER BY changed_at DESC
    `).all(factId, userId);
  }

  updateFact(factId, userId, { value, normalizedValue, verificationStatus, privacyClassification }, reason = 'user_correction') {
    const current = this.getFactById(factId);
    if (!current || current.user_id !== userId) return null;

    const now = new Date().toISOString();
    if (value !== undefined && value !== current.value) {
      this.db.prepare(`
        INSERT INTO user_fact_history (fact_id, user_id, previous_value, new_value, change_reason, changed_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(factId, userId, current.value, value, reason, now);
    }

    this.db.prepare(`
      UPDATE user_facts
      SET value = COALESCE(?, value),
          normalized_value = COALESCE(?, normalized_value),
          verification_status = COALESCE(?, verification_status),
          privacy_classification = COALESCE(?, privacy_classification),
          last_verified_at = ?
      WHERE id = ? AND user_id = ?
    `).run(
      value !== undefined ? value : null,
      normalizedValue !== undefined ? normalizedValue : null,
      verificationStatus !== undefined ? verificationStatus : null,
      privacyClassification !== undefined ? privacyClassification : null,
      now, factId, userId
    );

    this.addAuditLog({
      userId,
      action: 'UPDATE_FACT',
      resourceType: 'user_fact',
      resourceId: String(factId),
      details: `Fact [${current.category}/${current.attribute}] updated. Reason: ${reason}`
    });

    return this.getFactById(factId);
  }

  deleteFact(factId, userId) {
    const current = this.getFactById(factId);
    if (!current || current.user_id !== userId) return false;

    this.db.prepare(`UPDATE user_facts SET active = 0 WHERE id = ? AND user_id = ?`).run(factId, userId);

    this.addAuditLog({
      userId,
      action: 'DELETE_FACT',
      resourceType: 'user_fact',
      resourceId: String(factId),
      details: `Fact [${current.category}/${current.attribute}] marked inactive.`
    });

    return true;
  }

  upsertDataSource({ userId, sourceKey, sourceType, name, pathOrUri, status = 'available', available = 1, permissionsGranted = 1, itemsCount = 0 }) {
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO data_sources (user_id, source_key, source_type, name, path_or_uri, status, available, last_scanned_at, items_count, permissions_granted, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, source_key) DO UPDATE SET
        source_type = excluded.source_type,
        name = excluded.name,
        path_or_uri = excluded.path_or_uri,
        status = excluded.status,
        available = excluded.available,
        last_scanned_at = excluded.last_scanned_at,
        items_count = excluded.items_count,
        permissions_granted = excluded.permissions_granted
    `).run(userId, sourceKey, sourceType, name, pathOrUri, status, available, now, itemsCount, permissionsGranted, now);

    return this.getDataSource(userId, sourceKey);
  }

  getDataSource(userId, sourceKey) {
    return this.db.prepare(`SELECT * FROM data_sources WHERE user_id = ? AND source_key = ?`).get(userId, sourceKey);
  }

  getDataSources(userId) {
    return this.db.prepare(`SELECT * FROM data_sources WHERE user_id = ? ORDER BY id ASC`).all(userId);
  }

  addAuditLog({ userId, action, resourceType, resourceId = null, details = null, ipAddress = '127.0.0.1' }) {
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO audit_logs (user_id, action, resource_type, resource_id, details, ip_address, timestamp)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(userId, action, resourceType, resourceId, details, ipAddress, now);
  }

  getAuditLogs(userId, limit = 50) {
    return this.db.prepare(`SELECT * FROM audit_logs WHERE user_id = ? ORDER BY id DESC LIMIT ?`).all(userId, limit);
  }

  exportUserNode(userId) {
    const user = this.getUserById(userId);
    const facts = this.getFacts(userId);
    const entities = this.getEntities(userId);
    const relationships = this.getRelationships(userId);
    const devices = this.getDevices(userId);
    const sources = this.getDataSources(userId);

    // Group facts into hierarchical categories
    const categories = {};
    facts.forEach(f => {
      if (!categories[f.category]) categories[f.category] = [];
      categories[f.category].push({
        id: f.id,
        entityId: f.entity_id,
        attribute: f.attribute,
        value: f.value,
        normalizedValue: f.normalized_value,
        confidence: f.confidence_score,
        verificationStatus: f.verification_status,
        sourceType: f.source_type,
        sourceLocation: f.source_location,
        sourceFilename: f.source_filename,
        detectedAt: f.first_detected_at
      });
    });

    this.addAuditLog({
      userId,
      action: 'EXPORT_USER_NODE',
      resourceType: 'user_node',
      resourceId: String(userId),
      details: `Full Knowledge Graph exported (${facts.length} facts, ${entities.length} entities)`
    });

    return {
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      user: {
        id: user?.id,
        email: user?.email,
        displayName: user?.display_name,
        privacyMode: user?.privacy_mode
      },
      summary: {
        totalFacts: facts.length,
        totalEntities: entities.length,
        totalRelationships: relationships.length,
        totalDevices: devices.length,
        totalDataSources: sources.length
      },
      knowledgeGraph: {
        entities,
        relationships,
        categories
      },
      devices,
      dataSources: sources
    };
  }

  purgeUserData(userId) {
    this.db.exec(`
      DELETE FROM audit_logs WHERE user_id = ${userId};
      DELETE FROM data_sources WHERE user_id = ${userId};
      DELETE FROM user_relationships WHERE user_id = ${userId};
      DELETE FROM user_fact_history WHERE user_id = ${userId};
      DELETE FROM user_facts WHERE user_id = ${userId};
      DELETE FROM user_entities WHERE user_id = ${userId};
      DELETE FROM user_nodes WHERE user_id = ${userId};
    `);
    return true;
  }

  // --- System Reset ---
  resetAll() {
    this.db.exec(`
      DELETE FROM cross_device_index;
      DELETE FROM devices;
      DELETE FROM user_sessions;
      DELETE FROM users;
      DELETE FROM sync_events;
      DELETE FROM paired_devices;
      DELETE FROM search_history;
      DELETE FROM embeddings;
      DELETE FROM chunks;
      DELETE FROM files;
      DELETE FROM folders;
    `);
    return true;
  }

  close() {
    this.db.close();
  }
}

module.exports = { MemoryDatabase, DB_PATH };
