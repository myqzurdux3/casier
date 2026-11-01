/**
 * Client de l'API Casier.
 *
 * Seul module qui parle réseau : les écrans appellent des fonctions typées et
 * n'ont ni URL, ni en-tête, ni code HTTP à manipuler. Un `401` invalide la
 * session en mémoire ; l'écran de connexion reprend la main via `onUnauthorized`.
 */

export type ErrorCode =
  | 'bad_token'
  | 'bad_password'
  | 'bad_request'
  | 'too_many_attempts'
  | 'spotify_disconnected'
  | 'classification_failed'
  | 'spotify_denied'
  | 'job_busy'
  | 'no_result'
  | 'not_found'
  | 'internal'
  | 'network'
  | 'certificate';

export class ApiError extends Error {
  code: ErrorCode;
  status: number;
  jobId?: string;
  /** Pour une erreur née ici : clé traduite à l'affichage. Le serveur, lui,
   *  traduit ses messages d'après `Accept-Language`. */
  messageKey?: string;
  messageParams?: Record<string, string | number>;

  constructor(
    code: ErrorCode,
    message: string,
    status = 0,
    jobId?: string,
    messageKey?: string,
    messageParams?: Record<string, string | number>
  ) {
    super(message);
    this.code = code;
    this.status = status;
    this.jobId = jobId;
    this.messageKey = messageKey;
    this.messageParams = messageParams;
  }

  /** Vrai quand rien n'a pu être tenté — bouton « Réessayer » plutôt que message d'erreur. */
  get isTransient(): boolean {
    return this.code === 'network' || this.status >= 500;
  }
}

/** Vrai quand le serveur ne reconnaît plus ce client : réessayer est inutile. */
export function isSessionPerdue(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'bad_token';
}

export type JobAction =
  | 'fetch'
  | 'reference'
  | 'sort'
  | 'import'
  | 'sync-likes'
  | 'doctor';

export interface JobSnapshot {
  id: string;
  name: string;
  status: 'running' | 'done' | 'error';
  error: string | null;
  lines: string[];
  next: number;
}

export interface Status {
  liked_count: number;
  spotify_ready: boolean;
  anthropic_ready: boolean;
  has_result: boolean;
  playlist_count: number;
  references: Record<string, number>;
  version: string;
  job: JobSnapshot | null;
  actions: Record<JobAction, string>;
}

/** Verdicts renvoyés par le serveur. Des clés stables, pas des phrases : le
 *  client les traduit lui-même, sans aller-retour réseau. */
export type Verdict =
  | 'proposed'
  | 'added'
  | 'already_present'
  | 'playlist_missing'
  | 'failed';

/** Nom réservé de la ligne « Titres likés » : ce n'est pas une playlist du
 *  compte mais la bibliothèque, donc un libellé d'interface à traduire. */
export const LIKED_SONGS = '@liked_songs';

export interface TrackRow {
  /** Clé du casier, d'où vient sa teinte. `null` pour les Titres likés, qui
   *  ne sont pas un casier. */
  key: string | null;
  name: string;
  status: Verdict;
  /** Détail d'un échec, hors du verdict pour rester traduisible. */
  detail: string | null;
}

export interface ClassifyResult {
  track: {
    id: string;
    uri: string;
    title: string;
    artists: string[];
    album: string;
    release_date: string;
  };
  rows: TrackRow[];
}

export interface ResultDocument {
  track_count: number;
  playlists: { key: string; name: string; track_ids: string[] }[];
  tracks: Record<string, { title: string; artists: string[] }>;
}

export interface Settings {
  tolerance: 'large' | 'stricte';
  playlist_prefix: string;
  playlist_public: boolean;
  reference_playlists: Record<string, string>;
  categories: Record<string, Record<string, { name: string; description: string }>>;
}

/** Une requête telle que la voit la plateforme. Android passe par `fetch` ;
 *  l'app de bureau par le processus principal, qui épingle l'autorité. */
export interface RequeteTransport {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: string;
  timeoutMs: number;
}

export type Transport = (requete: RequeteTransport) => Promise<{
  status: number;
  text: string;
  etag: string | null;
}>;

async function transportFetch(requete: RequeteTransport) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), requete.timeoutMs);
  try {
    const response = await fetch(requete.url, {
      method: requete.method,
      headers: requete.headers,
      body: requete.body,
      signal: controller.signal,
    });
    const etag = response.headers.get('ETag');
    return { status: response.status, text: await response.text(), etag };
  } finally {
    clearTimeout(timer);
  }
}

const TIMEOUT_MS = 30_000;
// Le classement d'un titre appelle Claude : bien plus lent que le reste.
const SLOW_TIMEOUT_MS = 180_000;

let baseUrl = '';
let token = '';
// Langue demandée au serveur. Il traduit ses messages d'erreur et les libellés
// de tâches d'après cet en-tête ; les verdicts de classement, eux, arrivent
// sous forme de clés et sont traduits sur place.
let language = 'fr';
let onUnauthorized: (() => void) | null = null;
let transport: Transport = transportFetch;
let preparation: Promise<unknown> | null = null;
// Dernier résultat reçu : le serveur répond 304 tant qu'il n'a pas changé.
let resultat: { etag: string; document: ResultDocument } | null = null;

export function configure(options: {
  baseUrl?: string;
  token?: string;
  language?: string;
  onUnauthorized?: () => void;
  /** `null` revient au transport par défaut. */
  transport?: Transport | null;
  /** Relecture de la session, que toute requête attend. */
  preparation?: Promise<unknown> | null;
}) {
  if (options.baseUrl !== undefined) baseUrl = options.baseUrl.replace(/\/+$/, '');
  if (options.token !== undefined) {
    // Le document mémorisé appartient au jeton qui l'a obtenu.
    if (options.token !== token) resultat = null;
    token = options.token;
  }
  if (options.language !== undefined) language = options.language;
  if (options.onUnauthorized !== undefined) onUnauthorized = options.onUnauthorized;
  if (options.transport !== undefined) transport = options.transport ?? transportFetch;
  if (options.preparation !== undefined) preparation = options.preparation;
}

export function currentBaseUrl(): string {
  return baseUrl;
}

/** Traduit une panne de `fetch` en erreur exploitable par l'utilisateur. */
function networkError(error: unknown): ApiError {
  const message = error instanceof Error ? error.message : String(error);

  // Android remonte les refus TLS sous forme de message texte. Le distinguer
  // d'une simple coupure évite d'envoyer l'utilisateur vérifier son wifi alors
  // que le certificat du serveur a changé. « hostname » seul ne suffit pas :
  // une panne DNS finit par « No address associated with hostname ».
  if (/certificate|CertPath|SSL|trust anchor|hostname .*not verified/i.test(message)) {
    return new ApiError(
      'certificate',
      "Le certificat du serveur n'est pas celui attendu par l'app.",
      0,
      undefined,
      'erreur.certificat_refuse'
    );
  }
  if (/abort/i.test(message)) {
    return new ApiError(
      'network',
      'Le serveur ne répond pas — délai dépassé.',
      0,
      undefined,
      'erreur.delai_depasse'
    );
  }
  return new ApiError(
    'network',
    `Serveur injoignable. Vérifie le réseau.\n${message}`,
    0,
    undefined,
    'erreur.injoignable',
    { detail: message }
  );
}

async function request<T>(
  method: string,
  path: string,
  options: {
    body?: unknown;
    slow?: boolean;
    auth?: boolean;
    etag?: string;
    onEtag?: (etag: string | null) => void;
  } = {}
): Promise<T> {
  await preparation?.catch(() => undefined);

  if (!baseUrl) {
    throw new ApiError(
      'network',
      'Adresse du serveur non configurée.',
      0,
      undefined,
      'erreur.adresse_absente'
    );
  }

  let response: Awaited<ReturnType<Transport>>;
  try {
    response = await transport({
      method,
      url: `${baseUrl}${path}`,
      timeoutMs: options.slow ? SLOW_TIMEOUT_MS : TIMEOUT_MS,
      headers: {
        'Accept-Language': language,
        ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(options.auth === false ? {} : { Authorization: `Bearer ${token}` }),
        ...(options.etag ? { 'If-None-Match': options.etag } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch (error) {
    throw networkError(error);
  }

  options.onEtag?.(response.etag);
  if (response.status === 304) return null as T;

  const raw = response.text;
  let payload: any = null;
  if (raw) {
    try {
      payload = JSON.parse(raw);
    } catch {
      // Le serveur a répondu autre chose que du JSON : page d'erreur d'un
      // proxy, redirection HTML… Le corps brut est plus utile qu'un « erreur ».
      throw new ApiError(
        'internal',
        `Réponse inattendue du serveur (${response.status}) :\n${raw.slice(0, 200)}`,
        response.status,
        undefined,
        'erreur.reponse_inattendue',
        { status: response.status, detail: raw.slice(0, 200) }
      );
    }
  }

  if (response.status < 200 || response.status >= 300) {
    const error = payload?.error ?? {};
    const code: ErrorCode = error.code ?? 'internal';
    if (code === 'bad_token') {
      token = '';
      onUnauthorized?.();
    }
    throw new ApiError(
      code,
      error.message ?? `Erreur ${response.status}`,
      response.status,
      error.job_id
    );
  }

  return payload as T;
}

// --- Authentification -------------------------------------------------------

export async function login(password: string, device: string): Promise<string> {
  const data = await request<{ token: string }>('POST', '/api/v1/auth/login', {
    body: { password, device },
    auth: false,
  });
  token = data.token;
  return data.token;
}

export async function logout(): Promise<void> {
  try {
    await request('POST', '/api/v1/auth/logout');
  } finally {
    token = '';
    resultat = null;
  }
}

// --- État et jobs -----------------------------------------------------------

export const getStatus = () => request<Status>('GET', '/api/v1/status');

export const startJob = (action: JobAction, params: Record<string, unknown> = {}) =>
  request<{ job_id: string; name: string }>('POST', `/api/v1/jobs/${action}`, {
    body: params,
  });

export const getJob = (jobId: string, since = 0) =>
  request<JobSnapshot>('GET', `/api/v1/jobs/${jobId}?since=${since}`);

// --- Titre à l'unité --------------------------------------------------------

export const classifyTrack = (link: string, add: boolean) =>
  request<ClassifyResult>('POST', '/api/v1/tracks/classify', {
    body: { link, add },
    slow: true,
  });

// --- Résultat et réglages ---------------------------------------------------

export interface ResultSummary {
  track_count: number;
  playlists: { key: string; name: string; count: number }[];
}

export const getResultSummary = () =>
  request<ResultSummary>('GET', '/api/v1/result/summary');

/** Le résumé, ou `null` tant qu'aucun tri n'a eu lieu : un état, pas une panne. */
export async function getResumeOuRien(): Promise<ResultSummary | null> {
  try {
    return await getResultSummary();
  } catch (error) {
    if (error instanceof ApiError && error.code === 'no_result') return null;
    throw error;
  }
}

export async function getResult(): Promise<ResultDocument> {
  const connu = resultat;
  let etag: string | null = null;
  const document = await request<ResultDocument | null>('GET', '/api/v1/result', {
    etag: connu?.etag,
    onEtag: (valeur) => (etag = valeur),
  });
  if (document === null && connu) return connu.document;
  resultat = etag && document ? { etag, document } : null;
  return document as ResultDocument;
}

export async function removeFromResult(key: string, trackId: string): Promise<ResultDocument> {
  const document = await request<ResultDocument>(
    'DELETE',
    `/api/v1/result/${encodeURIComponent(key)}/${encodeURIComponent(trackId)}`
  );
  resultat = null;
  return document;
}

/** Adresse d'autorisation Spotify, à ouvrir dans un navigateur. */
export const lierSpotify = () => request<{ url: string }>('POST', '/api/v1/spotify/link');

export const delierSpotify = () => request<{ ok: boolean }>('DELETE', '/api/v1/spotify/link');

export const getSettings = () => request<Settings>('GET', '/api/v1/settings');

export const putSettings = (patch: Partial<Settings>) =>
  request<Settings>('PUT', '/api/v1/settings', { body: patch });
