const { MemoryDatabase } = require('../server/db');
const { HybridSearchEngine } = require('../server/search');
const { RAGGenerator } = require('../server/rag/generator');

async function runTests() {
  const db = new MemoryDatabase();
  const searchEngine = new HybridSearchEngine(db);
  const rag = new RAGGenerator(searchEngine, null, db);

  const testQueries = [
    { id: 1, query: 'Tell me my name.' },
    { id: 2, query: 'Who am I?' },
    { id: 3, query: 'Tell me my PC specifications.' },
    { id: 4, query: 'Find my internship offer.' },
    { id: 5, query: 'Find my electricity bill.' },
    { id: 6, query: 'What is my electricity bill amount due?' },
    { id: 7, query: 'Find the screenshot with the Wi-Fi password.' },
    { id: 8, query: 'Find my college project PDF.' },
    { id: 9, query: 'Find my latest downloaded PDF.' },
    { id: 10, query: 'Find a document containing the word "BLUE ELEPHANT 7429".' }
  ];

  console.log('================================================================');
  console.log('RUNNING 10 REQUIRED BENCHMARK QUERIES AGAINST REAL DATABASE');
  console.log('================================================================\n');

  for (const t of testQueries) {
    console.log(`----------------------------------------------------------------`);
    console.log(`TEST ${t.id}: "${t.query}"`);
    console.log(`----------------------------------------------------------------`);
    
    const searchRes = searchEngine.search(t.query);
    const ragRes = await rag.answer(t.query);

    console.log(`Intent Category: ${searchRes.category || ragRes.category}`);
    console.log(`Search Total Hits: ${searchRes.totalHits}`);
    if (searchRes.results && searchRes.results.length > 0) {
      console.log(`Top 2 Search Results:`);
      searchRes.results.slice(0, 2).forEach((r, idx) => {
        console.log(`  [${idx + 1}] ${r.filename} (Score: ${r.rrfScore}, live: ${r.isLive})`);
        console.log(`      Snippet: ${r.snippet ? r.snippet.slice(0, 100) : '(empty)'}`);
      });
    } else {
      console.log(`Search Results: 0 results (Clean filter / Privacy Guard / Identity Fast-path)`);
    }

    console.log(`\nAI Answer:`);
    console.log(`  "${ragRes.answer}"`);
    console.log(`Confidence: ${ragRes.confidence} (${ragRes.confidenceLevel})`);
    console.log(`Key Information: ${JSON.stringify(ragRes.keyInformation)}`);
    console.log(`Source Files: ${JSON.stringify(ragRes.sourceFiles)}`);
    console.log(`Citations: ${JSON.stringify(ragRes.citations ? ragRes.citations.map(c => c.filename) : [])}`);

    // Verify binary leaks
    const fullText = JSON.stringify(searchRes) + JSON.stringify(ragRes);
    const binaryLeak = fullText.includes('%PDF-') || fullText.includes('endobj') || fullText.includes('/MediaBox') || fullText.includes('obj <<');
    console.log(`Binary Leaks (%PDF, obj, endobj): ${binaryLeak ? 'FAIL (LEAK DETECTED)' : 'PASS (0 LEAKS)'}`);
    console.log('\n');
  }
}

runTests().catch(console.error);
