import { NextRequest, NextResponse } from "next/server";
import { getMongoCollections, isMongoConfigured } from "@/services/mongodb/client";
import {
  generateSecureToken,
  isSafeIdentifier,
  sanitizeMongoPayload,
} from "@/lib/security";

/**
 * GET /api/mobile/devices?organizationId=...
 * Lista todos os dispositivos móveis vinculados ao estabelecimento.
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const organizationId =
      searchParams.get("organizationId") || searchParams.get("tenant_id") || searchParams.get("orgId");

    if (!organizationId || !isSafeIdentifier(organizationId)) {
      return NextResponse.json(
        { success: false, error: "Identificador de estabelecimento inválido." },
        { status: 400 }
      );
    }

    if (!isMongoConfigured()) {
      return NextResponse.json(
        { success: false, error: "Banco de dados não configurado." },
        { status: 503 }
      );
    }

    const { deviceSessions } = await getMongoCollections();
    const sessions = await deviceSessions
      .find(
        { organization_id: organizationId },
        { projection: { _id: 0, session_token: 0 } } // NUNCA expõe o token de sessão!
      )
      .sort({ created_at: -1 })
      .toArray();

    return NextResponse.json({
      success: true,
      devices: sessions,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Erro ao listar dispositivos" },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/mobile/devices
 * Revoga imediatamente o acesso de um dispositivo celular conectado.
 */
export async function DELETE(req: NextRequest) {
  try {
    const rawBody = await req.json();
    const body = sanitizeMongoPayload(rawBody) as Record<string, unknown>;
    const organizationId = typeof body.organizationId === "string" ? body.organizationId.trim() : "";
    const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
    const actorUserId = typeof body.userId === "string" ? body.userId.trim() : "";

    if (!isSafeIdentifier(organizationId) || !isSafeIdentifier(sessionId)) {
      return NextResponse.json(
        { success: false, error: "Identificador de sessão ou estabelecimento inválido." },
        { status: 400 }
      );
    }

    if (!isMongoConfigured()) {
      return NextResponse.json(
        { success: false, error: "Banco de dados não configurado." },
        { status: 503 }
      );
    }

    const { deviceSessions, users, auditLogs } = await getMongoCollections();
    const nowIso = new Date().toISOString();

    const targetSession = await deviceSessions.findOne({
      id: sessionId,
      organization_id: organizationId,
    });

    if (!targetSession) {
      return NextResponse.json(
        { success: false, error: "Dispositivo não encontrado." },
        { status: 404 }
      );
    }

    await deviceSessions.updateOne(
      { id: sessionId, organization_id: organizationId },
      {
        $set: {
          status: "REVOKED",
          revoked_at: nowIso,
        },
      }
    );

    const actor = await users.findOne({ id: actorUserId });

    await auditLogs.insertOne({
      id: `aud-${Date.now()}-${generateSecureToken(3)}`,
      organization_id: organizationId,
      action: "DEVICE_REVOKED",
      entity_type: "DEVICE_SESSION",
      entity_id: sessionId,
      description: `Acesso do dispositivo "${targetSession.device_name}" foi revogado por ${actor?.name || "Administrador"}.`,
      details: {
        device_name: targetSession.device_name,
        revoked_at: nowIso,
      },
      user_id: actor?.id || actorUserId || targetSession.user_id,
      user_name: actor?.name || "Administrador",
      user_role: actor?.role || "owner",
      created_at: nowIso,
    });

    return NextResponse.json({
      success: true,
      message: `Dispositivo "${targetSession.device_name}" revogado com sucesso.`,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Erro ao revogar dispositivo" },
      { status: 500 }
    );
  }
}
