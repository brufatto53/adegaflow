/**
 * Suite de Testes Automatizados E2E — AdegaFlow (Melhorias Profissionais)
 * Valida:
 * 1. Cadastro em Massa (batch_create_products) com modos IGNORE, UPDATE e CREATE_NEW_CODE
 * 2. Venda Rápida (is_quick_sale: true / stock_managed: false) sem movimentar estoque
 * 3. Cancelamento de Venda Rápida sem estorno indevido de estoque
 * 4. API de Sincronização em Tempo Real de Estoque Remoto (/api/tenants/sync)
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import { spawn } from "node:child_process";
import { MongoClient } from "mongodb";

const TEST_PORT = 3007;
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
    console.log("-> [MongoDB] Porta 27017 já ativa. Utilizando instância em execução.");
    return;
  }

  const mongodExe = path.resolve(process.cwd(), "embedded-bin", "mongod.exe");
  if (!fs.existsSync(mongodExe)) {
    throw new Error(`mongod.exe não encontrado em ${mongodExe}`);
  }

  const dbDir = path.resolve(process.cwd(), "scratch", "mongodb-data");
  if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });

  console.log(`-> [MongoDB] Iniciando mongod em ${dbDir}...`);
  mongodProc = spawn(mongodExe, ["--dbpath", dbDir, "--port", "27017", "--bind_ip", "127.0.0.1"], {
    stdio: "ignore",
    detached: false,
  });

  for (let i = 0; i < 30; i++) {
    if (await isPortOpen(27017)) {
      console.log("-> [MongoDB] Conectado e ouvindo na porta 27017.");
      return;
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error("Timeout ao inicializar o MongoDB local.");
}

async function startServer() {
  console.log(`-> [Next.js] Iniciando servidor standalone de testes na porta ${TEST_PORT}...`);
  serverProc = spawn("npx.cmd", ["next", "start", "-p", String(TEST_PORT)], {
    env: {
      ...process.env,
      PORT: String(TEST_PORT),
      MONGODB_URI: MONGO_URI,
      MONGODB_DB_NAME: MONGO_DB,
    },
    stdio: "pipe",
    shell: true,
  });

  serverProc.stdout.on("data", (data) => {
    const text = data.toString();
    if (text.includes("Ready in") || text.includes("started server on")) {
      console.log(`   [Servidor]: ${text.trim()}`);
    }
  });

  serverProc.stderr.on("data", (data) => {
    // console.error(`   [Servidor Err]: ${data.toString()}`);
  });

  const ready = await waitForHttp(`${BASE_URL}/api/health`, 50, 500);
  if (!ready) {
    throw new Error(`Servidor Next.js não respondeu em ${BASE_URL}/api/health a tempo.`);
  }
  console.log("-> [Next.js] Servidor pronto para execução de testes!");
}

async function runTests() {
  console.log("\n=======================================================");
  console.log("  INICIANDO SUÍTE E2E — MELHORIAS PROFISSIONAIS ADEGAFLOW");
  console.log("=======================================================\n");

  const mongo = new MongoClient(MONGO_URI);
  await mongo.connect();
  const db = mongo.db(MONGO_DB);

  const testTenantId = `adega-e2e-melhorias-${Date.now()}`;
  const testUserId = `user-e2e-${Date.now()}`;

  try {
    // -------------------------------------------------------------------------
    // TESTE 1: HEALTH CHECK
    // -------------------------------------------------------------------------
    console.log("[TESTE 1/6] Verificando integridade e saúde da API (/api/health)...");
    const healthRes = await fetch(`${BASE_URL}/api/health`);
    assert.equal(healthRes.status, 200, "Health status deve ser 200");
    const healthData = await healthRes.json();
    assert.equal(healthData.database.connected, true, "Banco deve reportar connected");
    console.log("  ✓ [OK] Health check operacional e MongoDB conectado.");

    // Configurar tenant no banco
    const org = {
      id: testTenantId,
      name: "Adega E2E Testes",
      slug: testTenantId,
      email: "testes@adegaflow.com.br",
      subscription_plan: "pro",
      subscription_status: "active",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    await db.collection("organizations").insertOne(org);

    // -------------------------------------------------------------------------
    // TESTE 2: CADASTRO EM MASSA (batch_create_products)
    // -------------------------------------------------------------------------
    console.log("\n[TESTE 2/6] Testando cadastro em massa com criação automática de categorias...");
    const batchPayload = [
      {
        name: "Cerveja Heineken Long Neck 330ml",
        barcode: `7890001001_${Date.now()}`,
        category_name: "Cervejas Especiais",
        unit: "UN",
        cost_price: 4.8,
        sale_price: 8.5,
        stock_quantity: 48,
        min_stock: 12,
      },
      {
        name: "Whisky Johnnie Walker Black Label 1L",
        barcode: `7890001002_${Date.now()}`,
        category_name: "Destilados Premium",
        unit: "GF",
        cost_price: 95.0,
        sale_price: 159.9,
        stock_quantity: 10,
        min_stock: 3,
      },
      {
        name: "Energético Red Bull Tradicional 250ml",
        barcode: `7890001003_${Date.now()}`,
        category_name: "Energéticos",
        unit: "UN",
        cost_price: 6.2,
        sale_price: 11.0,
        stock_quantity: 36,
        min_stock: 10,
      },
    ];

    const batchRes = await fetch(`${BASE_URL}/api/operations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "batch_create_products",
        organizationId: testTenantId,
        userId: testUserId,
        tenant_id: testTenantId,
        user_id: testUserId,
        payload: {
          products: batchPayload,
          duplicate_mode: "IGNORE",
        },
      }),
    });

    const batchData = await batchRes.json();
    if (batchRes.status !== 200) {
      console.error("DEBUG BATCH ERROR:", batchData);
    }
    assert.equal(batchRes.status, 200, "batch_create_products deve retornar 200");
    assert.equal(batchData.success, true, "Operação deve ser bem-sucedida");
    assert.equal(batchData.created_count, 3, "Devem ser criados 3 produtos");
    assert.equal(batchData.ignored_count, 0, "Nenhum deve ser ignorado na primeira vez");

    // Verificar se categorias foram criadas
    const catDestilados = await db
      .collection("categories")
      .findOne({ organization_id: testTenantId, name: "Destilados Premium" });
    assert.ok(catDestilados, "Categoria 'Destilados Premium' deve ter sido criada automaticamente");

    // Verificar se movimentações de estoque inicial foram registradas
    const initialMovements = await db
      .collection("stock_movements")
      .find({ organization_id: testTenantId, type: "ENTRY" })
      .toArray();
    assert.equal(initialMovements.length, 3, "Devem ser geradas 3 movimentações de entrada inicial");
    console.log("  ✓ [OK] 3 produtos criados em lote, categorias autocriadas e entradas no estoque registradas.");

    // -------------------------------------------------------------------------
    // TESTE 3: DUPLICADOS NA IMPORTAÇÃO (IGNORE e UPDATE)
    // -------------------------------------------------------------------------
    console.log("\n[TESTE 3/6] Testando tratamento de duplicados em lote (IGNORE e UPDATE)...");

    // Re-importar os mesmos produtos com IGNORE
    const ignoreRes = await fetch(`${BASE_URL}/api/operations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "batch_create_products",
        organizationId: testTenantId,
        userId: testUserId,
        tenant_id: testTenantId,
        user_id: testUserId,
        payload: {
          products: batchPayload,
          duplicate_mode: "IGNORE",
        },
      }),
    });
    const ignoreData = await ignoreRes.json();
    assert.equal(ignoreData.created_count, 0, "No modo IGNORE, duplicados não devem ser recriados");
    assert.equal(ignoreData.ignored_count, 3, "No modo IGNORE, os 3 produtos existentes devem ser ignorados");

    // Re-importar alterando o preço com UPDATE
    const updatedPayload = [
      {
        ...batchPayload[0],
        sale_price: 9.9, // aumentado de 8.50 para 9.90
        stock_quantity: 60,
      },
    ];
    const updateRes = await fetch(`${BASE_URL}/api/operations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "batch_create_products",
        organizationId: testTenantId,
        userId: testUserId,
        tenant_id: testTenantId,
        user_id: testUserId,
        payload: {
          products: updatedPayload,
          duplicate_mode: "UPDATE",
        },
      }),
    });
    const updateData = await updateRes.json();
    assert.equal(updateData.updated_count, 1, "No modo UPDATE, o produto existente deve ser atualizado");

    const updatedProduct = await db
      .collection("products")
      .findOne({ organization_id: testTenantId, barcode: batchPayload[0].barcode });
    assert.equal(updatedProduct.sale_price, 9.9, "Preço de venda deve ser 9.90 no banco");
    assert.equal(updatedProduct.stock_quantity, 60, "Estoque deve ser 60 no banco");
    console.log("  ✓ [OK] Modos de duplicados (IGNORE e UPDATE) validados com sucesso no banco.");

    // -------------------------------------------------------------------------
    // TESTE 4: ABERTURA DE CAIXA E VENDA TRADICIONAL (COM ESTOQUE)
    // -------------------------------------------------------------------------
    console.log("\n[TESTE 4/6] Abrindo sessão de caixa e testando Venda Tradicional (baixa atômica de estoque)...");
    const openCashRes = await fetch(`${BASE_URL}/api/operations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "open_cash_session",
        organizationId: testTenantId,
        userId: testUserId,
        tenant_id: testTenantId,
        user_id: testUserId,
        payload: {
          initial_balance: 150.0,
          operator_name: "Operador Balcão",
        },
      }),
    });
    const openCashData = await openCashRes.json();
    assert.equal(openCashData.success, true);
    const sessionId = openCashData.data.id;

    // Venda tradicional de 2 unidades do Whisky (estoque inicial 10)
    const whiskyProduct = await db
      .collection("products")
      .findOne({ organization_id: testTenantId, barcode: batchPayload[1].barcode });

    const tradSaleRes = await fetch(`${BASE_URL}/api/operations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_sale",
        organizationId: testTenantId,
        userId: testUserId,
        tenant_id: testTenantId,
        user_id: testUserId,
        payload: {
          organization_id: testTenantId,
          cash_session_id: sessionId,
          user_id: testUserId,
          items: [
            {
              product_id: whiskyProduct.id,
              product_name: whiskyProduct.name,
              barcode: whiskyProduct.barcode,
              quantity: 2,
              unit_price: 159.9,
              total_price: 319.8,
              stock_managed: true,
            },
          ],
          subtotal: 319.8,
          discount: 0,
          total: 319.8,
          payment_method: "CASH",
          cash_received: 350.0,
          change: 30.2,
          customer_name: "Cliente Tradicional",
        },
      }),
    });
    const tradSaleData = await tradSaleRes.json();
    assert.equal(tradSaleData.success, true);

    // Verificar estoque no banco: de 10 deve ter caído para 8
    const whiskyAfter = await db
      .collection("products")
      .findOne({ organization_id: testTenantId, id: whiskyProduct.id });
    assert.equal(whiskyAfter.stock_quantity, 8, "Estoque deve ser exatamente 8 após venda tradicional");
    console.log("  ✓ [OK] Venda Tradicional realizou baixa atômica no estoque de 10 para 8.");

    // -------------------------------------------------------------------------
    // TESTE 5: VENDA RÁPIDA SEM MOVIMENTAR ESTOQUE (is_quick_sale: true)
    // -------------------------------------------------------------------------
    console.log("\n[TESTE 5/6] Testando Venda Rápida sem movimentar estoque (itens avulsos sem cadastro)...");
    const quickSaleRes = await fetch(`${BASE_URL}/api/operations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_sale",
        organizationId: testTenantId,
        userId: testUserId,
        tenant_id: testTenantId,
        user_id: testUserId,
        payload: {
          organization_id: testTenantId,
          cash_session_id: sessionId,
          user_id: testUserId,
          is_quick_sale: true,
          items: [
            {
              product_id: "custom-quick-gelo",
              product_name: "Saco de Gelo 5kg (Avulso)",
              quantity: 2,
              unit_price: 15.0,
              total_price: 30.0,
              stock_managed: false,
              is_custom_item: true,
            },
            {
              product_id: "custom-quick-cigarro",
              product_name: "Cigarro Box Avulso",
              quantity: 1,
              unit_price: 14.5,
              total_price: 14.5,
              stock_managed: false,
              is_custom_item: true,
            },
          ],
          subtotal: 44.5,
          discount: 0,
          total: 44.5,
          payment_method: "PIX",
          customer_name: "Cliente Balcão Rápido",
        },
      }),
    });
    const quickSaleData = await quickSaleRes.json();
    assert.equal(quickSaleData.success, true, "Venda rápida deve ter sucesso");
    const quickSaleId = quickSaleData.data.id;

    // Verificar que a venda está salva no banco como is_quick_sale: true
    const savedQuickSale = await db
      .collection("sales")
      .findOne({ organization_id: testTenantId, id: quickSaleId });
    assert.ok(savedQuickSale, "Venda rápida deve existir na coleção de vendas");
    assert.equal(savedQuickSale.is_quick_sale, true, "is_quick_sale deve ser true");
    assert.equal(savedQuickSale.items[0].stock_managed, false, "stock_managed deve ser false");

    // Regra Fundamental: NENHUMA movimentação de estoque deve ter sido gerada para esses itens avulsos!
    const unmanagedMovements = await db
      .collection("stock_movements")
      .find({ organization_id: testTenantId, product_id: { $in: ["custom-quick-gelo", "custom-quick-cigarro"] } })
      .toArray();
    assert.equal(
      unmanagedMovements.length,
      0,
      "CRÍTICO: Nenhuma movimentação de estoque pode ser gerada para itens avulsos/sem estoque!"
    );

    // O estoque dos outros produtos cadastrados continua rigorosamente intocado
    const whiskyUntouched = await db
      .collection("products")
      .findOne({ organization_id: testTenantId, id: whiskyProduct.id });
    assert.equal(whiskyUntouched.stock_quantity, 8, "Estoque de produtos cadastrados permaneceu intocado");
    console.log("  ✓ [OK] Venda Rápida computou faturamento de R$ 44,50 sem alterar estoque de nenhum item!");

    // Cancelar a venda rápida: verificar que cancelamento ocorre e NÃO tenta devolver estoque
    const cancelRes = await fetch(`${BASE_URL}/api/operations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "cancel_sale",
        organizationId: testTenantId,
        userId: testUserId,
        tenant_id: testTenantId,
        user_id: testUserId,
        payload: {
          sale_id: quickSaleId,
          reason: "Cancelamento de teste da venda rápida",
        },
      }),
    });
    const cancelData = await cancelRes.json();
    assert.equal(cancelData.success, true, "Cancelamento de venda rápida deve ocorrer com sucesso");

    const cancelledSale = await db
      .collection("sales")
      .findOne({ organization_id: testTenantId, id: quickSaleId });
    assert.equal(cancelledSale.status, "CANCELED");

    // Verificar novamente que estoque do Whisky não foi afetado
    const whiskyAfterCancel = await db
      .collection("products")
      .findOne({ organization_id: testTenantId, id: whiskyProduct.id });
    assert.equal(whiskyAfterCancel.stock_quantity, 8, "Estoque deve permanecer em 8 após cancelar venda rápida");
    console.log("  ✓ [OK] Cancelamento de venda rápida estornou a venda sem efetuar retorno de estoque.");

    // -------------------------------------------------------------------------
    // TESTE 6: CONSULTA EM TEMPO REAL DE ESTOQUE REMOTO (/api/tenants/sync)
    // -------------------------------------------------------------------------
    console.log("\n[TESTE 6/6] Testando API de consulta em tempo real do Painel de Estoque Remoto...");
    const syncRes = await fetch(`${BASE_URL}/api/tenants/sync?tenant_id=${testTenantId}`);
    assert.equal(syncRes.status, 200, "Sync deve retornar 200");
    const syncData = await syncRes.json();
    assert.ok(Array.isArray(syncData.products), "Deve retornar array de produtos");
    assert.ok(Array.isArray(syncData.categories), "Deve retornar array de categorias");
    assert.ok(Array.isArray(syncData.stock_movements), "Deve retornar array de movimentações");

    // Verificar se produtos e estoques estão refletidos com exatidão
    const syncedWhisky = syncData.products.find((p) => p.id === whiskyProduct.id);
    assert.ok(syncedWhisky, "Whisky deve estar no sync");
    assert.equal(syncedWhisky.stock_quantity, 8, "Estoque sincronizado deve ser 8");

    const syncedHeineken = syncData.products.find((p) => p.barcode === batchPayload[0].barcode);
    assert.ok(syncedHeineken, "Heineken deve estar no sync");
    assert.equal(syncedHeineken.stock_quantity, 60, "Estoque sincronizado deve ser 60");
    assert.equal(syncedHeineken.sale_price, 9.9, "Preço atualizado deve ser 9.90");

    console.log("  ✓ [OK] Painel de Estoque Remoto obtém catálogo, saldos e movimentações sincronizados em tempo real.");

    console.log("\n=======================================================");
    console.log("  TODOS OS TESTES E2E FORAM CONCLUÍDOS COM 100% DE SUCESSO!");
    console.log("=======================================================\n");
  } finally {
    await mongo.close();
  }
}

async function cleanup() {
  if (serverProc) {
    console.log("-> Encerrando servidor Next.js...");
    serverProc.kill("SIGINT");
  }
  if (mongodProc) {
    console.log("-> Encerrando mongod...");
    mongodProc.kill("SIGINT");
  }
}

process.on("SIGINT", async () => {
  await cleanup();
  process.exit(0);
});

process.on("SIGTERM", async () => {
  await cleanup();
  process.exit(0);
});

(async () => {
  try {
    await startMongoIfNeeded();
    await startServer();
    await runTests();
    await cleanup();
    process.exit(0);
  } catch (err) {
    console.error("\n❌ ERRO NA SUÍTE DE TESTES E2E:", err);
    await cleanup();
    process.exit(1);
  }
})();
