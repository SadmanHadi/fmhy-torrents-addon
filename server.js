const http = require('node:http');
const os = require('node:os');
const { handleRequest } = require('./src/router.js');

const PORT = parseInt(process.env.PORT || '7002', 10);

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  const { status, body } = await handleRequest(req.url);
  res.writeHead(status);
  res.end(JSON.stringify(body));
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
