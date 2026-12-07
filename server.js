const http = require('node:http');
const os = require('node:os');
const { handleRequest } = require('./src/router.js');

const PORT = parseInt(process.env.PORT || '7002', 10);

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  const { status, body, contentType, cacheControl } = await handleRequest(req.url);
  res.setHeader('Content-Type', contentType || 'application/json; charset=utf-8');
  if (cacheControl) res.setHeader('Cache-Control', cacheControl);
  res.writeHead(status);
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Addon listening: http://localhost:${PORT}/manifest.json`);
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    for (const iface of list || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        console.log(`LAN URL:         http://${iface.address}:${PORT}/manifest.json`);
      }
    }
  }
});
