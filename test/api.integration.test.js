import assert from 'node:assert/strict';
import test from 'node:test';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp } from 'node:fs/promises';
import { createApp } from '../server/app.js';

class FakeMcpService {
  toolCount = 54;
  async connect() {}
  hasTool(name) {
    return name === 'wireshark_capture' || name === 'wireshark_list_interfaces';
  }
  async call(name) {
    if (name === 'wireshark_list_interfaces') {
      return { success: true, data: '1. eth0 (Ethernet)' };
    }
    return { success: true, data: {} };
  }
}

test('MVC API valida health check, interfaces e consentimento ético obrigatório', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'netradar-test-'));
  const mcp = new FakeMcpService();
  const { app } = createApp({ mcp, captureDir: tmpDir });

  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.equal(health.mode, 'mcp');
    assert.equal(health.toolCount, 54);
    assert.equal(health.canCapture, true);

    const noConsentRes = await fetch(`${baseUrl}/api/live-captures`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ interface: '1', durationSeconds: 15, consent: false })
    });
    assert.equal(noConsentRes.status, 400);

    const radarNoConsent = await fetch(`${baseUrl}/api/radar/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ consent: false })
    });
    assert.equal(radarNoConsent.status, 400);
  } finally {
    server.close();
  }
});
