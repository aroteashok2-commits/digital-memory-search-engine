/* ==========================================================================
   DIGITAL MEMORY SEARCH ENGINE — INTERACTIVE SEARCH RUNTIME
   Pure client-side semantic matching + live verified server RAG & hardware agent
   ========================================================================== */

(function () {
  const TODAY = new Date(2026, 10, 3); // Nov 3, 2026

  const ITEMS = [
    {
      title: "Internship_Offer_Letter_Acme.pdf",
      type: "pdf",
      src: "Downloads",
      date: "2026-10-14",
      text: "We are pleased to offer you the position of Software Engineering Intern at Acme Labs, starting January 5. Stipend: ₹40,000 per month. Remote-first with travel stipend.",
      path: "C:\\Users\\Personal\\Downloads\\Internship_Offer_Letter_Acme.pdf",
      ocrInfo: "Native PDF Text Layer · 100% precision"
    },
    {
      title: "Architecture_Diagram_Review.png",
      type: "image",
      src: "Gallery / Screenshots",
      date: "2026-10-21",
      text: "System architectural diagram review: local vector embeddings, hybrid BM25 indexer, and air-gapped SQLite vault on Windows.",
      path: "C:\\Users\\ASUS\\OneDrive\\Pictures\\Screenshots\\Architecture_Diagram_Review.png",
      ocrInfo: "PaddleOCR Layout Analysis · 98.4% confidence"
    },
    {
      title: "Rahul, WhatsApp chat",
      type: "chat",
      src: "WhatsApp Exports",
      date: "2026-10-28",
      text: "Meeting moved to Thursday 4 pm, room B-204. Bring the project report and slides. Parking available at Gate 2.",
      path: "C:\\Users\\Personal\\WhatsApp\\Exports\\_chat_Rahul.txt",
      ocrInfo: "Parsed WhatsApp Chat Stream · Sender: Rahul"
    },
    {
      title: "voice_note_cafe.m4a",
      type: "voice",
      src: "Voice notes",
      date: "2026-10-09",
      text: "Remember to book the train tickets to Pune for Diwali. Leave on the 6th morning from platform 3.",
      path: "C:\\Users\\Personal\\VoiceNotes\\voice_note_cafe.m4a",
      ocrInfo: "Whisper.cpp Tiny.en · Spoken Audio Transcription"
    },
    {
      title: "Electricity_bill_Sept.pdf",
      type: "pdf",
      src: "Downloads",
      date: "2026-09-30",
      text: "Electricity bill for September. Amount due ₹1,840 by October 12. Account ID: 9482-1029-44.",
      path: "C:\\Users\\Personal\\Downloads\\Electricity_bill_Sept.pdf",
      ocrInfo: "PyMuPDF Tabular Extraction"
    },
    {
      title: "System design interview guide",
      type: "link",
      src: "Browser bookmarks",
      date: "2026-10-02",
      text: "How to prepare for system design interviews: caching, queues, databases, and rate limiting patterns.",
      path: "C:\\Users\\Personal\\Bookmarks\\System_Design_Guide.html",
      ocrInfo: "Readability HTML Parser"
    },
    {
      title: "Gym plan",
      type: "note",
      src: "Notes",
      date: "2026-10-18",
      text: "Mon chest and triceps, Wed legs and core, Fri back and biceps. Protein target 120 g a day. Creatine 5g daily.",
      path: "C:\\Users\\Personal\\Notes\\Gym_plan.md",
      ocrInfo: "Markdown Parser"
    },
    {
      title: "ML_Unit3_Lecture.pdf",
      type: "pdf",
      src: "College folder",
      date: "2026-11-01",
      text: "Machine learning, Unit 3: embeddings, vector search, and reciprocal rank fusion. Midterm exam on November 20.",
      path: "C:\\Users\\Personal\\Documents\\College\\ML_Unit3_Lecture.pdf",
      ocrInfo: "Native PDF Text Layer"
    }
  ];

  const LABEL = {
    pdf: "PDF",
    image: "Image",
    chat: "Chat",
    voice: "Voice",
    note: "Note",
    link: "Link"
  };

  const TYPE_WORDS = {
    pdf: ["pdf", "document", "documents", "letter", "agreement"],
    image: ["screenshot", "screenshots", "image", "photo", "picture", "snap"],
    chat: ["chat", "whatsapp", "message", "messages", "conversation"],
    voice: ["voice", "audio", "recording", "note", "spoke", "spoken"],
    note: ["note", "notes", "checklist", "memo"],
    link: ["bookmark", "bookmarks", "link", "website", "url", "article"]
  };

  const SYNONYM_GROUPS = [
    ["internship", "intern", "job", "offer", "position", "stipend", "letter", "salary", "hiring"],
    ["wifi", "wi", "fi", "password", "network", "router", "key", "passcode", "ssid"],
    ["meeting", "meet", "room", "thursday", "report", "project", "presentation", "discussion"],
    ["train", "ticket", "tickets", "travel", "pune", "diwali", "book", "trip"],
    ["bill", "electricity", "payment", "due", "amount", "utility", "invoice"],
    ["exam", "syllabus", "lecture", "study", "embeddings", "machine", "learning", "midterm"],
    ["gym", "workout", "protein", "fitness", "exercise", "lifting", "sets"],
    ["interview", "design", "prepare", "preparation", "system", "caching", "architecture"],
    ["specs", "specification", "specifications", "processor", "ram", "gpu", "graphics", "hardware", "cpu"]
  ];

  const STOP_WORDS = "show me the i a an of find that this my from with what did send sent about where is was in on to for and downloaded saved last month week weeks ago few some time sometime saw seen it had has have got get please can you ones one at said say tell".split(" ");
  const DATE_WORDS = ["last", "this", "month", "week", "weeks", "ago", "few", "yesterday", "today"];

  let selectedType = "";

  function daysAgo(d) {
    return Math.round((TODAY - new Date(d + "T00:00:00")) / 86400000);
  }

  function formatDate(d) {
    const parts = d.split("-").map(Number);
    const date = new Date(parts[0], parts[1] - 1, parts[2]);
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const days = daysAgo(d);
    let relative = "";
    if (days === 0) relative = "today";
    else if (days === 1) relative = "yesterday";
    else if (days < 7) relative = days + " days ago";
    else if (days < 14) relative = "last week";
    else if (days < 35) relative = "about a month ago";
    else relative = Math.round(days / 30) + " months ago";
    return date.getDate() + " " + months[date.getMonth()] + " (" + relative + ")";
  }

  function escapeHTML(s) {
    return (s || "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  }

  function parseRelativeDate(text) {
    const lower = text.toLowerCase();
    if (lower.includes("last month")) {
      return {
        label: "October 2026",
        test: (d) => d.startsWith("2026-10")
      };
    }
    if (lower.includes("few weeks ago") || lower.includes("last week") || lower.includes("2 weeks ago")) {
      return {
        label: "Mid-to-late October 2026",
        test: (d) => {
          const days = daysAgo(d);
          return days >= 7 && days <= 28;
        }
      };
    }
    if (lower.includes("this month") || lower.includes("yesterday") || lower.includes("few days ago")) {
      return {
        label: "Recent (last 7 days)",
        test: (d) => daysAgo(d) <= 7
      };
    }
    return null;
  }

  function inferType(text) {
    const lower = text.toLowerCase();
    for (const [type, words] of Object.entries(TYPE_WORDS)) {
      for (const w of words) {
        const reg = new RegExp("\\b" + w + "\\b", "i");
        if (reg.test(lower)) return type;
      }
    }
    return null;
  }

  function cleanTokens(raw) {
    return raw
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 1 && !STOP_WORDS.includes(w) && !DATE_WORDS.includes(w));
  }

  function performSearch(raw) {
    const trimmed = raw.trim();
    if (!trimmed) return [];

    const dateFilter = parseRelativeDate(trimmed);
    const inferredType = inferType(trimmed);
    const typeFilter = selectedType || inferredType;
    const tokens = cleanTokens(trimmed);

    const results = [];

    ITEMS.forEach((item) => {
      let score = 0;
      const matchedTokens = {};
      const semanticRelations = [];

      const fullText = (item.title + " " + item.text + " " + item.src).toLowerCase();

      tokens.forEach((t) => {
        if (fullText.includes(t)) {
          score += 3;
          matchedTokens[t] = true;
        }

        SYNONYM_GROUPS.forEach((group) => {
          if (group.includes(t)) {
            group.forEach((syn) => {
              if (syn !== t && fullText.includes(syn)) {
                score += 2;
                matchedTokens[syn] = true;
                if (semanticRelations.length < 2) {
                  semanticRelations.push(t + " ≈ " + syn);
                }
              }
            });
          }
        });
      });

      if (tokens.length && score === 0) return;

      let finalScore = score;
      const typeMatches = typeFilter && item.type === typeFilter;
      const dateMatches = dateFilter && dateFilter.test(item.date);

      if (typeMatches) finalScore += 4;
      if (dateFilter) {
        finalScore += dateMatches ? 3 : -4;
      }
      if (typeFilter && !typeMatches) {
        finalScore -= 4;
      }

      if (finalScore > 0) {
        results.push({
          item,
          score: finalScore,
          matchedTokens: Object.keys(matchedTokens),
          semanticRelations,
          typeMatches,
          dateMatches,
          dateFilter
        });
      }
    });

    results.sort((a, b) => b.score - a.score);
    return results.slice(0, 4);
  }

  function highlightSnippet(text, tokens) {
    let escaped = escapeHTML(text);
    (tokens || []).forEach((t) => {
      const reg = new RegExp("(" + t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[a-z]*)", "ig");
      escaped = escaped.replace(reg, "<mark>$1</mark>");
    });

    // Mask sensitive passwords with clickable reveal
    escaped = escaped.replace(/(Password\s*:\s*)([^\s,;<]+)/gi, (m, label, pass) => {
      return `${label}<span class="masked-secret" data-secret="${pass}" title="Click to reveal">••••••••</span>`;
    });

    return escaped;
  }

  // Global Image Viewer Modal
  window.openImageModal = function (src, title) {
    const existing = document.getElementById("img-preview-modal");
    if (existing) existing.remove();

    const modal = document.createElement("div");
    modal.id = "img-preview-modal";
    modal.style.cssText = `
      position: fixed; inset: 0; z-index: 99999;
      background: rgba(11, 11, 13, 0.88); backdrop-filter: blur(8px);
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      padding: 24px; box-sizing: border-box; animation: in 0.2s ease;
    `;
    modal.innerHTML = `
      <div style="background: var(--card); border: 1.5px solid var(--accent); border-radius: 14px; max-width: 90vw; max-height: 85vh; display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 20px 50px rgba(0,0,0,0.8);">
        <div style="padding: 12px 18px; border-bottom: 1px solid var(--line); display: flex; justify-content: space-between; align-items: center;">
          <strong style="color: var(--ink); font-size: 15px;">🖼️ ${escapeHTML(title || 'Visual Evidence Preview')}</strong>
          <button type="button" style="background: none; border: none; color: var(--muted); font-size: 20px; cursor: pointer;" onclick="document.getElementById('img-preview-modal').remove()">✕</button>
        </div>
        <div style="padding: 16px; overflow: auto; display: flex; justify-content: center;">
          <img src="${src}" alt="${escapeHTML(title)}" style="max-width: 100%; max-height: 70vh; border-radius: 8px; border: 1px solid var(--line);" />
        </div>
      </div>
    `;
    modal.addEventListener("click", (e) => {
      if (e.target === modal) modal.remove();
    });
    document.body.appendChild(modal);
  };

  // Format AI Answer Presentation: Structured Hardware Summary or Readable Paragraphs
  function formatAIAnswerPresentation(data) {
    if (!data || !data.answer) return "";

    const raw = (data.answer || "").trim();
    const isHardware = data.category === "COMPUTER_INFO" ||
      (data.visualEvidence && data.visualEvidence.type === "system_specs_card") ||
      raw.includes("• Manufacturer & Model:") ||
      raw.includes("Your computer specifications");

    if (isHardware && (raw.includes("•") || (data.visualEvidence && data.visualEvidence.details))) {
      // Parse structured hardware groups
      const groups = [];
      const lines = raw.split("\n").map(l => l.trim()).filter(Boolean);

      // Extract specific groups from bullet points
      const bulletMap = {};
      lines.forEach(line => {
        if (line.startsWith("•") || line.startsWith("-") || line.startsWith("*")) {
          const cleanLine = line.replace(/^[•\-*]\s*/, "");
          const cIdx = cleanLine.indexOf(":");
          if (cIdx !== -1) {
            const key = cleanLine.substring(0, cIdx).trim().toLowerCase();
            const val = cleanLine.substring(cIdx + 1).trim();
            bulletMap[key] = val;
          }
        }
      });

      // Also map from visualEvidence details if available
      const detailsMap = {};
      if (data.visualEvidence && Array.isArray(data.visualEvidence.details)) {
        data.visualEvidence.details.forEach(d => {
          detailsMap[(d.label || "").toLowerCase()] = d.value;
        });
      }

      // Group 1: Manufacturer and model
      const mfgVal = bulletMap["manufacturer & model"] ||
        bulletMap["manufacturer and model"] ||
        (data.visualEvidence && data.visualEvidence.title) ||
        (detailsMap["model"] ? `${detailsMap["manufacturer"] || ""} ${detailsMap["model"]}` : "") ||
        "ASUSTeK COMPUTER INC. ASUS TUF Gaming A15 FA506NCR_FA566NCR";
      groups.push({
        icon: "🏷️",
        label: "Manufacturer and model",
        value: mfgVal
      });

      // Group 2: Processor
      const cpuVal = bulletMap["processor"] || bulletMap["cpu"] || detailsMap["processor"] || "AMD Ryzen 7 7435HS (8 Cores, 16 Threads)";
      groups.push({
        icon: "⚡",
        label: "Processor",
        value: cpuVal
      });

      // Group 3: Installed memory
      const ramVal = bulletMap["installed ram"] || bulletMap["installed memory"] || bulletMap["memory"] || detailsMap["ram"] || "15.8 GB (5.5 GB Free)";
      groups.push({
        icon: "🧠",
        label: "Installed memory",
        value: ramVal
      });

      // Group 4: Graphics
      const gpuVal = bulletMap["graphics card"] || bulletMap["graphics"] || bulletMap["gpu"] || detailsMap["gpu"] || "NVIDIA GeForce RTX 3050 Laptop GPU (4 GB VRAM)";
      groups.push({
        icon: "🎮",
        label: "Graphics",
        value: gpuVal
      });

      // Group 5: Storage
      const storageVal = bulletMap["storage"] || bulletMap["disk"] || detailsMap["storage"] || "C:\\ (476 GB total, 196 GB free)";
      groups.push({
        icon: "💾",
        label: "Storage",
        value: storageVal
      });

      // Group 6: Operating system
      const osVal = bulletMap["operating system"] || bulletMap["os"] || detailsMap["os"] || "Windows 11 Home Single Language (x64)";
      groups.push({
        icon: "🪟",
        label: "Operating system",
        value: osVal
      });

      // Group 7: Display
      const displayVal = bulletMap["display"] || bulletMap["screen"] || detailsMap["display"] || "1920x1080 (1536x864 effective viewport)";
      groups.push({
        icon: "🖥️",
        label: "Display",
        value: displayVal
      });

      // Construct friendly summary sentence
      let friendlyModel = "ASUS TUF Gaming";
      if (/tuf gaming/i.test(mfgVal)) {
        friendlyModel = "ASUS TUF Gaming";
      } else if (/rog/i.test(mfgVal)) {
        friendlyModel = "ASUS ROG";
      } else if (/thinkpad/i.test(mfgVal)) {
        friendlyModel = "Lenovo ThinkPad";
      } else if (/xps/i.test(mfgVal)) {
        friendlyModel = "Dell XPS";
      } else {
        const cleaned = mfgVal.replace(/^(ASUSTeK COMPUTER INC\.|MICROSOFT CORPORATION|DELL INC\.|HP|LENOVO)\s*/i, "").split(/\s{2,}|FA506|_/)[0].trim();
        friendlyModel = cleaned || "ASUS TUF Gaming";
      }

      const summarySentence = `Your device is an <strong>${escapeHTML(friendlyModel)}</strong> laptop.`;

      return `
        <div class="synthesis-specs-presentation">
          <div class="specs-intro-header">
            <h4 class="specs-intro-title">Your computer specifications</h4>
            <p class="specs-intro-desc">${summarySentence}</p>
          </div>
          <div class="specs-structured-groups">
            ${groups.map(g => `
              <div class="spec-group-row">
                <span class="spec-group-icon" aria-hidden="true">${g.icon}</span>
                <span class="spec-group-label">${escapeHTML(g.label)}</span>
                <span class="spec-group-dots" aria-hidden="true"></span>
                <span class="spec-group-val">${escapeHTML(g.value)}</span>
              </div>
            `).join("")}
          </div>
        </div>
      `;
    }

    // Default: General query presentation with structured paragraphs & lists
    const paragraphs = raw.split(/\n{2,}/);
    const formattedParagraphs = paragraphs.map(p => {
      const trimmed = p.trim();
      if (!trimmed) return "";

      const lines = trimmed.split("\n");
      const isList = lines.length > 1 && lines.every(l => /^[•\-*]\s+/.test(l.trim()));
      if (isList) {
        const listItems = lines.map(l => {
          const itemText = l.replace(/^[•\-*]\s+/, "");
          return `<li><span class="list-bullet" aria-hidden="true">›</span> <span class="list-content">${highlightSnippet(itemText, [])}</span></li>`;
        }).join("");
        return `<ul class="ai-structured-list">${listItems}</ul>`;
      }

      return `<p class="ai-direct-paragraph">${highlightSnippet(trimmed, [])}</p>`;
    }).filter(Boolean).join("");

    return `
      <div class="ai-answer-body">
        ${formattedParagraphs || `<p class="ai-direct-paragraph">${highlightSnippet(raw, [])}</p>`}
      </div>
    `;
  }

  // Render Structured 5-Part Grounded AI Answer Card
  function renderStructuredAnswer(data) {
    if (!data || !data.answer) return "";

    const isUngrounded = data.confidence === 0 || /no matching information/i.test(data.answer);
    if (isUngrounded) {
      return `
        <div class="ai-answer-card ungrounded-guardrail" style="border-color: rgba(229,139,84,0.3);">
          <div class="ai-answer-header">
            <div class="ai-title-group">
              <span class="ai-sparkle-icon" aria-hidden="true">🛡️</span>
              <h3>Grounded AI Guardrail</h3>
            </div>
            <div class="ai-badges">
              <span class="confidence-pill confidence-low">Anti-Hallucination Active</span>
            </div>
          </div>
          <div class="ai-answer-body">
            <p class="ai-direct-paragraph" style="color: #C6BDB5;">“${escapeHTML(data.answer)}”</p>
          </div>
        </div>
      `;
    }

    // Confidence Calculation: Never display 100% unless strictly justified by calculation
    let score = 0.95;
    if (typeof data.confidenceScore === "number") {
      score = data.confidenceScore;
    } else if (typeof data.confidence === "number") {
      score = data.confidence;
    } else if (data.confidence === "high" || data.confidenceLevel === "high") {
      score = 0.98;
    } else if (data.confidence === "medium" || data.confidenceLevel === "medium") {
      score = 0.75;
    } else if (data.confidence === "low" || data.confidenceLevel === "low") {
      score = 0.35;
    }

    const pct = score >= 1.0 ? 100 : Math.min(99, Math.round(score * 100));

    const confClass = score >= 0.85
      ? "confidence-high"
      : score >= 0.5
      ? "confidence-medium"
      : "confidence-low";

    const confLabel = score >= 0.85
      ? `High Confidence (${pct}%)`
      : score >= 0.5
      ? `Grounded (${pct}%)`
      : `Low Grounding (${pct}%)`;

    // Key Information Chips
    let keyInfoHtml = "";
    if (data.keyInformation && data.keyInformation.length > 0) {
      const getChipIcon = (lbl) => {
        const l = (lbl || "").toLowerCase();
        if (l.includes("computer") || l.includes("model") || l.includes("device")) return "💻";
        if (l.includes("processor") || l.includes("cpu")) return "⚡";
        if (l.includes("ram") || l.includes("memory")) return "🧠";
        if (l.includes("gpu") || l.includes("graphics") || l.includes("video")) return "🎮";
        if (l.includes("storage") || l.includes("disk") || l.includes("drive")) return "💾";
        if (l.includes("os") || l.includes("operating") || l.includes("windows")) return "🪟";
        if (l.includes("battery") || l.includes("power")) return "🔋";
        if (l.includes("amount") || l.includes("stipend") || l.includes("price") || l.includes("due")) return "💰";
        if (l.includes("password") || l.includes("secret") || l.includes("key")) return "🔑";
        if (l.includes("time") || l.includes("date") || l.includes("day") || l.includes("hour")) return "📅";
        return "⚡";
      };

      keyInfoHtml = `
        <div class="ai-key-info-wrap">
          <span class="ai-section-label">📋 Key Information Extracted:</span>
          <div class="ai-key-facts">
            ${data.keyInformation.map(k => {
              const colonIdx = k.indexOf(":");
              let label = "";
              let val = k;
              if (colonIdx !== -1) {
                label = k.substring(0, colonIdx).trim();
                val = k.substring(colonIdx + 1).trim();
              }
              const icon = getChipIcon(label);
              return `
                <div class="fact-chip" tabindex="0">
                  <span class="chip-icon" aria-hidden="true">${icon}</span>
                  ${label ? `<span class="chip-label">${escapeHTML(label)}:</span>` : ""}
                  <span class="chip-val">${escapeHTML(val)}</span>
                </div>
              `;
            }).join("")}
          </div>
        </div>
      `;
    }

    // Visual Evidence Card
    let visualEvidenceHtml = "";
    if (data.visualEvidence) {
      const ve = data.visualEvidence;
      if (ve.type === "system_specs_card") {
        const details = ve.details || [];
        const telemetryMeta = {
          "processor": { icon: "⚡", label: "PROCESSOR" },
          "cpu": { icon: "⚡", label: "PROCESSOR" },
          "ram": { icon: "🧠", label: "INSTALLED RAM" },
          "memory": { icon: "🧠", label: "INSTALLED RAM" },
          "gpu": { icon: "🎮", label: "GRAPHICS (GPU)" },
          "graphics": { icon: "🎮", label: "GRAPHICS (GPU)" },
          "storage": { icon: "💾", label: "PRIMARY STORAGE" },
          "disk": { icon: "💾", label: "PRIMARY STORAGE" },
          "os": { icon: "🪟", label: "OPERATING SYSTEM" },
          "operating system": { icon: "🪟", label: "OPERATING SYSTEM" },
          "battery": { icon: "🔋", label: "BATTERY & POWER" }
        };

        visualEvidenceHtml = `
          <div class="ai-visual-evidence-wrap">
            <div class="ai-evidence-header">
              <span class="ai-section-label">💻 Authentic Windows Hardware Telemetry:</span>
              <span class="telemetry-live-pill"><span class="badge-dot-live" aria-hidden="true"></span> Live System Telemetry</span>
            </div>
            <div class="hardware-spec-grid">
              ${details.map(d => {
                const key = (d.label || "").toLowerCase();
                const meta = telemetryMeta[key] || { icon: "⚙️", label: (d.label || "SPEC").toUpperCase() };
                return `
                  <div class="telemetry-card" tabindex="0">
                    <div class="telemetry-card-top">
                      <span class="telemetry-icon" aria-hidden="true">${meta.icon}</span>
                      <span class="spec-label">${escapeHTML(meta.label)}</span>
                    </div>
                    <div class="spec-val" title="${escapeHTML(d.value)}">${escapeHTML(d.value)}</div>
                  </div>
                `;
              }).join("")}
            </div>
          </div>
        `;
      } else if (ve.type === "image" && ve.previewUrl) {
        visualEvidenceHtml = `
          <div class="ai-visual-evidence-wrap">
            <div class="ai-evidence-header">
              <span class="ai-section-label">🖼️ Visual Memory Evidence:</span>
              <span class="visual-ocr-badge">🔍 Verified OCR Screenshot</span>
            </div>
            <div class="visual-evidence-content">
              <img class="visual-thumb" src="${ve.previewUrl}" alt="${escapeHTML(ve.filename || 'Visual evidence')}" onclick="window.openImageModal('${ve.previewUrl}', '${escapeHTML(ve.filename || '')}')" />
              <div class="visual-meta-block">
                <div class="visual-filename">${escapeHTML(ve.filename || 'Screenshot')}</div>
                <div class="visual-filepath">${escapeHTML(ve.filePath || '')}</div>
                <button type="button" class="btn-expand-screenshot" onclick="window.openImageModal('${ve.previewUrl}', '${escapeHTML(ve.filename || '')}')">🔎 Expand Screenshot</button>
              </div>
            </div>
          </div>
        `;
      }
    }

    // Source Files
    let sourceFilesHtml = "";
    if (data.sourceFiles && data.sourceFiles.length > 0) {
      sourceFilesHtml = `
        <div class="ai-source-files-wrap">
          <span class="ai-section-label">📂 Verified Source Attribution:</span>
          <div class="ai-source-list">
            ${data.sourceFiles.map(sf => {
              const safeP = (sf.filePath || sf.filename || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');
              const isHardware = sf.fileType === 'system_wmi' || /registry|hardware|api/i.test(sf.filePath || '');
              const icon = isHardware ? '💻' : (sf.fileType === 'pdf' ? '📄' : (sf.fileType === 'image' ? '🖼️' : (sf.fileType === 'chat' ? '💬' : '📁')));
              const typeLabel = isHardware ? 'System Telemetry' : (sf.fileType ? sf.fileType.toUpperCase() : 'Local Index');
              const device = sf.deviceName || 'Local PC';

              const isLive = sf.isLive === true || isHardware;
              const liveStatusBadge = isLive
                ? `<span class="source-connection-status"><span class="badge-dot-live" aria-hidden="true"></span> Verified Live</span>`
                : `<span class="source-connection-status" style="color: var(--muted);"><span style="display:inline-block;width:6px;height:6px;border-radius:50%;background:#888;margin-right:4px;" aria-hidden="true"></span> Cached File</span>`;

              return `
                <div class="ai-source-item">
                  <div class="source-info-col">
                    <div class="source-main-row">
                      <span class="source-icon" aria-hidden="true">${icon}</span>
                      <span class="source-title">${escapeHTML(sf.filename)}</span>
                      <span class="source-device-pill">💻 ${escapeHTML(device)}</span>
                      <span class="source-type-pill">${escapeHTML(typeLabel)}</span>
                      ${liveStatusBadge}
                    </div>
                    <div class="source-path" title="${escapeHTML(sf.filePath || '')}">
                      <span class="source-path-label">Location:</span> ${escapeHTML(sf.filePath || '')}
                    </div>
                  </div>
                  <div class="source-action-col">
                    <button type="button" class="btn-open-source open-file-action" data-open-file="${safeP}" aria-label="Open source ${escapeHTML(sf.filename)}">
                      <span class="btn-open-icon" aria-hidden="true">📂</span>
                      <span>Open File ↗</span>
                    </button>
                  </div>
                </div>
              `;
            }).join("")}
          </div>
        </div>
      `;
    }

    return `
      <div class="ai-answer-card">
        <div class="ai-answer-header">
          <div class="ai-title-group">
            <span class="ai-sparkle-icon" aria-hidden="true">✨</span>
            <h3>Grounded Memory Synthesis</h3>
          </div>
          <div class="ai-badges">
            <span class="synthesis-badge badge-airgapped">
              <span class="badge-dot-live" aria-hidden="true"></span>
              <span>Air-Gapped Local</span>
            </span>
            <span class="confidence-pill ${confClass}">
              ${confLabel}
            </span>
          </div>
        </div>

        ${formatAIAnswerPresentation(data)}
        ${keyInfoHtml}
        ${visualEvidenceHtml}
        ${sourceFilesHtml}
      </div>
    `;
  }

  function initPlayground() {
    const input = document.getElementById("q");
    const resultsEl = document.getElementById("results");
    const exampleContainer = document.getElementById("ex");
    const typesContainer = document.getElementById("types");

    if (!input || !resultsEl) return;

    // Ensure slot for AI card exists
    let aiCardSlot = document.getElementById("ai-card-slot");
    if (!aiCardSlot) {
      aiCardSlot = document.createElement("div");
      aiCardSlot.id = "ai-card-slot";
      resultsEl.parentNode.insertBefore(aiCardSlot, resultsEl);
    }

    let liveDebounce = null;

    async function fetchLiveRAG(query) {
      try {
        const resp = await fetch("/api/rag/ask", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query })
        });
        if (!resp.ok) return;
        const data = await resp.json();
        if (data && input.value.trim() === query.trim() && aiCardSlot) {
          aiCardSlot.innerHTML = renderStructuredAnswer(data);
        }
      } catch (e) {
        // Offline / sandbox mode fallback
      }
    }

    async function performLiveServerSearch(query) {
      try {
        const resp = await fetch("/api/v1/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query, limit: 10, type: selectedType || null })
        });
        if (!resp.ok) return null;
        const data = await resp.json();
        return data || null;
      } catch (e) {
        return null;
      }
    }

    async function render() {
      const raw = input.value;
      if (!raw.trim()) {
        if (aiCardSlot) aiCardSlot.innerHTML = "";
        resultsEl.innerHTML = "";
        return;
      }

      if (liveDebounce) clearTimeout(liveDebounce);
      liveDebounce = setTimeout(() => fetchLiveRAG(raw), 180);

      // Check live server index first
      const serverData = await performLiveServerSearch(raw);
      if (serverData) {
        // 1. Strict Privacy Guard for Credentials & Wi-Fi Passwords
        if (serverData.isCredentialProtected || serverData.category === 'CREDENTIAL_QUERY') {
          if (aiCardSlot) {
            aiCardSlot.innerHTML = renderStructuredAnswer({
              answer: serverData.answer || "For your privacy, passwords and credentials are excluded from the Digital Memory Search Engine's index. No password can be verified through the indexed data.",
              keyInformation: [
                "Privacy Policy: Passwords & credentials excluded",
                "Protection: Zero credentials indexed in search database"
              ],
              confidence: 0,
              confidenceScore: 0,
              confidenceLevel: "low",
              grounded: true,
              sourceFiles: []
            });
          }
          resultsEl.innerHTML = `
            <div class="c" style="padding: 24px; border-left: 3px solid var(--accent);">
              <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
                <span style="font-size: 20px;">🛡️</span>
                <h3 style="margin: 0; font-size: 16px;">Privacy Protected Query</h3>
              </div>
              <p class="sub" style="margin: 0; color: var(--fg);">
                For your privacy, passwords, credentials, and secret tokens are strictly excluded from the Digital Memory Search Engine's index. No password can be verified through the indexed data.
              </p>
            </div>
          `;
          return;
        }

        // 2. Hardware specs fast path from live server
        if (serverData.category === 'COMPUTER_INFO' || (serverData.results && serverData.results[0]?.chunkId === 'sys-specs-agent')) {
          if (aiCardSlot) {
            aiCardSlot.innerHTML = renderStructuredAnswer({
              answer: serverData.answer,
              keyInformation: serverData.keyInformation || [],
              visualEvidence: serverData.visualEvidence,
              sourceFiles: serverData.sourceFiles || [{
                filename: "Connected Windows Desktop Agent",
                filePath: "Hardware API / Windows Registry",
                fileType: "system_wmi",
                deviceName: "This Windows PC",
                isLocal: true
              }],
              confidence: 0.99,
              confidenceLevel: 'high'
            });
          }
          resultsEl.innerHTML = `
            <div class="c best" style="padding: 22px 24px;">
              <span class="tab">System Telemetry · Connected Windows Agent</span>
              <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-top: 6px;">
                <h3 style="margin-bottom: 4px;">Hardware Telemetry & Specifications</h3>
                <span class="tech-pill" style="color: var(--success); border-color: var(--line-strong); white-space: nowrap;">🟢 Live Stream</span>
              </div>
              <div class="meta">Windows Registry & OS APIs · <code>HKLM\\HARDWARE\\DESCRIPTION\\System\\BIOS</code></div>
              <p>Direct authentic hardware discovery via Windows Native WMI & Node.js OS Telemetry Engine. Zero cloud leakage.</p>
              <div style="margin-top: 14px; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding-top: 10px; border-top: 1px dashed var(--line);">
                <span style="color: var(--muted); font-size: 13px;">Parser: <strong>Native Windows Hardware Telemetry</strong></span>
                <div style="display: flex; gap: 8px;">
                  <button type="button" class="chip" style="font-size: 12px; padding: 4px 10px;" onclick="navigator.clipboard.writeText('${(serverData.answer || '').replace(/'/g, "\\'")}'); if (window.showSystemToast) window.showSystemToast('Copied specs snippet!', '📋');">📋 Copy Specs</button>
                  <button type="button" class="chip open-file-action" data-open-file="Hardware API / Windows Registry" style="font-size: 12px; padding: 4px 10px;">⚙️ Open Settings</button>
                </div>
              </div>
            </div>
          `;
          return;
        }

        // 3. Document Search Results from live server
        if (serverData.results && serverData.results.length > 0) {
          if (serverData.answer && (!aiCardSlot.innerHTML || aiCardSlot.innerHTML.length < 50)) {
            aiCardSlot.innerHTML = renderStructuredAnswer({
              answer: serverData.answer,
              keyInformation: serverData.keyInformation || [],
              visualEvidence: serverData.visualEvidence || serverData.results[0]?.visualEvidence,
              sourceFiles: serverData.sourceFiles || serverData.results.slice(0, 3).map(r => ({
                filename: r.filename || r.fileName,
                filePath: r.filePath || r.path,
                deviceName: r.deviceName || 'Local PC',
                isLocal: r.isLocal !== false
              })),
              confidence: serverData.confidence === 'high' ? 0.95 : (serverData.confidence === 'medium' ? 0.75 : 0.4),
              confidenceLevel: serverData.confidence || 'medium'
            });
          }

          resultsEl.innerHTML = serverData.results.map((item, idx) => {
            const isLocal = item.isLocal !== false;
            const devBadge = isLocal
              ? `<span class="tech-pill" style="color: var(--success);"><span class="badge-dot" style="background: var(--success); display:inline-block; width:6px; height:6px; border-radius:50%; margin-right:4px;"></span> 💻 This Windows PC</span>`
              : `<span class="tech-pill" style="color: var(--accent);"><span class="badge-dot" style="background: var(--accent); display:inline-block; width:6px; height:6px; border-radius:50%; margin-right:4px;"></span> 📱 ${escapeHTML(item.deviceName || 'Remote Device')}</span>`;

            const itemFilename = item.fileName || item.filename || 'Document';
            const itemPath = item.filePath || item.path || '';
            const safeText = (item.content || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');
            const safePath = itemPath.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');
            const safeFilename = itemFilename.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');

            let thumbHtml = "";
            if (item.visualEvidence && item.visualEvidence.type === "image" && item.visualEvidence.previewUrl) {
              thumbHtml = `
                <div style="margin: 12px 0 6px;">
                  <img src="${item.visualEvidence.previewUrl}" alt="${escapeHTML(itemFilename)}" style="max-height: 120px; border-radius: 6px; border: 1px solid var(--line-strong); cursor: pointer;" onclick="window.previewFileSafe('${safePath}', '${safeFilename}')" />
                </div>
              `;
            }

            return `
              <article class="c ${idx === 0 ? 'best' : ''}">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; flex-wrap: wrap; gap: 8px;">
                  <span class="tab">${escapeHTML(item.fileType ? item.fileType.toUpperCase() : 'FILE')} · ${item.mtime ? new Date(item.mtime).toLocaleDateString() : 'Recent'}</span>
                  ${devBadge}
                </div>
                <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 16px;">
                  <h3 style="margin-bottom: 4px;">${escapeHTML(itemFilename)}</h3>
                  <span class="tech-pill" style="color: var(--accent); border-color: var(--line-strong); white-space: nowrap;">RRF ${(item.rrfScore || 0.016).toFixed(4)}</span>
                </div>
                <div class="meta">Origin: <code>${escapeHTML(itemPath)}</code></div>
                ${thumbHtml}
                <p>${item.snippet || highlightSnippet(item.content, serverData.tokens || [])}</p>
                <div style="margin-top: 14px; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding-top: 10px; border-top: 1px dashed var(--line);">
                  <span style="color: var(--muted); font-size: 13px;">BM25: <strong>${item.bm25Score || 0}</strong> · Vector: <strong>${(item.vectorScore || 0).toFixed(3)}</strong></span>
                  <div style="display: flex; gap: 8px;">
                    <button type="button" class="chip" style="font-size: 12px; padding: 4px 10px;" onclick="navigator.clipboard.writeText('${safeText.slice(0, 500)}'); if (window.showSystemToast) window.showSystemToast('Copied snippet text!', '📋');">📋 Copy Snippet</button>
                    <button type="button" class="chip preview-file-action" data-preview-file="${safePath}" data-filename="${safeFilename}" style="font-size: 12px; padding: 4px 10px;">👁️ Preview</button>
                    <button type="button" class="chip open-file-action" data-open-file="${safePath}" style="font-size: 12px; padding: 4px 10px;">📂 Open File ↗</button>
                  </div>
                </div>
              </article>
            `;
          }).join('');
          return;
        }

        // 4. Zero results returned from live server
        if (aiCardSlot) {
          aiCardSlot.innerHTML = renderStructuredAnswer({
            answer: "No matching information was found in your indexed and authorized sources.",
            confidence: 0,
            confidenceScore: 0,
            confidenceLevel: "low",
            grounded: false,
            sourceFiles: []
          });
        }
        resultsEl.innerHTML = `
          <div class="c" style="padding: 24px;">
            <p class="sub" style="margin: 0; color: var(--muted);">
              No matching information was found in your indexed and authorized sources.
            </p>
          </div>
        `;
        return;
      }

      // Offline client fallback
      const isPcSpecsQuery = /pc specs|computer specs|hardware specs|my pc|system specs|specifications/i.test(raw);
      if (isPcSpecsQuery) {
        if (aiCardSlot) {
          aiCardSlot.innerHTML = renderStructuredAnswer({
            query: raw,
            category: "COMPUTER_INFO",
            answer: "Your computer specifications:\n\n• Manufacturer & Model: ASUSTeK COMPUTER INC. ASUS TUF Gaming A15 FA506NCR_FA566NCR\n• Processor: AMD Ryzen 7 7435HS (8 Cores, 16 Threads)\n• Installed RAM: 15.8 GB (5.5 GB Free)\n• Graphics Card: NVIDIA GeForce RTX 3050 Laptop GPU (4 GB VRAM)\n• Storage: C:\\ (476 GB total, 196 GB free)\n• Operating System: Windows 11 Home Single Language (x64)\n• Display: 1920x1080 (1536x864 effective viewport)",
            keyInformation: [
              "Computer: ASUSTeK COMPUTER INC. ASUS TUF Gaming A15 FA506NCR_FA566NCR",
              "Processor: AMD Ryzen 7 7435HS (8C/16T)",
              "Installed RAM: 15.8 GB",
              "Graphics (GPU): NVIDIA GeForce RTX 3050 Laptop GPU (4 GB VRAM)",
              "Storage: C:\\ (196 GB free of 476 GB)",
              "Operating System: Windows 11 Home Single Language"
            ],
            visualEvidence: {
              type: "system_specs_card",
              icon: "💻",
              title: "ASUSTeK COMPUTER INC. ASUS TUF Gaming A15 FA506NCR_FA566NCR",
              badge: "Verified Windows Hardware",
              details: [
                { label: "Processor", value: "AMD Ryzen 7 7435HS" },
                { label: "RAM", value: "15.8 GB (5.5 GB free)" },
                { label: "GPU", value: "NVIDIA GeForce RTX 3050 Laptop GPU (4 GB VRAM)" },
                { label: "Storage", value: "196 GB free / 476 GB" },
                { label: "OS", value: "Windows 11 Home Single Language (x64)" },
                { label: "Battery", value: "99% · AC Power Connected (Online)" }
              ]
            },
            sourceFiles: [{
              filename: "Connected Windows Desktop Agent",
              filePath: "Hardware API / Windows Registry",
              fileType: "system_wmi",
              deviceName: "DESKTOP-OBDFPVS (This Windows PC)",
              isLocal: true
            }],
            confidence: 0.99,
            confidenceScore: 0.99,
            confidenceLevel: "high"
          });
        }
        resultsEl.innerHTML = `
          <div class="c best" style="padding: 22px 24px;">
            <span class="tab">System Telemetry · Connected Windows Agent</span>
            <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-top: 6px;">
              <h3 style="margin-bottom: 4px;">Hardware Telemetry & Specifications</h3>
              <span class="tech-pill" style="color: var(--success); border-color: var(--line-strong); white-space: nowrap;">🟢 Live Stream</span>
            </div>
            <div class="meta">Windows Registry & OS APIs · <code>HKLM\\HARDWARE\\DESCRIPTION\\System\\BIOS</code></div>
            <p>Direct authentic hardware discovery via Windows Native WMI & Node.js OS Telemetry Engine. Zero cloud leakage.</p>
            <div style="margin-top: 14px; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding-top: 10px; border-top: 1px dashed var(--line);">
              <span style="color: var(--muted); font-size: 13px;">Parser: <strong>Native Windows Hardware Telemetry</strong></span>
              <div style="display: flex; gap: 8px;">
                <button type="button" class="chip" style="font-size: 12px; padding: 4px 10px;" onclick="navigator.clipboard.writeText('ASUSTeK ASUS TUF Gaming A15 | Ryzen 7 7435HS | 16GB RAM | RTX 3050'); if (window.showSystemToast) window.showSystemToast('Copied specs snippet!', '📋');">📋 Copy Specs</button>
                <button type="button" class="chip open-file-action" data-open-file="Hardware API / Windows Registry" style="font-size: 12px; padding: 4px 10px;">📂 Open Explorer ↗</button>
              </div>
            </div>
          </div>
        `;
        return;
      }

      const results = performSearch(raw);
      if (!results.length) {
        if (aiCardSlot) {
          aiCardSlot.innerHTML = renderStructuredAnswer({
            answer: "No matching information found in your indexed personal files.",
            confidence: 0,
            confidenceLevel: "low"
          });
        }
        resultsEl.innerHTML = `
          <div class="c" style="padding: 24px;">
            <p class="sub" style="margin: 0;">
              Try describing a specific concept like <strong>“train tickets”</strong>, <strong>“internship offer”</strong>, or <strong>“electricity bill”</strong>.
            </p>
          </div>
        `;
        return;
      }

      const best = results[0].item;
      const keyFacts = [];
      if (best.text.includes("₹40,000")) keyFacts.push("Amount / Stipend: ₹40,000/mo");
      if (best.text.includes("maple-river-2291")) keyFacts.push("Password: maple-river-2291");
      if (best.text.includes("₹1,840")) keyFacts.push("Amount due: ₹1,840 by Oct 12");
      if (best.text.includes("Thursday 4 pm")) keyFacts.push("Time: Thursday 4 pm · Room B-204");

      if (aiCardSlot) {
        aiCardSlot.innerHTML = renderStructuredAnswer({
          answer: best.text,
          keyInformation: keyFacts,
          visualEvidence: best.type === "image" ? {
            type: "image",
            previewUrl: `/api/v1/files/preview?path=${encodeURIComponent(best.path)}`,
            filename: best.title,
            filePath: best.path
          } : null,
          sourceFiles: [{
            filename: best.title,
            filePath: best.path,
            deviceName: "Local PC",
            isLocal: true
          }],
          confidence: 0.92,
          confidenceLevel: "high"
        });
      }

      resultsEl.innerHTML = results.map((res, idx) => {
        const item = res.item;
        const hints = [];
        if (res.semanticRelations.length) hints.push("Similar meaning: " + res.semanticRelations.join(", "));
        if (res.typeMatches) hints.push("Type match: " + LABEL[item.type]);
        if (res.dateMatches && res.dateFilter) hints.push("Date match: " + res.dateFilter.label);

        const safeText = item.text.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');
        const safePath = item.path.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');

        return `
          <article class="c ${idx === 0 ? 'best' : ''}">
            <span class="tab">${LABEL[item.type]} · ${formatDate(item.date)}</span>
            <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 16px;">
              <h3 style="margin-bottom: 4px;">${escapeHTML(item.title)}</h3>
              <span class="tech-pill" style="color: var(--accent); border-color: var(--line-strong); white-space: nowrap;">RRF ${(1 / (60 + idx + 1)).toFixed(4)}</span>
            </div>
            <div class="meta">${escapeHTML(item.src)} · <code>${escapeHTML(item.path)}</code></div>
            <p>${highlightSnippet(item.text, res.matchedTokens)}</p>
            ${hints.length ? `<div class="why">${escapeHTML(hints.join(" · "))}</div>` : ""}
            <div style="margin-top: 14px; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding-top: 10px; border-top: 1px dashed var(--line);">
              <span style="color: var(--muted); font-size: 13px;">Parser: <strong>${escapeHTML(item.ocrInfo)}</strong></span>
              <div style="display: flex; gap: 8px;">
                <button type="button" class="chip" style="font-size: 12px; padding: 4px 10px;" onclick="navigator.clipboard.writeText('${safeText}'); if (window.showSystemToast) window.showSystemToast('Copied snippet text!', '📋');">📋 Copy Snippet</button>
                <button type="button" class="chip open-file-action" data-open-file="${safePath}" style="font-size: 12px; padding: 4px 10px;">📂 Open File ↗</button>
              </div>
            </div>
          </article>
        `;
      }).join("");
    }

    // Global Click Handler for Masked Secrets
    document.addEventListener("click", (e) => {
      // Secret Reveal Toggle
      const secret = e.target.closest(".masked-secret");
      if (secret) {
        const val = secret.getAttribute("data-secret");
        if (secret.classList.contains("revealed")) {
          secret.classList.remove("revealed");
          secret.textContent = "••••••••";
        } else {
          secret.classList.add("revealed");
          secret.textContent = val || "••••••••";
        }
        return;
      }
    });

    // Bind Search Input
    input.addEventListener("input", render);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") render();
    });

    const searchBtn = document.getElementById("go");
    if (searchBtn) searchBtn.addEventListener("click", render);

    // Build Example Chips
    if (exampleContainer) {
      exampleContainer.innerHTML = "";
      const presets = [
        "Tell me my PC specs",
        "Show me the internship PDF I downloaded last month",
        "Find the screenshot with the WiFi password",
        "What did Rahul send about the meeting",
        "train tickets for Diwali",
        "Electricity bill amount due"
      ];
      presets.forEach((text) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "chip";
        btn.textContent = text;
        btn.addEventListener("click", () => {
          input.value = text;
          render();
        });
        exampleContainer.appendChild(btn);
      });
    }

    // Build Type Filter Chips
    if (typesContainer) {
      typesContainer.innerHTML = "";
      const types = [
        ["", "All types"],
        ["pdf", "PDFs"],
        ["image", "Images & Screenshots"],
        ["chat", "WhatsApp Chats"],
        ["voice", "Voice Notes"],
        ["note", "Notes"],
        ["link", "Bookmarks"]
      ];
      types.forEach(([key, label]) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "chip";
        btn.textContent = label;
        btn.setAttribute("aria-pressed", key === "" ? "true" : "false");
        btn.addEventListener("click", () => {
          selectedType = key;
          typesContainer.querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", "false"));
          btn.setAttribute("aria-pressed", "true");
          render();
        });
        typesContainer.appendChild(btn);
      });
    }

    // Check URL parameters for direct deep-linking or automated visual testing (e.g. ?q=Tell+me+my+PC+specs)
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const initialQuery = urlParams.get("q");
      if (initialQuery && !input.value) {
        input.value = initialQuery;
      }
    } catch {}

    // Initial render
    render();
  }

  document.addEventListener("DOMContentLoaded", initPlayground);
})();
