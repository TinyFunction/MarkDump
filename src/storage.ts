import * as path from 'node:path';
import * as fs from 'node:fs/promises';
import { createHash } from 'node:crypto';

function relativeInside(root: string, target: string): string {
	const relative = path.relative(root, target);
	if (path.isAbsolute(relative) || relative === '..' || relative.startsWith('..' + path.sep)) {
		throw new Error('Path outside workspace');
	}
	return relative;
}

export async function imageDirectory(workspace: string, document: string, directory: string) {
	const root = await fs.realpath(workspace);
	const file = path.join(root, relativeInside(workspace, document));
	if (await fs.realpath(file) !== file) {
		throw new Error('Expected a regular Markdown path');
	}
	const target = path.resolve(path.dirname(document), directory);
	const relative = relativeInside(workspace, target);
	let current = root;
	// Check each existing parent before creating its children.
	for (const part of relative.split(path.sep).filter(Boolean)) {
		current = path.join(current, part);
		try {
			await fs.mkdir(current);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
				throw error;
			}
		}
		if (!(await fs.lstat(current)).isDirectory() || await fs.realpath(current) !== current) {
			throw new Error('Expected a directory without symbolic links');
		}
	}
	return { directory: current, relative: path.relative(path.dirname(file), current) };
}

type ImageFolder = Awaited<ReturnType<typeof imageDirectory>>;
type ImageTarget = (fileName: string) => Promise<{ folder: ImageFolder; name: string }>;

export function imageWriter(target: ImageTarget, useHash: boolean) {
	let sequence = 1;
	const nextNumber = () => String(sequence++).padStart(2, '0');
	return async (url: string, image: { data: Buffer; extension: string }) => {
		const generated = useHash ? createHash('md5').update(url).digest('hex') : nextNumber();
		const { folder, name } = await target(generated + image.extension);
		// A template can rename a file, but its extension always comes from the image bytes.
		const stem = path.parse(name).name;
		if (!stem || /[\\/\0]/.test(stem) || (process.platform === 'win32' && stem.includes(':'))) {
			throw new Error('Invalid image filename');
		}
		let base = stem;
		for (let attempt = 0; attempt < 1000; attempt++) {
			const filename = base + image.extension;
			const destination = path.join(folder.directory, filename);
			if (await fs.realpath(folder.directory) !== folder.directory) {
				throw new Error('Image directory changed');
			}
			let handle;
			try {
				handle = await fs.open(destination, 'wx', 0o600);
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
					base = !useHash && stem === generated ? nextNumber() : stem + '-' + (attempt + 1);
					continue;
				}
				throw error;
			}
			try {
				await handle.writeFile(image.data);
			} catch (error) {
				await fs.unlink(destination);
				throw error;
			} finally {
				await handle.close();
			}
			return path.join(folder.relative, filename).split(path.sep)
				.map(part => encodeURIComponent(part).replaceAll('(', '%28').replaceAll(')', '%29')).join('/');
		}
		throw new Error('No unused filename available');
	};
}
