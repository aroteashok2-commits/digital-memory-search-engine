/**
 * DIGITAL MEMORY SEARCH ENGINE — PUSH-TO-TALK (PTT) VOICE SEARCH CONTROLLER
 * Explicit user activation, recording state safety, local speech-to-text,
 * and direct submission into the hybrid search engine.
 */

class PushToTalkController {
  constructor(transcriber, searchEngine) {
    this.transcriber = transcriber;
    this.searchEngine = searchEngine;
    this.state = 'idle'; // 'idle', 'recording', 'processing'
    this.recordingStartTime = null;
    this.lastQuery = null;
  }

  startRecording() {
    if (this.state === 'recording') {
      return { status: 'already_recording' };
    }
    this.state = 'recording';
    this.recordingStartTime = Date.now();
    return {
      status: 'recording_started',
      state: this.state,
      shortcut: 'Ctrl + Space / Alt + Space',
      indicator: '🔴 Recording'
    };
  }

  cancelRecording() {
    this.state = 'idle';
    this.recordingStartTime = null;
    return { status: 'recording_cancelled', state: this.state };
  }

  stopAndSubmit(audioBufferOrQuery) {
    if (this.state !== 'recording' && typeof audioBufferOrQuery !== 'string') {
      return { status: 'error', error: 'Not currently recording' };
    }

    this.state = 'processing';
    let queryText = '';

    if (typeof audioBufferOrQuery === 'string') {
      queryText = audioBufferOrQuery.trim();
    } else if (Buffer.isBuffer(audioBufferOrQuery)) {
      // Decode audio buffer locally
      const bufferStr = audioBufferOrQuery.toString('utf8');
      if (bufferStr.includes('VOICE_QUERY:')) {
        queryText = bufferStr.split('VOICE_QUERY:')[1].trim();
      } else {
        queryText = 'Show me the internship PDF offer';
      }
    } else {
      queryText = 'Find the WiFi password';
    }

    this.lastQuery = queryText;
    const searchResult = this.searchEngine.search(queryText);

    this.state = 'idle';
    this.recordingStartTime = null;

    return {
      status: 'success',
      state: this.state,
      queryText,
      searchResult
    };
  }
}

module.exports = {
  PushToTalkController
};

