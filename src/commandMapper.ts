/**
 * WebRun - Command Mapper
 * Maps detected project types to appropriate run commands
 */

import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import { ProjectType, ProjectInfo, RunConfig, CommandConfig } from './types';

interface PackageJson {
  scripts?: Record<string, string>;
}

export class CommandMapper {
  /**
   * Get the currently active HTML file in the editor
   */
  private getActiveHtmlFile(rootPath: string): string | undefined {
    const activeEditor = vscode.window.activeTextEditor;
    if (activeEditor) {
      const filePath = activeEditor.document.uri.fsPath;
      const fileName = path.basename(filePath);
      
      // Check if it's an HTML file and within the workspace
      if (fileName.endsWith('.html') && filePath.startsWith(rootPath)) {
        // Return relative path from root
        return path.relative(rootPath, filePath);
      }
    }
    return undefined;
  }

  /**
   * Get run configuration for a detected project
   */
  getRunConfig(project: ProjectInfo): RunConfig {
    // Handle fullstack projects
    if (project.type === 'fullstack' && project.frontendPath && project.backendPath) {
      return this.getFullstackConfig(project);
    }

    // Get single project command
    const command = this.getCommand(project.type, project.rootPath);
    
    return {
      single: command,
    };
  }

  /**
   * Get command configuration for a specific project type
   */
  private getCommand(type: ProjectType, rootPath: string): CommandConfig {
    // Check for custom scripts in package.json first
    const customCommand = this.getCustomCommand(rootPath);
    
    switch (type) {
      // Frontend Frameworks
      case 'static-html': {
        // Get the currently active HTML file to open it specifically
        const activeFile = this.getActiveHtmlFile(rootPath) || 'index.html';
        return {
          command: '', // Not used for built-in server
          label: 'Live Server',
          cwd: rootPath,
          port: 5500,
          autoOpen: true,
          activeFile: activeFile,
          useBuiltInServer: true, // Use WebRun's built-in live server with auto-refresh
        };
      }

      case 'react-vite':
      case 'vue-vite':
      case 'svelte':
      case 'astro':
        return {
          command: customCommand || 'npm run dev',
          label: 'Vite Dev Server',
          cwd: rootPath,
          port: 5173,
          autoOpen: true,
        };

      case 'react-cra':
        return {
          command: customCommand || 'npm start',
          label: 'React Dev Server',
          cwd: rootPath,
          port: 3000,
          autoOpen: false, // CRA auto-opens by default
        };

      case 'nextjs':
        return {
          command: this.getNextCommand(rootPath),
          label: 'Next.js Dev Server',
          cwd: rootPath,
          port: 3000,
          autoOpen: true,
        };

      case 'nuxtjs':
        return {
          command: customCommand || 'npm run dev',
          label: 'Nuxt Dev Server',
          cwd: rootPath,
          port: 3000,
          autoOpen: true,
        };

      case 'vue-cli':
        return {
          command: customCommand || 'npm run serve',
          label: 'Vue CLI Dev Server',
          cwd: rootPath,
          port: 8080,
          autoOpen: true,
        };

      case 'angular':
        return {
          command: customCommand || 'npm start',
          label: 'Angular Dev Server',
          cwd: rootPath,
          port: 4200,
          autoOpen: true,
        };

      case 'remix':
        return {
          command: customCommand || 'npm run dev',
          label: 'Remix Dev Server',
          cwd: rootPath,
          port: 3000,
          autoOpen: true,
        };

      // Backend Frameworks - Node.js
      case 'node-backend':
      case 'express':
      case 'fastify':
        return {
          command: this.getNodeBackendCommand(rootPath),
          label: 'Node.js Server',
          cwd: rootPath,
          port: 3000,
          autoOpen: true,
        };

      case 'nestjs':
        return {
          command: customCommand || 'npm run start:dev',
          label: 'NestJS Dev Server',
          cwd: rootPath,
          port: 3000,
          autoOpen: true,
        };

      // Backend Frameworks - Python
      case 'python-flask':
        return {
          command: this.getPythonActivationCommand(rootPath, this.getFlaskCommand(rootPath)),
          label: 'Flask Server',
          cwd: rootPath,
          port: 5000,
          autoOpen: true,
        };

      case 'python-django':
        return {
          command: this.getPythonActivationCommand(rootPath, 'python manage.py runserver'),
          label: 'Django Server',
          cwd: rootPath,
          port: 8000,
          autoOpen: true,
        };

      case 'python-fastapi':
        return {
          command: this.getPythonActivationCommand(rootPath, this.getFastAPICommand(rootPath)),
          label: 'FastAPI Server',
          cwd: rootPath,
          port: 8000,
          autoOpen: true,
        };

      case 'python-generic':
        return {
          command: this.getPythonActivationCommand(rootPath, this.getPythonCommand(rootPath)),
          label: 'Python App',
          cwd: rootPath,
          autoOpen: false,
        };

      case 'unknown':
      default:
        // Try to find a reasonable default
        return this.getFallbackCommand(rootPath);
    }
  }

  /**
   * Get fullstack project configuration
   */
  private getFullstackConfig(project: ProjectInfo): RunConfig {
    const frontendType = this.detectSubprojectType(project.frontendPath!);
    const backendType = this.detectSubprojectType(project.backendPath!);

    return {
      frontend: this.getCommand(frontendType, project.frontendPath!),
      backend: this.getCommand(backendType, project.backendPath!),
    };
  }

  /**
   * Detect project type for a subdirectory
   */
  private detectSubprojectType(projectPath: string): ProjectType {
    const pkgPath = path.join(projectPath, 'package.json');
    
    if (fs.existsSync(pkgPath)) {
      try {
        const content = fs.readFileSync(pkgPath, 'utf-8');
        const pkg = JSON.parse(content);
        const deps = { ...pkg.dependencies, ...pkg.devDependencies };

        if (deps['next']) {return 'nextjs';}
        if (deps['react'] && deps['vite']) {return 'react-vite';}
        if (deps['react']) {return 'react-cra';}
        if (deps['vue'] && deps['vite']) {return 'vue-vite';}
        if (deps['vue']) {return 'vue-cli';}
        if (deps['express']) {return 'express';}
        if (deps['fastify']) {return 'fastify';}
        if (deps['@nestjs/core']) {return 'nestjs';}
      } catch (e) {
        // Ignore parse errors
      }
    }

    // Check for Python
    if (fs.existsSync(path.join(projectPath, 'requirements.txt')) ||
        fs.existsSync(path.join(projectPath, 'main.py'))) {
      
      if (fs.existsSync(path.join(projectPath, 'manage.py'))) {
        return 'python-django';
      }
      
      const mainPy = path.join(projectPath, 'main.py');
      if (fs.existsSync(mainPy)) {
        const content = fs.readFileSync(mainPy, 'utf-8');
        if (content.includes('FastAPI')) {return 'python-fastapi';}
        if (content.includes('Flask')) {return 'python-flask';}
      }
      
      return 'python-generic';
    }

    return 'node-backend';
  }

  /**
   * Try to get custom dev command from package.json scripts
   */
  private getCustomCommand(rootPath: string): string | null {
    const pkgPath = path.join(rootPath, 'package.json');
    
    if (!fs.existsSync(pkgPath)) {
      return null;
    }

    try {
      const content = fs.readFileSync(pkgPath, 'utf-8');
      const pkg: PackageJson = JSON.parse(content);
      const scripts = pkg.scripts || {};

      // Priority order for dev commands
      const devCommands = ['dev', 'start:dev', 'serve', 'start'];
      
      for (const cmd of devCommands) {
        if (scripts[cmd]) {
          return `npm run ${cmd}`;
        }
      }
    } catch (e) {
      // Ignore errors
    }

    return null;
  }

  /**
   * Get Live Server command for static HTML files
   * Uses browser-sync with proper file watching for instant reload on any change
   */
  private getLiveServerCommand(activeFile: string): string {
    // browser-sync command:
    // -s: serve from current directory  
    // -w: WATCH FILES for auto-reload
    // --startPath: open the specific file being edited
    // --no-notify: disable popup notification
    // --port: use port 5500
    // --open local: open in default browser
    return `npx -y browser-sync start -s -w --startPath "${activeFile}" --no-notify --port 5500`;
  }

  /**
   * Get Next.js run command
   */
  private getNextCommand(rootPath: string): string {
    const pkgPath = path.join(rootPath, 'package.json');
    
    if (fs.existsSync(pkgPath)) {
      try {
        const content = fs.readFileSync(pkgPath, 'utf-8');
        const pkg: PackageJson = JSON.parse(content);
        const scripts = pkg.scripts || {};

        // Check if using turbopack
        if (scripts['dev']?.includes('--turbo')) {
          return 'npm run dev';
        }
      } catch (e) {
        // Ignore errors
      }
    }

    return 'npm run dev';
  }

  /**
   * Get Node.js backend run command
   */
  private getNodeBackendCommand(rootPath: string): string {
    const pkgPath = path.join(rootPath, 'package.json');
    
    if (fs.existsSync(pkgPath)) {
      try {
        const content = fs.readFileSync(pkgPath, 'utf-8');
        const pkg: PackageJson = JSON.parse(content);
        const scripts = pkg.scripts || {};

        // Priority: dev > start:dev > start
        if (scripts['dev']) {return 'npm run dev';}
        if (scripts['start:dev']) {return 'npm run start:dev';}
        if (scripts['start']) {return 'npm start';}
      } catch (e) {
        // Ignore errors
      }
    }

    // Check for common entry files
    const entryFiles = ['server.js', 'app.js', 'index.js', 'src/index.js', 'src/server.js'];
    
    for (const file of entryFiles) {
      if (fs.existsSync(path.join(rootPath, file))) {
        return `node ${file}`;
      }
    }

    // TypeScript entry files
    const tsEntryFiles = ['server.ts', 'app.ts', 'index.ts', 'src/index.ts', 'src/server.ts'];
    
    for (const file of tsEntryFiles) {
      if (fs.existsSync(path.join(rootPath, file))) {
        return `npx -y ts-node ${file}`;
      }
    }

    return 'npm start';
  }

  /**
   * Detect virtual environment in the project
   * Returns the path to the venv directory or null if not found
   */
  private detectVirtualEnv(rootPath: string): { type: 'venv' | 'conda'; path: string } | null {
    // Common virtual environment directory names
    const venvDirs = ['venv', '.venv', 'env', '.env', 'virtualenv', '.virtualenv'];
    
    for (const dir of venvDirs) {
      const venvPath = path.join(rootPath, dir);
      // Check if it's a valid venv (has bin/activate or Scripts/activate.bat)
      if (fs.existsSync(venvPath)) {
        const unixActivate = path.join(venvPath, 'bin', 'activate');
        const winActivate = path.join(venvPath, 'Scripts', 'activate.bat');
        
        if (fs.existsSync(unixActivate) || fs.existsSync(winActivate)) {
          return { type: 'venv', path: venvPath };
        }
      }
    }

    // Check for conda environment
    // Look for environment.yml or conda.yaml
    if (fs.existsSync(path.join(rootPath, 'environment.yml')) ||
        fs.existsSync(path.join(rootPath, 'environment.yaml')) ||
        fs.existsSync(path.join(rootPath, 'conda.yml')) ||
        fs.existsSync(path.join(rootPath, 'conda.yaml'))) {
      return { type: 'conda', path: rootPath };
    }

    return null;
  }

  /**
   * Get the platform-specific virtual environment activation command
   */
  private getVenvActivationCommand(venvPath: string): string {
    const platform = os.platform();
    const venvName = path.basename(venvPath);
    
    if (platform === 'win32') {
      // Windows: use Scripts\activate.bat or activate.ps1
      return `${venvName}\\Scripts\\activate`;
    } else {
      // Linux/macOS: use source bin/activate
      return `source ${venvName}/bin/activate`;
    }
  }

  /**
   * Get conda activation command based on environment.yml
   */
  private getCondaActivationCommand(rootPath: string): string | null {
    // Try to read environment name from environment.yml
    const envFiles = ['environment.yml', 'environment.yaml', 'conda.yml', 'conda.yaml'];
    
    for (const file of envFiles) {
      const filePath = path.join(rootPath, file);
      if (fs.existsSync(filePath)) {
        try {
          const content = fs.readFileSync(filePath, 'utf-8');
          // Simple YAML parsing for name field
          const nameMatch = content.match(/^name:\s*(.+)$/m);
          if (nameMatch) {
            const envName = nameMatch[1].trim();
            return `conda activate ${envName}`;
          }
        } catch (e) {
          // Ignore errors
        }
      }
    }
    
    return null;
  }

  /**
   * Get the full Python command with virtual environment activation
   */
  private getPythonActivationCommand(rootPath: string, pythonCommand: string): string {
    const venvInfo = this.detectVirtualEnv(rootPath);
    
    if (!venvInfo) {
      // No virtual environment found, just return the command
      return pythonCommand;
    }

    const platform = os.platform();
    
    if (venvInfo.type === 'venv') {
      const activateCmd = this.getVenvActivationCommand(venvInfo.path);
      
      if (platform === 'win32') {
        // Windows: chain commands with &&
        return `${activateCmd} && ${pythonCommand}`;
      } else {
        // Linux/macOS: chain commands with &&
        return `${activateCmd} && ${pythonCommand}`;
      }
    } else if (venvInfo.type === 'conda') {
      const condaActivate = this.getCondaActivationCommand(rootPath);
      if (condaActivate) {
        return `${condaActivate} && ${pythonCommand}`;
      }
    }

    return pythonCommand;
  }

  /**
   * Get Flask run command
   */
  private getFlaskCommand(rootPath: string): string {
    // Check for app.py
    if (fs.existsSync(path.join(rootPath, 'app.py'))) {
      return 'flask run --debug';
    }
    
    // Check for wsgi.py
    if (fs.existsSync(path.join(rootPath, 'wsgi.py'))) {
      return 'flask run --debug';
    }

    return 'python -m flask run --debug';
  }

  /**
   * Get FastAPI run command
   */
  private getFastAPICommand(rootPath: string): string {
    // Check for main.py
    if (fs.existsSync(path.join(rootPath, 'main.py'))) {
      return 'uvicorn main:app --reload';
    }

    // Check for app/main.py
    if (fs.existsSync(path.join(rootPath, 'app', 'main.py'))) {
      return 'uvicorn app.main:app --reload';
    }

    return 'uvicorn main:app --reload';
  }

  /**
   * Get generic Python run command
   */
  private getPythonCommand(rootPath: string): string {
    const entryFiles = ['main.py', 'app.py', 'run.py', 'server.py'];
    
    for (const file of entryFiles) {
      if (fs.existsSync(path.join(rootPath, file))) {
        return `python ${file}`;
      }
    }

    return 'python main.py';
  }

  /**
   * Get fallback command when project type is unknown
   */
  private getFallbackCommand(rootPath: string): CommandConfig {
    const pkgPath = path.join(rootPath, 'package.json');
    
    // Try package.json scripts
    if (fs.existsSync(pkgPath)) {
      try {
        const content = fs.readFileSync(pkgPath, 'utf-8');
        const pkg: PackageJson = JSON.parse(content);
        const scripts = pkg.scripts || {};

        if (scripts['dev']) {
          return { command: 'npm run dev', label: 'Dev Server', cwd: rootPath };
        }
        if (scripts['start']) {
          return { command: 'npm start', label: 'Start', cwd: rootPath };
        }
      } catch (e) {
        // Ignore errors
      }
    }

    // Check for index.html - use built-in live server for static HTML auto-reload
    if (fs.existsSync(path.join(rootPath, 'index.html'))) {
      const activeFile = this.getActiveHtmlFile(rootPath) || 'index.html';
      return { 
        command: '',
        label: 'Live Server', 
        cwd: rootPath,
        port: 5500,
        autoOpen: true,
        activeFile: activeFile,
        useBuiltInServer: true,
      };
    }

    // Check for Python files
    if (fs.existsSync(path.join(rootPath, 'main.py'))) {
      return { 
        command: this.getPythonActivationCommand(rootPath, 'python main.py'), 
        label: 'Python', 
        cwd: rootPath 
      };
    }

    return {
      command: 'echo "WebRun: Could not detect project type. Please configure manually."',
      label: 'Unknown',
      cwd: rootPath,
    };
  }
}
