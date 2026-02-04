/**
 * WebRun - Project Type Detector
 * Scans workspace to detect project type from package.json, config files, and folder structure
 */

import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { ProjectType, ProjectInfo } from './types';

interface PackageJson {
  name?: string;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

export class ProjectDetector {
  private workspaceRoot: string;

  constructor(workspaceRoot: string) {
    this.workspaceRoot = workspaceRoot;
  }

  /**
   * Main detection method - analyzes the workspace and returns project info
   */
  async detect(): Promise<ProjectInfo> {
    const packageJsonPath = path.join(this.workspaceRoot, 'package.json');
    const hasPackageJson = fs.existsSync(packageJsonPath);
    const hasPythonProject = await this.detectPythonProject();

    let projectType: ProjectType = 'unknown';
    let displayName = 'Unknown Project';

    if (hasPackageJson) {
      const result = await this.detectFromPackageJson(packageJsonPath);
      projectType = result.type;
      displayName = result.displayName;
    }

    // If still unknown, check for Python projects
    if (projectType === 'unknown' && hasPythonProject) {
      const pythonResult = await this.detectPythonType();
      projectType = pythonResult.type;
      displayName = pythonResult.displayName;
    }

    // Check for static HTML project
    if (projectType === 'unknown') {
      if (await this.isStaticHtmlProject()) {
        projectType = 'static-html';
        displayName = 'Static HTML';
      }
    }

    // Check for fullstack project
    const fullstackInfo = await this.detectFullstack();
    if (fullstackInfo) {
      return {
        type: 'fullstack',
        name: path.basename(this.workspaceRoot),
        displayName: 'Fullstack Project',
        rootPath: this.workspaceRoot,
        hasPackageJson,
        hasPythonProject,
        frontendPath: fullstackInfo.frontendPath,
        backendPath: fullstackInfo.backendPath,
      };
    }

    return {
      type: projectType,
      name: path.basename(this.workspaceRoot),
      displayName,
      rootPath: this.workspaceRoot,
      hasPackageJson,
      hasPythonProject,
    };
  }

  /**
   * Detect project type from package.json
   */
  private async detectFromPackageJson(packageJsonPath: string): Promise<{ type: ProjectType; displayName: string }> {
    try {
      const content = fs.readFileSync(packageJsonPath, 'utf-8');
      const pkg: PackageJson = JSON.parse(content);
      const deps = { ...pkg.dependencies, ...pkg.devDependencies };

      // Next.js detection
      if (deps['next']) {
        return { type: 'nextjs', displayName: 'Next.js' };
      }

      // Nuxt.js detection
      if (deps['nuxt'] || deps['nuxt3']) {
        return { type: 'nuxtjs', displayName: 'Nuxt.js' };
      }

      // Angular detection
      if (deps['@angular/core']) {
        return { type: 'angular', displayName: 'Angular' };
      }

      // NestJS detection (backend)
      if (deps['@nestjs/core']) {
        return { type: 'nestjs', displayName: 'NestJS' };
      }

      // Remix detection
      if (deps['@remix-run/react'] || deps['remix']) {
        return { type: 'remix', displayName: 'Remix' };
      }

      // Astro detection
      if (deps['astro']) {
        return { type: 'astro', displayName: 'Astro' };
      }

      // SvelteKit / Svelte detection
      if (deps['@sveltejs/kit'] || deps['svelte']) {
        return { type: 'svelte', displayName: 'Svelte' };
      }

      // React with Vite detection
      if (deps['react'] && deps['vite']) {
        return { type: 'react-vite', displayName: 'React + Vite' };
      }

      // React with Create React App detection
      if (deps['react'] && deps['react-scripts']) {
        return { type: 'react-cra', displayName: 'Create React App' };
      }

      // Vue with Vite detection
      if (deps['vue'] && deps['vite']) {
        return { type: 'vue-vite', displayName: 'Vue + Vite' };
      }

      // Vue CLI detection
      if (deps['vue'] && deps['@vue/cli-service']) {
        return { type: 'vue-cli', displayName: 'Vue CLI' };
      }

      // Plain Vite detection (could be vanilla or other)
      if (deps['vite'] && !deps['react'] && !deps['vue']) {
        return { type: 'react-vite', displayName: 'Vite' }; // Use same command
      }

      // Fastify detection
      if (deps['fastify']) {
        return { type: 'fastify', displayName: 'Fastify' };
      }

      // Express detection
      if (deps['express']) {
        return { type: 'express', displayName: 'Express.js' };
      }

      // Generic Node.js backend detection
      if (await this.isNodeBackend()) {
        return { type: 'node-backend', displayName: 'Node.js Backend' };
      }

      return { type: 'unknown', displayName: 'Unknown' };
    } catch (error) {
      console.error('Error reading package.json:', error);
      return { type: 'unknown', displayName: 'Unknown' };
    }
  }

  /**
   * Check if it's a Node.js backend project
   */
  private async isNodeBackend(): Promise<boolean> {
    const backendFiles = ['server.js', 'server.ts', 'app.js', 'app.ts', 'index.js', 'index.ts'];
    
    for (const file of backendFiles) {
      const filePath = path.join(this.workspaceRoot, file);
      if (fs.existsSync(filePath)) {
        const content = fs.readFileSync(filePath, 'utf-8');
        // Check for server-like patterns
        if (content.includes('listen(') || 
            content.includes('createServer') || 
            content.includes('express()') ||
            content.includes('http.') ||
            content.includes('fastify')) {
          return true;
        }
      }
    }

    // Check src folder
    const srcServerPath = path.join(this.workspaceRoot, 'src', 'server.ts');
    const srcIndexPath = path.join(this.workspaceRoot, 'src', 'index.ts');
    
    for (const filePath of [srcServerPath, srcIndexPath]) {
      if (fs.existsSync(filePath)) {
        const content = fs.readFileSync(filePath, 'utf-8');
        if (content.includes('listen(') || content.includes('createServer')) {
          return true;
        }
      }
    }

    return false;
  }

  /**
   * Detect Python project
   */
  private async detectPythonProject(): Promise<boolean> {
    const pythonIndicators = [
      'requirements.txt',
      'Pipfile',
      'pyproject.toml',
      'setup.py',
      'manage.py',
      'app.py',
      'main.py',
      'wsgi.py',
    ];

    for (const indicator of pythonIndicators) {
      if (fs.existsSync(path.join(this.workspaceRoot, indicator))) {
        return true;
      }
    }

    return false;
  }

  /**
   * Detect specific Python framework
   */
  private async detectPythonType(): Promise<{ type: ProjectType; displayName: string }> {
    // Django detection
    if (fs.existsSync(path.join(this.workspaceRoot, 'manage.py'))) {
      return { type: 'python-django', displayName: 'Django' };
    }

    // Check requirements.txt for framework hints
    const requirementsPath = path.join(this.workspaceRoot, 'requirements.txt');
    if (fs.existsSync(requirementsPath)) {
      const content = fs.readFileSync(requirementsPath, 'utf-8').toLowerCase();
      
      if (content.includes('fastapi')) {
        return { type: 'python-fastapi', displayName: 'FastAPI' };
      }
      if (content.includes('flask')) {
        return { type: 'python-flask', displayName: 'Flask' };
      }
      if (content.includes('django')) {
        return { type: 'python-django', displayName: 'Django' };
      }
    }

    // Check pyproject.toml
    const pyprojectPath = path.join(this.workspaceRoot, 'pyproject.toml');
    if (fs.existsSync(pyprojectPath)) {
      const content = fs.readFileSync(pyprojectPath, 'utf-8').toLowerCase();
      
      if (content.includes('fastapi')) {
        return { type: 'python-fastapi', displayName: 'FastAPI' };
      }
      if (content.includes('flask')) {
        return { type: 'python-flask', displayName: 'Flask' };
      }
      if (content.includes('django')) {
        return { type: 'python-django', displayName: 'Django' };
      }
    }

    // Check for common entry files
    const appPyPath = path.join(this.workspaceRoot, 'app.py');
    const mainPyPath = path.join(this.workspaceRoot, 'main.py');

    for (const filePath of [appPyPath, mainPyPath]) {
      if (fs.existsSync(filePath)) {
        const content = fs.readFileSync(filePath, 'utf-8');
        
        if (content.includes('FastAPI') || content.includes('fastapi')) {
          return { type: 'python-fastapi', displayName: 'FastAPI' };
        }
        if (content.includes('Flask') || content.includes('flask')) {
          return { type: 'python-flask', displayName: 'Flask' };
        }
      }
    }

    return { type: 'python-generic', displayName: 'Python' };
  }

  /**
   * Check if it's a static HTML project
   */
  private async isStaticHtmlProject(): Promise<boolean> {
    const htmlFiles = ['index.html', 'index.htm'];
    
    for (const file of htmlFiles) {
      if (fs.existsSync(path.join(this.workspaceRoot, file))) {
        // Make sure it's not a framework project
        if (!fs.existsSync(path.join(this.workspaceRoot, 'package.json'))) {
          return true;
        }
        // Could be a Vite project with index.html - check for vite.config
        if (!fs.existsSync(path.join(this.workspaceRoot, 'vite.config.js')) &&
            !fs.existsSync(path.join(this.workspaceRoot, 'vite.config.ts'))) {
          // Check if package.json has vite
          const pkgPath = path.join(this.workspaceRoot, 'package.json');
          if (fs.existsSync(pkgPath)) {
            const content = fs.readFileSync(pkgPath, 'utf-8');
            if (!content.includes('vite')) {
              return true;
            }
          }
        }
      }
    }

    return false;
  }

  /**
   * Detect fullstack project structure
   */
  private async detectFullstack(): Promise<{ frontendPath: string; backendPath: string } | null> {
    const commonStructures = [
      { frontend: 'frontend', backend: 'backend' },
      { frontend: 'client', backend: 'server' },
      { frontend: 'web', backend: 'api' },
      { frontend: 'app', backend: 'server' },
      { frontend: 'packages/web', backend: 'packages/api' },
      { frontend: 'packages/frontend', backend: 'packages/backend' },
    ];

    for (const structure of commonStructures) {
      const frontendPath = path.join(this.workspaceRoot, structure.frontend);
      const backendPath = path.join(this.workspaceRoot, structure.backend);

      if (fs.existsSync(frontendPath) && fs.existsSync(backendPath)) {
        // Verify they're actual project directories
        const frontendHasPackageJson = fs.existsSync(path.join(frontendPath, 'package.json'));
        const backendHasPackageJson = fs.existsSync(path.join(backendPath, 'package.json'));
        const backendHasPython = fs.existsSync(path.join(backendPath, 'requirements.txt')) ||
                                  fs.existsSync(path.join(backendPath, 'main.py')) ||
                                  fs.existsSync(path.join(backendPath, 'app.py'));

        if (frontendHasPackageJson && (backendHasPackageJson || backendHasPython)) {
          return { frontendPath, backendPath };
        }
      }
    }

    return null;
  }
}
