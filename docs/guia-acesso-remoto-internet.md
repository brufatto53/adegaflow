# 📱 Guia de Acesso Remoto pela Internet e Vinculação por QR Code — AdegaFlow

Este guia detalha o funcionamento, a arquitetura de segurança e os procedimentos passo a passo para conectar o celular do proprietário ao **AdegaFlow**, permitindo consultar o estoque e o financeiro em tempo real de qualquer lugar do mundo (redes 4G, 5G ou Wi-Fi externo).

---

## 1. Visão Geral da Arquitetura

O sistema de acesso remoto do AdegaFlow foi construído no modelo **Mobile-First / PWA**, com autenticação efêmera por QR Code:

- **Não depende da rede local**: O proprietário não precisa estar conectado ao mesmo Wi-Fi do computador do caixa.
- **Emparelhamento Seguro de Uso Único (Single-Use)**: O QR Code exibe um token temporário de 24 bytes criptográficos que expira rigorosamente em **5 minutos**. Nenhuma senha, chave privada ou credencial permanente é transmitida no QR Code.
- **Sessões Revogáveis de 30 Dias**: Ao confirmar o emparelhamento, o servidor gera uma sessão de dispositivo autorizada (`DeviceSession`). O proprietário pode listar todos os aparelhos conectados e revogar qualquer um com 1 clique a qualquer momento.
- **Leitor de Código de Barras pela Câmera**: No celular, o proprietário pode usar a câmera do smartphone para bipar códigos de barras e consultar na hora o estoque e preço de qualquer mercadoria.

---

## 2. Passo a Passo: Conectando o Celular pelo Computador

### Passo 1: Abrir o Modal no Caixa
1. No computador onde o AdegaFlow está em execução (via navegador ou aplicativo Windows instalado), localize a barra superior (Header).
2. Clique no botão dourado **"Conectar Celular"** (ícone de smartphone).

### Passo 2: Escanear o QR Code
1. Na tela do computador, será exibido o QR Code de segurança com um cronômetro regressivo de 5 minutos.
2. Abra a câmera do seu celular (iPhone ou Android) e aponte para o QR Code.
3. Toque no link de notificação que aparece na tela do celular (`https://.../mobile/connect?token=...`).

### Passo 3: Confirmar a Conexão
1. A página do AdegaFlow abrirá no navegador do celular exibindo o nome da sua adega e o status do token de segurança.
2. Dê um nome ao seu aparelho (ex: *iPhone 15 do Dono*) e clique em **"Confirmar e Conectar Celular"**.
3. O token de uso único é consumido atômico no banco de dados e a sessão segura é gravada no seu smartphone.
4. O painel do AdegaFlow abre imediatamente exibindo:
   - **Início (Dashboard)**: Vendas de hoje, ticket médio, lucro bruto estimado, recebimentos em dinheiro/PIX/cartão e status do caixa físico.
   - **Estoque**: Catálogo completo com busca em tempo real, filtros de categorias, alertas de estoque baixo/esgotado e leitor de código de barras pela câmera.
   - **Financeiro**: Relatório de vendas e despesas por período (Hoje, Ontem, 7 Dias, 30 Dias, Mês) e lista de itens vendidos.
   - **Aparelhos**: Gerenciamento de todos os smartphones autorizados com opção de revogar acesso em 1 clique.

---

## 3. Como Disponibilizar o Sistema na Internet

Para que o celular consiga acessar o AdegaFlow via 4G/5G quando você estiver fora da loja, o sistema precisa ter uma **URL pública HTTPS**. O AdegaFlow oferece 3 opções simples:

### Opção A — Cloudflare Tunnel (100% Gratuito, Sem Abrir Portas no Roteador) ⭐ Recomendada

Se o AdegaFlow roda no computador físico da sua loja, o **Cloudflare Tunnel** é a opção mais segura e rápida:
- **Zero configuração de rede**: Não exige abrir portas no modem, não precisa de redirecionamento NAT (port forward) e não expõe seu IP residencial/comercial.
- **Certificado SSL Automático**: O tráfego é 100% criptografado com HTTPS oficial.
- **Sem custos**.

#### Como Iniciar:
1. No terminal do computador da adega, execute:
   ```bash
   npm run tunnel
   ```
   *(ou `node scripts/start-remote-tunnel.mjs`)*
2. O script gerará uma URL pública segura, por exemplo:
   ```text
   https://adegaflow-xxx.trycloudflare.com
   ```
3. No arquivo `.env.local` do projeto, adicione:
   ```env
   APP_PUBLIC_URL=https://adegaflow-xxx.trycloudflare.com
   ```
   *Ou cole essa URL diretamente na aba **"Configurar URL Pública"** dentro do modal "Conectar Celular" no AdegaFlow.*
4. A partir desse momento, todos os QR Codes gerados no computador apontarão automaticamente para este endereço público na internet!

---

### Opção B — Hospedagem Completa em Nuvem (Vercel + MongoDB Atlas)

Se você prefere que o sistema fique online 24 horas por dia, 7 dias por semana, mesmo quando os computadores da loja estiverem desligados:

1. **Banco de Dados MongoDB Atlas (Nuvem Gratuita)**:
   - Crie uma conta gratuita em [mongodb.com/atlas](https://www.mongodb.com/atlas).
   - Obtenha sua connection string `MONGODB_URI` (ex: `mongodb+srv://admin:senha@cluster0.mongodb.net/adegaflow`).
2. **Deploy na Vercel**:
   - Conecte o repositório no [vercel.com](https://vercel.com).
   - Configure as variáveis de ambiente:
     - `MONGODB_URI`: Sua string do MongoDB Atlas.
     - `NEXT_PUBLIC_APP_URL`: O domínio fornecido pela Vercel (ex: `https://adegaflow.vercel.app` ou seu domínio próprio `https://adega.com.br`).
3. O sistema já estará nativamente com HTTPS e acessível de qualquer lugar do mundo pelo celular ou computador.

---

### Opção C — Servidor VPS Próprio (Ubuntu com Docker / PM2 e Nginx)

Se a sua empresa utiliza servidor próprio ou VPS na nuvem (DigitalOcean, AWS, Hetzner):
1. Instale o Node.js 20+ e MongoDB 7.0 no servidor.
2. Inicie o AdegaFlow usando PM2:
   ```bash
   pm2 start "npm start" --name "adegaflow"
   ```
3. Configure o Nginx como Proxy Reverso com Certbot LetsEncrypt para gerar certificado SSL HTTPS gratuito.
4. Defina `APP_PUBLIC_URL=https://seu-dominio.com.br` no `.env.local`.

---

## 4. Instalando como Aplicativo no Celular (PWA)

O AdegaFlow possui suporte nativo a **PWA (Progressive Web App)**:

- **No iPhone (iOS / Safari)**:
  1. Abra a URL do AdegaFlow no Safari.
  2. Toque no botão de compartilhamento (ícone com quadrado e seta para cima).
  3. Role para baixo e selecione **"Adicionar à Tela de Início"**.
  4. O ícone oficial preto e dourado do AdegaFlow aparecerá junto com seus outros aplicativos, abrindo em tela cheia sem barra de endereços.

- **No Android (Chrome / Samsung Internet)**:
  1. Ao abrir o painel no celular, toque no banner dourado **"Instalar AdegaFlow no Celular"** que surge no topo da tela.
  2. Ou toque nos 3 pontinhos do menu do Chrome e selecione **"Instalar aplicativo"** ou **"Adicionar à tela inicial"**.

---

## 5. Medidas de Segurança Implementadas

| Recurso de Segurança | Como Funciona no AdegaFlow |
| :--- | :--- |
| **Token Criptográfico Efêmero** | Gera 24 bytes aleatórios via `crypto.randomBytes()`, com expiração rigorosa em 300 segundos (5 minutos). |
| **Consumo Atômico de Uso Único** | Utiliza `findOneAndUpdate` no MongoDB com trava condicional `{ used: false, expires_at: { $gt: now } }`. Uma vez lido e ativado, o QR Code é invalidado imediatamente. |
| **Zero Credenciais no QR Code** | O QR Code não contém senhas, hashes, chaves de API nem tokens de longa duração. Se alguém fotografar o QR Code após o uso, receberá erro de código inválido/já utilizado. |
| **Sessão com Revogação Instantânea** | Toda requisição móvel valida a coleção `device_sessions`. Se o administrador clicar em "Revogar", o celular perde o acesso no mesmo segundo. |
| **Trilha de Auditoria Imutável** | Toda conexão ou revogação de celular é gravada na coleção `audit_logs` com IP do aparelho, User-Agent, data e horário. |
| **Proteção Contra Quedas de Conexão** | Se a conexão 4G oscilar ou o servidor reiniciar, o aplicativo móvel exibe um alerta âmbar *"Dados podem estar desatualizados"* e disponibiliza botão de reconexão instantânea. |
