# Digital Memory Search Engine — Multi-Page Platform

A fully furnished, production-grade website for the **Digital Memory Search Engine**.

Designed with an **archival editorial identity** (tactile filing cabinet tabs, warm highlighter marks, clean editorial rules, and a Sage Paper / Forest Obsidian palette) rather than typical generative AI clichés (generic purple gradients, floating spheres, and buzzwords).

---

## 📂 Site Structure & Pages

1. **[Overview (`index.html`)](index.html)**
   - Hero section featuring the fanned physical card deck.
   - Core cognitive contrast: *How people lose files vs how human memory recalls them*.
   - 4 Human Memory Anchors (Temporal, Visual OCR, Voice & Audio, Conversational RAG).
   - Filename Search vs Memory Search comparison table.
   - Interactive call-to-action banner.

2. **[Try It / Interactive Search (`demo.html`)](demo.html)**
   - Complete working in-browser semantic search runtime.
   - Pre-loaded with 8 realistic personal files across PDFs, Screenshots, WhatsApp chats, Voice notes, and Bookmarks.
   - Natural language query parser with relative date bounds (*"last month"*, *"a few weeks ago"*), synonym groups (*stipend ≈ internship*), and format detection.
   - Filter by file type chips and instant highlighted snippets with match reasoning.

3. **[How It Works (`how.html`)](how.html)**
   - The 5-stage ingestion and retrieval flow: *Collect $\rightarrow$ Read $\rightarrow$ Embed $\rightarrow$ Match $\rightarrow$ Answer*.
   - Query pre-processing breakdown (Meaning vs Type vs Date range).
   - Hybrid Search & Reciprocal Rank Fusion (RRF) explanation.
   - Local technology stack breakdown (PyMuPDF, PaddleOCR, Whisper.cpp, Sentence-Transformers, ChromaDB / SQLite FTS5, Ollama).

4. **[Modalities & Features (`features.html`)](features.html)**
   - Screenshots & Camera Photos: Local OCR layout analysis and credential detection.
   - WhatsApp Exports & Voice Notes: 5-minute contextual windows and Whisper speech-to-text.
   - Downloaded PDFs: Layout-aware chunking and scanned PDF fallback.
   - The Temporal Calendar Engine: Relative expression to calendar window mapping.

5. **[Privacy Manifesto (`privacy.html`)](privacy.html)**
   - The 3 Pillars of Air-Gapped Personal Computing (*Local by design, No account needed, You stay in control*).
   - Storage location and encryption table.
   - Threat model comparison against Windows Recall and Cloud AI tools.

6. **[Roadmap & Download (`roadmap.html`)](roadmap.html)**
   - Phases 1 to 4 (Desktop MVP $\rightarrow$ Voice $\rightarrow$ Mobile Companion $\rightarrow$ P2P Sync).
   - Native installer cards for Windows (`.msi`), macOS (`.dmg`), and Linux (`.AppImage`).
   - Detailed FAQ accordion.

---

## 🎨 Design Features

- **Sage Paper & Forest Obsidian Themes:** Includes an interactive toggle (`☀️ Light` / `🌙 Dark`) with automatic persistence in `localStorage`.
- **Filing Cabinet Tabs:** Every result card and preview features physical-style archival tabs.
- **100% Offline Compatible:** Can be opened directly via `file:///` by double-clicking `index.html`, or hosted via `node server.js`.
