#!/usr/bin/env node
/**
 * Aguarda a propagação de um deployment do Cloudflare Pages.
 *
 * O smoke do gate roda contra o domínio de produção. Logo após o deploy,
 * o edge ainda pode servir o documento shell da versão anterior enquanto o
 * bundle novo já está no CDN — ou o inverso. O documento HTML referencia o
 * bundle por hash no nome do arquivo, então a única prova confiável de que
 * o deploy propagou é ver se o HTML servido aponta para o bundle esperado.
 *
 * Sem essa espera, o smoke mede a janela de propagação em vez do código
 * publicado: o teste falha, o gate reverte um deploy válido e o relatório
 * aponta uma regressão que não existe.
 *
 * Uso:
 *   node scripts/wait-for-deployment.mjs --expect-asset app-D7QfPq1s.js [--base-url URL] [--timeout 180]
 *
 * Sai com 0 quando o asset esperado aparece, com 2 quando o prazo expira.
 */

const args = process.argv.slice(2);

function readArg(name, fallback) {
  const index = args.indexOf(name);
  if (index === -1 || index === args.length - 1) return fallback;
  return args[index + 1];
}

const expectedAsset = readArg("--expect-asset", "");
const baseUrl = (readArg("--base-url", "https://growdash.com.br") || "").replace(/\/$/, "");
const timeoutSeconds = Number(readArg("--timeout", "180")) || 180;
const intervalMs = 5_000;

if (!expectedAsset) {
  console.error("wait-for-deployment: --expect-asset é obrigatório.");
  process.exit(2);
}

const deadline = Date.now() + timeoutSeconds * 1000;
let attempt = 0;

console.log(
  `Aguardando propagação de ${expectedAsset} em ${baseUrl} (prazo ${timeoutSeconds}s).`,
);

while (Date.now() < deadline) {
  attempt += 1;
  try {
    // Sem cache: o edge precisa devolver o documento atual, não o que guardou.
    const response = await fetch(`${baseUrl}/?__gd_deploy_probe=${attempt}`, {
      headers: { "cache-control": "no-cache", pragma: "no-cache" },
    });
    const html = await response.text();
    const served = html.match(/assets\/[A-Za-z0-9_.-]+\.js/g) || [];
    const found = served.includes(`assets/${expectedAsset}`);

    if (found) {
      console.log(
        `Propagação confirmada na tentativa ${attempt}: ${expectedAsset} está servido.`,
      );
      process.exit(0);
    }

    console.log(
      `Tentativa ${attempt}: ainda serve ${served.join(", ") || "(nenhum bundle)"}; aguardando.`,
    );
  } catch (error) {
    console.log(
      `Tentativa ${attempt}: ${error instanceof Error ? error.message : String(error)}; aguardando.`,
    );
  }

  await new Promise((resolve) => setTimeout(resolve, intervalMs));
}

console.error(
  `Timeout de ${timeoutSeconds}s: ${expectedAsset} não apareceu em ${baseUrl}.`,
);
process.exit(2);
