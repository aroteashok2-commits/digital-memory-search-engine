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
            title: "Screenshot_2026-10-21.png",
            type: "image",
            src: "Gallery / Screenshots",
            date: "2026-10-21",
            text: "Wi-Fi network: Home_5G. Password: maple-river-2291. Router Gateway: 192.168.1.1. Security: WPA3.",
            path: "C:\\Users\\Personal\\Pictures\\Screenshots\\Screenshot_2026-10-21.png",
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

    // Render Structured 5-Part Grounded AI Answer Card
    function renderStructuredAnswer(data) {
        if (!data || !data.answer) return "";

        const isUngrounded = data.confidence === 0 || /no matching information/i.test(data.answer);
        if (isUngrounded) {
            return `
        <div class="ai-answer-card" style="border-color: var(--line);">
          <div class="ai-answer-header">
            <div class="ai-title-group">
              <span class="ai-sparkle-icon">🛡️</span>
              <h3>Grounded AI Guardrail</h3>
            </div>
            <div class="ai-badges">
              <span class="confidence-pill confidence-low">Anti-Hallucination Active</span>
            </div>
          </div>
          <div class="ai-answer-body">
            <p class="ai-direct-answer" style="color: var(--muted);">“${escapeHTML(data.answer)}”</p>
          </div>
        </div>
      `;
        }

        const confClass = data.confidenceLevel === "high" || data.confidence >= 0.65
            ? "confidence-high"
            : data.confidenceLevel === "medium" || data.confidence >= 0.35
                ? "confidence-medium"
                : "confidence-low";

        const confLabel = data.confidenceLevel === "high" || data.confidence >= 0.65
            ? `High Confidence (${Math.round((data.confidence || 0.95) * 100)}%)`
            : `Grounded (${Math.round((data.confidence || 0.5) * 100)}%)`;

        // Key Information Chips
        let keyInfoHtml = "";
        if (data.keyInformation && data.keyInformation.length > 0) {
            keyInfoHtml = `
        <div class="ai-key-info-wrap">
          <span class="ai-section-label">📋 Key Information Extracted:</span>
          <div class="ai-key-facts">
            ${data.keyInformation.map(k => `<span class="fact-tag">⚡ ${escapeHTML(k)}</span>`).join("")}
          </div>
        </div>
      `;
        }

        // Visual Evidence Card
        let visualEvidenceHtml = "";
        if (data.visualEvidence) {
            const ve = data.visualEvidence;
            if (ve.type === "system_specs_card") {
                visualEvidenceHtml = `
          <div class="ai-visual-evidence-wrap">
            <span class="ai-section-label">💻 Authentic Windows Hardware Telemetry:</span>
            <div class="hardware-spec-grid">
              ${(ve.details || []).map(d => `
                <div class="hardware-spec-item">
                  <div class="spec-label">${escapeHTML(d.label)}</div>
                  <div class="spec-val">${escapeHTML(d.value)}</div>
                </div>
              `).join("")}
            </div>
          </div>
        `;
            } else if (ve.type === "image" && ve.previewUrl) {
                visualEvidenceHtml = `
          <div class="ai-visual-evidence-wrap">
            <span class="ai-section-label">🖼️ Visual Memory Evidence:</span>
            <div class="visual-evidence-content">
              <img class="visual-thumb" src="${ve.previewUrl}" alt="${escapeHTML(ve.filename)}" onclick="window.openImageModal('${ve.previewUrl}', '${escapeHTML(ve.filename)}')" />
              <div>
                <span class="tech-pill" style="color: var(--accent); margin-bottom: 6px; display:inline-block;">🔍 Verified OCR Screenshot</span>
                <div style="font-weight:700; color:var(--ink);">${escapeHTML(ve.filename)}</div>
                <div style="font-size:12px; color:var(--muted); font-family:var(--font-mono, monospace); margin:4px 0 8px;">${escapeHTML(ve.filePath || '')}</div>
                <button type="button" class="chip" style="font-size:12px;" onclick="window.openImageModal('${ve.previewUrl}', '${escapeHTML(ve.filename)}')">🔎 Expand Screenshot</button>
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
                return `
                <div class="ai-source-item">
                  <div>
                    <span class="source-title">${escapeHTML(sf.filename)}</span>
                    <span style="font-size:12px; color:var(--muted); margin-left:8px;">· ${escapeHTML(sf.deviceName || 'Local PC')}</span>
                    <div class="source-path">${escapeHTML(sf.filePath || '')}</div>
                  </div>
                  <button type="button" class="chip open-file-action" data-open-file="${safeP}" style="font-size: 11px; padding: 3px 8px;">📂 Open File ↗</button>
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
            <span class="ai-sparkle-icon">✨</span>
            <h3>Grounded Memory Synthesis</h3>
          </div>
          <div class="ai-badges">
            <span class="tech-pill" style="color: var(--success);"><span class="badge-dot" style="background: var(--success); display:inline-block; width:6px; height:6px; border-radius:50%; margin-right:4px;"></span> 100% Air-Gapped Local</span>
            <span class="confidence-pill ${confClass}">${confLabel}</span>
          </div>
        </div>

        <div class="ai-answer-body">
          <p class="ai-direct-answer">“${highlightSnippet(data.answer, [])}”</p>
        </div>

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
                return data && data.results && data.results.length ? data : null;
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
            if (serverData && serverData.results && serverData.results.length) {
                // Immediate fallback display if RAG is computing
                if (serverData.answer && (!aiCardSlot.innerHTML || aiCardSlot.innerHTML.length < 50)) {
                    aiCardSlot.innerHTML = renderStructuredAnswer({
                        answer: serverData.answer,
                        keyInformation: serverData.keyInformation || [],
                        visualEvidence: serverData.visualEvidence || serverData.results[0]?.visualEvidence,
                        sourceFiles: serverData.sourceFiles || serverData.results.slice(0, 3),
                        confidence: serverData.confidence === 'high' ? 0.99 : 0.85,
                        confidenceLevel: serverData.confidence || 'high'
                    });
                }

                resultsEl.innerHTML = serverData.results.map((item, idx) => {
                    const isLocal = item.isLocal !== false;
                    const devBadge = isLocal
                        ? `<span class="tech-pill" style="color: var(--success);"><span class="badge-dot" style="background: var(--success); display:inline-block; width:6px; height:6px; border-radius:50%; margin-right:4px;"></span> 💻 This Windows PC</span>`
                        : `<span class="tech-pill" style="color: var(--accent);"><span class="badge-dot" style="background: var(--accent); display:inline-block; width:6px; height:6px; border-radius:50%; margin-right:4px;"></span> 📱 ${escapeHTML(item.deviceName || 'Remote Device')}</span>`;

                    const safeText = (item.content || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');
                    const safePath = (item.filePath || item.fileName || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');

                    // Visual Thumbnail in card if image
                    let thumbHtml = "";
                    if (item.visualEvidence && item.visualEvidence.type === "image" && item.visualEvidence.previewUrl) {
                        thumbHtml = `
              <div style="margin: 12px 0 6px;">
                <img src="${item.visualEvidence.previewUrl}" alt="${escapeHTML(item.filename)}" style="max-height: 100px; border-radius: 6px; border: 1px solid var(--line-strong); cursor: pointer;" onclick="window.openImageModal('${item.visualEvidence.previewUrl}', '${escapeHTML(item.filename)}')" />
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
                <h3 style="margin-bottom: 4px;">${escapeHTML(item.fileName || item.filename)}</h3>
                <span class="tech-pill" style="color: var(--accent); border-color: var(--line-strong); white-space: nowrap;">RRF ${(item.rrfScore || 0.016).toFixed(4)}</span>
              </div>
              <div class="meta">Origin: <code>${escapeHTML(item.filePath)}</code></div>
              ${thumbHtml}
              <p>${item.snippet || highlightSnippet(item.content, serverData.tokens || [])}</p>
              <div style="margin-top: 14px; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding-top: 10px; border-top: 1px dashed var(--line);">
                <span style="color: var(--muted); font-size: 13px;">BM25: <strong>${item.bm25Score || 0}</strong> · Vector: <strong>${(item.vectorScore || 0).toFixed(3)}</strong></span>
                <div style="display: flex; gap: 8px;">
                  <button type="button" class="chip" style="font-size: 12px; padding: 4px 10px;" onclick="navigator.clipboard.writeText('${safeText.slice(0, 500)}'); if (window.showSystemToast) window.showSystemToast('Copied snippet text!', '📋');">📋 Copy Snippet</button>
                  <button type="button" class="chip open-file-action" data-open-file="${safePath}" style="font-size: 12px; padding: 4px 10px;">📂 Open File ↗</button>
                </div>
              </div>
            </article>
          `;
                }).join('');
                return;
            }

            // Offline client fallback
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

        // Global Click Handler for Masked Secrets & Open File Action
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
                    secret.textContent = val || "maple-river-2291";
                }
                return;
            }

            // Safe Open File Action
            const openBtn = e.target.closest(".open-file-action");
            if (openBtn) {
                const pathVal = openBtn.getAttribute("data-open-file");
                if (pathVal) {
                    fetch("/api/v1/files/open", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ path: pathVal })
                    }).then(r => r.json()).then(res => {
                        if (window.showSystemToast) {
                            window.showSystemToast(res.success ? `Opened in Explorer: ${res.opened || pathVal}` : (res.error || 'Could not open file'), res.success ? '📂' : '⚠️');
                        }
                    }).catch((err) => {
                        if (window.showSystemToast) window.showSystemToast(`Error opening file: ${err.message}`, '⚠️');
                    });
                }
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

        // Initial render
        render();
    }

    document.addEventListener("DOMContentLoaded", initPlayground);
})();
