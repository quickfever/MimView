const { app, BrowserWindow } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

let staticServer = null;
let staticServerPort = null;

function startLocalAssetServer(distDir) {
  const resolvedDist = path.resolve(distDir);
  const distPrefix = resolvedDist.endsWith(path.sep)
    ? resolvedDist
    : resolvedDist + path.sep;

  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405);
        res.end();
        return;
      }

      let urlPath = '/';
      try {
        const rawPath = (req.url || '/').split('?')[0];
        urlPath = decodeURIComponent(rawPath);
      } catch {
        res.writeHead(400);
        res.end('Bad Request');
        return;
      }

      const relativeTarget = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      let filePath = path.resolve(resolvedDist, relativeTarget);

      // Enforce strict containment inside dist/
      if (filePath !== resolvedDist && !filePath.startsWith(distPrefix)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      fs.stat(filePath, (statErr, stats) => {
        if (statErr || !stats.isFile()) {
          // Only fall back to index.html for extensionless SPA routes, not missing static assets
          if (path.extname(relativeTarget)) {
            res.writeHead(404);
            res.end('Not Found');
            return;
          }
          filePath = path.join(resolvedDist, 'index.html');
        }

        const ext = path.extname(filePath).toLowerCase();
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';

        fs.readFile(filePath, (readErr, data) => {
          if (readErr) {
            res.writeHead(404);
            res.end('Not Found');
            return;
          }
          res.writeHead(200, {
            'Content-Type': contentType,
            'Cache-Control': 'no-cache',
          });
          if (req.method === 'HEAD') {
            res.end();
          } else {
            res.end(data);
          }
        });
      });
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('Failed to bind local loopback server'));
        return;
      }
      resolve({ server, port: address.port });
    });
  });
}

async function createMainWindow() {
  if (!staticServer || !staticServerPort) {
    const distDir = path.join(__dirname, '..', 'dist');
    const started = await startLocalAssetServer(distDir);
    staticServer = started.server;
    staticServerPort = started.port;
  }
  const port = staticServerPort;

  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 900,
    minHeight: 620,
    title: 'MimView',
    backgroundColor: '#08080A',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Prevent arbitrary popup windows
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  win.once('ready-to-show', () => {
    win.show();
  });

  await win.loadURL(`http://127.0.0.1:${port}/`);
}

app.whenReady().then(() => {
  createMainWindow().catch((err) => {
    console.error('Failed to launch MimView:', err);
    app.quit();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow().catch((err) => {
        console.error('Failed to reopen MimView:', err);
      });
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('will-quit', () => {
  if (staticServer) {
    staticServer.close();
    staticServer = null;
  }
});
