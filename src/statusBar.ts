/**
 * WebRun - Status Bar Manager
 * Creates and manages the status bar button
 */

import * as vscode from 'vscode';
import { ProjectInfo } from './types';

export class StatusBarManager {
  private statusBarItem: vscode.StatusBarItem;
  private stopStatusBarItem: vscode.StatusBarItem;
  private projectInfoItem: vscode.StatusBarItem;
  private isRunning: boolean = false;

  constructor() {
    // Create main run button (play button)
    this.statusBarItem = vscode.window.createStatusBarItem(
      'webrun.runButton',
      vscode.StatusBarAlignment.Left,
      100
    );
    this.statusBarItem.command = 'webrun.run';
    this.statusBarItem.tooltip = 'WebRun: Start Dev Server';
    this.updateRunButton();

    // Create stop button
    this.stopStatusBarItem = vscode.window.createStatusBarItem(
      'webrun.stopButton',
      vscode.StatusBarAlignment.Left,
      99
    );
    this.stopStatusBarItem.command = 'webrun.stop';
    this.stopStatusBarItem.text = '$(debug-stop)';
    this.stopStatusBarItem.tooltip = 'WebRun: Stop Server';
    this.stopStatusBarItem.backgroundColor = new vscode.ThemeColor(
      'statusBarItem.errorBackground'
    );

    // Create project info display
    this.projectInfoItem = vscode.window.createStatusBarItem(
      'webrun.projectInfo',
      vscode.StatusBarAlignment.Left,
      98
    );
    this.projectInfoItem.command = 'webrun.showProjectInfo';
    this.projectInfoItem.tooltip = 'Click to see project details';
  }

  /**
   * Show the status bar items
   */
  show(): void {
    this.statusBarItem.show();
  }

  /**
   * Hide all status bar items
   */
  hide(): void {
    this.statusBarItem.hide();
    this.stopStatusBarItem.hide();
    this.projectInfoItem.hide();
  }

  /**
   * Update the run button appearance
   */
  private updateRunButton(): void {
    if (this.isRunning) {
      this.statusBarItem.text = '$(sync~spin) WebRun';
      this.statusBarItem.tooltip = 'WebRun: Server Running (Click to restart)';
      this.statusBarItem.command = 'webrun.restart';
    } else {
      this.statusBarItem.text = '$(play) WebRun';
      this.statusBarItem.tooltip = 'WebRun: Start Dev Server';
      this.statusBarItem.command = 'webrun.run';
    }
  }

  /**
   * Set running state
   */
  setRunning(running: boolean): void {
    this.isRunning = running;
    this.updateRunButton();

    if (running) {
      this.stopStatusBarItem.show();
    } else {
      this.stopStatusBarItem.hide();
    }
  }

  /**
   * Update displayed project info
   */
  updateProjectInfo(project: ProjectInfo | null): void {
    if (project && project.type !== 'unknown') {
      this.projectInfoItem.text = `$(package) ${project.displayName}`;
      this.projectInfoItem.tooltip = `Detected: ${project.displayName}\nClick for details`;
      this.projectInfoItem.show();
    } else {
      this.projectInfoItem.hide();
    }
  }

  /**
   * Dispose status bar items
   */
  dispose(): void {
    this.statusBarItem.dispose();
    this.stopStatusBarItem.dispose();
    this.projectInfoItem.dispose();
  }
}
