/**
 * DIGITAL MEMORY SEARCH ENGINE — LOCAL LLM CLIENT & EXTRACTIVE FALLBACK
 * Phase 05: Offline-first synthesis with Ollama bridge & deterministic extractive fallback.
 */

const http = require('http');

function sanitizeExtractedText(text) {
  if (!text || typeof text !== 'string') return '';

  let clean = text
    // Strip PowerShell transcripts and prompts
    .replace(/Windows PowerShell transcript start[\s\S]*?(?:End of transcript|\n\n)/gi, '')
    .replace(/\bPS\s+[A-Z]:\\[^\n>]*>/gi, '')
    .replace(/TerminatingError\([^)]*\):[^\n]*/gi, '')
    .replace(/Invoke-WebRequest[^\n]*/gi, '')
    .replace(/RunAs User:\s*[^\n]*/gi, '')
    .replace(/-UseBasicParsing parameter[^\n]*/gi, '')
    // Strip stack traces
    .replace(/\bat\s+[a-zA-Z0-9_.$]+(?:\s*\(.*?\))?/g, '')
    // Strip PDF internal syntax
    .replace(/<<[\s\S]*?>>/g, ' ')
    .replace(/\b\d+\s+\d+\s+obj\b/g, ' ')
    .replace(/\b(endobj|endstream|xref|trailer|startxref)\b/gi, ' ')
    .replace(/\/([A-Z][a-zA-Z0-9_]*)/g, ' ')
    // Strip raw XML/HTML tags
    .replace(/<[^>]+>/g, ' ')
    .replace(/\[Content_Types\]\.xml[^\s]*/gi, '')
    .replace(/word\/(?:document|theme|fontTable)\.xml[^\s]*/gi, '')
    // Strip raw JSON objects if raw
    .replace(/\{"chunkId"[^}]*\}/g, '')
    // Clean multiple spaces and whitespace
    .replace(/\s{2,}/g, ' ')
    .trim();

  // Check if string is raw CSV row (many commas with sentiment labels)
  if ((clean.match(/,/g) || []).length >= 4 && /"(?:positive|negative|neutral)"/i.test(clean)) {
    return '';
  }

  return clean;
}

class LocalLLMClient {
  constructor(options = {}) {
    this.host = options.host || '127.0.0.1';
    this.port = options.port || 11434;
    this.model = options.model || 'llama3';
    this.timeoutMs = options.timeoutMs || 2500;
  }

  /**
   * Check if local Ollama / local LLM server is active.
   */
  async checkHealth() {
    return new Promise((resolve) => {
      const req = http.get(`http://${this.host}:${this.port}/api/tags`, { timeout: 800 }, (res) => {
        resolve(res.statusCode === 200);
      });
      req.on('error', () => resolve(false));
      req.on('timeout', () => {
        req.destroy();
        resolve(false);
      });
    });
  }

  /**
   * Query local LLM or seamlessly fall back to deterministic extractive synthesis.
   */
  async complete(prompt, contextPassages = [], rawQuery = '') {
    const isAvailable = await this.checkHealth();
    if (isAvailable) {
      try {
        const response = await this._callOllama(prompt);
        if (response && response.trim()) {
          const sanitized = sanitizeExtractedText(response.trim());
          if (sanitized) {
            return { text: sanitized, engine: 'ollama' };
          }
        }
      } catch {
        // Fall back to deterministic extractor below
      }
    }

    // Deterministic Extractive RAG Fallback (Zero external dependency guarantee)
    return {
      text: this._extractiveSynthesize(prompt, contextPassages, rawQuery),
      engine: 'deterministic-extractive'
    };
  }

  _callOllama(prompt) {
    return new Promise((resolve, reject) => {
      const postData = JSON.stringify({
        model: this.model,
        prompt,
        stream: false,
        options: { temperature: 0.1, num_predict: 256 }
      });

      const req = http.request(
        {
          hostname: this.host,
          port: this.port,
          path: '/api/generate',
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(postData)
          },
          timeout: this.timeoutMs
        },
        (res) => {
          let data = '';
          res.on('data', chunk => { data += chunk; });
          res.on('end', () => {
            try {
              const parsed = JSON.parse(data);
              resolve(parsed.response || '');
            } catch (err) {
              reject(err);
            }
          });
        }
      );

      req.on('error', reject);
      req.on('timeout', () => {
        req.destroy();
        reject(new Error('LLM request timed out'));
      });

      req.write(postData);
      req.end();
    });
  }

  /**
   * Deterministic sentence extraction that grounds strictly on top-k passages with citations.
   */
  _extractiveSynthesize(prompt, contextPassages, rawQuery = '') {
    if (!contextPassages || contextPassages.length === 0) {
      return 'No matching information was found in your indexed and authorized sources.';
    }

    // Extract query terms specifically from the user question, avoiding meta-prompt bias
    let queryText = rawQuery;
    if (!queryText) {
      const qMatch = prompt.match(/Question:\s*([^\r\n]+)/i);
      queryText = qMatch ? qMatch[1] : prompt;
    }

    const queryTerms = queryText.toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length > 2 && !['what', 'when', 'where', 'which', 'who', 'how', 'find', 'show', 'tell', 'the', 'and', 'for', 'about', 'amount', 'due'].includes(w));

    const scoredSentences = [];

    contextPassages.forEach((p, pIdx) => {
      const citationId = `[${pIdx + 1}]`;
      const sentences = (p.content || '').split(/(?<=[.?!])\s+/);

      sentences.forEach(s => {
        const cleanS = sanitizeExtractedText(s);
        if (cleanS.length < 15) return;

        // Skip any sentences with diagnostic markers
        if (
          cleanS.includes('TerminatingError') ||
          cleanS.includes('PowerShell') ||
          cleanS.includes('stacktrace') ||
          cleanS.includes('Node.js v')
        ) {
          return;
        }

        const lower = cleanS.toLowerCase();
        let matches = 0;
        for (const term of queryTerms) {
          if (lower.includes(term)) matches++;
        }

        if (matches > 0) {
          scoredSentences.push({
            sentence: cleanS,
            citation: citationId,
            score: matches * 15 + (p.score || 1)
          });
        }
      });
    });

    if (scoredSentences.length === 0) {
      return 'No matching information was found in your indexed and authorized sources.';
    }

    // Sort by relevance score
    scoredSentences.sort((a, b) => b.score - a.score);
    const topSentences = scoredSentences.slice(0, 3);

    // Group and cite
    const lines = topSentences.map(item => `${item.sentence} ${item.citation}`);
    return lines.join(' ');
  }
}

module.exports = { LocalLLMClient };

