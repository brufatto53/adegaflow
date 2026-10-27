import { NextResponse } from "next/server";
import { getMongoDb, isMongoConfigured } from "@/services/mongodb/client";

export async function GET() {
  let mongoConnected = false;
  let mongoMessage = "MONGODB_URI não configurada";

  if (isMongoConfigured()) {
    try {
      const db = await getMongoDb();
      await db.command({ ping: 1 });
      mongoConnected = true;
      mongoMessage = "Conectado ao MongoDB 7.0 (adegaflow) com sucesso";
    } catch (err: unknown) {
      mongoConnected = false;
      mongoMessage = err instanceof Error ? err.message : "Falha ao conectar no MongoDB";
    }
  }

  return NextResponse.json({
    status: "ok",
    service: "AdegaFlow — Sistema de Gestão de Adega & PDV em Tempo Real (MongoDB 7.0)",
    timestamp: new Date().toISOString(),
    database: {
      engine: "MongoDB",
      dbName: process.env.MONGODB_DB_NAME || "adegaflow",
      configured: isMongoConfigured(),
      connected: mongoConnected,
      message: mongoMessage,
    },
    posIntegration: {
      usbScannerReady: true,
      syncEndpoint: "/api/pos-sync",
      bridgeAgentScript: "scripts/pos-bridge-agent.mjs",
    },
  });
}
