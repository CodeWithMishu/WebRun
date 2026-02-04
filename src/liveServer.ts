/**
 * WebRun - Live Server
 * Custom live server with auto-refresh using VS Code's Simple Browser
 */

import * as vscode from 'vscode';
import * as http from 'http';
import * as fs from 'fs';
import * as path from 'path';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.eot': 'application/vnd.ms-fontobject',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
};

// Script to inject for live reload
const LIVE_RELOAD_SCRIPT = `
<script>
  (function() {
    const ws = new WebSocket('ws://' + location.host + '/__webrun_ws');
    ws.onmessage = function(event) {
      if (event.data === 'reload') {
        location.reload();
      }
    };
    ws.onclose = function() {
      // Try to reconnect after 1 second
      setTimeout(function() {
        location.reload();
      }, 1000);
    };
  })();
</script>
`;

export class LiveServer {
  private server: http.Server | null = null;
  private wsClients: Set<any> = new Set();
  private rootPath: string;
  private port: number;
  private fileWatcher: vscode.FileSystemWatcher | null = null;
  private isRunning: boolean = false;

  constructor(rootPath: string, port: number = 5500) {
    this.rootPath = rootPath;
    this.port = port;
  }

  /**
   * Start the live server
   */
  async start(activeFile?: string): Promise<string> {
    if (this.isRunning) {
      await this.stop();
    }

    return new Promise((resolve, reject) => {
      this.server = http.createServer((req, res) => {
        this.handleRequest(req, res);
      });

      // Setup WebSocket for live reload
      this.server.on('upgrade', (request, socket, head) => {
        if (request.url === '/__webrun_ws') {
          this.handleWebSocketUpgrade(request, socket);
        } else {
          socket.destroy();
        }
      });

      this.server.on('error', (err: NodeJS.ErrnoException) => {
        if (err.code === 'EADDRINUSE') {
          // Port in use, try next port
          this.port++;
          this.server?.close();
          this.start(activeFile).then(resolve).catch(reject);
        } else {
          reject(err);
        }
      });

      this.server.listen(this.port, () => {
        this.isRunning = true;
        this.setupFileWatcher();
        
        const file = activeFile || 'index.html';
        const url = `http://localhost:${this.port}/${file}`;
        resolve(url);
      });
    });
  }

  /**
   * Handle HTTP requests
   */
  private handleRequest(req: http.IncomingMessage, res: http.ServerResponse): void {
    let urlPath = req.url || '/';
    
    // Remove query string
    urlPath = urlPath.split('?')[0];
    
    // Default to index.html
    if (urlPath === '/') {
      urlPath = '/index.html';
    }

    const filePath = path.join(this.rootPath, urlPath);
    
    // Security: prevent directory traversal
    if (!filePath.startsWith(this.rootPath)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    // Check if file exists
    fs.stat(filePath, (err, stats) => {
      if (err || !stats.isFile()) {
        // Try adding .html extension
        const htmlPath = filePath + '.html';
        fs.stat(htmlPath, (err2, stats2) => {
          if (!err2 && stats2.isFile()) {
            this.serveFile(htmlPath, res);
          } else {
            res.writeHead(404);
            res.end('Not Found');
          }
        });
        return;
      }

      this.serveFile(filePath, res);
    });
  }

  /**
   * Serve a file with appropriate MIME type
   */
  private serveFile(filePath: string, res: http.ServerResponse): void {
    const ext = path.extname(filePath).toLowerCase();
    const mimeType = MIME_TYPES[ext] || 'application/octet-stream';

    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(500);
        res.end('Internal Server Error');
        return;
      }

      // Inject live reload script into HTML files
      if (ext === '.html') {
        let html = data.toString();
        // Inject before </body> or at the end
        if (html.includes('</body>')) {
          html = html.replace('</body>', LIVE_RELOAD_SCRIPT + '</body>');
        } else {
          html += LIVE_RELOAD_SCRIPT;
        }
        res.writeHead(200, { 
          'Content-Type': mimeType,
          'Cache-Control': 'no-cache, no-store, must-revalidate'
        });
        res.end(html);
      } else {
        res.writeHead(200, { 
          'Content-Type': mimeType,
          'Cache-Control': 'no-cache'
        });
        res.end(data);
      }
    });
  }

  /**
   * Handle WebSocket upgrade for live reload
   */
  private handleWebSocketUpgrade(request: http.IncomingMessage, socket: any): void {
    // Simple WebSocket handshake
    const key = request.headers['sec-websocket-key'];
    const acceptKey = this.generateAcceptKey(key as string);
    
    const responseHeaders = [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${acceptKey}`,
      '',
      ''
    ].join('\r\n');

    socket.write(responseHeaders);
    this.wsClients.add(socket);

    socket.on('close', () => {
      this.wsClients.delete(socket);
    });

    socket.on('error', () => {
      this.wsClients.delete(socket);
    });
  }

  /**
   * Generate WebSocket accept key
   */
  private generateAcceptKey(key: string): string {
    const crypto = require('crypto');
    const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
    return crypto.createHash('sha1').update(key + GUID).digest('base64');
  }

  /**
   * Send reload message to all connected clients
   */
  private sendReload(): void {
    const frame = this.createWebSocketFrame('reload');
    for (const client of this.wsClients) {
      try {
        client.write(frame);
      } catch (e) {
        this.wsClients.delete(client);
      }
    }
  }

  /**
   * Create a WebSocket text frame
   */
  private createWebSocketFrame(message: string): Buffer {
    const payload = Buffer.from(message);
    const length = payload.length;
    
    let frame: Buffer;
    if (length < 126) {
      frame = Buffer.alloc(2 + length);
      frame[0] = 0x81; // Text frame
      frame[1] = length;
      payload.copy(frame, 2);
    } else if (length < 65536) {
      frame = Buffer.alloc(4 + length);
      frame[0] = 0x81;
      frame[1] = 126;
      frame[2] = (length >> 8) & 0xff;
      frame[3] = length & 0xff;
      payload.copy(frame, 4);
    } else {
      frame = Buffer.alloc(10 + length);
      frame[0] = 0x81;
      frame[1] = 127;
      // For simplicity, we only support messages < 4GB
      frame.writeUInt32BE(0, 2);
      frame.writeUInt32BE(length, 6);
      payload.copy(frame, 10);
    }
    
    return frame;
  }

  /**
   * Setup file watcher for live reload
   */
  private setupFileWatcher(): void {
    // Watch HTML, CSS, JS files
    const pattern = new vscode.RelativePattern(this.rootPath, '**/*.{html,css,js,htm,json}');
    this.fileWatcher = vscode.workspace.createFileSystemWatcher(pattern);

    const reload = () => {
      console.log('WebRun: File changed, reloading...');
      this.sendReload();
    };

    this.fileWatcher.onDidChange(reload);
    this.fileWatcher.onDidCreate(reload);
    this.fileWatcher.onDidDelete(reload);
  }

  /**
   * Stop the server
   */
  async stop(): Promise<void> {
    if (this.fileWatcher) {
      this.fileWatcher.dispose();
      this.fileWatcher = null;
    }

    // Close all WebSocket connections
    for (const client of this.wsClients) {
      try {
        client.destroy();
      } catch (e) {
        // Ignore
      }
    }
    this.wsClients.clear();

    return new Promise((resolve) => {
      if (this.server) {
        this.server.close(() => {
          this.server = null;
          this.isRunning = false;
          resolve();
        });
      } else {
        resolve();
      }
    });
  }

  /**
   * Check if server is running
   */
  get running(): boolean {
    return this.isRunning;
  }

  /**
   * Get current port
   */
  get currentPort(): number {
    return this.port;
  }
}
