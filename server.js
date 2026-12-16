const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { openStore, RequestError, maxEncodedPhotoBytes } = require('./store');

const publicDirectory = path.join(__dirname, 'public');
const dataFile = process.env.IMPALA_DATA_FILE || path.join(__dirname, 'data', 'impala-pos.db');
const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 3000);
const maxBodyBytes = 128 * 1024;
const maxProductBodyBytes = maxBodyBytes + maxEncodedPhotoBytes;
const fileTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const store = openStore(dataFile, { seedDemo: !process.argv.includes('--sin-demo') });

function sendJson(response, status, value) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify(value));
}

async function readJson(request, maxBytes = maxBodyBytes) {
  const mediaType = request.headers['content-type']?.split(';')[0]?.trim().toLowerCase();
  if (mediaType !== 'application/json') {
    request.resume();
    throw new RequestError(400, 'Envía los datos en formato JSON.');
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes <= maxBytes) chunks.push(chunk);
  }
  if (bytes > maxBytes) {
    const message = maxBytes === maxProductBodyBytes
      ? 'La solicitud es demasiado grande. La foto debe pesar 5 MiB o menos.'
      : 'La solicitud es demasiado grande.';
    throw new RequestError(400, message);
  }

  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new RequestError(400, 'El contenido JSON no es válido.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new RequestError(400, 'La solicitud debe contener un objeto JSON.');
  }
  return body;
}

function serveProductPhoto(request, response, id, version) {
  const photo = store.findProductPhoto(id);
  if (version !== null && version !== photo.version) {
    throw new RequestError(404, 'Foto del producto no encontrada.');
  }
  const etag = `"${photo.version}"`;
  response.setHeader('ETag', etag);
  response.setHeader('Cache-Control', 'private, no-cache');
  const conditionalTags = request.headers['if-none-match']?.split(',') ?? [];
  if (conditionalTags.some((tag) => ['*', etag, `W/${etag}`].includes(tag.trim()))) {
    response.writeHead(304);
    response.end();
    return;
  }

  response.writeHead(200, { 'Content-Type': photo.mimeType, 'Content-Length': photo.content.length });
  response.end(request.method === 'HEAD' ? undefined : photo.content);
}

async function api(request, response, pathname, searchParams) {
  const method = request.method;
  if (pathname === '/api/products') {
    if (method === 'GET') return sendJson(response, 200, store.listProducts());
    if (method === 'POST') return sendJson(response, 201, store.saveProduct(await readJson(request, maxProductBodyBytes)));
  }
  if (pathname === '/api/sales') {
    if (method === 'GET') return sendJson(response, 200, store.listSales());
    if (method === 'POST') return sendJson(response, 201, store.recordSale(await readJson(request)));
  }
  if (pathname === '/api/receipts') {
    if (method === 'GET') return sendJson(response, 200, store.listReceipts());
    if (method === 'POST') return sendJson(response, 201, store.recordReceipt(await readJson(request)));
  }
  if (pathname === '/api/suppliers') {
    if (method === 'GET') return sendJson(response, 200, store.listSuppliers());
    if (method === 'POST') return sendJson(response, 201, store.saveSupplier(await readJson(request)));
  }
  if (pathname === '/api/reports/daily' && method === 'GET') {
    return sendJson(response, 200, store.register.report(searchParams.get('date') ?? undefined));
  }
  if (pathname === '/api/register' && method === 'GET') {
    return sendJson(response, 200, store.register.status());
  }
  if (pathname === '/api/register/close' && method === 'POST') {
    return sendJson(response, 201, store.register.close(await readJson(request)));
  }
  const supplierPath = /^\/api\/suppliers\/([^/]+)$/.exec(pathname);
  if (supplierPath && method === 'PUT') {
    return sendJson(response, 200, store.saveSupplier(await readJson(request), supplierPath[1]));
  }
  const productPath = /^\/api\/products\/([^/]+)(?:\/(stock|photo))?$/.exec(pathname);
  if (productPath) {
    const [, id, endpoint] = productPath;
    if (method === 'PUT' && !endpoint) {
      return sendJson(response, 200, store.saveProduct(await readJson(request, maxProductBodyBytes), id));
    }
    if (method === 'POST' && endpoint === 'stock') {
      const { delta } = await readJson(request);
      return sendJson(response, 200, store.adjustStock(id, delta));
    }
    if ((method === 'GET' || method === 'HEAD') && endpoint === 'photo') {
      return serveProductPhoto(request, response, id, searchParams.get('v'));
    }
  }
  throw new RequestError(404, 'Ruta no encontrada.');
}

async function serveFile(request, response, pathname) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    throw new RequestError(404, 'Ruta no encontrada.');
  }
  const file = path.resolve(publicDirectory, pathname === '/' ? 'index.html' : `.${pathname}`);
  const relative = path.relative(publicDirectory, file);
  const contentType = fileTypes[path.extname(file).toLowerCase()];
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative) || !contentType) {
    throw new RequestError(404, 'Archivo no encontrado.');
  }
  const stats = await fs.promises.stat(file).catch((error) => {
    if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
  });
  if (!stats?.isFile()) throw new RequestError(404, 'Archivo no encontrado.');

  response.writeHead(200, { 'Content-Type': contentType, 'Content-Length': stats.size });
  if (request.method === 'HEAD') {
    response.end();
    return;
  }
  await pipeline(fs.createReadStream(file), response);
}

const server = http.createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    let pathname;
    let searchParams;
    try {
      const url = new URL(request.url, 'http://localhost');
      pathname = decodeURIComponent(url.pathname);
      searchParams = url.searchParams;
    } catch {
      throw new RequestError(400, 'La ruta no es válida.');
    }
    if (pathname.includes('\0')) throw new RequestError(400, 'La ruta no es válida.');
    if (pathname === '/healthz' && request.method === 'GET') {
      sendJson(response, 200, { status: 'ok' });
    } else if (pathname.startsWith('/api/')) {
      await api(request, response, pathname, searchParams);
    } else {
      await serveFile(request, response, pathname);
    }
  } catch (error) {
    if (response.destroyed) return;
    if (response.headersSent) {
      response.destroy();
    } else if (error instanceof RequestError) {
      sendJson(response, error.status, { error: error.message });
    } else {
      console.error(error);
      sendJson(response, 500, { error: 'No se pudo completar la operación.' });
    }
  }
});

server.listen(port, host, () => {
  const address = server.address();
  console.log(`Impala POS disponible en http://${host}:${address.port}`);
});
