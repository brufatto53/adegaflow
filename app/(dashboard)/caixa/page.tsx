"use client";

import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import { Header } from "@/components/layout/header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { useTenant } from "@/components/tenant/tenant-provider";
import {
  formatCurrencyBRL,
  formatDateTimeBR,
  toCents,
  fromCents,
  translatePaymentMethod,
} from "@/lib/utils";
import {
  Barcode,
  Search,
  Plus,
  Minus,
  Trash2,
  ShoppingCart,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Printer,
  Banknote,
  QrCode,
  CreditCard,
  Split,
  Percent,
  Wallet,
  XCircle,
  Package,
  Radio,
  ScanBarcode,
} from "lucide-react";
import { PaymentMethod, Product, Sale, SalePayment, SinglePaymentMethod } from "@/types/database";

interface CartItem {
  product: Product;
  quantity: number;
}

interface LastScannedItemInfo {
  product: Product;
  code: string;
  quantityInCart: number;
  scannedAt: string;
}

export default function CaixaPdvPage() {
  const {
    currentOrganization,
    currentUser,
    products,
    categories,
    openCashSession,
    findProductByBarcodeOrCode,
    createSale,
    openNewCashSession,
  } = useTenant();

  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const globalScanBufferRef = useRef<string>("");
  const globalScanTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Busca e Scanner
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [lastScannedItem, setLastScannedItem] = useState<LastScannedItemInfo | null>(null);
  const [unregisteredCodeAlert, setUnregisteredCodeAlert] = useState<string | null>(null);

  // Carrinho do PDV
  const [cart, setCart] = useState<CartItem[]>([]);
  const [idempotencyKey, setIdempotencyKey] = useState(
    () => `pdv-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`
  );

  // Desconto
  const [discountType, setDiscountType] = useState<"NONE" | "FIXED" | "PERCENT">("NONE");
  const [discountInput, setDiscountInput] = useState<string>("");

  // Pagamento
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CASH");
  const [cashReceivedInput, setCashReceivedInput] = useState<string>("");
  const [customerName, setCustomerName] = useState<string>("");

  // Pagamento Dividido (SPLIT)
  const [splitPayments, setSplitPayments] = useState<
    Array<{ method: SinglePaymentMethod; amount: string; cashReceived?: string }>
  >([
    { method: "PIX", amount: "" },
    { method: "CASH", amount: "", cashReceived: "" },
  ]);

  // Modais e Feedback
  const [feedback, setFeedback] = useState<{ type: "error" | "success"; text: string } | null>(
    null
  );
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [isSubmittingSale, setIsSubmittingSale] = useState(false);
  const [completedSaleReceipt, setCompletedSaleReceipt] = useState<Sale | null>(null);

  // Modal de Abertura Rápida de Caixa no PDV
  const [isOpenCashModal, setIsOpenCashModal] = useState(false);
  const [openingCashInput, setOpeningCashInput] = useState("100.00");

  const activeProducts = useMemo(() => products.filter((p) => p.active), [products]);

  const filteredProducts = useMemo(() => {
    return activeProducts.filter((p) => {
      if (selectedCategory !== "all" && p.category_id !== selectedCategory) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        p.name.toLowerCase().includes(q) ||
        p.internal_code.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q)) ||
        p.brand.toLowerCase().includes(q)
      );
    });
  }, [activeProducts, selectedCategory, searchQuery]);

  // Adicionar produto ao carrinho respeitando limite de estoque (salvo se allow_negative_stock estiver ativo)
  const handleAddToCart = useCallback(
    (product: Product, addQty = 1, scannedCode?: string) => {
      setFeedback(null);
      setUnregisteredCodeAlert(null);
      const allowNegative = Boolean(currentOrganization?.allow_negative_stock);

      setCart((prev) => {
        const existingIdx = prev.findIndex((item) => item.product.id === product.id);
        const currentQtyInCart = existingIdx !== -1 ? prev[existingIdx].quantity : 0;
        const nextQty = currentQtyInCart + addQty;

        if (!allowNegative && nextQty > product.stock_quantity) {
          setFeedback({
            type: "error",
            text: `Estoque insuficiente para "${product.name}". Saldo disponível: ${product.stock_quantity} ${product.unit}.`,
          });
          return prev;
        }

        setLastScannedItem({
          product,
          code: scannedCode || product.barcode || product.internal_code,
          quantityInCart: nextQty,
          scannedAt: new Date().toISOString(),
        });

        if (existingIdx !== -1) {
          const updated = [...prev];
          updated[existingIdx] = { ...updated[existingIdx], quantity: nextQty };
          return updated;
        }
        return [...prev, { product, quantity: addQty }];
      });
    },
    [currentOrganization?.allow_negative_stock]
  );

  // Processa um código de barras ou código interno bipado no leitor USB ou confirmado com Enter
  const processScannedCode = useCallback(
    (rawCode: string) => {
      const code = rawCode.trim();
      if (!code) return;

      const exactMatch = findProductByBarcodeOrCode(code);
      if (exactMatch) {
        handleAddToCart(exactMatch, 1, code);
        setSearchQuery("");
        return;
      }

      // Alerta claro de código não cadastrado para evitar registrar produtos incorretos
      setUnregisteredCodeAlert(code);
      setFeedback({
        type: "error",
        text: `Código de barras "${code}" NÃO CADASTRADO no sistema! Nenhum produto foi lançado no carrinho para evitar erro de estoque.`,
      });
      setSearchQuery("");
    },
    [findProductByBarcodeOrCode, handleAddToCart]
  );

  // Captura contínua global para leitores de código de barras USB (Modo Teclado / HID Wedge)
  // Permite bipar produtos a qualquer momento sem exigir que o operador clique no campo de busca!
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F2") {
        e.preventDefault();
        barcodeInputRef.current?.focus();
        return;
      }
      if (e.key === "F4" && cart.length > 0 && !isConfirmModalOpen && !completedSaleReceipt) {
        e.preventDefault();
        setIsConfirmModalOpen(true);
        return;
      }

      // Se um modal estiver aberto, não intercepta digitação global para o leitor
      if (isConfirmModalOpen || Boolean(completedSaleReceipt) || isOpenCashModal) {
        return;
      }

      const activeEl = document.activeElement as HTMLElement | null;
      const isOtherInputFocused =
        activeEl &&
        (activeEl.tagName === "INPUT" ||
          activeEl.tagName === "TEXTAREA" ||
          activeEl.tagName === "SELECT") &&
        activeEl !== barcodeInputRef.current;

      // Se o operador estiver digitando valor recebido, desconto ou nome do cliente, não intercepta
      if (isOtherInputFocused) {
        return;
      }

      // Se o foco já estiver no próprio input do leitor, o onSubmit do form cuidará do Enter
      if (activeEl === barcodeInputRef.current) {
        return;
      }

      if (e.key === "Enter") {
        const bufferedCode = globalScanBufferRef.current.trim();
        globalScanBufferRef.current = "";
        if (globalScanTimeoutRef.current) {
          clearTimeout(globalScanTimeoutRef.current);
          globalScanTimeoutRef.current = null;
        }
        if (bufferedCode.length >= 2) {
          e.preventDefault();
          processScannedCode(bufferedCode);
        }
        return;
      }

      // Captura caracteres imprimíveis enviados pelo leitor USB fora do input
      if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        globalScanBufferRef.current += e.key;
        if (globalScanTimeoutRef.current) {
          clearTimeout(globalScanTimeoutRef.current);
        }
        globalScanTimeoutRef.current = setTimeout(() => {
          globalScanBufferRef.current = "";
        }, 1200);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (globalScanTimeoutRef.current) {
        clearTimeout(globalScanTimeoutRef.current);
      }
    };
  }, [
    cart.length,
    isConfirmModalOpen,
    completedSaleReceipt,
    isOpenCashModal,
    processScannedCode,
  ]);

  // Quando o operador bipa no leitor USB ou aperta Enter no campo de busca
  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = searchQuery.trim();
    if (!code) return;
    processScannedCode(code);
  };

  const handleUpdateQty = (productId: string, delta: number) => {
    setFeedback(null);
    const allowNegative = Boolean(currentOrganization?.allow_negative_stock);

    setCart((prev) => {
      return prev
        .map((item) => {
          if (item.product.id !== productId) return item;
          const nextQty = item.quantity + delta;
          if (nextQty <= 0) return null;
          if (!allowNegative && nextQty > item.product.stock_quantity) {
            setFeedback({
              type: "error",
              text: `Quantidade máxima em estoque para "${item.product.name}" atingida (${item.product.stock_quantity} ${item.product.unit}).`,
            });
            return item;
          }
          return { ...item, quantity: nextQty };
        })
        .filter((x): x is CartItem => x !== null);
    });
  };

  const handleRemoveItem = (productId: string) => {
    setCart((prev) => prev.filter((i) => i.product.id !== productId));
  };

  const handleClearCart = () => {
    setCart([]);
    setDiscountType("NONE");
    setDiscountInput("");
    setCashReceivedInput("");
    setCustomerName("");
    setFeedback(null);
    setLastScannedItem(null);
    setUnregisteredCodeAlert(null);
    setIdempotencyKey(`pdv-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`);
  };

  // Cálculos matemáticos exatos em centavos
  const totals = useMemo(() => {
    let subtotalCents = 0;
    let totalItems = 0;

    for (const item of cart) {
      subtotalCents += toCents(item.product.sale_price) * item.quantity;
      totalItems += item.quantity;
    }

    let discountCents = 0;
    const rawDisc = Number(discountInput.replace(",", ".")) || 0;

    if (discountType === "PERCENT" && rawDisc > 0) {
      const clampedPct = Math.min(100, Math.max(0, rawDisc));
      discountCents = Math.round((subtotalCents * clampedPct) / 100);
    } else if (discountType === "FIXED" && rawDisc > 0) {
      discountCents = Math.min(subtotalCents, toCents(rawDisc));
    }

    const finalCents = Math.max(0, subtotalCents - discountCents);
    const cashRecCents = cashReceivedInput
      ? toCents(cashReceivedInput)
      : paymentMethod === "CASH"
      ? finalCents
      : 0;
    const changeCents =
      paymentMethod === "CASH" && cashRecCents >= finalCents
        ? cashRecCents - finalCents
        : 0;

    // Soma no modo SPLIT
    let splitSumCents = 0;
    for (const sp of splitPayments) {
      splitSumCents += toCents(sp.amount);
    }
    const splitRemainingCents = finalCents - splitSumCents;

    return {
      subtotal: fromCents(subtotalCents),
      totalItems,
      discountAmount: fromCents(discountCents),
      finalTotal: fromCents(finalCents),
      cashReceived: fromCents(cashRecCents),
      changeAmount: fromCents(changeCents),
      isCashInsufficient:
        paymentMethod === "CASH" &&
        Boolean(cashReceivedInput) &&
        cashRecCents < finalCents,
      splitSum: fromCents(splitSumCents),
      splitRemaining: fromCents(splitRemainingCents),
    };
  }, [cart, discountType, discountInput, paymentMethod, cashReceivedInput, splitPayments]);

  const handleFinalizeSale = () => {
    if (isSubmittingSale || cart.length === 0) return;
    setFeedback(null);
    setIsSubmittingSale(true);

    try {
      const parsedDiscountVal = Number(discountInput.replace(",", ".")) || 0;
      let formattedSplit: SalePayment[] | undefined = undefined;

      if (paymentMethod === "SPLIT") {
        formattedSplit = splitPayments
          .filter((sp) => toCents(sp.amount) > 0)
          .map((sp) => ({
            method: sp.method,
            amount: fromCents(toCents(sp.amount)),
            cash_received:
              sp.method === "CASH" && sp.cashReceived
                ? fromCents(toCents(sp.cashReceived))
                : undefined,
          }));
      }

      const sale = createSale({
        idempotency_key: idempotencyKey,
        items: cart.map((c) => ({
          product_id: c.product.id,
          quantity: c.quantity,
        })),
        discount_type: discountType,
        discount_value: parsedDiscountVal,
        payment_method: paymentMethod,
        payments: formattedSplit,
        cash_received:
          paymentMethod === "CASH"
            ? cashReceivedInput
              ? fromCents(toCents(cashReceivedInput))
              : totals.finalTotal
            : undefined,
        customer_name: customerName.trim() || undefined,
      });

      setIsConfirmModalOpen(false);
      setCompletedSaleReceipt(sale);
      handleClearCart();
    } catch (err: unknown) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Erro ao finalizar venda.",
      });
      setIsConfirmModalOpen(false);
    } finally {
      setIsSubmittingSale(false);
    }
  };

  const handleQuickOpenCash = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      openNewCashSession(Number(openingCashInput.replace(",", ".")) || 0);
      setIsOpenCashModal(false);
    } catch (err: unknown) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Erro ao abrir caixa.",
      });
    }
  };

  const canApplyDiscount =
    currentUser?.role === "owner" || Boolean(currentUser?.permissions.can_give_discount);

  return (
    <>
      <Header
        title="Frente de Caixa — PDV Rápido"
        subtitle="Leitor de código de barras USB contínuo ativo • Confirmação rápida (F4)"
        actions={
          !openCashSession ? (
            <Button
              size="sm"
              variant="outline-gold"
              onClick={() => setIsOpenCashModal(true)}
            >
              <Wallet className="h-3.5 w-3.5" /> Abrir Caixa Físico
            </Button>
          ) : null
        }
      />

      <main className="p-3 sm:p-5 flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 max-w-[1600px] w-full mx-auto">
        {/* COLUNA ESQUERDA (7 cols): Busca, Leitor de Código de Barras e Catálogo Rápido */}
        <div className="lg:col-span-7 flex flex-col gap-4">
          {/* Barra do Scanner / Pesquisa */}
          <Card className="p-4 border-amber-500/30 bg-[#111318] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
                <Radio className="h-3.5 w-3.5 text-emerald-400 animate-pulse" />
                <span>
                  Leitor USB Contínuo Ativo — Bipe a qualquer momento sem clicar no campo
                </span>
              </div>
              <Link
                href="/integracao-caixa"
                className="text-[11px] font-semibold text-amber-400 hover:underline flex items-center gap-1"
              >
                <ScanBarcode className="h-3.5 w-3.5" /> Configurar Caixa Físico Externo
              </Link>
            </div>

            <form onSubmit={handleBarcodeSubmit} className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Barcode className="absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-amber-400" />
                <Input
                  ref={barcodeInputRef}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Passe o produto no leitor USB ou digite o código de barras / nome..."
                  className="pl-11 h-11 text-sm bg-zinc-950 border-zinc-700 focus:border-amber-400"
                  autoFocus
                />
              </div>
              <Button type="submit" size="md" className="h-11 px-5 font-bold shrink-0">
                <Search className="h-4 w-4" /> Ler Código (Enter)
              </Button>
            </form>

            {/* Banner do Último Produto Bipado */}
            {lastScannedItem && !unregisteredCodeAlert && (
              <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2.5">
                  <div className="h-8 w-8 rounded-lg bg-amber-500 text-black flex items-center justify-center font-bold shrink-0">
                    <ScanBarcode className="h-4 w-4" />
                  </div>
                  <div>
                    <span className="text-[10px] uppercase tracking-wider font-bold text-amber-300 block">
                      Último Produto Bipado ({lastScannedItem.code})
                    </span>
                    <span className="font-bold text-white text-sm">
                      {lastScannedItem.product.name}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <span className="text-[10px] text-zinc-400 block">Preço Unit.</span>
                    <strong className="text-zinc-100">
                      {formatCurrencyBRL(lastScannedItem.product.sale_price)}
                    </strong>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-zinc-400 block">Qtd. no Carrinho</span>
                    <strong className="text-amber-400 text-sm">
                      {lastScannedItem.quantityInCart} {lastScannedItem.product.unit}
                    </strong>
                  </div>
                </div>
              </div>
            )}

            {/* Alerta Destacado de Código de Barras Não Cadastrado */}
            {unregisteredCodeAlert && (
              <div className="p-3.5 rounded-xl border-2 border-red-500/60 bg-red-500/15 text-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="h-5 w-5 text-red-400 shrink-0 mt-0.5" />
                  <div className="text-xs">
                    <p className="font-bold text-sm text-red-300">
                      Código de Barras Não Cadastrado: &quot;{unregisteredCodeAlert}&quot;
                    </p>
                    <p className="text-red-200/90 mt-0.5">
                      Para proteger o estoque, nenhum produto incorreto foi lançado. Cadastre este código na tela de Produtos antes de bipá-lo.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Link href="/produtos">
                    <Button size="sm" variant="danger">
                      Cadastrar Produto
                    </Button>
                  </Link>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setUnregisteredCodeAlert(null);
                      setFeedback(null);
                    }}
                  >
                    Fechar
                  </Button>
                </div>
              </div>
            )}

            {/* Filtro Rápido por Categorias */}
            <div className="flex items-center gap-1.5 overflow-x-auto pt-1 pb-1">
              <button
                type="button"
                onClick={() => setSelectedCategory("all")}
                className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
                  selectedCategory === "all"
                    ? "bg-amber-500 text-black"
                    : "bg-zinc-900 text-zinc-400 hover:text-white border border-zinc-800"
                }`}
              >
                Todos ({activeProducts.length})
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
                    selectedCategory === cat.id
                      ? "bg-amber-500 text-black"
                      : "bg-zinc-900 text-zinc-400 hover:text-white border border-zinc-800"
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          </Card>

          {feedback && !unregisteredCodeAlert && (
            <div
              className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
                feedback.type === "error"
                  ? "bg-rose-500/10 border-rose-500/30 text-rose-300"
                  : "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
              }`}
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span className="font-medium">{feedback.text}</span>
              </div>
              <button onClick={() => setFeedback(null)} className="text-zinc-400 hover:text-white">
                ✕
              </button>
            </div>
          )}

          {/* Grade de Produtos para Toque / Clique Rápido */}
          <Card className="p-4 flex-1 flex flex-col min-h-[420px]">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                Catálogo Disponível no Balcão ({filteredProducts.length} produtos)
              </h2>
              <span className="text-[11px] text-zinc-500">
                Bipe pelo leitor USB ou clique no produto para adicionar
              </span>
            </div>

            {filteredProducts.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-zinc-500">
                <Package className="h-10 w-10 text-zinc-700 mb-2" />
                <p className="text-sm font-semibold text-zinc-300">
                  Nenhum produto encontrado para esta busca
                </p>
                <p className="text-xs mt-1">
                  Cadastre seus produtos na aba &quot;Produtos&quot; ou limpe o filtro atual.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5 overflow-y-auto max-h-[540px] pr-1">
                {filteredProducts.map((product) => {
                  const isOutOfStock =
                    product.stock_quantity <= 0 &&
                    !currentOrganization?.allow_negative_stock;
                  const isLowStock =
                    product.stock_quantity > 0 &&
                    product.stock_quantity <= product.min_stock;

                  return (
                    <button
                      key={product.id}
                      type="button"
                      disabled={isOutOfStock}
                      onClick={() => handleAddToCart(product, 1)}
                      className={`p-3 rounded-xl border text-left transition-all flex flex-col justify-between min-h-[112px] ${
                        isOutOfStock
                          ? "border-rose-900/40 bg-zinc-950/50 opacity-50 cursor-not-allowed"
                          : "border-zinc-800 bg-zinc-900/70 hover:border-amber-500/50 hover:bg-zinc-900 active:scale-[0.98]"
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-1.5 py-0.5 rounded">
                            {product.barcode || product.internal_code}
                          </span>
                          <Badge
                            variant={
                              product.stock_quantity <= 0
                                ? "danger"
                                : isLowStock
                                ? "warning"
                                : "default"
                            }
                            className="text-[10px] px-1.5 py-0"
                          >
                            {product.stock_quantity} {product.unit}
                          </Badge>
                        </div>
                        <p className="text-xs font-bold text-white line-clamp-2 leading-snug">
                          {product.name}
                        </p>
                      </div>

                      <div className="pt-2 mt-2 border-t border-zinc-800/80 flex items-center justify-between">
                        <span className="text-sm font-extrabold text-amber-400">
                          {formatCurrencyBRL(product.sale_price)}
                        </span>
                        <span className="h-6 w-6 rounded-lg bg-amber-500/15 text-amber-400 flex items-center justify-center">
                          <Plus className="h-3.5 w-3.5" />
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </Card>
        </div>

        {/* COLUNA DIREITA (5 cols): Cupom do Carrinho, Descontos, Troco e Fechamento */}
        <div className="lg:col-span-5 flex flex-col gap-4">
          <Card className="p-4 sm:p-5 flex-1 flex flex-col justify-between border-zinc-800 bg-[#0e1015]">
            {/* Cabeçalho do Carrinho */}
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
                <div className="flex items-center gap-2">
                  <ShoppingCart className="h-5 w-5 text-amber-400" />
                  <h2 className="text-base font-bold text-white">Cupom de Venda Atual</h2>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="gold">{totals.totalItems} item(ns)</Badge>
                  {cart.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearCart}
                      className="text-xs text-rose-400 hover:underline flex items-center gap-1"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Limpar
                    </button>
                  )}
                </div>
              </div>

              {/* Lista de Itens no Carrinho */}
              <div className="my-3 max-h-[250px] overflow-y-auto divide-y divide-zinc-800/70 pr-1">
                {cart.length === 0 ? (
                  <div className="py-12 text-center text-zinc-500 text-xs">
                    Carrinho vazio. Passe um produto pelo leitor de código de barras USB ou clique ao lado para iniciar a venda.
                  </div>
                ) : (
                  cart.map((item, index) => {
                    const itemSubtotal = fromCents(
                      toCents(item.product.sale_price) * item.quantity
                    );
                    return (
                      <div
                        key={item.product.id}
                        className="py-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-white truncate">
                            <span className="text-zinc-500 font-mono mr-1.5">
                              #{index + 1}
                            </span>
                            {item.product.name}
                          </p>
                          <p className="text-[11px] text-zinc-400">
                            {formatCurrencyBRL(item.product.sale_price)} / {item.product.unit}
                            {item.product.barcode && (
                              <span className="ml-2 font-mono text-[10px] text-zinc-500">
                                EAN: {item.product.barcode}
                              </span>
                            )}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 bg-zinc-900 px-1.5 py-1 rounded-lg border border-zinc-800">
                          <button
                            type="button"
                            onClick={() => handleUpdateQty(item.product.id, -1)}
                            className="h-6 w-6 rounded bg-zinc-800 hover:bg-zinc-700 flex items-center justify-center text-white"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="w-7 text-center font-bold text-white">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleUpdateQty(item.product.id, 1)}
                            className="h-6 w-6 rounded bg-amber-500/20 hover:bg-amber-500/30 flex items-center justify-center text-amber-400"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>

                        <div className="text-right w-20 shrink-0">
                          <p className="font-bold text-amber-400">
                            {formatCurrencyBRL(itemSubtotal)}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.product.id)}
                          className="p-1 text-zinc-500 hover:text-rose-400"
                          title="Remover item"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Bloco de Desconto, Pagamento, Troco e Botão Finalizar */}
            <div className="space-y-3 pt-3 border-t border-zinc-800">
              {/* Desconto */}
              {canApplyDiscount && (
                <div className="p-2.5 rounded-xl bg-zinc-900/70 border border-zinc-800/90 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                      <Percent className="h-3.5 w-3.5 text-amber-400" /> Desconto na Venda
                      {currentUser?.role !== "owner" && (
                        <span className="text-[10px] text-zinc-500">
                          (Máx: {currentUser?.permissions.max_discount_percent}%)
                        </span>
                      )}
                    </span>
                    <div className="flex gap-1">
                      {(["NONE", "PERCENT", "FIXED"] as const).map((dt) => (
                        <button
                          key={dt}
                          type="button"
                          onClick={() => {
                            setDiscountType(dt);
                            if (dt === "NONE") setDiscountInput("");
                          }}
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                            discountType === dt
                              ? "bg-amber-500 text-black"
                              : "bg-zinc-800 text-zinc-400 hover:text-white"
                          }`}
                        >
                          {dt === "NONE" ? "Sem Desc." : dt === "PERCENT" ? "% Perc." : "R$ Fixo"}
                        </button>
                      ))}
                    </div>
                  </div>

                  {discountType !== "NONE" && (
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder={
                        discountType === "PERCENT"
                          ? "Informe o % de desconto (ex: 5)"
                          : "Informe o valor em R$ (ex: 5.00)"
                      }
                      value={discountInput}
                      onChange={(e) => setDiscountInput(e.target.value)}
                      className="h-8 text-xs"
                    />
                  )}
                </div>
              )}

              {/* Seleção de Forma de Pagamento */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-300 block">
                  Forma de Pagamento
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                  {(
                    [
                      { id: "CASH", label: "Dinheiro", icon: Banknote },
                      { id: "PIX", label: "PIX", icon: QrCode },
                      { id: "DEBIT_CARD", label: "Débito", icon: CreditCard },
                      { id: "CREDIT_CARD", label: "Crédito", icon: CreditCard },
                      { id: "SPLIT", label: "Dividido", icon: Split },
                    ] as Array<{ id: PaymentMethod; label: string; icon: typeof Banknote }>
                  ).map((pm) => {
                    const Icon = pm.icon;
                    const active = paymentMethod === pm.id;
                    return (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => setPaymentMethod(pm.id)}
                        className={`flex flex-col items-center justify-center p-2 rounded-xl border text-[11px] font-semibold gap-1 transition-all ${
                          active
                            ? "border-amber-400 bg-amber-500/15 text-amber-300 shadow-sm"
                            : "border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-white"
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                        <span>{pm.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Painel Destacado de Dinheiro & Troco */}
              {paymentMethod === "CASH" && (
                <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex-1">
                      <label className="text-[11px] font-semibold text-zinc-300 block mb-1">
                        Valor Recebido do Cliente (R$)
                      </label>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder={totals.finalTotal.toFixed(2)}
                        value={cashReceivedInput}
                        onChange={(e) => setCashReceivedInput(e.target.value)}
                        className="h-9 text-sm font-bold text-white bg-zinc-950"
                      />
                    </div>
                    <div className="text-right px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 min-w-[125px]">
                      <span className="text-[10px] uppercase tracking-wider text-zinc-400 block">
                        Troco a Devolver
                      </span>
                      <span className="text-lg font-extrabold text-emerald-400">
                        {formatCurrencyBRL(totals.changeAmount)}
                      </span>
                    </div>
                  </div>

                  {/* Botões Rápidos de Cédulas */}
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { label: "Valor Exato", val: totals.finalTotal },
                      { label: "R$ 10", val: 10 },
                      { label: "R$ 20", val: 20 },
                      { label: "R$ 50", val: 50 },
                      { label: "R$ 100", val: 100 },
                      { label: "R$ 200", val: 200 },
                    ].map((btn) => (
                      <button
                        key={btn.label}
                        type="button"
                        onClick={() => setCashReceivedInput(btn.val.toFixed(2))}
                        className="px-2 py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-semibold text-amber-300"
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Painel de Pagamento Dividido (SPLIT) */}
              {paymentMethod === "SPLIT" && (
                <div className="p-3 rounded-xl border border-zinc-800 bg-zinc-900/70 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-zinc-300">
                      Divisão de Pagamento
                    </span>
                    <span
                      className={
                        totals.splitRemaining === 0
                          ? "text-emerald-400 font-bold"
                          : "text-amber-400 font-bold"
                      }
                    >
                      {totals.splitRemaining === 0
                        ? "Soma Exata ✓"
                        : totals.splitRemaining > 0
                        ? `Falta: ${formatCurrencyBRL(totals.splitRemaining)}`
                        : `Excesso: ${formatCurrencyBRL(Math.abs(totals.splitRemaining))}`}
                    </span>
                  </div>

                  {splitPayments.map((sp, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <select
                        value={sp.method}
                        onChange={(e) => {
                          const next = [...splitPayments];
                          next[idx].method = e.target.value as SinglePaymentMethod;
                          setSplitPayments(next);
                        }}
                        className="h-8 rounded-lg bg-zinc-950 border border-zinc-800 px-2 text-xs text-white"
                      >
                        <option value="PIX">PIX</option>
                        <option value="CASH">Dinheiro</option>
                        <option value="DEBIT_CARD">Cartão Débito</option>
                        <option value="CREDIT_CARD">Cartão Crédito</option>
                      </select>
                      <Input
                        type="number"
                        step="0.01"
                        placeholder="Valor R$"
                        value={sp.amount}
                        onChange={(e) => {
                          const next = [...splitPayments];
                          next[idx].amount = e.target.value;
                          setSplitPayments(next);
                        }}
                        className="h-8 text-xs flex-1"
                      />
                      {splitPayments.length > 2 && (
                        <button
                          type="button"
                          onClick={() =>
                            setSplitPayments(splitPayments.filter((_, i) => i !== idx))
                          }
                          className="text-rose-400 px-1"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  ))}

                  <button
                    type="button"
                    onClick={() =>
                      setSplitPayments([
                        ...splitPayments,
                        {
                          method: "DEBIT_CARD",
                          amount:
                            totals.splitRemaining > 0
                              ? totals.splitRemaining.toFixed(2)
                              : "",
                        },
                      ])
                    }
                    className="text-[11px] text-amber-400 hover:underline font-semibold"
                  >
                    + Adicionar outra forma de pagamento
                  </button>
                </div>
              )}

              {/* Resumo de Valores Finais */}
              <div className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800 space-y-1.5">
                <div className="flex justify-between text-xs text-zinc-400">
                  <span>Subtotal ({totals.totalItems} itens):</span>
                  <span>{formatCurrencyBRL(totals.subtotal)}</span>
                </div>
                {totals.discountAmount > 0 && (
                  <div className="flex justify-between text-xs text-amber-400">
                    <span>Desconto:</span>
                    <span>- {formatCurrencyBRL(totals.discountAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between items-baseline pt-1.5 border-t border-zinc-800">
                  <span className="text-sm font-bold uppercase tracking-wider text-zinc-200">
                    Total Final a Pagar
                  </span>
                  <span className="text-2xl font-extrabold text-amber-400">
                    {formatCurrencyBRL(totals.finalTotal)}
                  </span>
                </div>
              </div>

              <Button
                type="button"
                size="lg"
                disabled={
                  cart.length === 0 ||
                  totals.isCashInsufficient ||
                  (paymentMethod === "SPLIT" && totals.splitRemaining !== 0)
                }
                onClick={() => setIsConfirmModalOpen(true)}
                className="w-full h-12 text-base font-extrabold shadow-xl shadow-amber-500/20"
              >
                <CheckCircle2 className="h-5 w-5" /> Revisar e Finalizar Venda (F4)
              </Button>
            </div>
          </Card>
        </div>
      </main>

      {/* Modal de Resumo da Operação Antes de Confirmar */}
      <Modal
        isOpen={isConfirmModalOpen}
        onClose={() => setIsConfirmModalOpen(false)}
        title="Confirmar Resumo da Venda"
        description="Confira os valores e a forma de pagamento antes de registrar a baixa de estoque."
      >
        <div className="space-y-4 text-xs">
          <div className="p-3.5 rounded-xl border border-zinc-800 bg-zinc-900/70 space-y-2">
            <div className="flex justify-between">
              <span className="text-zinc-400">Quantidade Total de Itens:</span>
              <strong className="text-white">{totals.totalItems} un</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-400">Subtotal Bruto:</span>
              <strong className="text-white">{formatCurrencyBRL(totals.subtotal)}</strong>
            </div>
            {totals.discountAmount > 0 && (
              <div className="flex justify-between text-amber-400">
                <span>Desconto Aplicado:</span>
                <strong>- {formatCurrencyBRL(totals.discountAmount)}</strong>
              </div>
            )}
            <div className="flex justify-between text-sm font-extrabold pt-2 border-t border-zinc-800">
              <span className="text-white">Valor Total Final:</span>
              <span className="text-amber-400">{formatCurrencyBRL(totals.finalTotal)}</span>
            </div>
            <div className="flex justify-between pt-1">
              <span className="text-zinc-400">Forma de Pagamento:</span>
              <Badge variant="gold">{translatePaymentMethod(paymentMethod)}</Badge>
            </div>
            {paymentMethod === "CASH" && (
              <>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Valor Recebido em Espécie:</span>
                  <strong className="text-white">
                    {formatCurrencyBRL(totals.cashReceived)}
                  </strong>
                </div>
                <div className="flex justify-between text-emerald-400 font-bold">
                  <span>Troco a Devolver:</span>
                  <span>{formatCurrencyBRL(totals.changeAmount)}</span>
                </div>
              </>
            )}
          </div>

          <div>
            <label className="text-xs font-semibold text-zinc-300 block mb-1">
              Identificação do Cliente (Opcional)
            </label>
            <Input
              placeholder="Nome no comprovante (opcional)"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setIsConfirmModalOpen(false)}
            >
              Voltar ao Carrinho
            </Button>
            <Button
              type="button"
              isLoading={isSubmittingSale}
              onClick={handleFinalizeSale}
              className="font-bold"
            >
              Confirmar Venda Definitiva
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal de Venda Concluída + Impressão de Comprovante */}
      <Modal
        isOpen={Boolean(completedSaleReceipt)}
        onClose={() => setCompletedSaleReceipt(null)}
        title="Venda Confirmada com Sucesso!"
        description="O estoque e o financeiro foram atualizados automaticamente em tempo real."
      >
        {completedSaleReceipt && (
          <div className="space-y-4">
            <div
              id="printable-receipt"
              className="p-4 rounded-xl border border-zinc-800 bg-zinc-950 font-mono text-xs space-y-2 text-zinc-200"
            >
              <div className="text-center border-b border-dashed border-zinc-700 pb-2">
                <p className="font-bold text-sm text-white uppercase">
                  {currentOrganization?.name}
                </p>
                {currentOrganization?.phone && <p>Tel: {currentOrganization.phone}</p>}
                <p className="text-[11px] text-zinc-400">
                  COMPROVANTE DE VENDA — {completedSaleReceipt.sale_number}
                </p>
                <p className="text-[10px] text-zinc-400">
                  {formatDateTimeBR(completedSaleReceipt.created_at)}
                </p>
              </div>

              <div className="space-y-1 border-b border-dashed border-zinc-700 pb-2">
                {completedSaleReceipt.items.map((it, idx) => (
                  <div key={idx} className="flex justify-between">
                    <span className="truncate pr-2">
                      {it.quantity}x {it.product_name}
                    </span>
                    <span>{formatCurrencyBRL(it.subtotal)}</span>
                  </div>
                ))}
              </div>

              <div className="space-y-1 text-xs">
                <div className="flex justify-between">
                  <span>SUBTOTAL:</span>
                  <span>{formatCurrencyBRL(completedSaleReceipt.subtotal)}</span>
                </div>
                {completedSaleReceipt.discount_amount > 0 && (
                  <div className="flex justify-between">
                    <span>DESCONTO:</span>
                    <span>- {formatCurrencyBRL(completedSaleReceipt.discount_amount)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-sm text-amber-400 pt-1">
                  <span>TOTAL PAGO:</span>
                  <span>{formatCurrencyBRL(completedSaleReceipt.total_amount)}</span>
                </div>
                <div className="flex justify-between text-[11px]">
                  <span>PAGAMENTO:</span>
                  <span>
                    {translatePaymentMethod(completedSaleReceipt.payment_method)}
                  </span>
                </div>
                {completedSaleReceipt.cash_received > 0 && (
                  <>
                    <div className="flex justify-between text-[11px]">
                      <span>VALOR RECEBIDO:</span>
                      <span>{formatCurrencyBRL(completedSaleReceipt.cash_received)}</span>
                    </div>
                    <div className="flex justify-between font-bold text-emerald-400">
                      <span>TROCO:</span>
                      <span>{formatCurrencyBRL(completedSaleReceipt.change_amount)}</span>
                    </div>
                  </>
                )}
              </div>

              <div className="text-center pt-2 border-t border-dashed border-zinc-700 text-[10px] text-zinc-400">
                <p>Operador: {completedSaleReceipt.operator_name}</p>
                <p className="mt-0.5">
                  {currentOrganization?.receipt_footer ||
                    "Obrigado pela preferência! Volte sempre."}
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline-gold"
                onClick={() => window.print()}
              >
                <Printer className="h-4 w-4" /> Imprimir Comprovante
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setCompletedSaleReceipt(null);
                  setTimeout(() => barcodeInputRef.current?.focus(), 100);
                }}
              >
                Nova Venda
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal de Abertura Rápida de Caixa */}
      <Modal
        isOpen={isOpenCashModal}
        onClose={() => setIsOpenCashModal(false)}
        title="Abertura de Caixa Físico"
        description="Informe o valor inicial em dinheiro disponível na gaveta para troco."
      >
        <form onSubmit={handleQuickOpenCash} className="space-y-4">
          <div>
            <label className="text-xs font-semibold text-zinc-300 block mb-1">
              Fundo de Troco Inicial em Espécie (R$)
            </label>
            <Input
              type="number"
              step="0.01"
              min="0"
              required
              value={openingCashInput}
              onChange={(e) => setOpeningCashInput(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setIsOpenCashModal(false)}
            >
              Cancelar
            </Button>
            <Button type="submit">Confirmar Abertura de Caixa</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
