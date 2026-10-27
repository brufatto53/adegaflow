import { NextRequest, NextResponse } from "next/server";
import { getMongoCollections, isMongoConfigured } from "@/services/mongodb/client";
import { isSafeIdentifier } from "@/lib/security";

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
    const query = searchParams.get("q")?.toLowerCase().trim() || "";
    const categoryId = searchParams.get("category_id") || "all";
    const status = searchParams.get("status") || "ALL"; // ALL | NORMAL | LOW | OUT_OF_STOCK
    const selectedProductId = searchParams.get("product_id");

    const { deviceSessions, products, categories, stockMovements } = await getMongoCollections();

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

    // Se solicitado histórico de um produto específico
    if (selectedProductId && isSafeIdentifier(selectedProductId)) {
      const movements = await stockMovements
        .find(
          { organization_id: targetOrgId, product_id: selectedProductId },
          { projection: { _id: 0 } }
        )
        .sort({ created_at: -1 })
        .limit(30)
        .toArray();

      return NextResponse.json({
        success: true,
        movements,
      });
    }

    const [allProducts, allCategories] = await Promise.all([
      products
        .find({ organization_id: targetOrgId, active: true }, { projection: { _id: 0 } })
        .sort({ name: 1 })
        .toArray(),
      categories
        .find({ organization_id: targetOrgId, active: true }, { projection: { _id: 0 } })
        .sort({ name: 1 })
        .toArray(),
    ]);

    const filtered = allProducts.filter((p) => {
      if (status === "NORMAL" && (p.stock_quantity <= p.min_stock || p.stock_quantity <= 0)) {
        return false;
      }
      if (status === "LOW" && (p.stock_quantity <= 0 || p.stock_quantity > p.min_stock)) {
        return false;
      }
      if (status === "OUT_OF_STOCK" && p.stock_quantity > 0) {
        return false;
      }

      if (categoryId !== "all" && p.category_id !== categoryId) {
        return false;
      }

      if (!query) return true;
      return (
        p.name.toLowerCase().includes(query) ||
        p.internal_code.toLowerCase().includes(query) ||
        (p.barcode && p.barcode.toLowerCase().includes(query)) ||
        (p.brand && p.brand.toLowerCase().includes(query))
      );
    });

    return NextResponse.json({
      success: true,
      serverTime: new Date().toISOString(),
      total: filtered.length,
      categories: allCategories,
      products: filtered,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Erro ao consultar estoque móvel" },
      { status: 500 }
    );
  }
}
