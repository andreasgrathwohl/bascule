// Gespräch mit dem eigenen Server (server/, docs/SERVER.md).
export interface Member { id: string; name: string }
export interface Me extends Member { email: string | null; apple: boolean; /** Verwaltet den Server: lädt ein */ admin: boolean }
export interface About { me: Me; /** Andere Konten, nur für das verwaltende */ others: Member[]; /** Kennung von Server und Konto */ stable: string }
export type Login = About & { token: string };
export interface AppleProof { token: string; nonce: string }

export class ServerError extends Error { code: number; constructor(code: number, text: string) { super(text); this.code = code; } }
export const GONE = 0;

/** „mein.server.de/“ genügt */
export function address(text: string): string {
  const t = text.trim().replace(/\/+$/, ''), u = /^https?:\/\//i.test(t) ? t : `https://${t}`;
  let x: URL;
  try { x = new URL(u); } catch { throw new ServerError(400, 'Diese Adresse stimmt nicht.'); }
  if (x.protocol !== 'https:' && x.hostname !== '127.0.0.1' && x.hostname !== 'localhost') throw new ServerError(400, 'Die Adresse muss mit https:// beginnen.');
  return x.origin;
}
/** Eine Einladung ist Adresse und Code in einem: mein.server.de/ABCDE-FGHJK. Drumherum darf Text stehen. */
export function invitation(text: string): { server: string; code: string } {
  const m = /(https?:\/\/)?([\w.-]+(?::\d+)?)\/([A-Z0-9]{5}-?[A-Z0-9]{5})(?![A-Z0-9])/i.exec(text);
  if (!m) throw new ServerError(400, 'Das ist keine Einladung. Sie sieht so aus: mein.server.de/ABCDE-FGHJK');
  return { server: address(`${m[1] ?? ''}${m[2]}`), code: m[3].toUpperCase() };
}

export class Server {
  readonly at: string;
  private token: string | null;
  constructor(at: string, token: string | null = null) { this.at = at; this.token = token; }

  async raw(path: string, body?: BodyInit): Promise<Response> {
    let r: Response;
    try { r = await fetch(this.at + path, { method: body === undefined ? 'GET' : 'POST', body, headers: { ...(typeof body === 'string' ? { 'content-type': 'application/json' } : {}), ...(this.token ? { authorization: `Bearer ${this.token}` } : {}) }, signal: AbortSignal.timeout(60_000) }); } catch { throw new ServerError(GONE, 'Der Server ist nicht erreichbar.'); }
    return r;
  }
  async ask<T>(path: string, body?: object): Promise<T> {
    const r = await this.raw(path, body && JSON.stringify(body)), t = await r.text();
    let j: { error?: string };
    try { j = JSON.parse(t) as { error?: string }; } catch { throw new ServerError(r.status, 'Dort antwortet kein Bascule-Server.'); }
    if (!r.ok) throw new ServerError(r.status, j.error ?? `Der Server meldet Fehler ${r.status}.`);
    return j as T;
  }
}
