/**
 * TEST SUITE: PHASE 03 — ANDROID COMPANION ARCHITECTURE & CONTRACTS
 */

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');

test('Phase 03 — Android Project Structure & Manifest Validation', async (t) => {
  const androidRoot = path.join(__dirname, '..', 'android');
  const manifestPath = path.join(androidRoot, 'app', 'src', 'main', 'AndroidManifest.xml');
  const appGradlePath = path.join(androidRoot, 'app', 'build.gradle.kts');

  await t.test('Root Gradle and app module configurations exist', () => {
    assert.ok(fs.existsSync(path.join(androidRoot, 'settings.gradle.kts')));
    assert.ok(fs.existsSync(path.join(androidRoot, 'build.gradle.kts')));
    assert.ok(fs.existsSync(appGradlePath));

    const gradleContent = fs.readFileSync(appGradlePath, 'utf8');
    assert.ok(gradleContent.includes('androidx.room:room-runtime'));
    assert.ok(gradleContent.includes('androidx.work:work-runtime-ktx'));
    assert.ok(gradleContent.includes('androidx.biometric:biometric'));
  });

  await t.test('AndroidManifest enforces air-gapped zero-internet policy', () => {
    assert.ok(fs.existsSync(manifestPath));
    const manifest = fs.readFileSync(manifestPath, 'utf8');

    // Strict privacy verification: NO android.permission.INTERNET
    assert.strictEqual(manifest.includes('android.permission.INTERNET'), false);

    // Requires Biometric and Media permissions
    assert.ok(manifest.includes('android.permission.USE_BIOMETRIC'));
    assert.ok(manifest.includes('android.permission.READ_MEDIA_IMAGES'));
  });

  await t.test('Share-Sheet target registers "Save to Digital Memory"', () => {
    const manifest = fs.readFileSync(manifestPath, 'utf8');
    assert.ok(manifest.includes('android:name=".ui.ShareReceiverActivity"'));
    assert.ok(manifest.includes('android:label="Save to Digital Memory"'));
    assert.ok(manifest.includes('android.intent.action.SEND'));
    assert.ok(manifest.includes('android:mimeType="application/pdf"'));
    assert.ok(manifest.includes('android:mimeType="image/*"'));
  });
});

test('Phase 03 — Kotlin On-Device Data & Worker Contracts', async (t) => {
  const kotlinSrc = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'kotlin', 'com', 'digitalmemory', 'searchengine');

  await t.test('Room Entity and DAO Kotlin classes define persistent schema', () => {
    const entityPath = path.join(kotlinSrc, 'data', 'FileItem.kt');
    const daoPath = path.join(kotlinSrc, 'data', 'FileItemDao.kt');
    assert.ok(fs.existsSync(entityPath));
    assert.ok(fs.existsSync(daoPath));

    const entityContent = fs.readFileSync(entityPath, 'utf8');
    assert.ok(entityContent.includes('@Entity(tableName = "indexed_files")'));
    assert.ok(entityContent.includes('val vectorEmbeddingJson: String'));

    const daoContent = fs.readFileSync(daoPath, 'utf8');
    assert.ok(daoContent.includes('@Insert(onConflict = OnConflictStrategy.REPLACE)'));
    assert.ok(daoContent.includes('searchLexical'));
  });

  await t.test('WorkManager enforces charging and battery constraints', () => {
    const workerPath = path.join(kotlinSrc, 'worker', 'IndexingWorker.kt');
    assert.ok(fs.existsSync(workerPath));

    const workerContent = fs.readFileSync(workerPath, 'utf8');
    assert.ok(workerContent.includes('.setRequiresCharging(true)'));
    assert.ok(workerContent.includes('.setRequiresBatteryNotLow(true)'));
  });

  await t.test('Biometric security helper integrates BiometricPrompt', () => {
    const bioPath = path.join(kotlinSrc, 'security', 'BiometricAuthHelper.kt');
    assert.ok(fs.existsSync(bioPath));

    const bioContent = fs.readFileSync(bioPath, 'utf8');
    assert.ok(bioContent.includes('BiometricPrompt'));
    assert.ok(bioContent.includes('BIOMETRIC_STRONG'));
  });

  await t.test('Local search engine Kotlin implementation handles query logic', () => {
    const searchPath = path.join(kotlinSrc, 'search', 'LocalSearchEngine.kt');
    assert.ok(fs.existsSync(searchPath));

    const searchContent = fs.readFileSync(searchPath, 'utf8');
    assert.ok(searchContent.includes('class LocalSearchEngine'));
    assert.ok(searchContent.includes('fun search(query: String)'));
    assert.ok(searchContent.includes('fun createSnippet'));
  });
});

