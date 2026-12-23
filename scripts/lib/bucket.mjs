// A bucket in memory for the browser tests: the part of the S3 API that the slide images use. It
// refuses what is not signed for exactly what arrived.
import { createHash, createHmac } from 'node:crypto';
import { createServer } from 'node:http';

/** Fewer than a presentation has, so that going through the pages is tested too. */
const PAGE = 5;

const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const hmac = (key, text) => createHmac('sha256', key).update(text).digest();

function isSigned({ method, url, headers }, body, secret) {
  const [, scope, names, signature] =
    /Credential=[^/]+\/([^,]+), SignedHeaders=([^,]+), Signature=(\w+)/.exec(
      headers.authorization ?? '',
    ) ?? [];
  if (!signature || headers['x-amz-content-sha256'] !== sha256(body)) return false;
  const [path, query = ''] = url.split('?');
  const signed = names.split(';').map((name) => `${name}:${headers[name]}`);
  const request = [method, path, query, ...signed, '', names, sha256(body)].join('\n');
  const text = ['AWS4-HMAC-SHA256', headers['x-amz-date'], scope, sha256(request)].join('\n');
  return hmac(scope.split('/').reduce(hmac, `AWS4${secret}`), text).toString('hex') === signature;
}

/** Listens on `host`, on any free port, and gives the address of the bucket. */
export async function serveBucket(host, secret) {
  const objects = new Map();

  function answer({ method, url }, body) {
    const { pathname, searchParams } = new URL(url, 'http://bucket');
    const key = pathname.split('/').slice(2).join('/');
    if (method === 'PUT') return [200, void objects.set(key, body)];
    if (method === 'POST') {
      for (const [, erased] of body.toString().matchAll(/<Key>([^<]+)/g)) objects.delete(erased);
      return [200, '<DeleteResult/>'];
    }
    if (key) return objects.has(key) ? [200, objects.get(key)] : [404];
    const after = searchParams.get('start-after') ?? '';
    const found = [...objects.keys()]
      .filter((name) => name.startsWith(searchParams.get('prefix')) && name > after)
      .sort();
    const keys = found.slice(0, PAGE).map((name) => `<Contents><Key>${name}</Key></Contents>`);
    const more = `<IsTruncated>${found.length > PAGE}</IsTruncated>`;
    return [200, `<ListBucketResult>${more}${keys.join('')}</ListBucketResult>`];
  }

  const server = createServer(async (request, response) => {
    const body = Buffer.concat(await Array.fromAsync(request));
    const [status, data] = isSigned(request, body, secret) ? answer(request, body) : [403];
    response.writeHead(status).end(data);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject).listen(0, host, resolve);
  });
  return `http://${host}:${server.address().port}/slides`;
}
