// Firestore over its REST API, for the scripts the operator runs. Against a real project it
// signs in with a service account key; against the emulator it needs no credential at all.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/datastore';
const PAGE = 300;

/** `jose` is a dependency of the Worker, so it is resolved from there. */
export async function loadJose() {
  const worker = createRequire(new URL('../../apps/realtime/package.json', import.meta.url));
  return import(pathToFileURL(worker.resolve('jose')).href);
}

/** The key file named by the environment. Its contents never reach a message. */
export function readServiceAccount(path) {
  if (!path) {
    throw new Error(
      'Set GOOGLE_APPLICATION_CREDENTIALS to the path of a service account key file.',
    );
  }
  let account;
  try {
    account = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    // The parser would quote the file, key and all.
    throw new Error('The service account key file cannot be read as JSON.');
  }
  const { client_email, private_key, project_id } = account ?? {};
  if (![client_email, private_key, project_id].every((value) => typeof value === 'string')) {
    throw new Error('The service account key file lacks client_email, private_key or project_id.');
  }
  return { client_email, private_key, project_id };
}

async function accessToken(account) {
  const { importPKCS8, SignJWT } = await loadJose();
  let assertion;
  try {
    assertion = await new SignJWT({ scope: SCOPE })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
      .setIssuer(account.client_email)
      .setSubject(account.client_email)
      .setAudience(TOKEN_URL)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(await importPKCS8(account.private_key, 'RS256'));
  } catch {
    throw new Error('The private key in the service account file is not usable.');
  }
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!response.ok) throw new Error(`Google refused the service account (${response.status}).`);
  return (await response.json()).access_token;
}

export function encodeValue(value) {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  }
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encodeValue) } };
  return { mapValue: { fields: encodeFields(value) } };
}

export const encodeFields = (data) =>
  Object.fromEntries(Object.entries(data).map(([key, value]) => [key, encodeValue(value)]));

function decodeValue(value) {
  if ('integerValue' in value) return Number(value.integerValue);
  if ('timestampValue' in value) return new Date(value.timestampValue);
  if ('arrayValue' in value) return (value.arrayValue.values ?? []).map(decodeValue);
  if ('mapValue' in value) return decodeFields(value.mapValue.fields ?? {});
  return value.booleanValue ?? value.stringValue ?? value.doubleValue ?? null;
}

export const decodeFields = (fields) =>
  Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, decodeValue(value)]));

/** `emulatorHost` wins; `account` is only read for a real project. */
export async function connect({ project, emulatorHost, account }) {
  const root = `projects/${project}/databases/(default)/documents`;
  const origin = emulatorHost ? `http://${emulatorHost}` : 'https://firestore.googleapis.com';
  const token = emulatorHost ? 'owner' : await accessToken(account);

  async function post(suffix, body) {
    const response = await fetch(`${origin}/v1/${root}${suffix}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (response.ok) return response.json();
    const failure = await response.json().catch(() => null);
    const status = (Array.isArray(failure) ? failure[0] : failure)?.error?.status;
    throw new Error(`The database refused the request (${status ?? response.status}).`);
  }

  const toDoc = ({ name, fields = {}, updateTime }) => ({
    id: name.slice(name.lastIndexOf('/') + 1),
    path: name.slice(root.length + 1),
    data: decodeFields(fields),
    fields,
    updateTime,
  });

  const run = async (structuredQuery) =>
    (await post(':runQuery', { structuredQuery })).flatMap(({ document }) =>
      document ? [toDoc(document)] : [],
    );

  return {
    project,

    async get(path) {
      const [result] = await post(':batchGet', { documents: [`${root}/${path}`] });
      return result.found ? toDoc(result.found) : null;
    },

    /** Equality on one field, optionally ordered. */
    query(collection, { field, value, orderBy, limit = 10_000 } = {}) {
      return run({
        from: [{ collectionId: collection }],
        ...(field && {
          where: {
            fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: encodeValue(value) },
          },
        }),
        ...(orderBy && { orderBy: [{ field: { fieldPath: orderBy }, direction: 'ASCENDING' }] }),
        limit,
      });
    },

    /** Every document of the collections of that name, at any depth, a page at a time. */
    async all(collection) {
      const documents = [];
      for (let after = null; ;) {
        const page = await run({
          from: [{ collectionId: collection, allDescendants: true }],
          orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }],
          ...(after && { startAt: { values: [{ referenceValue: after }], before: false } }),
          limit: PAGE,
        });
        documents.push(...page);
        if (page.length < PAGE) return documents;
        after = `${root}/${page.at(-1).path}`;
      }
    },

    /** Creates a document; false when there is one already. */
    async create(path, data) {
      try {
        await post(':commit', {
          writes: [
            {
              update: { name: `${root}/${path}`, fields: encodeFields(data) },
              currentDocument: { exists: false },
            },
          ],
        });
        return true;
      } catch (error) {
        if (await this.get(path)) return false;
        throw error;
      }
    },

    /**
     * Changes the named fields only. With `updateTime`, only if nobody else has written the
     * document since it was read.
     */
    async update(path, data, { updateTime } = {}) {
      await post(':commit', {
        writes: [
          {
            update: { name: `${root}/${path}`, fields: encodeFields(data) },
            updateMask: { fieldPaths: Object.keys(data) },
            ...(updateTime && { currentDocument: { updateTime } }),
          },
        ],
      });
    },

    async delete(path) {
      await post(':commit', { writes: [{ delete: `${root}/${path}` }] });
    },
  };
}
