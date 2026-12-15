import * as path from 'node:path';
import * as vscode from 'vscode';

export function copyTemplate(document: vscode.TextDocument, workspace: vscode.WorkspaceFolder) {
	const settings = vscode.workspace.getConfiguration('markdown', document);
	const destinations = settings.get<Record<string, string>>('copyFiles.destination') ?? {};
	for (const [glob, template] of Object.entries(destinations)) {
		if (!glob || typeof template !== 'string') {
			continue;
		}
		let pattern: vscode.GlobPattern = glob;
		if (glob.startsWith('/')) {
			pattern = new vscode.RelativePattern(workspace, glob.slice(1));
		} else if (!glob.startsWith('**')) {
			pattern = '**/' + glob;
		}
		if (vscode.languages.match({ pattern }, document) > 0) {
			return template;
		}
	}
}

export function resolveTemplate(template: string, workspace: string, document: string, fileName: string) {
	const file = path.parse(document);
	const now = new Date();
	const values = new Map([
		['documentDirName', file.dir],
		['documentRelativeDirName', path.relative(workspace, file.dir)],
		['documentFileName', file.base],
		['documentBaseName', file.name],
		['documentExtName', file.ext.slice(1)],
		['documentFilePath', document],
		['documentRelativeFilePath', path.relative(workspace, document)],
		['documentWorkspaceFolder', workspace],
		['fileName', fileName],
		['fileExtName', path.extname(fileName).slice(1)],
		['unixTime', String(now.getTime())],
		['isoTime', now.toISOString()],
	]);

	let target = template.trim() || '${fileName}';
	if (target.startsWith('/')) {
		target = '${documentWorkspaceFolder}' + target;
	}
	if (target.endsWith('/')) {
		target += '${fileName}';
	}

	// A variable may carry a /pattern/replacement/ transform with escaped slashes.
	const variable = /\\\$|\$\{(\w+)(?:\/((?:\\\/|[^}/])+)\/((?:\\\/|[^}/])*)\/)?\}/g;
	const expanded = target.replace(variable, (token, key, pattern, replacement) => {
		if (!key) {
			return '$';
		}
		const value = values.get(key)?.split(path.sep).join('/');
		if (value === undefined) {
			return token;
		}
		if (pattern && replacement) {
			try {
				const expression = new RegExp(pattern.replaceAll('\\/', '/'));
				return value.replace(expression, replacement.replaceAll('\\/', '/'));
			} catch {
				// VS Code keeps the original variable value for malformed transforms.
				return value;
			}
		}
		return value;
	});

	const leaf = expanded.slice(expanded.lastIndexOf('/') + 1);
	if (expanded.includes('\\') || !leaf || leaf === '.' || leaf === '..') {
		throw new Error('Invalid image destination');
	}
	return path.resolve(file.dir, expanded);
}
