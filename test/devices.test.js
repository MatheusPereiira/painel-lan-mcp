import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyMacAddress, extractObservedDevices, isPrivateAddress } from '../server/models/DeviceModel.js';

test('reconhece endereços privados IPv4 e IPv6 locais', () => {
  assert.equal(isPrivateAddress('192.168.100.34'), true);
  assert.equal(isPrivateAddress('172.20.0.2'), true);
  assert.equal(isPrivateAddress('8.8.8.8'), false);
  assert.equal(isPrivateAddress('fe80::1'), true);
});

test('conta somente dispositivos locais observados', () => {
  const devices = extractObservedDevices({
    data: {
      groups: [
        { key: { 'ip.addr': '192.168.1.10,8.8.8.8' }, count: 4 },
        { key: { 'ip.addr': '192.168.1.1,192.168.1.10' }, count: 2 }
      ]
    }
  });
  assert.deepEqual(devices, [
    { ip: '192.168.1.10', packets: 6 },
    { ip: '192.168.1.1', packets: 2 }
  ]);
});

test('identifica fabricantes OUI e MACs randomizados (bit U/L IEEE 802.3)', () => {
  const intelbras = classifyMacAddress('80-85-44-05-14-70');
  assert.equal(intelbras.vendor, 'Intelbras');
  assert.equal(intelbras.category, 'router');
  assert.equal(intelbras.isRandomized, false);

  const mobile = classifyMacAddress('ba-cb-2d-ab-9f-29');
  assert.equal(mobile.isRandomized, true);
  assert.equal(mobile.category, 'mobile');
});
