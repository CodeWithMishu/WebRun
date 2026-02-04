/**
 * WebRun - Project Types and Interfaces
 */

export type ProjectType =
  | 'static-html'
  | 'react-vite'
  | 'react-cra'
  | 'nextjs'
  | 'nuxtjs'
  | 'vue-vite'
  | 'vue-cli'
  | 'angular'
  | 'svelte'
  | 'astro'
  | 'remix'
  | 'node-backend'
  | 'express'
  | 'fastify'
  | 'nestjs'
  | 'python-flask'
  | 'python-django'
  | 'python-fastapi'
  | 'python-generic'
  | 'fullstack'
  | 'unknown';

export interface ProjectInfo {
  type: ProjectType;
  name: string;
  displayName: string;
  rootPath: string;
  hasPackageJson: boolean;
  hasPythonProject: boolean;
  frontendPath?: string;
  backendPath?: string;
}

export interface CommandConfig {
  command: string;
  label: string;
  cwd?: string;
  port?: number;
  autoOpen?: boolean;
  activeFile?: string; // The specific file to open in browser (for static HTML)
  useBuiltInServer?: boolean; // Use WebRun's built-in live server instead of terminal command
}

export interface RunConfig {
  frontend?: CommandConfig;
  backend?: CommandConfig;
  single?: CommandConfig;
}

export interface DetectionResult {
  project: ProjectInfo;
  runConfig: RunConfig;
}
