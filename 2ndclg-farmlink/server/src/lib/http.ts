import http from 'node:http';

export function httpFetch(path: string, opts: { method?: string; body?: string; headers?: Record<string, string> } = {}): Promise<any> {
  return new Promise((resolve, reject) => {
    const baseUrl = process.env.API_BASE_URL || 'http://localhost:3011';
    const url = new URL(path.startsWith('http') ? path : `${baseUrl}${path}`);

    const req = http.request({
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method: opts.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...opts.headers,
      },
    }, (resp) => {
      let data = '';
      resp.on('data', (chunk) => { data += chunk; });
      resp.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch {
          resolve({ data, status: resp.statusCode });
        }
      });
    });

    req.on('error', reject);
    req.setTimeout(30000, () => { req.destroy(new Error('Request timeout')); });
    if (opts.body) req.write(opts.body);
    req.end();
  });
}
