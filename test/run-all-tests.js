/**
 * DIGITAL MEMORY SEARCH ENGINE — MASTER TEST RUNNER
 * Executes and verifies all test suites across Phases 01, 02, 03, 04, and 05.
 */

const { spawnSync } = require('child_process');
const path = require('path');

const SUITES = [
  { phase: 'Phase 01 — File Ingestion & Parsing', file: 'test/test-phase1-ingestion.js' },
  { phase: 'Phase 01 — Hybrid Search & Retrieval', file: 'test/test-phase1-search.js' },
  { phase: 'Phase 02 — Spoken Voice & Continuous Watcher', file: 'test/test-phase2-voice-watcher.js' },
  { phase: 'Phase 03 — Android Companion & Air-Gapped Schema', file: 'test/test-phase3-android.js' },
  { phase: 'Phase 04 — Encrypted P2P Sync & Revocation', file: 'test/test-phase4-p2p-crypto.js' },
  { phase: 'Phase 04 — Auth, Multi-Device, Encrypted Sync & Cross-Device Search', file: 'test/test-phase4-auth-devices-sync.js' },
  { phase: 'Phase 04 — Universal User Data Node & Knowledge Graph', file: 'test/test-phase4-universal-user-node.js' },
  { phase: 'Phase 05 — Grounded Synthesis & Benchmark', file: 'test/test-phase5-rag-benchmark.js' },
  { phase: 'Phase 05 — Accuracy, Telemetry & Visual Retrieval', file: 'test/test-accuracy-rag-visual.js' },
  { phase: 'Section 6 — REST API v1 Specification', file: 'test/test-api-v1.js' },
  { phase: 'Section 7 — Full Responsive Layout Verification', file: 'test/test-responsiveness.js' },
  { phase: 'Phase 11 — Complete Production Integration Suite', file: 'test/test-phase11-production-integration.js' }
];

console.log('='.repeat(70));
console.log('DIGITAL MEMORY SEARCH ENGINE — MASTER VERIFICATION RUNNER');
console.log('='.repeat(70));

let totalPass = 0;
let totalFail = 0;
const results = [];

for (const suite of SUITES) {
  process.stdout.write(`\nRunning ${suite.phase} [${suite.file}] ...\n`);
  const res = spawnSync(process.execPath, ['--test', suite.file], {
    cwd: path.resolve(__dirname, '..'),
    encoding: 'utf8'
  });

  const output = (res.stdout || '') + (res.stderr || '');
  const passMatch = output.match(/ℹ pass (\d+)/) || output.match(/(\d+) passed/i) || output.match(/ALL (\d+)/i);
  const failMatch = output.match(/ℹ fail (\d+)/);

  const passed = passMatch ? parseInt(passMatch[1], 10) : (res.status === 0 ? 1 : 0);
  const failed = failMatch ? parseInt(failMatch[1], 10) : (res.status === 0 ? 0 : 1);

  totalPass += passed;
  totalFail += failed;

  const status = failed === 0 && res.status === 0 ? 'VERIFIED 100%' : 'FAILED';
  console.log(`Result: ${status} (${passed} passed, ${failed} failed)`);
  if (status !== 'VERIFIED 100%') {
    console.error(output);
  }

  results.push({
    phase: suite.phase,
    file: suite.file,
    status,
    passed,
    failed
  });
}

console.log('\n' + '='.repeat(70));
console.log('SUMMARY OF VERIFICATION MATRIX');
console.log('='.repeat(70));
results.forEach(r => {
  const padName = r.phase.padEnd(46, ' ');
  console.log(`${padName} | ${r.status.padEnd(14, ' ')} | ${r.passed} tests passed`);
});
console.log('-'.repeat(70));
console.log(`TOTAL SUITES: ${SUITES.length} | TOTAL TESTS PASSED: ${totalPass} | TOTAL FAILURES: ${totalFail}`);
console.log('='.repeat(70));

if (totalFail > 0) {
  process.exit(1);
} else {
  console.log('ALL PHASES (01 - 05) HAVE PASSED 100% OF VERIFICATION TESTS.');
  process.exit(0);
}

