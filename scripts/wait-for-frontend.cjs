const { setTimeout: delay } = require('node:timers/promises');

async function waitForFrontend() {
  const url = new URL(process.env.ELECTRON_RENDERER_URL || 'http://localhost:4401');
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(3000) });
      if (response.ok) return;
    } catch {
      // Angular ainda pode estar compilando ou abrindo a porta.
    }
    await delay(500);
  }
  throw new Error(`O frontend em ${url.origin} não respondeu com sucesso em 120 segundos.`);
}

waitForFrontend().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
