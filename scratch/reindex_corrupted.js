const fs = require('fs');
const path = require('path');
const { MemoryDatabase } = require('../server/db');
const { parseFile } = require('../server/parsers');
const { generateEmbedding } = require('../server/embeddings');

async function main() {
  const db = new MemoryDatabase();
  console.log('Connected to digital_memory.db');

  // Find all chunks with binary markers or corrupted content
  const corruptedRows = db.db.prepare(`
    SELECT DISTINCT f.id as file_id, f.filename, f.path as file_path, f.type as file_type
    FROM chunks c
    JOIN files f ON c.file_id = f.id
    WHERE c.content LIKE '%bjbj%'
       OR c.content LIKE '%obj <<%'
       OR c.content LIKE '%[Content_Types]%'
       OR c.content LIKE '%/MediaBox%'
       OR c.content LIKE '%/Font%'
       OR c.content LIKE '%endobj%'
       OR c.content LIKE '%gdW4#%'
       OR c.content LIKE '%~~~ppppppppppp%'
  `).all();

  console.log(`Found ${corruptedRows.length} files with corrupted chunk contents.`);

  // Also check all PDF files in the database to ensure clean text
  const pdfRows = db.db.prepare(`
    SELECT id as file_id, filename, path as file_path, type as file_type
    FROM files
    WHERE lower(filename) LIKE '%.pdf'
  `).all();

  console.log(`Total PDF files in database: ${pdfRows.length}`);

  const targetMap = new Map();
  corruptedRows.forEach(r => targetMap.set(r.file_id, r));
  // Include all PDFs to ensure 100% clean parsing with pdf-parse
  pdfRows.forEach(r => targetMap.set(r.file_id, r));

  const targetFiles = Array.from(targetMap.values());
  console.log(`Total unique files targeted for re-extraction: ${targetFiles.length}`);

  let successCount = 0;
  let failedCount = 0;
  let missingCount = 0;
  let passwordProtectedCount = 0;

  for (const file of targetFiles) {
    if (!fs.existsSync(file.file_path)) {
      console.log(`[MISSING] ${file.filename} at ${file.file_path}`);
      missingCount++;
      continue;
    }

    try {
      const buffer = fs.readFileSync(file.file_path);
      const parsed = await parseFile({
        buffer,
        filename: file.filename,
        filePath: file.file_path
      });

      if (parsed.status === 'ok' && parsed.chunks && parsed.chunks.length > 0) {
        // Delete old chunks and embeddings for this file
        const oldChunkIds = db.db.prepare('SELECT id FROM chunks WHERE file_id = ?').all(file.file_id).map(r => r.id);
        
        if (oldChunkIds.length > 0) {
          const placeholders = oldChunkIds.map(() => '?').join(',');
          db.db.prepare(`DELETE FROM embeddings WHERE chunk_id IN (${placeholders})`).run(...oldChunkIds);
          db.db.prepare('DELETE FROM chunks WHERE file_id = ?').run(file.file_id);
        }

        // Insert new clean chunks
        parsed.chunks.forEach((chunk, idx) => {
          const embedding = generateEmbedding(chunk.content);
          db.insertChunk({
            fileId: file.file_id,
            chunkIndex: chunk.chunkIndex !== undefined ? chunk.chunkIndex : idx,
            content: chunk.content,
            tokenCount: chunk.tokenCount || chunk.content.split(/\s+/).length,
            metadata: chunk.metadata || {},
            embedding
          });
        });

        console.log(`[REINDEXED OK] ${file.filename}: ${parsed.chunks.length} clean chunks`);
        successCount++;
      } else {
        if (parsed.error && parsed.error.includes('password')) {
          console.log(`[PASSWORD-PROTECTED] ${file.filename}`);
          passwordProtectedCount++;
        } else {
          console.log(`[EXTRACTION FAILED / EMPTY] ${file.filename}: ${parsed.error || 'No valid text'}`);
        }
        // Remove corrupted chunks for failed extractions so corrupt data is never served
        const oldChunkIds = db.db.prepare('SELECT id FROM chunks WHERE file_id = ?').all(file.file_id).map(r => r.id);
        if (oldChunkIds.length > 0) {
          const placeholders = oldChunkIds.map(() => '?').join(',');
          db.db.prepare(`DELETE FROM embeddings WHERE chunk_id IN (${placeholders})`).run(...oldChunkIds);
          db.db.prepare('DELETE FROM chunks WHERE file_id = ?').run(file.file_id);
          console.log(`  Purged ${oldChunkIds.length} corrupted chunks for ${file.filename}`);
        }
        failedCount++;
      }
    } catch (err) {
      console.error(`[ERROR] ${file.filename}: ${err.message}`);
      failedCount++;
    }
  }

  console.log('\n--- REINDEXING SUMMARY ---');
  console.log(`Total target files: ${targetFiles.length}`);
  console.log(`Successfully reprocessed and indexed: ${successCount}`);
  console.log(`Extraction failed / purged corrupted: ${failedCount} (Password-protected: ${passwordProtectedCount})`);
  console.log(`Missing on disk: ${missingCount}`);

  // Final check: confirm 0 corrupted chunks remain in database
  const remainingCorrupt = db.db.prepare(`
    SELECT COUNT(*) as count FROM chunks
    WHERE content LIKE '%bjbj%'
       OR content LIKE '%obj <<%'
       OR content LIKE '%[Content_Types]%'
       OR content LIKE '%/MediaBox%'
       OR content LIKE '%/Font%'
       OR content LIKE '%endobj%'
  `).get();
  console.log(`Remaining chunks with binary artifacts: ${remainingCorrupt.count}`);
}

main().catch(console.error);
