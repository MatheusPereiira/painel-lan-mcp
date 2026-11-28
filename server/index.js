import { existsSync } from 'node:fs';
import { copyFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { WiresharkMcpService, configureWindowsWiresharkEnv } from './services/WiresharkMcpService.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const captureDir = path.join(rootDir, 'data', 'captures');
const distDir = path.join(rootDir, 'dist');

await mkdir(captureDir, { recursive: true });
configureWindowsWiresharkEnv(captureDir);

// Copy existing radar_rede_local.pcap into data/captures if available
const seedPcap = path.join(rootDir, 'radar_rede_local.pcap');
const targetSeedPcap = path.join(captureDir, 'radar_rede_local.pcap');
if (existsSync(seedPcap) && !existsSync(targetSeedPcap)) {
  await copyFile(seedPcap, targetSeedPcap).catch(() => {});
}

const mcp = new WiresharkMcpService();
const port = Number(process.env.PORT || 4173);
const { app } = createApp({ mcp, captureDir, distDir });

const server = app.listen(port, '127.0.0.1', () => {
  console.log(`Sentinela NetRadar MVC disponível em http://127.0.0.1:${port}`);
});

async function shutdown() {
  server.close();
  await mcp.close();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
