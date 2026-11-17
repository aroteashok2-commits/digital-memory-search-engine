/**
 * DIGITAL MEMORY SEARCH ENGINE — OFFICE & SPREADSHEET PARSER
 * Extracts paragraphs, tables, and structured data from DOCX, XLSX, PPTX, and CSV.
 * Uses 100% native Node.js PKZIP and zlib deflate decompression without external dependencies.
 */

const zlib = require('node:zlib');
const { chunkText } = require('./text');

/**
 * Extracts and decompresses zip entries from a PKZIP buffer (DOCX, XLSX, PPTX).
 */
function readZipEntries(buffer) {
  const entries = new Map();
  if (!buffer || buffer.length < 30) return entries;

  let offset = 0;
  const len = buffer.length;

  while (offset < len - 30) {
    // Look for PK\x03\x04 signature
    if (buffer[offset] === 0x50 && buffer[offset + 1] === 0x4B && buffer[offset + 2] === 0x03 && buffer[offset + 3] === 0x04) {
      const compressionMethod = buffer.readUInt16LE(offset + 8);
      const compressedSize = buffer.readUInt32LE(offset + 18);
      const uncompressedSize = buffer.readUInt32LE(offset + 22);
      const fileNameLen = buffer.readUInt16LE(offset + 26);
      const extraLen = buffer.readUInt16LE(offset + 28);

      const fileNameStart = offset + 30;
      const dataStart = fileNameStart + fileNameLen + extraLen;

      if (dataStart + compressedSize > len) break;

      const fileName = buffer.toString('utf8', fileNameStart, fileNameStart + fileNameLen);
      const compressedData = buffer.subarray(dataStart, dataStart + compressedSize);

      try {
        let decompressed = null;
        if (compressionMethod === 0) {
          // Stored (no compression)
          decompressed = compressedData;
        } else if (compressionMethod === 8) {
          // Deflated (standard ZIP compression)
          decompressed = zlib.inflateRawSync(compressedData);
        }

        if (decompressed) {
          entries.set(fileName, decompressed.toString('utf8'));
        }
      } catch {
        // Continue parsing next entry
      }

      offset = dataStart + compressedSize;
    } else {
      offset++;
    }
  }

  return entries;
}

/**
 * Parses DOCX XML structure, preserving paragraphs and tables.
 */
function parseDocxXml(xml) {
  if (!xml) return '';
  const paragraphs = [];

  // Split on paragraph boundaries <w:p>
  const pRegex = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
  let pMatch;
  while ((pMatch = pRegex.exec(xml)) !== null) {
    const pContent = pMatch[1];

    // Extract all text nodes <w:t> inside this paragraph
    const tRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g;
    let textPieces = [];
    let tMatch;
    while ((tMatch = tRegex.exec(pContent)) !== null) {
      textPieces.push(tMatch[1]);
    }

    const pText = textPieces.join('').trim();
    if (pText) {
      paragraphs.push(pText);
    }
  }

  // Also check for table rows <w:tr> with cells <w:tc>
  if (paragraphs.length === 0) {
    const wtMatches = xml.match(/<w:t[^>]*>([^<]+)<\/w:t>/g);
    if (wtMatches) {
      return wtMatches.map(m => m.replace(/<[^>]+>/g, '')).join(' ');
    }
  }

  return paragraphs.join('\n\n');
}

/**
 * Parses XLSX Shared Strings & Worksheet XML.
 */
function parseXlsxEntries(entries) {
  const pieces = [];

  // 1. Shared Strings XML
  const sharedXml = entries.get('xl/sharedStrings.xml');
  if (sharedXml) {
    const tRegex = /<t[^>]*>([^<]+)<\/t>/g;
    let m;
    while ((m = tRegex.exec(sharedXml)) !== null) {
      pieces.push(m[1].trim());
    }
  }

  // 2. Sheet XMLs
  for (const [name, xml] of entries.entries()) {
    if (name.startsWith('xl/worksheets/sheet') && name.endsWith('.xml')) {
      const inlineMatches = xml.match(/<is><t[^>]*>([^<]+)<\/t><\/is>/g);
      if (inlineMatches) {
        inlineMatches.forEach(im => {
          pieces.push(im.replace(/<[^>]+>/g, '').trim());
        });
      }
    }
  }

  return pieces.filter(Boolean).join(' ');
}

/**
 * Parses PPTX Slide XMLs in order.
 */
function parsePptxEntries(entries) {
  const slides = [];
  const slideNames = Array.from(entries.keys())
    .filter(k => k.startsWith('ppt/slides/slide') && k.endsWith('.xml'))
    .sort((a, b) => {
      const numA = parseInt(a.replace(/[^0-9]/g, ''), 10) || 0;
      const numB = parseInt(b.replace(/[^0-9]/g, ''), 10) || 0;
      return numA - numB;
    });

  slideNames.forEach((name, idx) => {
    const xml = entries.get(name);
    const atMatches = xml.match(/<a:t[^>]*>([^<]+)<\/a:t>/g);
    if (atMatches) {
      const text = atMatches.map(m => m.replace(/<[^>]+>/g, '')).join(' ').trim();
      if (text) {
        slides.push(`[Slide ${idx + 1}] ${text}`);
      }
    }
  });

  return slides.join('\n\n');
}

function cleanOfficeText(text) {
  if (!text) return '';
  return text
    // Remove OLE binary and ZIP manifest artifacts
    .replace(/\bbjbj\b[^\s]*/gi, '')
    .replace(/\b(?:gd[A-Za-z0-9#]+|hW4#|eeeeRReRGG|~~~[a-z]+)\b/g, '')
    .replace(/\[Content_Types\]\.xml[^\s]*/gi, '')
    .replace(/word\/(?:document|numbering|settings|fontTable|theme)\.xml[^\s]*/gi, '')
    .replace(/xl\/(?:worksheets|sharedStrings|drawings)\/[^\s]*/gi, '')
    .replace(/ppt\/(?:slides|slideLayouts)\/[^\s]*/gi, '')
    .replace(/_rels\/\.rels[^\s]*/gi, '')
    .replace(/theme\/theme\/[^\s]*/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function validateOfficeText(text) {
  if (!text || typeof text !== 'string') return false;
  const trimmed = text.trim();
  if (trimmed.length < 15) return false;

  const readableCount = (trimmed.match(/[a-zA-Z0-9\s.,!?:;'"()\-\/]/g) || []).length;
  if ((readableCount / trimmed.length) < 0.70) return false;

  const words = trimmed.split(/\s+/).filter(w => /^[a-zA-Z]{2,}/.test(w));
  if (words.length < 3) return false;

  return true;
}

function parseOfficeDocument(buffer, filename) {
  if (!buffer || buffer.length === 0) {
    return {
      filename,
      type: 'document',
      extractedText: '',
      chunks: [],
      error: 'Empty office document buffer'
    };
  }

  const ext = (filename.split('.').pop() || '').toLowerCase();

  // 1. CSV Text Parsing
  if (ext === 'csv') {
    const text = buffer.toString('utf8');
    if (!text.trim()) {
      return {
        filename,
        type: 'spreadsheet',
        extractedText: '',
        chunks: [],
        error: 'Empty CSV file'
      };
    }
    const chunks = chunkText(text);
    return {
      filename,
      type: 'spreadsheet',
      extractedText: text,
      chunks: chunks.map(c => ({
        ...c,
        metadata: { source: filename, parser: 'CSV_Table' }
      }))
    };
  }

  // Check if buffer is a PKZIP container (DOCX, XLSX, PPTX)
  const isZip = buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4B && buffer[2] === 0x03 && buffer[3] === 0x04;
  let extracted = '';
  let docType = 'document';

  if (isZip) {
    const entries = readZipEntries(buffer);

    if (ext === 'docx') {
      docType = 'document';
      const docXml = entries.get('word/document.xml') || entries.get('word/document2.xml');
      if (docXml) {
        extracted = parseDocxXml(docXml);
      }
    } else if (ext === 'xlsx') {
      docType = 'spreadsheet';
      extracted = parseXlsxEntries(entries);
    } else if (ext === 'pptx') {
      docType = 'presentation';
      extracted = parsePptxEntries(entries);
    }

    // Fallback within ZIP entries if specific file not located
    if (!extracted.trim()) {
      for (const [name, xml] of entries.entries()) {
        if (name.endsWith('.xml') && !name.includes('[Content_Types]') && !name.includes('_rels')) {
          const tMatches = xml.match(/<(?:w:t|t|a:t)[^>]*>([^<]+)<\/(?:w:t|t|a:t)>/g);
          if (tMatches) {
            extracted += ' ' + tMatches.map(m => m.replace(/<[^>]+>/g, '')).join(' ');
          }
        }
      }
    }
  }

  // Fallback for binary / legacy format documents (.doc, .xls, .ppt) or raw streams
  if (!extracted.trim()) {
    if (!isZip) {
      const str = buffer.toString('latin1');
      const wtMatches = str.match(/<w:t[^>]*>([^<]+)<\/w:t>/g);
      if (wtMatches) {
        extracted = wtMatches.map(m => m.replace(/<[^>]+>/g, '')).join(' ');
      } else {
        const ascii = str.replace(/[^\x20-\x7E\n\r\t]/g, ' ');
        extracted = ascii.split(/\s+/)
          .filter(w => w.length >= 4 && !w.startsWith('<') && !w.includes('[Content_Types]') && !w.includes('word/'))
          .slice(0, 500)
          .join(' ');
      }
    }
  }

  extracted = cleanOfficeText(extracted);

  // Extraction quality check: Never mark an empty or corrupted extraction as successful
  if (!extracted || !validateOfficeText(extracted)) {
    return {
      filename,
      type: docType,
      extractedText: '',
      chunks: [],
      error: `Could not extract valid text from Office document: ${filename}`
    };
  }

  const chunks = chunkText(extracted);

  return {
    filename,
    type: docType,
    extractedText: extracted,
    chunks: chunks.map(c => ({
      ...c,
      metadata: {
        source: filename,
        parser: `OfficeNative_${ext.toUpperCase()}`,
        characterCount: extracted.length
      }
    }))
  };
}

module.exports = {
  parseOfficeDocument,
  readZipEntries,
  parseDocxXml
};
