/**
 * DIGITAL MEMORY SEARCH ENGINE — RAG & RETRIEVAL EVALUATION BENCHMARK
 * Phase 05: Automated Precision@k, Recall@k, MRR, and Attribution Accuracy scorer.
 */

class RAGBenchmark {
  constructor(searchEngine, ragGenerator) {
    this.searchEngine = searchEngine;
    this.ragGenerator = ragGenerator;
  }

  /**
   * Computes Precision@k: fraction of top-k retrieved files that are relevant.
   */
  static precisionAtK(retrievedFilenames, relevantFilenames, k = 3) {
    if (!retrievedFilenames || retrievedFilenames.length === 0 || k <= 0) return 0;
    const topK = retrievedFilenames.slice(0, k);
    const relevantSet = new Set(relevantFilenames.map(f => f.toLowerCase()));
    const hits = topK.filter(f => relevantSet.has(f.toLowerCase())).length;
    return hits / k;
  }

  /**
   * Computes Recall@k: fraction of relevant files that are retrieved in top-k.
   */
  static recallAtK(retrievedFilenames, relevantFilenames, k = 3) {
    if (!relevantFilenames || relevantFilenames.length === 0) return 0;
    const topK = retrievedFilenames.slice(0, k);
    const relevantSet = new Set(relevantFilenames.map(f => f.toLowerCase()));
    const hits = topK.filter(f => relevantSet.has(f.toLowerCase())).length;
    return hits / relevantFilenames.length;
  }

  /**
   * Computes Reciprocal Rank (RR): 1 / rank of first relevant result.
   */
  static reciprocalRank(retrievedFilenames, relevantFilenames) {
    const relevantSet = new Set(relevantFilenames.map(f => f.toLowerCase()));
    for (let i = 0; i < retrievedFilenames.length; i++) {
      if (relevantSet.has(retrievedFilenames[i].toLowerCase())) {
        return 1 / (i + 1);
      }
    }
    return 0;
  }

  /**
   * Runs evaluation over a dataset of test cases:
   * [{ query, relevantFiles: ['internship.pdf'], isUngrounded: false }]
   */
  async runEvaluation(testDataset) {
    let sumP1 = 0;
    let sumP3 = 0;
    let sumR3 = 0;
    let sumRR = 0;
    let validAttributions = 0;
    let totalCitations = 0;
    let correctRefusals = 0;
    let totalUngroundedQueries = 0;

    const detailedResults = [];

    for (const testCase of testDataset) {
      const searchRes = this.searchEngine.search(testCase.query, { limit: 5 });
      const results = (searchRes && searchRes.results) ? searchRes.results : (Array.isArray(searchRes) ? searchRes : []);
      const retrievedNames = results.map(r => r.filename);

      if (testCase.isUngrounded) {
        totalUngroundedQueries++;
        const ragRes = await this.ragGenerator.answer(testCase.query);
        const refused = ragRes.citations.length === 0 || ragRes.confidence === 0 || /no matching information/i.test(ragRes.answer);
        if (refused) {
          correctRefusals++;
        }
        detailedResults.push({
          query: testCase.query,
          type: 'ungrounded',
          refusedCorrectly: refused
        });
      } else {
        const p1 = RAGBenchmark.precisionAtK(retrievedNames, testCase.relevantFiles, 1);
        const p3 = RAGBenchmark.precisionAtK(retrievedNames, testCase.relevantFiles, 3);
        const r3 = RAGBenchmark.recallAtK(retrievedNames, testCase.relevantFiles, 3);
        const rr = RAGBenchmark.reciprocalRank(retrievedNames, testCase.relevantFiles);

        sumP1 += p1;
        sumP3 += p3;
        sumR3 += r3;
        sumRR += rr;

        const ragRes = await this.ragGenerator.answer(testCase.query);
        // Verify citations
        if (ragRes.citations && ragRes.citations.length > 0) {
          totalCitations += ragRes.citations.length;
          ragRes.citations.forEach(c => {
            if (retrievedNames.some(name => name.toLowerCase() === c.filename.toLowerCase())) {
              validAttributions++;
            }
          });
        }

        detailedResults.push({
          query: testCase.query,
          p1,
          p3,
          r3,
          rr,
          citationsCount: ragRes.citations.length,
          confidence: ragRes.confidence
        });
      }
    }

    const groundedTestCount = testDataset.filter(t => !t.isUngrounded).length || 1;
    const mrr = Math.round((sumRR / groundedTestCount) * 100) / 100;
    const avgP1 = Math.round((sumP1 / groundedTestCount) * 100) / 100;
    const avgP3 = Math.round((sumP3 / groundedTestCount) * 100) / 100;
    const avgR3 = Math.round((sumR3 / groundedTestCount) * 100) / 100;
    const attributionAccuracy = totalCitations > 0 ? Math.round((validAttributions / totalCitations) * 100) / 100 : 1.0;
    const antiHallucinationRate = totalUngroundedQueries > 0 ? Math.round((correctRefusals / totalUngroundedQueries) * 100) / 100 : 1.0;

    return {
      metrics: {
        mrr,
        precisionAt1: avgP1,
        precisionAt3: avgP3,
        recallAt3: avgR3,
        attributionAccuracy,
        antiHallucinationRate
      },
      testsEvaluated: testDataset.length,
      details: detailedResults
    };
  }
}

module.exports = { RAGBenchmark };
