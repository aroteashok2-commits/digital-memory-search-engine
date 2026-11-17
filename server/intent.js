/**
 * DIGITAL MEMORY SEARCH ENGINE — QUERY INTENT CLASSIFIER
 * Analyzes natural language search requests to route queries to appropriate
 * retrieval sources (Hardware APIs, Image OCR, WhatsApp streams, Financial files, or Documents).
 * Strictly enforces Privacy & Credential Guards (e.g. Wi-Fi passwords).
 */

const INTENT_CATEGORIES = {
  CREDENTIAL_QUERY: 'CREDENTIAL_QUERY',
  USER_IDENTITY: 'USER_IDENTITY',
  WIFI_INFO: 'WIFI_INFO',
  COMPUTER_INFO: 'COMPUTER_INFO',
  SCREENSHOT_QUERY: 'SCREENSHOT_QUERY',
  DOCUMENT_QUERY: 'DOCUMENT_QUERY',
  IMAGE_QUERY: 'IMAGE_QUERY',
  PERSON_QUERY: 'PERSON_QUERY',
  DATE_QUERY: 'DATE_QUERY',
  FINANCIAL: 'FINANCIAL',
  CONVERSATION: 'CONVERSATION',
  PERSONAL_DOC: 'PERSONAL_DOC',
  IMAGE_SEARCH: 'IMAGE_SEARCH',
  GENERAL_SEMANTIC: 'GENERAL_SEMANTIC',
  GENERAL_KNOWLEDGE: 'GENERAL_KNOWLEDGE',
  TIME_BASED: 'TIME_BASED'
};

const WIFI_SUBINTENTS = {
  PASSWORD: 'WIFI_PASSWORD',
  SSID: 'WIFI_SSID',
  ROUTER: 'WIFI_ROUTER',
  SCREENSHOT: 'WIFI_SCREENSHOT',
  TROUBLESHOOTING: 'WIFI_TROUBLESHOOTING'
};

/**
 * Classifies a user query into one of the designated categories and detects privacy guards.
 */
function classifyQueryIntent(rawQuery) {
  if (!rawQuery || typeof rawQuery !== 'string') {
    return {
      category: INTENT_CATEGORIES.PERSONAL_DOC,
      isHardwareQuery: false,
      isCredentialProtected: false,
      subIntent: null,
      targetType: null,
      tokens: [],
      cleanQuery: ''
    };
  }

  const query = rawQuery.trim();
  const qLower = query.toLowerCase();

  // -------------------------------------------------------------------------
  // 0. USER IDENTITY INTENT (Strictly route "Tell me my name", "Who am I?", "What is my name?")
  // -------------------------------------------------------------------------
  const isIdentityQuery = /^(?:tell\s+me\s+my\s+name|who\s+am\s+i|what(?:\s+is|'s)\s+my\s+name|do\s+you\s+know\s+my\s+name|my\s+name\??)$/i.test(qLower) ||
                          /\b(?:tell\s+me|what\s+is|what's|who\s+is)\s+my\s+name\b/i.test(qLower) ||
                          /^who\s+am\s+i\??$/i.test(qLower);

  if (isIdentityQuery) {
    return {
      category: INTENT_CATEGORIES.USER_IDENTITY,
      subIntent: 'USER_NAME',
      isIdentityQuery: true,
      isHardwareQuery: false,
      isCredentialProtected: false,
      targetType: 'user_profile',
      cleanQuery: query,
      intentLabel: 'User Identity / Name Query',
      coreTokens: ['name', 'identity']
    };
  }

  // -------------------------------------------------------------------------
  // 1. PRIVACY & CREDENTIAL GUARD (Priority 0: Strictly never return screenshots or secrets)
  // -------------------------------------------------------------------------
  const isWifiPassword = /\b(?:wi-?fi|wifi|router|hotspot|network)\s*(?:password|passcode|passphrase|key|pin|secret)\b/i.test(qLower) ||
                         /\b(?:password|passcode|passphrase|key|pin|secret)\s+(?:for|to|of)\s+(?:my\s+)?(?:wi-?fi|wifi|router|hotspot|network)\b/i.test(qLower) ||
                         /^find\s+(?:my\s+)?wi-?fi\s+pass(?:word)?$/i.test(qLower) ||
                         /^what\s+is\s+(?:my\s+)?wi-?fi\s+pass(?:word)?$/i.test(qLower);

  const isGeneralCredential = /\b(?:my\s+)?(?:password|passphrase|secret\s+key|private\s+key|api\s+key|access\s+token|auth\s+token|atm\s+pin)\b/i.test(qLower) &&
                              !/\bchange\s+password\b/i.test(qLower);

  if (isWifiPassword || isGeneralCredential) {
    return {
      category: INTENT_CATEGORIES.CREDENTIAL_QUERY,
      subIntent: isWifiPassword ? WIFI_SUBINTENTS.PASSWORD : 'GENERAL_CREDENTIAL',
      isCredentialProtected: true,
      isHardwareQuery: false,
      targetType: null,
      cleanQuery: query,
      intentLabel: 'Protected Credential / Privacy Guard',
      privacyMessage: "For your privacy, passwords and credentials are excluded from the Digital Memory Search Engine's index. No password can be verified through the indexed data."
    };
  }

  // -------------------------------------------------------------------------
  // 2. WI-FI NON-CREDENTIAL SUB-INTENTS (SSID, Router, Connection Screenshot, Troubleshooting)
  // -------------------------------------------------------------------------
  if (/\b(?:wi-?fi|wifi|network)\s+(?:name|ssid)\b/i.test(qLower) || /\bwhat\s+(?:is\s+my\s+)?(?:ssid|network\s+name)\b/i.test(qLower)) {
    return {
      category: INTENT_CATEGORIES.WIFI_INFO,
      subIntent: WIFI_SUBINTENTS.SSID,
      isHardwareQuery: false,
      isCredentialProtected: false,
      targetType: 'network_info',
      cleanQuery: query,
      intentLabel: 'Wi-Fi Network Name / SSID'
    };
  }

  if (/\b(?:router|gateway)\s+(?:ip|address|info|information|model|login)\b/i.test(qLower) || /\b192\.168\b/.test(qLower)) {
    return {
      category: INTENT_CATEGORIES.WIFI_INFO,
      subIntent: WIFI_SUBINTENTS.ROUTER,
      isHardwareQuery: false,
      isCredentialProtected: false,
      targetType: 'router_info',
      cleanQuery: query,
      intentLabel: 'Router & Gateway Information'
    };
  }

  if (/\b(?:screenshot|screen shot)\s+(?:of\s+)?(?:wi-?fi|wifi|connection|network)\b/i.test(qLower)) {
    return {
      category: INTENT_CATEGORIES.SCREENSHOT_QUERY,
      subIntent: WIFI_SUBINTENTS.SCREENSHOT,
      isHardwareQuery: false,
      isCredentialProtected: false,
      targetType: 'image',
      cleanQuery: query,
      intentLabel: 'Wi-Fi Connection Screenshot'
    };
  }

  if (/\b(?:wi-?fi|wifi)\s+(?:not\s+working|disconnected|troubleshoot|issues?|error|broken|fix)\b/i.test(qLower)) {
    return {
      category: INTENT_CATEGORIES.WIFI_INFO,
      subIntent: WIFI_SUBINTENTS.TROUBLESHOOTING,
      isHardwareQuery: false,
      isCredentialProtected: false,
      targetType: 'document',
      cleanQuery: query,
      intentLabel: 'Wi-Fi Troubleshooting'
    };
  }

  // -------------------------------------------------------------------------
  // 3. COMPUTER_INFO (Real Windows Hardware Telemetry Fast-Path)
  // -------------------------------------------------------------------------
  const computerPatterns = [
    /\b(?:pc|computer|laptop|system|machine|hardware)\s+specs?\b/i,
    /\b(?:pc|computer|laptop|system)\s+specifications?\b/i,
    /\btell\s+me\s+my\s+(?:pc|computer|laptop|system|hardware|specs?)\b/i,
    /\bwhat\s+(?:are\s+)?my\s+(?:pc|computer|laptop|system)\s+specs?\b/i,
    /\bwhich\s+processor\b/i,
    /\bwhat\s+(?:is\s+my\s+)?processor\b/i,
    /\bwhat\s+(?:is\s+my\s+)?(?:laptop\s+|pc\s+|computer\s+|system\s+)?processor\b/i,
    /\bwhat\s+(?:is\s+my\s+)?(?:laptop\s+|pc\s+|computer\s+|system\s+)?cpu\b/i,
    /\b(?:laptop|pc|computer|system)\s+processor\b/i,
    /\b(?:laptop|pc|computer|system)\s+cpu\b/i,
    /\bwhat\s+cpu\b/i,
    /\bmy\s+cpu\b/i,
    /\bhow\s+much\s+ram\b/i,
    /\bmy\s+ram\b/i,
    /\binstalled\s+(?:ram|memory)\b/i,
    /\bwhich\s+graphics\s+card\b/i,
    /\bwhat\s+(?:is\s+my\s+)?(?:laptop\s+|pc\s+|computer\s+)?gpu\b/i,
    /\bmy\s+gpu\b/i,
    /\bvideo\s+card\b/i,
    /\bhow\s+much\s+storage\b/i,
    /\bdisk\s+(?:space|capacity)\b/i,
    /\bfree\s+(?:disk|storage|drive)\s+space\b/i,
    /\bhard\s+drive\s+space\b/i,
    /\b(?:windows|os)\s+(?:edition|version|build)\b/i,
    /\bwhat\s+windows\s+version\b/i,
    /\bbattery\s+(?:percentage|health|level)\b/i,
    /\bscreen\s+resolution\b/i
  ];

  if (computerPatterns.some(p => p.test(qLower))) {
    return {
      category: INTENT_CATEGORIES.COMPUTER_INFO,
      isHardwareQuery: true,
      isCredentialProtected: false,
      targetType: 'system_specs',
      cleanQuery: query,
      intentLabel: 'Computer Hardware & System Specifications'
    };
  }

  // -------------------------------------------------------------------------
  // 4. TICKETS & TRAVEL (Train Ticket, Flight Ticket, Boarding Pass, PNR)
  // -------------------------------------------------------------------------
  const isTrainTicket = /\b(?:train|railway|irctc)\b/i.test(qLower) && /\b(?:ticket|tickets|booking|pnr)\b/i.test(qLower);
  const isTicketQuery = isTrainTicket || /\b(?:train|railway|flight|bus|metro|irctc|boarding\s+pass)\s+(?:ticket|pass|booking|reservation)\b/i.test(qLower) ||
                        /\b(?:ticket|tickets|pnr)\b/i.test(qLower);

  // -------------------------------------------------------------------------
  // 5. FINANCIAL & BILLS (Electricity bill, invoice, salary, stipend, offer)
  // -------------------------------------------------------------------------
  const isElectricityBill = /\b(?:electricity|electric|power|utility)\s+bill\b/i.test(qLower) ||
                            (/\belectricity\b/i.test(qLower) && /\b(?:bill|due|amount)\b/i.test(qLower));
  const isInternshipOffer = /\b(?:internship|intern)\b/i.test(qLower) && /\b(?:offer|letter|certificate|stipend)\b/i.test(qLower);
  const isFinancial = isElectricityBill || isTicketQuery || /\b(?:bill|electricity|invoice|stipend|salary|fare|amount\s+due|payment|receipt|statement|cost)\b/i.test(qLower);

  // -------------------------------------------------------------------------
  // 6. SCREENSHOTS & IMAGES
  // -------------------------------------------------------------------------
  const isWifiScreenshot = (/\bwi-?fi\b/i.test(qLower) || /\brouter\b/i.test(qLower)) && /\bscreenshot\b/i.test(qLower);
  const isScreenshot = isWifiScreenshot || /\b(?:screenshot|screen\s+shot|screenshots|snapshot|screen\s+capture)\b/i.test(qLower);
  const isImageSearch = isScreenshot || /\b(?:image|picture|photo|gallery|png|jpg|jpeg|webp)\b/i.test(qLower);

  // -------------------------------------------------------------------------
  // 7. CONVERSATIONS & CHATS
  // -------------------------------------------------------------------------
  const isConversation = /\b(?:rahul|whatsapp|chat|said\s+about|what\s+did|conversation|telegram|message|messages|group\s+chat)\b/i.test(qLower);

  // -------------------------------------------------------------------------
  // 8. TIME_BASED
  // -------------------------------------------------------------------------
  const timeWords = [
    'last month', 'last week', 'yesterday', 'past week', 'past month',
    'downloaded last', 'downloaded recently', 'a few weeks ago', 'a few days ago',
    'january', 'february', 'march', 'april', 'may', 'june',
    'july', 'august', 'september', 'october', 'november', 'december'
  ];
  const hasTimeFilter = timeWords.some(t => qLower.includes(t));

  // -------------------------------------------------------------------------
  // 9. GENERAL KNOWLEDGE
  // -------------------------------------------------------------------------
  const generalQuestions = [
    /^what\s+is\s+(?:semantic|vector|bm25|rrf|ocr|ai|rag)/i,
    /^how\s+does\s+(?:semantic|vector|bm25|rrf|ocr|ai|rag)/i,
    /^explain\s+(?:semantic|vector|bm25|rrf|reciprocal|hybrid)/i
  ];
  const isGeneralKnowledge = generalQuestions.some(p => p.test(qLower));

  // -------------------------------------------------------------------------
  // 10. PROJECT REPORT & TEMPORAL DOWNLOAD INTENTS
  // -------------------------------------------------------------------------
  const isProjectDoc = /\b(?:college\s+project|field\s+project|project\s+report|project\s+guidelines|minor\s+project|major\s+project)\b/i.test(qLower) ||
                       (/\bproject\b/i.test(qLower) && /\b(?:college|report|guidelines|format|submission)\b/i.test(qLower));

  const isLatestDownloadedPdf = (/\b(?:latest|most\s+recent|last)\b/i.test(qLower) && /\b(?:downloaded|download|downloads)\b/i.test(qLower) && /\bpdf\b/i.test(qLower)) ||
                                (/\blatest\s+downloaded\s+pdf\b/i.test(qLower));

  // Resolve classification
  let category = INTENT_CATEGORIES.PERSONAL_DOC;
  let targetType = null;
  let subIntent = null;

  if (isLatestDownloadedPdf) {
    category = INTENT_CATEGORIES.TIME_BASED;
    subIntent = 'LATEST_DOWNLOADED_PDF';
    targetType = 'pdf';
  } else if (isProjectDoc) {
    category = INTENT_CATEGORIES.PERSONAL_DOC;
    subIntent = 'PROJECT_REPORT';
    targetType = 'pdf';
  } else if (isElectricityBill) {
    category = INTENT_CATEGORIES.FINANCIAL;
    subIntent = 'ELECTRICITY_BILL';
    targetType = 'document';
  } else if (isInternshipOffer) {
    category = INTENT_CATEGORIES.PERSONAL_DOC;
    subIntent = 'INTERNSHIP_OFFER';
    targetType = 'document';
  } else if (isTrainTicket) {
    category = INTENT_CATEGORIES.FINANCIAL;
    subIntent = 'TRAIN_TICKET';
    targetType = 'ticket';
  } else if (isWifiScreenshot) {
    category = INTENT_CATEGORIES.SCREENSHOT_QUERY;
    subIntent = 'WIFI_SCREENSHOT';
    targetType = 'image';
  } else if (isGeneralKnowledge) {
    category = INTENT_CATEGORIES.GENERAL_KNOWLEDGE;
  } else if (isTicketQuery) {
    category = INTENT_CATEGORIES.FINANCIAL;
    targetType = 'ticket';
  } else if (isFinancial) {
    category = INTENT_CATEGORIES.FINANCIAL;
  } else if (isScreenshot) {
    category = INTENT_CATEGORIES.SCREENSHOT_QUERY;
    targetType = 'image';
  } else if (isImageSearch) {
    category = INTENT_CATEGORIES.IMAGE_SEARCH;
    targetType = 'image';
  } else if (isConversation) {
    category = INTENT_CATEGORIES.CONVERSATION;
    targetType = 'chat';
  } else if (hasTimeFilter) {
    category = INTENT_CATEGORIES.TIME_BASED;
  }

  // Extract core keywords for filtering
  const stopWords = new Set([
    'a', 'an', 'the', 'is', 'are', 'was', 'were', 'in', 'on', 'at', 'by', 'for',
    'with', 'about', 'against', 'between', 'into', 'through', 'during', 'before',
    'after', 'above', 'below', 'to', 'from', 'up', 'down', 'my', 'me', 'i',
    'find', 'show', 'tell', 'search', 'get', 'look', 'what', 'where', 'when',
    'which', 'who', 'how', 'containing', 'having', 'with', 'please'
  ]);

  const coreTokens = qLower
    .replace(/[^a-z0-9\s_-]/g, ' ')
    .split(/\s+/)
    .filter(t => t.length >= 2 && !stopWords.has(t));

  return {
    category,
    isHardwareQuery: false,
    isCredentialProtected: false,
    subIntent,
    targetType,
    hasTimeFilter,
    coreTokens,
    cleanQuery: query,
    intentLabel: subIntent || category
  };
}

module.exports = {
  INTENT_CATEGORIES,
  WIFI_SUBINTENTS,
  classifyQueryIntent
};
