/**
 * WebRun - VS Code Extension
 * Auto-detect project types and run dev servers with one click
 */

import * as vscode from 'vscode';
import { ProjectDetector } from './detector';
import { CommandMapper } from './commandMapper';
import { TerminalRunner } from './terminalRunner';
import { StatusBarManager } from './statusBar';
import { ProjectInfo, RunConfig, DetectionResult } from './types';

let statusBarManager: StatusBarManager;
let terminalRunner: TerminalRunner;
let currentProject: ProjectInfo | null = null;
let currentRunConfig: RunConfig | null = null;
let detectionDebounceTimer: NodeJS.Timeout | undefined;
const DETECTION_DEBOUNCE_MS = 1000;

export function activate(context: vscode.ExtensionContext) {
	console.log('WebRun extension is now active!');

	// Initialize managers
	statusBarManager = new StatusBarManager();
	terminalRunner = new TerminalRunner(context);

	// Initial project detection
	detectProject();

	// Register commands
	const runCommand = vscode.commands.registerCommand('webrun.run', async () => {
		await runProject();
	});

	const stopCommand = vscode.commands.registerCommand('webrun.stop', async () => {
		await stopProject();
	});

	const restartCommand = vscode.commands.registerCommand('webrun.restart', async () => {
		await restartProject();
	});

	const detectCommand = vscode.commands.registerCommand('webrun.detect', async () => {
		await detectProject(true);
	});

	const showProjectInfoCommand = vscode.commands.registerCommand('webrun.showProjectInfo', async () => {
		await showProjectInfo();
	});

	const selectProjectTypeCommand = vscode.commands.registerCommand('webrun.selectProjectType', async () => {
		await selectProjectType();
	});

	// Register all disposables
	context.subscriptions.push(
		runCommand,
		stopCommand,
		restartCommand,
		detectCommand,
		showProjectInfoCommand,
		selectProjectTypeCommand,
		statusBarManager,
		{ dispose: () => terminalRunner.dispose() }
	);

	// Watch for workspace changes
	vscode.workspace.onDidChangeWorkspaceFolders(() => {
		detectProject();
	});

	// Watch for file changes that might affect project detection (debounced)
	const debouncedDetection = () => {
		if (detectionDebounceTimer) {
			clearTimeout(detectionDebounceTimer);
		}
		detectionDebounceTimer = setTimeout(() => detectProject(), DETECTION_DEBOUNCE_MS);
	};
	const watcher = vscode.workspace.createFileSystemWatcher('**/package.json');
	watcher.onDidChange(debouncedDetection);
	watcher.onDidCreate(debouncedDetection);
	watcher.onDidDelete(debouncedDetection);
	context.subscriptions.push(watcher);

	// Show status bar
	statusBarManager.show();
}

/**
 * Detect the project type in the current workspace
 */
async function detectProject(showMessage: boolean = false): Promise<DetectionResult | null> {
	const workspaceFolders = vscode.workspace.workspaceFolders;

	if (!workspaceFolders || workspaceFolders.length === 0) {
		if (showMessage) {
			vscode.window.showWarningMessage('WebRun: No workspace folder open');
		}
		statusBarManager.updateProjectInfo(null);
		return null;
	}

	const rootPath = workspaceFolders[0].uri.fsPath;
	const detector = new ProjectDetector(rootPath);
	const mapper = new CommandMapper();

	try {
		currentProject = await detector.detect();
		currentRunConfig = mapper.getRunConfig(currentProject);

		statusBarManager.updateProjectInfo(currentProject);

		if (showMessage) {
			if (currentProject.type !== 'unknown') {
				vscode.window.showInformationMessage(
					`WebRun: Detected ${currentProject.displayName} project`
				);
			} else {
				vscode.window.showWarningMessage(
					'WebRun: Could not detect project type. Click the status bar to select manually.'
				);
			}
		}

		return { project: currentProject, runConfig: currentRunConfig };
	} catch (error) {
		console.error('WebRun detection error:', error);
		if (showMessage) {
			vscode.window.showErrorMessage('WebRun: Error detecting project type');
		}
		return null;
	}
}

/**
 * Run the detected project
 */
async function runProject(): Promise<void> {
	// Re-detect if needed
	if (!currentProject || !currentRunConfig) {
		const result = await detectProject();
		if (!result) {
			vscode.window.showErrorMessage('WebRun: No project detected');
			return;
		}
	}

	if (currentProject?.type === 'unknown') {
		const result = await vscode.window.showWarningMessage(
			'WebRun: Could not detect project type. Would you like to select manually?',
			'Select Project Type',
			'Cancel'
		);

		if (result === 'Select Project Type') {
			await selectProjectType();
		}
		return;
	}

	// Refresh run config to get the current active file (important for static HTML)
	if (currentProject) {
		const mapper = new CommandMapper();
		currentRunConfig = mapper.getRunConfig(currentProject);
	}

	if (currentRunConfig) {
		await terminalRunner.run(currentRunConfig);
		statusBarManager.setRunning(true);
	}
}

/**
 * Stop the running project
 */
async function stopProject(): Promise<void> {
	await terminalRunner.stop();
	statusBarManager.setRunning(false);
}

/**
 * Restart the project
 */
async function restartProject(): Promise<void> {
	if (currentRunConfig) {
		await terminalRunner.restart(currentRunConfig);
	}
}

/**
 * Show detailed project information
 */
async function showProjectInfo(): Promise<void> {
	if (!currentProject) {
		await detectProject(true);
		return;
	}

	const items: vscode.QuickPickItem[] = [
		{
			label: '$(info) Project Information',
			kind: vscode.QuickPickItemKind.Separator,
		},
		{
			label: `Type: ${currentProject.displayName}`,
			description: currentProject.type,
		},
		{
			label: `Path: ${currentProject.rootPath}`,
		},
	];

	if (currentRunConfig?.single) {
		items.push({
			label: `Command: ${currentRunConfig.single.command}`,
			description: currentRunConfig.single.label,
		});
	}

	if (currentRunConfig?.frontend && currentRunConfig?.backend) {
		items.push(
			{
				label: `Frontend: ${currentRunConfig.frontend.command}`,
				description: currentRunConfig.frontend.label,
			},
			{
				label: `Backend: ${currentRunConfig.backend.command}`,
				description: currentRunConfig.backend.label,
			}
		);
	}

	items.push(
		{
			label: '',
			kind: vscode.QuickPickItemKind.Separator,
		},
		{
			label: '$(play) Run Project',
			description: 'Start the dev server',
		},
		{
			label: '$(refresh) Re-detect Project',
			description: 'Scan workspace again',
		},
		{
			label: '$(edit) Select Project Type Manually',
			description: 'Override auto-detection',
		}
	);

	const selected = await vscode.window.showQuickPick(items, {
		title: 'WebRun - Project Info',
		placeHolder: 'Select an action',
	});

	if (selected?.label === '$(play) Run Project') {
		await runProject();
	} else if (selected?.label === '$(refresh) Re-detect Project') {
		await detectProject(true);
	} else if (selected?.label === '$(edit) Select Project Type Manually') {
		await selectProjectType();
	}
}

/**
 * Let user manually select project type
 */
async function selectProjectType(): Promise<void> {
	const projectTypes = [
		{ label: 'Static HTML', description: 'Plain HTML/CSS/JS files', type: 'static-html' },
		{ label: 'React + Vite', description: 'React with Vite bundler', type: 'react-vite' },
		{ label: 'Create React App', description: 'React with CRA', type: 'react-cra' },
		{ label: 'Next.js', description: 'Next.js React framework', type: 'nextjs' },
		{ label: 'Vue + Vite', description: 'Vue with Vite bundler', type: 'vue-vite' },
		{ label: 'Vue CLI', description: 'Vue with CLI', type: 'vue-cli' },
		{ label: 'Nuxt.js', description: 'Nuxt Vue framework', type: 'nuxtjs' },
		{ label: 'Angular', description: 'Angular framework', type: 'angular' },
		{ label: 'Svelte', description: 'Svelte/SvelteKit', type: 'svelte' },
		{ label: 'Astro', description: 'Astro framework', type: 'astro' },
		{ label: 'Node.js Backend', description: 'Generic Node.js server', type: 'node-backend' },
		{ label: 'Express.js', description: 'Express web server', type: 'express' },
		{ label: 'NestJS', description: 'NestJS framework', type: 'nestjs' },
		{ label: 'Flask', description: 'Python Flask', type: 'python-flask' },
		{ label: 'Django', description: 'Python Django', type: 'python-django' },
		{ label: 'FastAPI', description: 'Python FastAPI', type: 'python-fastapi' },
	];

	const selected = await vscode.window.showQuickPick(projectTypes, {
		title: 'WebRun - Select Project Type',
		placeHolder: 'Choose your project type',
	});

	if (selected && currentProject) {
		const mapper = new CommandMapper();
		
		// Update project type
		currentProject.type = selected.type as any;
		currentProject.displayName = selected.label;
		
		// Get new run config
		currentRunConfig = mapper.getRunConfig(currentProject);
		
		statusBarManager.updateProjectInfo(currentProject);
		
		vscode.window.showInformationMessage(
			`WebRun: Project type set to ${selected.label}`
		);
	}
}

export function deactivate() {
	// Clear any pending debounce timers
	if (detectionDebounceTimer) {
		clearTimeout(detectionDebounceTimer);
		detectionDebounceTimer = undefined;
	}
	
	if (terminalRunner) {
		terminalRunner.dispose();
	}
	if (statusBarManager) {
		statusBarManager.dispose();
	}
}
