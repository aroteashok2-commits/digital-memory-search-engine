/**
 * DIGITAL MEMORY SEARCH ENGINE — TEMPORAL REASONING ENGINE
 * Parses natural language relative date cues into precise calendar intervals.
 */

const REFERENCE_NOW = new Date(2026, 10, 3); // Baseline date: Nov 3, 2026

function parseTemporalIntent(query, now = REFERENCE_NOW) {
  const q = query.toLowerCase();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth(); // 0-indexed, 10 = Nov

  // 1. "last month"
  if (/last month/.test(q)) {
    const prevMonth = currentMonth === 0 ? 11 : currentMonth - 1;
    const year = currentMonth === 0 ? currentYear - 1 : currentYear;
    const start = new Date(year, prevMonth, 1);
    const end = new Date(year, prevMonth + 1, 0, 23, 59, 59);
    return {
      label: `last month (${start.toLocaleString('en-US', { month: 'short', year: 'numeric' })})`,
      start,
      end,
      filter: (date) => date >= start && date <= end
    };
  }

  // 2. "this month"
  if (/this month/.test(q)) {
    const start = new Date(currentYear, currentMonth, 1);
    const end = new Date(currentYear, currentMonth + 1, 0, 23, 59, 59);
    return {
      label: `this month (${start.toLocaleString('en-US', { month: 'short', year: 'numeric' })})`,
      start,
      end,
      filter: (date) => date >= start && date <= end
    };
  }

  // 3. "last week"
  if (/last week/.test(q)) {
    const end = new Date(now.getTime() - 7 * 86400000);
    const start = new Date(now.getTime() - 14 * 86400000);
    return {
      label: 'last week (7–14 days ago)',
      start,
      end,
      filter: (date) => date >= start && date <= end
    };
  }

  // 4. "this week"
  if (/this week/.test(q)) {
    const start = new Date(now.getTime() - 7 * 86400000);
    const end = now;
    return {
      label: 'this week (past 7 days)',
      start,
      end,
      filter: (date) => date >= start && date <= end
    };
  }

  // 5. "a few weeks ago"
  if (/few weeks ago|weeks ago/.test(q)) {
    const start = new Date(now.getTime() - 45 * 86400000);
    const end = new Date(now.getTime() - 10 * 86400000);
    return {
      label: 'a few weeks ago (10–45 days prior)',
      start,
      end,
      filter: (date) => date >= start && date <= end
    };
  }

  // 6. "yesterday"
  if (/yesterday/.test(q)) {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 23, 59, 59);
    return {
      label: 'yesterday',
      start,
      end,
      filter: (date) => date >= start && date <= end
    };
  }

  return null;
}

function calculateTemporalDecayScore(fileDate, temporalFilter) {
  if (!temporalFilter) return 0;
  const d = new Date(fileDate);
  if (isNaN(d.getTime())) return 0;

  if (temporalFilter.filter(d)) {
    return 3.5; // Strong boost for matching inferred timeframe
  }
  return -2.0; // Penalty if file falls completely outside user's stated time constraint
}

module.exports = {
  parseTemporalIntent,
  calculateTemporalDecayScore,
  REFERENCE_NOW
};

