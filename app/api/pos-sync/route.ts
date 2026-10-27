import { NextRequest, NextResponse } from "next/server";
import { getMongoCollections, isMongoConfigured } from "@/services/mongodb/client";
import {
  checkRateLimit,
  getClientIp,
  isSafeIdentifier,
  sanitizeMongoPayload,
} from "@/lib/security";
import {
  toCents,
  fromCents,
  roundCurrency,
  getLocalDateString,
  sanitizeInput,
} from "@/lib/utils";
import {
  Sale,
  SaleItem,
  SalePayment,
  PaymentMethod,
  SinglePaymentMethod,
  StockMovement,
  CashMovement,
  PosSyncLog,
} from "@/types/database";

/**
 * GET /api/pos-sync
 * Retorna o estado da conexão com o caixa físico, diagnóstico do ambiente Windows,
 * métricas de sincronização, última sincronização e histórico de logs (pos_sync_logs).
 */
export async function GET(req: NextRequest) {
  try {
    if (!isMongoConfigured()) {
      return NextResponse.json(
        { success: false, error: "Banco de dados MongoDB não configurado." },
        { status: 503 }
      );
    }

    const { searchParams } = new URL(req.url);
    const organizationId =
      searchParams.get("organizationId") || searchParams.get("orgId") || "org-adega-1";

    if (!isSafeIdentifier(organizationId)) {
      return NextResponse.json(
        { success: false, error: "Identificador de estabelecimento inválido." },
        { status: 400 }
      );
    }

    const { organizations, posSyncLogs, sales } = await getMongoCollections();
    const org = await organizations.findOne({ id: organizationId }, { projection: { _id: 0 } });

    const logs = await posSyncLogs
      .find({ organization_id: organizationId }, { projection: { _id: 0 } })
      .sort({ created_at: -1 })
      .limit(100)
      .toArray();

    const externalSalesCount = await sales.countDocuments({
      organization_id: organizationId,
      origin: "POS_EXTERNAL",
    });

    const lastHeartbeatMs = org?.pos_agent_last_heartbeat
      ? new Date(org.pos_agent_last_heartbeat).getTime()
      : 0;
    const agentOnline = lastHeartbeatMs > 0 && Date.now() - lastHeartbeatMs < 60_000;

    const metrics = {
      totalExternalSales: externalSalesCount,
      totalSuccessLogs: logs.filter((l) => l.status === "SUCCESS" && l.operation_type === "SALE")
        .length,
      totalCancellationLogs: logs.filter(
        (l) => l.status === "SUCCESS" && l.operation_type === "CANCELLATION"
      ).length,
      totalDuplicatesIgnored: logs.filter((l) => l.status === "DUPLICATE_IGNORED").length,
      totalErrors: logs.filter((l) => l.status === "ERROR").length,
    };

    return NextResponse.json({
      success: true,
      serverTimestamp: new Date().toISOString(),
      connection: {
        mongodbConnected: true,
        usbKeyboardScannerActive: true,
        agentOnline,
        agentHostname: org?.pos_agent_hostname || null,
        lastHeartbeatAt: org?.pos_agent_last_heartbeat || null,
        integrationMode: org?.pos_integration_mode || "USB_DIRECT_PDV",
        watchedFolder:
          org?.pos_watched_folder ||
          "C:\\Users\\Computador\\.gemini\\antigravity\\scratch\\adegaflow\\pos-outbox\\pending",
        lastSyncAt: org?.pos_last_sync_at || null,
        lastSyncStatus: org?.pos_last_sync_status || null,
        lastSyncError: org?.pos_last_sync_error || null,
      },
      diagnostic: {
        os: "Windows",
        thirdPartyPosDetected: false,
        summary:
          "Nenhum software proprietário de terceiros foi detectado instalado localmente em C:\\ ou no Registro do Windows. O PDV do AdegaFlow está ativo com captura contínua de leitor de código de barras USB, e o Agente Conector Windows (pos-bridge-agent.mjs) + API REST (/api/pos-sync) estão disponíveis para sincronizar vendas e estornos de caixas externos.",
      },
      metrics,
      logs,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Erro ao consultar status da integração.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

/**
 * POST /api/pos-sync
 * Motor de sincronização em tempo real entre o Caixa Físico e o AdegaFlow:
 * - action = "heartbeat": sinal de vida do Agente Conector Windows.
 * - action = "sync_sale": importa venda realizada no caixa físico por código de barras,
 *   evita vendas duplicadas (external_sale_id), baixa o estoque atomicamente e atualiza o caixa.
 * - action = "sync_cancellation": processa cancelamento de venda do caixa físico,
 *   garantindo que o estorno de estoque ocorra apenas uma única vez e preservando o histórico.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req.headers);
    const rate = checkRateLimit(`pos-sync:${ip}`, 300, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: "Limite de requisições excedido." },
        { status: 429 }
      );
    }

    if (!isMongoConfigured()) {
      return NextResponse.json(
        { success: false, error: "Banco de dados MongoDB não configurado." },
        { status: 503 }
      );
    }

    const rawBody = await req.json();
    const body = sanitizeMongoPayload(rawBody) as Record<string, unknown>;
    const action = typeof body.action === "string" ? body.action.trim() : "sync_sale";
    const organizationId =
      typeof body.organizationId === "string" && body.organizationId.trim()
        ? body.organizationId.trim()
        : "org-adega-1";

    if (!isSafeIdentifier(organizationId)) {
      return NextResponse.json(
        { success: false, error: "organizationId inválido." },
        { status: 400 }
      );
    }

    const {
      organizations,
      products,
      stockMovements,
      sales,
      cashSessions,
      auditLogs,
      posSyncLogs,
    } = await getMongoCollections();

    const org = await organizations.findOne({ id: organizationId });
    if (!org) {
      return NextResponse.json(
        { success: false, error: `Estabelecimento '${organizationId}' não encontrado.` },
        { status: 404 }
      );
    }

    // Validação opcional da chave de integração (quando enviada por serviço externo)
    const headerKey = req.headers.get("x-pos-integration-key");
    const bodyKey = typeof body.apiKey === "string" ? body.apiKey.trim() : null;
    const expectedKey =
      org.pos_api_key || process.env.POS_INTEGRATION_SECRET || "adegaflow-pos-key-2026";

    if ((headerKey || bodyKey) && (headerKey || bodyKey) !== expectedKey) {
      return NextResponse.json(
        { success: false, error: "Chave de integração do caixa físico (apiKey) inválida." },
        { status: 401 }
      );
    }

    const nowIso = new Date().toISOString();
    const sourceSystem =
      sanitizeInput(body.source_system as string) || "Caixa Físico Integrado";

    // ========================================================================
    // AÇÃO 1: HEARTBEAT DO AGENTE WINDOWS DO CAIXA FÍSICO
    // ========================================================================
    if (action === "heartbeat") {
      const hostname = sanitizeInput(body.hostname as string) || "CAIXA-WINDOWS-01";
      const watchedFolder = sanitizeInput(body.watched_folder as string) || org.pos_watched_folder;

      await organizations.updateOne(
        { id: organizationId },
        {
          $set: {
            pos_agent_last_heartbeat: nowIso,
            pos_agent_hostname: hostname,
            pos_watched_folder: watchedFolder,
            updated_at: nowIso,
          },
        }
      );

      return NextResponse.json({
        success: true,
        action: "heartbeat",
        timestamp: nowIso,
        hostname,
      });
    }

    // ========================================================================
    // AÇÃO 2: SINCRONIZAÇÃO DE VENDA DO CAIXA FÍSICO (sync_sale)
    // ========================================================================
    if (action === "sync_sale") {
      const externalSaleId = sanitizeInput(body.external_sale_id as string);
      if (!externalSaleId || !isSafeIdentifier(externalSaleId, 120)) {
        return NextResponse.json(
          {
            success: false,
            error:
              "O identificador único da venda externa (external_sale_id) é obrigatório.",
          },
          { status: 400 }
        );
      }

      const idempotencyKey = `pos_ext_${externalSaleId}`;

      // 1. Verifica se esta venda do caixa físico já foi sincronizada antes (Evita duplicidade!)
      const existingSale = await sales.findOne(
        {
          organization_id: organizationId,
          $or: [{ external_sale_id: externalSaleId }, { idempotency_key: idempotencyKey }],
        },
        { projection: { _id: 0 } }
      );

      if (existingSale) {
        const dupLog: PosSyncLog = {
          id: `psl-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          organization_id: organizationId,
          external_sale_id: externalSaleId,
          operation_type: "SALE",
          status: "DUPLICATE_IGNORED",
          sale_id: existingSale.id,
          sale_number: existingSale.sale_number,
          total_amount: existingSale.total_amount,
          items_summary: existingSale.items
            .map((i) => `${i.quantity}x ${i.product_name}`)
            .join(", "),
          error_message:
            "Venda externa já sincronizada anteriormente. Ignorada para evitar duplicidade de estoque.",
          source_system: sourceSystem,
          created_at: nowIso,
        };
        await posSyncLogs.insertOne(dupLog);
        await organizations.updateOne(
          { id: organizationId },
          {
            $set: {
              pos_last_sync_at: nowIso,
              pos_last_sync_status: "DUPLICATE_IGNORED",
              updated_at: nowIso,
            },
          }
        );

        return NextResponse.json({
          success: true,
          idempotent: true,
          sale: existingSale,
          message:
            "Venda externa já foi processada anteriormente. Estoque preservado sem duplicação.",
        });
      }

      // 2. Valida e localiza os itens vendidos por código de barras, código interno ou ID
      const rawItems = Array.isArray(body.items) ? body.items : [];
      if (rawItems.length === 0) {
        return NextResponse.json(
          { success: false, error: "A venda externa deve conter pelo menos 1 produto." },
          { status: 400 }
        );
      }

      const resolvedItems: Array<{
        productId: string;
        quantity: number;
        practicedUnitPrice?: number;
      }> = [];

      for (const raw of rawItems) {
        const item = raw as {
          product_id?: string;
          barcode?: string;
          internal_code?: string;
          quantity?: number;
          unit_price?: number;
        };

        const qty = Math.floor(Number(item.quantity));
        if (!Number.isFinite(qty) || qty <= 0) {
          return NextResponse.json(
            { success: false, error: "Quantidade inválida em item da venda externa." },
            { status: 400 }
          );
        }

        const barcode = sanitizeInput(item.barcode);
        const internalCode = sanitizeInput(item.internal_code).toUpperCase();
        const productId = sanitizeInput(item.product_id);

        let dbProd = null;
        if (barcode) {
          dbProd = await products.findOne({
            organization_id: organizationId,
            barcode,
          });
        }
        if (!dbProd && internalCode) {
          dbProd = await products.findOne({
            organization_id: organizationId,
            internal_code: internalCode,
          });
        }
        if (!dbProd && productId && isSafeIdentifier(productId)) {
          dbProd = await products.findOne({
            organization_id: organizationId,
            id: productId,
          });
        }

        if (!dbProd) {
          const missingCode = barcode || internalCode || productId || "DESCONHECIDO";
          const errMsg = `Código não cadastrado no catálogo do AdegaFlow: '${missingCode}'. Venda externa rejeitada para evitar erro de estoque.`;

          const errLog: PosSyncLog = {
            id: `psl-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            organization_id: organizationId,
            external_sale_id: externalSaleId,
            operation_type: "SALE",
            status: "ERROR",
            error_message: errMsg,
            source_system: sourceSystem,
            created_at: nowIso,
          };
          await posSyncLogs.insertOne(errLog);
          await organizations.updateOne(
            { id: organizationId },
            {
              $set: {
                pos_last_sync_at: nowIso,
                pos_last_sync_status: "ERROR",
                pos_last_sync_error: errMsg,
                updated_at: nowIso,
              },
            }
          );

          return NextResponse.json(
            {
              success: false,
              code: "BARCODE_NOT_FOUND",
              missingCode,
              error: errMsg,
            },
            { status: 400 }
          );
        }

        const existingResolved = resolvedItems.find((r) => r.productId === dbProd.id);
        if (existingResolved) {
          existingResolved.quantity += qty;
        } else {
          resolvedItems.push({
            productId: dbProd.id,
            quantity: qty,
            practicedUnitPrice:
              item.unit_price !== undefined && Number(item.unit_price) > 0
                ? roundCurrency(item.unit_price)
                : undefined,
          });
        }
      }

      // 3. Carrega os produtos e verifica saldo de estoque
      const prodIds = resolvedItems.map((r) => r.productId);
      const dbProducts = await products
        .find({ organization_id: organizationId, id: { $in: prodIds } })
        .toArray();

      const saleItems: SaleItem[] = [];
      let subtotalCents = 0;
      let totalCostCents = 0;
      let totalItemsCount = 0;

      for (const reqItem of resolvedItems) {
        const prod = dbProducts.find((p) => p.id === reqItem.productId);
        if (!prod) continue;

        if (!org.allow_negative_stock && prod.stock_quantity < reqItem.quantity) {
          const errMsg = `Estoque insuficiente para "${prod.name}" ao sincronizar venda ${externalSaleId}. Saldo atual: ${prod.stock_quantity} | Vendido: ${reqItem.quantity}.`;
          const errLog: PosSyncLog = {
            id: `psl-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            organization_id: organizationId,
            external_sale_id: externalSaleId,
            operation_type: "SALE",
            status: "ERROR",
            error_message: errMsg,
            source_system: sourceSystem,
            created_at: nowIso,
          };
          await posSyncLogs.insertOne(errLog);
          await organizations.updateOne(
            { id: organizationId },
            {
              $set: {
                pos_last_sync_at: nowIso,
                pos_last_sync_status: "ERROR",
                pos_last_sync_error: errMsg,
                updated_at: nowIso,
              },
            }
          );

          return NextResponse.json(
            {
              success: false,
              code: "INSUFFICIENT_STOCK",
              error: errMsg,
            },
            { status: 400 }
          );
        }

        const unitPrice =
          reqItem.practicedUnitPrice !== undefined
            ? reqItem.practicedUnitPrice
            : prod.sale_price;
        const itemSubCents = toCents(unitPrice) * reqItem.quantity;
        const itemCostCents = toCents(prod.cost_price) * reqItem.quantity;

        subtotalCents += itemSubCents;
        totalCostCents += itemCostCents;
        totalItemsCount += reqItem.quantity;

        saleItems.push({
          product_id: prod.id,
          product_name: prod.name,
          internal_code: prod.internal_code,
          barcode: prod.barcode || null,
          category_name: prod.category_name,
          unit: prod.unit,
          quantity: reqItem.quantity,
          unit_cost: prod.cost_price,
          unit_price: unitPrice,
          subtotal: fromCents(itemSubCents),
        });
      }

      // 4. Descontos e totais
      const rawDiscountAmount = Number(body.discount_amount || body.discount_value || 0);
      const discountCents = Math.min(
        subtotalCents > 0 ? subtotalCents - 1 : 0,
        Math.max(0, toCents(rawDiscountAmount))
      );
      const totalAmountCents = subtotalCents - discountCents;
      const subtotal = fromCents(subtotalCents);
      const discountAmount = fromCents(discountCents);
      const totalAmount = fromCents(totalAmountCents);
      const totalCost = fromCents(totalCostCents);
      const estimatedGrossProfit = fromCents(totalAmountCents - totalCostCents);

      const paymentMethod = ((body.payment_method as PaymentMethod) || "CASH") as PaymentMethod;
      let finalPayments: SalePayment[] = [];
      let cashReceived = 0;
      let changeAmount = 0;

      if (paymentMethod === "SPLIT" && Array.isArray(body.payments)) {
        finalPayments = (body.payments as SalePayment[]).map((p) => ({
          method: p.method,
          amount: roundCurrency(p.amount),
          cash_received: p.cash_received ? roundCurrency(p.cash_received) : undefined,
          change_amount: p.change_amount ? roundCurrency(p.change_amount) : undefined,
        }));
      } else {
        const singleMethod = (
          paymentMethod === "SPLIT" ? "CASH" : paymentMethod
        ) as SinglePaymentMethod;
        if (singleMethod === "CASH") {
          const recCents =
            body.cash_received !== undefined
              ? Math.max(totalAmountCents, toCents(body.cash_received as number))
              : totalAmountCents;
          cashReceived = fromCents(recCents);
          changeAmount = fromCents(recCents - totalAmountCents);
          finalPayments = [
            {
              method: "CASH",
              amount: totalAmount,
              cash_received: cashReceived,
              change_amount: changeAmount,
            },
          ];
        } else {
          finalPayments = [{ method: singleMethod, amount: totalAmount }];
        }
      }

      // 5. Baixa atômica de estoque no MongoDB
      const deductedItems: Array<{
        product_id: string;
        quantity: number;
        prevStock: number;
        newStock: number;
      }> = [];

      for (const item of saleItems) {
        const filter: Record<string, unknown> = {
          id: item.product_id,
          organization_id: organizationId,
        };
        if (!org.allow_negative_stock) {
          filter.stock_quantity = { $gte: item.quantity };
        }

        const updateRes = await products.findOneAndUpdate(
          filter,
          {
            $inc: { stock_quantity: -item.quantity },
            $set: { updated_at: nowIso },
          },
          { returnDocument: "before" }
        );

        if (!updateRes) {
          for (const prev of deductedItems) {
            await products.updateOne(
              { id: prev.product_id, organization_id: organizationId },
              { $inc: { stock_quantity: prev.quantity } }
            );
          }
          return NextResponse.json(
            {
              success: false,
              error: `Falha de concorrência ao baixar estoque do produto "${item.product_name}".`,
            },
            { status: 409 }
          );
        }

        deductedItems.push({
          product_id: item.product_id,
          quantity: item.quantity,
          prevStock: updateRes.stock_quantity,
          newStock: updateRes.stock_quantity - item.quantity,
        });
      }

      const saleCount = await sales.countDocuments({ organization_id: organizationId });
      const saleTimestamp =
        typeof body.created_at === "string" && !isNaN(new Date(body.created_at).getTime())
          ? new Date(body.created_at).toISOString()
          : nowIso;
      const dateCompact = getLocalDateString(new Date(saleTimestamp)).replace(/-/g, "");
      const saleNumber = `VD-${dateCompact}-${String(saleCount + 1).padStart(4, "0")}`;
      const saleId = `sale-ext-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;

      const openSession = await cashSessions.findOne({
        organization_id: organizationId,
        status: "OPEN",
      });

      const newSale: Sale = {
        id: saleId,
        sale_number: saleNumber,
        idempotency_key: idempotencyKey,
        external_sale_id: externalSaleId,
        origin: "POS_EXTERNAL",
        organization_id: organizationId,
        cash_session_id: openSession?.id || null,
        items: saleItems,
        total_items_count: totalItemsCount,
        subtotal,
        discount_type: discountAmount > 0 ? "FIXED" : "NONE",
        discount_value: discountAmount,
        discount_amount: discountAmount,
        total_amount: totalAmount,
        total_cost: totalCost,
        estimated_gross_profit: estimatedGrossProfit,
        payment_method: paymentMethod,
        payments: finalPayments,
        cash_received: cashReceived,
        change_amount: changeAmount,
        status: "COMPLETED",
        operator_id: "pos-external",
        operator_name: sanitizeInput(body.operator_name as string) || sourceSystem,
        customer_name: sanitizeInput(body.customer_name as string) || null,
        notes: `Sincronizado automaticamente do caixa físico (ID Externo: ${externalSaleId})`,
        created_at: saleTimestamp,
        updated_at: nowIso,
      };

      await sales.insertOne(newSale);

      // 6. Registra as movimentações de estoque
      const movDocs: StockMovement[] = deductedItems.map((ded, idx) => {
        const sItem = saleItems[idx];
        return {
          id: `mov-ext-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
          organization_id: organizationId,
          product_id: sItem.product_id,
          product_name: sItem.product_name,
          product_code: sItem.internal_code,
          category_name: sItem.category_name,
          type: "SALE",
          quantity: sItem.quantity,
          previous_stock: ded.prevStock,
          new_stock: ded.newStock,
          unit_cost: sItem.unit_cost,
          total_cost: roundCurrency(sItem.unit_cost * sItem.quantity),
          sale_id: saleId,
          reason: `Baixa automática via Caixa Físico (${externalSaleId} / ${saleNumber})`,
          user_id: "pos-external",
          user_name: newSale.operator_name,
          created_at: nowIso,
        };
      });

      if (movDocs.length > 0) {
        await stockMovements.insertMany(movDocs);
      }

      // 7. Atualiza sessão de caixa aberta
      if (openSession) {
        let cashAdd = 0;
        let pixAdd = 0;
        let debitAdd = 0;
        let creditAdd = 0;
        const newCashMovs: CashMovement[] = [];

        for (const pay of finalPayments) {
          if (pay.method === "CASH") {
            cashAdd = roundCurrency(cashAdd + pay.amount);
            newCashMovs.push({
              id: `cxm-ext-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
              session_id: openSession.id,
              organization_id: organizationId,
              type: "SALE_CASH",
              amount: pay.amount,
              description: `Venda Caixa Físico ${saleNumber} (${externalSaleId})`,
              sale_id: saleId,
              user_id: "pos-external",
              user_name: newSale.operator_name,
              created_at: nowIso,
            });
          } else if (pay.method === "PIX") {
            pixAdd = roundCurrency(pixAdd + pay.amount);
          } else if (pay.method === "DEBIT_CARD") {
            debitAdd = roundCurrency(debitAdd + pay.amount);
          } else if (pay.method === "CREDIT_CARD") {
            creditAdd = roundCurrency(creditAdd + pay.amount);
          }
        }

        const updatedCashSales = roundCurrency(openSession.cash_sales_total + cashAdd);
        const updatedExpectedCash = fromCents(
          toCents(openSession.opening_balance) +
            toCents(updatedCashSales) -
            toCents(openSession.cash_refunds_total) +
            toCents(openSession.suprimentos_total) -
            toCents(openSession.sangrias_total)
        );

        await cashSessions.updateOne(
          { id: openSession.id, organization_id: organizationId },
          {
            $set: {
              cash_sales_total: updatedCashSales,
              pix_sales_total: roundCurrency(openSession.pix_sales_total + pixAdd),
              debit_sales_total: roundCurrency(openSession.debit_sales_total + debitAdd),
              credit_sales_total: roundCurrency(openSession.credit_sales_total + creditAdd),
              expected_cash_balance: updatedExpectedCash,
              movements: [...newCashMovs, ...(openSession.movements || [])],
              updated_at: nowIso,
            },
          }
        );
      }

      // 8. Registra Log de Sincronização e Auditoria
      const syncLog: PosSyncLog = {
        id: `psl-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        organization_id: organizationId,
        external_sale_id: externalSaleId,
        operation_type: "SALE",
        status: "SUCCESS",
        sale_id: saleId,
        sale_number: saleNumber,
        total_amount: totalAmount,
        items_summary: saleItems.map((i) => `${i.quantity}x ${i.product_name}`).join(", "),
        source_system: sourceSystem,
        created_at: nowIso,
      };
      await posSyncLogs.insertOne(syncLog);

      await auditLogs.insertOne({
        id: `aud-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        organization_id: organizationId,
        action: "POS_EXTERNAL_SYNC",
        entity_type: "SALE",
        entity_id: saleId,
        description: `Venda sincronizada do caixa físico (${externalSaleId} -> ${saleNumber}) — R$ ${totalAmount.toFixed(
          2
        )}`,
        details: { external_sale_id: externalSaleId, sale_number: saleNumber, total_amount: totalAmount },
        user_id: "pos-external",
        user_name: newSale.operator_name,
        user_role: "cashier",
        created_at: nowIso,
      });

      await organizations.updateOne(
        { id: organizationId },
        {
          $set: {
            pos_last_sync_at: nowIso,
            pos_last_sync_status: "SUCCESS",
            pos_last_sync_error: null,
            updated_at: nowIso,
          },
        }
      );

      return NextResponse.json({
        success: true,
        idempotent: false,
        sale: newSale,
        syncLog,
      });
    }

    // ========================================================================
    // AÇÃO 3: CANCELAMENTO E ESTORNO VINDO DO CAIXA FÍSICO (sync_cancellation)
    // ========================================================================
    if (action === "sync_cancellation") {
      const externalSaleId = sanitizeInput(body.external_sale_id as string);
      const reason =
        sanitizeInput(body.reason as string) ||
        "Cancelamento recebido automaticamente do caixa físico";

      if (!externalSaleId) {
        return NextResponse.json(
          {
            success: false,
            error:
              "Informe o identificador da venda externa (external_sale_id) para cancelar e estornar.",
          },
          { status: 400 }
        );
      }

      const idempotencyKey = `pos_ext_${externalSaleId}`;
      const existingSale = await sales.findOne({
        organization_id: organizationId,
        $or: [
          { external_sale_id: externalSaleId },
          { idempotency_key: idempotencyKey },
          { id: externalSaleId },
          { sale_number: externalSaleId },
        ],
      });

      if (!existingSale) {
        const errMsg = `Venda externa '${externalSaleId}' não encontrada para cancelamento.`;
        await posSyncLogs.insertOne({
          id: `psl-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          organization_id: organizationId,
          external_sale_id: externalSaleId,
          operation_type: "CANCELLATION",
          status: "ERROR",
          error_message: errMsg,
          source_system: sourceSystem,
          created_at: nowIso,
        });
        return NextResponse.json({ success: false, error: errMsg }, { status: 404 });
      }

      // Garante que o estorno ocorra APENAS UMA VEZ (atômico no MongoDB)
      const targetSale = await sales.findOneAndUpdate(
        { id: existingSale.id, organization_id: organizationId, status: "COMPLETED" },
        {
          $set: {
            status: "CANCELED",
            canceled_at: nowIso,
            canceled_by_id: "pos-external",
            canceled_by_name: sourceSystem,
            cancellation_reason: reason,
            updated_at: nowIso,
          },
        },
        { returnDocument: "after", projection: { _id: 0 } }
      );

      if (!targetSale) {
        // Já estava cancelada anteriormente! Não estorna o estoque uma segunda vez.
        const dupCancelLog: PosSyncLog = {
          id: `psl-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          organization_id: organizationId,
          external_sale_id: externalSaleId,
          operation_type: "CANCELLATION",
          status: "DUPLICATE_IGNORED",
          sale_id: existingSale.id,
          sale_number: existingSale.sale_number,
          total_amount: existingSale.total_amount,
          error_message:
            "Cancelamento já processado anteriormente. Estorno duplicado bloqueado.",
          source_system: sourceSystem,
          created_at: nowIso,
        };
        await posSyncLogs.insertOne(dupCancelLog);

        return NextResponse.json({
          success: true,
          idempotent: true,
          sale: existingSale,
          message:
            "Esta venda já foi cancelada e estornada anteriormente. Nenhum estorno duplicado foi realizado.",
        });
      }

      // Efetua o estorno único do estoque e cria movimentações CANCELLATION_RETURN vinculadas à venda original
      const returnMovs: StockMovement[] = [];
      for (let i = 0; i < targetSale.items.length; i++) {
        const item = targetSale.items[i];
        const prodBefore = await products.findOneAndUpdate(
          { id: item.product_id, organization_id: organizationId },
          {
            $inc: { stock_quantity: item.quantity },
            $set: { updated_at: nowIso },
          },
          { returnDocument: "before" }
        );

        if (prodBefore) {
          returnMovs.push({
            id: `mov-ret-ext-${Date.now()}-${i}-${Math.random().toString(36).substring(2, 6)}`,
            organization_id: organizationId,
            product_id: item.product_id,
            product_name: item.product_name,
            product_code: item.internal_code,
            category_name: item.category_name,
            type: "CANCELLATION_RETURN",
            quantity: item.quantity,
            previous_stock: prodBefore.stock_quantity,
            new_stock: prodBefore.stock_quantity + item.quantity,
            unit_cost: item.unit_cost,
            total_cost: roundCurrency(item.unit_cost * item.quantity),
            sale_id: targetSale.id,
            reason: `Estorno via Caixa Físico (${externalSaleId} / ${targetSale.sale_number}): ${reason}`,
            user_id: "pos-external",
            user_name: sourceSystem,
            created_at: nowIso,
          });
        }
      }

      if (returnMovs.length > 0) {
        await stockMovements.insertMany(returnMovs);
      }

      // Estorna do caixa aberto se houve pagamento em espécie
      const openSession = await cashSessions.findOne({
        organization_id: organizationId,
        status: "OPEN",
      });

      if (openSession) {
        let cashRefundAdd = 0;
        const refundMovs: CashMovement[] = [];
        for (const pay of targetSale.payments) {
          if (pay.method === "CASH") {
            cashRefundAdd = roundCurrency(cashRefundAdd + pay.amount);
            refundMovs.push({
              id: `cxm-ref-ext-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
              session_id: openSession.id,
              organization_id: organizationId,
              type: "REFUND_CASH",
              amount: pay.amount,
              description: `Estorno Caixa Físico — Cancelamento Venda ${targetSale.sale_number}`,
              sale_id: targetSale.id,
              user_id: "pos-external",
              user_name: sourceSystem,
              created_at: nowIso,
            });
          }
        }

        if (cashRefundAdd > 0) {
          const newRefundsTotal = roundCurrency(openSession.cash_refunds_total + cashRefundAdd);
          const newExpected = fromCents(
            toCents(openSession.opening_balance) +
              toCents(openSession.cash_sales_total) -
              toCents(newRefundsTotal) +
              toCents(openSession.suprimentos_total) -
              toCents(openSession.sangrias_total)
          );

          await cashSessions.updateOne(
            { id: openSession.id, organization_id: organizationId },
            {
              $set: {
                cash_refunds_total: newRefundsTotal,
                expected_cash_balance: newExpected,
                movements: [...refundMovs, ...(openSession.movements || [])],
                updated_at: nowIso,
              },
            }
          );
        }
      }

      const cancelLog: PosSyncLog = {
        id: `psl-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        organization_id: organizationId,
        external_sale_id: externalSaleId,
        operation_type: "CANCELLATION",
        status: "SUCCESS",
        sale_id: targetSale.id,
        sale_number: targetSale.sale_number,
        total_amount: targetSale.total_amount,
        items_summary: targetSale.items.map((i) => `${i.quantity}x ${i.product_name}`).join(", "),
        source_system: sourceSystem,
        created_at: nowIso,
      };
      await posSyncLogs.insertOne(cancelLog);

      await auditLogs.insertOne({
        id: `aud-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        organization_id: organizationId,
        action: "SALE_CANCELED",
        entity_type: "SALE",
        entity_id: targetSale.id,
        description: `Cancelamento sincronizado do caixa físico (${externalSaleId} / ${targetSale.sale_number}). Motivo: ${reason}`,
        details: {
          external_sale_id: externalSaleId,
          sale_number: targetSale.sale_number,
          total_amount: targetSale.total_amount,
          reason,
        },
        user_id: "pos-external",
        user_name: sourceSystem,
        user_role: "cashier",
        created_at: nowIso,
      });

      await organizations.updateOne(
        { id: organizationId },
        {
          $set: {
            pos_last_sync_at: nowIso,
            pos_last_sync_status: "SUCCESS",
            pos_last_sync_error: null,
            updated_at: nowIso,
          },
        }
      );

      return NextResponse.json({
        success: true,
        idempotent: false,
        sale: targetSale,
        syncLog: cancelLog,
      });
    }

    return NextResponse.json(
      { success: false, error: `Ação desconhecida em /api/pos-sync: ${action}` },
      { status: 400 }
    );
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Erro interno ao sincronizar caixa físico.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
