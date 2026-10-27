import fs from "node:fs";
import path from "node:path";

function copyDirRecursive(src, dest) {
  if (!fs.existsSync(src)) return;
  if (!fs.existsSync(dest)) {
    fs.mkdirSync(dest, { recursive: true });
  }

  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);

    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

async function prepareDesktop() {
  console.log("📦 Preparando arquivos do Next.js standalone para o executável Desktop...");

  const standaloneDir = path.resolve(process.cwd(), ".next", "standalone");
  if (!fs.existsSync(standaloneDir)) {
    throw new Error(
      "Pasta .next/standalone não encontrada. Execute 'npm run build' primeiro."
    );
  }

  // 1. Copia pasta public para standalone/public
  const publicSrc = path.resolve(process.cwd(), "public");
  const publicDest = path.join(standaloneDir, "public");
  if (fs.existsSync(publicSrc)) {
    console.log("  -> Copiando public/ para .next/standalone/public/...");
    copyDirRecursive(publicSrc, publicDest);
  }

  // 2. Copia pasta .next/static para standalone/.next/static
  const staticSrc = path.resolve(process.cwd(), ".next", "static");
  const staticDest = path.join(standaloneDir, ".next", "static");
  if (fs.existsSync(staticSrc)) {
    console.log("  -> Copiando .next/static/ para .next/standalone/.next/static/...");
    copyDirRecursive(staticSrc, staticDest);
  }

  // 3. Garante que os assets de ícones existam
  const assetsDir = path.resolve(process.cwd(), "assets");
  const assetsDest = path.join(standaloneDir, "assets");
  if (fs.existsSync(assetsDir)) {
    console.log("  -> Copiando assets/ para .next/standalone/assets/...");
    copyDirRecursive(assetsDir, assetsDest);
  }

  // 4. Remove qualquer symlink quebrado gerado pelo Turbopack dentro de .next/standalone
  function removeSymlinks(dir) {
    if (!fs.existsSync(dir)) return;
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        try {
          const lstat = fs.lstatSync(fullPath);
          if (lstat.isSymbolicLink()) {
            fs.unlinkSync(fullPath);
            console.log(`  -> Removido symlink temporário: ${entry.name}`);
          } else if (lstat.isDirectory()) {
            removeSymlinks(fullPath);
          }
        } catch {}
      }
    } catch {}
  }
  removeSymlinks(standaloneDir);

  // 5. Garante que o alias de importação do Turbopack (mongodb-438b504308ffa4be) seja uma pasta física real
  const nextNodeModules = path.join(standaloneDir, ".next", "node_modules");
  if (!fs.existsSync(nextNodeModules)) {
    fs.mkdirSync(nextNodeModules, { recursive: true });
  }
  const mongoSrc = path.join(standaloneDir, "node_modules", "mongodb");
  const mongoDest = path.join(nextNodeModules, "mongodb-438b504308ffa4be");
  if (fs.existsSync(mongoSrc) && !fs.existsSync(mongoDest)) {
    console.log("  -> Clonando mongodb como pasta real para o alias Turbopack...");
    copyDirRecursive(mongoSrc, mongoDest);
  }

  console.log("✅ Pacote standalone do Next.js pronto para o Electron!");
}

prepareDesktop().catch((err) => {
  console.error("Erro na preparação do desktop:", err);
  process.exit(1);
});
