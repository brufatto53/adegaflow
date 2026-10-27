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
    const period = searchParams.get("period") || "today"; // today | yesterday | 7days | 30days | this_month | all

    const { organizations, deviceSessions, sales, expenses } = await getMongoCollections();

    let targetOrgId = organizationIdParam || "";

    if (sessionToken) {
      const session = await deviceSessions.findOne({ session_token: sessionToken });
      if (!session || session.status === "REVOKED") {
        return NextResponse.json(
          { success: false, error: "Acesso revogado ou sessão inválida.", revoked: true },
          { status: 401 }
        );
      }
      targetOrgId = session.organization_id;
    }

    if (!targetOrgId || !isSafeIdentifier(targetOrgId)) {
      return NextResponse.json(
        { success: false, error: "Identificador de estabelecimento inválido." },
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

    // Calcula range de datas
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);

    const yesterdayDate = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const yesterdayStr = yesterdayDate.toISOString().slice(0, 10);

    const sevenDaysAgoDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const sevenDaysAgoStr = sevenDaysAgoDate.toISOString().slice(0, 10);

    const thirtyDaysAgoDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgoStr = thirtyDaysAgoDate.toISOString().slice(0, 10);

    const monthPrefix = now.toISOString().slice(0, 7);

    const allSales = await sales
      .find({ organization_id: targetOrgId }, { projection: { _id: 0 } })
      .sort({ created_at: -1 })
      .toArray();

    // Filtra vendas conforme o período selecionado
    const filteredSales = allSales.filter((s) => {
      const sDate = s.created_at ? s.created_at.slice(0, 10) : "";
      if (period === "today") return sDate === todayStr;
      if (period === "yesterday") return sDate === yesterdayStr;
      if (period === "7days") return sDate >= sevenDaysAgoStr;
      if (period === "30days") return sDate >= thirtyDaysAgoStr;
      if (period === "this_month") return sDate.startsWith(monthPrefix);
      return true; // all
    });

    let periodGrossTotal = 0;
    let completedSalesCount = 0;
    let canceledSalesCount = 0;
    let canceledSalesTotal = 0;
    let cashTotal = 0;
    let pixTotal = 0;
    let debitTotal = 0;
    let creditTotal = 0;
    let grossProfitTotal = 0;

    for (const s of filteredSales) {
      if (s.status === "COMPLETED") {
        periodGrossTotal = roundCurrency(periodGrossTotal + s.total_amount);
        completedSalesCount++;
        grossProfitTotal = roundCurrency(grossProfitTotal + (s.estimated_gross_profit || 0));

        if (s.payments && Array.isArray(s.payments) && s.payments.length > 0) {
          for (const p of s.payments) {
            if (p.method === "CASH") cashTotal = roundCurrency(cashTotal + p.amount);
            else if (p.method === "PIX") pixTotal = roundCurrency(pixTotal + p.amount);
            else if (p.method === "DEBIT_CARD") debitTotal = roundCurrency(debitTotal + p.amount);
            else if (p.method === "CREDIT_CARD") creditTotal = roundCurrency(creditTotal + p.amount);
          }
        } else {
          if (s.payment_method === "CASH") cashTotal = roundCurrency(cashTotal + s.total_amount);
          else if (s.payment_method === "PIX") pixTotal = roundCurrency(pixTotal + s.total_amount);
          else if (s.payment_method === "DEBIT_CARD") debitTotal = roundCurrency(debitTotal + s.total_amount);
          else if (s.payment_method === "CREDIT_CARD") creditTotal = roundCurrency(creditTotal + s.total_amount);
        }
      } else if (s.status === "CANCELED") {
        canceledSalesCount++;
        canceledSalesTotal = roundCurrency(canceledSalesTotal + s.total_amount);
      }
    }

    const averageTicket =
      completedSalesCount > 0 ? roundCurrency(periodGrossTotal / completedSalesCount) : 0;

    // Despesas do período
    const allExpenses = await expenses
      .find({ organization_id: targetOrgId }, { projection: { _id: 0 } })
      .sort({ due_date: -1 })
      .toArray();

    const filteredExpenses = allExpenses.filter((e) => {
      const eDate = (e.due_date || e.created_at || "").slice(0, 10);
      if (period === "today") return eDate === todayStr;
      if (period === "yesterday") return eDate === yesterdayStr;
      if (period === "7days") return eDate >= sevenDaysAgoStr;
      if (period === "30days") return eDate >= thirtyDaysAgoStr;
      if (period === "this_month") return eDate.startsWith(monthPrefix);
      return true;
    });

    let paidExpensesTotal = 0;
    let pendingExpensesTotal = 0;

    for (const e of filteredExpenses) {
      if (e.status === "paid" || (e.status as string) === "PAID") {
        paidExpensesTotal = roundCurrency(paidExpensesTotal + e.amount);
      } else {
        pendingExpensesTotal = roundCurrency(pendingExpensesTotal + e.amount);
      }
    }

    return NextResponse.json({
      success: true,
      period,
      summary: {
        grossSales: periodGrossTotal,
        salesCount: completedSalesCount,
        averageTicket,
        estimatedGrossProfit: grossProfitTotal,
        canceledSales: {
          count: canceledSalesCount,
          total: canceledSalesTotal,
        },
        expenses: {
          paid: paidExpensesTotal,
          pending: pendingExpensesTotal,
          total: roundCurrency(paidExpensesTotal + pendingExpensesTotal),
        },
        methods: {
          cash: cashTotal,
          pix: pixTotal,
          debitCard: debitTotal,
          creditCard: creditTotal,
        },
      },
      salesList: filteredSales.slice(0, 50).map((s) => ({
        id: s.id,
        sale_number: s.sale_number,
        total_amount: s.total_amount,
        subtotal: s.subtotal,
        discount_amount: s.discount_amount || 0,
        payment_method: s.payment_method,
        status: s.status,
        customer_name: s.customer_name || "Consumidor Final",
        created_at: s.created_at,
        is_quick_sale: Boolean(s.is_quick_sale),
        items: (s.items || []).map((item) => ({
          product_name: item.product_name,
          quantity: item.quantity,
          unit_price: item.unit_price,
          total_price: item.subtotal,
        })),
      })),
      expensesList: filteredExpenses.slice(0, 30).map((e) => ({
        id: e.id,
        description: e.description,
        category: e.category,
        amount: e.amount,
        status: e.status,
        due_date: e.due_date,
        payment_method: e.payment_method,
      })),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Erro ao carregar dados financeiros móveis" },
      { status: 500 }
    );
  }
}
