/*
 * Tiny static web server for testing REDEFINE Live Quiz on this laptop.
 *   node serve.js          -> http://localhost:5219/host.html
 *   node serve.js 8080     -> use another port
 * No packages needed. Press Ctrl+C to stop.
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const ROOT = __dirname;
const PORT = Number(process.argv[2] || process.env.PORT || 5219);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.md': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8'
};

http.createServer((req, res) => {
  let rel;
  try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400); return res.end('Bad request'); }
  if (rel === '/') rel = '/index.html';
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT + path.sep) || path.basename(file).startsWith('.')) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}).listen(PORT, '0.0.0.0', () => {
  console.log('REDEFINE Live Quiz is running.\n');
  console.log('  Host (big screen):  http://localhost:' + PORT + '/host.html');
  console.log('  Player (phone):     http://localhost:' + PORT + '/index.html');
  const ips = [];
  Object.values(os.networkInterfaces()).forEach(list => (list || []).forEach(a => {
    if (a.family === 'IPv4' && !a.internal) ips.push(a.address);
  }));
  if (ips.length) {
    console.log('\n  Same Wi-Fi (only works with Firebase filled in config.js):');
    ips.forEach(ip => console.log('    http://' + ip + ':' + PORT + '/host.html'));
  }
  console.log('\n  Demo mode (no internet): add ?demo=1, e.g. http://localhost:' + PORT + '/host.html?demo=1');
  console.log('  Press Ctrl+C to stop.');
});
