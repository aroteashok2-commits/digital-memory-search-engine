/**
 * DIGITAL MEMORY SEARCH ENGINE — SOURCE CLASSIFIER & CONTAMINATION SHIELD
 * Categorizes all files and candidates into strict, non-overlapping classifications.
 * Prevents diagnostic files, server logs, test fixtures, and scraped datasets from
 * leaking into personal memory answers.
 */

const path = require('path');

const SOURCE_CLASSIFICATIONS = {
  PERSONAL_DOCUMENT: 'personal_document',
  SCREENSHOT_IMAGE: 'screenshot_image',
  COMMUNICATION: 'communication',
  NOTE: 'note',
  PROJECT_FILE: 'project_file',
  DIAGNOSTIC: 'diagnostic',
  LOG: 'log',
  TEST_DATA: 'test_data',
  DATASET: 'dataset'
};

/**
 * Human-readable labels for source classifications.
 */
const CLASSIFICATION_LABELS = {
  [SOURCE_CLASSIFICATIONS.PERSONAL_DOCUMENT]: 'Personal Document',
  [SOURCE_CLASSIFICATIONS.SCREENSHOT_IMAGE]: 'Screenshot / Image',
  [SOURCE_CLASSIFICATIONS.COMMUNICATION]: 'Communication / Chat',
  [SOURCE_CLASSIFICATIONS.NOTE]: 'Personal Note',
  [SOURCE_CLASSIFICATIONS.PROJECT_FILE]: 'Project / Code File',
  [SOURCE_CLASSIFICATIONS.DIAGNOSTIC]: 'Diagnostic / System Dump',
  [SOURCE_CLASSIFICATIONS.LOG]: 'Application / Server Log',
  [SOURCE_CLASSIFICATIONS.TEST_DATA]: 'Test Fixture / Mock Data',
  [SOURCE_CLASSIFICATIONS.DATASET]: 'Machine Learning Dataset'
};

/**
 * Checks whether content contains diagnostic or terminal markers.
 */
function isDiagnosticContent(content) {
  if (!content || typeof content !== 'string') return false;
  const lower = content.toLowerCase();

  return (
    content.includes('Windows PowerShell transcript') ||
    content.includes('TerminatingError(') ||
    content.includes('PS C:\\') ||
    content.includes('RunAs User: DESKTOP-') ||
    content.includes('-UseBasicParsing parameter for safe HTML parsing') ||
    lower.includes('error: operation cancelled due to security concerns') ||
    lower.includes('stacktrace:') ||
    lower.includes('exception in thread') ||
    lower.includes('node:internal/modules')
  );
}

/**
 * Checks whether text originates from an application screenshot of DMSE itself.
 */
function isAppScreenshotContent(content) {
  if (!content || typeof content !== 'string') return false;
  const lower = content.toLowerCase();

  const dmseMarkers = [
    'digital memory search engine',
    'search personal memory',
    'grounded synthesis',
    'air-gapped privacy',
    'dense semantic vector search',
    'reciprocal rank fusion',
    'connected windows desktop agent',
    'source attribution:',
    'quacxsuggesnons'
  ];

  let matches = 0;
  for (const marker of dmseMarkers) {
    if (lower.includes(marker)) matches++;
  }
  return matches >= 2;
}

/**
 * Checks whether a file is a machine learning dataset or mass scraped review CSV.
 */
function isDatasetFile(filename, filePath, content) {
  const lowerName = (filename || '').toLowerCase();
  const lowerPath = (filePath || '').toLowerCase();

  if (lowerName === 'dataset-sa.csv' || lowerName.includes('dataset') || lowerPath.includes('masterclass vector')) {
    return true;
  }

  if (lowerName.endsWith('.csv') || lowerName.endsWith('.tsv')) {
    if (content) {
      // Check for ecommerce review pattern or large tabular sentiment row format
      if (
        content.includes(',positive "') ||
        content.includes(',negative "') ||
        content.includes(',neutral "') ||
        content.includes('BLDC Motor with Remote') ||
        content.includes('Desert Air Cooler')
      ) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Classifies a source file into one of the designated categories.
 */
function classifySource(filename = '', filePath = '', content = '', fileType = '') {
  const normPath = (filePath || '').replace(/\\/g, '/').toLowerCase();
  const lowerName = (filename || path.basename(filePath || '')).toLowerCase();
  const ext = path.extname(lowerName);

  // 1. TEST DATA
  if (
    normPath.includes('/test/') ||
    normPath.includes('/test_') ||
    normPath.includes('sandbox_test') ||
    normPath.includes('test_accuracy') ||
    lowerName.startsWith('test-') ||
    lowerName.startsWith('test_') ||
    lowerName === 'dmse-test-document.txt'
  ) {
    return SOURCE_CLASSIFICATIONS.TEST_DATA;
  }

  // 2. DIAGNOSTIC FILES (Terminal transcripts, dumps, or app screenshots)
  if (
    lowerName.includes('diagnostic') ||
    lowerName.includes('dmse-diagnostic') ||
    lowerName.includes('crashdump') ||
    lowerName.includes('error_log') ||
    isDiagnosticContent(content) ||
    isAppScreenshotContent(content)
  ) {
    return SOURCE_CLASSIFICATIONS.DIAGNOSTIC;
  }

  // 3. LOGS
  if (
    ext === '.log' ||
    ext === '.jsonl' ||
    normPath.includes('/logs/') ||
    normPath.includes('/.system_generated/') ||
    lowerName.includes('transcript.jsonl')
  ) {
    return SOURCE_CLASSIFICATIONS.LOG;
  }

  // 4. MACHINE LEARNING / SCRAPED DATASETS
  if (isDatasetFile(lowerName, normPath, content)) {
    return SOURCE_CLASSIFICATIONS.DATASET;
  }

  // 5. PROJECT FILES (Code repositories, configurations, build artifacts)
  const projectFilenames = new Set([
    'package.json',
    'package-lock.json',
    'requirements.txt',
    'tsconfig.json',
    'build.gradle.kts',
    'settings.gradle.kts',
    'gemfile',
    'dockerfile'
  ]);

  const codeExts = new Set([
    '.js', '.ts', '.jsx', '.tsx', '.py', '.java', '.kt', '.kts',
    '.cpp', '.c', '.h', '.cs', '.go', '.rs', '.html', '.css',
    '.scss', '.json', '.xml', '.yaml', '.yml', '.sh', '.bat', '.ps1'
  ]);

  if (
    projectFilenames.has(lowerName) ||
    normPath.includes('/node_modules/') ||
    normPath.includes('/sanket_final_work/') ||
    normPath.includes('/nxtexpress/') ||
    (codeExts.has(ext) && !normPath.includes('desktop') && !normPath.includes('documents'))
  ) {
    return SOURCE_CLASSIFICATIONS.PROJECT_FILE;
  }

  // 6. COMMUNICATIONS (WhatsApp exports, chat transcripts)
  if (
    lowerName.includes('whatsapp') ||
    lowerName.includes('chat') ||
    /\[\d{1,2}\/\d{1,2}\/\d{2,4}/.test(content) ||
    /\d{1,2}\/\d{1,2}\/\d{2,4},\s*\d{1,2}:\d{2}/.test(content)
  ) {
    return SOURCE_CLASSIFICATIONS.COMMUNICATION;
  }

  // 7. NOTES
  if (ext === '.md' || ext === '.markdown' || lowerName.endsWith('.note')) {
    return SOURCE_CLASSIFICATIONS.NOTE;
  }

  // 8. SCREENSHOTS & IMAGES
  const imgExts = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif', '.tiff', '.ico', '.svg']);
  if (fileType === 'image' || imgExts.has(ext)) {
    return SOURCE_CLASSIFICATIONS.SCREENSHOT_IMAGE;
  }

  // 9. PERSONAL DOCUMENTS (PDF, DOCX, DOC, PPTX, TXT notes)
  const docExts = new Set(['.pdf', '.docx', '.doc', '.pptx', '.ppt', '.xlsx', '.xls', '.odt', '.rtf', '.txt']);
  if (fileType === 'pdf' || fileType === 'document' || fileType === 'presentation' || docExts.has(ext)) {
    return SOURCE_CLASSIFICATIONS.PERSONAL_DOCUMENT;
  }

  // Default fallback
  return SOURCE_CLASSIFICATIONS.PERSONAL_DOCUMENT;
}

/**
 * Checks whether a classification is safe and relevant for general personal memory answers.
 */
function isPersonalMemorySource(classification) {
  return (
    classification === SOURCE_CLASSIFICATIONS.PERSONAL_DOCUMENT ||
    classification === SOURCE_CLASSIFICATIONS.SCREENSHOT_IMAGE ||
    classification === SOURCE_CLASSIFICATIONS.COMMUNICATION ||
    classification === SOURCE_CLASSIFICATIONS.NOTE
  );
}

module.exports = {
  SOURCE_CLASSIFICATIONS,
  CLASSIFICATION_LABELS,
  classifySource,
  isPersonalMemorySource,
  isDiagnosticContent,
  isAppScreenshotContent,
  isDatasetFile
};

