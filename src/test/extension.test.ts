import * as assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as vscode from 'vscode';
import download = require('../download');
import { copyTemplate, resolveTemplate } from '../destination';

export async function run() {
	const workspace = vscode.workspace.workspaceFolders![0];
	const config = vscode.workspace.getConfiguration('markdump', workspace.uri);
	const markdown = vscode.workspace.getConfiguration('markdown', workspace.uri);
	const setRules = (rules: Record<string, string>) =>
		markdown.update('copyFiles.destination', rules, vscode.ConfigurationTarget.Workspace);
	await setRules({ '/other/*.md': 'not-used/' });
	await config.update('download.silent', true, vscode.ConfigurationTarget.Workspace);
	const folder = await fs.mkdtemp(path.join(workspace.uri.fsPath, 'docs-'));
	const file = path.join(folder, 'example.md');
	const url = 'https://example.org/photo.png?size=2';
	const text = url + '\n![a](' + url + ')\n![b](' + url + ')';
	await fs.writeFile(file, text);
	const document = await vscode.workspace.openTextDocument(file);
	const editor = await vscode.window.showTextDocument(document);
	const original = download.downloadImage;
	const data = Buffer.from('fixture');
	try {
		let downloads = 0;
		download.downloadImage = async () => {
			downloads++;
			return { data, extension: '.png' };
		};
		await vscode.commands.executeCommand('markdump.downloadImages');
		assert.equal(downloads, 1);
		assert.equal(document.getText(), url + '\n![a](img/01.png)\n![b](img/01.png)');
		assert.deepEqual(await fs.readFile(path.join(folder, 'img', '01.png')), data);
		assert.equal(await fs.readFile(file, 'utf8'), text);
		await vscode.commands.executeCommand('undo');
		assert.equal(document.getText(), text);

		await setRules({
			'/example.md': 'root-only/',
			'/docs-*/**/*.{md,markdown}': '/assets/${documentBaseName}/',
			'*.md': 'other/',
		});
		assert.equal(copyTemplate(document, workspace), '/assets/${documentBaseName}/');
		await config.update('download.silent', false, vscode.ConfigurationTarget.Workspace);
		await vscode.commands.executeCommand('markdump.downloadImages');
		const link = '../assets/example/01.png';
		assert.equal(document.getText(), url + '\n![a](' + link + ')\n![b](' + link + ')');
		assert.deepEqual(await fs.readFile(path.join(folder, link)), data);
		await vscode.commands.executeCommand('undo');

		await setRules({ '*.md': './images/${documentBaseName}-thumb.${fileExtName}' });
		await fs.mkdir(path.join(folder, 'images'));
		const thumbnail = path.join(folder, 'images', 'example-thumb.png');
		await fs.writeFile(thumbnail, 'existing');
		await vscode.commands.executeCommand('markdump.downloadImages');
		assert.ok(document.getText().includes('![a](images/example-thumb-1.png)'));
		assert.equal(await fs.readFile(thumbnail, 'utf8'), 'existing');
		await vscode.commands.executeCommand('undo');

		await config.update('image.rename', 'hash', vscode.ConfigurationTarget.Workspace);
		await setRules({ '**/*.md': './images/${fileExtName}/${fileName}' });
		await vscode.commands.executeCommand('markdump.downloadImages');
		assert.match(document.getText(), /images\/png\/[a-f0-9]{32}\.png/);
		await vscode.commands.executeCommand('undo');
		await config.update('image.rename', 'sequence', vscode.ConfigurationTarget.Workspace);

		await setRules({ '**/*.md': './images/preview.html' });
		await vscode.commands.executeCommand('markdump.downloadImages');
		assert.ok(document.getText().includes('![a](images/preview.png)'));
		await vscode.commands.executeCommand('undo');

		const resolve = (template: string) => resolveTemplate(template, workspace.uri.fsPath, file, '01.png');
		assert.equal(resolve(''), path.join(folder, '01.png'));
		assert.equal(resolve('${documentWorkspaceFolder}/${documentRelativeDirName}/${fileName}'), path.join(folder, '01.png'));
		assert.equal(resolve('${documentDirName}/${documentBaseName/(.+)/$1-images/}/${fileName}'),
			path.join(folder, 'example-images', '01.png'));
		assert.match(resolve('${unixTime}.${fileExtName}'), /\d{13}\.png$/);

		await setRules({ '**/*.md': '/../../invalid-${documentBaseName}/' });
		await vscode.commands.executeCommand('markdump.downloadImages');
		assert.equal(document.getText(), text);
		await setRules({});
		await config.update('download.silent', true, vscode.ConfigurationTarget.Workspace);
		console.log('Markdown copy destination mapping, templates, conflicts and workspace checks passed');

		download.downloadImage = async () => {
			await editor.edit(edit => edit.insert(new vscode.Position(0, 0), 'edited '));
			return { data, extension: '.png' };
		};
		await vscode.commands.executeCommand('markdump.downloadImages');
		assert.equal(document.getText(), 'edited ' + text);
		assert.deepEqual(await fs.readdir(path.join(folder, 'img')), ['01.png']);
		console.log('MarkDump command, image references, undo and concurrent editing passed');
	} finally {
		download.downloadImage = original;
	}
}
