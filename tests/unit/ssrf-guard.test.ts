import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { gzipSync } from 'node:zlib';

const dnsLookup = vi.hoisted(() => vi.fn());
vi.mock('node:dns/promises', () => ({ lookup: dnsLookup }));

import {
  assertPublicUrl,
  followRedirects,
  isPrivateAddress,
  isPrivateHost,
  nodeTransport,
  safeFetch,
  safeLookup,
  type Transport,
} from '../../convex/ssrf_guard';

beforeEach(() => {
  dnsLookup.mockReset();
});

describe('isPrivateHost', () => {
  it.each([
    // IPv4 ranges
    '0.0.0.0', '10.1.2.3', '100.64.0.1', '100.127.255.254', '127.0.0.1', '127.255.255.255',
    '169.254.169.254', '172.16.0.1', '172.31.255.255', '192.0.0.8', '192.0.2.1', '192.168.1.1',
    '198.18.0.1', '198.19.255.255', '198.51.100.7', '203.0.113.9', '224.0.0.1', '239.255.255.250',
    '240.0.0.1', '255.255.255.255',
    // IPv6 literals as URL.hostname returns them (with brackets)
    '[::]', '[::1]', '[fc00::1]', '[fd00::1]', '[fdff:ffff::1]', '[fe80::1]', '[febf::1]',
    '[fec0::1]', '[ff02::1]', '[::ffff:7f00:1]', '[::ffff:a9fe:a9fe]', '[::7f00:1]',
    '[::ffff:0:7f00:1]', '[64:ff9b::7f00:1]', '[64:ff9b:1::1]', '[2002:7f00:1::]', '[2001:db8::1]',
    '[2001::1]', '[100::1]',
    // Bare IPv6, dotted IPv4 tails and zone IDs
    '::1', '::ffff:127.0.0.1', '0:0:0:0:0:ffff:10.0.0.1', 'fe80::1%eth0',
    // Names
    'localhost', 'LOCALHOST', 'localhost.', 'api.localhost', 'printer.local', 'metadata.google.internal',
    'router.home.arpa', 'nas.lan', 'intranet', 'example.com.local.', '',
  ])('blocks %s', (host) => {
    expect(isPrivateHost(host)).toBe(true);
  });

  it.each([
    'example.com', 'www.example.com.', 'github.com', '8.8.8.8', '1.1.1.1', '100.63.255.255',
    '100.128.0.1', '172.15.0.1', '172.32.0.1', '169.253.0.1', '198.17.255.255', '223.255.255.255',
    '[2606:4700:4700::1111]', '[2a00:1450:4007:80b::200e]', '[::ffff:808:808]', '[64:ff9b::808:808]',
    '[2002:808:808::]',
  ])('allows %s', (host) => {
    expect(isPrivateHost(host)).toBe(false);
  });

  it('URL parsing normalises numeric IPv4 forms before the check', () => {
    for (const raw of ['http://2130706433/', 'http://0x7f.1/', 'http://0177.0.0.1/', 'http://127.1/']) {
      expect(isPrivateHost(new URL(raw).hostname)).toBe(true);
    }
  });
});

describe('isPrivateAddress', () => {
  it('treats anything that is not an IP address as blocked', () => {
    expect(isPrivateAddress('example.com')).toBe(true);
    expect(isPrivateAddress('1.2.3')).toBe(true);
  });
});

describe('assertPublicUrl', () => {
  it.each([
    ['ftp://example.com/', /scheme/],
    ['file:///etc/passwd', /scheme/],
    ['javascript:alert(1)', /scheme/],
    ['http://example.com:8080/', /port/],
    ['https://example.com:22/', /port/],
    ['https://user:pass@example.com/', /credentials/],
    ['http://[::ffff:127.0.0.1]/', /private/],
    ['http://localhost./', /private/],
    ['not a url', /invalid/],
  ])('rejects %s', (url, reason) => {
    expect(() => assertPublicUrl(url)).toThrow(reason);
  });

  it.each(['https://example.com/', 'http://example.com:80/x', 'https://example.com:443/'])('accepts %s', (url) => {
    expect(assertPublicUrl(url).href).toBeTruthy();
  });
});

describe('followRedirects', () => {
  const redirect = (location: string, status = 302) =>
    new Response(null, { status, headers: { location } });

  it('checks the first hop before sending anything', async () => {
    const transport = vi.fn<Transport>();
    await expect(followRedirects('http://169.254.169.254/latest/meta-data', {}, transport)).rejects.toThrow(/Blocked/);
    await expect(followRedirects('http://[fd00::1]/', {}, transport)).rejects.toThrow(/Blocked/);
    await expect(followRedirects('http://example.com:6379/', {}, transport)).rejects.toThrow(/Blocked/);
    expect(transport).not.toHaveBeenCalled();
  });

  it('checks every redirect hop', async () => {
    const transport = vi.fn<Transport>()
      .mockResolvedValueOnce(redirect('https://example.org/next'))
      .mockResolvedValueOnce(redirect('http://[::1]/admin'));
    await expect(followRedirects('https://example.com/', {}, transport)).rejects.toThrow(/private host/);
    expect(transport).toHaveBeenCalledTimes(2);
  });

  it('refuses redirects to other schemes and ports', async () => {
    for (const location of ['file:///etc/passwd', 'gopher://example.com/', 'http://example.com:2375/']) {
      const transport = vi.fn<Transport>().mockResolvedValueOnce(redirect(location, 301));
      await expect(followRedirects('https://example.com/', {}, transport)).rejects.toThrow(/Blocked/);
      expect(transport).toHaveBeenCalledTimes(1);
    }
  });

  it('follows public redirects relative to the current hop and returns the final response', async () => {
    const transport = vi.fn<Transport>()
      .mockResolvedValueOnce(redirect('/moved', 308))
      .mockResolvedValueOnce(new Response('ok', { status: 200 }));
    const response = await followRedirects('https://example.com/start', { method: 'HEAD' }, transport);
    expect(await response.text()).toBe('ok');
    expect(transport.mock.calls.map(([url, opts]) => [url.href, opts.method])).toEqual([
      ['https://example.com/start', 'HEAD'],
      ['https://example.com/moved', 'HEAD'],
    ]);
  });

  it('stops after five redirects', async () => {
    const transport = vi.fn<Transport>().mockImplementation(async () => redirect('https://example.com/loop'));
    await expect(followRedirects('https://example.com/', {}, transport)).rejects.toThrow(/too many redirects/);
    expect(transport).toHaveBeenCalledTimes(6);
  });

  it('only allows GET and HEAD', async () => {
    const transport = vi.fn<Transport>();
    await expect(followRedirects('https://example.com/', { method: 'POST' }, transport)).rejects.toThrow(/GET and HEAD/);
    expect(transport).not.toHaveBeenCalled();
  });
});

describe('safeLookup', () => {
  const run = (hostname: string, options: { all?: boolean } | undefined) =>
    new Promise<{ err: Error & { code?: string } | null; address: unknown; family?: number }>((resolve) => {
      safeLookup(hostname, options, (err, address, family) => resolve({ err, address, family }));
    });

  it('fails when any resolved address is private (DNS rebinding and mixed answers)', async () => {
    dnsLookup.mockResolvedValueOnce([{ address: '10.0.0.5', family: 4 }]);
    expect((await run('rebind.example', undefined)).err?.message).toMatch(/private address/);

    dnsLookup.mockResolvedValueOnce([
      { address: '93.184.216.34', family: 4 },
      { address: '::ffff:169.254.169.254', family: 6 },
    ]);
    expect((await run('mixed.example', { all: true })).err?.message).toMatch(/private address/);
  });

  it('returns only the checked addresses, in both callback shapes', async () => {
    const addresses = [
      { address: '93.184.216.34', family: 4 },
      { address: '2606:2800:220:1:248:1893:25c8:1946', family: 6 },
    ];
    dnsLookup.mockResolvedValue(addresses);
    expect(await run('example.com', { all: true })).toEqual({ err: null, address: addresses, family: undefined });
    expect(await run('example.com', undefined)).toEqual({ err: null, address: '93.184.216.34', family: 4 });
    expect(dnsLookup).toHaveBeenCalledWith('example.com', { all: true, verbatim: true });
  });

  it('passes DNS failures through', async () => {
    dnsLookup.mockRejectedValueOnce(Object.assign(new Error('nope'), { code: 'ENOTFOUND' }));
    expect((await run('missing.example', undefined)).err?.code).toBe('ENOTFOUND');
  });
});

describe('safeFetch (real transport)', () => {
  it('never connects when the name resolves to a private address', async () => {
    let hits = 0;
    const server = createServer((_req, res) => {
      hits++;
      res.end('internal secret');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    try {
      // A public-looking name that resolves to the listening loopback server:
      // the transport's lookup must refuse it before connecting.
      dnsLookup.mockResolvedValue([{ address: '127.0.0.1', family: 4 }]);
      await expect(nodeTransport(new URL(`http://rebind.example:${port}/`), {
        method: 'GET', headers: new Headers(), timeout: 2000,
      })).rejects.toThrow(/private address/);
      expect(dnsLookup).toHaveBeenCalledWith('rebind.example', { all: true, verbatim: true });
      await expect(safeFetch('http://rebind.example/')).rejects.toThrow(/private address/);
      await expect(safeFetch(`http://127.0.0.1:${port}/`)).rejects.toThrow(/Blocked/);
      expect(hits).toBe(0);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});

describe('nodeTransport', () => {
  it('returns a fetch-style Response with decoded bodies, headers and the request URL', async () => {
    const server = createServer((req, res) => {
      if (req.url === '/gzip') {
        res.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip', 'x-icon-fallback': 'true' });
        res.end(gzipSync('<title>Hello</title>'));
      } else if (req.url === '/echo') {
        res.end(String(req.headers['accept-encoding']));
      } else if (req.url === '/empty') {
        res.writeHead(204);
        res.end();
      } else {
        res.writeHead(200, { 'content-type': 'image/png', 'content-length': '4' });
        res.end(req.method === 'HEAD' ? undefined : 'abcd');
      }
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${port}`;
    const opts = (method: string) => ({ method, headers: new Headers({ 'user-agent': 'test' }), timeout: 2000 });
    try {
      const gz = await nodeTransport(new URL(`${base}/gzip`), opts('GET'));
      expect(gz.status).toBe(200);
      expect(gz.url).toBe(`${base}/gzip`);
      expect(gz.headers.get('x-icon-fallback')).toBe('true');
      expect(await gz.text()).toBe('<title>Hello</title>');

      const head = await nodeTransport(new URL(`${base}/img`), opts('HEAD'));
      expect(head.headers.get('content-length')).toBe('4');
      expect(head.body).toBeNull();

      const ranged = await nodeTransport(new URL(`${base}/echo`), {
        ...opts('GET'), headers: new Headers({ Range: 'bytes=0-4095' }),
      });
      expect(await ranged.text()).toBe('identity');
      expect(await (await nodeTransport(new URL(`${base}/echo`), opts('GET'))).text()).toBe('gzip, deflate, br');

      const empty = await nodeTransport(new URL(`${base}/empty`), opts('GET'));
      expect(empty.status).toBe(204);

      const partial = await nodeTransport(new URL(`${base}/img`), opts('GET'));
      const reader = partial.body!.getReader();
      expect((await reader.read()).value?.length).toBeGreaterThan(0);
      await reader.cancel();
    } finally {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });
});

it('rejects the body reader promptly when a compressed response is cut off mid-body', async () => {
  const body = gzipSync('<html>' + 'x'.repeat(200_000) + '</html>');
  const server = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' });
    res.write(body.subarray(0, 64));
    setTimeout(() => res.socket?.destroy(), 20);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    const response = await nodeTransport(new URL(`http://127.0.0.1:${port}/`), {
      method: 'GET', headers: new Headers(), timeout: 2000,
    });
    const started = Date.now();
    await expect(response.text()).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(1000);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

describe('response bounds (#47)', () => {
  it('times out a body that stalls after the headers arrive', async () => {
    const server = createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.write('<html>');
      // ...and never finish.
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    try {
      const response = await nodeTransport(new URL(`http://127.0.0.1:${port}/`), { method: 'GET', headers: new Headers(), timeout: 300 });
      const started = Date.now();
      await expect(response.text()).rejects.toThrow();
      expect(Date.now() - started).toBeLessThan(2000);
    } finally {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('refuses a body larger than maxBytes', async () => {
    const server = createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('x'.repeat(200_000));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    try {
      const response = await nodeTransport(new URL(`http://127.0.0.1:${port}/`), { method: 'GET', headers: new Headers(), timeout: 2000, maxBytes: 64 * 1024 });
      await expect(response.text()).rejects.toThrow();
      const small = await nodeTransport(new URL(`http://127.0.0.1:${port}/`), { method: 'GET', headers: new Headers(), timeout: 2000, maxBytes: 300_000 });
      expect((await small.text()).length).toBe(200_000);
    } finally {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
