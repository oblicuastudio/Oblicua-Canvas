/**
 * Cupos de la IA gratis (ADR 0082). Hay dos topes por día: el de cada persona, en pedidos, y el
 * de toda la app, en "neurons" (la unidad con la que cobra Cloudflare). El segundo es el que
 * cuida la plata: se reserva el peor costo posible antes de llamar al modelo y después se
 * ajusta al consumo real, así nunca se pasa aunque lleguen muchos pedidos juntos.
 *
 * El día es el de UTC, el mismo con el que Cloudflare renueva lo gratuito.
 */

/** `captura` no gasta neurons: cuenta capturas para agentes (ADR 0085), por sala y en total. */
export type AiKind = 'texto' | 'imagen' | 'captura';

export interface AiLimits {
  /** Pedidos por persona y por día. */
  readonly person: number;
  /** Neurons de toda la app por día. */
  readonly app: number;
}

/** Textos e imágenes suman 9.000: menos que las 10.000 neurons diarias que Cloudflare da gratis. */
export const AI_LIMITS: Readonly<Record<AiKind, AiLimits>> = {
  texto: { person: 20, app: 4000 },
  imagen: { person: 3, app: 5000 },
  // El navegador gratis de Cloudflare da 10 minutos por día; una captura usa unos 10 segundos.
  captura: { person: 15, app: 40 },
};

export interface KindQuota {
  readonly tope: number;
  readonly quedan: number;
  /** Por qué no queda: el cupo de la persona o el de toda la app. */
  readonly agotado?: 'persona' | 'app';
}
export type QuotaStatus = Readonly<Record<'texto' | 'imagen', KindQuota>>;

export interface QuotaRequest {
  readonly day: string;
  readonly user: string;
}

export interface ReserveRequest extends QuotaRequest {
  readonly kind: AiKind;
  /** El peor costo posible del pedido. */
  readonly neurons: number;
}

export interface SettleRequest extends QuotaRequest {
  readonly kind: AiKind;
  readonly reserved: number;
  readonly used: number;
  /** Devuelve el pedido a la persona (la app paga igual lo que gastó). */
  readonly refund: boolean;
}

/** Los cupos, vistos desde la API. */
export interface AiQuota {
  status(request: QuotaRequest): Promise<QuotaStatus>;
  /** Aparta un pedido y su peor costo. `undefined` si entra; si no, qué tope se alcanzó. */
  reserve(request: ReserveRequest): Promise<'persona' | 'app' | undefined>;
  /** Cambia lo apartado por el consumo real. */
  settle(request: SettleRequest): Promise<void>;
}

/** Lo que hace falta del almacenamiento (es parte del de un Durable Object). */
export interface QuotaStorage {
  get<T = unknown>(key: string): Promise<T | undefined>;
  put(entries: Record<string, unknown>): Promise<void>;
  delete(keys: string[]): Promise<number>;
  list<T = unknown>(options: { prefix: string }): Promise<Map<string, T>>;
}

/** La fecha en UTC y cuándo empieza la siguiente. */
export function quotaDay(now: number): { day: string; renews: number } {
  const date = new Date(now);
  return {
    day: date.toISOString().slice(0, 10),
    renews: Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1),
  };
}

type Counts = Record<AiKind, number>;
const ZERO: Counts = { texto: 0, imagen: 0, captura: 0 };
const PREFIX = 'cupo:';
/** Un Durable Object borra hasta 128 claves por llamada. */
const DELETE_BATCH = 100;

export class StoredAiQuota implements AiQuota {
  private readonly storage: QuotaStorage;
  /** Un pedido por vez: leer y escribir los contadores no se puede cruzar con otro. */
  private turn: Promise<unknown> = Promise.resolve();

  constructor(storage: QuotaStorage) {
    this.storage = storage;
  }

  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = this.turn.then(work, work);
    this.turn = next.catch(() => undefined);
    return next;
  }

  private async read({ day, user }: QuotaRequest): Promise<{ app: Counts; person: Counts }> {
    const app = await this.storage.get<Counts>(`${PREFIX}${day}:app`);
    const person = await this.storage.get<Counts>(`${PREFIX}${day}:persona:${user}`);
    return { app: { ...ZERO, ...app }, person: { ...ZERO, ...person } };
  }

  private write({ day, user }: QuotaRequest, app: Counts, person: Counts): Promise<void> {
    return this.storage.put({
      [`${PREFIX}${day}:app`]: app,
      [`${PREFIX}${day}:persona:${user}`]: person,
    });
  }

  /** Los días anteriores no sirven más. */
  private async forgetOldDays(day: string): Promise<void> {
    const old = [...(await this.storage.list({ prefix: PREFIX })).keys()].filter(
      (key) => !key.startsWith(`${PREFIX}${day}:`),
    );
    for (let i = 0; i < old.length; i += DELETE_BATCH) {
      await this.storage.delete(old.slice(i, i + DELETE_BATCH));
    }
  }

  status(request: QuotaRequest): Promise<QuotaStatus> {
    return this.inTurn(async () => {
      const { app, person } = await this.read(request);
      const of = (kind: AiKind): KindQuota => {
        const limits = AI_LIMITS[kind];
        const left = Math.max(0, limits.person - person[kind]);
        if (left === 0) return { tope: limits.person, quedan: 0, agotado: 'persona' };
        if (app[kind] >= limits.app) return { tope: limits.person, quedan: 0, agotado: 'app' };
        return { tope: limits.person, quedan: left };
      };
      return { texto: of('texto'), imagen: of('imagen') };
    });
  }

  reserve(request: ReserveRequest): Promise<'persona' | 'app' | undefined> {
    return this.inTurn(async () => {
      const { kind, neurons } = request;
      const { app, person } = await this.read(request);
      if (person[kind] >= AI_LIMITS[kind].person) return 'persona';
      if (app[kind] + neurons > AI_LIMITS[kind].app) return 'app';
      if (Object.values(app).every((used) => used === 0)) await this.forgetOldDays(request.day);
      await this.write(
        request,
        { ...app, [kind]: app[kind] + neurons },
        { ...person, [kind]: person[kind] + 1 },
      );
      return undefined;
    });
  }

  settle(request: SettleRequest): Promise<void> {
    return this.inTurn(async () => {
      const { kind, reserved, used, refund } = request;
      const { app, person } = await this.read(request);
      await this.write(
        request,
        { ...app, [kind]: Math.max(0, app[kind] - reserved + used) },
        refund ? { ...person, [kind]: Math.max(0, person[kind] - 1) } : person,
      );
    });
  }
}

/** Almacenamiento en memoria, para pruebas y desarrollo. */
export class MemoryQuotaStorage implements QuotaStorage {
  readonly values = new Map<string, unknown>();

  async get<T>(key: string): Promise<T | undefined> {
    return this.values.get(key) as T | undefined;
  }

  async put(entries: Record<string, unknown>): Promise<void> {
    for (const [key, value] of Object.entries(entries)) this.values.set(key, value);
  }

  async delete(keys: string[]): Promise<number> {
    return keys.filter((key) => this.values.delete(key)).length;
  }

  async list<T>({ prefix }: { prefix: string }): Promise<Map<string, T>> {
    return new Map([...this.values].filter(([key]) => key.startsWith(prefix)) as [string, T][]);
  }
}
