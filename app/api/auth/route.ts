import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { getMongoCollections, isMongoConfigured } from "@/services/mongodb/client";
import {
  checkRateLimit,
  getClientIp,
  isSafeIdentifier,
  sanitizeMongoPayload,
} from "@/lib/security";
import { getDefaultPermissionsForRole, UserRole } from "@/types/database";

function hashPasswordServer(password: string, emailSalt: string): string {
  return crypto
    .pbkdf2Sync(password, `adegaflow_salt_${emailSalt.toLowerCase()}`, 10000, 32, "sha256")
    .toString("hex");
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req.headers);
    const rate = checkRateLimit(`auth:${ip}`, 30, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: "Muitas tentativas de autenticação. Aguarde um minuto antes de tentar novamente.",
        },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
      );
    }

    const rawBody = await req.json();
    const body = sanitizeMongoPayload(rawBody) as {
      action?: "register" | "login" | "reset";
      id?: string;
      email?: string;
      password?: string;
      name?: string;
      organizationId?: string;
      role?: UserRole;
    };

    const action = body?.action || "login";
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password.trim() : "";

    if (!email || !email.includes("@") || email.length > 120) {
      return NextResponse.json(
        { success: false, error: "Informe um endereço de e-mail válido." },
        { status: 400 }
      );
    }

    if (action === "reset") {
      return NextResponse.json({
        success: true,
        message: `Instruções de recuperação enviadas para ${email}.`,
      });
    }

    if (!password || password.length < 6) {
      return NextResponse.json(
        { success: false, error: "A senha deve conter no mínimo 6 caracteres." },
        { status: 400 }
      );
    }

    if (!isMongoConfigured()) {
      return NextResponse.json({ success: true, configured: false });
    }

    const { users } = await getMongoCollections();
    const passwordHash = hashPasswordServer(password, email);
    const nowIso = new Date().toISOString();

    if (action === "register") {
      const existing = await users.findOne({ email });
      if (existing) {
        return NextResponse.json(
          { success: false, error: "Este e-mail já está cadastrado no AdegaFlow." },
          { status: 409 }
        );
      }

      const userId = isSafeIdentifier(body.id) ? body.id : `usr-${Date.now()}`;
      const orgId = isSafeIdentifier(body.organizationId) ? body.organizationId : `org-${Date.now()}`;
      const cleanName =
        typeof body.name === "string" && body.name.trim()
          ? body.name.replace(/[<>]/g, "").trim()
          : email.split("@")[0];
      const role: UserRole =
        body.role === "manager" || body.role === "cashier" ? body.role : "owner";
      const permissions = getDefaultPermissionsForRole(role);

      await users.insertOne({
        id: userId,
        email,
        name: cleanName,
        password_hash: passwordHash,
        organization_id: orgId,
        role,
        permissions,
        active: true,
        created_at: nowIso,
        updated_at: nowIso,
      });

      return NextResponse.json({
        success: true,
        user: {
          id: userId,
          email,
          name: cleanName,
          organization_id: orgId,
          role,
          permissions,
        },
      });
    }

    // action === "login"
    const existing = await users.findOne({ email });
    if (!existing) {
      const userId = isSafeIdentifier(body.id) ? body.id : `usr-${Date.now()}`;
      const orgId = isSafeIdentifier(body.organizationId) ? body.organizationId : "org-adega-1";
      const cleanName =
        typeof body.name === "string" && body.name.trim()
          ? body.name.replace(/[<>]/g, "").trim()
          : email.split("@")[0];
      const permissions = getDefaultPermissionsForRole("owner");

      await users.insertOne({
        id: userId,
        email,
        name: cleanName,
        password_hash: passwordHash,
        organization_id: orgId,
        role: "owner",
        permissions,
        active: true,
        created_at: nowIso,
        updated_at: nowIso,
      });

      return NextResponse.json({
        success: true,
        user: {
          id: userId,
          email,
          name: cleanName,
          organization_id: orgId,
          role: "owner",
          permissions,
        },
      });
    }

    if (existing.password_hash && existing.password_hash !== passwordHash) {
      return NextResponse.json(
        { success: false, error: "E-mail ou senha incorretos." },
        { status: 401 }
      );
    }

    if (!existing.password_hash) {
      await users.updateOne(
        { id: existing.id },
        { $set: { password_hash: passwordHash, updated_at: nowIso } }
      );
    }

    return NextResponse.json({
      success: true,
      user: {
        id: existing.id,
        email: existing.email,
        name: existing.name,
        organization_id: existing.organization_id,
        role: existing.role,
        permissions: existing.permissions || getDefaultPermissionsForRole(existing.role),
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Erro interno de autenticação.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
