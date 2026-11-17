/**
 * DIGITAL MEMORY SEARCH ENGINE — WHATSAPP EXPORTED CHAT PARSER
 * Groups chat messages into 5-minute conversation windows to preserve sender identity & context.
 */

function parseWhatsAppExport(content, filename) {
  if (!content || typeof content !== 'string') {
    return {
      filename,
      type: 'chat',
      extractedText: '',
      chunks: [],
      error: 'Empty chat content'
    };
  }

  const lines = content.split(/\r?\n/);
  // Match standard WhatsApp date formats:
  // "[28/10/26, 3:45:12 PM] Rahul: Message" or "28/10/2026, 15:45 - Rahul: Message"
  const lineRegex = /^(?:\[?(\d{1,2}\/\d{1,2}\/\d{2,4}),?\s+(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?)\]?\s*(?:-\s*)?)([^:]+):\s*(.*)$/i;

  const messages = [];
  let currentMsg = null;

  lines.forEach((line) => {
    const match = line.match(lineRegex);
    if (match) {
      if (currentMsg) messages.push(currentMsg);
      currentMsg = {
        dateStr: match[1],
        timeStr: match[2],
        sender: match[3].trim(),
        text: match[4].trim()
      };
    } else if (currentMsg && line.trim()) {
      currentMsg.text += '\n' + line.trim();
    }
  });
  if (currentMsg) messages.push(currentMsg);

  if (messages.length === 0) {
    // If no regex match, treat as a single conversation passage
    return {
      filename,
      type: 'chat',
      extractedText: content,
      chunks: [{
        content,
        tokenCount: content.split(/\s+/).length,
        chunkIndex: 0,
        metadata: { source: filename, parser: 'WhatsAppRaw' }
      }]
    };
  }

  // Group messages into contextual windows (chunks of 3-5 messages or ~300 words)
  const chunks = [];
  let windowMessages = [];
  let chunkIdx = 0;

  messages.forEach((msg, i) => {
    windowMessages.push(msg);
    if (windowMessages.length >= 4 || i === messages.length - 1) {
      const windowText = windowMessages.map(m => `${m.sender} (${m.dateStr} ${m.timeStr}): ${m.text}`).join('\n');
      chunks.push({
        content: windowText,
        tokenCount: windowText.split(/\s+/).length,
        chunkIndex: chunkIdx++,
        metadata: {
          source: filename,
          parser: 'WhatsAppContextWindow',
          senders: [...new Set(windowMessages.map(m => m.sender))],
          dateRange: `${windowMessages[0].dateStr} - ${windowMessages[windowMessages.length - 1].dateStr}`
        }
      });
      windowMessages = [];
    }
  });

  return {
    filename,
    type: 'chat',
    extractedText: messages.map(m => `${m.sender}: ${m.text}`).join('\n'),
    chunks
  };
}

module.exports = {
  parseWhatsAppExport
};

