/**
 * DIGITAL MEMORY SEARCH ENGINE — WINDOWS DESKTOP AGENT
 * Standalone background application for Windows file-system discovery,
 * real-time watcher event handling, incremental indexing, and encrypted sync.
 *
 * Usage:
 *   node agent/agent.js --start        (Starts continuous background agent daemon)
 *   node agent/agent.js --scan         (Runs one-off incremental crawl of authorized folders)
 *   node agent/agent.js --status       (Prints live status of agent, watchers, and index)
 *   node agent/agent.js --pause        (Signals running agent to pause indexing)
 *   node agent/agent.js --resume       (Signals running agent to resume indexing)
 *   node agent/agent.js --add-folder "D:\Vault" (Authorizes new directory)
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');

const ROOT_DIR = path.resolve(__dirname, '..');
const { MemoryDatabase } = require(path.join(ROOT_DIR, 'server', 'db'));
const { MemoryIndexer } = require(path.join(ROOT_DIR, 'server', 'indexer'));
const { ContinuousIngestionWatcher } = require(path.join(ROOT_DIR, 'server', 'watcher'));
const { BatteryResourceManager } = require(path.join(ROOT_DIR, 'server', 'battery'));

const CONFIG_FILE = path.join(__dirname, 'config.json');
const STATUS_FILE = path.join(__dirname, 'agent_status.json');

class DesktopAgent {
  constructor(configOverrides = {}) {
    this.config = this.loadConfig();
    Object.assign(this.config, configOverrides);

    // Initialize dedicated agent database
    const dbPath = path.join(ROOT_DIR, 'data', 'digital_memory.db');
    this.db = new MemoryDatabase(dbPath);
    this.batteryManager = new BatteryResourceManager();
    this.indexer = new MemoryIndexer(this.db);
    this.watcher = new ContinuousIngestionWatcher(this.indexer, this.batteryManager);

    this.isRunning = false;
    this.isPaused = false;
  }

  loadConfig() {
    try {
      if (fs.existsSync(CONFIG_FILE)) {
        return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
      }
    } catch (e) {
      console.warn(`[Agent] Could not read ${CONFIG_FILE}:`, e.message);
    }
    return {
      agentId: `agent-win-${os.hostname()}`,
      deviceName: `${os.hostname()} (Windows Desktop)`,
      deviceType: 'desktop_agent',
      os: `${os.type()} ${os.release()}`,
      serverUrl: 'http://localhost:3000',
      syncMode: 'local_only',
      authorizedFolders: [],
      maxFileSizeMB: 50
    };
  }

  saveConfig() {
    try {
      fs.writeFileSync(CONFIG_FILE, JSON.stringify(this.config, null, 2), 'utf8');
    } catch (e) {
      console.error(`[Agent] Failed to save config:`, e.message);
    }
  }

  /**
   * Discovers real Windows directories and common additional drives (D:\, E:\).
   */
  discoverFolders() {
    const home = os.homedir();
    const candidateGroups = [
      [path.join(home, 'Desktop'), path.join(home, 'OneDrive', 'Desktop')],
      [path.join(home, 'Documents'), path.join(home, 'OneDrive', 'Documents')],
      [path.join(home, 'Downloads'), path.join(home, 'OneDrive', 'Downloads')],
      [path.join(home, 'Pictures'), path.join(home, 'OneDrive', 'Pictures')]
    ];

    const discovered = [];
    const seen = new Set();

    for (const group of candidateGroups) {
      for (const candidate of group) {
        try {
          if (fs.existsSync(candidate)) {
            const stat = fs.statSync(candidate);
            if (stat.isDirectory()) {
              fs.accessSync(candidate, fs.constants.R_OK);
              const norm = path.normalize(candidate);
              const key = norm.toLowerCase();
              if (!seen.has(key)) {
                seen.add(key);
                discovered.push(norm);
              }
            }
          }
        } catch {}
      }
    }

    // Check additional drives D:\, E:\ for user data folders
    ['D:\\', 'E:\\'].forEach(drive => {
      try {
        if (fs.existsSync(drive)) {
          ['Vault', 'Documents', 'Personal', 'Projects'].forEach(sub => {
            const driveFolder = path.join(drive, sub);
            if (fs.existsSync(driveFolder) && fs.statSync(driveFolder).isDirectory()) {
              const norm = path.normalize(driveFolder);
              if (!seen.has(norm.toLowerCase())) {
                seen.add(norm.toLowerCase());
                discovered.push(norm);
              }
            }
          });
        }
      } catch {}
    });

    // Merge custom authorized folders from config
    if (Array.isArray(this.config.authorizedFolders)) {
      this.config.authorizedFolders.forEach(custom => {
        try {
          if (fs.existsSync(custom) && fs.statSync(custom).isDirectory()) {
            const norm = path.normalize(custom);
            if (!seen.has(norm.toLowerCase())) {
              seen.add(norm.toLowerCase());
              discovered.push(norm);
            }
          }
        } catch {}
      });
    }

    return discovered;
  }

  /**
   * Registers this Windows agent with the local/cloud server instance.
   */
  registerDevice() {
    try {
      const dev = this.db.registerDevice({
        deviceId: this.config.agentId,
        deviceName: this.config.deviceName,
        os: this.config.os,
        deviceType: this.config.deviceType,
        syncMode: this.config.syncMode
      });
      return dev;
    } catch (e) {
      console.warn(`[Agent] Device registration note:`, e.message);
      return null;
    }
  }

  /**
   * Starts the continuous background daemon.
   */
  startDaemon() {
    this.isRunning = true;
    console.log(`\n======================================================`);
    console.log(`⚡ DIGITAL MEMORY SEARCH ENGINE — WINDOWS DESKTOP AGENT`);
    console.log(`🖥️  Device: ${this.config.deviceName}`);
    console.log(`🆔 Agent ID: ${this.config.agentId}`);
    console.log(`🔒 Privacy Mode: ${this.config.syncMode.toUpperCase()}`);
    console.log(`======================================================\n`);

    this.registerDevice();
    const folders = this.discoverFolders();
    console.log(`[Agent] Discovered ${folders.length} authorized Windows folders:`);
    folders.forEach(f => {
      console.log(`   📂 ${f}`);
      this.db.addFolder(f);
      const watched = this.watcher.watchDirectory(f);
      if (watched) {
        console.log(`      -> Live continuous watcher attached.`);
      }
    });

    // Run initial scan
    console.log(`\n[Agent] Initiating baseline incremental index scan...`);
    this.scanFolders(folders);

    // Heartbeat loop & status dumping
    this.heartbeatInterval = setInterval(() => {
      if (!this.isRunning) return;
      this.dumpLiveStatus();
    }, 5000);

    this.dumpLiveStatus();

    // Handle graceful shutdown
    const shutdown = () => {
      console.log(`\n[Agent] Shutting down agent daemon gracefully...`);
      this.isRunning = false;
      if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
      this.watcher.stopAll();
      this.db.close();
      if (fs.existsSync(STATUS_FILE)) {
        try { fs.unlinkSync(STATUS_FILE); } catch {}
      }
      process.exit(0);
    };

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  }

  scanFolders(folders = null) {
    const targetFolders = folders || this.discoverFolders();
    let totalIndexed = 0;
    let totalScanned = 0;

    for (const folder of targetFolders) {
      if (this.isPaused) break;
      const res = this.indexer.indexDirectory(folder, (prog) => {
        this.currentProgress = prog;
      });
      if (res && res.indexedCount) totalIndexed += res.indexedCount;
      if (res && res.totalFiles) totalScanned += res.totalFiles;
    }

    const allFiles = this.db.getAllFiles();
    this.db.updateDeviceHeartbeat(this.config.agentId, allFiles.length, 'online');
    console.log(`[Agent] Scan complete. ${totalIndexed} files updated. Total index size: ${allFiles.length} files.`);
    this.dumpLiveStatus();
    return { totalIndexed, totalScanned, totalInIndex: allFiles.length };
  }

  pause() {
    this.isPaused = true;
    this.indexer.pause();
    this.dumpLiveStatus();
    console.log(`[Agent] Indexing paused.`);
    return { isPaused: true };
  }

  resume() {
    this.isPaused = false;
    this.indexer.resume();
    this.dumpLiveStatus();
    console.log(`[Agent] Indexing resumed.`);
    return { isPaused: false };
  }

  dumpLiveStatus() {
    const allFiles = this.db.getAllFiles();
    const folders = this.db.getFolders();
    const status = {
      agentId: this.config.agentId,
      deviceName: this.config.deviceName,
      os: this.config.os,
      isRunning: this.isRunning,
      isPaused: this.isPaused,
      syncMode: this.config.syncMode,
      filesIndexed: allFiles.length,
      foldersWatched: this.watcher.watchers.size,
      folders: folders.map(f => f.path),
      batteryStatus: this.batteryManager.getBatteryStatus(),
      lastHeartbeat: new Date().toISOString(),
      progress: this.currentProgress || this.indexer.getStatus().progress
    };

    try {
      fs.writeFileSync(STATUS_FILE, JSON.stringify(status, null, 2), 'utf8');
    } catch {}

    return status;
  }

  getStatus() {
    if (fs.existsSync(STATUS_FILE)) {
      try {
        return JSON.parse(fs.readFileSync(STATUS_FILE, 'utf8'));
      } catch {}
    }
    return this.dumpLiveStatus();
  }
}

// CLI Command Dispatcher
if (require.main === module) {
  const args = process.argv.slice(2);
  const agent = new DesktopAgent();

  if (args.includes('--status')) {
    const s = agent.getStatus();
    console.log(JSON.stringify(s, null, 2));
    process.exit(0);
  } else if (args.includes('--scan')) {
    const res = agent.scanFolders();
    console.log('Scan results:', res);
    process.exit(0);
  } else if (args.includes('--pause')) {
    agent.pause();
    process.exit(0);
  } else if (args.includes('--resume')) {
    agent.resume();
    process.exit(0);
  } else if (args.includes('--add-folder')) {
    const folderIdx = args.indexOf('--add-folder') + 1;
    const targetPath = args[folderIdx];
    if (targetPath) {
      agent.db.addFolder(targetPath);
      console.log(`Authorized new folder: ${targetPath}`);
    } else {
      console.error('Missing path for --add-folder');
    }
    process.exit(0);
  } else {
    // Default: Start daemon
    agent.startDaemon();
  }
}

module.exports = { DesktopAgent };

