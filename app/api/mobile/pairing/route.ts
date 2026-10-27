import { NextRequest, NextResponse } from "next/server";
import { getMongoCollections, isMongoConfigured } from "@/services/mongodb/client";
import {
  checkRateLimit,
  getClientIp,
  generateSecureToken,
  isSafeIdentifier,
  sanitizeMongoPayload,
} from "@/lib/security";
import { DevicePairingToken, DeviceSession } from "@/types/database";

// Resolve a URL base para o QR Code (priorizando URL pública configurada no ambiente ou no banco)
function resolvePublicBaseUrl(req: NextRequest, orgPublicUrl?: string | null, customUrl?: string): string {
  if (customUrl && (customUrl.startsWith("http://") || customUrl.startsWith("https://"))) {
    return customUrl.replace(/\/+$/, "");
  }
  if (orgPublicUrl && (orgPublicUrl.startsWith("http://") || orgPublicUrl.startsWith("https://"))) {
    return orgPublicUrl.replace(/\/+$/, "");
  }
  const envUrl = process.env.APP_PUBLIC_URL || process.env.NEXT_PUBLIC_APP_URL;
  if (envUrl && (envUrl.startsWith("http://") || envUrl.startsWith("https://"))) {
    return envUrl.replace(/\/+$/, "");
  }
  // Fallback para o host atual da requisição
  const host = req.headers.get("host") || "localhost:3000";
  const proto = req.headers.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/**
 * POST /api/mobile/pairing
 * Gera um token criptográfico de uso único com validade de 5 minutos para vincular o celular do proprietário.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req.headers);
    const rate = checkRateLimit(`mobile-pairing:${ip}`, 20, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: "Limite de solicitações excedido. Aguarde um minuto." },
        { status: 429 }
      );
    }

    if (!isMongoConfigured()) {
      return NextResponse.json(
        { success: false, error: "Banco de dados não configurado." },
        { status: 503 }
      );
    }

    const rawBody = await req.json();
    const body = sanitizeMongoPayload(rawBody) as Record<string, unknown>;
    const organizationId = typeof body.organizationId === "string" ? body.organizationId.trim() : "";
    const userId = typeof body.userId === "string" ? body.userId.trim() : "";
    const customPublicUrl = typeof body.publicUrl === "string" ? body.publicUrl.trim() : "";

    if (!isSafeIdentifier(organizationId)) {
      return NextResponse.json(
        { success: false, error: "Identificador do estabelecimento inválido." },
        { status: 400 }
      );
    }

    const { organizations, users, devicePairingTokens } = await getMongoCollections();
    const org = await organizations.findOne({ id: organizationId });
    if (!org) {
      return NextResponse.json(
        { success: false, error: "Estabelecimento não encontrado." },
        { status: 404 }
      );
    }

    const user = await users.findOne({ id: userId, organization_id: organizationId });
    const userName = user?.name || "Proprietário";

    // Gera token seguro e efêmero (5 minutos de validade estrita)
    const pairingToken = generateSecureToken(24);
    const now = Date.now();
    const expiresAt = new Date(now + 5 * 60 * 1000).toISOString();
    const createdAt = new Date(now).toISOString();

    const tokenDoc: DevicePairingToken = {
      id: `pair-${now}-${generateSecureToken(4)}`,
      token: pairingToken,
      organization_id: organizationId,
      user_id: user?.id || userId || `usr-${organizationId}`,
      user_name: userName,
      created_at: createdAt,
      expires_at: expiresAt,
      used: false,
    };

    await devicePairingTokens.insertOne(tokenDoc);

    const baseUrl = resolvePublicBaseUrl(req, org.public_app_url, customPublicUrl);
    const pairingUrl = `${baseUrl}/mobile/connect?token=${pairingToken}`;

    return NextResponse.json({
      success: true,
      token: pairingToken,
      pairingUrl,
      baseUrl,
      expiresAt,
      remainingSeconds: 300,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Erro ao gerar QR Code" },
      { status: 500 }
    );
  }
}

/**
 * GET /api/mobile/pairing?token=...
 * Valida o token escaneado pelo celular antes de confirmar a conexão.
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const token = searchParams.get("token")?.trim();

    if (!token || token.length < 16) {
      return NextResponse.json(
        { success: false, error: "Token de conexão inválido ou ausente." },
        { status: 400 }
      );
    }

    if (!isMongoConfigured()) {
      return NextResponse.json(
        { success: false, error: "Banco de dados não configurado." },
        { status: 503 }
      );
    }

    const { devicePairingTokens, organizations, users } = await getMongoCollections();
    const pairing = await devicePairingTokens.findOne({ token });

    if (!pairing) {
      return NextResponse.json(
        { success: false, error: "Código QR não encontrado ou inválido." },
        { status: 404 }
      );
    }

    if (pairing.used) {
      return NextResponse.json(
        {
          success: false,
          error: "Este código QR já foi utilizado em outro dispositivo. Gere um novo código no computador.",
          alreadyUsed: true,
        },
        { status: 410 }
      );
    }

    const now = new Date();
    const expiresAt = new Date(pairing.expires_at);
    if (now > expiresAt) {
      return NextResponse.json(
        {
          success: false,
          error: "Este código QR expirou (validade de 5 minutos). Gere um novo código no computador.",
          expired: true,
        },
        { status: 410 }
      );
    }

    const org = await organizations.findOne({ id: pairing.organization_id });
    const user = await users.findOne({ id: pairing.user_id });

    return NextResponse.json({
      success: true,
      organizationId: pairing.organization_id,
      organizationName: org?.name || "AdegaFlow",
      userName: user?.name || pairing.user_name || "Proprietário",
      expiresAt: pairing.expires_at,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Erro ao validar QR Code" },
      { status: 500 }
    );
  }
}

/**
 * PUT /api/mobile/pairing
 * Consome o token de uso único (Single-Use), autentica o dispositivo e cria uma sessão móvel autorizada.
 */
export async function PUT(req: NextRequest) {
  try {
    const ip = getClientIp(req.headers);
    const userAgent = req.headers.get("user-agent") || "Navegador Mobile";

    const rawBody = await req.json();
    const body = sanitizeMongoPayload(rawBody) as Record<string, unknown>;
    const token = typeof body.token === "string" ? body.token.trim() : "";
    const rawDeviceName = typeof body.deviceName === "string" ? body.deviceName.trim() : "";
    const deviceName = rawDeviceName.replace(/[<>]/g, "").slice(0, 60) || "Smartphone do Proprietário";

    if (!token || token.length < 16) {
      return NextResponse.json(
        { success: false, error: "Token de vinculação obrigatório." },
        { status: 400 }
      );
    }

    if (!isMongoConfigured()) {
      return NextResponse.json(
        { success: false, error: "Banco de dados não configurado." },
        { status: 503 }
      );
    }

    const { devicePairingTokens, deviceSessions, organizations, users, auditLogs } =
      await getMongoCollections();
    const nowIso = new Date().toISOString();

    // Atualização atômica condicional: só consome se used === false e ainda não expirou!
    const pairing = await devicePairingTokens.findOneAndUpdate(
      {
        token,
        used: false,
        expires_at: { $gt: nowIso },
      },
      {
        $set: {
          used: true,
          used_at: nowIso,
          device_name: deviceName,
        },
      },
      { returnDocument: "after" }
    );

    if (!pairing) {
      return NextResponse.json(
        {
          success: false,
          error: "Código QR inválido, já utilizado ou expirado. Gere um novo código no computador.",
        },
        { status: 400 }
      );
    }

    const org = await organizations.findOne({ id: pairing.organization_id });
    const user = await users.findOne({ id: pairing.user_id });

    // Cria a sessão remota segura para o celular (validade de 30 dias com possibilidade de revogação imediata)
    const sessionToken = generateSecureToken(32);
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const sessionId = `dev-sess-${Date.now()}-${generateSecureToken(4)}`;

    const sessionDoc: DeviceSession = {
      id: sessionId,
      organization_id: pairing.organization_id,
      user_id: pairing.user_id,
      user_name: user?.name || pairing.user_name,
      device_name: deviceName,
      user_agent: userAgent,
      ip_address: ip,
      session_token: sessionToken,
      status: "ACTIVE",
      created_at: nowIso,
      last_seen_at: nowIso,
      expires_at: expiresAt,
    };

    await deviceSessions.insertOne(sessionDoc);

    // Registra log imutável de auditoria
    await auditLogs.insertOne({
      id: `aud-${Date.now()}-${generateSecureToken(3)}`,
      organization_id: pairing.organization_id,
      action: "DEVICE_CONNECTED",
      entity_type: "DEVICE_SESSION",
      entity_id: sessionId,
      description: `Novo celular conectado via QR Code: "${deviceName}" (IP: ${ip})`,
      details: {
        device_name: deviceName,
        ip_address: ip,
        user_agent: userAgent,
      },
      user_id: pairing.user_id,
      user_name: user?.name || pairing.user_name,
      user_role: user?.role || "owner",
      created_at: nowIso,
    });

    return NextResponse.json({
      success: true,
      sessionToken,
      device: {
        id: sessionId,
        deviceName,
        createdAt: nowIso,
        expiresAt,
      },
      user: {
        id: user?.id || pairing.user_id,
        name: user?.name || pairing.user_name,
        email: user?.email || org?.email || "",
        role: user?.role || "owner",
      },
      organization: {
        id: org?.id || pairing.organization_id,
        name: org?.name || "AdegaFlow",
        slug: org?.slug || "adega",
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Erro ao conectar dispositivo" },
      { status: 500 }
    );
  }
}
