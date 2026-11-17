/**
 * DIGITAL MEMORY SEARCH ENGINE — USER MEMORY INTELLIGENCE & KNOWLEDGE GRAPH QA
 * Directly answers natural language questions against the structured User Data Node
 * (People, Relationships, Birthdays, Financial Bills, Career, Education, Travel & Hardware).
 * Strictly requires verifiable disk-backed sources. Never hallucinates mock files.
 */

const fs = require('fs');
const path = require('path');
const { getSystemTelemetry } = require('../system-specs');

class UserMemoryIntelligence {
  constructor(database) {
    this.db = database;
  }

  /**
   * Verifies that a fact has a valid, non-empty value and points to an existing file on disk.
   */
  validateFactSource(fact) {
    if (!fact || !fact.value || typeof fact.value !== 'string' || !fact.value.trim()) {
      return null;
    }

    let filePath = fact.source_location || '';
    if (filePath && fs.existsSync(filePath)) {
      return {
        filename: fact.source_filename || path.basename(filePath),
        filePath,
        type: fact.source_type || 'document'
      };
    }

    if (fact.source_file_id && this.db && typeof this.db.getFileById === 'function') {
      const file = this.db.getFileById(fact.source_file_id);
      if (file && file.path && fs.existsSync(file.path)) {
        return {
          filename: file.filename,
          filePath: file.path,
          type: file.type || 'document'
        };
      }
    }

    return null;
  }

  /**
   * Evaluates query against the User Knowledge Graph.
   * Returns a structured answer object if graph facts answer the query, or null if document RAG is needed.
   */
  async answerGraphQuery(query) {
    if (!query || typeof query !== 'string') return null;
    const q = query.trim().toLowerCase();

    // 1. HARDWARE & DEVICE TELEMETRY INTENT
    if (this.isHardwareQuery(q)) {
      const specs = await getSystemTelemetry();
      let answerText = `Your system is running **${specs.os} (${specs.platform})** on an **${specs.cpu}** with **${specs.ram}** of memory and **${specs.storage}** storage.`;
      
      if (q.includes('ram') || q.includes('memory')) {
        answerText = `Your system has **${specs.ram}** installed (${specs.cpu}).`;
      } else if (q.includes('cpu') || q.includes('processor')) {
        answerText = `Your computer is powered by an **${specs.cpu}** (${specs.cores} cores).`;
      } else if (q.includes('gpu') || q.includes('graphics')) {
        answerText = `Your graphics device: **${specs.gpu}**.`;
      } else if (q.includes('storage') || q.includes('disk') || q.includes('drive')) {
        answerText = `Your primary system drive has **${specs.storage}** available.`;
      }

      return {
        isKnowledgeGraphAnswer: true,
        category: 'HARDWARE',
        answer: answerText,
        confidence: 0.99,
        keyFacts: [
          { label: 'CPU', value: specs.cpu },
          { label: 'RAM', value: specs.ram },
          { label: 'OS', value: specs.os },
          { label: 'Storage', value: specs.storage },
          { label: 'GPU', value: specs.gpu }
        ],
        sources: [
          {
            filename: 'Windows Hardware Telemetry (WMI / Native API)',
            filePath: 'system://wmi/Win32_OperatingSystem',
            type: 'hardware'
          }
        ]
      };
    }

    if (!this.db || typeof this.db.getFacts !== 'function') {
      return null;
    }

    // 2. PEOPLE & BIRTHDAY INTENT
    const birthdayMatch = q.match(/(?:when is|what is|find)?\s*([a-zA-Z]+)(?:'s)?\s*birthday/i) ||
                          q.match(/birthday of\s*([a-zA-Z]+)/i);
    if (birthdayMatch) {
      const personName = birthdayMatch[1].trim();
      const facts = this.db.getFacts({ category: 'PEOPLE' });
      const bdayFact = facts.find(f => 
        (f.attribute === 'birthday' || f.attribute === 'event_date') &&
        f.value && f.value.trim() &&
        ((f.normalized_value && f.normalized_value.toLowerCase().includes(personName.toLowerCase())) || 
         (f.value && f.value.toLowerCase().includes(personName.toLowerCase())) ||
         (f.entity_id && f.entity_id.toLowerCase().includes(personName.toLowerCase())))
      );

      if (bdayFact) {
        const verifiedSource = this.validateFactSource(bdayFact);
        if (verifiedSource) {
          return {
            isKnowledgeGraphAnswer: true,
            category: 'PEOPLE',
            answer: `**${this.capitalize(personName)}'s birthday is on ${bdayFact.value}**, recorded from your contextual memory history.`,
            confidence: 0.96,
            keyFacts: [
              { label: 'Person', value: this.capitalize(personName) },
              { label: 'Birthday', value: bdayFact.value },
              { label: 'Relationship', value: 'Contact' }
            ],
            sources: [verifiedSource]
          };
        }
      }
    }

    // 3. FINANCIAL BILLS INTENT
    if (q.includes('electricity bill') || q.includes('utility bill') || (q.includes('bill') && (q.includes('amount') || q.includes('due')))) {
      const finFacts = this.db.getFacts({ category: 'FINANCIAL' });
      const billFact = finFacts.find(f => 
        (f.attribute === 'bill_amount' || f.attribute === 'electricity_bill') &&
        f.value && f.value.trim().length > 0 &&
        /\d/.test(f.value)
      );

      if (billFact) {
        const verifiedSource = this.validateFactSource(billFact);
        if (verifiedSource) {
          const dueDateFact = finFacts.find(f => (f.attribute === 'due_date' || f.attribute === 'bill_due_date') && f.value && f.value.trim());
          const dueText = dueDateFact ? ` due on **${dueDateFact.value}**` : '';
          return {
            isKnowledgeGraphAnswer: true,
            category: 'FINANCIAL',
            answer: `Your electricity bill amount is **${billFact.value}**${dueText}, as extracted from your utility statement.`,
            confidence: 0.95,
            keyFacts: [
              { label: 'Utility', value: 'Electricity Bill' },
              { label: 'Amount', value: billFact.value },
              ...(dueDateFact ? [{ label: 'Due Date', value: dueDateFact.value }] : [])
            ],
            sources: [verifiedSource]
          };
        }
      }
      return null;
    }

    // 4. CAREER & INTERNSHIP INTENT
    if (q.includes('internship') || (q.includes('offer letter') && (q.includes('stipend') || q.includes('salary')))) {
      const careerFacts = this.db.getFacts({ category: 'CAREER' });
      const stipendFact = careerFacts.find(f => (f.attribute === 'stipend' || f.attribute === 'salary' || f.attribute === 'stipend_amount') && f.value && f.value.trim());
      const roleFact = careerFacts.find(f => (f.attribute === 'role' || f.attribute === 'job_title' || f.attribute === 'internship_role') && f.value && f.value.trim());
      const targetFact = stipendFact || roleFact;

      if (targetFact) {
        const verifiedSource = this.validateFactSource(targetFact);
        if (verifiedSource) {
          const companyFact = careerFacts.find(f => (f.attribute === 'company' || f.attribute === 'organization') && f.value && f.value.trim());
          const company = companyFact ? companyFact.value : 'your organization';
          const role = roleFact ? roleFact.value : 'Intern';
          const stipend = stipendFact ? stipendFact.value : 'stipend in agreement';

          return {
            isKnowledgeGraphAnswer: true,
            category: 'CAREER',
            answer: `Found your **${role}** offer at **${company}** with a stipend of **${stipend}**, verified from ${verifiedSource.filename}.`,
            confidence: 0.97,
            keyFacts: [
              { label: 'Company', value: company },
              { label: 'Role', value: role },
              { label: 'Stipend', value: stipend }
            ],
            sources: [verifiedSource]
          };
        }
      }
      return null;
    }

    // 5. TRAVEL TICKETS INTENT
    if (q.includes('train ticket') || q.includes('diwali ticket') || q.includes('flight ticket') || q.includes('pnr')) {
      const travelFacts = this.db.getFacts({ category: 'TRAVEL' });
      const pnrFact = travelFacts.find(f => (f.attribute === 'pnr' || f.attribute === 'booking_ref') && f.value && f.value.trim());
      const destFact = travelFacts.find(f => (f.attribute === 'destination' || f.attribute === 'travel_destination') && f.value && f.value.trim());
      const targetFact = pnrFact || destFact;

      if (targetFact) {
        const verifiedSource = this.validateFactSource(targetFact);
        if (verifiedSource) {
          const dest = destFact ? destFact.value : 'your destination';
          const pnr = pnrFact ? ` (PNR: **${pnrFact.value}**)` : '';

          return {
            isKnowledgeGraphAnswer: true,
            category: 'TRAVEL',
            answer: `Found your train booking to **${dest}**${pnr}, verified from ${verifiedSource.filename}.`,
            confidence: 0.94,
            keyFacts: [
              { label: 'Destination', value: dest },
              ...(pnrFact ? [{ label: 'PNR', value: pnrFact.value }] : [])
            ],
            sources: [verifiedSource]
          };
        }
      }
      return null;
    }

    return null;
  }

  isHardwareQuery(q) {
    const hwKeywords = [
      'pc spec', 'pc specification', 'laptop spec', 'laptop specification',
      'computer spec', 'system spec', 'which processor', 'what processor',
      'how much ram', 'what gpu', 'which graphics card', 'how much storage',
      'disk space', 'system hardware', 'my hardware', 'laptop hardware',
      'pc specs', 'laptop specs', 'computer specs', 'system specs',
      'laptop processor', 'laptop cpu', 'computer processor', 'computer cpu'
    ];
    return hwKeywords.some(kw => q.includes(kw));
  }

  capitalize(str) {
    if (!str) return '';
    return str.charAt(0).toUpperCase() + str.slice(1);
  }
}

module.exports = { UserMemoryIntelligence };
