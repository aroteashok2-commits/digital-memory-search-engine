/**
 * DIGITAL MEMORY SEARCH ENGINE // Full-Stack Web & API Server
 * Run via: node server.js
 * Serves single-page UI and handles /api/* REST endpoints on http://localhost:3000
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { ApiRouter } = require('./server/api');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = __dirname;
const apiRouter = new ApiRouter();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

const server = http.createServer((req, res) => {
  req.on('error', (err) => {
    console.error('[HTTP Req Error]:', err.message);
  });
  res.on('error', (err) => {
    console.error('[HTTP Res Error]:', err.message);
  });

  // 1. API Route Dispatcher
  if (req.url.startsWith('/api/')) {
    return apiRouter.handleRequest(req, res);
  }

  // 2. Static File Serving
  let reqPath = req.url.split('?')[0];
  if (reqPath === '/' || reqPath === '') reqPath = '/index.html';

  const safePath = path.normalize(reqPath).replace(/^(\.\.[\/\\])+/, '');
  let filePath = path.join(PUBLIC_DIR, safePath);

  fs.readFile(filePath, (err, data) => {
    if (err) {
      const notFoundPath = path.join(PUBLIC_DIR, '404.html');
      fs.readFile(notFoundPath, 'utf8', (err404, data404) => {
        res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
        if (!err404) {
          res.end(data404);
        } else {
          res.end(`<h1>404 — Page Not Found</h1><p><a href="/index.html">Return to Overview</a></p>`);
        }
      });
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const bodyLen = Buffer.isBuffer(data) ? data.length : Buffer.byteLength(data);

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': bodyLen,
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
      'Pragma': 'no-cache',
      'Expires': '0',
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(data);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n======================================================`);
  console.log(`⚡ Digital Memory Search Engine — Production Server`);
  console.log(`🚀 Live URL: http://localhost:${PORT}`);
  console.log(`📡 REST API mounted on: http://localhost:${PORT}/api/`);
  console.log(`📂 Serving directory: ${PUBLIC_DIR}`);
  console.log(`======================================================\n`);
});
