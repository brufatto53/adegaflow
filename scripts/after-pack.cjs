const fs = require("node:fs");
const path = require("node:path");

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

module.exports = async function afterPack(context) {
  console.log("⚡ [afterPack Hook] Garantindo integridade de módulos e standalone no pacote final...");
  const appOutDir = context.appOutDir;
  const projectDir = context.packager.projectDir || process.cwd();

  const srcStandalone = path.join(projectDir, ".next", "standalone");
  const destStandalone = path.join(appOutDir, "resources", "standalone");

  // 1. Garante que node_modules do standalone esteja copiado no appOutDir
  const srcNodeModules = path.join(srcStandalone, "node_modules");
  const destNodeModules = path.join(destStandalone, "node_modules");
  if (fs.existsSync(srcNodeModules)) {
    console.log("  -> Sincronizando node_modules para resources/standalone/node_modules...");
    copyDirRecursive(srcNodeModules, destNodeModules);
  }

  // 2. Garante que o alias do Turbopack (.next/node_modules/mongodb-*) seja uma pasta física real
  const destNextNodeModules = path.join(destStandalone, ".next", "node_modules");
  if (!fs.existsSync(destNextNodeModules)) {
    fs.mkdirSync(destNextNodeModules, { recursive: true });
  }

  // Copia o mongodb real para mongodb-438b504308ffa4be (alias exigido pelo Turbopack)
  const srcMongo = path.join(srcNodeModules, "mongodb");
  const destMongoAlias = path.join(destNextNodeModules, "mongodb-438b504308ffa4be");
  if (fs.existsSync(srcMongo)) {
    console.log("  -> Garantindo pasta real do alias Turbopack mongodb-438b504308ffa4be...");
    copyDirRecursive(srcMongo, destMongoAlias);
  }

  // 3. Garante que a pasta public e .next/static existam em destStandalone
  const srcPublic = path.join(srcStandalone, "public");
  const destPublic = path.join(destStandalone, "public");
  if (fs.existsSync(srcPublic)) {
    copyDirRecursive(srcPublic, destPublic);
  }

  const srcStatic = path.join(srcStandalone, ".next", "static");
  const destStatic = path.join(destStandalone, ".next", "static");
  if (fs.existsSync(srcStatic)) {
    copyDirRecursive(srcStatic, destStatic);
  }

  console.log("✅ [afterPack Hook] Pacote final validado e pronto para o NSIS / Portable!");
};
