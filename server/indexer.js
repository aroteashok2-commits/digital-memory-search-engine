/**
 * DIGITAL MEMORY SEARCH ENGINE — INCREMENTAL INDEXER ENGINE
 * Crawls authorized directories, calculates SHA-256 hashes, generates dense embeddings,
 * and maintains persistent SQLite vector and metadata stores.
 */

const fs = require('fs');
const path = require('path');
const { parseFile } = require('./parsers');
const { generateEmbedding } = require('./embeddings');
const { UniversalExtractionPipeline } = require('./extraction/pipeline');
const { classifySource, SOURCE_CLASSIFICATIONS } = require('./classification');

// Sensitive, noisy, system, browser or credential directories strictly excluded from indexing
const EXCLUDED_DIRS = new Set([
  'node_modules',
  '.git',
  '.svn',
  '.hg',
  'appdata',
  'temp',
  'tmp',
  '$recycle.bin',
  'system volume information',
  'windows',
  'system32',
  'syswow64',
  'program files',
  'program files (x86)',
  'programdata',
  'recovery',
  'boot',
  '.ssh',
  '.aws',
  '.azure',
  '.kube',
  '.gnupg',
  '.npm',
  '.pnpm',
  '.pnpm-store',
  'pnpm',
  'venv',
  '.venv',
  '__pycache__',
  'google',
  'bravesoftware',
  'microsoft',
  'mozilla',
  'user data',
  'edge',
  'chrome',
  'firefox'
]);

class MemoryIndexer {
  constructor(database) {
    this.db = database;
    this.pipeline = database ? new UniversalExtractionPipeline(database) : null;
    this.isIndexing = false;
    this.isPaused = false;
    this.isCancelled = false;
    this.progress = {
      total: 0,
      current: 0,
      currentFile: '',
      failed: 0,
      skipped: 0,
      speed: 0,
      estimatedRemainingSec: 0,
      elapsedMs: 0
    };
  }

  pause() {
    this.isPaused = true;
    return { isPaused: true, isIndexing: this.isIndexing };
  }

  resume() {
    this.isPaused = false;
    return { isPaused: false, isIndexing: this.isIndexing };
  }

  stop() {
    this.isCancelled = true;
    this.isIndexing = false;
    this.isPaused = false;
    return { isCancelled: true, isIndexing: false };
  }

  isExcluded(dirPath) {
    if (!dirPath) return true;
    const norm = path.normalize(dirPath).toLowerCase();
    const parts = norm.split(/[\\/]/).filter(Boolean);

    // Exclude hidden directories or directories in EXCLUDED_DIRS (allowing workspace .gemini parent)
    if (parts.some(p => EXCLUDED_DIRS.has(p) || (p.startsWith('.') && p !== '.' && p !== '..' && p !== '.gemini'))) {
      return true;
    }

    // Exclude Windows system folders, browser profiles, credentials
    const sensitivePatterns = [
      '\\appdata\\', '/appdata/',
      '\\windows\\', '/windows/',
      '\\system32\\', '/system32/',
      '\\program files\\', '/program files/',
      '\\program files (x86)\\', '/program files (x86)/',
      '\\programdata\\', '/programdata/',
      '\\.ssh\\', '/.ssh/',
      '\\.aws\\', '/.aws/',
      '\\.kube\\', '/.kube/',
      '\\.azure\\', '/.azure/',
      '\\google\\chrome\\', '/google/chrome/',
      '\\bravesoftware\\', '/bravesoftware/',
      '\\microsoft\\edge\\', '/microsoft/edge/',
      '\\mozilla\\firefox\\', '/mozilla/firefox/',
      '\\node_modules\\', '/node_modules/'
    ];

    return sensitivePatterns.some(pat => norm.includes(pat));
  }

  async indexFile(filePath) {
    if (!this.db || !this.db.db || this.db.db.open === false) {
      return { status: 'skipped', reason: 'Database closed' };
    }
    const normPath = path.normalize(filePath);
    if (!fs.existsSync(normPath)) {
      this.db.deleteFileByPath(normPath);
      return { status: 'deleted', path: normPath };
    }

    const stat = fs.statSync(normPath);
    if (!stat.isFile()) return { status: 'ignored' };

    // Skip excessively large files (e.g. video / ISOs)
    if (stat.size > 50 * 1024 * 1024) {
      return { status: 'skipped', reason: 'File exceeds 50MB safety limit' };
    }

    const filename = path.basename(normPath);
    const lowerName = filename.toLowerCase();

    // Never index credentials or private keys
    if (lowerName.includes('id_rsa') || lowerName.includes('id_ed25519') || lowerName.endsWith('.pem') || lowerName.endsWith('.key') || lowerName.includes('credentials') || lowerName === '.env') {
      return { status: 'skipped', reason: 'Security exclusion: credentials file' };
    }
    const mtime = stat.mtime.toISOString();
    const size = stat.size;

    // Read buffer safely
    let buffer;
    try {
      buffer = fs.readFileSync(normPath);
    } catch (e) {
      return { status: 'error', error: `Unreadable file: ${e.message}` };
    }

    const parsed = await parseFile({ buffer, filename, filePath: normPath });
    if (parsed.status === 'unsupported') {
      return { status: 'skipped', reason: parsed.error };
    }
    if (parsed.status === 'error' || parsed.status === 'corrupted' || !parsed.chunks || parsed.chunks.length === 0) {
      return { status: 'failed', reason: parsed.error || 'Content extraction failed', filename };
    }

    const sampleContent = (parsed.chunks && parsed.chunks[0] && parsed.chunks[0].content) || '';
    const classification = classifySource(filename, normPath, sampleContent, parsed.type);

    // Contamination Shield: Never index diagnostics, logs, or test fixtures into personal memory
    if (
      classification === SOURCE_CLASSIFICATIONS.DIAGNOSTIC ||
      classification === SOURCE_CLASSIFICATIONS.LOG ||
      classification === SOURCE_CLASSIFICATIONS.TEST_DATA
    ) {
      return { status: 'skipped', reason: `Contamination shield: excluded ${classification} file`, filename };
    }

    // Check if file already exists with same hash
    const { id: fileId, updated } = this.db.upsertFile({
      filePath: normPath,
      filename,
      type: parsed.type,
      size,
      hash: parsed.hash,
      mtime,
      classification
    });

    if (!updated) {
      return { status: 'skipped', reason: 'Unchanged content hash', fileId };
    }

    // Insert chunks with embeddings
    parsed.chunks.forEach((chunk) => {
      const embedding = generateEmbedding(chunk.content);
      this.db.insertChunk({
        fileId,
        chunkIndex: chunk.chunkIndex,
        content: chunk.content,
        tokenCount: chunk.tokenCount,
        metadata: chunk.metadata,
        embedding
      });
    });

    // Extract structured user facts into Knowledge Graph
    if (this.pipeline && parsed.chunks && parsed.chunks.length > 0) {
      try {
        const fullText = parsed.chunks.map(c => c.content).join('\n');
        this.pipeline.processContent({
          content: fullText,
          filename,
          filePath: normPath,
          fileType: parsed.type,
          sourceFileId: fileId,
          mtime
        });
      } catch (e) {
        // Safe extraction fault tolerance
      }
    }

    return {
      status: 'indexed',
      fileId,
      filename,
      type: parsed.type,
      chunkCount: parsed.chunks.length
    };
  }

  async indexDirectory(dirPath, onProgress) {
    const norm = path.normalize(dirPath);
    if (!fs.existsSync(norm) || this.isExcluded(norm)) {
      return { status: 'excluded_or_missing', filesIndexed: 0 };
    }

    this.isIndexing = true;
    const fileList = [];

    const self = this;
    function collectFiles(currentDir) {
      if (self.isExcluded(currentDir)) return;
      let entries = [];
      try {
        entries = fs.readdirSync(currentDir, { withFileTypes: true });
      } catch (e) {
        return;
      }

      for (const entry of entries) {
        const full = path.join(currentDir, entry.name);
        if (entry.isDirectory()) {
          if (!self.isExcluded(full)) {
            collectFiles(full);
          }
        } else if (entry.isFile()) {
          const lower = entry.name.toLowerCase();
          if (lower.includes('id_rsa') || lower.includes('id_ed25519') || lower.endsWith('.pem') || lower.endsWith('.key') || lower.includes('credentials') || lower === '.env') {
            continue;
          }
          fileList.push(full);
        }
      }
    }

    collectFiles(norm);
    const startTime = Date.now();
    this.progress = {
      total: fileList.length,
      current: 0,
      currentFile: '',
      failed: 0,
      skipped: 0,
      speed: 0,
      estimatedRemainingSec: 0,
      elapsedMs: 0
    };

    let indexedCount = 0;
    for (const filePath of fileList) {
      if (this.isCancelled) {
        break;
      }
      while (this.isPaused && !this.isCancelled) {
        // Paused busy-wait with safe micro-delay
        const sleepEnd = Date.now() + 100;
        while (Date.now() < sleepEnd) {}
      }
      if (this.isCancelled) break;

      this.progress.current++;
      this.progress.currentFile = path.basename(filePath);
      
      const res = await this.indexFile(filePath);
      if (res.status === 'indexed') indexedCount++;
      else if (res.status === 'skipped') this.progress.skipped++;
      else if (res.status === 'error') this.progress.failed++;

      const elapsedMs = Math.max(1, Date.now() - startTime);
      const speed = parseFloat((this.progress.current / (elapsedMs / 1000)).toFixed(1));
      const remainingFiles = Math.max(0, fileList.length - this.progress.current);
      const estimatedRemainingSec = speed > 0 ? Math.round(remainingFiles / speed) : 0;
      this.progress.speed = speed;
      this.progress.estimatedRemainingSec = estimatedRemainingSec;
      this.progress.elapsedMs = elapsedMs;

      if (onProgress) {
        onProgress({ ...this.progress, indexedCount });
      }
    }

    this.isIndexing = false;
    return {
      status: this.isCancelled ? 'stopped' : 'complete',
      totalFiles: fileList.length,
      indexedCount,
      skippedCount: this.progress.skipped,
      failedCount: this.progress.failed,
      speed: this.progress.speed,
      elapsedMs: this.progress.elapsedMs
    };
  }

  /**
   * Asynchronous version of indexDirectory that yields to the Node.js event loop
   * on every file to guarantee that HTTP requests, static file serving, and the
   * frontend UI remain 100% responsive and never hang or spin.
   */
  async indexDirectoryAsync(dirPath, onProgress) {
    const norm = path.normalize(dirPath);
    if (!fs.existsSync(norm) || this.isExcluded(norm)) {
      return { status: 'excluded_or_missing', filesIndexed: 0 };
    }

    this.isIndexing = true;
    const fileList = [];

    const self = this;
    function collectFiles(currentDir) {
      if (self.isExcluded(currentDir)) return;
      let entries = [];
      try {
        entries = fs.readdirSync(currentDir, { withFileTypes: true });
      } catch (e) {
        return;
      }

      for (const entry of entries) {
        const full = path.join(currentDir, entry.name);
        if (entry.isDirectory()) {
          if (!self.isExcluded(full)) {
            collectFiles(full);
          }
        } else if (entry.isFile()) {
          const lower = entry.name.toLowerCase();
          if (lower.includes('id_rsa') || lower.includes('id_ed25519') || lower.endsWith('.pem') || lower.endsWith('.key') || lower.includes('credentials') || lower === '.env') {
            continue;
          }
          fileList.push(full);
        }
      }
    }

    collectFiles(norm);
    const startTime = Date.now();
    this.progress = {
      total: fileList.length,
      current: 0,
      currentFile: '',
      failed: 0,
      skipped: 0,
      speed: 0,
      estimatedRemainingSec: 0,
      elapsedMs: 0
    };

    let indexedCount = 0;
    for (const filePath of fileList) {
      if (this.isCancelled) {
        break;
      }
      while (this.isPaused && !this.isCancelled) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      if (this.isCancelled) break;

      this.progress.current++;
      this.progress.currentFile = path.basename(filePath);
      
      const res = await this.indexFile(filePath);
      if (res.status === 'indexed') indexedCount++;
      else if (res.status === 'skipped') this.progress.skipped++;
      else if (res.status === 'error') this.progress.failed++;

      const elapsedMs = Math.max(1, Date.now() - startTime);
      const speed = parseFloat((this.progress.current / (elapsedMs / 1000)).toFixed(1));
      const remainingFiles = Math.max(0, fileList.length - this.progress.current);
      const estimatedRemainingSec = speed > 0 ? Math.round(remainingFiles / speed) : 0;
      this.progress.speed = speed;
      this.progress.estimatedRemainingSec = estimatedRemainingSec;
      this.progress.elapsedMs = elapsedMs;

      if (onProgress) {
        onProgress({ ...this.progress, indexedCount });
      }

      // Yield event loop execution so web server answers all incoming requests immediately
      await new Promise(resolve => setImmediate(resolve));
    }

    this.isIndexing = false;
    return {
      status: this.isCancelled ? 'stopped' : 'complete',
      totalFiles: fileList.length,
      indexedCount,
      skippedCount: this.progress.skipped,
      failedCount: this.progress.failed,
      speed: this.progress.speed,
      elapsedMs: this.progress.elapsedMs
    };
  }

  getStatus() {
    const allFiles = this.db.getAllFiles();
    return {
      isIndexing: this.isIndexing,
      progress: this.progress,
      totalIndexedFiles: allFiles.length,
      indexedTypes: [...new Set(allFiles.map(f => f.type))]
    };
  }
}

module.exports = {
  MemoryIndexer,
  EXCLUDED_DIRS
};

