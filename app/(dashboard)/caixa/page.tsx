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
  roundCurrency,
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
  Zap,
  CornerDownLeft,
  Sparkles,
  HelpCircle,
} from "lucide-react";
import { PaymentMethod, Product, Sale, SalePayment, SinglePaymentMethod } from "@/types/database";

interface PdVCartItem {
  id: string;
  product_id?: string;
  name: string;
  internal_code: string;
  barcode?: string | null;
  category_name: string;
  unit: string;
  quantity: number;
  unit_cost: number;
  unit_price: number;
  stock_managed: boolean;
  is_custom_item?: boolean;
  max_stock?: number;
}

interface LastScannedItemInfo {
  product: Product;
  code: string;
  quantityInCart: number;
  scannedAt: string;
}

const QUICK_PRESETS = [
  { name: "Gelo em Cubos 5kg", price: 15.0 },
  { name: "Gelo Saborizado (Coco/Maracujá)", price: 6.0 },
  { name: "Cigarro Avulso", price: 1.5 },
  { name: "Dose Whisky / Gin", price: 12.0 },
  { name: "Carvão Vegetal 3kg", price: 18.0 },
  { name: "Copo Descartável 500ml", price: 0.5 },
  { name: "Taxa de Tele-Entrega", price: 7.0 },
  { name: "Água Mineral 500ml", price: 3.5 },
];

function parseQuickPriceInput(
  str: string,
  defaultQty = 1
): { quantity: number; unitPrice: number } {
  const clean = str.trim().toLowerCase();
  const multMatch = clean.match(/^(\d+(?:[.,]\d+)?)\s*(?:x|\*)\s*(\d+(?:[.,]\d+)?)$/);
  if (multMatch) {
    const q = parseFloat(multMatch[1].replace(",", "."));
    const p = parseFloat(multMatch[2].replace(",", "."));
    return {
      quantity: Math.max(1, Math.floor(q)),
      unitPrice: roundCurrency(p),
    };
  }

  const num = parseFloat(clean.replace(/[^\d.,]/g, "").replace(",", "."));
  return {
    quantity: Math.max(1, Math.floor(defaultQty)),
    unitPrice: isNaN(num) ? 0 : roundCurrency(num),
  };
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

  // Modo ativo: Tradicional (com estoque) vs Venda Rápida (avulso sem estoque)
  const [activeMode, setActiveMode] = useState<"TRADITIONAL" | "QUICK">("TRADITIONAL");

  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const quickNameInputRef = useRef<HTMLInputElement>(null);
  const quickPriceInputRef = useRef<HTMLInputElement>(null);
  const globalScanBufferRef = useRef<string>("");
  const globalScanTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Busca e Scanner
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [lastScannedItem, setLastScannedItem] = useState<LastScannedItemInfo | null>(null);
  const [unregisteredCodeAlert, setUnregisteredCodeAlert] = useState<string | null>(null);

  // Venda Rápida Inputs
  const [quickItemName, setQuickItemName] = useState("");
  const [quickItemPrice, setQuickItemPrice] = useState("");
  const [quickItemQty, setQuickItemQty] = useState("1");

  // Carrinho do PDV
  const [cart, setCart] = useState<PdVCartItem[]>([]);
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
  const [isClearConfirmModalOpen, setIsClearConfirmModalOpen] = useState(false);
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

  // Adicionar produto tradicional com estoque ao carrinho
  const handleAddToCart = useCallback(
    (product: Product, addQty = 1, scannedCode?: string) => {
      setFeedback(null);
      setUnregisteredCodeAlert(null);
      const allowNegative = Boolean(currentOrganization?.allow_negative_stock);

      setCart((prev) => {
        const existingIdx = prev.findIndex(
          (item) => item.product_id === product.id && item.stock_managed
        );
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

        return [
          ...prev,
          {
            id: `prd-${product.id}`,
            product_id: product.id,
            name: product.name,
            internal_code: product.internal_code,
            barcode: product.barcode,
            category_name: product.category_name,
            unit: product.unit,
            quantity: addQty,
            unit_cost: product.cost_price,
            unit_price: product.sale_price,
            stock_managed: true,
            is_custom_item: false,
            max_stock: product.stock_quantity,
          },
        ];
      });
    },
    [currentOrganization?.allow_negative_stock]
  );

  // Adicionar item avulso na Venda Rápida (sem controle de estoque)
  const handleAddQuickItem = useCallback(
    (nameInput?: string, priceInput?: string, qtyInput?: string) => {
      const name = (nameInput !== undefined ? nameInput : quickItemName).trim();
      const rawPrice = (priceInput !== undefined ? priceInput : quickItemPrice).trim();
      const rawQty = (qtyInput !== undefined ? qtyInput : quickItemQty).trim();

      if (!name) {
        setFeedback({
          type: "error",
          text: "Informe a descrição ou nome do item avulso (ex: Gelo 5kg, Cigarro avulso, Dose).",
        });
        quickNameInputRef.current?.focus();
        return;
      }

      const parsedQty = parseInt(rawQty, 10) || 1;
      const parsed = parseQuickPriceInput(rawPrice, parsedQty);

      if (parsed.unitPrice <= 0) {
        setFeedback({
          type: "error",
          text: "Informe um valor de venda válido maior que zero (ex: 15,00 ou 2x15).",
        });
        quickPriceInputRef.current?.focus();
        return;
      }

      setFeedback(null);
      setCart((prev) => [
        ...prev,
        {
          id: `quick-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          name,
          internal_code: "AVULSO",
          barcode: null,
          category_name: "Avulso / Rápido",
          unit: "UN",
          quantity: parsed.quantity,
          unit_cost: 0,
          unit_price: parsed.unitPrice,
          stock_managed: false,
          is_custom_item: true,
        },
      ]);

      // Limpa campos e foca novamente para digitação em sequência
      setQuickItemName("");
      setQuickItemPrice("");
      setQuickItemQty("1");
      setTimeout(() => {
        quickNameInputRef.current?.focus();
      }, 50);
    },
    [quickItemName, quickItemPrice, quickItemQty]
  );

  // Processa um código de barras ou código interno lido no scanner USB ou digitado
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

      // Alerta claro de código não cadastrado
      setUnregisteredCodeAlert(code);
      setFeedback({
        type: "error",
        text: `Código de barras "${code}" NÃO CADASTRADO no catálogo! Nenhum item foi lançado para evitar erro de estoque.`,
      });
      setSearchQuery("");
    },
    [findProductByBarcodeOrCode, handleAddToCart]
  );

  const handleClearCart = useCallback(() => {
    setCart([]);
    setDiscountType("NONE");
    setDiscountInput("");
    setCashReceivedInput("");
    setCustomerName("");
    setFeedback(null);
    setLastScannedItem(null);
    setUnregisteredCodeAlert(null);
    setIsClearConfirmModalOpen(false);
    setIdempotencyKey(`pdv-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`);
  }, []);

  // Totais matemáticos exatos em centavos
  const totals = useMemo(() => {
    let subtotalCents = 0;
    let totalItems = 0;

    for (const item of cart) {
      subtotalCents += toCents(item.unit_price) * item.quantity;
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

  const handleFinalizeSale = useCallback(() => {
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

      // Identifica se é Venda Rápida sem movimentação de estoque
      const isQuick = activeMode === "QUICK" || cart.every((it) => !it.stock_managed);

      const sale = createSale({
        idempotency_key: idempotencyKey,
        items: cart.map((c) => ({
          product_id: c.product_id,
          quantity: c.quantity,
          product_name: c.name,
          unit_price: c.unit_price,
          unit_cost: c.unit_cost,
          stock_managed: c.stock_managed,
          is_custom_item: c.is_custom_item,
          internal_code: c.internal_code,
          category_name: c.category_name,
          unit: c.unit,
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
        is_quick_sale: isQuick,
        origin: isQuick ? "QUICK_SALE" : "PDV_WEB",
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
  }, [
    isSubmittingSale,
    cart,
    discountInput,
    discountType,
    paymentMethod,
    splitPayments,
    activeMode,
    createSale,
    idempotencyKey,
    cashReceivedInput,
    totals.finalTotal,
    customerName,
    handleClearCart,
  ]);

  // ========================================================================
  // ATALHOS DE TECLADO COMPLETOS (F1..F9, Esc, Enter, Tab)
  // ========================================================================
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // F1: Alternar para Venda Tradicional (com leitor USB e estoque)
      if (e.key === "F1") {
        e.preventDefault();
        setActiveMode("TRADITIONAL");
        setTimeout(() => barcodeInputRef.current?.focus(), 50);
        return;
      }

      // F2: Alternar para Venda Rápida (itens avulsos sem movimentar estoque)
      if (e.key === "F2") {
        e.preventDefault();
        setActiveMode("QUICK");
        setTimeout(() => quickNameInputRef.current?.focus(), 50);
        return;
      }

      // F3: Focar no campo de busca/código de barras ou nome do item rápido
      if (e.key === "F3") {
        e.preventDefault();
        if (activeMode === "TRADITIONAL") {
          barcodeInputRef.current?.focus();
          barcodeInputRef.current?.select();
        } else {
          quickNameInputRef.current?.focus();
          quickNameInputRef.current?.select();
        }
        return;
      }

      // F4: Abrir seleção de forma de pagamento / revisão
      if (e.key === "F4") {
        e.preventDefault();
        if (cart.length > 0 && !isConfirmModalOpen && !completedSaleReceipt) {
          setIsConfirmModalOpen(true);
        }
        return;
      }

      // F6: Limpar venda atual (com modal de confirmação)
      if (e.key === "F6") {
        e.preventDefault();
        if (cart.length > 0) {
          setIsClearConfirmModalOpen(true);
        }
        return;
      }

      // F8: Remover último item inserido no carrinho
      if (e.key === "F8") {
        e.preventDefault();
        if (cart.length > 0) {
          setCart((prev) => prev.slice(0, prev.length - 1));
        }
        return;
      }

      // F9: Concluir venda / finalizar pagamento
      if (e.key === "F9") {
        e.preventDefault();
        if (cart.length > 0) {
          if (isConfirmModalOpen) {
            handleFinalizeSale();
          } else {
            setIsConfirmModalOpen(true);
          }
        }
        return;
      }

      // Esc: Fechar modais sem perder a venda
      if (e.key === "Escape") {
        if (isClearConfirmModalOpen) {
          e.preventDefault();
          setIsClearConfirmModalOpen(false);
          return;
        }
        if (isConfirmModalOpen) {
          e.preventDefault();
          setIsConfirmModalOpen(false);
          return;
        }
        if (completedSaleReceipt) {
          e.preventDefault();
          setCompletedSaleReceipt(null);
          return;
        }
        if (isOpenCashModal) {
          e.preventDefault();
          setIsOpenCashModal(false);
          return;
        }
      }

      // Se qualquer modal estiver aberto, não roda a captura contínua USB
      if (
        isConfirmModalOpen ||
        isClearConfirmModalOpen ||
        Boolean(completedSaleReceipt) ||
        isOpenCashModal
      ) {
        return;
      }

      // Captura contínua de leitor USB se estiver no modo tradicional e fora de inputs
      if (activeMode === "TRADITIONAL") {
        const activeEl = document.activeElement as HTMLElement | null;
        const isOtherInputFocused =
          activeEl &&
          (activeEl.tagName === "INPUT" ||
            activeEl.tagName === "TEXTAREA" ||
            activeEl.tagName === "SELECT") &&
          activeEl !== barcodeInputRef.current;

        if (isOtherInputFocused) return;
        if (activeEl === barcodeInputRef.current) return;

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

        if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
          globalScanBufferRef.current += e.key;
          if (globalScanTimeoutRef.current) {
            clearTimeout(globalScanTimeoutRef.current);
          }
          globalScanTimeoutRef.current = setTimeout(() => {
            globalScanBufferRef.current = "";
          }, 1200);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (globalScanTimeoutRef.current) {
        clearTimeout(globalScanTimeoutRef.current);
      }
    };
  });

  // Submit do formulário de código de barras
  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = searchQuery.trim();
    if (!code) return;
    processScannedCode(code);
  };

  // Submit do formulário de Venda Rápida
  const handleQuickItemSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleAddQuickItem();
  };

  const handleUpdateQty = (cartItemId: string, delta: number) => {
    setFeedback(null);
    const allowNegative = Boolean(currentOrganization?.allow_negative_stock);

    setCart((prev) => {
      return prev
        .map((item) => {
          if (item.id !== cartItemId) return item;
          const nextQty = item.quantity + delta;
          if (nextQty <= 0) return null;
          if (
            item.stock_managed &&
            !allowNegative &&
            item.max_stock !== undefined &&
            nextQty > item.max_stock
          ) {
            setFeedback({
              type: "error",
              text: `Estoque insuficiente para "${item.name}". Disponível: ${item.max_stock}.`,
            });
            return item;
          }
          return { ...item, quantity: nextQty };
        })
        .filter((x): x is PdVCartItem => x !== null);
    });
  };

  const handleRemoveItem = (cartItemId: string) => {
    setCart((prev) => prev.filter((i) => i.id !== cartItemId));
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
        title="Frente de Caixa — PDV Operacional"
        subtitle="Operação 100% pelo teclado • Leitor USB contínuo • Venda Tradicional ou Rápida sem estoque"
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

      <main className="p-3 sm:p-5 flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 max-w-[1600px] w-full mx-auto pb-16">
        {/* COLUNA ESQUERDA (7 cols): Modos, Lançamento e Catálogo */}
        <div className="lg:col-span-7 flex flex-col gap-4">
          {/* Seletor de Modo Destacado no Topo */}
          <div className="grid grid-cols-2 gap-2 p-1.5 bg-zinc-950 border border-zinc-800 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setActiveMode("TRADITIONAL");
                setTimeout(() => barcodeInputRef.current?.focus(), 50);
              }}
              className={`py-3 px-3 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all ${
                activeMode === "TRADITIONAL"
                  ? "bg-amber-500 text-black shadow-lg shadow-amber-500/20"
                  : "text-zinc-400 hover:text-white hover:bg-zinc-900"
              }`}
            >
              <kbd className="px-1.5 py-0.5 rounded bg-black/25 text-[10px] font-mono font-bold">
                F1
              </kbd>
              <Package className="h-4 w-4" />
              <span>Venda Tradicional (com Estoque)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveMode("QUICK");
                setTimeout(() => quickNameInputRef.current?.focus(), 50);
              }}
              className={`py-3 px-3 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all ${
                activeMode === "QUICK"
                  ? "bg-amber-500 text-black shadow-lg shadow-amber-500/20"
                  : "text-zinc-400 hover:text-white hover:bg-zinc-900"
              }`}
            >
              <kbd className="px-1.5 py-0.5 rounded bg-black/25 text-[10px] font-mono font-bold">
                F2
              </kbd>
              <Zap className="h-4 w-4" />
              <span>Venda Rápida (sem Estoque)</span>
            </button>
          </div>

          {/* ======================================================================== */}
          {/* MODO 1: VENDA TRADICIONAL COM LEITOR USB E CATÁLOGO */}
          {/* ======================================================================== */}
          {activeMode === "TRADITIONAL" && (
            <>
              {/* Barra do Scanner / Pesquisa */}
              <Card className="p-4 border-amber-500/30 bg-[#111318] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
                    <Radio className="h-3.5 w-3.5 text-emerald-400 animate-pulse" />
                    <span>
                      Leitor USB Contínuo Ativo — Bipe o código ou use <strong>[F3]</strong> para focar
                    </span>
                  </div>
                  <Link
                    href="/integracao-caixa"
                    className="text-[11px] font-semibold text-amber-400 hover:underline flex items-center gap-1"
                  >
                    <ScanBarcode className="h-3.5 w-3.5" /> Configurar Caixa Físico
                  </Link>
                </div>

                <form onSubmit={handleBarcodeSubmit} className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1">
                    <Barcode className="absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-amber-400" />
                    <Input
                      ref={barcodeInputRef}
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Bipe com o leitor USB ou digite código / nome do produto..."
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

                {/* Alerta de Código Não Cadastrado */}
                {unregisteredCodeAlert && (
                  <div className="p-3.5 rounded-xl border-2 border-red-500/60 bg-red-500/15 text-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="h-5 w-5 text-red-400 shrink-0 mt-0.5" />
                      <div className="text-xs">
                        <p className="font-bold text-sm text-red-300">
                          Código de Barras Não Cadastrado: &quot;{unregisteredCodeAlert}&quot;
                        </p>
                        <p className="text-red-200/90 mt-0.5">
                          Para proteger o estoque, nenhum produto foi lançado. Cadastre este código ou use a Venda Rápida [F2].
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

              {/* Grade de Produtos do Catálogo */}
              <Card className="p-4 flex-1 flex flex-col min-h-[420px]">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                    Catálogo com Controle de Estoque ({filteredProducts.length} itens)
                  </h2>
                  <span className="text-[11px] text-zinc-500">
                    Bipe pelo leitor USB ou clique para lançar
                  </span>
                </div>

                {filteredProducts.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-zinc-500">
                    <Package className="h-10 w-10 text-zinc-700 mb-2" />
                    <p className="text-sm font-semibold text-zinc-300">
                      Nenhum produto encontrado para esta busca
                    </p>
                    <p className="text-xs mt-1">
                      Bipe outro item ou alterne para <strong>Venda Rápida [F2]</strong> para itens avulsos.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5 overflow-y-auto max-h-[500px] pr-1">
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
            </>
          )}

          {/* ======================================================================== */}
          {/* MODO 2: VENDA RÁPIDA (ITENS AVULSOS SEM MOVIMENTAR ESTOQUE) */}
          {/* ======================================================================== */}
          {activeMode === "QUICK" && (
            <Card className="p-5 border-amber-500/40 bg-[#111318] flex-1 flex flex-col space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
                <div className="flex items-center gap-2.5">
                  <div className="h-9 w-9 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/40 flex items-center justify-center">
                    <Zap className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-white flex items-center gap-2">
                      Lançamento de Venda Rápida
                      <Badge variant="warning" className="text-[10px]">
                        Sem Baixa de Estoque
                      </Badge>
                    </h2>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Digite o nome e o preço livremente. Esta operação entra no faturamento e no caixa sem alterar o estoque físico.
                    </p>
                  </div>
                </div>
                <div className="text-[11px] text-zinc-400 hidden sm:block">
                  Atalho de foco: <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 font-mono text-amber-300">F3</kbd>
                </div>
              </div>

              {/* Formulário de Digitação Rápida */}
              <form onSubmit={handleQuickItemSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                  {/* Nome do Item */}
                  <div className="sm:col-span-6 space-y-1">
                    <label className="text-xs font-semibold text-zinc-300">
                      Nome do Item / Serviço *
                    </label>
                    <Input
                      ref={quickNameInputRef}
                      value={quickItemName}
                      onChange={(e) => setQuickItemName(e.target.value)}
                      placeholder="Ex: Gelo 5kg, Cigarro avulso, Dose Gin, Serviços..."
                      className="h-11 text-sm bg-zinc-950 border-zinc-700 focus:border-amber-400"
                      autoFocus
                    />
                  </div>

                  {/* Preço de Venda */}
                  <div className="sm:col-span-4 space-y-1">
                    <label className="text-xs font-semibold text-zinc-300">
                      Valor de Venda (R$) *
                    </label>
                    <Input
                      ref={quickPriceInputRef}
                      value={quickItemPrice}
                      onChange={(e) => setQuickItemPrice(e.target.value)}
                      placeholder="0,00 ou 2x15"
                      className="h-11 text-sm font-bold text-amber-300 bg-zinc-950 border-zinc-700 focus:border-amber-400"
                    />
                  </div>

                  {/* Quantidade */}
                  <div className="sm:col-span-2 space-y-1">
                    <label className="text-xs font-semibold text-zinc-300">Qtd</label>
                    <Input
                      type="number"
                      min="1"
                      value={quickItemQty}
                      onChange={(e) => setQuickItemQty(e.target.value)}
                      className="h-11 text-sm font-bold text-center bg-zinc-950 border-zinc-700 focus:border-amber-400"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="text-xs text-zinc-400 flex items-center gap-1.5">
                    <CornerDownLeft className="h-3.5 w-3.5 text-amber-400" />
                    <span>Dica: pressione <strong>Enter</strong> para lançar direto no cupom!</span>
                  </div>

                  <Button
                    type="submit"
                    size="md"
                    className="bg-amber-500 hover:bg-amber-600 text-black font-extrabold px-6 h-11"
                  >
                    <Plus className="h-4 w-4 mr-1.5" /> Lançar Item no Cupom (Enter)
                  </Button>
                </div>
              </form>

              {/* Botões Rápidos de Itens Comuns (1 Clique) */}
              <div className="pt-3 border-t border-zinc-800 space-y-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                  Atalhos Rápidos de Balcão (1 Clique para lançar):
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {QUICK_PRESETS.map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() => handleAddQuickItem(preset.name, String(preset.price), "1")}
                      className="p-2.5 rounded-xl border border-zinc-800 bg-zinc-900/60 hover:bg-zinc-800/80 hover:border-amber-500/50 transition-all text-left flex flex-col justify-between"
                    >
                      <span className="text-xs font-bold text-white line-clamp-1">
                        {preset.name}
                      </span>
                      <span className="text-xs font-extrabold text-amber-400 mt-1">
                        {formatCurrencyBRL(preset.price)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Aviso de Segurança da Operação */}
              <div className="mt-auto p-3 rounded-xl border border-zinc-800 bg-zinc-950/70 text-xs text-zinc-400 flex items-center gap-2">
                <HelpCircle className="h-4 w-4 text-amber-400 shrink-0" />
                <span>
                  Itens lançados neste modo não exigem cadastro prévio, não bloqueiam vendas por saldo e não baixam estoque. As vendas são consolidadas no histórico e no financeiro com registro auditável.
                </span>
              </div>
            </Card>
          )}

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
        </div>

        {/* COLUNA DIREITA (5 cols): Cupom do Carrinho, Pagamento e Totais */}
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
                      onClick={() => setIsClearConfirmModalOpen(true)}
                      className="text-xs text-rose-400 hover:underline flex items-center gap-1"
                      title="Atalho [F6]"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Limpar (F6)
                    </button>
                  )}
                </div>
              </div>

              {/* Lista de Itens no Carrinho */}
              <div className="my-3 max-h-[250px] overflow-y-auto divide-y divide-zinc-800/70 pr-1">
                {cart.length === 0 ? (
                  <div className="py-12 text-center text-zinc-500 text-xs">
                    Carrinho vazio. Bipe um produto pelo leitor USB [F1] ou digite itens avulsos na Venda Rápida [F2].
                  </div>
                ) : (
                  cart.map((item, index) => {
                    const itemSubtotal = fromCents(
                      toCents(item.unit_price) * item.quantity
                    );
                    return (
                      <div
                        key={item.id}
                        className="py-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-white truncate flex items-center gap-1.5">
                            <span className="text-zinc-500 font-mono">#{index + 1}</span>
                            <span>{item.name}</span>
                          </p>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span className="text-[11px] text-zinc-400">
                              {formatCurrencyBRL(item.unit_price)} / {item.unit}
                            </span>
                            {item.stock_managed ? (
                              <span className="text-[10px] text-emerald-400 font-mono bg-emerald-500/10 px-1 rounded">
                                Estoque Controlado
                              </span>
                            ) : (
                              <span className="text-[10px] text-amber-400 font-mono bg-amber-500/10 px-1 rounded">
                                Sem Baixa de Estoque
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 bg-zinc-900 px-1.5 py-1 rounded-lg border border-zinc-800">
                          <button
                            type="button"
                            onClick={() => handleUpdateQty(item.id, -1)}
                            className="h-6 w-6 rounded bg-zinc-800 hover:bg-zinc-700 flex items-center justify-center text-white"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="w-7 text-center font-bold text-white">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleUpdateQty(item.id, 1)}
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
                          onClick={() => handleRemoveItem(item.id)}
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

            {/* Bloco de Desconto, Pagamento, Troco e Finalizar */}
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
                  Forma de Pagamento (Atalho: F4)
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

              {/* Painel de Dinheiro e Troco */}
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

                  {/* Cédulas Rápidas */}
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

              {/* Painel de Pagamento Dividido */}
              {paymentMethod === "SPLIT" && (
                <div className="p-3 rounded-xl border border-zinc-800 bg-zinc-900/70 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-zinc-300">Divisão de Pagamento</span>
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

              {/* Resumo de Valores */}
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

              {/* Botão de Finalizar Venda */}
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
                <CheckCircle2 className="h-5 w-5" /> Concluir Venda (F4 ou F9)
              </Button>
            </div>
          </Card>
        </div>
      </main>

      {/* ======================================================================== */}
      {/* BARRA DE ATALHOS RÁPIDOS NO RODAPÉ (FIXA E VISÍVEL) */}
      {/* ======================================================================== */}
      <footer className="fixed bottom-0 left-0 right-0 z-30 bg-[#07080a]/95 border-t border-amber-500/30 backdrop-blur-md px-4 py-2">
        <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-300">
          <div className="flex items-center gap-1.5 text-amber-400 font-bold uppercase tracking-wider">
            <Barcode className="h-3.5 w-3.5" />
            <span>Atalhos do Teclado:</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-amber-300 font-mono">
                F1
              </kbd>{" "}
              Tradicional
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-amber-300 font-mono">
                F2
              </kbd>{" "}
              Venda Rápida
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-amber-300 font-mono">
                F3
              </kbd>{" "}
              Buscar / Focar
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-amber-300 font-mono">
                F4
              </kbd>{" "}
              Pagamento
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-amber-300 font-mono">
                F6
              </kbd>{" "}
              Limpar Venda
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-amber-300 font-mono">
                F8
              </kbd>{" "}
              Remover Item
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-amber-300 font-mono">
                F9
              </kbd>{" "}
              Concluir Venda
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-amber-300 font-mono">
                Esc
              </kbd>{" "}
              Fechar Modal
            </span>
          </div>
        </div>
      </footer>

      {/* Modal de Confirmação para Limpar Venda (F6) */}
      <Modal
        isOpen={isClearConfirmModalOpen}
        onClose={() => setIsClearConfirmModalOpen(false)}
        title="Limpar Venda Atual"
        description="Tem certeza que deseja cancelar a venda atual e esvaziar o cupom?"
      >
        <div className="space-y-4 text-xs">
          <p className="text-zinc-300">
            Todos os <strong>{totals.totalItems} itens</strong> lançados serão removidos do carrinho.
            Nenhuma baixa de estoque ou cobrança foi realizada ainda.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setIsClearConfirmModalOpen(false)}
            >
              Cancelar (Esc)
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={handleClearCart}
              autoFocus
            >
              Sim, Limpar Cupom (Enter)
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal de Resumo da Operação Antes de Confirmar (F4) */}
      <Modal
        isOpen={isConfirmModalOpen}
        onClose={() => setIsConfirmModalOpen(false)}
        title="Confirmar Resumo da Venda"
        description="Confira os valores e a forma de pagamento antes de finalizar a operação."
      >
        <div className="space-y-4 text-xs">
          <div className="p-3.5 rounded-xl border border-zinc-800 bg-zinc-900/70 space-y-2">
            <div className="flex justify-between">
              <span className="text-zinc-400">Quantidade Total de Itens:</span>
              <strong className="text-white">{totals.totalItems} un</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-400">Tipo de Venda:</span>
              <strong className="text-amber-300">
                {activeMode === "QUICK" || cart.every((it) => !it.stock_managed)
                  ? "Venda Rápida (sem baixa de estoque)"
                  : "Venda Tradicional (com baixa de estoque)"}
              </strong>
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
              Voltar ao Cupom (Esc)
            </Button>
            <Button
              type="button"
              isLoading={isSubmittingSale}
              onClick={handleFinalizeSale}
              className="font-bold"
              autoFocus
            >
              Confirmar e Concluir Venda (Enter / F9)
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal de Venda Concluída + Impressão de Comprovante */}
      <Modal
        isOpen={Boolean(completedSaleReceipt)}
        onClose={() => setCompletedSaleReceipt(null)}
        title="Venda Confirmada com Sucesso!"
        description="A venda foi lançada e o financeiro foi atualizado em tempo real."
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
                {completedSaleReceipt.is_quick_sale && (
                  <p className="text-[9px] text-amber-400 uppercase tracking-widest font-sans mt-0.5">
                    * Venda Rápida (Item Avulso) *
                  </p>
                )}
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
                <Printer className="h-4 w-4 mr-1.5" /> Imprimir Comprovante
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setCompletedSaleReceipt(null);
                  setTimeout(() => {
                    if (activeMode === "TRADITIONAL") barcodeInputRef.current?.focus();
                    else quickNameInputRef.current?.focus();
                  }, 100);
                }}
              >
                Nova Venda (Enter)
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
              Cancelar (Esc)
            </Button>
            <Button type="submit">Confirmar Abertura de Caixa (Enter)</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
