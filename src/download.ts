import { lookup } from 'node:dns/promises';
import * as http from 'node:http';
import * as https from 'node:https';
import { BlockList, isIP } from 'node:net';

const maxBytes = 10 * 1024 * 1024;
const maxRedirects = 5;
const blocked = new BlockList();
for (const subnet of [
	'0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8',
	'169.254.0.0/16', '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24',
	'192.31.196.0/24', '192.52.193.0/24', '192.88.99.0/24', '192.168.0.0/16',
	'192.175.48.0/24', '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24',
	'224.0.0.0/4', '240.0.0.0/4',
]) {
	const [address, prefix] = subnet.split('/');
	blocked.addSubnet(address, Number(prefix));
}

const globalIPv6 = new BlockList();
globalIPv6.addSubnet('2000::', 3, 'ipv6');
blocked.addSubnet('2001::', 23, 'ipv6');
blocked.addSubnet('2001:db8::', 32, 'ipv6');
blocked.addSubnet('2002::', 16, 'ipv6');
blocked.addSubnet('3fff::', 20, 'ipv6');

export function isPublicAddress(address: string): boolean {
	if (isIP(address) === 4) {
		return !blocked.check(address);
	}
	return isIP(address) === 6 && globalIPv6.check(address, 'ipv6') && !blocked.check(address, 'ipv6');
}

async function request(url: URL, signal: AbortSignal): Promise<http.IncomingMessage> {
	if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
		throw new Error('Invalid image URL');
	}
	const hostname = url.hostname.replace(/^\[|\]$/g, '');
	const addresses = await lookup(hostname, { all: true });
	signal.throwIfAborted();
	if (!addresses.length || addresses.some(entry => !isPublicAddress(entry.address))) {
		throw new Error('Expected a public address');
	}

	// Connect to a checked address directly. Keep the original name for HTTP and TLS.
	const target = addresses.find(entry => entry.family === 4) ?? addresses[0];
	const client = url.protocol === 'https:' ? https : http;
	return new Promise((resolve, reject) => {
		client.get({
			hostname: target.address,
			port: url.port || undefined,
			path: url.pathname + url.search,
			headers: { host: url.host, accept: 'image/*' },
			servername: isIP(hostname) ? '' : hostname,
			agent: false,
			signal,
		}, resolve).on('error', reject);
	});
}

function imageExtension(data: Buffer): string {
	const header = data.subarray(0, 12).toString('latin1');
	if (header.startsWith('\x89PNG\r\n\x1a\n')) { return '.png'; }
	if (header.startsWith('\xff\xd8\xff')) { return '.jpg'; }
	if (header.startsWith('GIF87a') || header.startsWith('GIF89a')) { return '.gif'; }
	if (header.startsWith('RIFF') && header.slice(8) === 'WEBP') { return '.webp'; }
	if (['ftypavif', 'ftypavis'].includes(header.slice(4))) { return '.avif'; }
	if (header.startsWith('BM') && data.length >= 26 && data.readUInt32LE(2) === data.length) {
		return '.bmp';
	}
	throw new Error('Unsupported image format');
}

export async function readImage(response: http.IncomingMessage) {
	if (response.statusCode !== 200 || Number(response.headers['content-length']) > maxBytes) {
		throw new Error('Invalid image response');
	}
	const chunks: Buffer[] = [];
	let size = 0;
	for await (const chunk of response) {
		size += chunk.length;
		if (size > maxBytes) {
			throw new Error('Image too large');
		}
		chunks.push(chunk);
	}
	const data = Buffer.concat(chunks, size);
	return { data, extension: imageExtension(data) };
}

async function followRedirects(url: URL, signal: AbortSignal) {
	for (let count = 0; count <= maxRedirects; count++) {
		const response = await request(url, signal);
		try {
			const { location } = response.headers;
			if (!location || ![301, 302, 303, 307, 308].includes(response.statusCode ?? 0)) {
				return await readImage(response);
			}
			const next = new URL(location, url);
			if (url.protocol === 'https:' && next.protocol !== 'https:') {
				throw new Error('Insecure redirect');
			}
			url = next;
		} finally {
			response.destroy();
		}
	}
	throw new Error('Too many redirects');
}

export async function downloadImage(source: string) {
	const url = new URL(source);
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 20_000);
	// The request signal alone cannot interrupt a pending DNS lookup.
	const timeout = new Promise<never>((_, reject) => {
		controller.signal.addEventListener('abort', () => reject(controller.signal.reason), { once: true });
	});
	try {
		return await Promise.race([followRedirects(url, controller.signal), timeout]);
	} finally {
		clearTimeout(timer);
	}
}
