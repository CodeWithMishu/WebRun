/**
 * WebRun - Terminal Runner
 * Manages terminal creation, reuse, and command execution
 */

import * as vscode from 'vscode';
import { CommandConfig, RunConfig } from './types';
import { LiveServer } from './liveServer';

const TERMINAL_NAME = 'WebRun';
const TERMINAL_NAME_FRONTEND = 'WebRun: Frontend';
const TERMINAL_NAME_BACKEND = 'WebRun: Backend';

export class TerminalRunner {
  private context: vscode.ExtensionContext;
  private terminals: Map<string, vscode.Terminal> = new Map();
  private browserOpenedForPort: Set<number> = new Set();
  private lastRunTime: number = 0;
  private liveServer: LiveServer | null = null;
  private static readonly MIN_RUN_INTERVAL_MS = 2000;

  constructor(context: vscode.ExtensionContext) {
    this.context = context;

    // Clean up terminals when they're closed
    vscode.window.onDidCloseTerminal((terminal) => {
      for (const [name, t] of this.terminals.entries()) {
        if (t === terminal) {
          this.terminals.delete(name);
          break;
        }
      }
    });
  }

  /**
   * Run the configured commands
   */
  async run(config: RunConfig): Promise<void> {
    // Prevent rapid re-runs that could cause issues
    const now = Date.now();
    if (now - this.lastRunTime < TerminalRunner.MIN_RUN_INTERVAL_MS) {
      console.log('WebRun: Ignoring rapid re-run request');
      return;
    }
    this.lastRunTime = now;
    
    // Clear browser tracking for fresh run
    this.browserOpenedForPort.clear();
    
    if (config.single) {
      await this.runSingle(config.single);
    } else if (config.frontend && config.backend) {
      await this.runFullstack(config.frontend, config.backend);
    }
  }

  /**
   * Run a single project command
   */
  private async runSingle(command: CommandConfig): Promise<void> {
    // Use built-in live server for static HTML
    if (command.useBuiltInServer) {
      await this.runBuiltInServer(command);
      return;
    }

    const terminal = this.getOrCreateTerminal(TERMINAL_NAME, command.cwd);
    
    // Kill any existing process and run new command
    terminal.sendText('\x03'); // Ctrl+C to stop existing process
    
    // Small delay to ensure process is killed
    await this.delay(200);
    
    terminal.sendText(command.command);
    terminal.show();

    vscode.window.showInformationMessage(`WebRun: Starting ${command.label}...`);

    // Auto-open browser if configured and port is specified
    if (command.autoOpen && command.port) {
      // Wait for server to start, then open browser
      const waitTime = this.getServerStartDelay(command.label);
      await this.delay(waitTime);
      await this.openBrowser(command.port, command.activeFile);
    }
  }

  /**
   * Run the built-in live server for static HTML files
   */
  private async runBuiltInServer(command: CommandConfig): Promise<void> {
    // Stop existing server if running
    if (this.liveServer) {
      await this.liveServer.stop();
    }

    const rootPath = command.cwd || '';
    this.liveServer = new LiveServer(rootPath, command.port || 5500);

    try {
      const url = await this.liveServer.start(command.activeFile);
      
      vscode.window.showInformationMessage(`WebRun: Live Server running at ${url}`);
      
      // Open in default browser
      await vscode.env.openExternal(vscode.Uri.parse(url));
    } catch (error) {
      vscode.window.showErrorMessage(`WebRun: Failed to start server - ${error}`);
    }
  }

  /**
   * Get appropriate delay for server to start based on project type
   */
  private getServerStartDelay(label: string): number {
    // Frameworks that need more time to compile/build
    const slowStartLabels = [
      'React Dev Server', 
      'Next.js Dev Server',
      'Nuxt Dev Server',
      'Vue CLI Dev Server',
      'Angular Dev Server',
      'NestJS Dev Server',
      'Remix Dev Server',
    ];
    
    if (slowStartLabels.some(l => label.includes(l) || l.includes(label))) {
      return 2500; // 2.5 seconds for frameworks with build step
    }
    
    // Vite-based servers start very fast
    if (label.includes('Vite')) {
      return 1500; // 1.5 seconds for Vite
    }
    
    // Live Server / browser-sync starts quickly
    if (label.includes('Live Server')) {
      return 1000; // 1 second for browser-sync
    }
    
    // Python and simple Node servers
    return 1500;
  }

  /**
   * Run fullstack project (frontend + backend)
   */
  private async runFullstack(frontend: CommandConfig, backend: CommandConfig): Promise<void> {
    // Start backend first
    const backendTerminal = this.getOrCreateTerminal(TERMINAL_NAME_BACKEND, backend.cwd);
    backendTerminal.sendText('\x03');
    await this.delay(200);
    backendTerminal.sendText(backend.command);

    // Small delay before starting frontend
    await this.delay(300);

    // Start frontend
    const frontendTerminal = this.getOrCreateTerminal(TERMINAL_NAME_FRONTEND, frontend.cwd);
    frontendTerminal.sendText('\x03');
    await this.delay(200);
    frontendTerminal.sendText(frontend.command);
    frontendTerminal.show();

    vscode.window.showInformationMessage(
      `WebRun: Starting ${backend.label} and ${frontend.label}...`
    );

    // Auto-open frontend in browser
    if (frontend.autoOpen && frontend.port) {
      const waitTime = this.getServerStartDelay(frontend.label);
      await this.delay(waitTime);
      await this.openBrowser(frontend.port, frontend.activeFile);
    }
  }

  /**
   * Open browser to the specified port (only once per port per run)
   */
  private async openBrowser(port: number, filePath?: string): Promise<void> {
    // Prevent opening multiple browser tabs for the same port
    if (this.browserOpenedForPort.has(port)) {
      console.log(`WebRun: Browser already opened for port ${port}, skipping`);
      return;
    }
    
    this.browserOpenedForPort.add(port);
    
    // Build URL with optional file path
    let url = `http://localhost:${port}`;
    if (filePath) {
      // Ensure path starts with /
      const normalizedPath = filePath.startsWith('/') ? filePath : `/${filePath}`;
      url = `http://localhost:${port}${normalizedPath}`;
    }
    
    try {
      await vscode.env.openExternal(vscode.Uri.parse(url));
    } catch (error) {
      console.error('WebRun: Failed to open browser', error);
      // Remove from tracking if failed, so user can retry
      this.browserOpenedForPort.delete(port);
    }
  }

  /**
   * Stop all running WebRun terminals
   */
  async stop(): Promise<void> {
    // Stop built-in live server if running
    if (this.liveServer) {
      await this.liveServer.stop();
      this.liveServer = null;
    }

    for (const [name, terminal] of this.terminals.entries()) {
      terminal.sendText('\x03'); // Ctrl+C
    }
    
    // Reset browser tracking so next run can open browser
    this.browserOpenedForPort.clear();
    
    vscode.window.showInformationMessage('WebRun: Stopped all servers');
  }

  /**
   * Restart the project
   */
  async restart(config: RunConfig): Promise<void> {
    await this.stop();
    await this.delay(500);
    await this.run(config);
  }

  /**
   * Get existing terminal or create a new one
   */
  private getOrCreateTerminal(name: string, cwd?: string): vscode.Terminal {
    // Check if we have an existing terminal
    let terminal = this.terminals.get(name);

    // Verify terminal is still valid
    if (terminal) {
      const isValid = vscode.window.terminals.includes(terminal);
      if (!isValid) {
        this.terminals.delete(name);
        terminal = undefined;
      }
    }

    // Create new terminal if needed
    if (!terminal) {
      terminal = vscode.window.createTerminal({
        name,
        cwd,
        message: `WebRun Terminal - ${name}`,
      });
      this.terminals.set(name, terminal);
    }

    return terminal;
  }

  /**
   * Utility delay function
   */
  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Dispose all terminals and servers
   */
  dispose(): void {
    // Stop live server
    if (this.liveServer) {
      this.liveServer.stop();
      this.liveServer = null;
    }

    for (const terminal of this.terminals.values()) {
      terminal.dispose();
    }
    this.terminals.clear();
  }
}
