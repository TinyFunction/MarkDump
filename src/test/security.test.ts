import * as assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import { Readable } from 'node:stream';
import http = require('node:http');
import dns = require('node:dns/promises');
import { downloadImage, isPublicAddress, readImage } from '../download';
import { imageDirectory, imageWriter } from '../storage';

test('only public addresses can be used for downloads', async () => {
	for (const address of ['127.0.0.1', '10.0.0.1', '169.254.1.2', '100.64.0.1',
		'192.168.0.1', '172.16.0.1', '::1', '::ffff:127.0.0.1', 'fd00::1', 'fe80::1', '2002::1']) {
		assert.equal(isPublicAddress(address), false, address);
	}
	assert.ok(isPublicAddress('1.1.1.1'));
	assert.ok(isPublicAddress('2606:4700:4700::1111'));
	await assert.rejects(downloadImage('https://'), TypeError);
	await assert.rejects(downloadImage('http://127.0.0.1/image'), /public address/);
	await assert.rejects(downloadImage('file:///image'), /Invalid image URL/);
	await assert.rejects(downloadImage('https://user@example.org/image'), /Invalid image URL/);
});

function response(chunks: Buffer[], headers = {}, statusCode = 200) {
	return Object.assign(Readable.from(chunks), { headers, statusCode }) as http.IncomingMessage;
}

test('requests use the checked address and revalidate each redirect', async context => {
	const lookup = context.mock.method(dns, 'lookup', async (host: string) =>
		[{ address: host === 'images.example' ? '1.1.1.1' : '192.168.1.1', family: 4 }]);
	const get = context.mock.method(http, 'get', (options: http.RequestOptions, callback: (res: http.IncomingMessage) => void) => {
		assert.equal(options.hostname, '1.1.1.1');
		assert.deepEqual(options.headers, { host: 'images.example', accept: 'image/*' });
		const redirect = response([], { location: 'http://other.example/image' }, 302);
		callback(redirect);
		return redirect;
	});
	await assert.rejects(downloadImage('http://images.example/image'), /public address/);
	assert.equal(lookup.mock.callCount(), 2);
	assert.equal(get.mock.callCount(), 1);
});

test('file type comes from image bytes and downloads are bounded with or without length headers', async () => {
	const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
	assert.deepEqual(await readImage(response([png])), { data: png, extension: '.png' });
	await assert.rejects(readImage(response([Buffer.from('<html>')], { 'content-type': 'image/png' })));
	await assert.rejects(readImage(response([png], { 'content-length': '11000000' })));
	await assert.rejects(readImage(response([png, Buffer.alloc(10 * 1024 * 1024)])), /too large/);
});

test('destination stays in the workspace and existing files survive concurrent writes', async context => {
	const root = await fs.mkdtemp(path.join(tmpdir(), 'markdump-files-'));
	context.after(() => fs.rm(root, { recursive: true, force: true }));
	const workspace = path.join(root, 'workspace');
	const doc = path.join(workspace, 'test.md');
	await fs.mkdir(workspace);
	await fs.writeFile(doc, '');
	await fs.symlink(root, path.join(workspace, 'alias'), 'junction');
	await assert.rejects(imageDirectory(workspace, doc, '../outside'));
	await assert.rejects(imageDirectory(workspace, doc, root));
	await assert.rejects(imageDirectory(workspace, doc, 'alias/outside'));
	await assert.rejects(fs.stat(path.join(root, 'outside')), { code: 'ENOENT' });

	const folder = await imageDirectory(workspace, doc, 'my (images)');
	const existing = path.join(folder.directory, '01.png');
	await fs.writeFile(existing, 'original');
	await fs.symlink(existing, path.join(folder.directory, '02.png'));
	const image = { data: Buffer.from('new'), extension: '.png' };
	const target = async (name: string) => ({ folder, name });
	const names = await Promise.all([imageWriter(target, false)('a', image), imageWriter(target, false)('b', image)]);
	assert.deepEqual(names.sort(), ['my%20%28images%29/03.png', 'my%20%28images%29/04.png']);
	assert.equal(await fs.readFile(existing, 'utf8'), 'original');
	assert.match(await imageWriter(target, true)('c', image), /\/[a-f0-9]{32}\.png$/);
});
