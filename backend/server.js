const { readFile } = require('node:fs/promises');
const { createServer } = require('node:http');
const { extname, join } = require('node:path');

const root = join(__dirname, '..');
const host = '127.0.0.1';
const port = Number(process.env.PORT ?? 3000);
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mp3': 'audio/mpeg',
};
const assetPath = /^\/(?:frontend\/src|audio|vendor)\/(?:[\w-]+\/)*[\w-]+(?:\.[\w-]+)*\.(?:css|js|mp3)$/;

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

async function handleRequest(req, res) {
  const url = new URL(req.url, `http://${host}`);
  const { pathname } = url;

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  if (pathname === '/api/health') {
    return sendJson(res, 200, { status: 'ok' });
  }

  const publicPath = pathname === '/' ? '/on-tap-hsk1.html' : pathname;
  if (publicPath !== '/on-tap-hsk1.html' && !assetPath.test(publicPath)) {
    return sendJson(res, 404, { error: 'Not found' });
  }

  const file = await readFile(join(root, publicPath.slice(1))).catch(error => {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error;
  });
  if (file === null) return sendJson(res, 404, { error: 'Not found' });

  res.writeHead(200, {
    'Content-Type': contentTypes[extname(publicPath)],
    'Content-Length': file.length,
  });
  res.end(file);
}

const server = createServer((req, res) => {
  handleRequest(req, res).catch(error => {
    console.error(error);
    sendJson(res, 500, { error: 'Internal server error' });
  });
});

server.listen(port, host, () => {
  console.log(`HanyuApp: http://${host}:${server.address().port}`);
});
