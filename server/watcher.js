/**
 * DIGITAL MEMORY SEARCH ENGINE — CONTINUOUS INGESTION WATCHER
 * Debounced filesystem event watcher for user-authorized directories.
 * Prevents concurrent indexing, ignores incomplete downloads, and checks battery constraints.
 */

const fs = require('fs');
const path = require('path');
const { classifySource, SOURCE_CLASSIFICATIONS } = require('./classification');

class ContinuousIngestionWatcher {
  constructor(indexer, batteryManager, debounceMs = 300) {
    this.indexer = indexer;
    this.batteryManager = batteryManager;
    this.debounceMs = debounceMs;
    this.watchers = new Map(); // folderPath -> FSWatcher
    this.debounceTimers = new Map(); // filePath -> Timer
    this.activeLocks = new Set(); // filePaths currently being indexed
    this.isPaused = false;
  }

  watchDirectory(dirPath) {
    const norm = path.normalize(dirPath);
    if (!fs.existsSync(norm) || this.watchers.has(norm)) {
      return false;
    }

    try {
      const watcher = fs.watch(norm, { recursive: true }, (eventType, filename) => {
        if (!filename) return;
        const fullPath = path.join(norm, filename);
        this.handleFileEvent(eventType, fullPath);
      });

      this.watchers.set(norm, watcher);
      return true;
    } catch (e) {
      return false;
    }
  }

  unwatchDirectory(dirPath) {
    const norm = path.normalize(dirPath);
    const watcher = this.watchers.get(norm);
    if (watcher) {
      watcher.close();
      this.watchers.delete(norm);
      return true;
    }
    return false;
  }

  handleFileEvent(eventType, fullPath) {
    // 1. Check Battery status before background work
    if (this.batteryManager && this.batteryManager.shouldPauseWork()) {
      this.isPaused = true;
      return;
    }
    this.isPaused = false;

    // 2. Ignore incomplete browser downloads (.crdownload, .tmp, .part) and diagnostic/temporary files
    const ext = path.extname(fullPath).toLowerCase();
    const baseName = path.basename(fullPath).toLowerCase();
    if (
      ['.crdownload', '.tmp', '.part', '.download', '.log', '.jsonl'].includes(ext) ||
      baseName.includes('diagnostic') ||
      baseName.includes('transcript') ||
      baseName.startsWith('~')
    ) {
      return;
    }

    // 3. Debounce rapid writes
    if (this.debounceTimers.has(fullPath)) {
      clearTimeout(this.debounceTimers.get(fullPath));
    }

    const timer = setTimeout(() => {
      this.debounceTimers.delete(fullPath);
      this.processFileUpdate(fullPath);
    }, this.debounceMs);

    this.debounceTimers.set(fullPath, timer);
  }

  async processFileUpdate(fullPath) {
    // Check if database is still open
    if (!this.indexer || !this.indexer.db || !this.indexer.db.db || this.indexer.db.db.open === false) {
      return;
    }

    // Prevent simultaneous indexing of the exact same file
    if (this.activeLocks.has(fullPath)) {
      return;
    }

    this.activeLocks.add(fullPath);
    try {
      if (fs.existsSync(fullPath)) {
        await this.indexer.indexFile(fullPath);
      } else {
        // File was deleted
        this.indexer.db.deleteFileByPath(fullPath);
      }
    } catch (e) {
      // Ignore errors during watcher file processing
    } finally {
      this.activeLocks.delete(fullPath);
    }
  }

  stopAll() {
    this.debounceTimers.forEach(timer => clearTimeout(timer));
    this.debounceTimers.clear();
    this.watchers.forEach((watcher) => {
      try { watcher.close(); } catch (e) {}
    });
    this.watchers.clear();
  }
}

module.exports = {
  ContinuousIngestionWatcher
};

