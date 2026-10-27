# Guia de Implantação e Operação Contínua no Caixa — AdegaFlow

Este documento descreve os passos para operar o **AdegaFlow** no ambiente de produção com **MongoDB 7.0**, leitor de código de barras USB e o conector do caixa físico no Windows.

---

## 1. Requisitos de Infraestrutura
- **Sistema Operacional**: Windows 10/11 ou Windows Server (compatível também com Linux/Docker)
- **Node.js**: v20 LTS ou v22 LTS instalado
- **Banco de Dados**: MongoDB 7.0+ (`mongodb://127.0.0.1:27017/adegaflow`)
- **Hardware de Balcão**: Qualquer leitor de código de barras USB configurado no modo Teclado (HID Keyboard Wedge padrão de fábrica)
- **Porta HTTP**: `3000` (ou customizada via `-p <porta>`)

---

## 2. Inicialização Rápida no Windows (Sem Instalação Complexa)

### 2.1. Iniciar o Sistema Completo
Dê duplo clique no atalho:
```cmd
iniciar-adegaflow.bat
```
O script verifica o MongoDB local, inicia o serviço do banco de dados na porta `27017` caso não esteja rodando e inicializa a aplicação Next.js compilada em `http://localhost:3000`.

### 2.2. Iniciar o Agente Conector do Caixa Físico
Se você utiliza um software de caixa externo que grava vendas em arquivos `.json` ou `.csv` na pasta `pos-outbox/pending`, execute:
```cmd
iniciar-agente-caixa.bat
```
Ele monitora a pasta continuamente a cada 2 segundos, processa cada venda pelo código de barras, baixa o estoque no MongoDB e move os arquivos para `pos-outbox/processed`.

---

## 3. Integração com Softwares de Caixa de Terceiros

### Opção A: Integração por Pasta Monitorada (Arquivos JSON ou CSV)
Coloque arquivos na pasta:
```
C:\Users\Computador\.gemini\antigravity\scratch\adegaflow\pos-outbox\pending
```
Exemplo de arquivo JSON de venda (`venda-001.json`):
```json
{
  "action": "sync_sale",
  "external_sale_id": "CUPOM-10294",
  "payment_method": "PIX",
  "items": [
    {
      "barcode": "7896045506040",
      "quantity": 2
    }
  ]
}
```

Exemplo de arquivo CSV de venda (`venda-002.csv`):
```csv
barcode,quantity,unit_price,external_sale_id,payment_method
7896045506040,1,16.00,CUPOM-10295,CASH
```

### Opção B: Integração Direta via API REST / Webhook
Envie requisições HTTP POST para:
```
http://localhost:3000/api/pos-sync
```
Com o cabeçalho de autenticação:
```http
x-pos-integration-key: adegaflow-pos-key-2026
Content-Type: application/json
```

Payload para registrar venda:
```json
{
  "action": "sync_sale",
  "external_sale_id": "CUPOM-10296",
  "payment_method": "DEBIT_CARD",
  "items": [
    { "barcode": "7896045506040", "quantity": 1 }
  ]
}
```

Payload para registrar cancelamento e estornar estoque:
```json
{
  "action": "sync_cancellation",
  "external_sale_id": "CUPOM-10296",
  "reason": "Cancelamento solicitado no caixa físico"
}
```

---

## 4. Garantia de Idempotência e Estorno Único

- **Vendas Repetidas**: Se a mesma venda for enviada mais de uma vez com o mesmo `external_sale_id`, a API responde com status 200 e `idempotent: true`. O estoque **não** é baixado novamente e um log de `DUPLICATE_IGNORED` é registrado.
- **Cancelamentos Repetidos**: Se o evento de cancelamento for enviado mais de uma vez, a API responde com `idempotent: true` e as unidades **não** são devolvidas em dobro ao estoque.

---

## 5. Monitoramento de Saúde da Aplicação
O endpoint `/api/health` retorna o status da aplicação, do banco MongoDB 7.0 e da integração:
```bash
curl http://localhost:3000/api/health
```
Resposta esperada:
```json
{
  "status": "ok",
  "database": {
    "connected": true,
    "collections": 9,
    "indexes": 26
  },
  "posIntegration": {
    "mode": "USB_DIRECT_PDV",
    "status": "ready"
  }
}
```

---

## 6. Execução em Produção via PM2 ou Docker

### Com PM2:
```bash
npm run build
pm2 start ecosystem.config.cjs
pm2 save
```

### Com Docker Compose:
```bash
docker compose up -d --build
```
O container conecta-se automaticamente ao MongoDB 7.0 com volumes persistentes.
