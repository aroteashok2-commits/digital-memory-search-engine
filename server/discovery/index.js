/**
 * DIGITAL MEMORY SEARCH ENGINE — MULTI-SOURCE DISCOVERY ADAPTERS
 * Phase 04: Universal discovery across Windows filesystem, external drives,
 * browser bookmarks (Chrome/Edge/Brave), Calendar (.ics), chat exports, and hardware telemetry.
 */

const os = require('os');
const fs = require('fs');
const path = require('path');
const { SystemSpecsManager } = require('../system-specs');

class MultiSourceDiscovery {
  constructor(db) {
    this.db = db;
  }

  /**
   * Run full discovery across all system sources and update data_sources registry.
   */
  discoverAllSources(userId = null) {
    const uid = userId || this.db.getOrCreateDefaultUser().id;
    const results = {
      windowsFolders: this.discoverWindowsFolders(uid),
      externalDrives: this.discoverExternalDrives(uid),
      browserBookmarks: this.discoverBrowserBookmarks(uid),
      calendarExports: this.discoverCalendarExports(uid),
      hardwareTelemetry: this.discoverHardwareTelemetry(uid)
    };
    return results;
  }

  /**
   * 1. Windows Standard and Cloud-Synced Folders
   */
  discoverWindowsFolders(userId = 1) {
    const home = os.homedir();
    const candidateFolders = [
      { key: 'win_desktop', name: 'Desktop', path: path.join(home, 'Desktop'), type: 'windows_desktop' },
      { key: 'onedrive_desktop', name: 'OneDrive Desktop', path: path.join(home, 'OneDrive', 'Desktop'), type: 'windows_desktop' },
      { key: 'win_documents', name: 'Documents', path: path.join(home, 'Documents'), type: 'windows_documents' },
      { key: 'onedrive_documents', name: 'OneDrive Documents', path: path.join(home, 'OneDrive', 'Documents'), type: 'windows_documents' },
      { key: 'win_downloads', name: 'Downloads', path: path.join(home, 'Downloads'), type: 'windows_downloads' },
      { key: 'win_pictures', name: 'Pictures', path: path.join(home, 'Pictures'), type: 'windows_pictures' },
      { key: 'onedrive_pictures', name: 'OneDrive Pictures', path: path.join(home, 'OneDrive', 'Pictures'), type: 'windows_pictures' }
    ];

    const discovered = [];
    candidateFolders.forEach(c => {
      let isAvailable = false;
      let itemsCount = 0;
      try {
        if (fs.existsSync(c.path)) {
          isAvailable = true;
          // Fast shallow count of accessible items
          try {
            itemsCount = fs.readdirSync(c.path).length;
          } catch (e) {
            itemsCount = 0;
          }
        }
      } catch (e) {
        isAvailable = false;
      }

      if (isAvailable) {
        const src = this.db.upsertDataSource({
          userId,
          sourceKey: c.key,
          sourceType: c.type,
          name: c.name,
          pathOrUri: c.path,
          status: 'available',
          available: 1,
          permissionsGranted: 1,
          itemsCount
        });
        discovered.push(src);
      }
    });

    return discovered;
  }

  /**
   * 2. Removable and External Storage Drives
   */
  discoverExternalDrives(userId = 1) {
    if (process.platform !== 'win32') return [];
    const drives = ['D:\\', 'E:\\', 'F:\\', 'G:\\'];
    const discovered = [];

    drives.forEach(drive => {
      let available = false;
      let count = 0;
      try {
        if (fs.existsSync(drive)) {
          available = true;
          try { count = fs.readdirSync(drive).length; } catch (e) {}
        }
      } catch (e) {}

      if (available) {
        const src = this.db.upsertDataSource({
          userId,
          sourceKey: `ext_drive_${drive[0].toLowerCase()}`,
          sourceType: 'external_drive',
          name: `Removable Storage (${drive})`,
          pathOrUri: drive,
          status: 'mounted',
          available: 1,
          permissionsGranted: 1,
          itemsCount: count
        });
        discovered.push(src);
      }
    });

    return discovered;
  }

  /**
   * 3. Browser Bookmarks & Digital History (Chrome, Edge, Brave)
   */
  discoverBrowserBookmarks(userId = 1) {
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    const browserProfiles = [
      {
        browser: 'Google Chrome',
        sourceKey: 'chrome_bookmarks',
        file: path.join(localAppData, 'Google', 'Chrome', 'User Data', 'Default', 'Bookmarks')
      },
      {
        browser: 'Microsoft Edge',
        sourceKey: 'edge_bookmarks',
        file: path.join(localAppData, 'Microsoft', 'Edge', 'User Data', 'Default', 'Bookmarks')
      },
      {
        browser: 'Brave Browser',
        sourceKey: 'brave_bookmarks',
        file: path.join(localAppData, 'BraveSoftware', 'Brave-Browser', 'User Data', 'Default', 'Bookmarks')
      }
    ];

    const discovered = [];
    browserProfiles.forEach(bp => {
      let exists = false;
      let bookmarksList = [];

      try {
        if (fs.existsSync(bp.file)) {
          exists = true;
          bookmarksList = this.parseBookmarksFile(bp.file);
        }
      } catch (e) {}

      const src = this.db.upsertDataSource({
        userId,
        sourceKey: bp.sourceKey,
        sourceType: 'browser_bookmarks',
        name: `${bp.browser} Bookmarks`,
        pathOrUri: bp.file,
        status: exists ? 'available' : 'unavailable',
        available: exists ? 1 : 0,
        permissionsGranted: 1,
        itemsCount: bookmarksList.length
      });

      discovered.push({ ...src, bookmarksCount: bookmarksList.length, bookmarks: bookmarksList });
    });

    return discovered;
  }

  /**
   * Helper to parse Chrome/Edge/Brave Bookmarks JSON safely.
   */
  parseBookmarksFile(filePath) {
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const data = JSON.parse(raw);
      const bookmarks = [];

      function traverse(node, folder = '') {
        if (!node) return;
        if (node.type === 'url') {
          bookmarks.push({
            name: node.name,
            url: node.url,
            folder: folder || 'Root',
            dateAdded: node.date_added
          });
        } else if (node.type === 'folder' && node.children) {
          const currentFolder = folder ? `${folder} / ${node.name}` : node.name;
          node.children.forEach(c => traverse(c, currentFolder));
        }
      }

      if (data.roots) {
        if (data.roots.bookmark_bar) traverse(data.roots.bookmark_bar, 'Bookmarks Bar');
        if (data.roots.other) traverse(data.roots.other, 'Other Bookmarks');
        if (data.roots.synced) traverse(data.roots.synced, 'Mobile Bookmarks');
      }

      return bookmarks;
    } catch (e) {
      return [];
    }
  }

  /**
   * 4. Calendar .ICS Export Discovery
   */
  discoverCalendarExports(userId = 1) {
    const folders = this.db.getFolders().map(f => f.path);
    const icsFiles = [];

    folders.forEach(folderPath => {
      try {
        if (!fs.existsSync(folderPath)) return;
        const entries = fs.readdirSync(folderPath, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.isFile() && entry.name.toLowerCase().endsWith('.ics')) {
            icsFiles.push(path.join(folderPath, entry.name));
          }
        }
      } catch (e) {}
    });

    const discovered = [];
    icsFiles.forEach(file => {
      const filename = path.basename(file);
      const events = this.parseIcsFile(file);

      const src = this.db.upsertDataSource({
        userId,
        sourceKey: `calendar_ics_${path.basename(file, '.ics').toLowerCase()}`,
        sourceType: 'calendar_ics',
        name: `iCalendar (${filename})`,
        pathOrUri: file,
        status: 'available',
        available: 1,
        permissionsGranted: 1,
        itemsCount: events.length
      });

      discovered.push({ ...src, eventsCount: events.length, events });
    });

    return discovered;
  }

  /**
   * Helper to parse iCalendar (.ics) files into structured events.
   */
  parseIcsFile(filePath) {
    try {
      const content = fs.readFileSync(filePath, 'utf8');
      const lines = content.split(/\r?\n/);
      const events = [];
      let currentEvent = null;

      lines.forEach(line => {
        const trimmed = line.trim();
        if (trimmed === 'BEGIN:VEVENT') {
          currentEvent = {};
        } else if (trimmed === 'END:VEVENT') {
          if (currentEvent && currentEvent.summary) {
            events.push(currentEvent);
          }
          currentEvent = null;
        } else if (currentEvent) {
          if (trimmed.startsWith('SUMMARY:')) {
            currentEvent.summary = trimmed.substring(8);
          } else if (trimmed.startsWith('DTSTART')) {
            currentEvent.startDate = trimmed.split(':').pop();
          } else if (trimmed.startsWith('DTEND')) {
            currentEvent.endDate = trimmed.split(':').pop();
          } else if (trimmed.startsWith('LOCATION:')) {
            currentEvent.location = trimmed.substring(9);
          } else if (trimmed.startsWith('DESCRIPTION:')) {
            currentEvent.description = trimmed.substring(12);
          } else if (trimmed.startsWith('RRULE:')) {
            currentEvent.recurrence = trimmed.substring(6);
          }
        }
      });

      return events;
    } catch (e) {
      return [];
    }
  }

  /**
   * 5. Hardware Telemetry Source (Local Workstation Agent)
   */
  discoverHardwareTelemetry(userId = 1) {
    const specs = SystemSpecsManager.getHardwareSpecs();
    const src = this.db.upsertDataSource({
      userId,
      sourceKey: 'windows_hardware_agent',
      sourceType: 'hardware_agent',
      name: `Local Hardware Agent (${specs.manufacturer} ${specs.model})`,
      pathOrUri: 'System Telemetry / Windows WMI & Registry',
      status: 'active',
      available: 1,
      permissionsGranted: 1,
      itemsCount: 7
    });

    return [src];
  }
}

module.exports = { MultiSourceDiscovery };
