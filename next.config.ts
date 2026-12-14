import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Jogo 100% client-side (sem APIs de servidor): exporta estático para
  // funcionar dentro do Electron via file:// — necessário para o .exe.
  output: "export",
  trailingSlash: false,
  images: { unoptimized: true },
  // Jogo single-player com motor próprio (não é app de formulários):
  // sem StrictMode o double-mount de dev não recria o motor nem
  // sobrescreve o lastSeen do save antes do relatório offline.
  reactStrictMode: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
