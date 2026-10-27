import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import pngToIco from "png-to-ico";

// Gera um PNG RGBA 256x256 nativo com zlib do Node.js
function createAdegaFlowPng(size = 256) {
  const width = size;
  const height = size;

  // Buffer RGBA: 4 bytes por pixel
  // Mais 1 byte de filtro por linha para o formato PNG (filtro 0 = None)
  const rowLength = 1 + width * 4;
  const rawData = Buffer.alloc(rowLength * height);

  // Paleta AdegaFlow
  // Fundo Preto Nobre: #0c0e12 (R: 12, G: 14, B: 18)
  // Gradiente Dourado: #d97706 (217, 119, 6) até #fbbf24 (251, 191, 36) e #fef08a (254, 240, 138)
  // Grafite: #181b21 (24, 27, 33)

  for (let y = 0; y < height; y++) {
    const rowOffset = y * rowLength;
    rawData[rowOffset] = 0; // Filter type 0 (None)

    for (let x = 0; x < width; x++) {
      const pixelOffset = rowOffset + 1 + x * 4;

      // Distância do centro para cantos arredondados
      const cornerRadius = 48;
      let inBounds = true;

      const left = x < cornerRadius;
      const right = x >= width - cornerRadius;
      const top = y < cornerRadius;
      const bottom = y >= height - cornerRadius;

      if ((left || right) && (top || bottom)) {
        const cx = left ? cornerRadius : width - cornerRadius - 1;
        const cy = top ? cornerRadius : height - cornerRadius - 1;
        const distSq = (x - cx) * (x - cx) + (y - cy) * (y - cy);
        if (distSq > cornerRadius * cornerRadius) {
          inBounds = false;
        }
      }

      if (!inBounds) {
        // Transparente fora do rounded rect
        rawData[pixelOffset] = 0;
        rawData[pixelOffset + 1] = 0;
        rawData[pixelOffset + 2] = 0;
        rawData[pixelOffset + 3] = 0;
        continue;
      }

      // Borda Dourada Externa (2 a 6 pixels)
      const isBorder =
        x <= 6 ||
        x >= width - 7 ||
        y <= 6 ||
        y >= height - 7 ||
        ((left || right) &&
          (top || bottom) &&
          Math.sqrt(
            Math.pow(x - (left ? cornerRadius : width - cornerRadius - 1), 2) +
              Math.pow(y - (top ? cornerRadius : height - cornerRadius - 1), 2)
          ) >=
            cornerRadius - 5);

      if (isBorder) {
        // Dourado metálico brilhante
        const t = (x + y) / (width + height);
        const r = Math.round(217 + t * (251 - 217));
        const g = Math.round(119 + t * (191 - 119));
        const b = Math.round(6 + t * (36 - 6));
        rawData[pixelOffset] = r;
        rawData[pixelOffset + 1] = g;
        rawData[pixelOffset + 2] = b;
        rawData[pixelOffset + 3] = 255;
        continue;
      }

      // Fundo escuro luxuoso com gradiente sutil
      const bgShade = Math.round(12 + ((y / height) * 16));
      let r = bgShade;
      let g = bgShade + 2;
      let b = bgShade + 6;
      let a = 255;

      // Desenho de uma Garrafa e Taça de Vinho estilizadas no centro
      const nx = x - width / 2;
      const ny = y - height / 2;

      // 1. Garrafa de Vinho à esquerda (nx de -45 a -5, ny de -65 a 65)
      const inBottleNeck = nx >= -30 && nx <= -20 && ny >= -65 && ny <= -35;
      const inBottleBody = nx >= -45 && nx <= -5 && ny >= -20 && ny <= 60;
      const inBottleShoulder =
        ny > -35 &&
        ny < -20 &&
        nx >= -25 - (ny + 35) * (20 / 15) &&
        nx <= -25 + (ny + 35) * (20 / 15);

      // 2. Taça de Vinho à direita (nx de 5 a 50, ny de -30 a 60)
      const inGlassBowl =
        nx >= 10 &&
        nx <= 50 &&
        ny >= -30 &&
        ny <= 15 &&
        Math.pow((nx - 30) / 20, 2) + Math.pow((ny + 5) / 20, 2) <= 1;
      const inGlassStem = nx >= 28 && nx <= 32 && ny >= 15 && ny <= 55;
      const inGlassBase = nx >= 12 && nx <= 48 && ny >= 53 && ny <= 60;

      if (
        inBottleNeck ||
        inBottleBody ||
        inBottleShoulder ||
        inGlassBowl ||
        inGlassStem ||
        inGlassBase
      ) {
        // Gradiente Ouro Real (#fbbf24 e reflexo #fef08a)
        const shine = Math.sin((x + y) * 0.05) * 20;
        r = Math.min(255, 245 + shine);
        g = Math.min(255, 175 + shine);
        b = Math.min(255, 35 + shine);
      }

      // Letras "AF" discretas no fundo da garrafa
      const inTextAF =
        ny >= 10 &&
        ny <= 35 &&
        ((nx >= -38 && nx <= -34) ||
          (nx >= -38 && nx <= -25 && ny >= 10 && ny <= 14) ||
          (nx >= -38 && nx <= -25 && ny >= 21 && ny <= 25) ||
          (nx >= -28 && nx <= -25 && ny >= 10 && ny <= 35));

      if (inTextAF) {
        // Gravação em baixo relevo escuro no ouro
        r = 18;
        g = 20;
        b = 24;
      }

      rawData[pixelOffset] = Math.max(0, Math.min(255, Math.round(r)));
      rawData[pixelOffset + 1] = Math.max(0, Math.min(255, Math.round(g)));
      rawData[pixelOffset + 2] = Math.max(0, Math.min(255, Math.round(b)));
      rawData[pixelOffset + 3] = a;
    }
  }

  // Comprime dados com zlib Deflate
  const compressedData = zlib.deflateSync(rawData);

  // Monta arquivo PNG estruturado
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  // IHDR Chunk
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8 bits por canal
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; // Compressão padrão
  ihdr[11] = 0; // Filtro padrão
  ihdr[12] = 0; // Sem entrelaçamento

  function makeChunk(type, data) {
    const len = data.length;
    const buf = Buffer.alloc(8 + len + 4);
    buf.writeUInt32BE(len, 0);
    buf.write(type, 4, 4, "ascii");
    data.copy(buf, 8);

    // CRC32 sobre tipo + dados
    const crcData = buf.subarray(4, 8 + len);
    const crc = crc32(crcData);
    buf.writeInt32BE(crc, 8 + len);
    return buf;
  }

  const ihdrChunk = makeChunk("IHDR", ihdr);
  const idatChunk = makeChunk("IDAT", compressedData);
  const iendChunk = makeChunk("IEND", Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

// Implementação pura de CRC32 para conformidade PNG
function crc32(buf) {
  let table = crc32.table;
  if (!table) {
    table = new Int32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      table[i] = c;
    }
    crc32.table = table;
  }

  let crc = -1;
  for (let i = 0; i < buf.length; i++) {
    crc = (crc >>> 8) ^ table[(crc ^ buf[i]) & 0xff];
  }
  return crc ^ -1;
}

async function main() {
  const assetsDir = path.resolve(process.cwd(), "assets");
  if (!fs.existsSync(assetsDir)) {
    fs.mkdirSync(assetsDir, { recursive: true });
  }

  const pngPath = path.join(assetsDir, "icon.png");
  const icoPath = path.join(assetsDir, "icon.ico");

  console.log("🎨 Gerando ícone oficial de alta definição para o AdegaFlow...");
  const pngBuffer = createAdegaFlowPng(256);
  fs.writeFileSync(pngPath, pngBuffer);
  console.log(`✅ PNG gerado com sucesso: ${pngPath} (${pngBuffer.length} bytes)`);

  console.log("🎨 Convertendo para icon.ico (formato nativo Windows com múltiplas resoluções)...");
  const icoBuffer = await pngToIco(pngPath);
  fs.writeFileSync(icoPath, icoBuffer);
  console.log(`✅ ICO gerado com sucesso: ${icoPath} (${icoBuffer.length} bytes)`);
}

main().catch((err) => {
  console.error("Erro ao gerar ícones:", err);
  process.exit(1);
});
