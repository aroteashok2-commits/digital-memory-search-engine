/**
 * DIGITAL MEMORY SEARCH ENGINE — UNIFIED PARSER DISPATCHER
 * Routes files to specialized parsers and ensures corrupted/unsupported files fail safely.
 */

const crypto = require('node:crypto');
const path = require('path');
const { parseTextFile } = require('./text');
const { parsePdfBuffer } = require('./pdf');
const { parseImageBuffer } = require('./ocr');
const { parseWhatsAppExport } = require('./whatsapp');
const { parseOfficeDocument } = require('./office');

function calculateBufferHash(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

async function parseFile({ buffer, filename, filePath, mimeType }) {
  const ext = path.extname(filename).toLowerCase().replace('.', '');
  const hash = calculateBufferHash(buffer);

  try {
    // 1. WhatsApp Chat Exports
    if (ext === 'txt' && (filename.toLowerCase().includes('chat') || filename.toLowerCase().includes('whatsapp'))) {
      const parsed = parseWhatsAppExport(buffer.toString('utf8'), filename);
      return { ...parsed, hash, status: 'ok' };
    }

    // 2. Plain Text and Markdown
    if (['txt', 'md', 'markdown', 'json'].includes(ext)) {
      const parsed = parseTextFile(buffer.toString('utf8'), filename);
      return { ...parsed, hash, status: 'ok' };
    }

    // 3. PDFs
    if (ext === 'pdf') {
      const parsed = await parsePdfBuffer(buffer, filename);
      return { ...parsed, hash, status: parsed.status || (parsed.error ? 'error' : 'ok') };
    }

    // 4. Images & Screenshots
    if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
      const parsed = parseImageBuffer(buffer, filename, filePath);
      return { ...parsed, hash, status: parsed.error ? 'error' : 'ok' };
    }

    // 5. Office Documents (DOCX, DOC, XLSX, XLS, PPTX, PPT, CSV)
    if (['docx', 'doc', 'xlsx', 'xls', 'csv', 'pptx', 'ppt'].includes(ext)) {
      const parsed = parseOfficeDocument(buffer, filename);
      return { ...parsed, hash, status: parsed.error ? 'error' : 'ok' };
    }

    // 6. Unsupported File Type Fallback (Never crash)
    return {
      filename,
      type: 'unsupported',
      extractedText: '',
      chunks: [],
      hash,
      status: 'unsupported',
      error: `Unsupported file extension .${ext}`
    };
  } catch (err) {
    return {
      filename,
      type: 'corrupted',
      extractedText: '',
      chunks: [],
      hash,
      status: 'corrupted',
      error: `Parsing failed: ${err.message}`
    };
  }
}

module.exports = {
  parseFile,
  calculateBufferHash
};

