import os from 'node:os';

export function parseInterfaceList(result) {
  const data = result?.data ?? result;
  if (Array.isArray(data)) {
    return data.map((item, index) => ({
      id: String(item.id ?? item.name ?? index + 1),
      label: String(item.label ?? item.description ?? item.name ?? item.id ?? `Interface ${index + 1}`)
    }));
  }

  if (typeof data !== 'string') return [];
  return data
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      const match = line.match(/^(\d+)\.\s+(.+?)(?:\s+\((.+)\))?$/);
      if (!match) return { id: String(index + 1), label: line };
      const [, id, name, description] = match;
      return { id, label: description ? `${description} — ${name}` : name };
    });
}

export function getLocalNetworkInfo() {
  const interfaces = os.networkInterfaces();
  const candidates = [];

  for (const [name, addrs] of Object.entries(interfaces)) {
    for (const addr of addrs ?? []) {
      if (addr.family === 'IPv4' && !addr.internal) {
        const parts = addr.address.split('.');
        const subnetPrefix = `${parts[0]}.${parts[1]}.${parts[2]}`;
        candidates.push({
          interfaceName: name,
          ip: addr.address,
          netmask: addr.netmask,
          cidr: addr.cidr || `${subnetPrefix}.0/24`,
          subnetPrefix,
          mac: (addr.mac || '00:00:00:00:00:00').toUpperCase(),
          gateway: `${subnetPrefix}.1`
        });
      }
    }
  }

  const preferred = candidates.find((c) => /ethernet/i.test(c.interfaceName) && !/vEthernet|WSL|Virtual/i.test(c.interfaceName))
    || candidates[0]
    || {
      interfaceName: 'Loopback',
      ip: '127.0.0.1',
      netmask: '255.0.0.0',
      cidr: '127.0.0.0/8',
      subnetPrefix: '127.0.0',
      mac: '00:00:00:00:00:00',
      gateway: '127.0.0.1'
    };

  return { primary: preferred, allInterfaces: candidates };
}
