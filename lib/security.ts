import crypto from "node:crypto";

/**
 * Valida se um identificador (id, organizationId, subscriptionId, slug, idempotencyKey) é uma string primitiva segura,
 * bloqueando ataques de NoSQL Injection (ex: { "$ne": null }, { "$gt": "" }).
 */
export function isSafeIdentifier(value: unknown, maxLength = 120): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > maxLength) return false;
  if (trimmed.startsWith("$") || trimmed.includes("\0")) return false;
  return /^[a-zA-Z0-9_.:-]+$/.test(trimmed);
}

/**
 * Remove recursivamente quaisquer chaves que comecem com '$' ou contenham '.' ou '\0'
 * de objetos enviados via JSON, neutralizando operadores maliciosos do MongoDB ($where, $gt, $ne, $regex).
 */
export function sanitizeMongoPayload<T>(input: T): T {
  if (input === null || input === undefined) {
    return input;
  }

  if (Array.isArray(input)) {
    return input.map((item) => sanitizeMongoPayload(item)) as unknown as T;
  }

  if (typeof input === "object") {
    const cleanObj: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
      if (
        key.startsWith("$") ||
        key.includes(".") ||
        key.includes("\0") ||
        key === "__proto__" ||
        key === "constructor" ||
        key === "prototype"
      ) {
        continue;
      }
      cleanObj[key] = sanitizeMongoPayload(val);
    }
    return cleanObj as T;
  }

  if (typeof input === "string") {
    return input.replace(/\0/g, "") as unknown as T;
  }

  return input;
}

/**
 * Comparação em tempo constante (Constant-Time) para tokens de webhook e segredos,
 * prevenindo ataques de temporização (Timing Attacks).
 */
export function verifySecretTimingSafe(
  received: string | null | undefined,
  expected: string | null | undefined
): boolean {
  if (!received || !expected) return false;
  const recClean = received.trim();
  const expClean = expected.trim();
  if (!recClean || !expClean) return false;

  const recBuf = Buffer.from(recClean, "utf8");
  const expBuf = Buffer.from(expClean, "utf8");
  if (recBuf.length !== expBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(recBuf, expBuf);
}

/**
 * Rate Limiter em memória por janela deslizante para proteger rotas sensíveis
 * (checkout, cancelamento, vendas PDV, sincronização e webhooks) contra força bruta e abuso.
 */
interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const rateLimitStore = new Map<string, RateLimitEntry>();

export function checkRateLimit(
  key: string,
  limit = 60,
  windowMs = 60_000
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const now = Date.now();
  const entry = rateLimitStore.get(key);

  if (!entry || now >= entry.resetAt) {
    rateLimitStore.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: limit - 1, retryAfterSeconds: 0 };
  }

  if (entry.count >= limit) {
    const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  entry.count += 1;
  return { allowed: true, remaining: limit - entry.count, retryAfterSeconds: 0 };
}

export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  return headers.get("x-real-ip") || "127.0.0.1";
}

/**
 * Gera um token criptograficamente seguro e aleatório (ex: para emparelhamento efêmero de QR code e sessões remotas)
 */
export function generateSecureToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("hex");
}
