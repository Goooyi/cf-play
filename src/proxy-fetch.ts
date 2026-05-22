// Returns a fetch function that routes requests through `proxyUrl` ONLY when
// the target hostname is in `proxiedHosts`. Everything else uses the base
// fetch directly. This avoids the HTTPS_PROXY env-var sledgehammer that
// would also send `bun install`, npm registry, telemetry, etc. through the
// internal corporate proxy.
//
// Bun-specific: uses Bun's `proxy` option on fetch. For Node, swap in
// `dispatcher: new undici.ProxyAgent(proxyUrl)`. For Workers, you don't
// need this file at all — Workers reach private networks via Mesh/Tunnel
// service bindings, not via HTTP proxies.

type FetchFn = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

export function makeHostScopedFetch(opts: {
  proxiedHosts: string[];
  proxyUrl: string;
  baseFetch?: FetchFn;
}): FetchFn {
  const base: FetchFn = opts.baseFetch ?? (fetch as FetchFn);
  const hosts = new Set(opts.proxiedHosts);

  return (input, init) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : (input as Request).url;

    const hostname = new URL(url).hostname;

    if (hosts.has(hostname)) {
      // Bun honors the `proxy` field on its fetch init. TS's RequestInit
      // type (DOM and Workers variants) doesn't include it, so we cast
      // through `unknown` at this single boundary.
      const initWithProxy = {
        ...init,
        proxy: opts.proxyUrl,
      } as unknown as RequestInit;
      return base(input, initWithProxy);
    }
    return base(input, init);
  };
}
