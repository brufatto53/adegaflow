import { NextRequest, NextResponse } from "next/server";
import { getMongoCollections, isMongoConfigured } from "@/services/mongodb/client";
import { isSafeIdentifier } from "@/lib/security";
import { roundCurrency } from "@/lib/utils";

export async function GET(req: NextRequest) {
  try {
    if (!isMongoConfigured()) {
      return NextResponse.json(
        { success: false, error: "Banco de dados não configurado." },
        { status: 503 }
      );
    }

    const { searchParams } = new URL(req.url);
    const authHeader = req.headers.get("authorization");
    let sessionToken = "";
    if (authHeader && authHeader.startsWith("Bearer ")) {
      sessionToken = authHeader.substring(7).trim();
    } else {
      sessionToken = searchParams.get("session_token") || searchParams.get("token") || "";
    }

    const organizationIdParam =
      searchParams.get("organizationId") || searchParams.get("tenant_id") || searchParams.get("orgId");

    const {
      organizations,
      deviceSessions,
      sales,
      products,
      cashSessions,
      expenses,
    } = await getMongoCollections();

    let targetOrgId = organizationIdParam || "";

    // Se fornecido token de sessão do celular, valida se o dispositivo está ativo
    if (sessionToken) {
      const session = await deviceSessions.findOne({ session_token: sessionToken });
      if (!session) {
        return NextResponse.json(
          { success: false, error: "Sessão móvel não encontrada ou expirada.", revoked: true },
          { status: 401 }
        );
      }

      if (session.status === "REVOKED") {
        return NextResponse.json(
          {
            success: false,
            error: "O acesso deste dispositivo foi revogado pelo administrador.",
            revoked: true,
          },
          { status: 401 }
        );
      }

      const now = new Date();
      if (now > new Date(session.expires_at)) {
        return NextResponse.json(
          { success: false, error: "Sessão móvel expirada. Escaneie um novo QR Code.", expired: true },
          { status: 401 }
        );
      }

      targetOrgId = session.organization_id;

      // Atualiza timestamp de last_seen_at sem bloquear a requisição
      void deviceSessions.updateOne(
        { id: session.id },
        { $set: { last_seen_at: new Date().toISOString() } }
      );
    }

    if (!targetOrgId || !isSafeIdentifier(targetOrgId)) {
      return NextResponse.json(
        { success: false, error: "Identificador de estabelecimento inválido ou sessão não informada." },
        { status: 400 }
      );
    }

    const org = await organizations.findOne({ id: targetOrgId });
    if (!org) {
      return NextResponse.json(
        { success: false, error: "Estabelecimento não encontrado." },
        { status: 404 }
      );
    }

    // Calcula intervalos de datas: Hoje e Mês Atual no fuso horário do Brasil (UTC-3)
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10); // YYYY-MM-DD
    const monthPrefix = now.toISOString().slice(0, 7); // YYYY-MM

    // Busca vendas do estabelecimento
    const allSales = await sales
      .find({ organization_id: targetOrgId }, { projection: { _id: 0 } })
      .sort({ created_at: -1 })
      .toArray();

    // Vendas de hoje (somente ativas/concluídas)
    let todaySalesTotal = 0;
    let todaySalesCount = 0;
    let todayGrossProfit = 0;
    let todayCash = 0;
    let todayPix = 0;
    let todayDebit = 0;
    let todayCredit = 0;

    // Vendas do mês
    let monthSalesTotal = 0;
    let monthSalesCount = 0;

    for (const s of allSales) {
      const saleDate = s.created_at ? s.created_at.slice(0, 10) : "";
      const isCompleted = s.status === "COMPLETED";

      if (isCompleted) {
        if (saleDate.startsWith(monthPrefix)) {
          monthSalesTotal = roundCurrency(monthSalesTotal + s.total_amount);
          monthSalesCount++;
        }

        if (saleDate === todayStr) {
          todaySalesTotal = roundCurrency(todaySalesTotal + s.total_amount);
          todaySalesCount++;
          todayGrossProfit = roundCurrency(todayGrossProfit + (s.estimated_gross_profit || 0));

          // Desdobramento por forma de pagamento
          if (s.payments && Array.isArray(s.payments) && s.payments.length > 0) {
            for (const p of s.payments) {
              if (p.method === "CASH") todayCash = roundCurrency(todayCash + p.amount);
              else if (p.method === "PIX") todayPix = roundCurrency(todayPix + p.amount);
              else if (p.method === "DEBIT_CARD") todayDebit = roundCurrency(todayDebit + p.amount);
              else if (p.method === "CREDIT_CARD") todayCredit = roundCurrency(todayCredit + p.amount);
            }
          } else {
            if (s.payment_method === "CASH") todayCash = roundCurrency(todayCash + s.total_amount);
            else if (s.payment_method === "PIX") todayPix = roundCurrency(todayPix + s.total_amount);
            else if (s.payment_method === "DEBIT_CARD") todayDebit = roundCurrency(todayDebit + s.total_amount);
            else if (s.payment_method === "CREDIT_CARD") todayCredit = roundCurrency(todayCredit + s.total_amount);
          }
        }
      }
    }

    const todayAverageTicket =
      todaySalesCount > 0 ? roundCurrency(todaySalesTotal / todaySalesCount) : 0;

    // Despesas do mês
    const orgExpenses = await expenses
      .find({ organization_id: targetOrgId }, { projection: { _id: 0 } })
      .toArray();

    let monthPaidExpenses = 0;
    let monthPendingExpenses = 0;

    for (const exp of orgExpenses) {
      const expDate = exp.due_date || exp.created_at;
      if (expDate && expDate.startsWith(monthPrefix)) {
        if (exp.status === "paid" || (exp.status as string) === "PAID") {
          monthPaidExpenses = roundCurrency(monthPaidExpenses + exp.amount);
        } else {
          monthPendingExpenses = roundCurrency(monthPendingExpenses + exp.amount);
        }
      }
    }

    // Status do Caixa Físico
    const currentSession = await cashSessions.findOne(
      { organization_id: targetOrgId, status: "OPEN" },
      { projection: { _id: 0 } }
    );

    // Consulta de Estoque Crítico
    const activeProducts = await products
      .find({ organization_id: targetOrgId, active: true }, { projection: { _id: 0 } })
      .toArray();

    let outOfStockCount = 0;
    let lowStockCount = 0;
    const criticalProductsList: Array<{
      id: string;
      name: string;
      category_name: string;
      stock_quantity: number;
      min_stock: number;
      sale_price: number;
      unit: string;
      isOutOfStock: boolean;
    }> = [];

    for (const p of activeProducts) {
      if (p.stock_quantity <= 0) {
        outOfStockCount++;
        criticalProductsList.push({
          id: p.id,
          name: p.name,
          category_name: p.category_name,
          stock_quantity: p.stock_quantity,
          min_stock: p.min_stock,
          sale_price: p.sale_price,
          unit: p.unit,
          isOutOfStock: true,
        });
      } else if (p.stock_quantity <= p.min_stock) {
        lowStockCount++;
        criticalProductsList.push({
          id: p.id,
          name: p.name,
          category_name: p.category_name,
          stock_quantity: p.stock_quantity,
          min_stock: p.min_stock,
          sale_price: p.sale_price,
          unit: p.unit,
          isOutOfStock: false,
        });
      }
    }

    // Ordena os críticos: primeiro os esgotados, depois os com menor saldo
    criticalProductsList.sort((a, b) => a.stock_quantity - b.stock_quantity);

    // Vendas Recentes (últimas 10)
    const recentSales = allSales.slice(0, 10).map((s) => ({
      id: s.id,
      sale_number: s.sale_number,
      total_amount: s.total_amount,
      payment_method: s.payment_method,
      items_count: s.items?.length || 0,
      customer_name: s.customer_name || "Consumidor Final",
      status: s.status,
      created_at: s.created_at,
    }));

    return NextResponse.json({
      success: true,
      serverTime: new Date().toISOString(),
      organization: {
        id: org.id,
        name: org.name,
        slug: org.slug,
      },
      today: {
        totalSales: todaySalesTotal,
        salesCount: todaySalesCount,
        averageTicket: todayAverageTicket,
        estimatedGrossProfit: todayGrossProfit,
        paymentMethods: {
          cash: todayCash,
          pix: todayPix,
          debitCard: todayDebit,
          creditCard: todayCredit,
        },
      },
      month: {
        totalSales: monthSalesTotal,
        salesCount: monthSalesCount,
        paidExpenses: monthPaidExpenses,
        pendingExpenses: monthPendingExpenses,
      },
      cashRegister: currentSession
        ? {
            isOpen: true,
            openedAt: currentSession.opened_at,
            openedByName: currentSession.opened_by_name,
            openingBalance: currentSession.opening_balance,
            expectedCashBalance: currentSession.expected_cash_balance,
            cashSalesTotal: currentSession.cash_sales_total,
            pixSalesTotal: currentSession.pix_sales_total,
            cardSalesTotal: roundCurrency(
              currentSession.debit_sales_total + currentSession.credit_sales_total
            ),
          }
        : {
            isOpen: false,
          },
      stockAlerts: {
        totalActiveProducts: activeProducts.length,
        outOfStockCount,
        lowStockCount,
        criticalItems: criticalProductsList.slice(0, 10),
      },
      recentSales,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Erro ao carregar dados do dashboard móvel" },
      { status: 500 }
    );
  }
}
