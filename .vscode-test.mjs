import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runTests } from '@vscode/test-electron';

const workspace = await mkdtemp(join(tmpdir(), 'markdump-'));
try {
	await runTests({
		vscodeExecutablePath: process.env.VSCODE_EXECUTABLE_PATH,
		extensionDevelopmentPath: resolve('.'),
		extensionTestsPath: resolve('out/test/extension.test.js'),
		launchArgs: [workspace, '--disable-extensions'],
	});
} finally {
	await rm(workspace, { recursive: true, force: true });
}
