/**
 * ADEGAFLOW — Agente Conector Windows para Caixa Físico (POS Bridge Service)
 *
 * Este serviço intermediário roda no computador do caixa no Windows e permite integrar
 * softwares de caixa de terceiros (que exportem arquivos JSON ou CSV de vendas/cupons
 * em uma pasta local) diretamente com o banco de dados em tempo real do AdegaFlow.
 *
 * Modos de uso:
 * - Contínuo (Daemon Windows): node scripts/pos-bridge-agent.mjs
 * - Execução única (Varredura imediata): node scripts/pos-bridge-agent.mjs --once
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const BASE_URL =
  process.env.ADEGAFLOW_URL ||
  process.env.ADEGAFLOW_API_URL ||
  process.env.TEST_BASE_URL ||
  "http://127.0.0.1:3000";
const ORG_ID = process.env.ADEGAFLOW_ORG_ID || "org-adega-1";
const API_KEY = process.env.POS_INTEGRATION_SECRET || "adegaflow-pos-key-2026";
const ROOT_OUTBOX =
  process.env.POS_OUTBOX_DIR || path.resolve(process.cwd(), "pos-outbox");

const PENDING_DIR = path.join(ROOT_OUTBOX, "pending");
const PROCESSED_DIR = path.join(ROOT_OUTBOX, "processed");
const ERROR_DIR = path.join(ROOT_OUTBOX, "error");

const RUN_ONCE = process.argv.includes("--once");

function ensureDirectories() {
  for (const dir of [ROOT_OUTBOX, PENDING_DIR, PROCESSED_DIR, ERROR_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

async function sendHeartbeat() {
  try {
    const res = await fetch(`${BASE_URL}/api/pos-sync`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-pos-integration-key": API_KEY,
      },
      body: JSON.stringify({
        action: "heartbeat",
        organizationId: ORG_ID,
        hostname: os.hostname() || "CAIXA-WINDOWS-LOCAL",
        watched_folder: PENDING_DIR,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Converte linhas CSV simples no formato:
 * external_sale_id,barcode,quantity,unit_price,payment_method
 */
function parseCsvSaleFile(content, fileName) {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#") && !l.toLowerCase().startsWith("external_sale_id"));

  if (lines.length === 0) {
    throw new Error(`Arquivo CSV vazio: ${fileName}`);
  }

  let externalSaleId = path.basename(fileName, path.extname(fileName));
  let paymentMethod = "CASH";
  const items = [];

  for (const line of lines) {
    const [extId, barcode, qtyStr, priceStr, methodStr] = line.split(",").map((s) => s.trim());
    if (extId) externalSaleId = extId;
    if (methodStr) paymentMethod = methodStr.toUpperCase();
    items.push({
      barcode,
      quantity: Number(qtyStr) || 1,
      unit_price: priceStr ? Number(priceStr) : undefined,
    });
  }

  return {
    action: "sync_sale",
    external_sale_id: externalSaleId,
    payment_method: paymentMethod,
    source_system: "Agente Windows CSV",
    items,
  };
}

async function processPendingFiles() {
  ensureDirectories();
  const files = fs
    .readdirSync(PENDING_DIR)
    .filter((f) => f.endsWith(".json") || f.endsWith(".csv"))
    .sort();

  let processedCount = 0;

  for (const fileName of files) {
    const fullPath = path.join(PENDING_DIR, fileName);
    try {
      const rawContent = fs.readFileSync(fullPath, "utf-8");
      let payload;
      if (fileName.endsWith(".csv")) {
        payload = parseCsvSaleFile(rawContent, fileName);
      } else {
        payload = JSON.parse(rawContent);
      }

      const requestBody = {
        action: payload.action || "sync_sale",
        organizationId: payload.organizationId || ORG_ID,
        source_system: payload.source_system || "Agente Conector Windows",
        ...payload,
      };

      const res = await fetch(`${BASE_URL}/api/pos-sync`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-pos-integration-key": API_KEY,
        },
        body: JSON.stringify(requestBody),
      });

      const resData = await res.json().catch(() => ({}));

      if (res.ok && resData.success) {
        const destPath = path.join(PROCESSED_DIR, `${Date.now()}_${fileName}`);
        fs.renameSync(fullPath, destPath);
        processedCount++;
        console.log(
          `[POS-BRIDGE] ✔ Sincronizado com sucesso: ${fileName} -> ${
            resData.sale?.sale_number || resData.message || "OK"
          }`
        );
      } else {
        const errDest = path.join(ERROR_DIR, `${Date.now()}_${fileName}`);
        fs.renameSync(fullPath, errDest);
        fs.writeFileSync(
          `${errDest}.error.txt`,
          JSON.stringify(resData, null, 2),
          "utf-8"
        );
        console.error(
          `[POS-BRIDGE] ✖ Erro ao sincronizar ${fileName}: ${
            resData.error || `HTTP ${res.status}`
          }`
        );
      }
    } catch (err) {
      const errDest = path.join(ERROR_DIR, `${Date.now()}_${fileName}`);
      if (fs.existsSync(fullPath)) {
        fs.renameSync(fullPath, errDest);
      }
      console.error(`[POS-BRIDGE] ✖ Falha ao ler arquivo ${fileName}:`, err.message);
    }
  }

  return processedCount;
}

async function start() {
  ensureDirectories();
  console.log("==================================================================");
  console.log(" ADEGAFLOW — AGENTE CONECTOR WINDOWS DE CAIXA FÍSICO");
  console.log(` Servidor Alvo : ${BASE_URL}`);
  console.log(` Pasta Vigiada : ${PENDING_DIR}`);
  console.log("==================================================================");

  await sendHeartbeat();
  await processPendingFiles();

  if (RUN_ONCE) {
    process.exit(0);
  }

  setInterval(() => {
    processPendingFiles().catch(() => {});
  }, 2000);

  setInterval(() => {
    sendHeartbeat().catch(() => {});
  }, 15000);
}

start();
