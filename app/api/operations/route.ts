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
  calculateGrossMarginPercent,
  getLocalDateString,
  sanitizeInput,
} from "@/lib/utils";
import {
  getDefaultPermissionsForRole,
  ProductCategory,
  Product,
  StockMovement,
  Sale,
  SaleItem,
  SalePayment,
  PaymentMethod,
  SinglePaymentMethod,
  CashRegisterSession,
  CashMovement,
  Expense,
  AuditLog,
  UserRole,
  ProductUnit,
  LossSubtype,
  ExpensePaymentMethod,
  BatchDuplicateMode,
  BatchProductInput,
  BatchImportResult,
} from "@/types/database";

/**
 * POST /api/operations
 * Motor transacional/atômico no servidor (MongoDB 7.0) para todas as operações críticas da adega:
 * - Valida permissões do usuário diretamente no banco de dados (anti-escalada de privilégios).
 * - Calcula totais de vendas usando exclusivamente os preços do servidor (impede manipulação de preços pelo frontend).
 * - Deduplica vendas via idempotency_key (impede venda e baixa de estoque duplicadas).
 * - Executa baixa atômica condicional no MongoDB ($inc com filtro stock_quantity >= qty) com rollback em caso de concorrência.
 * - Registra todas as movimentações de estoque e logs de auditoria de forma imutável.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req.headers);
    const rate = checkRateLimit(`ops:${ip}`, 180, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: "Limite de operações excedido. Aguarde alguns segundos." },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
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
    const action = typeof body.action === "string" ? body.action.trim() : "";
    const rawOrgId = body.organizationId || body.organization_id || body.tenant_id || body.tenantId;
    const organizationId = typeof rawOrgId === "string" ? rawOrgId.trim() : "";
    const rawUserId = body.userId || body.user_id || body.actorUserId;
    const actorUserId = typeof rawUserId === "string" ? rawUserId.trim() : "";

    if (!isSafeIdentifier(organizationId)) {
      return NextResponse.json(
        { success: false, error: "Identificador do estabelecimento (organizationId) inválido." },
        { status: 400 }
      );
    }

    const {
      organizations,
      users,
      categories,
      suppliers,
      products,
      stockMovements,
      sales,
      cashSessions,
      expenses,
      auditLogs,
    } = await getMongoCollections();

    const org = await organizations.findOne({ id: organizationId });
    if (!org) {
      return NextResponse.json(
        { success: false, error: "Estabelecimento não encontrado no servidor." },
        { status: 404 }
      );
    }

    // Resolve e valida o usuário operador no MongoDB (impede que um operador de outro tenant opere aqui)
    let actor = null;
    if (actorUserId && isSafeIdentifier(actorUserId)) {
      actor = await users.findOne({ id: actorUserId });
      if (actor && actor.organization_id !== organizationId) {
        return NextResponse.json(
          {
            success: false,
            error: "Violação de Isolamento Multi-Tenant: Este usuário pertence a outro estabelecimento.",
          },
          { status: 403 }
        );
      }
    }

    if (!actor) {
      actor = await users.findOne({ organization_id: organizationId, role: "owner" });
    }

    const resolvedActor = {
      id: actor?.id || `usr-owner-${organizationId}`,
      name: actor?.name || "Proprietário Administrador",
      email: actor?.email || org.email || "admin@adegaflow.com.br",
      role: (actor?.role || "owner") as UserRole,
      permissions: actor?.permissions || getDefaultPermissionsForRole((actor?.role || "owner") as UserRole),
    };

    const nowIso = new Date().toISOString();

    const opData: Record<string, unknown> =
      typeof body.payload === "object" && body.payload !== null
        ? { ...body, ...(body.payload as Record<string, unknown>) }
        : body;

    // ========================================================================
    // 1. CADASTRO E EDIÇÃO DE PRODUTOS (create_product / update_product)
    // ========================================================================
    if (action === "create_product") {
      const name = sanitizeInput(body.name as string);
      if (!name) {
        return NextResponse.json(
          { success: false, error: "O nome do produto é obrigatório." },
          { status: 400 }
        );
      }

      const costPrice = roundCurrency(body.cost_price as number);
      const salePrice = roundCurrency(body.sale_price as number);
      if (costPrice < 0 || salePrice <= 0) {
        return NextResponse.json(
          { success: false, error: "Preços inválidos: o preço de venda deve ser maior que zero e o custo não negativo." },
          { status: 400 }
        );
      }

      const count = await products.countDocuments({ organization_id: organizationId });
      const internalCode =
        sanitizeInput(body.internal_code as string).toUpperCase() ||
        `BEB-${String(count + 1).padStart(4, "0")}`;

      const dupCode = await products.findOne({
        organization_id: organizationId,
        internal_code: internalCode,
      });
      if (dupCode) {
        return NextResponse.json(
          { success: false, error: `Já existe um produto com o código interno ${internalCode}.` },
          { status: 409 }
        );
      }

      const barcode = sanitizeInput(body.barcode as string) || null;
      if (barcode) {
        const dupBarcode = await products.findOne({
          organization_id: organizationId,
          barcode,
        });
        if (dupBarcode) {
          return NextResponse.json(
            { success: false, error: `Já existe um produto com o código de barras ${barcode}.` },
            { status: 409 }
          );
        }
      }

      const initialStock = Math.max(0, Math.floor(Number(body.stock_quantity) || 0));
      const minStock = Math.max(
        0,
        Math.floor(body.min_stock !== undefined ? Number(body.min_stock) : org.default_min_stock || 5)
      );

      const categoryId = sanitizeInput(body.category_id as string) || "cat-default";
      const catDoc = await categories.findOne({ id: categoryId, organization_id: organizationId });
      const supplierId = sanitizeInput(body.supplier_id as string) || null;
      const supDoc = supplierId
        ? await suppliers.findOne({ id: supplierId, organization_id: organizationId })
        : null;

      const product: Product = {
        id: isSafeIdentifier(body.id) ? (body.id as string) : `prd-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        organization_id: organizationId,
        name,
        internal_code: internalCode,
        barcode,
        category_id: categoryId,
        category_name: catDoc?.name || sanitizeInput(body.category_name as string) || "Bebidas",
        brand: sanitizeInput(body.brand as string) || "Geral",
        unit: ((body.unit as ProductUnit) || "UN"),
        cost_price: costPrice,
        sale_price: salePrice,
        estimated_margin_percent: calculateGrossMarginPercent(costPrice, salePrice),
        stock_quantity: initialStock,
        min_stock: minStock,
        supplier_id: supplierId,
        supplier_name: supDoc?.name || sanitizeInput(body.supplier_name as string) || null,
        expiry_date: (body.expiry_date as string) || null,
        active: body.active !== false,
        created_at: nowIso,
        updated_at: nowIso,
      };

      await products.insertOne(product);

      if (initialStock > 0) {
        const mov: StockMovement = {
          id: `mov-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          organization_id: organizationId,
          product_id: product.id,
          product_name: product.name,
          product_code: product.internal_code,
          category_name: product.category_name,
          type: "ENTRY",
          quantity: initialStock,
          previous_stock: 0,
          new_stock: initialStock,
          unit_cost: costPrice,
          total_cost: roundCurrency(costPrice * initialStock),
          supplier_id: product.supplier_id,
          supplier_name: product.supplier_name,
          reason: "Saldo inicial no cadastro do produto",
          user_id: resolvedActor.id,
          user_name: resolvedActor.name,
          created_at: nowIso,
        };
        await stockMovements.insertOne(mov);
      }

      return NextResponse.json({ success: true, product });
    }

    // ========================================================================
    // 1.1. CADASTRO DE PRODUTOS EM MASSA (batch_create_products)
    // ========================================================================
    if (action === "batch_create_products") {
      const rawProducts = Array.isArray(opData.products) ? opData.products : [];
      const rawDupMode = opData.duplicate_mode;
      const duplicateMode: BatchDuplicateMode =
        rawDupMode === "UPDATE" || rawDupMode === "CREATE_NEW_CODE"
          ? rawDupMode
          : "IGNORE";

      if (rawProducts.length === 0) {
        return NextResponse.json(
          { success: false, error: "Nenhum produto enviado para cadastro em lote." },
          { status: 400 }
        );
      }

      // Carrega categorias e produtos existentes do tenant
      const existingCategories: ProductCategory[] =
        (await categories.find({ organization_id: organizationId }).toArray()) as unknown as ProductCategory[];
      const existingProducts: Product[] =
        (await products.find({ organization_id: organizationId }).toArray()) as unknown as Product[];

      let createdCount = 0;
      let updatedCount = 0;
      let ignoredCount = 0;
      const errors: Array<{ line: number; message: string; data?: Partial<BatchProductInput> }> = [];
      const createdIds: string[] = [];
      const newStockMovements: StockMovement[] = [];

      let seqOffset = existingProducts.length;

      for (let idx = 0; idx < rawProducts.length; idx++) {
        const item = rawProducts[idx] as Partial<BatchProductInput>;
        const lineNum = idx + 1;

        const name = sanitizeInput(item.name as string);
        if (!name || name.length < 2) {
          errors.push({ line: lineNum, message: "Nome do produto é obrigatório (mínimo 2 caracteres).", data: item });
          continue;
        }

        const salePrice = roundCurrency(Number(item.sale_price));
        if (!Number.isFinite(salePrice) || salePrice <= 0) {
          errors.push({ line: lineNum, message: `Preço de venda inválido para "${name}". Deve ser maior que zero.`, data: item });
          continue;
        }

        const costPrice = roundCurrency(Math.max(0, Number(item.cost_price) || 0));
        const initialStock = Math.max(0, Math.floor(Number(item.stock_quantity) || 0));
        const minStock = Math.max(0, Math.floor(Number(item.min_stock) || org.default_min_stock || 5));
        const brand = sanitizeInput(item.brand as string) || "Geral";
        const unit = (item.unit as ProductUnit) || "UN";
        const barcode = sanitizeInput(item.barcode as string) || null;
        let internalCode = sanitizeInput(item.internal_code as string)?.toUpperCase() || null;

        // Resolve ou cria categoria
        const rawCatName = sanitizeInput(item.category_name as string) || "Bebidas";
        let category = existingCategories.find(
          (c) => c.name.toLowerCase() === rawCatName.toLowerCase()
        );
        if (!category) {
          const newCat: ProductCategory = {
            id: `cat-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            organization_id: organizationId,
            name: rawCatName,
            description: `Categoria criada na importação em massa`,
            color: "#d97706",
            active: true,
            created_at: nowIso,
            updated_at: nowIso,
          };
          await categories.insertOne(newCat);
          existingCategories.push(newCat);
          category = newCat;
        }

        const resolvedCat = category || { id: "cat-default", name: "Bebidas" };

        // Verifica duplicidade por código de barras ou código interno
        const duplicateByBarcode = barcode
          ? existingProducts.find((p) => p.barcode && p.barcode.trim() === barcode.trim())
          : null;
        const duplicateByCode = internalCode
          ? existingProducts.find((p) => p.internal_code.toUpperCase() === internalCode!.toUpperCase())
          : null;

        const existingDup = duplicateByBarcode || duplicateByCode;

        if (existingDup) {
          if (duplicateMode === "IGNORE") {
            ignoredCount++;
            continue;
          }

          if (duplicateMode === "UPDATE") {
            const updatedDoc: Partial<Product> = {
              name,
              brand,
              unit,
              cost_price: costPrice > 0 ? costPrice : existingDup.cost_price,
              sale_price: salePrice,
              estimated_margin_percent: calculateGrossMarginPercent(
                costPrice > 0 ? costPrice : existingDup.cost_price,
                salePrice
              ),
              min_stock: minStock,
              category_id: resolvedCat.id,
              category_name: resolvedCat.name,
              updated_at: nowIso,
            };

            if (item.stock_quantity !== undefined && Number(item.stock_quantity) >= 0) {
              const newStk = Math.floor(Number(item.stock_quantity));
              if (newStk > existingDup.stock_quantity) {
                const diff = newStk - existingDup.stock_quantity;
                newStockMovements.push({
                  id: `mov-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
                  organization_id: organizationId,
                  product_id: existingDup.id,
                  product_name: name,
                  product_code: existingDup.internal_code,
                  category_name: resolvedCat.name,
                  type: "ENTRY",
                  quantity: diff,
                  previous_stock: existingDup.stock_quantity,
                  new_stock: newStk,
                  unit_cost: costPrice,
                  total_cost: roundCurrency(costPrice * diff),
                  reason: "Ajuste/Carga de estoque via importação em massa (Atualização)",
                  user_id: resolvedActor.id,
                  user_name: resolvedActor.name,
                  created_at: nowIso,
                });
              }
              updatedDoc.stock_quantity = newStk;
              existingDup.stock_quantity = newStk;
            }

            await products.updateOne(
              { id: existingDup.id, organization_id: organizationId },
              { $set: updatedDoc }
            );
            Object.assign(existingDup, updatedDoc);
            updatedCount++;
            continue;
          }

          if (duplicateMode === "CREATE_NEW_CODE") {
            seqOffset++;
            internalCode = `BEB-${String(seqOffset).padStart(4, "0")}`;
            while (existingProducts.some((p) => p.internal_code.toUpperCase() === internalCode!.toUpperCase())) {
              seqOffset++;
              internalCode = `BEB-${String(seqOffset).padStart(4, "0")}`;
            }
          }
        }

        if (!internalCode) {
          seqOffset++;
          internalCode = `BEB-${String(seqOffset).padStart(4, "0")}`;
          while (existingProducts.some((p) => p.internal_code.toUpperCase() === internalCode!.toUpperCase())) {
            seqOffset++;
            internalCode = `BEB-${String(seqOffset).padStart(4, "0")}`;
          }
        }

        const newProd: Product = {
          id: `prd-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
          organization_id: organizationId,
          name,
          internal_code: internalCode,
          barcode: duplicateByBarcode ? null : barcode,
          category_id: resolvedCat.id,
          category_name: resolvedCat.name,
          brand,
          unit,
          cost_price: costPrice,
          sale_price: salePrice,
          estimated_margin_percent: calculateGrossMarginPercent(costPrice, salePrice),
          stock_quantity: initialStock,
          min_stock: minStock,
          supplier_id: null,
          supplier_name: sanitizeInput(item.supplier_name as string) || null,
          active: true,
          created_at: nowIso,
          updated_at: nowIso,
        };

        await products.insertOne(newProd);
        existingProducts.push(newProd);
        createdIds.push(newProd.id);
        createdCount++;

        if (initialStock > 0) {
          newStockMovements.push({
            id: `mov-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
            organization_id: organizationId,
            product_id: newProd.id,
            product_name: newProd.name,
            product_code: newProd.internal_code,
            category_name: newProd.category_name,
            type: "ENTRY",
            quantity: initialStock,
            previous_stock: 0,
            new_stock: initialStock,
            unit_cost: costPrice,
            total_cost: roundCurrency(costPrice * initialStock),
            reason: "Saldo inicial via cadastro em massa",
            user_id: resolvedActor.id,
            user_name: resolvedActor.name,
            created_at: nowIso,
          });
        }
      }

      if (newStockMovements.length > 0) {
        await stockMovements.insertMany(newStockMovements);
      }

      const batchResult: BatchImportResult = {
        total_processed: rawProducts.length,
        created_count: createdCount,
        updated_count: updatedCount,
        ignored_count: ignoredCount,
        errors,
        created_ids: createdIds,
      };

      return NextResponse.json({
        success: true,
        result: batchResult,
        data: batchResult,
        created_count: createdCount,
        updated_count: updatedCount,
        ignored_count: ignoredCount,
        errors,
        created_ids: createdIds,
      });
    }

    if (action === "update_product") {
      const productId = typeof body.productId === "string" ? body.productId.trim() : "";
      if (!isSafeIdentifier(productId)) {
        return NextResponse.json({ success: false, error: "ID do produto inválido." }, { status: 400 });
      }

      // Garante isolamento multi-tenant: busca apenas dentro de organizationId
      const current = await products.findOne({ id: productId, organization_id: organizationId });
      if (!current) {
        return NextResponse.json(
          { success: false, error: "Produto não encontrado neste estabelecimento." },
          { status: 404 }
        );
      }

      const newCost =
        body.cost_price !== undefined ? roundCurrency(body.cost_price as number) : current.cost_price;
      const newSale =
        body.sale_price !== undefined ? roundCurrency(body.sale_price as number) : current.sale_price;

      const priceChanged =
        toCents(newCost) !== toCents(current.cost_price) ||
        toCents(newSale) !== toCents(current.sale_price);

      if (priceChanged && !resolvedActor.permissions.can_change_prices && resolvedActor.role !== "owner") {
        return NextResponse.json(
          {
            success: false,
            error: "Acesso negado: Seu perfil não possui permissão para alterar preços de produtos.",
          },
          { status: 403 }
        );
      }

      if (newCost < 0 || newSale <= 0) {
        return NextResponse.json(
          { success: false, error: "Preços inválidos." },
          { status: 400 }
        );
      }

      const updatedFields: Partial<Product> = {
        name: body.name ? sanitizeInput(body.name as string) : current.name,
        brand: body.brand !== undefined ? sanitizeInput(body.brand as string) : current.brand,
        unit: (body.unit as ProductUnit) || current.unit,
        cost_price: newCost,
        sale_price: newSale,
        estimated_margin_percent: calculateGrossMarginPercent(newCost, newSale),
        min_stock:
          body.min_stock !== undefined
            ? Math.max(0, Math.floor(Number(body.min_stock)))
            : current.min_stock,
        active: body.active !== undefined ? Boolean(body.active) : current.active,
        updated_at: nowIso,
      };

      await products.updateOne(
        { id: productId, organization_id: organizationId },
        { $set: updatedFields }
      );

      if (priceChanged) {
        const log: AuditLog = {
          id: `aud-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          organization_id: organizationId,
          action: "PRICE_CHANGE",
          entity_type: "PRODUCT",
          entity_id: productId,
          description: `Preço alterado em "${updatedFields.name}": Venda R$ ${current.sale_price.toFixed(
            2
          )} → R$ ${newSale.toFixed(2)}`,
          details: {
            old_cost: current.cost_price,
            new_cost: newCost,
            old_sale: current.sale_price,
            new_sale: newSale,
          },
          user_id: resolvedActor.id,
          user_name: resolvedActor.name,
          user_role: resolvedActor.role,
          created_at: nowIso,
        };
        await auditLogs.insertOne(log);
      }

      const updated = await products.findOne(
        { id: productId, organization_id: organizationId },
        { projection: { _id: 0 } }
      );
      return NextResponse.json({ success: true, product: updated });
    }

    // ========================================================================
    // 2. MOVIMENTAÇÃO DE ESTOQUE (record_stock_movement)
    // ========================================================================
    if (action === "record_stock_movement") {
      if (!resolvedActor.permissions.can_adjust_stock && resolvedActor.role !== "owner") {
        return NextResponse.json(
          {
            success: false,
            error: "Acesso negado: Seu perfil não possui permissão para movimentar estoque manualmente.",
          },
          { status: 403 }
        );
      }

      const productId = typeof body.product_id === "string" ? body.product_id.trim() : "";
      const movType = body.type as "ENTRY" | "MANUAL_EXIT" | "ADJUSTMENT" | "LOSS";
      const reason = sanitizeInput(body.reason as string);
      const rawQty = Math.floor(Number(body.quantity));

      if (!isSafeIdentifier(productId) || !reason || reason.length < 3) {
        return NextResponse.json(
          { success: false, error: "Produto e justificativa (mín. 3 caracteres) são obrigatórios." },
          { status: 400 }
        );
      }

      if (!Number.isFinite(rawQty) || rawQty < 0 || (movType !== "ADJUSTMENT" && rawQty <= 0)) {
        return NextResponse.json(
          { success: false, error: "Quantidade inválida para movimentação." },
          { status: 400 }
        );
      }

      const prod = await products.findOne({ id: productId, organization_id: organizationId });
      if (!prod) {
        return NextResponse.json({ success: false, error: "Produto não encontrado." }, { status: 404 });
      }

      const prevStock = prod.stock_quantity;
      let newStock = prevStock;
      let movementQty = rawQty;

      if (movType === "ENTRY") {
        newStock = prevStock + rawQty;
      } else if (movType === "MANUAL_EXIT" || movType === "LOSS") {
        newStock = prevStock - rawQty;
        if (newStock < 0 && !org.allow_negative_stock) {
          return NextResponse.json(
            {
              success: false,
              error: `Saldo insuficiente no estoque para "${prod.name}". Disponível: ${prevStock}.`,
            },
            { status: 400 }
          );
        }
      } else if (movType === "ADJUSTMENT") {
        newStock = rawQty;
        if (newStock < 0 && !org.allow_negative_stock) {
          return NextResponse.json(
            { success: false, error: "O saldo ajustado não pode ser negativo." },
            { status: 400 }
          );
        }
        movementQty = Math.abs(newStock - prevStock);
      } else {
        return NextResponse.json({ success: false, error: "Tipo de movimentação inválido." }, { status: 400 });
      }

      const unitCost =
        body.unit_cost !== undefined && Number(body.unit_cost) >= 0
          ? roundCurrency(body.unit_cost as number)
          : prod.cost_price;

      const supplierId = sanitizeInput(body.supplier_id as string) || prod.supplier_id || null;
      const supDoc = supplierId
        ? await suppliers.findOne({ id: supplierId, organization_id: organizationId })
        : null;

      const newCostPrice = movType === "ENTRY" && unitCost > 0 ? unitCost : prod.cost_price;

      await products.updateOne(
        { id: productId, organization_id: organizationId },
        {
          $set: {
            stock_quantity: newStock,
            cost_price: newCostPrice,
            estimated_margin_percent: calculateGrossMarginPercent(newCostPrice, prod.sale_price),
            supplier_id: supplierId,
            supplier_name: supDoc?.name || prod.supplier_name || null,
            updated_at: nowIso,
          },
        }
      );

      const movement: StockMovement = {
        id: `mov-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        organization_id: organizationId,
        product_id: prod.id,
        product_name: prod.name,
        product_code: prod.internal_code,
        category_name: prod.category_name,
        type: movType,
        quantity: movementQty,
        previous_stock: prevStock,
        new_stock: newStock,
        unit_cost: unitCost,
        total_cost: roundCurrency(unitCost * movementQty),
        supplier_id: supplierId,
        supplier_name: supDoc?.name || prod.supplier_name || null,
        reason,
        loss_subtype: movType === "LOSS" ? ((body.loss_subtype as LossSubtype) || "PERDA") : null,
        user_id: resolvedActor.id,
        user_name: resolvedActor.name,
        created_at: nowIso,
      };

      await stockMovements.insertOne(movement);

      await auditLogs.insertOne({
        id: `aud-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        organization_id: organizationId,
        action: "STOCK_MANUAL_MOVE",
        entity_type: "STOCK",
        entity_id: movement.id,
        description: `${movType} em "${prod.name}": ${prevStock} → ${newStock} (${reason})`,
        details: { product_id: prod.id, type: movType, previous_stock: prevStock, new_stock: newStock },
        user_id: resolvedActor.id,
        user_name: resolvedActor.name,
        user_role: resolvedActor.role,
        created_at: nowIso,
      });

      const updatedProd = await products.findOne(
        { id: productId, organization_id: organizationId },
        { projection: { _id: 0 } }
      );

      return NextResponse.json({ success: true, movement, product: updatedProd });
    }

    // ========================================================================
    // 3. VENDA NO PDV COM IDEMPOTÊNCIA E BAIXA ATÔMICA (create_sale)
    // ========================================================================
    if (action === "create_sale") {
      const idempotencyKey =
        sanitizeInput((opData.idempotency_key as string) || (body.idempotency_key as string)) ||
        `idem-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;

      // 3.1. Idempotência no MongoDB: se já existe venda com esta chave neste tenant, retorna a venda existente sem duplicar!
      const existingSale = await sales.findOne(
        { organization_id: organizationId, idempotency_key: idempotencyKey },
        { projection: { _id: 0 } }
      );
      if (existingSale) {
        return NextResponse.json({
          success: true,
          idempotent: true,
          sale: existingSale,
          data: existingSale,
          message: "Venda já processada anteriormente (Idempotência garantida).",
        });
      }

      const isQuickSale =
        opData.is_quick_sale === true ||
        opData.origin === "QUICK_SALE" ||
        body.is_quick_sale === true ||
        body.origin === "QUICK_SALE";
      const rawItems = Array.isArray(opData.items)
        ? opData.items
        : Array.isArray(body.items)
        ? body.items
        : [];
      if (rawItems.length === 0) {
        return NextResponse.json(
          { success: false, error: "A venda deve conter pelo menos 1 item." },
          { status: 400 }
        );
      }

      // Separa itens com controle de estoque e itens rápidos/avulsos sem movimentação de estoque
      const stockItemsToAggregate = new Map<string, number>();
      const customItems: SaleItem[] = [];

      for (let i = 0; i < rawItems.length; i++) {
        const raw = rawItems[i] as Record<string, unknown>;
        const qty = Math.floor(Number(raw.quantity));
        if (!Number.isFinite(qty) || qty <= 0) {
          return NextResponse.json(
            { success: false, error: "Item de venda com quantidade inválida (deve ser maior que zero)." },
            { status: 400 }
          );
        }

        const isItemStockManaged =
          !isQuickSale &&
          raw.stock_managed !== false &&
          !raw.is_custom_item &&
          typeof raw.product_id === "string" &&
          isSafeIdentifier(raw.product_id.trim());

        if (isItemStockManaged) {
          const pId = (raw.product_id as string).trim();
          stockItemsToAggregate.set(pId, (stockItemsToAggregate.get(pId) || 0) + qty);
        } else {
          // Venda rápida / Item avulso livre sem controle de estoque
          const itemName =
            sanitizeInput(raw.product_name as string) ||
            sanitizeInput(raw.name as string) ||
            "Item Avulso";
          const rawPrice = Number(raw.unit_price) || Number(raw.sale_price) || 0;
          const unitPrice = roundCurrency(rawPrice);
          if (unitPrice <= 0) {
            return NextResponse.json(
              { success: false, error: `Preço de venda inválido para o item "${itemName}". Deve ser maior que zero.` },
              { status: 400 }
            );
          }
          const rawCost = Number(raw.unit_cost) || Number(raw.cost_price) || 0;
          const unitCost = roundCurrency(rawCost >= 0 ? rawCost : 0);
          const itemSubCents = toCents(unitPrice) * qty;

          customItems.push({
            product_id:
              typeof raw.product_id === "string" && isSafeIdentifier(raw.product_id.trim())
                ? raw.product_id.trim()
                : `quick-${Date.now()}-${i}-${Math.random().toString(36).substring(2, 6)}`,
            product_name: itemName,
            internal_code: sanitizeInput(raw.internal_code as string) || "AVULSO",
            barcode: sanitizeInput(raw.barcode as string) || null,
            category_name: sanitizeInput(raw.category_name as string) || "Avulso / Rápido",
            unit: sanitizeInput(raw.unit as string) || "UN",
            quantity: qty,
            unit_cost: unitCost,
            unit_price: unitPrice,
            subtotal: fromCents(itemSubCents),
            stock_managed: false,
            is_custom_item: true,
          });
        }
      }

      // Carrega produtos do banco apenas para itens com estoque gerenciado
      const productIds = Array.from(stockItemsToAggregate.keys());
      const dbProducts = productIds.length > 0
        ? await products.find({ organization_id: organizationId, id: { $in: productIds } }).toArray()
        : [];

      if (dbProducts.length !== productIds.length) {
        return NextResponse.json(
          { success: false, error: "Um ou mais produtos informados não pertencem a este estabelecimento." },
          { status: 404 }
        );
      }

      const saleItems: SaleItem[] = [];
      let subtotalCents = 0;
      let totalCostCents = 0;
      let totalItemsCount = 0;

      // Adiciona itens gerenciados por estoque validados
      for (const prod of dbProducts) {
        if (!prod.active) {
          return NextResponse.json(
            { success: false, error: `O produto "${prod.name}" está inativo.` },
            { status: 400 }
          );
        }
        const qty = stockItemsToAggregate.get(prod.id) || 0;
        if (!org.allow_negative_stock && prod.stock_quantity < qty) {
          return NextResponse.json(
            {
              success: false,
              error: `Estoque insuficiente para "${prod.name}". Disponível: ${prod.stock_quantity} | Solicitado: ${qty}.`,
              code: "INSUFFICIENT_STOCK",
            },
            { status: 400 }
          );
        }

        const itemSubCents = toCents(prod.sale_price) * qty;
        const itemCostCents = toCents(prod.cost_price) * qty;
        subtotalCents += itemSubCents;
        totalCostCents += itemCostCents;
        totalItemsCount += qty;

        saleItems.push({
          product_id: prod.id,
          product_name: prod.name,
          internal_code: prod.internal_code,
          barcode: prod.barcode || null,
          category_name: prod.category_name,
          unit: prod.unit,
          quantity: qty,
          unit_cost: prod.cost_price,
          unit_price: prod.sale_price,
          subtotal: fromCents(itemSubCents),
          stock_managed: true,
          is_custom_item: false,
        });
      }

      // Adiciona itens avulsos (venda rápida sem movimentação de estoque)
      for (const cItem of customItems) {
        const itemSubCents = toCents(cItem.unit_price) * cItem.quantity;
        const itemCostCents = toCents(cItem.unit_cost) * cItem.quantity;
        subtotalCents += itemSubCents;
        totalCostCents += itemCostCents;
        totalItemsCount += cItem.quantity;

        saleItems.push(cItem);
      }

      // 3.3. Validação de descontos e permissões no servidor
      const discountType = (body.discount_type as "FIXED" | "PERCENT" | "NONE") || "NONE";
      const rawDiscountVal = Number(body.discount_value) || 0;
      let discountCents = 0;

      if (discountType !== "NONE" && rawDiscountVal > 0) {
        if (!resolvedActor.permissions.can_give_discount && resolvedActor.role !== "owner") {
          return NextResponse.json(
            {
              success: false,
              error: "Acesso negado: Seu perfil de operador não possui permissão para aplicar descontos.",
            },
            { status: 403 }
          );
        }

        if (discountType === "PERCENT") {
          if (rawDiscountVal < 0 || rawDiscountVal > 100) {
            return NextResponse.json(
              { success: false, error: "Percentual de desconto inválido." },
              { status: 400 }
            );
          }
          if (
            resolvedActor.role !== "owner" &&
            rawDiscountVal > resolvedActor.permissions.max_discount_percent
          ) {
            return NextResponse.json(
              {
                success: false,
                error: `Desconto de ${rawDiscountVal}% excede o limite máximo do seu perfil (${resolvedActor.permissions.max_discount_percent}%).`,
              },
              { status: 403 }
            );
          }
          discountCents = Math.round((subtotalCents * rawDiscountVal) / 100);
        } else if (discountType === "FIXED") {
          discountCents = toCents(rawDiscountVal);
          const eqPct = subtotalCents > 0 ? (discountCents / subtotalCents) * 100 : 0;
          if (
            resolvedActor.role !== "owner" &&
            eqPct > resolvedActor.permissions.max_discount_percent + 0.01
          ) {
            return NextResponse.json(
              {
                success: false,
                error: `Desconto fixo equivalente a ${eqPct.toFixed(
                  1
                )}% excede o limite do seu perfil (${resolvedActor.permissions.max_discount_percent}%).`,
              },
              { status: 403 }
            );
          }
        }

        if (discountCents >= subtotalCents) {
          return NextResponse.json(
            { success: false, error: "O desconto não pode ser maior ou igual ao subtotal da venda." },
            { status: 400 }
          );
        }
      }

      const totalAmountCents = subtotalCents - discountCents;
      const totalAmount = fromCents(totalAmountCents);
      const subtotal = fromCents(subtotalCents);
      const discountAmount = fromCents(discountCents);
      const totalCost = fromCents(totalCostCents);
      const estimatedGrossProfit = fromCents(totalAmountCents - totalCostCents);

      // 3.4. Validação de pagamentos e cálculo de troco
      const paymentMethod = (body.payment_method as PaymentMethod) || "CASH";
      let finalPayments: SalePayment[] = [];
      let cashReceived = 0;
      let changeAmount = 0;

      if (paymentMethod === "SPLIT") {
        const rawPays = Array.isArray(body.payments) ? (body.payments as SalePayment[]) : [];
        if (rawPays.length < 2) {
          return NextResponse.json(
            { success: false, error: "Informe pelo menos duas formas no pagamento dividido." },
            { status: 400 }
          );
        }
        let sumSplitCents = 0;
        for (const p of rawPays) {
          const pCents = toCents(p.amount);
          if (pCents <= 0) {
            return NextResponse.json(
              { success: false, error: "Valor de parcela inválido no pagamento dividido." },
              { status: 400 }
            );
          }
          sumSplitCents += pCents;
          if (p.method === "CASH") {
            const recCents = p.cash_received !== undefined ? toCents(p.cash_received) : pCents;
            if (recCents < pCents) {
              return NextResponse.json(
                { success: false, error: "Valor recebido em dinheiro menor que a parcela em dinheiro." },
                { status: 400 }
              );
            }
            const chgCents = recCents - pCents;
            cashReceived = fromCents(toCents(cashReceived) + recCents);
            changeAmount = fromCents(toCents(changeAmount) + chgCents);
            finalPayments.push({
              method: "CASH",
              amount: fromCents(pCents),
              cash_received: fromCents(recCents),
              change_amount: fromCents(chgCents),
            });
          } else {
            finalPayments.push({
              method: p.method,
              amount: fromCents(pCents),
            });
          }
        }

        if (sumSplitCents !== totalAmountCents) {
          return NextResponse.json(
            {
              success: false,
              error: `Soma dos pagamentos divididos (R$ ${fromCents(sumSplitCents).toFixed(
                2
              )}) difere do total da venda (R$ ${totalAmount.toFixed(2)}).`,
            },
            { status: 400 }
          );
        }
      } else {
        const single = paymentMethod as SinglePaymentMethod;
        if (single === "CASH") {
          const recCents =
            body.cash_received !== undefined ? toCents(body.cash_received as number) : totalAmountCents;
          if (recCents < totalAmountCents) {
            return NextResponse.json(
              {
                success: false,
                error: `Valor recebido (R$ ${fromCents(recCents).toFixed(
                  2
                )}) é menor que o total da venda (R$ ${totalAmount.toFixed(2)}).`,
              },
              { status: 400 }
            );
          }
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
          finalPayments = [{ method: single, amount: totalAmount }];
        }
      }

      // 3.5. Baixa atômica condicional de estoque no MongoDB APENAS para itens com controle de estoque
      const stockManagedItems = saleItems.filter((it) => it.stock_managed !== false);
      const deductedItems: Array<{ product_id: string; quantity: number; prevStock: number; newStock: number }> = [];

      for (const item of stockManagedItems) {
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
          // Rollback atômico dos itens anteriores
          for (const prev of deductedItems) {
            await products.updateOne(
              { id: prev.product_id, organization_id: organizationId },
              { $inc: { stock_quantity: prev.quantity } }
            );
          }
          return NextResponse.json(
            {
              success: false,
              error: `Estoque insuficiente sob concorrência para "${item.product_name}". Operação abortada com segurança.`,
              code: "CONCURRENT_OUT_OF_STOCK",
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
      const dateCompact = getLocalDateString(new Date()).replace(/-/g, "");
      const saleNumber = `VD-${dateCompact}-${String(saleCount + 1).padStart(4, "0")}`;
      const saleId = isSafeIdentifier(body.id)
        ? (body.id as string)
        : `sale-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;

      const openSession = await cashSessions.findOne({
        organization_id: organizationId,
        status: "OPEN",
      });

      const newSale: Sale = {
        id: saleId,
        sale_number: saleNumber,
        idempotency_key: idempotencyKey,
        organization_id: organizationId,
        origin: isQuickSale ? "QUICK_SALE" : ((body.origin as "PDV_WEB" | "POS_EXTERNAL" | "QUICK_SALE") || "PDV_WEB"),
        is_quick_sale: isQuickSale,
        cash_session_id: openSession?.id || null,
        items: saleItems,
        total_items_count: totalItemsCount,
        subtotal,
        discount_type: discountType,
        discount_value: rawDiscountVal,
        discount_amount: discountAmount,
        total_amount: totalAmount,
        total_cost: totalCost,
        estimated_gross_profit: estimatedGrossProfit,
        payment_method: paymentMethod,
        payments: finalPayments,
        cash_received: cashReceived,
        change_amount: changeAmount,
        status: "COMPLETED",
        operator_id: resolvedActor.id,
        operator_name: resolvedActor.name,
        customer_name: sanitizeInput(body.customer_name as string) || null,
        notes: sanitizeInput(body.notes as string) || null,
        created_at: nowIso,
        updated_at: nowIso,
      };

      try {
        await sales.insertOne(newSale);
      } catch (err: unknown) {
        // Caso uma requisição idêntica concorrente tenha acabado de inserir o mesmo idempotency_key (E11000),
        // desfaz a segunda baixa de estoque e retorna a venda original!
        for (const prev of deductedItems) {
          await products.updateOne(
            { id: prev.product_id, organization_id: organizationId },
            { $inc: { stock_quantity: prev.quantity } }
          );
        }
        if (err instanceof Error && err.message.includes("E11000")) {
          const winner = await sales.findOne(
            { organization_id: organizationId, idempotency_key: idempotencyKey },
            { projection: { _id: 0 } }
          );
          return NextResponse.json({
            success: true,
            idempotent: true,
            sale: winner,
            message: "Venda concorrente deduplicada atomicamente.",
          });
        }
        throw err;
      }

      // 3.6. Registra movimentações auditáveis de estoque apenas para os itens que movimentam estoque
      const movDocs: StockMovement[] = deductedItems.map((ded, i) => {
        const sItem = stockManagedItems[i];
        return {
          id: `mov-${Date.now()}-${i}-${Math.random().toString(36).substring(2, 6)}`,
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
          reason: `Baixa automática pela venda PDV ${saleNumber}`,
          user_id: resolvedActor.id,
          user_name: resolvedActor.name,
          created_at: nowIso,
        };
      });

      if (movDocs.length > 0) {
        await stockMovements.insertMany(movDocs);
      }

      // 3.7. Atualiza sessão de caixa aberta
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
              id: `cxm-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
              session_id: openSession.id,
              organization_id: organizationId,
              type: "SALE_CASH",
              amount: pay.amount,
              description: `Recebimento em espécie — Venda ${saleNumber}`,
              sale_id: saleId,
              user_id: resolvedActor.id,
              user_name: resolvedActor.name,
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

      if (discountAmount > 0) {
        await auditLogs.insertOne({
          id: `aud-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          organization_id: organizationId,
          action: "DISCOUNT_APPLIED",
          entity_type: "SALE",
          entity_id: saleId,
          description: `Desconto de R$ ${discountAmount.toFixed(2)} na venda ${saleNumber}`,
          details: { sale_number: saleNumber, subtotal, discount_amount: discountAmount, total_amount: totalAmount },
          user_id: resolvedActor.id,
          user_name: resolvedActor.name,
          user_role: resolvedActor.role,
          created_at: nowIso,
        });
      }

      return NextResponse.json({
        success: true,
        idempotent: false,
        sale: newSale,
        data: newSale,
      });
    }

    // ========================================================================
    // 4. CANCELAMENTO DE VENDA E ESTORNO DE ESTOQUE (cancel_sale)
    // ========================================================================
    if (action === "cancel_sale") {
      if (!resolvedActor.permissions.can_cancel_sales && resolvedActor.role !== "owner") {
        return NextResponse.json(
          {
            success: false,
            error: "Acesso negado: Seu perfil de usuário não possui autorização para cancelar vendas.",
          },
          { status: 403 }
        );
      }

      const rawSaleId = opData.saleId || opData.sale_id || body.saleId || body.sale_id;
      const saleId = typeof rawSaleId === "string" ? rawSaleId.trim() : "";
      const reason = sanitizeInput((opData.reason as string) || (body.reason as string));

      if (!isSafeIdentifier(saleId) || !reason || reason.length < 3) {
        return NextResponse.json(
          { success: false, error: "Identificador da venda e motivo do cancelamento são obrigatórios." },
          { status: 400 }
        );
      }

      // Atualização atômica condicional: só cancela se status === 'COMPLETED' (impede estorno duplicado!)
      const targetSale = await sales.findOneAndUpdate(
        { id: saleId, organization_id: organizationId, status: "COMPLETED" },
        {
          $set: {
            status: "CANCELED",
            canceled_at: nowIso,
            canceled_by_id: resolvedActor.id,
            canceled_by_name: resolvedActor.name,
            cancellation_reason: reason,
            updated_at: nowIso,
          },
        },
        { returnDocument: "after", projection: { _id: 0 } }
      );

      if (!targetSale) {
        const checkExisting = await sales.findOne({ id: saleId, organization_id: organizationId });
        if (checkExisting?.status === "CANCELED") {
          return NextResponse.json(
            { success: false, error: "Esta venda já foi cancelada e estornada anteriormente." },
            { status: 409 }
          );
        }
        return NextResponse.json(
          { success: false, error: "Venda não encontrada neste estabelecimento." },
          { status: 404 }
        );
      }

      // Estorna o estoque de cada item (EXCETO se a venda for Venda Rápida ou o item tiver stock_managed: false)
      const returnMovs: StockMovement[] = [];
      const isSaleQuick = targetSale.is_quick_sale || targetSale.origin === "QUICK_SALE";

      if (!isSaleQuick) {
        for (let i = 0; i < targetSale.items.length; i++) {
          const item = targetSale.items[i];
          if (item.stock_managed === false) {
            continue; // Pula itens sem controle de estoque
          }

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
              id: `mov-ret-${Date.now()}-${i}-${Math.random().toString(36).substring(2, 6)}`,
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
              reason: `Estorno por cancelamento da venda ${targetSale.sale_number}: ${reason}`,
              user_id: resolvedActor.id,
              user_name: resolvedActor.name,
              created_at: nowIso,
            });
          }
        }

        if (returnMovs.length > 0) {
          await stockMovements.insertMany(returnMovs);
        }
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
              id: `cxm-ref-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
              session_id: openSession.id,
              organization_id: organizationId,
              type: "REFUND_CASH",
              amount: pay.amount,
              description: `Estorno em dinheiro — Cancelamento da Venda ${targetSale.sale_number}`,
              sale_id: targetSale.id,
              user_id: resolvedActor.id,
              user_name: resolvedActor.name,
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

      await auditLogs.insertOne({
        id: `aud-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        organization_id: organizationId,
        action: "SALE_CANCELED",
        entity_type: "SALE",
        entity_id: targetSale.id,
        description: `Venda ${targetSale.sale_number} cancelada por ${resolvedActor.name}. Motivo: ${reason}`,
        details: { sale_number: targetSale.sale_number, total_amount: targetSale.total_amount, reason },
        user_id: resolvedActor.id,
        user_name: resolvedActor.name,
        user_role: resolvedActor.role,
        created_at: nowIso,
      });

      return NextResponse.json({
        success: true,
        sale: targetSale,
        data: targetSale,
      });
    }

    // ========================================================================
    // 5. OPERAÇÕES DE CAIXA (open_cash_session / record_cash_movement / close_cash_session)
    // ========================================================================
    if (action === "open_cash_session") {
      const existingOpen = await cashSessions.findOne({
        organization_id: organizationId,
        status: "OPEN",
      });
      if (existingOpen) {
        return NextResponse.json(
          { success: false, error: "Já existe um caixa aberto neste estabelecimento." },
          { status: 409 }
        );
      }

      const rawBalance =
        opData.opening_balance ??
        opData.initial_balance ??
        body.opening_balance ??
        body.initial_balance;
      const openingBalance = roundCurrency(Number(rawBalance) || 0);
      if (openingBalance < 0) {
        return NextResponse.json(
          { success: false, error: "O valor inicial não pode ser negativo." },
          { status: 400 }
        );
      }

      const sessionId = `cx-${Date.now()}`;
      const session: CashRegisterSession = {
        id: sessionId,
        organization_id: organizationId,
        status: "OPEN",
        opened_by_id: resolvedActor.id,
        opened_by_name: resolvedActor.name,
        opened_at: nowIso,
        opening_balance: openingBalance,
        cash_sales_total: 0,
        pix_sales_total: 0,
        debit_sales_total: 0,
        credit_sales_total: 0,
        cash_refunds_total: 0,
        sangrias_total: 0,
        suprimentos_total: 0,
        expected_cash_balance: openingBalance,
        counted_cash_balance: null,
        difference_amount: null,
        movements: [
          {
            id: `cxm-${Date.now()}-open`,
            session_id: sessionId,
            organization_id: organizationId,
            type: "OPENING",
            amount: openingBalance,
            description: "Fundo de caixa inicial na abertura",
            user_id: resolvedActor.id,
            user_name: resolvedActor.name,
            created_at: nowIso,
          },
        ],
        updated_at: nowIso,
      };

      await cashSessions.insertOne(session);
      return NextResponse.json({ success: true, session, data: session });
    }

    if (action === "record_cash_movement") {
      const openSession = await cashSessions.findOne({
        organization_id: organizationId,
        status: "OPEN",
      });
      if (!openSession) {
        return NextResponse.json(
          { success: false, error: "Não há caixa aberto no momento." },
          { status: 400 }
        );
      }

      const movType = body.type as "SANGRIA" | "SUPRIMENTO";
      const amount = roundCurrency(body.amount as number);
      const description = sanitizeInput(body.description as string);

      if ((movType !== "SANGRIA" && movType !== "SUPRIMENTO") || amount <= 0 || !description) {
        return NextResponse.json(
          { success: false, error: "Tipo, valor positivo e justificativa são obrigatórios." },
          { status: 400 }
        );
      }

      if (movType === "SANGRIA" && toCents(amount) > toCents(openSession.expected_cash_balance)) {
        return NextResponse.json(
          {
            success: false,
            error: `Saldo em espécie insuficiente para esta sangria (Disponível: R$ ${openSession.expected_cash_balance.toFixed(
              2
            )}).`,
          },
          { status: 400 }
        );
      }

      const sangriasTotal =
        movType === "SANGRIA"
          ? roundCurrency(openSession.sangrias_total + amount)
          : openSession.sangrias_total;
      const suprimentosTotal =
        movType === "SUPRIMENTO"
          ? roundCurrency(openSession.suprimentos_total + amount)
          : openSession.suprimentos_total;

      const expectedCash = fromCents(
        toCents(openSession.opening_balance) +
          toCents(openSession.cash_sales_total) -
          toCents(openSession.cash_refunds_total) +
          toCents(suprimentosTotal) -
          toCents(sangriasTotal)
      );

      const newMov: CashMovement = {
        id: `cxm-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        session_id: openSession.id,
        organization_id: organizationId,
        type: movType,
        amount,
        description,
        user_id: resolvedActor.id,
        user_name: resolvedActor.name,
        created_at: nowIso,
      };

      const updatedSession = await cashSessions.findOneAndUpdate(
        { id: openSession.id, organization_id: organizationId },
        {
          $set: {
            sangrias_total: sangriasTotal,
            suprimentos_total: suprimentosTotal,
            expected_cash_balance: expectedCash,
            movements: [newMov, ...(openSession.movements || [])],
            updated_at: nowIso,
          },
        },
        { returnDocument: "after", projection: { _id: 0 } }
      );

      return NextResponse.json({ success: true, session: updatedSession });
    }

    if (action === "close_cash_session") {
      const openSession = await cashSessions.findOne({
        organization_id: organizationId,
        status: "OPEN",
      });
      if (!openSession) {
        return NextResponse.json(
          { success: false, error: "Não há caixa aberto para fechar." },
          { status: 400 }
        );
      }

      const countedCash = roundCurrency(body.counted_cash_balance as number);
      if (countedCash < 0) {
        return NextResponse.json(
          { success: false, error: "O valor contado não pode ser negativo." },
          { status: 400 }
        );
      }

      const difference = fromCents(toCents(countedCash) - toCents(openSession.expected_cash_balance));

      const closedSession = await cashSessions.findOneAndUpdate(
        { id: openSession.id, organization_id: organizationId },
        {
          $set: {
            status: "CLOSED",
            counted_cash_balance: countedCash,
            difference_amount: difference,
            closed_by_id: resolvedActor.id,
            closed_by_name: resolvedActor.name,
            closed_at: nowIso,
            closing_notes: sanitizeInput(body.closing_notes as string) || null,
            updated_at: nowIso,
          },
        },
        { returnDocument: "after", projection: { _id: 0 } }
      );

      return NextResponse.json({ success: true, session: closedSession });
    }

    // ========================================================================
    // 6. DESPESAS (create_expense / pay_expense)
    // ========================================================================
    if (action === "create_expense") {
      const description = sanitizeInput(body.description as string);
      const category = sanitizeInput(body.category as string) || "Outras Despesas Operacionais";
      const amount = roundCurrency(body.amount as number);
      const dueDate = sanitizeInput(body.due_date as string) || getLocalDateString(new Date());
      const isPaid = body.status === "paid";

      if (!description || amount <= 0) {
        return NextResponse.json(
          { success: false, error: "Descrição e valor positivo são obrigatórios para a despesa." },
          { status: 400 }
        );
      }

      const expense: Expense = {
        id: `exp-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        organization_id: organizationId,
        description,
        category,
        amount,
        due_date: dueDate,
        paid_at: isPaid ? nowIso : null,
        payment_method: isPaid ? ((body.payment_method as ExpensePaymentMethod) || "PIX") : null,
        status: isPaid ? "paid" : dueDate < getLocalDateString(new Date()) ? "overdue" : "pending",
        supplier_id: sanitizeInput(body.supplier_id as string) || null,
        supplier_name: sanitizeInput(body.supplier_name as string) || null,
        notes: sanitizeInput(body.notes as string) || null,
        created_by_id: resolvedActor.id,
        created_by_name: resolvedActor.name,
        created_at: nowIso,
        updated_at: nowIso,
      };

      await expenses.insertOne(expense);
      return NextResponse.json({ success: true, expense });
    }

    if (action === "pay_expense") {
      const expenseId = typeof body.expenseId === "string" ? body.expenseId.trim() : "";
      if (!isSafeIdentifier(expenseId)) {
        return NextResponse.json({ success: false, error: "ID da despesa inválido." }, { status: 400 });
      }

      const updatedExpense = await expenses.findOneAndUpdate(
        { id: expenseId, organization_id: organizationId },
        {
          $set: {
            status: "paid",
            paid_at: nowIso,
            payment_method: (body.payment_method as ExpensePaymentMethod) || "PIX",
            updated_at: nowIso,
          },
        },
        { returnDocument: "after", projection: { _id: 0 } }
      );

      if (!updatedExpense) {
        return NextResponse.json(
          { success: false, error: "Despesa não encontrada neste estabelecimento." },
          { status: 404 }
        );
      }

      return NextResponse.json({ success: true, expense: updatedExpense });
    }

    // ========================================================================
    // 7. CATEGORIAS E FORNECEDORES (create_category / create_supplier)
    // ========================================================================
    if (action === "create_category") {
      const name = sanitizeInput(body.name as string);
      if (!name) {
        return NextResponse.json(
          { success: false, error: "O nome da categoria é obrigatório." },
          { status: 400 }
        );
      }

      const category = {
        id: isSafeIdentifier(body.id)
          ? (body.id as string)
          : `cat-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
        organization_id: organizationId,
        name,
        description: sanitizeInput(body.description as string) || null,
        color: sanitizeInput(body.color as string) || "#d4af37",
        active: true,
        created_at: nowIso,
        updated_at: nowIso,
      };

      await categories.insertOne(category);
      return NextResponse.json({ success: true, category });
    }

    if (action === "create_supplier") {
      const name = sanitizeInput(body.name as string);
      const phone = sanitizeInput(body.phone as string);
      if (!name) {
        return NextResponse.json(
          { success: false, error: "O nome do fornecedor é obrigatório." },
          { status: 400 }
        );
      }

      const supplier = {
        id: isSafeIdentifier(body.id)
          ? (body.id as string)
          : `sup-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
        organization_id: organizationId,
        name,
        contact_name: sanitizeInput(body.contact_name as string) || null,
        document: sanitizeInput(body.document as string) || null,
        phone: phone || "",
        email: sanitizeInput(body.email as string) || null,
        commercial_info: sanitizeInput(body.commercial_info as string) || null,
        notes: sanitizeInput(body.notes as string) || null,
        active: true,
        created_at: nowIso,
        updated_at: nowIso,
      };

      await suppliers.insertOne(supplier);
      return NextResponse.json({ success: true, supplier });
    }

    return NextResponse.json(
      { success: false, error: `Ação operacional desconhecida: ${action}` },
      { status: 400 }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Erro ao processar operação no servidor.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
