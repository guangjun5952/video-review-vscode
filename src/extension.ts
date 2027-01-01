import * as vscode from 'vscode';
import { VideoReviewEditorProvider } from './videoReviewProvider';

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(VideoReviewEditorProvider.register(context));
  const provider = new VideoReviewEditorProvider(context);
  context.subscriptions.push(
    vscode.commands.registerCommand('videoReview.sounds', () => provider.openSoundLibrary())
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('videoReview.openFile', async () => {
      const picked = await vscode.window.showOpenDialog({
        canSelectMany: false,
        openLabel: '开始审片',
        filters: {
          Videos: ['mp4', 'mov', 'webm', 'm4v', 'mkv', 'ogg'],
        },
      });
      if (picked && picked[0]) {
        await vscode.commands.executeCommand(
          'vscode.openWith',
          picked[0],
          VideoReviewEditorProvider.viewType
        );
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand(
      'videoReview.openWithReview',
      async (uri?: vscode.Uri) => {
        const target = uri ?? vscode.window.activeTextEditor?.document.uri;
        if (target) {
          await vscode.commands.executeCommand(
            'vscode.openWith',
            target,
            VideoReviewEditorProvider.viewType
          );
        } else {
          await vscode.commands.executeCommand('videoReview.openFile');
        }
      }
    )
  );
}

export function deactivate(): void {
  // Nothing to clean up
}
