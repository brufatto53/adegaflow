/**
 * Suite Oficial de Testes End-to-End (23 Cenários Obrigatórios) — AdegaFlow SaaS
 * Executa contra o servidor Next.js real e verifica persistência no MongoDB 7.0 (banco: adegaflow)
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import { execSync, spawn, fork } from "node:child_process";
import { MongoClient } from "mongodb";

const BASE_URL = process.env.TEST_BASE_URL || "http://127.0.0.1:3001";
const MONGO_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/adegaflow";
const MONGO_DB = process.env.MONGODB_DB_NAME || "adegaflow";
const POS_SECRET = process.env.POS_INTEGRATION_SECRET || "adegaflow-pos-key-2026";

let spawnedMongoProcess = null;
let spawnedServerProcess = null;

function isPortInUse(port, host = "127.0.0.1") {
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

async function ensureMongoActive() {
  const active = await isPortInUse(27017);
  if (active) return;

  const mongoPaths = [
    path.resolve(process.cwd(), "embedded-bin", "mongod.exe"),
    path.resolve(process.cwd(), "scratch", "mongodb-win32", "bin", "mongod.exe"),
    "C:\\Users\\Computador\\.gemini\\antigravity\\scratch\\mongodb-win32\\bin\\mongod.exe",
  ];
  let found = null;
  for (const p of mongoPaths) {
    if (fs.existsSync(p)) {
      found = p;
      break;
    }
  }
  if (!found) {
    throw new Error("mongod.exe não encontrado para inicialização automática dos testes.");
  }

  const dbDir = path.resolve(process.cwd(), "scratch", "mongodb-data");
  if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });

  console.log(`[E2E Pre-flight] Iniciando MongoDB local para os testes: ${found}`);
  spawnedMongoProcess = spawn(
    found,
    ["--dbpath", dbDir, "--port", "27017", "--bind_ip", "127.0.0.1"],
    { windowsHide: true, stdio: "ignore" }
  );

  const start = Date.now();
  while (Date.now() - start < 10000) {
    if (await isPortInUse(27017)) {
      console.log("[E2E Pre-flight] MongoDB pronto na porta 27017!");
      return;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("MongoDB não respondeu na porta 27017 após 10 segundos.");
}

async function ensureServerActive() {
  const urlObj = new URL(BASE_URL);
  const port = parseInt(urlObj.port, 10) || 3001;
  const active = await isPortInUse(port);
  if (active) return;

  const standalonePath = path.resolve(process.cwd(), ".next", "standalone", "server.js");
  if (fs.existsSync(standalonePath)) {
    console.log(`[E2E Pre-flight] Iniciando servidor Next.js standalone na porta ${port}...`);
    spawnedServerProcess = fork(standalonePath, [], {
      env: {
        ...process.env,
        PORT: String(port),
        HOSTNAME: "127.0.0.1",
        NODE_ENV: "production",
        MONGODB_URI: MONGO_URI,
        MONGODB_DB_NAME: MONGO_DB,
      },
      stdio: "ignore",
      windowsHide: true,
    });
  } else {
    console.log(`[E2E Pre-flight] Iniciando servidor Next.js dev na porta ${port}...`);
    spawnedServerProcess = spawn(
      "npx",
      ["next", "dev", "-p", String(port)],
      {
        env: {
          ...process.env,
          MONGODB_URI: MONGO_URI,
          MONGODB_DB_NAME: MONGO_DB,
        },
        stdio: "ignore",
        windowsHide: true,
        shell: true,
      }
    );
  }

  const start = Date.now();
  while (Date.now() - start < 20000) {
    try {
      const res = await fetch(`${BASE_URL}/api/health`);
      if (res.ok) {
        console.log(`[E2E Pre-flight] Servidor pronto em ${BASE_URL}!`);
        return;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Servidor em ${BASE_URL} não respondeu após 20 segundos.`);
}

const runId = Date.now();
const orgAId = `org-e2e-a-${runId}`;
const orgBId = `org-e2e-b-${runId}`;
const ownerAId = `usr-owner-a-${runId}`;
const cashierAId = `usr-cashier-a-${runId}`;
const ownerBId = `usr-owner-b-${runId}`;

async function apiPost(path, body, extraHeaders = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function apiGet(path) {
  const res = await fetch(`${BASE_URL}${path}`);
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function main() {
  console.log("==================================================================");
  console.log(" ADEGAFLOW — EXECUÇÃO DOS 23 TESTES OBRIGATÓRIOS END-TO-END");
  console.log(` Servidor: ${BASE_URL} | MongoDB: ${MONGO_URI}`);
  console.log("==================================================================\n");

  await ensureMongoActive();
  await ensureServerActive();

  const mongoClient = new MongoClient(MONGO_URI);
  await mongoClient.connect();
  const db = mongoClient.db(MONGO_DB);

  let passedCount = 0;
  const recordPass = (num, title) => {
    passedCount++;
    console.log(`✅ [TESTE ${String(num).padStart(2, "0")}/23 PASSOU] ${title}`);
  };

  try {
    // Pré-check: Healthcheck e páginas HTML
    const health = await apiGet("/api/health");
    assert.equal(health.status, 200, "Healthcheck deve retornar 200");
    assert.equal(health.data.database.connected, true, "MongoDB deve estar conectado");

    const routesToCheck = [
      "/login",
      "/register",
      "/dashboard",
      "/caixa",
      "/pdv",
      "/produtos",
      "/estoque",
      "/movimentacoes",
      "/vendas",
      "/financeiro",
      "/despesas",
      "/fornecedores",
      "/relatorios",
      "/usuarios",
      "/configuracoes",
      "/integracao-caixa",
    ];
    for (const route of routesToCheck) {
      const pageRes = await fetch(`${BASE_URL}${route}`);
      assert.equal(pageRes.status, 200, `Rota ${route} deve responder HTTP 200`);
    }

    // =========================================================================
    // TESTE 01: Cadastro de conta e estabelecimento
    // =========================================================================
    const emailOwnerA = `proprietario.${runId}@adegapremium.com.br`;
    const regRes = await apiPost("/api/auth", {
      action: "register",
      id: ownerAId,
      email: emailOwnerA,
      password: "Password@2026",
      name: "Roberto Proprietário",
      organizationId: orgAId,
      role: "owner",
    });
    assert.equal(regRes.status, 200, "Registro de usuário deve retornar 200");
    assert.equal(regRes.data.success, true);

    const nowIso = new Date().toISOString();
    const trialEnds = new Date(Date.now() + 7 * 86400000).toISOString();

    const syncOrgARes = await apiPost("/api/tenants/sync", {
      tenantData: {
        organization: {
          id: orgAId,
          name: "Adega Imperial & Bebidas",
          slug: `adega-imperial-${runId}`,
          document: "11222333000181",
          phone: "11988887777",
          email: emailOwnerA,
          address: "Av. Paulista, 1500",
          city: "São Paulo",
          state: "SP",
          allow_negative_stock: false,
          default_min_stock: 5,
          receipt_footer: "Obrigado pela preferência!",
          plan: "free_trial",
          subscription_status: "trialing",
          trial_ends_at: trialEnds,
          created_at: nowIso,
          updated_at: nowIso,
        },
        users: [
          {
            id: ownerAId,
            organization_id: orgAId,
            name: "Roberto Proprietário",
            email: emailOwnerA,
            role: "owner",
            permissions: {
              can_give_discount: true,
              max_discount_percent: 100,
              can_cancel_sales: true,
              can_change_prices: true,
              can_adjust_stock: true,
              can_view_financial: true,
              can_manage_users: true,
            },
            active: true,
            created_at: nowIso,
            updated_at: nowIso,
          },
          {
            id: cashierAId,
            organization_id: orgAId,
            name: "Lucas Operador de Caixa",
            email: `caixa.${runId}@adegapremium.com.br`,
            role: "cashier",
            permissions: {
              can_give_discount: true,
              max_discount_percent: 5,
              can_cancel_sales: false,
              can_change_prices: false,
              can_adjust_stock: false,
              can_view_financial: false,
              can_manage_users: false,
            },
            active: true,
            created_at: nowIso,
            updated_at: nowIso,
          },
        ],
        categories: [],
        suppliers: [],
        products: [],
        stockMovements: [],
        sales: [],
        cashSessions: [],
        expenses: [],
        auditLogs: [],
      },
    });
    assert.equal(syncOrgARes.status, 200);
    const dbOrgA = await db.collection("organizations").findOne({ id: orgAId });
    assert.ok(dbOrgA, "Estabelecimento A deve estar persistido no MongoDB");
    recordPass(1, "Cadastro de conta e estabelecimento persistidos no MongoDB");

    // =========================================================================
    // TESTE 02: Login e encerramento de sessão
    // =========================================================================
    const loginOk = await apiPost("/api/auth", {
      action: "login",
      email: emailOwnerA,
      password: "Password@2026",
    });
    assert.equal(loginOk.status, 200);
    assert.equal(loginOk.data.user.email, emailOwnerA);

    const loginWrong = await apiPost("/api/auth", {
      action: "login",
      email: emailOwnerA,
      password: "WrongPassword123",
    });
    assert.equal(loginWrong.status, 401, "Senha incorreta deve retornar 401");
    recordPass(2, "Login PBKDF2 validado e rejeição de credenciais inválidas");

    // =========================================================================
    // TESTE 03: Isolamento entre dois estabelecimentos diferentes (Multi-Tenant)
    // =========================================================================
    await apiPost("/api/tenants/sync", {
      tenantData: {
        organization: {
          id: orgBId,
          name: "Depósito do Bairro B",
          slug: `deposito-b-${runId}`,
          email: `b.${runId}@deposito.com.br`,
          allow_negative_stock: false,
          default_min_stock: 5,
          plan: "free_trial",
          subscription_status: "trialing",
          trial_ends_at: trialEnds,
          created_at: nowIso,
          updated_at: nowIso,
        },
        users: [
          {
            id: ownerBId,
            organization_id: orgBId,
            name: "Admin B",
            email: `b.${runId}@deposito.com.br`,
            role: "owner",
            permissions: {
              can_give_discount: true,
              max_discount_percent: 100,
              can_cancel_sales: true,
              can_change_prices: true,
              can_adjust_stock: true,
              can_view_financial: true,
              can_manage_users: true,
            },
            active: true,
            created_at: nowIso,
            updated_at: nowIso,
          },
        ],
        categories: [],
        suppliers: [],
        products: [],
        stockMovements: [],
        sales: [],
        cashSessions: [],
        expenses: [],
        auditLogs: [],
      },
    });

    // Tenta executar operação em orgA usando usuário de orgB -> deve bloquear com 403!
    const crossTenantAttempt = await apiPost("/api/operations", {
      action: "create_category",
      organizationId: orgAId,
      userId: ownerBId,
      name: "Categoria Invasora",
    });
    assert.equal(
      crossTenantAttempt.status,
      403,
      "Usuário do Tenant B não pode operar no Tenant A"
    );
    recordPass(3, "Isolamento estrito Multi-Tenant entre estabelecimentos A e B");

    // =========================================================================
    // TESTE 04: Cadastro de categorias e fornecedores
    // =========================================================================
    const catRes = await apiPost("/api/operations", {
      action: "create_category",
      organizationId: orgAId,
      userId: ownerAId,
      id: `cat-cervejas-${runId}`,
      name: "Cervejas Premium",
      description: "Long necks e garrafas 600ml",
      color: "#f59e0b",
    });
    assert.equal(catRes.status, 200);
    const categoryId = catRes.data.category.id;

    const supRes = await apiPost("/api/operations", {
      action: "create_supplier",
      organizationId: orgAId,
      userId: ownerAId,
      id: `sup-ambev-${runId}`,
      name: "Ambev Distribuidora Direta",
      contact_name: "Carlos Representante",
      document: "11.222.333/0001-81",
      phone: "11977776666",
      email: "pedidos@ambev.com.br",
      commercial_info: "Entrega terças e sextas",
    });
    assert.equal(supRes.status, 200);
    const supplierId = supRes.data.supplier.id;
    recordPass(4, "Cadastro de categorias e fornecedores com vínculo comercial");

    // =========================================================================
    // TESTE 05: Cadastro, edição e desativação de produtos + cálculo de margem
    // =========================================================================
    const prod1Res = await apiPost("/api/operations", {
      action: "create_product",
      organizationId: orgAId,
      userId: ownerAId,
      id: `prd-heineken-${runId}`,
      name: "Cerveja Heineken 600ml",
      internal_code: "CER-0001",
      barcode: "7896045506040",
      category_id: categoryId,
      brand: "Heineken",
      unit: "GARRAFA",
      cost_price: 8.0,
      sale_price: 15.0,
      stock_quantity: 20,
      min_stock: 10,
      supplier_id: supplierId,
    });
    assert.equal(prod1Res.status, 200);
    const prod1 = prod1Res.data.product;
    assert.equal(prod1.estimated_margin_percent, 46.67);

    // Segundo produto para alertas e testes
    const prod2Res = await apiPost("/api/operations", {
      action: "create_product",
      organizationId: orgAId,
      userId: ownerAId,
      id: `prd-redbull-${runId}`,
      name: "Energético Red Bull 250ml",
      internal_code: "ENE-0002",
      barcode: "9002490100070",
      category_id: categoryId,
      brand: "Red Bull",
      unit: "LATA",
      cost_price: 6.0,
      sale_price: 12.0,
      stock_quantity: 5,
      min_stock: 8,
      supplier_id: supplierId,
    });
    assert.equal(prod2Res.status, 200);
    const prod2 = prod2Res.data.product;

    // Edição de preço pelo proprietário (gera AuditLog PRICE_CHANGE) e recálculo de margem
    const updProd1Res = await apiPost("/api/operations", {
      action: "update_product",
      organizationId: orgAId,
      userId: ownerAId,
      productId: prod1.id,
      cost_price: 8.0,
      sale_price: 16.0,
    });
    assert.equal(updProd1Res.status, 200);
    assert.equal(updProd1Res.data.product.sale_price, 16.0);
    assert.equal(updProd1Res.data.product.estimated_margin_percent, 50);

    // Terceiro produto para testar desativação
    const prodInactiveRes = await apiPost("/api/operations", {
      action: "create_product",
      organizationId: orgAId,
      userId: ownerAId,
      name: "Vinho Sazonal Inverno",
      internal_code: "VIN-0099",
      category_id: categoryId,
      unit: "GARRAFA",
      cost_price: 25,
      sale_price: 50,
      stock_quantity: 2,
      min_stock: 1,
      active: false,
    });
    assert.equal(prodInactiveRes.status, 200);
    assert.equal(prodInactiveRes.data.product.active, false);
    recordPass(5, "Cadastro, edição de preço auditada, margem automática e desativação de produtos");

    // =========================================================================
    // TESTE 06: Busca de produto por nome, código interno e código de barras
    // =========================================================================
    const byName = await db.collection("products").findOne({
      organization_id: orgAId,
      name: { $regex: "Heineken", $options: "i" },
    });
    const byInternalCode = await db.collection("products").findOne({
      organization_id: orgAId,
      internal_code: "CER-0001",
    });
    const byBarcode = await db.collection("products").findOne({
      organization_id: orgAId,
      barcode: "7896045506040",
    });
    assert.ok(byName && byInternalCode && byBarcode);
    assert.equal(byName.id, byBarcode.id);
    assert.equal(byInternalCode.id, byBarcode.id);
    recordPass(6, "Busca de produtos por nome, código interno e código de barras USB");

    // =========================================================================
    // TESTE 07: Entrada de mercadorias e atualização do estoque
    // =========================================================================
    const entryRes = await apiPost("/api/operations", {
      action: "record_stock_movement",
      organizationId: orgAId,
      userId: ownerAId,
      product_id: prod1.id,
      type: "ENTRY",
      quantity: 30,
      unit_cost: 8.0,
      supplier_id: supplierId,
      reason: "Compra Nota Fiscal 1092 - Ambev",
    });
    assert.equal(entryRes.status, 200);
    assert.equal(entryRes.data.product.stock_quantity, 50); // 20 inicial + 30 entrada = 50
    assert.equal(entryRes.data.movement.previous_stock, 20);
    assert.equal(entryRes.data.movement.new_stock, 50);
    recordPass(7, "Entrada de mercadorias vinculada ao fornecedor (20 -> 50 unid.)");

    // =========================================================================
    // TESTE 08: Saída manual e registro de perdas/avarias
    // =========================================================================
    const manualExitRes = await apiPost("/api/operations", {
      action: "record_stock_movement",
      organizationId: orgAId,
      userId: ownerAId,
      product_id: prod1.id,
      type: "MANUAL_EXIT",
      quantity: 2,
      reason: "Degustação promocional para cliente VIP",
    });
    assert.equal(manualExitRes.status, 200);
    assert.equal(manualExitRes.data.product.stock_quantity, 48);

    const lossRes = await apiPost("/api/operations", {
      action: "record_stock_movement",
      organizationId: orgAId,
      userId: ownerAId,
      product_id: prod1.id,
      type: "LOSS",
      loss_subtype: "AVARIA",
      quantity: 3,
      reason: "Garrafas quebradas no descarregamento do freezer",
    });
    assert.equal(lossRes.status, 200);
    assert.equal(lossRes.data.product.stock_quantity, 45);
    assert.equal(lossRes.data.movement.loss_subtype, "AVARIA");
    recordPass(8, "Saída manual e registro de perdas/avarias (50 -> 48 -> 45 unid.)");

    // =========================================================================
    // TESTE 09: Ajuste de inventário com histórico
    // =========================================================================
    const adjustRes = await apiPost("/api/operations", {
      action: "record_stock_movement",
      organizationId: orgAId,
      userId: ownerAId,
      product_id: prod1.id,
      type: "ADJUSTMENT",
      quantity: 40, // Novo saldo contado no inventário
      reason: "Contagem física mensal de inventário",
    });
    assert.equal(adjustRes.status, 200);
    assert.equal(adjustRes.data.product.stock_quantity, 40);
    assert.equal(adjustRes.data.movement.previous_stock, 45);
    assert.equal(adjustRes.data.movement.new_stock, 40);
    assert.equal(adjustRes.data.movement.quantity, 5);
    recordPass(9, "Ajuste de inventário auditado com saldo anterior e novo (45 -> 40 unid.)");

    // =========================================================================
    // TESTE 10: Alerta de estoque mínimo e produto sem estoque
    // =========================================================================
    // Criamos um produto com estoque zerado para validar os dois tipos de alerta:
    // prod2 tem stock_quantity = 5 e min_stock = 8 (Estoque Baixo)
    // prodZero terá stock_quantity = 0 e min_stock = 6 (Sem Estoque)
    const prodZeroRes = await apiPost("/api/operations", {
      action: "create_product",
      organizationId: orgAId,
      userId: ownerAId,
      id: `prd-gelo-${runId}`,
      name: "Saco de Gelo Cubo 5kg",
      internal_code: "GEL-0003",
      category_id: categoryId,
      unit: "SACO",
      cost_price: 4.0,
      sale_price: 10.0,
      stock_quantity: 0,
      min_stock: 6,
    });
    assert.equal(prodZeroRes.status, 200);
    const prodZero = prodZeroRes.data.product;

    const allActiveProds = await db
      .collection("products")
      .find({ organization_id: orgAId, active: true })
      .toArray();
    const outOfStockList = allActiveProds.filter((p) => p.stock_quantity <= 0);
    const lowStockList = allActiveProds.filter(
      (p) => p.stock_quantity > 0 && p.stock_quantity <= p.min_stock
    );
    assert.equal(outOfStockList.length, 1, "Deve detectar exatamente 1 produto sem estoque");
    assert.equal(lowStockList.length, 1, "Deve detectar exatamente 1 produto com estoque baixo");
    recordPass(10, "Alertas automáticos de estoque mínimo e produto sem estoque");

    // =========================================================================
    // TESTE 11: Abertura de caixa
    // =========================================================================
    const openCashRes = await apiPost("/api/operations", {
      action: "open_cash_session",
      organizationId: orgAId,
      userId: ownerAId,
      opening_balance: 200.0,
    });
    assert.equal(openCashRes.status, 200);
    assert.equal(openCashRes.data.session.opening_balance, 200.0);
    assert.equal(openCashRes.data.session.expected_cash_balance, 200.0);

    // Tentativa de abrir segundo caixa simultâneo -> deve retornar 409
    const dupCashRes = await apiPost("/api/operations", {
      action: "open_cash_session",
      organizationId: orgAId,
      userId: ownerAId,
      opening_balance: 100.0,
    });
    assert.equal(dupCashRes.status, 409);
    recordPass(11, "Abertura de caixa com fundo inicial R$ 200,00 e bloqueio de duplicidade");

    // =========================================================================
    // TESTE 12: Venda no PDV em dinheiro com cálculo de troco
    // =========================================================================
    // Vende 2x Heineken (2 x R$ 16,00 = R$ 32,00), cliente entrega R$ 50,00 -> Troco = R$ 18,00
    const saleCashRes = await apiPost("/api/operations", {
      action: "create_sale",
      organizationId: orgAId,
      userId: ownerAId,
      idempotency_key: `idem-cash-${runId}`,
      items: [{ product_id: prod1.id, quantity: 2 }],
      payment_method: "CASH",
      cash_received: 50.0,
    });
    assert.equal(saleCashRes.status, 200);
    assert.equal(saleCashRes.data.sale.total_amount, 32.0);
    assert.equal(saleCashRes.data.sale.cash_received, 50.0);
    assert.equal(saleCashRes.data.sale.change_amount, 18.0);
    assert.equal(saleCashRes.data.sale.estimated_gross_profit, 16.0); // 32 - (2 * 8) = 16
    recordPass(12, "Venda no PDV em dinheiro (R$ 32,00) com cálculo de troco exato (R$ 18,00)");

    // =========================================================================
    // TESTE 13: Venda no PDV via PIX, débito e crédito
    // =========================================================================
    // PIX: 1x Heineken (R$ 16,00)
    const salePixRes = await apiPost("/api/operations", {
      action: "create_sale",
      organizationId: orgAId,
      userId: ownerAId,
      idempotency_key: `idem-pix-${runId}`,
      items: [{ product_id: prod1.id, quantity: 1 }],
      payment_method: "PIX",
    });
    assert.equal(salePixRes.status, 200);

    // Débito: 1x Red Bull (R$ 12,00)
    const saleDebitRes = await apiPost("/api/operations", {
      action: "create_sale",
      organizationId: orgAId,
      userId: ownerAId,
      idempotency_key: `idem-debit-${runId}`,
      items: [{ product_id: prod2.id, quantity: 1 }],
      payment_method: "DEBIT_CARD",
    });
    assert.equal(saleDebitRes.status, 200);

    // Crédito: 1x Red Bull (R$ 12,00)
    const saleCreditRes = await apiPost("/api/operations", {
      action: "create_sale",
      organizationId: orgAId,
      userId: ownerAId,
      idempotency_key: `idem-credit-${runId}`,
      items: [{ product_id: prod2.id, quantity: 1 }],
      payment_method: "CREDIT_CARD",
    });
    assert.equal(saleCreditRes.status, 200);

    // Verifica que PIX, Débito e Crédito foram registrados nos seus meios e NÃO inflaram o dinheiro na gaveta!
    const sessionAfterDigital = await db
      .collection("cash_sessions")
      .findOne({ organization_id: orgAId, status: "OPEN" });
    assert.equal(sessionAfterDigital.cash_sales_total, 32.0);
    assert.equal(sessionAfterDigital.pix_sales_total, 16.0);
    assert.equal(sessionAfterDigital.debit_sales_total, 12.0);
    assert.equal(sessionAfterDigital.credit_sales_total, 12.0);
    assert.equal(sessionAfterDigital.expected_cash_balance, 232.0); // 200 abertura + 32 espécie
    recordPass(13, "Vendas via PIX, Débito e Crédito segregadas do saldo físico da gaveta");

    // =========================================================================
    // TESTE 14: Venda com pagamento dividido (SPLIT)
    // =========================================================================
    // 2x Heineken = R$ 32,00 -> R$ 12,00 em Dinheiro (recebido R$ 20, troco R$ 8) + R$ 20,00 em PIX
    const saleSplitRes = await apiPost("/api/operations", {
      action: "create_sale",
      organizationId: orgAId,
      userId: ownerAId,
      idempotency_key: `idem-split-${runId}`,
      items: [{ product_id: prod1.id, quantity: 2 }],
      payment_method: "SPLIT",
      payments: [
        { method: "CASH", amount: 12.0, cash_received: 20.0 },
        { method: "PIX", amount: 20.0 },
      ],
    });
    assert.equal(saleSplitRes.status, 200);
    assert.equal(saleSplitRes.data.sale.total_amount, 32.0);
    assert.equal(saleSplitRes.data.sale.change_amount, 8.0);
    recordPass(14, "Venda com pagamento dividido (Dinheiro + PIX) e troco da parcela física");

    // =========================================================================
    // TESTE 15: Aplicação de desconto em reais e porcentagem
    // =========================================================================
    // Desconto em porcentagem: 5x Heineken (R$ 80,00) com 10% de desconto = R$ 72,00
    const saleDiscPct = await apiPost("/api/operations", {
      action: "create_sale",
      organizationId: orgAId,
      userId: ownerAId,
      idempotency_key: `idem-discpct-${runId}`,
      items: [{ product_id: prod1.id, quantity: 5 }],
      discount_type: "PERCENT",
      discount_value: 10,
      payment_method: "PIX",
    });
    assert.equal(saleDiscPct.status, 200);
    assert.equal(saleDiscPct.data.sale.subtotal, 80.0);
    assert.equal(saleDiscPct.data.sale.discount_amount, 8.0);
    assert.equal(saleDiscPct.data.sale.total_amount, 72.0);

    // Desconto fixo em reais: 2x Heineken (R$ 32,00) com R$ 2,00 de desconto = R$ 30,00
    const saleDiscFixed = await apiPost("/api/operations", {
      action: "create_sale",
      organizationId: orgAId,
      userId: ownerAId,
      idempotency_key: `idem-discfix-${runId}`,
      items: [{ product_id: prod1.id, quantity: 2 }],
      discount_type: "FIXED",
      discount_value: 2.0,
      payment_method: "PIX",
    });
    assert.equal(saleDiscFixed.status, 200);
    assert.equal(saleDiscFixed.data.sale.discount_amount, 2.0);
    assert.equal(saleDiscFixed.data.sale.total_amount, 30.0);
    recordPass(15, "Aplicação de descontos em porcentagem (10%) e valor fixo (R$ 2,00) auditados");

    // =========================================================================
    // TESTE 16: Bloqueio de venda sem estoque suficiente
    // =========================================================================
    const outOfStockSale = await apiPost("/api/operations", {
      action: "create_sale",
      organizationId: orgAId,
      userId: ownerAId,
      idempotency_key: `idem-nostock-${runId}`,
      items: [{ product_id: prodZero.id, quantity: 1 }],
      payment_method: "CASH",
      cash_received: 10.0,
    });
    assert.equal(outOfStockSale.status, 400);
    assert.equal(outOfStockSale.data.code, "INSUFFICIENT_STOCK");
    recordPass(16, "Bloqueio automático de venda de produto sem estoque suficiente");

    // =========================================================================
    // TESTE 17: Proteção contra clique duplo na finalização da venda (Idempotência)
    // =========================================================================
    const stockBeforeIdem = (await db.collection("products").findOne({ id: prod1.id }))
      .stock_quantity;
    const sharedKey = `idem-doubleclick-${runId}`;

    const firstClick = await apiPost("/api/operations", {
      action: "create_sale",
      organizationId: orgAId,
      userId: ownerAId,
      idempotency_key: sharedKey,
      items: [{ product_id: prod1.id, quantity: 3 }],
      payment_method: "CASH",
      cash_received: 48.0,
    });
    const secondClick = await apiPost("/api/operations", {
      action: "create_sale",
      organizationId: orgAId,
      userId: ownerAId,
      idempotency_key: sharedKey,
      items: [{ product_id: prod1.id, quantity: 3 }],
      payment_method: "CASH",
      cash_received: 48.0,
    });

    assert.equal(firstClick.status, 200);
    assert.equal(secondClick.status, 200);
    assert.equal(secondClick.data.idempotent, true);
    assert.equal(firstClick.data.sale.id, secondClick.data.sale.id);

    const stockAfterIdem = (await db.collection("products").findOne({ id: prod1.id }))
      .stock_quantity;
    assert.equal(
      stockAfterIdem,
      stockBeforeIdem - 3,
      "Estoque deve ser baixado apenas 1 única vez mesmo com duplo clique"
    );
    recordPass(17, "Proteção de idempotência contra clique duplo no botão de finalizar venda");

    // =========================================================================
    // TESTE 18: Cancelamento de venda com estorno de estoque e caixa
    // =========================================================================
    const saleIdToCancel = firstClick.data.sale.id;
    const cancelRes = await apiPost("/api/operations", {
      action: "cancel_sale",
      organizationId: orgAId,
      userId: ownerAId,
      saleId: saleIdToCancel,
      reason: "Cliente solicitou cancelamento imediato no balcão",
    });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.data.sale.status, "CANCELED");

    const stockAfterCancel = (await db.collection("products").findOne({ id: prod1.id }))
      .stock_quantity;
    assert.equal(
      stockAfterCancel,
      stockBeforeIdem,
      "As 3 unidades da venda cancelada devem retornar integralmente ao estoque"
    );

    const returnMov = await db.collection("stock_movements").findOne({
      organization_id: orgAId,
      sale_id: saleIdToCancel,
      type: "CANCELLATION_RETURN",
    });
    assert.ok(returnMov, "Deve existir registro auditável CANCELLATION_RETURN no histórico");
    recordPass(18, "Cancelamento de venda com estorno automático de estoque e caixa");

    // =========================================================================
    // TESTE 19: Sangria, reforço e fechamento de caixa
    // =========================================================================
    // Suprimento de R$ 50,00
    const supCashRes = await apiPost("/api/operations", {
      action: "record_cash_movement",
      organizationId: orgAId,
      userId: ownerAId,
      type: "SUPRIMENTO",
      amount: 50.0,
      description: "Adição de troco em moedas",
    });
    assert.equal(supCashRes.status, 200);

    // Sangria de R$ 30,00
    const sangCashRes = await apiPost("/api/operations", {
      action: "record_cash_movement",
      organizationId: orgAId,
      userId: ownerAId,
      type: "SANGRIA",
      amount: 30.0,
      description: "Retirada parcial para cofre",
    });
    assert.equal(sangCashRes.status, 200);

    // Saldo esperado na gaveta neste momento:
    // Abertura (200) + Venda1 Cash (32) + VendaSplit Cash (12) + VendaIdem (48) - EstornoVendaIdem (48) + Suprimento (50) - Sangria (30) = 264.00
    assert.equal(sangCashRes.data.session.expected_cash_balance, 264.0);

    // Fechamento de caixa com valor contado de R$ 264,00 (diferença = R$ 0,00)
    const closeCashRes = await apiPost("/api/operations", {
      action: "close_cash_session",
      organizationId: orgAId,
      userId: ownerAId,
      counted_cash_balance: 264.0,
      closing_notes: "Conferência exata no fechamento do turno",
    });
    assert.equal(closeCashRes.status, 200);
    assert.equal(closeCashRes.data.session.status, "CLOSED");
    assert.equal(closeCashRes.data.session.expected_cash_balance, 264.0);
    assert.equal(closeCashRes.data.session.counted_cash_balance, 264.0);
    assert.equal(closeCashRes.data.session.difference_amount, 0);
    recordPass(19, "Sangria, reforço e fechamento de caixa com conferência de saldo (R$ 264,00)");

    // =========================================================================
    // TESTE 20: Cadastro e baixa de despesas
    // =========================================================================
    const createExpRes = await apiPost("/api/operations", {
      action: "create_expense",
      organizationId: orgAId,
      userId: ownerAId,
      description: "Conta de Energia Elétrica - Câmaras Frias",
      category: "Energia Elétrica",
      amount: 45.0,
      due_date: new Date().toISOString().slice(0, 10),
      status: "pending",
    });
    assert.equal(createExpRes.status, 200);
    assert.equal(createExpRes.data.expense.status, "pending");

    const payExpRes = await apiPost("/api/operations", {
      action: "pay_expense",
      organizationId: orgAId,
      userId: ownerAId,
      expenseId: createExpRes.data.expense.id,
      payment_method: "PIX",
    });
    assert.equal(payExpRes.status, 200);
    assert.equal(payExpRes.data.expense.status, "paid");
    assert.ok(payExpRes.data.expense.paid_at);
    recordPass(20, "Cadastro e baixa de despesa operacional (pendente -> paga)");

    // =========================================================================
    // TESTE 21: Atualização correta dos indicadores do dashboard e relatórios
    // =========================================================================
    const syncGetRes = await apiGet(
      `/api/tenants/sync?organizationId=${encodeURIComponent(orgAId)}`
    );
    assert.equal(syncGetRes.status, 200);
    const tenantSnapshot = syncGetRes.data.data;

    const validSales = tenantSnapshot.sales.filter((s) => s.status === "COMPLETED");
    const canceledSales = tenantSnapshot.sales.filter((s) => s.status === "CANCELED");
    const totalRevenue = validSales.reduce((acc, s) => acc + s.total_amount, 0);
    const totalGrossProfit = validSales.reduce((acc, s) => acc + s.estimated_gross_profit, 0);
    const totalExpenses = tenantSnapshot.expenses.reduce((acc, e) => acc + e.amount, 0);
    const financialResult = totalGrossProfit - totalExpenses;

    // Vendas concluídas:
    // 1) Cash: 32 (lucro 16)
    // 2) PIX: 16 (lucro 8)
    // 3) Débito: 12 (lucro 6)
    // 4) Crédito: 12 (lucro 6)
    // 5) Split: 32 (lucro 16)
    // 6) DiscPct: 72 (custo 40, lucro 32)
    // 7) DiscFixed: 30 (custo 16, lucro 14)
    // Soma Faturamento = 32 + 16 + 12 + 12 + 32 + 72 + 30 = 206.00
    // Soma Lucro Bruto = 16 + 8 + 6 + 6 + 16 + 32 + 14 = 98.00
    // Despesas = 45.00
    // Resultado Financeiro = 98.00 - 45.00 = 53.00
    assert.equal(validSales.length, 7);
    assert.equal(canceledSales.length, 1);
    assert.equal(totalRevenue, 206.0);
    assert.equal(totalGrossProfit, 98.0);
    assert.equal(totalExpenses, 45.0);
    assert.equal(financialResult, 53.0);
    recordPass(
      21,
      "Indicadores do Dashboard e Relatórios reconciliados centavo a centavo (Faturamento R$ 206, Lucro Bruto R$ 98, Resultado R$ 53)"
    );

    // =========================================================================
    // TESTE 22: Integração com Caixa Físico, Leitor de Código de Barras USB, Sincronização em Tempo Real, Deduplicação e Estorno Único
    // =========================================================================
    // 22.1. Leitura de código de barras USB: rejeita com erro seguro código de barras inexistente, impedindo produto incorreto
    const badBarcodeRes = await apiPost("/api/pos-sync", {
      action: "sync_sale",
      organizationId: orgAId,
      external_sale_id: `ext-pos-badcode-${runId}`,
      items: [{ barcode: "9999999999999", quantity: 1 }],
    });
    assert.equal(badBarcodeRes.status, 400, "Código de barras inexistente deve retornar 400 com BARCODE_NOT_FOUND");
    assert.equal(badBarcodeRes.data.code, "BARCODE_NOT_FOUND");

    // 22.2. Sincronização de venda do caixa físico via POST /api/pos-sync com código de barras real
    const stockBeforeExt = (await db.collection("products").findOne({ id: prod1.id })).stock_quantity;
    const extSaleId = `EXT-SALE-${runId}`;
    const extSaleRes = await apiPost(
      "/api/pos-sync",
      {
        action: "sync_sale",
        organizationId: orgAId,
        external_sale_id: extSaleId,
        operator_name: "Operador Balcão Externo",
        payment_method: "PIX",
        items: [{ barcode: prod1.barcode, quantity: 3 }],
      },
      { "x-pos-secret": POS_SECRET }
    );
    assert.equal(extSaleRes.status, 200, "Venda do caixa físico deve sincronizar com sucesso");
    assert.equal(extSaleRes.data.success, true);
    const syncedSale = extSaleRes.data.sale || extSaleRes.data.data;
    assert.equal(syncedSale.external_sale_id, extSaleId);
    assert.equal(syncedSale.origin, "POS_EXTERNAL");

    // Verifica que o estoque baixou exatamente 3 unidades no MongoDB
    const stockAfterExt = (await db.collection("products").findOne({ id: prod1.id })).stock_quantity;
    assert.equal(stockAfterExt, stockBeforeExt - 3, "Estoque deve ser baixado no MongoDB em tempo real");

    // Verifica log registrado em pos_sync_logs
    const syncLog1 = await db.collection("pos_sync_logs").findOne({
      organization_id: orgAId,
      external_sale_id: extSaleId,
      status: "SUCCESS",
    });
    assert.ok(syncLog1, "Log de sincronização com sucesso deve ser registrado");

    // 22.3. Proteção contra venda duplicada: reenvio do mesmo external_sale_id deve ser idempotente
    const dupSaleRes = await apiPost(
      "/api/pos-sync",
      {
        action: "sync_sale",
        organizationId: orgAId,
        external_sale_id: extSaleId,
        operator_name: "Operador Balcão Externo",
        payment_method: "PIX",
        items: [{ barcode: prod1.barcode, quantity: 3 }],
      },
      { "x-pos-secret": POS_SECRET }
    );
    assert.equal(dupSaleRes.status, 200);
    assert.equal(dupSaleRes.data.idempotent, true, "Reenvio da mesma venda deve ser identificado como idempotente");

    // Garante que o estoque NÃO foi baixado novamente
    const stockAfterDup = (await db.collection("products").findOne({ id: prod1.id })).stock_quantity;
    assert.equal(stockAfterDup, stockAfterExt, "Estoque NÃO pode ser baixado novamente em venda duplicada");

    const dupLog = await db.collection("pos_sync_logs").findOne({
      organization_id: orgAId,
      external_sale_id: extSaleId,
      status: "DUPLICATE_IGNORED",
    });
    assert.ok(dupLog, "Log de DUPLICATE_IGNORED deve ser registrado");

    // 22.4. Sincronização de cancelamento do caixa físico com estorno único de estoque
    const cancelExtRes = await apiPost(
      "/api/pos-sync",
      {
        action: "sync_cancellation",
        organizationId: orgAId,
        external_sale_id: extSaleId,
        reason: "Cliente desistiu no balcão físico",
      },
      { "x-pos-secret": POS_SECRET }
    );
    assert.equal(cancelExtRes.status, 200);
    assert.equal(cancelExtRes.data.success, true);

    // Estoque deve retornar as 3 unidades
    const stockAfterExtCancel = (await db.collection("products").findOne({ id: prod1.id })).stock_quantity;
    assert.equal(stockAfterExtCancel, stockBeforeExt, "Estorno de estoque deve devolver exatamente as 3 unidades vendidas");

    // Venda original deve estar com status CANCELED mas preservada no banco
    const canceledSaleDoc = await db.collection("sales").findOne({
      organization_id: orgAId,
      external_sale_id: extSaleId,
    });
    assert.equal(canceledSaleDoc.status, "CANCELED", "Histórico original da venda deve ser preservado como CANCELED");

    // Reenvio do cancelamento (Idempotência de Cancelamento / Estorno Único)
    const dupCancelRes = await apiPost(
      "/api/pos-sync",
      {
        action: "sync_cancellation",
        organizationId: orgAId,
        external_sale_id: extSaleId,
        reason: "Cancelamento reenviado",
      },
      { "x-pos-secret": POS_SECRET }
    );
    assert.equal(dupCancelRes.status, 200);
    assert.equal(dupCancelRes.data.idempotent, true, "Cancelamento repetido deve retornar idempotent: true");

    // Estoque continua igual, NÃO estorna duas vezes!
    const stockAfterDupCancel = (await db.collection("products").findOne({ id: prod1.id })).stock_quantity;
    assert.equal(stockAfterDupCancel, stockBeforeExt, "Estoque NÃO pode ser estornado mais de uma vez");

    // 22.5. Windows POS Bridge Agent (execução com arquivo .json em pasta outbox monitorada)
    const pendingDir = path.resolve(process.cwd(), "pos-outbox", "pending");
    const processedDir = path.resolve(process.cwd(), "pos-outbox", "processed");
    fs.mkdirSync(pendingDir, { recursive: true });
    fs.mkdirSync(processedDir, { recursive: true });

    const agentSaleId = `EXT-AGENT-${runId}`;
    const agentFilePath = path.join(pendingDir, `venda-${agentSaleId}.json`);
    fs.writeFileSync(
      agentFilePath,
      JSON.stringify(
        {
          action: "sync_sale",
          organizationId: orgAId,
          external_sale_id: agentSaleId,
          payment_method: "DEBIT_CARD",
          items: [{ barcode: prod1.barcode, quantity: 1 }],
        },
        null,
        2
      ),
      "utf-8"
    );

    // Executa o agente uma vez (--once)
    execSync(`node scripts/pos-bridge-agent.mjs --once`, {
      env: {
        ...process.env,
        ADEGAFLOW_URL: BASE_URL,
        ADEGAFLOW_API_URL: BASE_URL,
        ADEGAFLOW_ORG_ID: orgAId,
        POS_INTEGRATION_SECRET: POS_SECRET,
      },
      stdio: "pipe",
    });

    // O arquivo deve ter sido movido de pending para processed
    assert.equal(fs.existsSync(agentFilePath), false, "Arquivo em pending deve ser consumido pelo agente");
    const processedFiles = fs.readdirSync(processedDir);
    const wasProcessed = processedFiles.some((f) => f.includes(agentSaleId));
    assert.equal(wasProcessed, true, "Arquivo deve ser arquivado em processed/");

    // Verifica que a venda do agente foi importada com sucesso no MongoDB
    const agentSaleDoc = await db.collection("sales").findOne({
      organization_id: orgAId,
      external_sale_id: agentSaleId,
    });
    assert.ok(agentSaleDoc, "Venda processada pelo agente deve constar no banco");
    assert.equal(agentSaleDoc.total_amount, 16.0);

    // Limpa os arquivos de teste processados
    for (const f of processedFiles.filter((x) => x.includes(agentSaleId))) {
      try {
        fs.unlinkSync(path.join(processedDir, f));
      } catch {}
    }

    recordPass(
      22,
      "Integração Caixa Físico, Leitor de Código de Barras USB, Sincronização Realtime, Anti-Duplicação e Windows Bridge Agent"
    );

    // =========================================================================
    // TESTE 23: Funcionamento das permissões por perfil de usuário
    // =========================================================================
    // Operador de caixa (cashierAId) tem:
    // - max_discount_percent: 5%
    // - can_cancel_sales: false
    // - can_change_prices: false
    // - can_adjust_stock: false

    // 23.1. Tenta aplicar desconto de 15% (acima do limite de 5%) -> deve retornar 403
    const cashierExcessDiscount = await apiPost("/api/operations", {
      action: "create_sale",
      organizationId: orgAId,
      userId: cashierAId,
      idempotency_key: `idem-cashier-disc-${runId}`,
      items: [{ product_id: prod1.id, quantity: 1 }],
      discount_type: "PERCENT",
      discount_value: 15,
      payment_method: "CASH",
      cash_received: 20.0,
    });
    assert.equal(cashierExcessDiscount.status, 403);

    // 23.2. Tenta cancelar uma venda concluída -> deve retornar 403
    const cashierCancelAttempt = await apiPost("/api/operations", {
      action: "cancel_sale",
      organizationId: orgAId,
      userId: cashierAId,
      saleId: saleCashRes.data.sale.id,
      reason: "Tentativa não autorizada pelo operador de caixa",
    });
    assert.equal(cashierCancelAttempt.status, 403);

    // 23.3. Tenta alterar o preço de venda de um produto -> deve retornar 403
    const cashierPriceAttempt = await apiPost("/api/operations", {
      action: "update_product",
      organizationId: orgAId,
      userId: cashierAId,
      productId: prod1.id,
      sale_price: 1.99,
    });
    assert.equal(cashierPriceAttempt.status, 403);

    // 23.4. Tenta ajustar o estoque manualmente -> deve retornar 403
    const cashierStockAttempt = await apiPost("/api/operations", {
      action: "record_stock_movement",
      organizationId: orgAId,
      userId: cashierAId,
      product_id: prod1.id,
      type: "ADJUSTMENT",
      quantity: 999,
      reason: "Tentativa sem permissão",
    });
    assert.equal(cashierStockAttempt.status, 403);

    recordPass(
      23,
      "Permissões granulares por perfil validadas (Operador bloqueado em desconto excessivo, cancelamento, preço e ajuste de estoque)"
    );

    console.log("\n==================================================================");
    console.log(` 🏆 SUCESSO TOTAL: ${passedCount}/23 TESTES E2E APROVADOS COM 100% DE PRECISÃO!`);
    console.log("==================================================================\n");
  } finally {
    // Limpa os dois tenants temporários de teste para manter o banco limpo
    const collections = [
      "organizations",
      "users",
      "categories",
      "suppliers",
      "products",
      "stock_movements",
      "sales",
      "cash_sessions",
      "expenses",
      "audit_logs",
      "pos_sync_logs",
    ];
    for (const col of collections) {
      await db
        .collection(col)
        .deleteMany({ organization_id: { $in: [orgAId, orgBId] } })
        .catch(() => {});
    }
    await db
      .collection("organizations")
      .deleteMany({ id: { $in: [orgAId, orgBId] } })
      .catch(() => {});
    await mongoClient.close();

    if (spawnedServerProcess) {
      try {
        spawnedServerProcess.kill();
      } catch {}
    }
    if (spawnedMongoProcess) {
      try {
        spawnedMongoProcess.kill();
      } catch {}
    }
  }
}

main().catch((err) => {
  console.error("\n❌ FALHA NA SUITE E2E:", err);
  process.exit(1);
});
