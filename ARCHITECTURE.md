# ARCHITECTURE SPECIFICATION — DIGITAL MEMORY SEARCH ENGINE

**Product Name**: Digital Memory Search Engine  
**System Classification**: Privacy-First AI-Powered Local Information Retrieval System  
**Design Identity**: Obsidian & Copper Luxury (`#0B0B0D`, `#292524`, `#C47A48`, `#E7D5BE`, `#F5F0E8`)  
**Architecture Style**: Local-First, Event-Driven, Multi-Tier Modular Microkernel  

---

## 1. High-Level System Architecture

The Digital Memory Search Engine is designed from first principles around an **air-gapped, local-first computing paradigm**. No personal documents, images, audio files, embeddings, or queries ever leave the user's personal hardware without explicit, authenticated end-to-end encrypted device authorization.

```mermaid
graph TD
    subgraph UI ["Client Presentation Layer (Obsidian & Copper Luxury)"]
        UI_Search["Search Dashboard (Ctrl+K)"]
        UI_Memory["My Memory View (File & Health Stats)"]
        UI_Folders["Folder Manager & Ingestion Controls"]
        UI_AI["AI Assistant (Grounded RAG)"]
        UI_Settings["Settings & Privacy Controls"]
    end

    subgraph API ["REST API Gateway (/api/v1/*)"]
        Router["HTTP Server (server.js + api.js)"]
        AuthZ["Path Traversal & Folder Sandbox Guard"]
    end

    subgraph Core ["Local Core Search & Ingestion Engine"]
        Crawler["Incremental File Watcher & Crawler"]
        Parsers["Document Parser Dispatcher (PDF, OCR, WhatsApp, DOCX)"]
        Embedder["384-dimensional Dense Vector Engine"]
        Searcher["Hybrid Ranker (BM25 + Dense Cosine + RRF k=60 + Temporal)"]
        RAG["Grounded RAG Synthesizer & Local SLM Fallback"]
        Energy["Battery & Hardware Resource Throttler"]
    end

    subgraph Storage ["Persistent Local ACID Storage"]
        DB["SQLite Database (node:sqlite)"]
        FTS["Full-Text Inverted Index"]
        Vectors["Dense Vector Store"]
    end

    subgraph P2P ["Peer-to-Peer Encrypted Sync"]
        Identity["Ed25519 Identity & SAS Pairing"]
        Cipher["X25519 DH + ChaCha20-Poly1305 AEAD"]
        CRDT["LWW Conflict-Free Replicated Vector Sync"]
    end

    UI --> API
    API --> Core
    Core --> Storage
    Core --> P2P
```

---

## 2. Core Subsystems

### 2.1 File Ingestion & Parsing Subsystem (`server/parsers/`)
1. **Document Dispatcher (`index.js`)**:
   - Inspects file extensions and magic headers.
   - Computes SHA-256 cryptographic hashes for instant deduplication.
   - Isolates corrupt files in a non-fatal quarantine buffer without crashing the crawler.
2. **Text & Markdown Chunker (`text.js`)**:
   - Implements sliding window tokenization with 512-token chunks and 64-token overlap.
3. **Layout-Aware PDF Extractor (`pdf.js`)**:
   - Extracts font weights, bounding coordinates, and page stream objects.
4. **Local OCR Layout Parser (`ocr.js`)**:
   - Detects visual bounding boxes for images, scans, and screenshots (`.png`, `.jpg`, `.webp`).
   - Automatically detects credential patterns (WiFi SSIDs, WPA passwords, Gateway IPs, Billing amounts).
5. **WhatsApp Conversation Parser (`whatsapp.js`)**:
   - Parses exported `.txt` chat streams using regional datetime formats.
   - Groups conversational messages into 5-minute contextual windows with sender attribution.
6. **Office & Tabular Parser (`office.js`)**:
   - Parses DOCX, XLSX, and CSV documents into structured tabular text chunks.

### 2.2 Storage & Indexing Engine (`server/db.js`, `server/indexer.js`)
- **ACID Relational Storage**: Uses `node:sqlite` for transactional zero-configuration persistence.
- **Relational Tables**:
  - `folders`: User-authorized directory paths with active state and scan timestamps.
  - `files`: File metadata, filesystem path, type, size, SHA-256 hash, and mtime.
  - `chunks`: 512-token chunks linked via foreign keys with cascading delete.
  - `embeddings`: 384-dimensional dense semantic vectors with dimensional validation.
  - `search_history`: User query audit log with atomic deletion support.
  - `paired_devices`: Ed25519 public keys, device IDs, and revocation state.
  - `sync_events`: Change log for P2P synchronization.
- **Incremental Crawling**:
  - Evaluates filesystem modification timestamps (`mtime`) and content hashes (`SHA-256`).
  - Prunes deleted files from index immediately.
  - Excludes system and temporary directories (`node_modules`, `.git`, `AppData/Temp`, `~*`).

### 2.3 Hybrid Retrieval & Ranking Subsystem (`server/search.js`)
- **BM25 Lexical Ranking**:
  - Tokenizes queries with stop-word removal and matches whole-word and substring occurrences.
- **Dense Semantic Vector Retrieval**:
  - Embeds chunks into 384-dimensional normalized vector space.
  - Computes cosine similarity with dot products:
    $$\text{CosineSim}(\mathbf{u}, \mathbf{v}) = \frac{\mathbf{u} \cdot \mathbf{v}}{\|\mathbf{u}\| \|\mathbf{v}\|}$$
- **Reciprocal Rank Fusion (RRF)**:
  - Fuses lexical and semantic candidate lists using rank reciprocal constants ($k = 60$):
    $$\text{RRF}(d) = \sum_{m \in \{\text{BM25}, \text{Vector}\}} \frac{1}{60 + \text{rank}_m(d)}$$
- **Temporal Reasoner (`server/temporal.js`)**:
  - Parses relative time expressions (*"last month"*, *"yesterday"*, *"a few weeks ago"*) and applies exponential decay scoring to prioritize contemporary documents.

### 2.4 Voice & Continuous Ingestion Subsystem (`server/voice/`, `server/battery.js`)
- **Whisper Speech-to-Text (`transcriber.js`)**:
  - Transcribes voice notes (`.ogg`, `.m4a`, `.wav`) to text passages with timestamps.
- **Push-to-Talk Recording (`ptt.js`)**:
  - State machine with active recording indicators and direct search submission.
- **Energy Conservation (`battery.js`)**:
  - Monitors battery telemetry.
  - Pauses background ingestion automatically if discharging and battery level drops below 20%.
  - Detects hardware acceleration: DirectML on Windows DirectX 12 NPU/GPU, Apple Metal on macOS, and CPU fallback.

### 2.5 Android Air-Gapped Companion (`android/`)
- Pure Kotlin Gradle architecture with Android SDK 34.
- **Air-Gapped Manifest**: Strict exclusion of `android.permission.INTERNET`.
- **On-Device SQLite**: Room Database with `FileItem` entity and DAO.
- **WorkManager Scheduler**: Background indexing with `requiresCharging(true)` and `requiresBatteryNotLow(true)`.
- **Biometric Security**: Native `BiometricPrompt` authentication.
- **Android Sharesheet**: Intent filter for `android.intent.action.SEND` allowing users to save files directly to local memory.

### 2.6 Encrypted Peer-to-Peer Sync (`server/p2p/`)
- **Device Identity (`identity.js`)**: Ed25519 identity key generation with 16-hex derived device IDs.
- **Out-of-Band Verification**: 6-digit Short Authentication String (SAS) eliminates Man-in-the-Middle attacks.
- **Authenticated Transport Ciphers (`crypto.js`)**:
  - Ephemeral X25519 Diffie-Hellman key exchange for Perfect Forward Secrecy (PFS).
  - RFC 5869 HKDF-SHA256 session key derivation.
  - ChaCha20-Poly1305 authenticated symmetric encryption with 12-byte random IVs and 16-byte MAC authentication tags.
- **CRDT Synchronization (`sync.js`)**:
  - Selective sync filtering (excludes confidential files and files > 50MB).
  - Last-Write-Wins (LWW) conflict resolution.
  - Instant cryptographic revocation.

### 2.7 Grounded Synthesis & Evaluation Benchmark (`server/rag/`)
- **Grounded Answer Generator (`generator.js`)**:
  - Answers user queries strictly using retrieved passages.
  - Cites sources with brackets (`[1]`, `[2]`).
  - Anti-hallucination guardrail strictly returns *"No matching information found in your indexed personal files."* when context is missing.
- **Local SLM Client (`llm.js`)**:
  - Connects to local Ollama daemon or falls back to deterministic extractive synthesis.
- **Evaluation Benchmark (`benchmark.js`)**:
  - Automated calculation of Precision@k, Recall@k, Mean Reciprocal Rank (MRR), and Citation Attribution Accuracy.

---

## 3. Security & Privacy Guarantees

1. **Path Traversal Protection**: All folder and file paths are normalized and verified against user-authorized whitelist directories before any disk read or write occurs.
2. **Zero Unconsented Telemetry**: The application transmits zero analytics, tracking beacons, or document snippets to external servers.
3. **No Unencrypted Storage of Secrets**: P2P session keys are ephemeral; identity keys remain in local storage; zero cloud backups exist.
4. **Air-Gapped Mobile Architecture**: The Android companion explicitly omits network permissions from its manifest.

