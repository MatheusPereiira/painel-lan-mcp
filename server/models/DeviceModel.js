const KNOWN_OUI = {
  '80:85:44': { vendor: 'Intelbras', defaultCategory: 'router' },
  'F4:F2:6D': { vendor: 'TP-Link Technologies', defaultCategory: 'router' },
  '00:E0:4C': { vendor: 'Realtek Semiconductor', defaultCategory: 'pc' },
  '64:1C:67': { vendor: 'Digibras / Positivo', defaultCategory: 'pc' },
  '98:83:89': { vendor: 'Samsung Electronics', defaultCategory: 'mobile' },
  '6C:71:D9': { vendor: 'AzureWave Technologies', defaultCategory: 'pc' },
  'F4:4E:B4': { vendor: 'Network Server NIC', defaultCategory: 'pc' }
};

export function isPrivateAddress(address) {
  const value = String(address ?? '').trim().toLowerCase();
  const parts = value.split('.').map(Number);
  if (parts.length === 4 && parts.every((part) => Number.isInteger(part) && part >= 0 && part <= 255)) {
    return parts[0] === 10
      || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31)
      || (parts[0] === 192 && parts[1] === 168)
      || (parts[0] === 169 && parts[1] === 254);
  }
  return value.startsWith('fc') || value.startsWith('fd') || value.startsWith('fe80:');
}

export function classifyMacAddress(rawMac = '') {
  const clean = String(rawMac).trim().toUpperCase().replace(/-/g, ':');
  const bytes = clean.split(':');
  if (bytes.length !== 6) {
    return { mac: clean || '00:00:00:00:00:00', vendor: 'Desconhecido', isRandomized: false, category: 'pc' };
  }
  const firstByte = Number.parseInt(bytes[0], 16);
  const isRandomized = Number.isFinite(firstByte) && Boolean(firstByte & 0x02);
  const prefix = `${bytes[0]}:${bytes[1]}:${bytes[2]}`;
  const known = KNOWN_OUI[prefix];

  if (known) {
    return {
      mac: clean,
      vendor: known.vendor,
      isRandomized: false,
      category: known.defaultCategory
    };
  }

  if (isRandomized) {
    return {
      mac: clean,
      vendor: 'MAC Privado / Randomizado (Android/iOS)',
      isRandomized: true,
      category: 'mobile'
    };
  }

  return {
    mac: clean,
    vendor: `OUI ${prefix}`,
    isRandomized: false,
    category: 'pc'
  };
}

export function extractObservedDevices(result) {
  const data = result?.data ?? result;
  const groups = Array.isArray(data?.groups) ? data.groups : [];
  const counts = new Map();
  for (const group of groups) {
    const count = Number(group.count ?? 0);
    const addresses = String(group.key?.['ip.addr'] ?? '').split(',').map((item) => item.trim());
    for (const address of addresses) {
      if (isPrivateAddress(address)) counts.set(address, (counts.get(address) ?? 0) + count);
    }
  }
  return [...counts].map(([ip, packets]) => ({ ip, packets })).sort((a, b) => b.packets - a.packets);
}
