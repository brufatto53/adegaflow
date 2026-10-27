import { NextRequest, NextResponse } from "next/server";
import os from "node:os";

export async function GET(req: NextRequest) {
  try {
    const interfaces = os.networkInterfaces();
    const ips: string[] = [];

    for (const name of Object.keys(interfaces)) {
      const ifaceList = interfaces[name];
      if (!ifaceList) continue;

      for (const iface of ifaceList) {
        // Apenas IPv4 não-interno (descarta 127.0.0.1 e interfaces de loopback)
        if (iface.family === "IPv4" && !iface.internal) {
          ips.push(iface.address);
        }
      }
    }

    // Ordena priorizando faixas de IP locais de roteador (192.168.x.x, 10.x.x.x, 172.16-31.x.x)
    ips.sort((a, b) => {
      if (a.startsWith("192.168.") && !b.startsWith("192.168.")) return -1;
      if (!a.startsWith("192.168.") && b.startsWith("192.168.")) return 1;
      if (a.startsWith("10.") && !b.startsWith("10.")) return -1;
      if (!a.startsWith("10.") && b.startsWith("10.")) return 1;
      return 0;
    });

    const hostHeader = req.headers.get("host") || "";
    let port = 3000;
    if (hostHeader.includes(":")) {
      const parts = hostHeader.split(":");
      port = parseInt(parts[1], 10) || 3000;
    }

    const primaryIp = ips[0] || "127.0.0.1";

    return NextResponse.json({
      success: true,
      ips: ips.length > 0 ? ips : ["127.0.0.1"],
      primaryIp,
      port,
      hostname: os.hostname(),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : "Erro ao obter informações de rede",
        ips: ["127.0.0.1"],
        primaryIp: "127.0.0.1",
        port: 3000,
      },
      { status: 500 }
    );
  }
}
