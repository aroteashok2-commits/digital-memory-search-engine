/**
 * TEST SUITE: PHASE 02 — SPOKEN VOICE TRANSCRIPTION, PTT & WATCHER
 */

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const { LocalSpeechTranscriber } = require('../server/voice/transcriber');
const { PushToTalkController } = require('../server/voice/ptt');
const { ContinuousIngestionWatcher } = require('../server/watcher');
const { BatteryResourceManager } = require('../server/battery');
const { MemoryDatabase } = require('../server/db');
const { MemoryIndexer } = require('../server/indexer');
const { HybridSearchEngine } = require('../server/search');

test('Phase 02 — Speech Transcription Engine', async (t) => {
  const transcriber = new LocalSpeechTranscriber('tiny.en');

  const tempDir = path.join(__dirname, 'temp_audio_test');
  if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });

  const audioPath = path.join(tempDir, 'voice_note_cafe.m4a');
  fs.writeFileSync(audioPath, 'AUDIO_TRANSCRIPT_PAYLOAD:Remember to book the train tickets to Pune for Diwali.\n');

  await t.test('Transcribes audio file and returns text with timestamp segments', () => {
    const res = transcriber.transcribeAudioFile(audioPath);
    assert.strictEqual(res.status, 'ok');
    assert.ok(res.transcriptText.includes('train tickets to Pune'));
    assert.ok(res.segments.length > 0);
    assert.ok(res.segments[0].timeRange.includes('00:00'));
  });

  await t.test('Rejects unsupported audio container extensions', () => {
    const badPath = path.join(tempDir, 'test.unsupported_ext');
    fs.writeFileSync(badPath, 'dummy data');
    const res = transcriber.transcribeAudioFile(badPath);
    assert.strictEqual(res.status, 'unsupported');
    fs.unlinkSync(badPath);
  });

  if (fs.existsSync(audioPath)) fs.unlinkSync(audioPath);
  if (fs.existsSync(tempDir)) fs.rmdirSync(tempDir);
});

test('Phase 02 — Push-to-Talk Voice Query Pipeline', async (t) => {
  const testDbPath = path.join(__dirname, 'test_ptt_memory.db');
  if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);

  const db = new MemoryDatabase(testDbPath);
  const indexer = new MemoryIndexer(db);
  const searchEngine = new HybridSearchEngine(db);
  const transcriber = new LocalSpeechTranscriber('tiny.en');
  const ptt = new PushToTalkController(transcriber, searchEngine);

  // Seed sample file
  const tempDir = path.join(__dirname, 'temp_ptt_docs');
  if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
  const doc = path.join(tempDir, 'Diwali_Train.txt');
  fs.writeFileSync(doc, 'Train tickets confirmed for Diwali departure on 6th morning.');
  indexer.indexFile(doc);

  await t.test('Manages PTT recording state transitions', () => {
    assert.strictEqual(ptt.state, 'idle');
    const start = ptt.startRecording();
    assert.strictEqual(start.status, 'recording_started');
    assert.strictEqual(ptt.state, 'recording');

    // Duplicate start
    const dup = ptt.startRecording();
    assert.strictEqual(dup.status, 'already_recording');

    // Cancel
    const cancel = ptt.cancelRecording();
    assert.strictEqual(cancel.status, 'recording_cancelled');
    assert.strictEqual(ptt.state, 'idle');
  });

  await t.test('Captures voice query, transcribes and returns matching results', () => {
    ptt.startRecording();
    const res = ptt.stopAndSubmit('train tickets for Diwali');
    assert.strictEqual(res.status, 'success');
    assert.strictEqual(res.queryText, 'train tickets for Diwali');
    assert.ok(res.searchResult.results.length > 0);
    assert.strictEqual(res.searchResult.results[0].filename, 'Diwali_Train.txt');
  });

  db.close();
  if (fs.existsSync(doc)) fs.unlinkSync(doc);
  if (fs.existsSync(tempDir)) fs.rmdirSync(tempDir);
  if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
});

test('Phase 02 — Continuous Ingestion Watcher & Battery Safety', async (t) => {
  const testDbPath = path.join(__dirname, 'test_watcher_memory.db');
  if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);

  const db = new MemoryDatabase(testDbPath);
  const indexer = new MemoryIndexer(db);

  await t.test('Battery manager triggers pause below 20% on discharge', () => {
    const batteryDischargingLow = new BatteryResourceManager({
      simulatedBattery: 15,
      simulatedIsCharging: false
    });
    assert.strictEqual(batteryDischargingLow.shouldPauseWork(), true);

    const batteryChargingLow = new BatteryResourceManager({
      simulatedBattery: 15,
      simulatedIsCharging: true
    });
    assert.strictEqual(batteryChargingLow.shouldPauseWork(), false);

    const batteryDischargingHigh = new BatteryResourceManager({
      simulatedBattery: 85,
      simulatedIsCharging: false
    });
    assert.strictEqual(batteryDischargingHigh.shouldPauseWork(), false);
  });

  await t.test('Hardware acceleration detection detects CPU fallback gracefully', () => {
    const battery = new BatteryResourceManager();
    const info = battery.getHardwareAccelerationInfo();
    assert.ok(info.platform);
    assert.ok(info.backend);
    assert.ok(info.cpuCores > 0);
  });

  await t.test('Filesystem watcher debounces rapid writes and ignores temp files', async () => {
    const battery = new BatteryResourceManager();
    const watcher = new ContinuousIngestionWatcher(indexer, battery, 100);

    const watchDir = path.join(__dirname, 'temp_watch_folder');
    if (!fs.existsSync(watchDir)) fs.mkdirSync(watchDir, { recursive: true });

    watcher.watchDirectory(watchDir);

    const targetFile = path.join(watchDir, 'auto_indexed.txt');
    fs.writeFileSync(targetFile, 'First draft of document.');

    // Wait for debounced write
    await new Promise(resolve => setTimeout(resolve, 350));

    const files = db.getAllFiles();
    assert.ok(files.some(f => f.filename === 'auto_indexed.txt'));

    // Temporary download file should be ignored
    const tempDownload = path.join(watchDir, 'test.crdownload');
    fs.writeFileSync(tempDownload, 'incomplete data');
    await new Promise(resolve => setTimeout(resolve, 200));

    const filesAfter = db.getAllFiles();
    assert.ok(!filesAfter.some(f => f.filename.includes('.crdownload')));

    watcher.stopAll();
    if (fs.existsSync(targetFile)) fs.unlinkSync(targetFile);
    if (fs.existsSync(tempDownload)) fs.unlinkSync(tempDownload);
    if (fs.existsSync(watchDir)) fs.rmdirSync(watchDir);
  });

  db.close();
  if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
});

