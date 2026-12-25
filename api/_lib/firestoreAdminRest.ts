import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

interface ServiceAccountCreds {
  clientEmail: string;
  privateKey: string;
  projectId?: string;
}

interface FirestoreConfig {
  projectId: string;
  databaseId: string;
}

let cachedCreds: ServiceAccountCreds | null | undefined;
let cachedToken: { token: string; expiresAtMs: number } | null = null;
let cachedConfig: FirestoreConfig | null = null;

function getFirestoreConfig(): FirestoreConfig | null {
  if (cachedConfig) return cachedConfig;
  let projectId = (process.env.FIREBASE_PROJECT_ID || process.env.GCP_PROJECT_ID || '').trim();
  let databaseId = (process.env.FIRESTORE_DATABASE_ID || '').trim();
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
        projectId?: string;
        firestoreDatabaseId?: string;
      };
      if (!projectId && parsed.projectId) projectId = parsed.projectId.trim();
      if (!databaseId && parsed.firestoreDatabaseId) {
        databaseId = parsed.firestoreDatabaseId.trim();
      }
    }
  } catch {
    // ignore
  }
  if (!projectId) return null;
  cachedConfig = {
    projectId,
    databaseId: databaseId || '(default)',
  };
  return cachedConfig;
}

function getServiceAccountCreds(): ServiceAccountCreds | null {
  if (cachedCreds !== undefined) return cachedCreds;
  const rawJson = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (rawJson) {
    try {
      const decoded = rawJson.startsWith('{')
        ? rawJson
        : Buffer.from(rawJson, 'base64').toString('utf8');
      const parsed = JSON.parse(decoded) as {
        client_email?: string;
        private_key?: string;
        project_id?: string;
      };
      if (parsed.client_email && parsed.private_key) {
        cachedCreds = {
          clientEmail: parsed.client_email.trim(),
          privateKey: parsed.private_key.replace(/\\n/g, '\n'),
          projectId: parsed.project_id?.trim(),
        };
        return cachedCreds;
      }
    } catch {
      // fall through
    }
  }

  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const privateKeyRaw = (process.env.FIREBASE_PRIVATE_KEY || '').trim();
  if (clientEmail && privateKeyRaw) {
    cachedCreds = {
      clientEmail,
      privateKey: privateKeyRaw.replace(/\\n/g, '\n'),
    };
    return cachedCreds;
  }

  cachedCreds = null;
  return null;
}

export function hasFirestoreAdminCredentials(): boolean {
  return Boolean(getServiceAccountCreds() && getFirestoreConfig());
}

function base64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function getAdminAccessToken(): Promise<string | null> {
  const creds = getServiceAccountCreds();
  if (!creds) return null;
  if (cachedToken && Date.now() < cachedToken.expiresAtMs - 60_000) {
    return cachedToken.token;
  }

  try {
    const nowSec = Math.floor(Date.now() / 1000);
    const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claims = base64Url(
      JSON.stringify({
        iss: creds.clientEmail,
        scope: 'https://www.googleapis.com/auth/datastore',
        aud: 'https://oauth2.googleapis.com/token',
        iat: nowSec,
        exp: nowSec + 3600,
      })
    );
    const unsigned = `${header}.${claims}`;
    const signer = crypto.createSign('RSA-SHA256');
    signer.update(unsigned);
    signer.end();
    const signature = base64Url(signer.sign(creds.privateKey));
    const assertion = `${unsigned}.${signature}`;

    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }).toString(),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) return null;
    cachedToken = {
      token: data.access_token,
      expiresAtMs: Date.now() + (Number(data.expires_in) || 3500) * 1000,
    };
    return cachedToken.token;
  } catch {
    return null;
  }
}

export type FirestoreValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { timestampValue: string }
  | { stringValue: string }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreValue> } };

export function encodeFirestoreValue(value: unknown): FirestoreValue {
  if (value === null || value === undefined) return { nullValue: null };
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return { integerValue: '0' };
    if (Number.isInteger(value)) return { integerValue: String(value) };
    return { doubleValue: value };
  }
  if (typeof value === 'string') return { stringValue: value };
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map((item) => encodeFirestoreValue(item)) } };
  }
  if (typeof value === 'object') {
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = encodeFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(value) };
}

export function decodeFirestoreValue(value: FirestoreValue | undefined): unknown {
  if (!value) return undefined;
  if ('nullValue' in value) return null;
  if ('booleanValue' in value) return value.booleanValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return value.doubleValue;
  if ('timestampValue' in value) return value.timestampValue;
  if ('stringValue' in value) return value.stringValue;
  if ('arrayValue' in value) {
    return (value.arrayValue.values || []).map((v) => decodeFirestoreValue(v));
  }
  if ('mapValue' in value) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value.mapValue.fields || {})) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

function docUrl(collectionName: string, docId: string): string | null {
  const cfg = getFirestoreConfig();
  if (!cfg) return null;
  const creds = getServiceAccountCreds();
  const projectId = creds?.projectId || cfg.projectId;
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(cfg.databaseId)}/documents/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`;
}

export async function adminUpsertFirestoreDoc(
  collectionName: string,
  docId: string,
  data: Record<string, unknown>
): Promise<boolean> {
  const token = await getAdminAccessToken();
  const baseUrl = docUrl(collectionName, docId);
  if (!token || !baseUrl) return false;

  const fields: Record<string, FirestoreValue> = {};
  const maskParams: string[] = [];
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined) continue;
    fields[k] = encodeFirestoreValue(v);
    maskParams.push(`updateMask.fieldPaths=${encodeURIComponent(k)}`);
  }
  if (maskParams.length === 0) return false;

  try {
    const res = await fetch(`${baseUrl}?${maskParams.join('&')}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fields }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function adminGetFirestoreDoc(
  collectionName: string,
  docId: string
): Promise<{ ok: boolean; exists: boolean; data: Record<string, unknown> | null }> {
  const token = await getAdminAccessToken();
  const baseUrl = docUrl(collectionName, docId);
  if (!token || !baseUrl) return { ok: false, exists: false, data: null };
  try {
    const res = await fetch(baseUrl, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });
    if (res.status === 404) return { ok: true, exists: false, data: null };
    if (!res.ok) return { ok: false, exists: false, data: null };
    const payload = (await res.json()) as { fields?: Record<string, FirestoreValue> };
    const data: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(payload.fields || {})) {
      data[k] = decodeFirestoreValue(v);
    }
    return { ok: true, exists: true, data };
  } catch {
    return { ok: false, exists: false, data: null };
  }
}

/**
 * Atomically creates a Firestore document ONLY if it does not already exist.
 * Uses POST ?documentId=... which returns HTTP 409 ALREADY_EXISTS on races,
 * providing an exact cross-instance distributed lock without transactions.
 */
export async function adminCreateFirestoreDocIfAbsent(
  collectionName: string,
  docId: string,
  data: Record<string, unknown>
): Promise<'created' | 'exists' | 'unavailable'> {
  const token = await getAdminAccessToken();
  const cfg = getFirestoreConfig();
  if (!token || !cfg) return 'unavailable';
  const creds = getServiceAccountCreds();
  const projectId = creds?.projectId || cfg.projectId;
  const createUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(cfg.databaseId)}/documents/${encodeURIComponent(
    collectionName
  )}?documentId=${encodeURIComponent(docId)}`;

  const fields: Record<string, FirestoreValue> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined) {
      fields[k] = encodeFirestoreValue(v);
    }
  }

  try {
    const res = await fetch(createUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fields }),
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) return 'created';
    if (res.status === 409) return 'exists';
    return 'unavailable';
  } catch {
    return 'unavailable';
  }
}

export async function adminDeleteFirestoreDoc(
  collectionName: string,
  docId: string
): Promise<boolean> {
  const token = await getAdminAccessToken();
  const baseUrl = docUrl(collectionName, docId);
  if (!token || !baseUrl) return false;
  try {
    const res = await fetch(baseUrl, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}

export async function adminListFirestoreCollection(
  collectionName: string,
  pageSize = 300
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const token = await getAdminAccessToken();
  const cfg = getFirestoreConfig();
  if (!token || !cfg) return [];
  const creds = getServiceAccountCreds();
  const projectId = creds?.projectId || cfg.projectId;
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(cfg.databaseId)}/documents/${encodeURIComponent(collectionName)}?pageSize=${Math.min(500, Math.max(1, pageSize))}`;

  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return [];
    const payload = (await res.json()) as {
      documents?: Array<{
        name?: string;
        fields?: Record<string, FirestoreValue>;
      }>;
    };
    const docs = payload.documents || [];
    return docs.map((d) => {
      const parts = (d.name || '').split('/');
      const id = parts[parts.length - 1] || '';
      const data: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(d.fields || {})) {
        data[k] = decodeFirestoreValue(v);
      }
      return { id, data };
    });
  } catch {
    return [];
  }
}
