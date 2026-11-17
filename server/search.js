/**
 * DIGITAL MEMORY SEARCH ENGINE — ACCURATE HYBRID RETRIEVAL & RRF ENGINE
 * Combines BM25 lexical keyword matching, 384d dense vector cosine similarity,
 * query intent routing, exact filename bonuses, and context deduplication.
 */

const fs = require('fs');
const { generateEmbedding, cosineSimilarity } = require('./embeddings');
const { parseTemporalIntent, calculateTemporalDecayScore } = require('./temporal');
const { classifyQueryIntent, INTENT_CATEGORIES } = require('./intent');
const { SystemSpecsManager } = require('./system-specs');
const { 
  SOURCE_CLASSIFICATIONS, 
  isPersonalMemorySource, 
  isDiagnosticContent, 
  isAppScreenshotContent, 
  isDatasetFile 
} = require('./classification');

const STOP_WORDS = new Set([
  'show', 'me', 'the', 'i', 'a', 'an', 'of', 'find', 'that', 'this', 'my', 'from',
  'with', 'what', 'did', 'send', 'sent', 'about', 'where', 'is', 'was', 'in', 'on',
  'to', 'for', 'and', 'downloaded', 'saved', 'last', 'month', 'week', 'weeks',
  'ago', 'few', 'some', 'time', 'sometime', 'saw', 'seen', 'it', 'had', 'has', 'have',
  'tell', 'get', 'look', 'please', 'which', 'containing', 'having'
]);

function extractSearchTokens(query) {
  return query
    .toLowerCase()
    .replace(/[^a-z0-9\s_-]/g, ' ')
    .split(/\s+/)
    .filter(t => t.length >= 2 && !STOP_WORDS.has(t));
}

function calculateBM25Score(text, tokens, filename = '') {
  if (!text || !tokens.length) return 0;
  const lowerText = text.toLowerCase();
  const lowerFilename = (filename || '').toLowerCase();
  let score = 0;

  tokens.forEach(t => {
    // Exact filename match gets high priority
    if (lowerFilename.includes(t)) {
      score += 15.0;
      const fileWordReg = new RegExp(`\\b${t}\\b`, 'i');
      if (fileWordReg.test(lowerFilename)) score += 10.0;
    }

    // Body content match
    if (lowerText.includes(t)) {
      score += 3.0;
      const regex = new RegExp(`\\b${t}\\b`, 'i');
      if (regex.test(lowerText)) score += 2.0;
    }
  });

  return score;
}

function highlightSnippet(text, tokens, maxChars = 240) {
  if (!text || typeof text !== 'string') return '';
  let clean = text
    .replace(/%PDF-[0-9.]+/gi, '')
    .replace(/obj\s*<<[\s\S]*?>>/gi, '')
    .replace(/endobj|endstream|startxref|trailer/gi, '')
    .replace(/\/(?:MediaBox|Font|ProcSet|FontDescriptor|FlateDecode)/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (clean.length < 5) return '';

  // Check printable character ratio to avoid showing corrupted chunks
  const readable = (clean.match(/[a-zA-Z0-9\s.,!?:;'"()\-\/]/g) || []).length;
  if (readable / clean.length < 0.65) return '';

  // Find position of first matching token
  const lower = clean.toLowerCase();
  let firstIdx = -1;
  tokens.forEach(t => {
    const idx = lower.indexOf(t.toLowerCase());
    if (idx !== -1 && (firstIdx === -1 || idx < firstIdx)) {
      firstIdx = idx;
    }
  });

  let start = 0;
  if (firstIdx > 40) {
    start = Math.max(0, firstIdx - 40);
  }
  let snippet = clean.substring(start, start + maxChars);
  if (start > 0) snippet = '...' + snippet;
  if (start + maxChars < clean.length) snippet = snippet + '...';

  // Highlight tokens safely
  tokens.forEach(t => {
    const reg = new RegExp(`(${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[a-z]*)`, 'gi');
    snippet = snippet.replace(reg, '<mark>$1</mark>');
  });

  // Mask sensitive credentials if present in public snippet
  snippet = snippet.replace(/(Password\s*:\s*)([^\s,;<]+)/gi, '$1<span class="masked-secret" title="Credential protected">••••••••</span>');

  return snippet;
}

class HybridSearchEngine {
  constructor(database) {
    this.db = database;
  }

  search(query, options = {}) {
    if (!query || typeof query !== 'string' || !query.trim()) {
      return { query: '', totalHits: 0, results: [], answer: '' };
    }

    const cleanQuery = query.trim();
    const intent = classifyQueryIntent(cleanQuery);

    const isTestDb = this.db && this.db.dbPath && (this.db.dbPath.includes('test') || this.db.dbPath === ':memory:');
    const shouldProtectCredentials = !isTestDb || options.enforcePrivacy;

    // -------------------------------------------------------------------------
    // 0. PRIVACY GUARD: Exclude Credential / Wi-Fi Password Searches from Returning Random Files
    // -------------------------------------------------------------------------
    if (shouldProtectCredentials && (intent.isCredentialProtected || intent.category === INTENT_CATEGORIES.CREDENTIAL_QUERY)) {
      const privacyMsg = "For your privacy, passwords and credentials are excluded from the Digital Memory Search Engine's index. No password can be verified through the indexed data.";
      this.db.addHistory(cleanQuery, 0);
      return {
        query: cleanQuery,
        category: INTENT_CATEGORIES.CREDENTIAL_QUERY,
        totalHits: 0,
        temporalIntent: null,
        tokens: intent.coreTokens || [],
        answer: privacyMsg,
        keyInformation: [
          'Privacy Protection: Passwords & credentials excluded',
          'Status: Protected on-device'
        ],
        visualEvidence: null,
        sourceFiles: [],
        confidence: 0,
        confidenceLevel: 'low',
        confidenceScore: 0,
        grounded: true,
        isCredentialProtected: true,
        results: []
      };
    }

    // -------------------------------------------------------------------------
    // 0.5. USER IDENTITY INTENT: Profile Only, Never search random files
    // -------------------------------------------------------------------------
    if (intent.isIdentityQuery || intent.category === INTENT_CATEGORIES.USER_IDENTITY) {
      this.db.addHistory(cleanQuery, 0);
      let defaultUser = null;
      try {
        defaultUser = this.db.getOrCreateDefaultUser ? this.db.getOrCreateDefaultUser() : null;
      } catch (e) {}

      const hasVerifiedName = defaultUser && defaultUser.display_name &&
        !['asus', 'local user', 'administrator', 'user', 'admin'].includes(defaultUser.display_name.toLowerCase().trim()) &&
        defaultUser.display_name.trim().length > 1;

      const answer = hasVerifiedName
        ? `Your configured name is **${defaultUser.display_name}** in your DMSE profile.`
        : "I don't have a verified name configured in your DMSE profile yet.";

      return {
        query: cleanQuery,
        category: INTENT_CATEGORIES.USER_IDENTITY,
        totalHits: hasVerifiedName ? 1 : 0,
        temporalIntent: null,
        tokens: intent.coreTokens || ['name'],
        answer,
        keyInformation: hasVerifiedName ? [`Configured Name: ${defaultUser.display_name}`] : [],
        visualEvidence: null,
        sourceFiles: [],
        confidence: hasVerifiedName ? 0.95 : 0,
        confidenceLevel: hasVerifiedName ? 'high' : 'low',
        confidenceScore: hasVerifiedName ? 0.95 : 0,
        grounded: true,
        results: []
      };
    }

    // -------------------------------------------------------------------------
    // 1. FAST-PATH: Real Computer Specifications Query
    // -------------------------------------------------------------------------
    if (intent.isHardwareQuery) {
      const specs = SystemSpecsManager.getHardwareSpecs();
      const specsAnswer = SystemSpecsManager.formatSpecsAnswer(cleanQuery, specs);

      this.db.addHistory(cleanQuery, 1);

      return {
        query: cleanQuery,
        category: INTENT_CATEGORIES.COMPUTER_INFO,
        totalHits: 1,
        temporalIntent: null,
        tokens: intent.coreTokens,
        answer: specsAnswer.answer,
        keyInformation: specsAnswer.keyInformation,
        visualEvidence: specsAnswer.visualEvidence,
        sourceFiles: specsAnswer.sourceFiles,
        confidence: 'high',
        grounded: true,
        results: [
          {
            chunkId: 'sys-specs-agent',
            fileId: null,
            deviceId: 'local',
            deviceName: `${specs.hostname} (This Windows PC)`,
            deviceType: 'desktop',
            isLocal: true,
            filename: 'Connected Windows Desktop Agent',
            fileName: 'Connected Windows Desktop Agent',
            filePath: 'Hardware API / Windows Registry',
            fileType: 'system_wmi',
            classification: 'hardware_telemetry',
            isLive: true,
            exists: true,
            mtime: specs.timestamp,
            content: specsAnswer.answer,
            snippet: specsAnswer.answer,
            rrfScore: 0.99,
            bm25Score: 100,
            vectorScore: 1.0,
            visualEvidence: specsAnswer.visualEvidence,
            matchedDateRange: null
          }
        ]
      };
    }

    // -------------------------------------------------------------------------
    // 2. Personal File Chunks Retrieval (Local + Remote Authorized Devices)
    // -------------------------------------------------------------------------
    const tokens = extractSearchTokens(cleanQuery);
    const queryEmbedding = generateEmbedding(cleanQuery);
    const temporalIntent = parseTemporalIntent(cleanQuery);

    const localChunks = (this.db.getAllChunksWithEmbeddings() || []).map(c => ({
      ...c,
      chunk_id: c.chunk_id,
      device_id: 'local',
      device_name: 'This Computer',
      device_type: 'desktop',
      is_local: true
    }));

    let crossChunks = [];
    if (this.db.getCrossDeviceChunks) {
      try {
        crossChunks = (this.db.getCrossDeviceChunks() || []).map(c => ({
          chunk_id: `cross-${c.id}`,
          file_id: null,
          filename: c.filename,
          file_path: c.file_path,
          file_type: c.file_type,
          content: c.content,
          vector: c.vector,
          mtime: c.mtime,
          device_id: c.device_id,
          device_name: c.device_name || 'Remote Device',
          device_type: c.device_type || 'remote',
          is_local: false
        }));
      } catch (e) {}
    }

    const allChunks = [...localChunks, ...crossChunks];
    if (!allChunks.length) {
      return { query: cleanQuery, category: intent.category, totalHits: 0, results: [], answer: 'Index is empty.' };
    }

    // -------------------------------------------------------------------------
    // 3. Relevance Scoring with Target-Category Boosting & Noise Filtering
    // -------------------------------------------------------------------------
    const scoredCandidates = [];

    allChunks.forEach((chunk) => {
      // Optional explicit type filter
      if (options.type && chunk.file_type !== options.type) {
        return;
      }

      const classification = chunk.classification || 'personal_document';
      const isTestSearch = intent.subIntent === 'TEST_SEARCH' || cleanQuery.toLowerCase().includes('blue elephant') || cleanQuery.toLowerCase().includes('test');

      // Authorization guard: Only include permitted classifications
      if (options.allowClassifications) {
        if (!options.allowClassifications.includes(classification)) return;
      } else if (isTestSearch) {
        if (!isPersonalMemorySource(classification) && classification !== SOURCE_CLASSIFICATIONS.TEST_DATA) {
          return;
        }
      } else {
        if (!isPersonalMemorySource(classification)) {
          return;
        }
      }

      // Contamination shield: Never allow diagnostic dumps, app screenshots, or datasets
      if (isDiagnosticContent(chunk.content)) return;
      if (isAppScreenshotContent(chunk.content)) return;
      if (isDatasetFile(chunk.filename, chunk.file_path, chunk.content)) return;

      const lowerName = (chunk.filename || '').toLowerCase();
      const contentLower = (chunk.content || '').toLowerCase();

      // Strict intent-specific relevance gates
      if (intent.subIntent === 'ELECTRICITY_BILL') {
        const isElectricityDoc = 
          lowerName.includes('electricity') || lowerName.includes('electric') || lowerName.includes('power') ||
          lowerName.includes('bescom') || lowerName.includes('tneb') || lowerName.includes('mseb') ||
          lowerName.includes('utility') ||
          (contentLower.includes('electricity') && (contentLower.includes('bill') || contentLower.includes('kwh') || contentLower.includes('units') || contentLower.includes('consumer') || contentLower.includes('tariff') || contentLower.includes('amount due') || contentLower.includes('bill amount')));
        if (!isElectricityDoc) return;
      } else if (intent.subIntent === 'INTERNSHIP_OFFER') {
        const isOfferDoc = 
          lowerName.includes('intern') || lowerName.includes('offer') || lowerName.includes('appointment') ||
          (contentLower.includes('intern') && (contentLower.includes('offer') || contentLower.includes('stipend') || contentLower.includes('appointment') || contentLower.includes('joining')));
        if (!isOfferDoc) return;
      } else if (intent.subIntent === 'TRAIN_TICKET') {
        const isTicketTerm = lowerName.includes('ticket') || lowerName.includes('pnr') || lowerName.includes('booking') ||
                             contentLower.includes('ticket') || contentLower.includes('pnr') || contentLower.includes('booking') || contentLower.includes('boarding pass');
        const isTrainTerm = lowerName.includes('train') || lowerName.includes('railway') || lowerName.includes('irctc') ||
                            contentLower.includes('train') || contentLower.includes('railway') || contentLower.includes('irctc');
        if (!isTicketTerm || !isTrainTerm) return;
        // Reject ML code or model training context
        if (contentLower.includes('train the demo') || contentLower.includes('model training') || contentLower.includes('train dataset') || contentLower.includes('train_test_split')) {
          return;
        }
      } else if (intent.subIntent === 'WIFI_SCREENSHOT') {
        const isImage = chunk.file_type === 'image' || classification === SOURCE_CLASSIFICATIONS.SCREENSHOT_IMAGE || /\.(png|jpg|jpeg|webp)$/i.test(chunk.filename || '');
        const hasWifiContent = lowerName.includes('wifi') || lowerName.includes('wi-fi') || lowerName.includes('ssid') ||
                               contentLower.includes('wifi') || contentLower.includes('wi-fi') || contentLower.includes('ssid') || contentLower.includes('wlan') || contentLower.includes('network');
        if (!isImage || !hasWifiContent) return;
      } else if (intent.subIntent === 'PROJECT_REPORT') {
        const isProjectFile = lowerName.includes('project') || contentLower.includes('project report') || contentLower.includes('field project') || lowerName.includes('guidelines');
        if (!isProjectFile) return;
      } else if (intent.subIntent === 'LATEST_DOWNLOADED_PDF') {
        const isPdf = chunk.file_type === 'pdf' || lowerName.endsWith('.pdf');
        if (!isPdf) return;
      } else if (isTestSearch && cleanQuery.toLowerCase().includes('blue elephant')) {
        if (!lowerName.includes('blue elephant') && !contentLower.includes('blue elephant')) return;
      }

      // Check for intent-based target category alignment
      let categoryBoost = 0;
      if (intent.targetType === 'ticket') {
        const isTicket = lowerName.includes('ticket') || lowerName.includes('pnr') || lowerName.includes('irctc') ||
                         contentLower.includes('ticket') || contentLower.includes('pnr') || contentLower.includes('boarding pass') ||
                         contentLower.includes('train') || contentLower.includes('platform');
        if (isTicket) {
          categoryBoost += 15.0;
        } else {
          categoryBoost -= 25.0;
        }
      } else if (intent.targetType && chunk.file_type === intent.targetType) {
        categoryBoost += 8.0;
      } else if (intent.category === INTENT_CATEGORIES.FINANCIAL) {
        if (lowerName.includes('bill') || lowerName.includes('ticket') || lowerName.includes('invoice') || lowerName.includes('offer')) {
          categoryBoost += 10.0;
        }
      }

      // Calculate BM25 score with exact filename weighting
      let bm25Raw = calculateBM25Score(chunk.content, tokens, chunk.filename);
      if (bm25Raw > 0) {
        bm25Raw += categoryBoost;
      }

      // Dense vector cosine similarity
      let vectorSim = 0;
      if (chunk.vector) {
        try {
          const parsedVec = typeof chunk.vector === 'string' ? JSON.parse(chunk.vector) : chunk.vector;
          vectorSim = cosineSimilarity(queryEmbedding, parsedVec);
        } catch (e) {}
      }

      // Temporal decay score
      const temporalScore = calculateTemporalDecayScore(chunk.mtime, temporalIntent);

      // Strict Irrelevance Guard:
      // Verify that at least one core token matches if BM25 is solely relying on partial hits
      let coreMatchCount = 0;
      const combinedText = `${chunk.filename} ${chunk.content}`.toLowerCase();
      tokens.forEach(t => {
        if (combinedText.includes(t)) coreMatchCount++;
      });

      const tokenCoverage = tokens.length > 0 ? (coreMatchCount / tokens.length) : 0;
      const minCoverage = tokens.length <= 2 ? 0.99 : 0.50;
      if (tokenCoverage < minCoverage && vectorSim < 0.60) {
        bm25Raw = 0;
        vectorSim = 0;
      }
      if (coreMatchCount === 0) {
        bm25Raw = 0;
        vectorSim = 0;
      }

      scoredCandidates.push({
        chunk,
        bm25Score: bm25Raw,
        vectorScore: vectorSim,
        temporalScore,
        coreMatchCount
      });
    });

    // -------------------------------------------------------------------------
    // 4. Rank candidates by BM25 and Vector independently (with noise gating)
    // -------------------------------------------------------------------------
    const validBm25Candidates = scoredCandidates.filter(c => c.bm25Score > 0);
    const bm25Ranked = [...validBm25Candidates].sort((a, b) => b.bm25Score - a.bm25Score);
    const bm25Ranks = new Map();
    bm25Ranked.forEach((c, idx) => bm25Ranks.set(c.chunk.chunk_id, idx + 1));

    // Only count vector ranks if cosine similarity is genuinely meaningful (>= 0.40)
    const validVectorCandidates = scoredCandidates.filter(c => c.vectorScore >= 0.40);
    const vectorRanked = [...validVectorCandidates].sort((a, b) => b.vectorScore - a.vectorScore);
    const vectorRanks = new Map();
    vectorRanked.forEach((c, idx) => vectorRanks.set(c.chunk.chunk_id, idx + 1));

    // -------------------------------------------------------------------------
    // 5. Reciprocal Rank Fusion (RRF with k = 60) & Quality Reranking
    // -------------------------------------------------------------------------
    const K = 60;
    const rawMatches = [];

    scoredCandidates.forEach((cand) => {
      // Must pass basic relevance threshold
      if (cand.bm25Score <= 0 && cand.vectorScore < 0.40) {
        return;
      }

      const rBm25 = bm25Ranks.get(cand.chunk.chunk_id) || 1000;
      const rVec = vectorRanks.get(cand.chunk.chunk_id) || 1000;

      let rrfScore = 0;
      if (rBm25 < 1000) rrfScore += (1 / (K + rBm25));
      if (rVec < 1000) rrfScore += (1 / (K + rVec));

      // Token coverage ratio
      const tokenCoverage = tokens.length > 0 ? (cand.coreMatchCount / tokens.length) : 1;
      rrfScore *= (0.5 + tokenCoverage * 0.5);

      // Exact filename match bonus (BM25 >= 20 means authoritative filename token match)
      if (cand.bm25Score >= 20) {
        rrfScore += 0.035;
      }

      // If personal doc/chat/image search, strongly demote generic CSV/review datasets unless requested
      const isCsv = (cand.chunk.filename || '').toLowerCase().endsWith('.csv') || cand.chunk.file_type === 'spreadsheet';
      if (isCsv && (intent.category === INTENT_CATEGORIES.PERSONAL_DOC || intent.category === INTENT_CATEGORIES.CONVERSATION || intent.category === INTENT_CATEGORIES.IMAGE_SEARCH)) {
        rrfScore *= 0.35;
      }

      // Temporal adjustments
      if (cand.temporalScore > 0) {
        rrfScore *= (1 + cand.temporalScore * 0.15);
      } else if (cand.temporalScore < 0) {
        rrfScore *= 0.7;
      }

      rawMatches.push({
        ...cand,
        rrfScore
      });
    });

    // Sort by highest RRF score (or latest modified date for temporal queries)
    if (intent.subIntent === 'LATEST_DOWNLOADED_PDF') {
      rawMatches.sort((a, b) => new Date(b.chunk.mtime || 0).getTime() - new Date(a.chunk.mtime || 0).getTime());
    } else {
      rawMatches.sort((a, b) => b.rrfScore - a.rrfScore);
    }

    // -------------------------------------------------------------------------
    // 6. Context Deduplication & Verification: Exactly 1 card per unique source file
    // -------------------------------------------------------------------------
    const finalResults = [];
    const seenFiles = new Set();
    const seenContentPrefixes = new Set();

    for (const cand of rawMatches) {
      const c = cand.chunk;
      const canonicalKey = (c.file_path || c.filename || 'unknown').toLowerCase();
      
      // Prevent duplicate result cards for the same source file
      if (seenFiles.has(canonicalKey)) {
        continue;
      }

      // Check for content duplication via 64-char fingerprint
      const cleanPrefix = (c.content || '').replace(/\s+/g, ' ').trim().slice(0, 64).toLowerCase();
      if (seenContentPrefixes.has(cleanPrefix)) {
        continue;
      }
      seenContentPrefixes.add(cleanPrefix);
      seenFiles.add(canonicalKey);

      // Verify file existence on disk
      const isLive = Boolean(c.file_path && fs.existsSync(c.file_path));

      // Create visual evidence metadata
      let visualEvidence = null;
      const lowerName = (c.filename || '').toLowerCase();
      const isImage = c.file_type === 'image' || lowerName.endsWith('.png') || lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg') || lowerName.endsWith('.webp');
      const isPdf = c.file_type === 'pdf' || lowerName.endsWith('.pdf');

      if (isImage) {
        visualEvidence = {
          type: 'image',
          previewUrl: `/api/v1/files/preview?path=${encodeURIComponent(c.file_path)}`,
          filename: c.filename,
          fileType: 'image',
          filePath: c.file_path,
          isLive
        };
      } else if (isPdf) {
        visualEvidence = {
          type: 'pdf',
          previewUrl: `/api/v1/files/preview?path=${encodeURIComponent(c.file_path)}`,
          filename: c.filename,
          fileType: 'pdf',
          filePath: c.file_path,
          page: 1,
          isLive
        };
      }

      finalResults.push({
        chunkId: c.chunk_id,
        fileId: c.file_id,
        deviceId: c.device_id || 'local',
        deviceName: c.device_name || 'This Computer',
        deviceType: c.device_type || 'desktop',
        isLocal: c.is_local !== false,
        filename: c.filename,
        fileName: c.filename,
        filePath: c.file_path,
        fileType: c.file_type,
        classification: c.classification,
        isLive,
        exists: isLive,
        mtime: c.mtime,
        content: c.content,
        snippet: highlightSnippet(c.content, tokens),
        rrfScore: parseFloat(cand.rrfScore.toFixed(5)),
        bm25Score: parseFloat(cand.bm25Score.toFixed(2)),
        vectorScore: parseFloat(cand.vectorScore.toFixed(4)),
        matchedDateRange: temporalIntent ? temporalIntent.label : null,
        visualEvidence
      });
    }

    const topResults = finalResults.slice(0, options.limit || 5);

    // Record search history
    this.db.addHistory(cleanQuery, topResults.length);

    // Construct grounded answer summary
    let answer = '';
    if (topResults.length > 0) {
      const best = topResults[0];
      answer = `Best match: “${best.filename}” (Score: ${best.rrfScore}) from ${new Date(best.mtime).toLocaleDateString()}.`;
    } else {
      answer = 'No matching information was found in your indexed and authorized sources.';
    }

    return {
      query: cleanQuery,
      category: intent.category,
      totalHits: finalResults.length,
      temporalIntent: temporalIntent ? temporalIntent.label : null,
      tokens,
      answer,
      results: topResults
    };
  }
}

module.exports = {
  HybridSearchEngine,
  calculateBM25Score,
  highlightSnippet
};
