#!/usr/bin/env node
/**
 * scripts/start-remote-tunnel.mjs
 * 
 * Utilitário para iniciar um túnel HTTPS seguro (Cloudflare Tunnel) para o AdegaFlow.
 * Permite que o proprietário acesse o sistema pelo celular em redes 4G/5G sem precisar
 * abrir portas no roteador ou configurar IP fixo.
 */

import { spawn } from "node:child_process";
import http from "node:http";

const PORT = process.env.PORT || 3000;
const LOCAL_URL = `http://localhost:${PORT}`;

console.log("\x1b[33m%s\x1b[0m", "==================================================================");
console.log("\x1b[1m\x1b[33m%s\x1b[0m", "   ADEGAFLOW — INICIALIZADOR DE TÚNEL REMOTO SEGURO (4G/5G)");
console.log("\x1b[33m%s\x1b[0m", "==================================================================");

// 1. Verifica se o servidor local está rodando
function checkLocalServer() {
  return new Promise((resolve) => {
    const req = http.get(LOCAL_URL, (res) => {
      resolve(true);
    });
    req.on("error", () => resolve(false));
    req.setTimeout(2000, () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function main() {
  console.log(`\n🔍 Verificando servidor local em ${LOCAL_URL}...`);
  const isRunning = await checkLocalServer();

  if (!isRunning) {
    console.log("\x1b[31m%s\x1b[0m", `⚠️  Aviso: O servidor local do AdegaFlow não parece estar respondendo em ${LOCAL_URL}.`);
    console.log("   Certifique-se de iniciar o servidor com 'npm run dev' ou 'npm run start' em outro terminal.\n");
  } else {
    console.log("\x1b[32m%s\x1b[0m", "✅ Servidor local do AdegaFlow respondendo normalmente!");
  }

  console.log("\n🚀 Iniciando Cloudflare Tunnel seguro via npx untun (sem abrir portas no modem)...");
  console.log("   Aguardando atribuição de domínio público HTTPS...\n");

  // Usa npx untun para criar o túnel Cloudflare sem exigir instalação prévia de binários
  const child = spawn("npx", ["--yes", "untun", "tunnel", "--port", String(PORT)], {
    shell: true,
    stdio: ["pipe", "pipe", "pipe"],
  });

  let tunnelUrlFound = false;

  child.stdout.on("data", (data) => {
    const text = data.toString();
    process.stdout.write(text);

    // Captura URLs https://*.trycloudflare.com ou similares
    const urlMatch = text.match(/https:\/\/[a-zA-Z0-9-]+\.(?:trycloudflare\.com|loca\.lt|ngrok-free\.app)/i);
    if (urlMatch && !tunnelUrlFound) {
      tunnelUrlFound = true;
      const publicUrl = urlMatch[0];
      printSuccessBanner(publicUrl);
    }
  });

  child.stderr.on("data", (data) => {
    const text = data.toString();
    process.stderr.write(text);

    const urlMatch = text.match(/https:\/\/[a-zA-Z0-9-]+\.(?:trycloudflare\.com|loca\.lt|ngrok-free\.app)/i);
    if (urlMatch && !tunnelUrlFound) {
      tunnelUrlFound = true;
      const publicUrl = urlMatch[0];
      printSuccessBanner(publicUrl);
    }
  });

  child.on("close", (code) => {
    console.log(`\n🛑 Túnel encerrado com código ${code}.`);
  });

  process.on("SIGINT", () => {
    console.log("\n🛑 Encerrando túnel...");
    child.kill("SIGINT");
    process.exit(0);
  });
}

function printSuccessBanner(publicUrl) {
  console.log("\n\x1b[32m%s\x1b[0m", "==================================================================");
  console.log("\x1b[1m\x1b[32m%s\x1b[0m", "🎉 TÚNEL PÚBLICO HTTPS ATIVO COM SUCESSO!");
  console.log("\x1b[32m%s\x1b[0m", "==================================================================");
  console.log(`\n📌 URL Pública de Acesso Global: \x1b[1m\x1b[36m${publicUrl}\x1b[0m`);
  console.log(`📱 Acesso Móvel:                  \x1b[1m\x1b[33m${publicUrl}/mobile\x1b[0m\n`);
  console.log("⚙️  COMO CONFIGURAR NO ADEGAFLOW:");
  console.log(`1. Adicione a variável no seu arquivo .env.local:`);
  console.log(`   \x1b[33mAPP_PUBLIC_URL=${publicUrl}\x1b[0m`);
  console.log(`2. Ou abra o AdegaFlow no computador, clique em "Conectar Celular",`);
  console.log(`   vá na aba "Configurar URL Pública" e cole a URL acima.`);
  console.log(`3. O QR Code gerado no computador apontará diretamente para esta URL pública segura!`);
  console.log("\x1b[32m%s\x1b[0m\n", "==================================================================");
}

main().catch((err) => {
  console.error("Erro ao iniciar túnel:", err);
});
