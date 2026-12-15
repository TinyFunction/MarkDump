import * as vscode from 'vscode';
import * as path from 'node:path';
import { downloadImage } from './download';
import { copyTemplate, resolveTemplate } from './destination';
import { imageDirectory, imageWriter } from './storage';

const maxImages = 100;

export function activate(context: vscode.ExtensionContext) {
	context.subscriptions.push(vscode.commands.registerCommand('markdump.downloadImages', updateImages));
}

async function prepareWriter(document: vscode.TextDocument, workspace: vscode.WorkspaceFolder) {
	const configuration = vscode.workspace.getConfiguration('markdump', document.uri);
	const useHash = configuration.get('image.rename') === 'hash';
	const root = workspace.uri.fsPath;
	const file = document.uri.fsPath;
	const template = copyTemplate(document, workspace);
	if (template !== undefined) {
		return imageWriter(async fileName => {
			const target = resolveTemplate(template, root, file, fileName);
			const folder = await imageDirectory(root, file, path.dirname(target));
			return { folder, name: path.basename(target) };
		}, useHash);
	}

	let directory = configuration.get<string>('download.defaultDir') || 'img';
	if (!configuration.get<boolean>('download.silent')) {
		const input = await vscode.window.showInputBox({
			placeHolder: 'Enter an image directory inside the workspace',
			value: directory,
		});
		if (input === undefined) {
			return;
		}
		directory = input || directory;
	}
	const folder = await imageDirectory(root, file, directory);
	return imageWriter(async name => ({ folder, name }), useHash);
}

async function updateImages() {
	const editor = vscode.window.activeTextEditor;
	if (!editor || !vscode.workspace.isTrusted) {
		return;
	}
	const document = editor.document;
	const folder = vscode.workspace.getWorkspaceFolder(document.uri);
	if (document.languageId !== 'markdown' || document.uri.scheme !== 'file' || !folder) {
		void vscode.window.showErrorMessage('Open a saved Markdown file in a workspace folder.');
		return;
	}

	const version = document.version;
	const changed = () => document.isClosed || document.version !== version;
	const text = document.getText();
	const pattern = /!\[[^\[\]\r\n]*\]\((https?:\/\/[^\s)]+)\)/gi;
	if (text.search(pattern) === -1) {
		return;
	}
	let saveImage;
	try {
		saveImage = await prepareWriter(document, folder);
	} catch {
		void vscode.window.showErrorMessage('Use a writable folder inside the workspace and avoid symbolic links.');
		return;
	}
	if (!saveImage) {
		return;
	}
	const replacements = new Map<string, string>();
	const edits: { range: vscode.Range; link: string }[] = [];
	let skipped = 0;
	for (const match of text.matchAll(pattern)) {
		const url = match[1];
		if (changed()) {
			break;
		}
		if (!replacements.has(url)) {
			if (replacements.size >= maxImages) {
				skipped++;
				continue;
			}
			try {
				const image = await downloadImage(url);
				if (changed()) {
					break;
				}
				replacements.set(url, await saveImage(url, image));
			} catch {
				replacements.set(url, '');
			}
		}

		const link = replacements.get(url);
		if (!link) {
			skipped++;
			continue;
		}
		const end = match.index + match[0].length - 1;
		const range = new vscode.Range(document.positionAt(end - url.length), document.positionAt(end));
		edits.push({ range, link });
	}

	if (changed()) {
		void vscode.window.showWarningMessage('The document changed during download. Review downloaded files and retry.');
		return;
	}
	if (edits.length) {
		const applied = await editor.edit(builder => {
			for (const edit of edits) {
				builder.replace(edit.range, edit.link);
			}
		});
		if (!applied) {
			void vscode.window.showWarningMessage('Could not update image links. Review downloaded files and retry.');
			return;
		}
	}
	if (skipped) {
		void vscode.window.showWarningMessage(`Updated ${edits.length} image links. Skipped ${skipped}.`);
	} else if (edits.length) {
		void vscode.window.showInformationMessage('Images downloaded and Markdown updated successfully!');
	}
}
