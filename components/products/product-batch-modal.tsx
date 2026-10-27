"use client";

import React, { useState, useRef } from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useTenant } from "@/components/tenant/tenant-provider";
import { ProductUnit, BatchDuplicateMode, BatchProductInput } from "@/types/database";
import { formatCurrencyBRL } from "@/lib/utils";
import {
  FileSpreadsheet,
  Download,
  UploadCloud,
  CheckCircle2,
  Plus,
  Trash2,
  Barcode,
  Layers,
  Info,
} from "lucide-react";

interface ProductBatchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (message: string) => void;
}

interface ParsedImportRow {
  line: number;
  raw: BatchProductInput;
  isValid: boolean;
  isDuplicate: boolean;
  errorMessage?: string;
}

interface QuickRow {
  id: string;
  barcode: string;
  name: string;
  category_name: string;
  unit: ProductUnit;
  cost_price: string;
  sale_price: string;
  stock_quantity: string;
  min_stock: string;
  isExisting?: boolean;
}

const UNITS: ProductUnit[] = ["UN", "LT", "GF", "FD", "CX", "PCT", "L", "ML", "KG"];

export function ProductBatchModal({ isOpen, onClose, onSuccess }: ProductBatchModalProps) {
  const { products, categories, batchAddProducts } = useTenant();

  const [activeTab, setActiveTab] = useState<"spreadsheet" | "quick_grid">("spreadsheet");

  // Planilha state
  const [duplicateMode, setDuplicateMode] = useState<BatchDuplicateMode>("IGNORE");
  const [isProcessingFile, setIsProcessingFile] = useState(false);
  const [parsedRows, setParsedRows] = useState<ParsedImportRow[]>([]);
  const [spreadsheetFeedback, setSpreadsheetFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Quick grid state
  const [gridRows, setGridRows] = useState<QuickRow[]>([
    {
      id: "row-1",
      barcode: "",
      name: "",
      category_name: categories[0]?.name || "Cervejas",
      unit: "UN",
      cost_price: "",
      sale_price: "",
      stock_quantity: "0",
      min_stock: "5",
    },
    {
      id: "row-2",
      barcode: "",
      name: "",
      category_name: categories[0]?.name || "Cervejas",
      unit: "UN",
      cost_price: "",
      sale_price: "",
      stock_quantity: "0",
      min_stock: "5",
    },
    {
      id: "row-3",
      barcode: "",
      name: "",
      category_name: categories[0]?.name || "Cervejas",
      unit: "UN",
      cost_price: "",
      sale_price: "",
      stock_quantity: "0",
      min_stock: "5",
    },
  ]);
  const [isSavingGrid, setIsSavingGrid] = useState(false);
  const [gridFeedback, setGridFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const handleModalClose = () => {
    setSpreadsheetFeedback(null);
    setGridFeedback(null);
    onClose();
  };

  // ==========================================
  // ABA 1 — DOWNLOAD DE MODELO CSV
  // ==========================================
  const handleDownloadTemplate = () => {
    const headers = [
      "Nome do Produto",
      "Codigo de Barras",
      "Codigo Interno",
      "Categoria",
      "Marca",
      "Unidade",
      "Preco Custo",
      "Preco Venda",
      "Estoque Atual",
      "Estoque Minimo",
      "Fornecedor",
    ];

    const sampleRows = [
      [
        "Cerveja Heineken Long Neck 330ml",
        "7891991010856",
        "BEB-0001",
        "Cervejas",
        "Heineken",
        "UN",
        "4.80",
        "8.50",
        "48",
        "12",
        "Distribuidora Ambev",
      ],
      [
        "Whisky Red Label 1L",
        "5000267014005",
        "BEB-0002",
        "Destilados",
        "Johnnie Walker",
        "GF",
        "68.00",
        "109.90",
        "12",
        "3",
        "Diageo Brasil",
      ],
      [
        "Energético Red Bull 250ml",
        "9002490100070",
        "BEB-0003",
        "Energéticos",
        "Red Bull",
        "UN",
        "6.50",
        "11.00",
        "36",
        "10",
        "Red Bull Distribuição",
      ],
      [
        "Gelo em Cubos 5kg",
        "",
        "BEB-0004",
        "Gelo & Carvão",
        "Gelo Cristal",
        "PCT",
        "5.00",
        "12.00",
        "20",
        "5",
        "Fábrica de Gelo",
      ],
    ];

    const csvContent =
      "\uFEFF" +
      [headers.join(";"), ...sampleRows.map((r) => r.join(";"))].join("\r\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", "modelo-produtos-adegaflow.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // ==========================================
  // ABA 1 — PARSE DO ARQUIVO CSV / TEXTO
  // ==========================================
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessingFile(true);
    setSpreadsheetFeedback(null);

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        if (!text) {
          throw new Error("Arquivo vazio ou ilegível.");
        }

        const lines = text
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l.length > 0);

        if (lines.length < 2) {
          throw new Error("A planilha deve conter pelo menos o cabeçalho e 1 linha de produto.");
        }

        // Detecta delimitador (, ; ou \t)
        const headerLine = lines[0];
        let delimiter = ";";
        if (headerLine.includes(";")) delimiter = ";";
        else if (headerLine.includes("\t")) delimiter = "\t";
        else if (headerLine.includes(",")) delimiter = ",";

        const headers = headerLine
          .split(delimiter)
          .map((h) => h.replace(/^["']|["']$/g, "").trim().toLowerCase());

        // Mapeia índices das colunas
        const findCol = (...keywords: string[]) => {
          return headers.findIndex((h) =>
            keywords.some((kw) => h.includes(kw.toLowerCase()))
          );
        };

        const colName = findCol("nome", "produto", "descri");
        const colBarcode = findCol("barras", "ean", "gtin", "code");
        const colInternal = findCol("interno", "sku", "codigo_interno");
        const colCategory = findCol("categoria", "cat", "tipo");
        const colBrand = findCol("marca", "fabricante");
        const colUnit = findCol("unidade", "un");
        const colCost = findCol("custo", "preco custo", "valor custo");
        const colSale = findCol("venda", "preco venda", "preco", "valor");
        const colStock = findCol("estoque", "quantidade", "qtd");
        const colMinStock = findCol("minimo", "min");
        const colSupplier = findCol("fornecedor", "distribuidor");

        const parsed: ParsedImportRow[] = [];

        for (let i = 1; i < lines.length; i++) {
          const rawLine = lines[i];
          if (!rawLine) continue;

          const parts = rawLine.split(delimiter).map((p) => p.replace(/^["']|["']$/g, "").trim());
          const getVal = (idx: number) => (idx !== -1 && idx < parts.length ? parts[idx] : "");

          const name = getVal(colName);
          const rawBarcode = getVal(colBarcode);
          const internalCode = getVal(colInternal);
          const categoryName = getVal(colCategory) || "Bebidas";
          const brand = getVal(colBrand) || "Geral";
          const rawUnit = getVal(colUnit).toUpperCase() as ProductUnit;
          const unit: ProductUnit = UNITS.includes(rawUnit) ? rawUnit : "UN";

          const cleanNum = (str: string) => {
            if (!str) return 0;
            // Trata formatos R$ 1.250,50 ou 10,50 ou 10.50
            const sanitized = str.replace(/[^\d.,]/g, "").replace(",", ".");
            const num = parseFloat(sanitized);
            return isNaN(num) ? 0 : num;
          };

          const costPrice = cleanNum(getVal(colCost));
          const salePrice = cleanNum(getVal(colSale));
          const stockQty = Math.floor(cleanNum(getVal(colStock)));
          const minStock = Math.floor(cleanNum(getVal(colMinStock))) || 5;
          const supplierName = getVal(colSupplier);

          // Validação da linha
          let isValid = true;
          let errorMessage = "";

          if (!name || name.length < 2) {
            isValid = false;
            errorMessage = "Nome do produto ausente ou muito curto.";
          } else if (salePrice <= 0) {
            isValid = false;
            errorMessage = "Preço de venda deve ser maior que zero.";
          } else if (costPrice < 0) {
            isValid = false;
            errorMessage = "Preço de custo não pode ser negativo.";
          }

          // Checa duplicidade
          const barcodeClean = rawBarcode.replace(/\D/g, "");
          const isDupBarcode = barcodeClean
            ? products.some((p) => p.barcode && p.barcode.trim() === barcodeClean)
            : false;
          const isDupCode = internalCode
            ? products.some((p) => p.internal_code.toUpperCase() === internalCode.toUpperCase())
            : false;
          const isDuplicate = isDupBarcode || isDupCode;

          parsed.push({
            line: i + 1,
            raw: {
              name,
              barcode: barcodeClean || undefined,
              internal_code: internalCode || undefined,
              category_name: categoryName,
              brand,
              unit,
              cost_price: costPrice,
              sale_price: salePrice,
              stock_quantity: stockQty,
              min_stock: minStock,
              supplier_name: supplierName || undefined,
            },
            isValid,
            isDuplicate,
            errorMessage: errorMessage || (isDuplicate ? "Produto já cadastrado no catálogo." : undefined),
          });
        }

        setParsedRows(parsed);
      } catch (err: unknown) {
        setSpreadsheetFeedback({
          type: "error",
          message: err instanceof Error ? err.message : "Erro ao processar o arquivo.",
        });
      } finally {
        setIsProcessingFile(false);
      }
    };

    reader.readAsText(file, "UTF-8");
  };

  // Confirmação de importação da planilha
  const handleConfirmSpreadsheetImport = () => {
    const validItems = parsedRows.filter((r) => r.isValid).map((r) => r.raw);
    if (validItems.length === 0) {
      setSpreadsheetFeedback({
        type: "error",
        message: "Nenhuma linha válida para importar.",
      });
      return;
    }

    try {
      const res = batchAddProducts(validItems, duplicateMode);
      setSpreadsheetFeedback({
        type: "success",
        message: `Importação concluída com sucesso! ${res.created_count} cadastrados, ${res.updated_count} atualizados, ${res.ignored_count} ignorados.`,
      });
      if (onSuccess) {
        onSuccess(`Importação em lote concluída: ${res.created_count} novos produtos cadastrados!`);
      }
      setTimeout(() => {
        onClose();
      }, 1500);
    } catch (err: unknown) {
      setSpreadsheetFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Falha ao importar produtos.",
      });
    }
  };

  // ==========================================
  // ABA 2 — CADASTRO RÁPIDO MANUAL (GRID EDITÁVEL)
  // ==========================================
  const addGridRow = () => {
    setGridRows((prev) => [
      ...prev,
      {
        id: `row-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        barcode: "",
        name: "",
        category_name: categories[0]?.name || "Cervejas",
        unit: "UN",
        cost_price: "",
        sale_price: "",
        stock_quantity: "0",
        min_stock: "5",
      },
    ]);
  };

  const removeGridRow = (id: string) => {
    setGridRows((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev));
  };

  const updateGridField = (id: string, field: keyof QuickRow, value: string) => {
    setGridRows((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        const updated = { ...row, [field]: value };

        // Se alterou código de barras, busca no catálogo se já existe
        if (field === "barcode" && value.trim().length >= 6) {
          const clean = value.trim();
          const existing = products.find(
            (p) => (p.barcode && p.barcode === clean) || p.internal_code.toUpperCase() === clean.toUpperCase()
          );
          if (existing) {
            updated.name = existing.name;
            updated.category_name = existing.category_name;
            updated.unit = existing.unit;
            updated.cost_price = String(existing.cost_price);
            updated.sale_price = String(existing.sale_price);
            updated.min_stock = String(existing.min_stock);
            updated.isExisting = true;
          } else {
            updated.isExisting = false;
          }
        }
        return updated;
      })
    );
  };

  // Navegação no Grid: Enter na última linha adiciona automaticamente uma nova linha
  const handleGridKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>,
    rowIdx: number,
    colField: string
  ) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (rowIdx === gridRows.length - 1) {
        addGridRow();
        setTimeout(() => {
          const nextInput = document.getElementById(`grid-input-barcode-${rowIdx + 1}`);
          nextInput?.focus();
        }, 60);
      } else {
        const nextInput = document.getElementById(`grid-input-${colField}-${rowIdx + 1}`);
        nextInput?.focus();
      }
    }
  };

  const handleSaveGridBatch = () => {
    const filledRows = gridRows.filter((r) => r.name.trim().length > 0);
    if (filledRows.length === 0) {
      setGridFeedback({
        type: "error",
        message: "Preencha o nome de pelo menos um produto para cadastrar.",
      });
      return;
    }

    const payload: BatchProductInput[] = [];
    for (const r of filledRows) {
      const saleNum = parseFloat(r.sale_price.replace(",", "."));
      if (isNaN(saleNum) || saleNum <= 0) {
        setGridFeedback({
          type: "error",
          message: `Preço de venda inválido para o produto "${r.name}".`,
        });
        return;
      }
      const costNum = parseFloat(r.cost_price.replace(",", ".")) || 0;
      const stockNum = Math.floor(parseFloat(r.stock_quantity.replace(",", "."))) || 0;
      const minNum = Math.floor(parseFloat(r.min_stock.replace(",", "."))) || 5;

      payload.push({
        name: r.name.trim(),
        barcode: r.barcode.trim() || undefined,
        category_name: r.category_name,
        unit: r.unit,
        cost_price: costNum,
        sale_price: saleNum,
        stock_quantity: stockNum,
        min_stock: minNum,
      });
    }

    setIsSavingGrid(true);
    try {
      const res = batchAddProducts(payload, duplicateMode);
      setGridFeedback({
        type: "success",
        message: `${res.created_count} produtos cadastrados e ${res.updated_count} atualizados com sucesso!`,
      });
      if (onSuccess) {
        onSuccess(`${res.created_count} produtos cadastrados em lote pelo grid rápido!`);
      }
      setTimeout(() => {
        handleModalClose();
      }, 1500);
    } catch (err: unknown) {
      setGridFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Erro ao salvar lote de produtos.",
      });
    } finally {
      setIsSavingGrid(false);
    }
  };

  // Contadores da planilha
  const totalSpreadsheetRows = parsedRows.length;
  const validSpreadsheetRows = parsedRows.filter((r) => r.isValid).length;
  const invalidSpreadsheetRows = parsedRows.filter((r) => !r.isValid).length;
  const duplicateSpreadsheetRows = parsedRows.filter((r) => r.isDuplicate).length;

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleModalClose}
      title="Cadastro de Produtos em Massa"
      description="Importe dezenas ou centenas de produtos de uma vez via planilha ou adicione rapidamente em tabela contínua."
      maxWidth="max-w-5xl"
    >
      <div className="space-y-5">
        {/* Alternador de Abas */}
        <div className="flex border-b border-zinc-800 pb-2 gap-3">
          <button
            onClick={() => setActiveTab("spreadsheet")}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              activeTab === "spreadsheet"
                ? "bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm shadow-amber-500/10"
                : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60"
            }`}
          >
            <FileSpreadsheet className="h-4 w-4 text-amber-400" />
            Planilha (CSV / Excel)
          </button>
          <button
            onClick={() => setActiveTab("quick_grid")}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              activeTab === "quick_grid"
                ? "bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm shadow-amber-500/10"
                : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60"
            }`}
          >
            <Layers className="h-4 w-4 text-amber-400" />
            Cadastro Rápido Manual (Grid)
          </button>
        </div>

        {/* ======================================================================== */}
        {/* CONTEÚDO DA ABA 1 — PLANILHA CSV / EXCEL */}
        {/* ======================================================================== */}
        {activeTab === "spreadsheet" && (
          <div className="space-y-5">
            {spreadsheetFeedback && (
              <div
                className={`p-3 rounded-lg border text-sm flex items-center justify-between ${
                  spreadsheetFeedback.type === "success"
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                    : "bg-rose-500/10 border-rose-500/30 text-rose-300"
                }`}
              >
                <span>{spreadsheetFeedback.message}</span>
                <button
                  onClick={() => setSpreadsheetFeedback(null)}
                  className="text-xs opacity-70 hover:opacity-100"
                >
                  ✕
                </button>
              </div>
            )}

            {/* Ações de Download e Upload */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Card 1: Baixar Modelo */}
              <div className="p-4 rounded-xl border border-zinc-800 bg-zinc-900/60 flex flex-col justify-between space-y-3">
                <div>
                  <div className="flex items-center gap-2 text-amber-400 font-semibold text-sm">
                    <Download className="h-4 w-4" />
                    1. Baixe o Modelo Padrão
                  </div>
                  <p className="text-xs text-zinc-400 mt-1">
                    Arquivo CSV pronto com as colunas corretas (Nome, Código de Barras, Categoria, Preço, Estoque).
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleDownloadTemplate}
                  className="border-amber-500/30 text-amber-300 hover:bg-amber-500/10 w-full"
                >
                  <Download className="h-3.5 w-3.5 mr-1.5" /> Baixar Modelo .CSV
                </Button>
              </div>

              {/* Card 2: Enviar Arquivo */}
              <div className="p-4 rounded-xl border border-zinc-800 bg-zinc-900/60 flex flex-col justify-between space-y-3">
                <div>
                  <div className="flex items-center gap-2 text-amber-400 font-semibold text-sm">
                    <UploadCloud className="h-4 w-4" />
                    2. Envie sua Planilha Preenchida
                  </div>
                  <p className="text-xs text-zinc-400 mt-1">
                    Selecione um arquivo .csv ou texto exportado do Excel para validação prévia.
                  </p>
                </div>
                <input
                  type="file"
                  accept=".csv,.txt,.xlsx,.xls"
                  ref={fileInputRef}
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <Button
                  size="sm"
                  disabled={isProcessingFile}
                  onClick={() => fileInputRef.current?.click()}
                  className="bg-amber-500 hover:bg-amber-600 text-black font-semibold w-full"
                >
                  <UploadCloud className="h-3.5 w-3.5 mr-1.5" />
                  {isProcessingFile ? "Processando..." : "Selecionar Arquivo da Adega"}
                </Button>
              </div>
            </div>

            {/* Opções de Tratamento de Duplicados */}
            <div className="p-4 rounded-xl border border-zinc-800/80 bg-black/40 space-y-2">
              <label className="text-xs font-semibold uppercase text-zinc-300 tracking-wider flex items-center gap-1.5">
                <Info className="h-3.5 w-3.5 text-amber-400" />
                Como tratar produtos duplicados (mesmo código de barras ou interno)?
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-xs">
                <label
                  className={`p-2.5 rounded-lg border cursor-pointer flex items-center gap-2 transition-all ${
                    duplicateMode === "IGNORE"
                      ? "border-amber-500/60 bg-amber-500/10 text-amber-200 font-medium"
                      : "border-zinc-800 bg-zinc-900/40 text-zinc-400 hover:border-zinc-700"
                  }`}
                >
                  <input
                    type="radio"
                    name="dup_mode"
                    value="IGNORE"
                    checked={duplicateMode === "IGNORE"}
                    onChange={() => setDuplicateMode("IGNORE")}
                    className="text-amber-500 focus:ring-amber-400"
                  />
                  <span>Ignorar duplicados</span>
                </label>

                <label
                  className={`p-2.5 rounded-lg border cursor-pointer flex items-center gap-2 transition-all ${
                    duplicateMode === "UPDATE"
                      ? "border-amber-500/60 bg-amber-500/10 text-amber-200 font-medium"
                      : "border-zinc-800 bg-zinc-900/40 text-zinc-400 hover:border-zinc-700"
                  }`}
                >
                  <input
                    type="radio"
                    name="dup_mode"
                    value="UPDATE"
                    checked={duplicateMode === "UPDATE"}
                    onChange={() => setDuplicateMode("UPDATE")}
                    className="text-amber-500 focus:ring-amber-400"
                  />
                  <span>Atualizar existentes</span>
                </label>

                <label
                  className={`p-2.5 rounded-lg border cursor-pointer flex items-center gap-2 transition-all ${
                    duplicateMode === "CREATE_NEW_CODE"
                      ? "border-amber-500/60 bg-amber-500/10 text-amber-200 font-medium"
                      : "border-zinc-800 bg-zinc-900/40 text-zinc-400 hover:border-zinc-700"
                  }`}
                >
                  <input
                    type="radio"
                    name="dup_mode"
                    value="CREATE_NEW_CODE"
                    checked={duplicateMode === "CREATE_NEW_CODE"}
                    onChange={() => setDuplicateMode("CREATE_NEW_CODE")}
                    className="text-amber-500 focus:ring-amber-400"
                  />
                  <span>Novo código interno</span>
                </label>
              </div>
            </div>

            {/* Resumo da Validação */}
            {parsedRows.length > 0 && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                  <div className="p-3 rounded-lg border border-zinc-800 bg-zinc-900/40">
                    <div className="text-xl font-bold text-white">{totalSpreadsheetRows}</div>
                    <div className="text-[11px] text-zinc-400">Total de Linhas</div>
                  </div>
                  <div className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5">
                    <div className="text-xl font-bold text-emerald-400">{validSpreadsheetRows}</div>
                    <div className="text-[11px] text-emerald-400/80">Linhas Válidas</div>
                  </div>
                  <div className="p-3 rounded-lg border border-rose-500/30 bg-rose-500/5">
                    <div className="text-xl font-bold text-rose-400">{invalidSpreadsheetRows}</div>
                    <div className="text-[11px] text-rose-400/80">Com Erros</div>
                  </div>
                  <div className="p-3 rounded-lg border border-amber-500/30 bg-amber-500/5">
                    <div className="text-xl font-bold text-amber-400">{duplicateSpreadsheetRows}</div>
                    <div className="text-[11px] text-amber-400/80">Duplicados</div>
                  </div>
                </div>

                {/* Tabela de Pré-visualização com scroll */}
                <div className="border border-zinc-800 rounded-xl overflow-hidden max-h-[300px] overflow-y-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="sticky top-0 bg-zinc-900 text-zinc-400 border-b border-zinc-800 uppercase tracking-wider text-[10px]">
                      <tr>
                        <th className="p-2.5">Linha</th>
                        <th className="p-2.5">Status</th>
                        <th className="p-2.5">Produto</th>
                        <th className="p-2.5">Cód. Barras</th>
                        <th className="p-2.5">Categoria</th>
                        <th className="p-2.5 text-right">Custo</th>
                        <th className="p-2.5 text-right">Venda</th>
                        <th className="p-2.5 text-right">Estoque</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/60 font-mono text-[11px]">
                      {parsedRows.map((r) => (
                        <tr
                          key={r.line}
                          className={`hover:bg-zinc-800/40 transition-colors ${
                            !r.isValid
                              ? "bg-rose-500/5"
                              : r.isDuplicate
                              ? "bg-amber-500/5"
                              : ""
                          }`}
                        >
                          <td className="p-2.5 text-zinc-500">#{r.line}</td>
                          <td className="p-2.5">
                            {!r.isValid ? (
                              <Badge variant="danger" className="text-[10px]">
                                Erro: {r.errorMessage}
                              </Badge>
                            ) : r.isDuplicate ? (
                              <Badge variant="warning" className="text-[10px]">
                                Duplicado
                              </Badge>
                            ) : (
                              <Badge variant="success" className="text-[10px]">
                                Pronto
                              </Badge>
                            )}
                          </td>
                          <td className="p-2.5 font-sans font-medium text-zinc-200">
                            {r.raw.name}
                          </td>
                          <td className="p-2.5 text-zinc-400">{r.raw.barcode || "—"}</td>
                          <td className="p-2.5 font-sans text-zinc-400">
                            {r.raw.category_name}
                          </td>
                          <td className="p-2.5 text-right text-zinc-400">
                            {formatCurrencyBRL(r.raw.cost_price || 0)}
                          </td>
                          <td className="p-2.5 text-right font-semibold text-amber-300">
                            {formatCurrencyBRL(r.raw.sale_price)}
                          </td>
                          <td className="p-2.5 text-right text-zinc-300 font-semibold">
                            {r.raw.stock_quantity || 0} {r.raw.unit || "UN"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Botão de Confirmação da Importação */}
                <div className="flex justify-end gap-3 pt-2">
                  <Button variant="ghost" onClick={onClose}>
                    Cancelar
                  </Button>
                  <Button
                    onClick={handleConfirmSpreadsheetImport}
                    disabled={validSpreadsheetRows === 0}
                    className="bg-amber-500 hover:bg-amber-600 text-black font-semibold"
                  >
                    <CheckCircle2 className="h-4 w-4 mr-2" />
                    Confirmar e Importar {validSpreadsheetRows} Produtos
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ======================================================================== */}
        {/* CONTEÚDO DA ABA 2 — CADASTRO RÁPIDO MANUAL (GRID EDITÁVEL) */}
        {/* ======================================================================== */}
        {activeTab === "quick_grid" && (
          <div className="space-y-4">
            {gridFeedback && (
              <div
                className={`p-3 rounded-lg border text-sm flex items-center justify-between ${
                  gridFeedback.type === "success"
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                    : "bg-rose-500/10 border-rose-500/30 text-rose-300"
                }`}
              >
                <span>{gridFeedback.message}</span>
                <button
                  onClick={() => setGridFeedback(null)}
                  className="text-xs opacity-70 hover:opacity-100"
                >
                  ✕
                </button>
              </div>
            )}

            <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/5 text-xs text-amber-300/90 flex items-center justify-between">
              <span className="flex items-center gap-2">
                <Barcode className="h-4 w-4 text-amber-400" />
                Dica: bipe com o leitor USB no campo de código de barras. Use <strong>Tab</strong>{" "}
                para navegar entre campos e <strong>Enter</strong> para criar nova linha
                automaticamente ao final!
              </span>
              <Button size="sm" variant="ghost" onClick={addGridRow} className="text-amber-400 hover:text-amber-300">
                <Plus className="h-3.5 w-3.5 mr-1" /> Nova Linha
              </Button>
            </div>

            {/* Grid Editável */}
            <div className="border border-zinc-800 rounded-xl overflow-hidden max-h-[380px] overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="sticky top-0 bg-zinc-900 text-zinc-400 border-b border-zinc-800 uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="p-2.5 w-10">#</th>
                    <th className="p-2.5 w-36">Cód. Barras (USB)</th>
                    <th className="p-2.5 min-w-[200px]">Nome do Produto *</th>
                    <th className="p-2.5 w-32">Categoria</th>
                    <th className="p-2.5 w-20">Unidade</th>
                    <th className="p-2.5 w-24">Custo (R$)</th>
                    <th className="p-2.5 w-28">Venda (R$) *</th>
                    <th className="p-2.5 w-20">Estoque</th>
                    <th className="p-2.5 w-12 text-center">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60 font-sans">
                  {gridRows.map((row, idx) => (
                    <tr
                      key={row.id}
                      className={`hover:bg-zinc-800/30 transition-colors ${
                        row.isExisting ? "bg-amber-500/5" : ""
                      }`}
                    >
                      <td className="p-2 text-zinc-500 text-center font-mono">{idx + 1}</td>
                      <td className="p-2">
                        <Input
                          id={`grid-input-barcode-${idx}`}
                          value={row.barcode}
                          onChange={(e) => updateGridField(row.id, "barcode", e.target.value)}
                          onKeyDown={(e) => handleGridKeyDown(e, idx, "barcode")}
                          placeholder="Bipe ou digite"
                          className="h-8 text-xs font-mono bg-zinc-950 border-zinc-800 focus:border-amber-500"
                        />
                      </td>
                      <td className="p-2">
                        <Input
                          id={`grid-input-name-${idx}`}
                          value={row.name}
                          onChange={(e) => updateGridField(row.id, "name", e.target.value)}
                          onKeyDown={(e) => handleGridKeyDown(e, idx, "name")}
                          placeholder="Ex: Cerveja Brahma Duplo Malte 350ml"
                          className="h-8 text-xs bg-zinc-950 border-zinc-800 focus:border-amber-500"
                        />
                      </td>
                      <td className="p-2">
                        <select
                          value={row.category_name}
                          onChange={(e) =>
                            updateGridField(row.id, "category_name", e.target.value)
                          }
                          className="h-8 w-full rounded-md border border-zinc-800 bg-zinc-950 px-2 text-xs text-zinc-200 focus:border-amber-500 focus:outline-none"
                        >
                          {categories.map((c) => (
                            <option key={c.id} value={c.name}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2">
                        <select
                          value={row.unit}
                          onChange={(e) =>
                            updateGridField(row.id, "unit", e.target.value as ProductUnit)
                          }
                          className="h-8 w-full rounded-md border border-zinc-800 bg-zinc-950 px-1 text-xs text-zinc-200 focus:border-amber-500 focus:outline-none"
                        >
                          {UNITS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2">
                        <Input
                          id={`grid-input-cost_price-${idx}`}
                          value={row.cost_price}
                          onChange={(e) => updateGridField(row.id, "cost_price", e.target.value)}
                          onKeyDown={(e) => handleGridKeyDown(e, idx, "cost_price")}
                          placeholder="0,00"
                          className="h-8 text-xs text-right font-mono bg-zinc-950 border-zinc-800 focus:border-amber-500"
                        />
                      </td>
                      <td className="p-2">
                        <Input
                          id={`grid-input-sale_price-${idx}`}
                          value={row.sale_price}
                          onChange={(e) => updateGridField(row.id, "sale_price", e.target.value)}
                          onKeyDown={(e) => handleGridKeyDown(e, idx, "sale_price")}
                          placeholder="0,00"
                          className="h-8 text-xs text-right font-mono font-semibold text-amber-300 bg-zinc-950 border-zinc-800 focus:border-amber-500"
                        />
                      </td>
                      <td className="p-2">
                        <Input
                          id={`grid-input-stock_quantity-${idx}`}
                          value={row.stock_quantity}
                          onChange={(e) =>
                            updateGridField(row.id, "stock_quantity", e.target.value)
                          }
                          onKeyDown={(e) => handleGridKeyDown(e, idx, "stock_quantity")}
                          placeholder="0"
                          className="h-8 text-xs text-right font-mono bg-zinc-950 border-zinc-800 focus:border-amber-500"
                        />
                      </td>
                      <td className="p-2 text-center">
                        <button
                          type="button"
                          onClick={() => removeGridRow(row.id)}
                          className="text-zinc-500 hover:text-rose-400 p-1 transition-colors"
                          title="Remover linha"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Ações do Grid */}
            <div className="flex items-center justify-between pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={addGridRow}
                className="border-zinc-800 text-zinc-300 hover:bg-zinc-800"
              >
                <Plus className="h-4 w-4 mr-1.5" /> Adicionar Outro Produto
              </Button>

              <div className="flex gap-3">
                <Button variant="ghost" onClick={onClose}>
                  Cancelar
                </Button>
                <Button
                  onClick={handleSaveGridBatch}
                  disabled={isSavingGrid}
                  className="bg-amber-500 hover:bg-amber-600 text-black font-semibold"
                >
                  <CheckCircle2 className="h-4 w-4 mr-2" />
                  {isSavingGrid ? "Salvando..." : "Salvar Lote de Produtos"}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
