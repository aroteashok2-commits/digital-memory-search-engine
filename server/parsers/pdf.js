/**
 * DIGITAL MEMORY SEARCH ENGINE — ACCURATE PDF DOCUMENT PARSER
 * Uses Mozilla PDF.js via pdf-parse for production text, layout, and page extraction.
 * Strictly guarantees that raw binary structures (%PDF, obj, endobj, stream, /MediaBox)
 * are NEVER indexed or returned as document text.
 */

const { PDFParse } = require('pdf-parse');
const { chunkText } = require('./text');

const PDF_BINARY_MARKERS = [
  '%PDF-', 'endobj', '/MediaBox', '/Font', '/ProcSet',
  '/FontDescriptor', '/FlateDecode', 'startxref', 'trailer',
  'xref', 'endstream'
];

function validateExtractedText(text) {
  if (!text || typeof text !== 'string') return false;
  const trimmed = text.trim();
  if (trimmed.length < 15) return false;

  const lower = trimmed.toLowerCase();
  // Check if string contains raw unparsed PDF binary or dictionary syntax
  if (
    lower.startsWith('%pdf-') ||
    lower.includes('endobj') ||
    lower.includes('/mediabox') ||
    lower.includes('/procset') ||
    lower.includes('/fontdescriptor') ||
    lower.includes('/flatedecode') ||
    lower.includes('startxref') ||
    (lower.match(/obj\s*<</g) || []).length >= 2 ||
    (lower.match(/<<[\s\S]*?>>/g) || []).length >= 2
  ) {
    return false;
  }

  // Ensure high ratio of printable, readable characters
  const readableCount = (trimmed.match(/[a-zA-Z0-9\s.,!?:;'"()\-\/]/g) || []).length;
  if ((readableCount / trimmed.length) < 0.70) {
    return false;
  }

  // Ensure at least 3 genuine word tokens
  const words = trimmed.split(/\s+/).filter(w => /^[a-zA-Z]{2,}/.test(w));
  if (words.length < 3) {
    return false;
  }

  return true;
}

function cleanPdfArtifacts(text) {
  if (!text) return '';
  return text
    .replace(/<<[\s\S]*?>>/g, ' ')
    .replace(/\b\d+\s+\d+\s+obj\b/gi, ' ')
    .replace(/\b\d+\s+\d+\s+R\b/g, ' ')
    .replace(/\bendobj\b/gi, ' ')
    .replace(/\bstream[\r\n][\s\S]*?endstream\b/gi, ' ')
    .replace(/\bstream\b[\s\S]*?\bendstream\b/gi, ' ')
    .replace(/\b(xref|trailer|startxref|endstream|flatedecode|xobject|procset|fontdescriptor|mediabox)\b/gi, ' ')
    .replace(/\/([a-zA-Z0-9_\-]+)/g, ' ')
    .replace(/%PDF-\d+\.\d+/g, ' ')
    .replace(/\[\s*(?:-?\d+\s*)+\]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

async function parsePdfBuffer(buffer, filename) {
  if (!buffer || buffer.length < 8) {
    return {
      filename,
      type: 'pdf',
      extractedText: '',
      chunks: [],
      status: 'extraction_failed',
      error: 'Empty or truncated PDF buffer'
    };
  }

  // 1. Primary Extraction: Production PDF.js parser
  try {
    const uint8Data = new Uint8Array(buffer);
    const parser = new PDFParse(uint8Data);
    await parser.load();
    const result = await parser.getText();
    const rawText = (result && result.text) ? result.text.trim() : '';

    if (rawText && validateExtractedText(rawText)) {
      const sanitized = cleanPdfArtifacts(rawText);
      const chunks = chunkText(sanitized);

      return {
        filename,
        type: 'pdf',
        extractedText: sanitized,
        chunks: chunks.map(c => ({
          ...c,
          metadata: {
            source: filename,
            parser: 'PDFJS_Native',
            pages: result.total || 1,
            characterCount: sanitized.length
          }
        })),
        status: 'ok',
        pages: result.total || 1
      };
    }

    // Check if document was scanned (pages exist but 0 text layer)
    if (result && result.total > 0 && (!rawText || rawText.length < 20)) {
      return {
        filename,
        type: 'pdf',
        extractedText: '',
        chunks: [],
        status: 'scanned_pdf',
        pages: result.total,
        error: 'Scanned document without embedded text layer'
      };
    }
  } catch (err) {
    // If password protected
    if (err.message && err.message.includes('password')) {
      return {
        filename,
        type: 'pdf',
        extractedText: '',
        chunks: [],
        status: 'extraction_failed',
        error: `Password-protected PDF: ${err.message}`
      };
    }
  }

  // If extraction fails or content is unparseable:
  // Strictly return extraction_failed rather than indexing garbage or raw syntax!
  return {
    filename,
    type: 'pdf',
    extractedText: '',
    chunks: [],
    status: 'extraction_failed',
    error: 'Could not extract clean text from PDF'
  };
}

module.exports = {
  parsePdfBuffer,
  validateExtractedText,
  cleanPdfArtifacts
};
