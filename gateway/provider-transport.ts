import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { Agent, ProxyAgent, type Dispatcher } from 'undici';
import { transportModes, type ProviderTransport, type TransportMode } from '../shared/provider-directory.ts';
import { downloadMedia, providerOrigin, publicAddresses, type Fetcher } from './network.ts';

const execute = promisify(execFile);

export function normalizeProviderTransport(input: Record<string, unknown>, previous: ProviderTransport): ProviderTransport {
  const mode = input.transportMode === undefined ? previous.transportMode : input.transportMode;
  if (typeof mode !== 'string' || !transportModes.includes(mode as TransportMode)) throw new Error('Invalid network mode');
  if (mode !== 'proxy') return { transportMode: mode as TransportMode, proxyUrl: '' };
  const value = input.proxyUrl === undefined ? previous.proxyUrl : input.proxyUrl;
  const url = typeof value === 'string' && value.length <= 2000 ? URL.parse(value.trim()) : null;
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Enter an HTTP or HTTPS proxy address without credentials or a path');
  }
  return { transportMode: 'proxy', proxyUrl: url.origin };
}

async function systemProxy(url: URL) {
  const bypass = process.env.no_proxy ?? process.env.NO_PROXY ?? '';
  const hostname = url.hostname.toLowerCase();
  if (bypass.split(/[\s,]+/).some(entry => {
    if (entry === '*') return true;
    const [, domain, port] = /^(.+?):(\d+)$/.exec(entry) ?? [null, entry, ''];
    const host = domain.toLowerCase().replace(/^\*?\./, '');
    return host && (!port || port === (url.port || '443')) && (hostname === host || hostname.endsWith('.' + host));
  })) return '';
  const environment = process.env.https_proxy || process.env.HTTPS_PROXY || process.env.http_proxy || process.env.HTTP_PROXY
    || process.env.all_proxy || process.env.ALL_PROXY;
  if (environment) return environment;
  if (process.platform !== 'win32') return '';

  try {
    const { stdout } = await execute('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', [
      '$ErrorActionPreference = "Stop"',
      '$target = [uri]$env:OPENMOTION_PROXY_TARGET',
      '$proxy = [System.Net.WebRequest]::GetSystemWebProxy().GetProxy($target)',
      'if ($proxy -and $proxy -ne $target) { $proxy.AbsoluteUri }',
    ].join('; ')], {
      env: { ...process.env, OPENMOTION_PROXY_TARGET: url.origin },
      windowsHide: true, timeout: 5000, maxBuffer: 4096,
    });
    return stdout.trim();
  } catch {
    throw new Error('Could not resolve Windows system proxy settings');
  }
}

/** Keep routing local to one provider operation, including its polling and output downloads. */
export async function withProviderTransport<T>(
  transport: ProviderTransport | undefined,
  trustedOrigin: string | undefined,
  run: (fetcher: Fetcher, download: typeof downloadMedia) => Promise<T>,
  defaultFetch: Fetcher,
  testFetch?: Fetcher,
) {
  if (!transport || testFetch) return run(testFetch ?? defaultFetch, downloadMedia);
  const destinations = new Map<string, Promise<{ uri: string; dispatcher: Dispatcher }>>();
  const dispatchers: Dispatcher[] = [];
  const direct = new Agent({ connect: { lookup(hostname, options, done) {
    void publicAddresses(hostname).then(addresses => {
      if (options.all) done(null, addresses);
      else done(null, addresses[0].address, addresses[0].family);
    }, error => done(error, '', 0));
  } } });
  dispatchers.push(direct);

  async function destination(url: URL, useProxyDns: boolean) {
    const proxy = transport!.transportMode === 'system' ? await systemProxy(url) : transport!.proxyUrl;
    if (!proxy) return { uri: url.origin, dispatcher: direct };
    const proxyUrl = URL.parse(proxy.includes('://') ? proxy : 'http://' + proxy);
    if (!proxyUrl || !['http:', 'https:'].includes(proxyUrl.protocol)) throw new Error('System proxy must use an HTTP or HTTPS address');
    // For configurable API endpoints and provider-returned URLs, tunnel to the
    // validated address while retaining the original Host and TLS server name.
    const pinned = useProxyDns ? undefined : (await publicAddresses(url.hostname))[0];
    const uri = pinned ? `https://${pinned.family === 6 ? '[' + pinned.address + ']' : pinned.address}` : url.origin;
    const dispatcher = new ProxyAgent({ uri: proxyUrl.href, ...(pinned ? { requestTls: { servername: url.hostname } } : {}) });
    dispatchers.push(dispatcher);
    return { uri, dispatcher };
  }

  async function request(raw: string | URL | Request, init: RequestInit = {}, api = false) {
    const url = new URL(raw instanceof Request ? raw.url : String(raw));
    providerOrigin(url.origin);
    const useProxyDns = api && url.origin === trustedOrigin;
    const cacheKey = (useProxyDns ? 'api:' : 'public:') + url.origin;
    let route = destinations.get(cacheKey);
    if (!route) {
      route = destination(url, useProxyDns);
      destinations.set(cacheKey, route);
    }
    const { uri, dispatcher } = await route;
    const headers = new Headers(init.headers);
    if (uri !== url.origin) headers.set('host', url.host);
    const options = { ...init, headers, dispatcher, redirect: init.redirect === 'manual' ? 'manual' as const : 'error' as const };
    try {
      return await fetch(uri + url.pathname + url.search, options);
    } catch (error) {
      if (init.signal?.aborted) throw init.signal.reason;
      const code = (error as { cause?: { code?: string } }).cause?.code;
      const detail = code && /^[A-Z0-9_]+$/.test(code) ? ` (${code})` : '';
      throw new Error(`Provider request failed via ${dispatcher === direct ? 'direct connection' : 'proxy'}${detail}`);
    }
  }
  try {
    return await run((raw, init) => request(raw, init, true),
      (raw, signal) => downloadMedia(raw, signal, 0, request));
  } finally {
    await Promise.allSettled(dispatchers.map(dispatcher => dispatcher.destroy()));
  }
}
