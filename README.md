# AdegaFlow

**Commercial Management, POS (Point of Sale) & Real-Time Inventory System for Beverage Stores**

<p>
  <img src="https://img.shields.io/badge/Next.js-16.4-0F172A?style=flat-square&logo=nextdotjs&logoColor=38BDF8" alt="Next.js" />
  <img src="https://img.shields.io/badge/React-19-0F172A?style=flat-square&logo=react&logoColor=38BDF8" alt="React" />
  <img src="https://img.shields.io/badge/TypeScript-5-0F172A?style=flat-square&logo=typescript&logoColor=38BDF8" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tailwind%20CSS-v4-0F172A?style=flat-square&logo=tailwindcss&logoColor=38BDF8" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/MongoDB-7.0-0F172A?style=flat-square&logo=mongodb&logoColor=38BDF8" alt="MongoDB" />
  <img src="https://img.shields.io/badge/Electron-Desktop-0F172A?style=flat-square&logo=electron&logoColor=38BDF8" alt="Electron" />
</p>

---

## Overview

**AdegaFlow** is a full-stack commercial management and Point of Sale (POS) platform built for beverage stores, distributors, and retail counters. It combines a web interface (**Next.js App Router + TypeScript + Tailwind CSS v4**), persistent storage in **MongoDB 7.0**, continuous **USB barcode scanner** support, external POS synchronization, and native **Windows desktop packaging (Electron)** with an embedded database.

---

## Key Features

### Operational & Commercial Modules
- **Executive Dashboard (`/dashboard`)**: Real-time revenue (daily and period), sales count, average ticket, expenses, gross profit estimate, net financial result, top-selling products, and automated low-stock alerts with suggested replenishment quantities.
- **Fast POS / Checkout (`/caixa`, `/pdv`)**: Global continuous USB barcode scanning (HID keyboard mode), automatic quantity aggregation, visual/audio alerts for unregistered barcodes, discounts (`R$` or `%`) with role-based limits, split payments (Cash with change calculation, PIX, Debit, Credit, Split), and idempotency protection (`idempotency_key`) against double submission.
- **External POS Integration (`/integracao-caixa`)**: Supports 3 operating modes — built-in USB POS, Windows folder-watcher bridge (`pos-outbox/pending` for `.json`/`.csv` receipts), and REST Webhook API (`POST /api/pos-sync`) with duplicate-sale protection (`external_sale_id`) and live sync logs.
- **Inventory & Replenishment (`/produtos`, `/estoque`, `/movimentacoes`)**: Full product catalog (EAN barcode, cost/sale price, gross margin, units of measure), stock entries/exits, loss/spoilage tracking, suggested replenishment calculation, and a complete audit trail of every stock movement.
- **Financial & Cash Flow (`/financeiro`, `/despesas`, `/vendas`)**: Separation between physical cash drawer and digital payments, cash register opening/closing, withdrawals (*sangria*), cash reinforcement (*suprimento*), operational expense tracking, 80mm thermal receipt printing, and audited sale cancellations (`CANCELED`) with single-batch stock reversal.
- **Reports, Suppliers & Access Control (`/relatorios`, `/fornecedores`, `/usuarios`, `/configuracoes`)**: 11 management reports with CSV export, supplier purchasing history, role-based access (Owner/Admin, Manager, Cashier) with PBKDF2 password hashing, and audit logs.

### Operational Integrity Guarantees
- **Idempotent Sales Sync**: Prevents duplicate stock deductions or inflated revenue on repeated external POS events.
- **Single-Pass Cancellation Reversal**: Returns stock exactly once on canceled sales while preserving the original record for auditing.
- **Integer-Cents Financial Precision**: Monetary calculations use integer cents to avoid floating-point rounding drift.

---

## Screenshots & Demo

> Add application screenshots to `docs/screenshots/` and reference them below to showcase the interface:
> - `docs/screenshots/dashboard.png` — Executive Dashboard & Replenishment Alerts
> - `docs/screenshots/pos.png` — Fast POS / USB Barcode Checkout
> - `docs/screenshots/inventory.png` — Inventory Control & Audit Movements

---

## Project Structure

```text
adegaflow/
├── app/
│   ├── (auth)/             # Login and registration routes
│   ├── (dashboard)/        # 14 operational modules (dashboard, caixa, estoque, financeiro, etc.)
│   └── api/                # Auth, health, atomic operations, POS sync, and tenant sync endpoints
├── components/             # Layout (header, sidebar), tenant provider, and UI components
├── docs/                   # Desktop, production, and remote-access guides
├── electron/               # Windows desktop main process and packaging config
├── lib/                    # Formatting, financial precision, and replenishment utilities
├── pos-outbox/             # Pending, processed, and error folders for external POS files
├── scripts/                # Windows POS bridge agent, desktop build scripts, and E2E test suites
├── services/               # MongoDB client, indexes, and tenant store
├── docker-compose.yml      # Containerized setup
└── package.json
```

---

## Installation & Execution

### Prerequisites
- **Node.js** 20+
- **MongoDB** 7.0 (local instance or via `docker-compose.yml`)

### 1. Clone and Install Dependencies
```bash
git clone https://github.com/brufatto53/adegaflow.git
cd adegaflow
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env.local` and configure your environment:
```env
NEXT_PUBLIC_APP_URL=http://localhost:3000
MONGODB_URI=mongodb://127.0.0.1:27017/adegaflow
MONGODB_DB_NAME=adegaflow
POS_INTEGRATION_SECRET=adegaflow-pos-key-2026
POS_OUTBOX_DIR=pos-outbox
```

### 3. Run in Development Mode
```bash
npm run dev
```
Access the application at `http://localhost:3000`.

### 4. Windows Quick Start & Desktop Build
- **One-click local startup (MongoDB + Web):**
  ```cmd
  iniciar-adegaflow.bat
  ```
- **Start the Windows POS Bridge Agent (folder watcher):**
  ```bash
  npm run pos-agent
  ```
- **Build Windows Installer (NSIS) & Portable executable:**
  ```bash
  npm run desktop:build
  ```
  Detailed multi-terminal and USB portable instructions are available in [`docs/DESKTOP-PENDRIVE.md`](docs/DESKTOP-PENDRIVE.md).

---

## Testing

Run the end-to-end test suites against a running instance:
```bash
npm run test:e2e
npm run test:improvements
npm run test:mobile
```

---

## Author

Developed by **[Yuri Vargas](https://github.com/brufatto53)**.
