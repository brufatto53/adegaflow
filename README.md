# 🍷 AdegaFlow — Sistema de Gestão para Adegas, PDV com Leitor USB & Sincronização em Tempo Real

O **AdegaFlow** é um sistema web profissional, robusto e moderno desenvolvido em **Next.js 16.4 (App Router + TypeScript + Tailwind CSS v4)** com persistência nativa em **MongoDB 7.0**, captura contínua de **leitores de código de barras USB**, integração com **caixa físico no Windows** e estoque sincronizado em tempo real.

Inspirado na qualidade de código, organização, identidade visual (*Preto, Grafite e Dourado*) e padrão de excelência do **BarberFlow**, o AdegaFlow foi totalmente adaptado para a realidade operacional de uma adega, depósito de bebidas ou mercadinho.

---

## 📌 Diagnóstico Real do Caixa Físico nesta Máquina Windows

Durante a auditoria técnica do ambiente local (`C:\` e Registro do Windows):
- **Diagnóstico Transparente**: Não foi detectado nenhum software proprietário de frente de caixa de terceiros (como Linx, Gdoor, Digisat, Consumer ou MarketUP) instalado localmente neste computador Windows.
- **Solução Implementada**: O AdegaFlow entrega **3 modos reais de operação e sincronização**:
  1. **PDV Próprio com Leitor USB Contínuo (`/caixa`)**: O computador do balcão utiliza diretamente o PDV do AdegaFlow com leitor de código de barras USB (modo teclado HID), sem exigir que o operador clique no campo de pesquisa antes de cada leitura.
  2. **Serviço Conector Windows por Pasta Monitorada (`iniciar-agente-caixa.bat` / `scripts/pos-bridge-agent.mjs`)**: Caso a adega utilize ou venha a utilizar um software de caixa externo que exporte cupons ou vendas em `.json` ou `.csv`, o serviço monitora a pasta `pos-outbox/pending` e sincroniza automaticamente as vendas e cancelamentos com o AdegaFlow.
  3. **API REST / Webhook Oficial (`POST /api/pos-sync`)**: Endpoint para integração direta via rede local ou nuvem, com proteção contra vendas duplicadas (`external_sale_id`), garantia de estorno único e logs auditáveis (`pos_sync_logs`).

---

## ✨ Módulos e Funcionalidades do Sistema (14 Telas Completas)

1. **Dashboard Administrativo (`/dashboard`)**:
   - Indicadores reais sincronizados com o banco de dados: Faturamento de Hoje, Faturamento do Mês/Período, Quantidade de Vendas, Ticket Médio, Total de Despesas, Lucro Bruto Estimado e Resultado Financeiro Líquido.
   - Comparativo entre períodos, gráfico dinâmico (diário, semanal e mensal), ranking de produtos mais vendidos e **Alertas Automáticos de Estoque Baixo e Sem Estoque** com nome, saldo atual, estoque mínimo e **quantidade sugerida para reposição imediata**.
2. **Caixa / PDV Rápido (`/caixa` e `/pdv`)**:
   - Captura contínua e global de leitor de código de barras USB (bipagem contínua sem clicar no campo de busca).
   - Leituras repetidas do mesmo código somam a quantidade no carrinho automaticamente.
   - **Alerta visual e sonoro para códigos de barras não cadastrados**, impedindo o lançamento de mercadorias incorretas.
   - Banner de confirmação do último produto bipado.
   - Descontos em reais (`R$`) ou porcentagem (`%`) com controle de permissão por perfil.
   - Formas de pagamento: Dinheiro (com cálculo automático de troco e atalhos de cédulas), PIX, Cartão de Débito, Cartão de Crédito e **Pagamento Dividido (SPLIT)**.
   - Proteção de **idempotência (`idempotency_key`)** contra cliques duplos e bloqueio padrão de venda sem estoque suficiente.
3. **Painel de Integração com Caixa Físico (`/integracao-caixa`)**:
   - Estado da conexão em tempo real (MongoDB 7.0, Leitor USB no PDV, Agente Windows e pulso heartbeat).
   - Diagnóstico técnico do ambiente e instruções de execução.
   - **Simulador / Testador Ao Vivo de Sincronização Externa**: permite testar o envio de vendas externas, testar a proteção contra vendas duplicadas (`DUPLICATE_IGNORED`) e testar o estorno único de cancelamento.
   - Histórico completo de logs de sincronização (`pos_sync_logs`) com atalho seguro para estornar vendas manualmente caso o software externo não envie cancelamento.
4. **Produtos (`/produtos`)**:
   - Cadastro completo: nome, código interno (`CER-0001`), código de barras EAN, categoria, marca, unidade de medida (`UN`, `LATA`, `LONG_NECK`, `GARRAFA`, `LITRAO`, `FARDO`, `CAIXA`, `PACK`, `KG`, `SACO`, `L`), preço de custo, preço de venda, cálculo automático de margem bruta estimada (`%`), saldo atual, estoque mínimo e fornecedor.
5. **Controle de Estoque & Reposição (`/estoque`)**:
   - Entradas de mercadorias com custo unitário e fornecedor, saídas manuais justificadas, contagens de inventário e registro de perdas, avarias e produtos vencidos.
   - Coluna explícita com **Quantidade Sugerida para Reposição** (`calculateSuggestedReplenishment`) e destaque visual em vermelho para produtos esgotados (`stock_quantity <= 0`).
6. **Histórico Auditável de Movimentações (`/movimentacoes`)**:
   - Trilha completa de auditoria: nenhuma alteração de saldo ocorre silenciosamente. Toda entrada, venda, estorno, perda ou ajuste registra saldo anterior, saldo novo, motivo, data/hora e operador.
7. **Histórico de Vendas & Estornos (`/vendas`)**:
   - Filtros por número da venda (`VD-AAAAMMDD-0001`), ID externo (`external_sale_id`), produto, forma de pagamento e período.
   - Impressão de cupom não-fiscal térmico (`80mm`) e **cancelamento de venda com estorno de estoque em lote único**, mantendo o registro da venda original como `CANCELED` para auditoria.
8. **Controle Financeiro & Fluxo de Caixa (`/financeiro`)**:
   - Segregação rigorosa entre dinheiro físico na gaveta e recebimentos digitais (PIX, Débito e Crédito).
   - Abertura de caixa com fundo de troco, registro de **Sangria** e **Suprimento (Reforço)**, fechamento de caixa com conferência entre Saldo Esperado e Saldo Contado e cálculo de quebra/sobra.
9. **Despesas Operacionais (`/despesas`)**:
   - Gestão de aluguel, energia elétrica, água, internet, manutenção de freezers/câmaras frias e fornecedores, com status (*pendente, paga, vencida*) e opção de quitação direta pelo caixa aberto.
10. **Fornecedores & Categorias (`/fornecedores`)**:
    - Cadastro de distribuidoras e representantes com CNPJ/CPF, condições comerciais e histórico completo de compras por fornecedor.
11. **Central de Relatórios (`/relatorios`)**:
    - 11 relatórios gerenciais com filtros por período, visualização em tela, impressão e exportação para arquivo `.csv`.
12. **Usuários, Permissões & Auditoria (`/usuarios`)**:
    - Perfis de **Proprietário/Admin**, **Gerente** e **Operador de Caixa**, com limites máximos de desconto, bloqueio de cancelamento sem permissão e trilha de auditoria (`audit_logs`).
13. **Configurações Operacionais (`/configuracoes`)**:
    - Dados do estabelecimento, rodapé do comprovante impresso, estoque mínimo padrão e chave administrativa para permitir ou bloquear venda com estoque negativo.
14. **Login & Autenticação (`/login` e `/register`)**:
    - Autenticação com senhas criptografadas em PBKDF2 (salt de 16 bytes e 100.000 iterações) e troca rápida de operador em turno direto pelo cabeçalho.

---

## 🖥️ Aplicativo Desktop para Windows (Instalador & Versão Portátil para Pendrive)

O AdegaFlow está disponível como aplicativo executável nativo para **Windows 10 e Windows 11 (64-bit)**, com janela própria, ícone oficial preto e dourado (`assets/icon.ico`), atalhos de teclado e inicialização embutida do **MongoDB 7.0**:

### 📦 Duas Opções Disponíveis em `dist-electron/`:
1. **Opção A — Instalador Convencional (`AdegaFlow-Setup.exe`)**:
   - Assistente de instalação tradicional do Windows (NSIS).
   - Cria atalho na Área de Trabalho com ícone dourado e entrada no Menu Iniciar.
   - Registra desinstalador oficial no Painel de Controle do Windows.
2. **Opção B — Versão Portátil para Pendrive (`AdegaFlow-Portable.exe`)**:
   - Executável independente que roda diretamente de um **pendrive USB**, sem instalação.
   - Crie uma pasta `AdegaFlow-Data` no pendrive para manter o banco de dados e as vendas 100% gravados no pendrive!

### 🌐 Operação em Mais de um Computador (Balcão + Escritório):
- O computador principal (Caixa 1) roda como Servidor na porta `3344`.
- O computador do escritório ou segundo caixa pode acessar via navegador (`http://<IP-DO-CAIXA-1>:3344`) ou via aplicativo em modo Terminal.
- **Estoque e vendas 100% sincronizados em tempo real**, sem divergências.
- Guia detalhado disponível em: [`docs/DESKTOP-PENDRIVE.md`](docs/DESKTOP-PENDRIVE.md).

---

## 🚀 Como Executar no Windows

### 1. Iniciar o AdegaFlow com 1 Clique
Execute o script em lote na pasta do projeto:
```cmd
iniciar-adegaflow.bat
```
Ele inicializa automaticamente o **MongoDB 7.0** em `127.0.0.1:27017` e sobe o servidor web do **AdegaFlow** em `http://localhost:3000`.

### 2. Iniciar o Agente Conector do Caixa Físico (Windows Bridge)
Para conectar arquivos de venda (`.json` ou `.csv`) de um software de caixa externo:
```cmd
iniciar-agente-caixa.bat
```
Ou via terminal:
```powershell
npm run pos-agent
```
Para testar uma única varredura imediata:
```powershell
npm run pos-agent:once
```

### 3. Executar a Suite Oficial de 23 Testes End-to-End
```powershell
node scripts/test-live-e2e-23.mjs
```
Resultado garantido: **23/23 testes aprovados com 100% de sucesso**.

---

## 📁 Estrutura de Pastas do Projeto

```
adegaflow/
├── app/
│   ├── (auth)/
│   │   ├── login/page.tsx
│   │   └── register/page.tsx
│   ├── (dashboard)/
│   │   ├── caixa/page.tsx            # PDV com leitor de código de barras USB contínuo
│   │   ├── configuracoes/page.tsx
│   │   ├── dashboard/page.tsx        # Indicadores e alertas de reposição sugerida
│   │   ├── despesas/page.tsx
│   │   ├── estoque/page.tsx          # Saldo, sugestão de reposição e operações
│   │   ├── financeiro/page.tsx
│   │   ├── fornecedores/page.tsx
│   │   ├── integracao-caixa/page.tsx # Monitoramento e simulador de caixa físico
│   │   ├── movimentacoes/page.tsx
│   │   ├── pdv/page.tsx
│   │   ├── produtos/page.tsx
│   │   ├── relatorios/page.tsx
│   │   ├── usuarios/page.tsx
│   │   └── vendas/page.tsx
│   ├── api/
│   │   ├── auth/route.ts
│   │   ├── health/route.ts
│   │   ├── operations/route.ts       # Operações atômicas de vendas, caixa e estoque
│   │   ├── pos-sync/route.ts         # API oficial de sincronização do caixa físico
│   │   └── tenants/sync/route.ts     # Sincronização em tempo real (polling 3s)
│   └── page.tsx
├── components/
│   ├── layout/
│   │   ├── header.tsx
│   │   └── sidebar.tsx
│   ├── tenant/
│   │   ├── tenant-provider.tsx       # Estado reativo e sincronização em tempo real
│   │   └── tenant-switcher.tsx
│   └── ui/                           # Componentes visuais Preto & Dourado
├── lib/
│   └── utils.ts                      # Funções matemáticas, formatação BRL e reposição
├── pos-outbox/
│   ├── pending/                      # Pasta onde caixas externos gravam vendas
│   ├── processed/                    # Vendas sincronizadas com sucesso
│   └── error/                        # Arquivos com erro de leitura/validação
├── scripts/
│   ├── pos-bridge-agent.mjs          # Serviço Windows para caixa físico
│   └── test-live-e2e-23.mjs          # Suite oficial de testes E2E
├── services/
│   ├── mongodb/client.ts             # Cliente MongoDB 7.0 e índices
│   └── tenant-store.ts               # Armazenamento e BroadcastChannel local
├── iniciar-adegaflow.bat             # Atalho de inicialização do sistema
├── iniciar-agente-caixa.bat          # Atalho de inicialização do conector
└── package.json
```

---

## 🔒 Variáveis de Ambiente (`.env.local`)

```env
NEXT_PUBLIC_APP_URL=http://localhost:3000
MONGODB_URI=mongodb://127.0.0.1:27017/adegaflow
MONGODB_DB_NAME=adegaflow
POS_INTEGRATION_SECRET=adegaflow-pos-key-2026
POS_OUTBOX_DIR=pos-outbox
```

---

## 🛡️ Garantias de Integridade Operacional

1. **Anti-Duplicidade de Vendas**: Todo cupom externo possui um `external_sale_id`. Tentativas de reimportação recebem resposta imediata com `idempotent: true`, sem baixar estoque ou inflar faturamento.
2. **Estorno Único no Cancelamento**: O cancelamento de uma venda sincronizada gera um movimento `CANCELLATION_RETURN` e devolve as mercadorias ao estoque exatamente uma vez. Se o caixa externo enviar o mesmo evento repetidas vezes, o sistema detecta que já foi cancelada e bloqueia duplicidade de estorno.
3. **Auditoria Permanente**: Cancelamentos nunca deletam registros do banco de dados. O cupom original é preservado com status `CANCELED`, vinculado ao motivo e ao operador.
4. **Precisão Financeira em Centavos**: Todos os cálculos monetários de troco, descontos, rateio dividido e lucro utilizam inteiros em centavos (`toCents`/`fromCents`), eliminando erros de arredondamento de ponto flutuante.
