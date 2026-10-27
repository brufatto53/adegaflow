/**
 * scripts/test-remote-mobile-e2e.mjs
 * 
 * Suite de Testes Automatizados E2E — Acesso Remoto pelo Celular com QR Code
 * Valida:
 * 1. Geração de token criptográfico efêmero (5 minutos) via POST /api/mobile/pairing
 * 2. Validação pré-conexão via GET /api/mobile/pairing?token=...
 * 3. Consumo atômico de uso único (Single-Use) via PUT /api/mobile/pairing
 * 4. Rejeição estrita de tentativa de reuso do mesmo token (Prevenção de duplicidade)
 * 5. Rejeição de tokens expirados (> 5 minutos)
 * 6. Consulta do Dashboard Móvel em tempo real com Bearer token (GET /api/mobile/dashboard)
 * 7. Consulta do Estoque Móvel com filtros e histórico (GET /api/mobile/stock)
 * 8. Consulta do Financeiro Móvel com conciliação e histórico (GET /api/mobile/financial)
 * 9. Listagem de dispositivos conectados sem expor session_token (GET /api/mobile/devices)
 * 10. Revogação imediata de sessão de celular (DELETE /api/mobile/devices) e bloqueio 401
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import { spawn } from "node:child_process";
import { MongoClient } from "mongodb";

const TEST_PORT = 3008;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;
const MONGO_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/adegaflow";
const MONGO_DB = "adegaflow";

let mongodProc = null;
let serverProc = null;

function isPortOpen(port, host = "127.0.0.1") {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(800);
    socket.on("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.on("timeout", () => {
      socket.destroy();
      resolve(false);
    });
    socket.on("error", () => {
      resolve(false);
    });
    socket.connect(port, host);
  });
}

async function waitForHttp(url, maxRetries = 40, delayMs = 500) {
  for (let i = 0; i < maxRetries; i++) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return true;
    } catch {
      // continua tentando
    }
    await new Promise((r) => setTimeout(r, delayMs));
  }
  return false;
}

async function startMongoIfNeeded() {
  const open = await isPortOpen(27017);
  if (open) {
    console.log("-> [MongoDB] Porta 27017 ativa. Utilizando instância local.");
    return;
  }

  const mongodExe = path.resolve(process.cwd(), "embedded-bin", "mongod.exe");
  if (!fs.existsSync(mongodExe)) {
    throw new Error(`mongod.exe não encontrado em ${mongodExe}`);
  }

  const dbDir = path.resolve(process.cwd(), "scratch", "mongodb-data");
  if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });

  console.log("-> [MongoDB] Iniciando mongod.exe embutido na porta 27017...");
  mongodProc = spawn(mongodExe, ["--dbpath", dbDir, "--port", "27017", "--bind_ip", "127.0.0.1"], {
    stdio: "ignore",
    detached: false,
  });

  let mongoReady = false;
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 400));
    if (await isPortOpen(27017)) {
      mongoReady = true;
      break;
    }
  }

  if (!mongoReady) {
    throw new Error("Falha ao inicializar MongoDB na porta 27017.");
  }
  console.log("-> [MongoDB] Instância embutida pronta para testes!");
}

async function startNextServer() {
  const isUp = await isPortOpen(TEST_PORT);
  if (isUp) {
    console.log(`-> [Next.js] Porta ${TEST_PORT} já em uso. Conectando diretamente...`);
    return;
  }

  console.log(`-> [Next.js] Iniciando servidor Next.js na porta ${TEST_PORT}...`);
  serverProc = spawn("npx", ["next", "start", "-p", String(TEST_PORT)], {
    shell: true,
    stdio: "pipe",
    env: {
      ...process.env,
      PORT: String(TEST_PORT),
      NODE_ENV: "production",
      MONGODB_URI: MONGO_URI,
    },
  });

  serverProc.stdout.on("data", (d) => {
    const s = d.toString();
    if (s.includes("Ready") || s.includes("started")) {
      // Servidor pronto
    }
  });

  serverProc.stderr.on("data", (d) => {
    // console.error("[Next stderr]", d.toString());
  });

  const ready = await waitForHttp(`${BASE_URL}/api/mobile/pairing?token=test_wait`, 50, 500);
  if (!ready) {
    throw new Error(`Servidor Next.js não respondeu a tempo na porta ${TEST_PORT}.`);
  }
  console.log(`-> [Next.js] Servidor pronto em ${BASE_URL}!`);
}

async function runTestSuite() {
  console.log("\n==================================================================");
  console.log("   INICIANDO TESTES E2E: ACESSO REMOTO CELULAR COM QR CODE");
  console.log("==================================================================\n");

  const mongo = new MongoClient(MONGO_URI);
  await mongo.connect();
  const db = mongo.db(MONGO_DB);

  // Garante organização de teste padrão
  const orgId = "org_adega_central";
  const org = await db.collection("organizations").findOne({ id: orgId });
  if (!org) {
    await db.collection("organizations").insertOne({
      id: orgId,
      name: "Adega Central Teste",
      slug: "adega-central-teste",
      email: "contato@adegacentral.com.br",
      created_at: new Date().toISOString(),
    });
  }

  let generatedToken = "";
  let sessionToken = "";
  let sessionId = "";

  // -------------------------------------------------------------------------
  // TESTE 1: Geração de Token Efêmero de Uso Único
  // -------------------------------------------------------------------------
  console.log("1. Testando POST /api/mobile/pairing (Geração de QR Code seguro)...");
  {
    const res = await fetch(`${BASE_URL}/api/mobile/pairing`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationId: orgId,
        userId: "usr_owner_01",
        publicUrl: "https://adegaflow-teste.trycloudflare.com",
      }),
    });

    assert.equal(res.status, 200, "POST /api/mobile/pairing deve retornar 200");
    const json = await res.json();
    assert.equal(json.success, true, "Geração de token deve ser bem-sucedida");
    assert.ok(json.token && json.token.length >= 24, "Token deve ter pelo menos 24 caracteres");
    assert.ok(json.pairingUrl.includes("/mobile/connect?token="), "pairingUrl deve apontar para /mobile/connect");
    assert.equal(json.remainingSeconds, 300, "Validade inicial deve ser de 300 segundos (5 min)");

    generatedToken = json.token;

    // Valida no banco se o registro foi salvo com used = false
    const tokenInDb = await db.collection("device_pairing_tokens").findOne({ token: generatedToken });
    assert.ok(tokenInDb, "Token deve estar registrado na coleção device_pairing_tokens");
    assert.equal(tokenInDb.used, false, "Token deve nascer com used: false");
    console.log("   -> Token gerado com sucesso:", generatedToken.slice(0, 10) + "...");
  }

  // -------------------------------------------------------------------------
  // TESTE 2: Validação Prévia do Token (Tela de Confirmação do Celular)
  // -------------------------------------------------------------------------
  console.log("\n2. Testando GET /api/mobile/pairing (Validação prévia do QR Code)...");
  {
    const res = await fetch(`${BASE_URL}/api/mobile/pairing?token=${generatedToken}`);
    assert.equal(res.status, 200, "GET /api/mobile/pairing deve retornar 200");
    const json = await res.json();
    assert.equal(json.success, true, "Validação deve retornar sucesso");
    assert.equal(json.organizationId, orgId, "Organization ID deve corresponder");
    console.log("   -> Validação pré-conexão confirmada para:", json.organizationName);
  }

  // -------------------------------------------------------------------------
  // TESTE 3: Consumo Atômico do Token e Criação da Sessão Móvel
  // -------------------------------------------------------------------------
  console.log("\n3. Testando PUT /api/mobile/pairing (Consumo atômico de uso único)...");
  {
    const res = await fetch(`${BASE_URL}/api/mobile/pairing`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: generatedToken,
        deviceName: "iPhone 15 Pro do Proprietário (Teste E2E)",
      }),
    });

    assert.equal(res.status, 200, "PUT /api/mobile/pairing deve retornar 200");
    const json = await res.json();
    assert.equal(json.success, true, "Conexão deve ser bem-sucedida");
    assert.ok(json.sessionToken && json.sessionToken.length >= 32, "Deve retornar sessionToken criptográfico");
    assert.equal(json.device.deviceName, "iPhone 15 Pro do Proprietário (Teste E2E)");

    sessionToken = json.sessionToken;
    sessionId = json.device.id;

    // Verifica no banco se o token foi marcado como used: true
    const updatedToken = await db.collection("device_pairing_tokens").findOne({ token: generatedToken });
    assert.equal(updatedToken.used, true, "Token consumido deve estar com used: true");
    assert.ok(updatedToken.used_at, "Token consumido deve registrar used_at");

    // Verifica se a sessão do dispositivo foi gravada no banco
    const sessionInDb = await db.collection("device_sessions").findOne({ id: sessionId });
    assert.ok(sessionInDb, "Sessão deve estar persistida em device_sessions");
    assert.equal(sessionInDb.status, "ACTIVE", "Status da nova sessão deve ser ACTIVE");

    // Verifica log de auditoria
    const auditLog = await db.collection("audit_logs").findOne({
      organization_id: orgId,
      action: "DEVICE_CONNECTED",
      entity_id: sessionId,
    });
    assert.ok(auditLog, "Deve registrar auditoria imutável DEVICE_CONNECTED");
    console.log("   -> Sessão móvel criada com sucesso. Session ID:", sessionId);
  }

  // -------------------------------------------------------------------------
  // TESTE 4: Tentativa de Reuso do Mesmo Token (Single-Use Rejection)
  // -------------------------------------------------------------------------
  console.log("\n4. Testando Rejeição de Reuso de QR Code já utilizado...");
  {
    const res = await fetch(`${BASE_URL}/api/mobile/pairing`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: generatedToken,
        deviceName: "Dispositivo Invasor Clonado",
      }),
    });

    assert.equal(res.status, 400, "Tentativa de reuso deve retornar status 400");
    const json = await res.json();
    assert.equal(json.success, false, "Tentativa de reuso não deve ser autorizada");
    console.log("   -> Tentativa de reuso barrada com sucesso:", json.error);
  }

  // -------------------------------------------------------------------------
  // TESTE 5: Rejeição de Token Expirado (> 5 minutos)
  // -------------------------------------------------------------------------
  console.log("\n5. Testando Rejeição de Token Expirado...");
  {
    const expiredToken = "token_expirado_antigo_1234567890123456";
    await db.collection("device_pairing_tokens").insertOne({
      id: "pair-expired-test",
      token: expiredToken,
      organization_id: orgId,
      user_id: "usr_test",
      user_name: "Proprietário",
      created_at: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
      expires_at: new Date(Date.now() - 5 * 60 * 1000).toISOString(), // expirou há 5 min
      used: false,
    });

    const res = await fetch(`${BASE_URL}/api/mobile/pairing?token=${expiredToken}`);
    assert.equal(res.status, 410, "Token expirado deve retornar status 410 (Gone)");
    const json = await res.json();
    assert.equal(json.expired, true, "Payload deve indicar expirado");
    console.log("   -> Token expirado barrado com sucesso com código 410!");
  }

  // -------------------------------------------------------------------------
  // TESTE 6: Consulta ao Dashboard Móvel com Bearer Token
  // -------------------------------------------------------------------------
  console.log("\n6. Testando GET /api/mobile/dashboard com sessão remota autorizada...");
  {
    const res = await fetch(`${BASE_URL}/api/mobile/dashboard`, {
      headers: {
        Authorization: `Bearer ${sessionToken}`,
      },
    });

    assert.equal(res.status, 200, "Dashboard móvel deve retornar 200");
    const json = await res.json();
    assert.equal(json.success, true, "Dashboard deve responder success: true");
    assert.ok(json.today !== undefined, "Deve conter métricas de hoje");
    assert.ok(json.month !== undefined, "Deve conter métricas do mês");
    assert.ok(json.cashRegister !== undefined, "Deve conter status do caixa físico");
    assert.ok(json.stockAlerts !== undefined, "Deve conter alertas de estoque");
    console.log("   -> Dashboard móvel carregado! Faturamento hoje:", json.today.totalSales);
  }

  // -------------------------------------------------------------------------
  // TESTE 7: Consulta ao Estoque Móvel em Tempo Real
  // -------------------------------------------------------------------------
  console.log("\n7. Testando GET /api/mobile/stock com sessão móvel...");
  {
    const res = await fetch(`${BASE_URL}/api/mobile/stock?status=ALL`, {
      headers: {
        Authorization: `Bearer ${sessionToken}`,
      },
    });

    assert.equal(res.status, 200, "Estoque móvel deve retornar 200");
    const json = await res.json();
    assert.equal(json.success, true, "Estoque deve responder success: true");
    assert.ok(Array.isArray(json.products), "Deve retornar array de produtos");
    console.log(`   -> Estoque móvel consultado! Total de produtos: ${json.products.length}`);
  }

  // -------------------------------------------------------------------------
  // TESTE 8: Consulta ao Financeiro Móvel
  // -------------------------------------------------------------------------
  console.log("\n8. Testando GET /api/mobile/financial (período today)...");
  {
    const res = await fetch(`${BASE_URL}/api/mobile/financial?period=today`, {
      headers: {
        Authorization: `Bearer ${sessionToken}`,
      },
    });

    assert.equal(res.status, 200, "Financeiro móvel deve retornar 200");
    const json = await res.json();
    assert.equal(json.success, true, "Financeiro deve responder success: true");
    assert.ok(json.summary.methods !== undefined, "Deve conter desdobramento por métodos");
    console.log("   -> Financeiro móvel consultado com sucesso!");
  }

  // -------------------------------------------------------------------------
  // TESTE 9: Listagem de Dispositivos Conectados
  // -------------------------------------------------------------------------
  console.log("\n9. Testando GET /api/mobile/devices (Segurança de credenciais)...");
  {
    const res = await fetch(`${BASE_URL}/api/mobile/devices?organizationId=${orgId}`, {
      headers: {
        Authorization: `Bearer ${sessionToken}`,
      },
    });

    assert.equal(res.status, 200, "Listagem de dispositivos deve retornar 200");
    const json = await res.json();
    assert.equal(json.success, true);
    assert.ok(Array.isArray(json.devices), "Deve retornar lista de dispositivos");

    // Garante que session_token NUNCA seja vazado na listagem!
    for (const dev of json.devices) {
      assert.equal(dev.session_token, undefined, "session_token NUNCA pode ser exposto!");
    }
    console.log(`   -> Dispositivos listados com segurança (${json.devices.length} conectados, tokens ocultados).`);
  }

  // -------------------------------------------------------------------------
  // TESTE 10: Revogação Imediata de Sessão de Celular
  // -------------------------------------------------------------------------
  console.log("\n10. Testando DELETE /api/mobile/devices (Revogação imediata de acesso)...");
  {
    const res = await fetch(`${BASE_URL}/api/mobile/devices`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationId: orgId,
        sessionId: sessionId,
        userId: "usr_owner_01",
      }),
    });

    assert.equal(res.status, 200, "Revogação deve retornar status 200");
    const json = await res.json();
    assert.equal(json.success, true, "Revogação deve ser confirmada");

    // Valida se o status mudou para REVOKED no banco
    const sessionInDb = await db.collection("device_sessions").findOne({ id: sessionId });
    assert.equal(sessionInDb.status, "REVOKED", "Status no banco deve ser REVOKED");

    // Valida se foi registrado log de auditoria
    const revokeLog = await db.collection("audit_logs").findOne({
      organization_id: orgId,
      action: "DEVICE_REVOKED",
      entity_id: sessionId,
    });
    assert.ok(revokeLog, "Log de auditoria DEVICE_REVOKED deve existir");

    // Testa se o dispositivo revogado é imediatamente barrado no dashboard
    const testBlocked = await fetch(`${BASE_URL}/api/mobile/dashboard`, {
      headers: {
        Authorization: `Bearer ${sessionToken}`,
      },
    });

    assert.equal(testBlocked.status, 401, "Dispositivo revogado deve receber 401 Unauthorized");
    const blockedJson = await testBlocked.json();
    assert.equal(blockedJson.revoked, true, "Resposta deve conter revoked: true");
    console.log("   -> Dispositivo revogado e imediatamente bloqueado com sucesso (HTTP 401)!");
  }

  await mongo.close();

  console.log("\n==================================================================");
  console.log("🎉 TODOS OS 10 TESTES DE ACESSO REMOTO CELULAR PASSARAM COM SUCESSO!");
  console.log("==================================================================\n");
}

async function cleanup() {
  if (serverProc) {
    try {
      serverProc.kill("SIGKILL");
    } catch {}
  }
  if (mongodProc) {
    try {
      mongodProc.kill("SIGKILL");
    } catch {}
  }
}

async function main() {
  try {
    await startMongoIfNeeded();
    await startNextServer();
    await runTestSuite();
    await cleanup();
    process.exit(0);
  } catch (err) {
    console.error("\n❌ ERRO NA EXECUÇÃO DOS TESTES E2E:", err);
    await cleanup();
    process.exit(1);
  }
}

main();
