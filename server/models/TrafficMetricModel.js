export function dataOf(result) {
  if (!result || typeof result !== 'object') return result;
  return result.data ?? result;
}

export function parseRows(result) {
  const data = dataOf(result);
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.rows)) return data.rows;
  if (Array.isArray(data?.groups)) return data.groups;
  if (typeof data === 'string') {
    const rows = [];
    for (const line of data.split(/\r?\n/)) {
      const ipMatch = line.match(/^\s*(\d+\.\d+\.\d+\.\d+)\s+(\d+)\s+/);
      if (ipMatch) {
        rows.push({ key: { 'ip.addr': ipMatch[1] }, count: Number(ipMatch[2]) });
        continue;
      }
      const convMatch = line.match(/^\s*(\d+\.\d+\.\d+\.\d+)(?::(\d+))?\s+<->\s+(\d+\.\d+\.\d+\.\d+)(?::(\d+))?\s+\d+\s+\d+\s*\w*\s+\d+\s+\d+\s*\w*\s+(\d+)\s+(\d+)/);
      if (convMatch) {
        rows.push({
          key: {
            'ip.src': convMatch[1],
            'tcp.srcport': convMatch[2] || null,
            'ip.dst': convMatch[3],
            'tcp.dstport': convMatch[4] || null
          },
          count: Number(convMatch[5]),
          bytes: Number(convMatch[6])
        });
      }
    }
    return rows;
  }
  return [];
}

export function parseIoGraph(result) {
  const data = dataOf(result);
  if (typeof data !== 'string') return [];
  const buckets = [];
  for (const line of data.split(/\r?\n/)) {
    const match = line.match(/\|\s*([\d.,]+)\s*<>\s*(?:([\d.,]+)|Dur)\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|/);
    if (!match) continue;
    const start = Number(String(match[1]).replace(',', '.'));
    const end = match[2] ? Number(String(match[2]).replace(',', '.')) : null;
    buckets.push({
      key: { time_bucket_start: start, time_bucket_end: end },
      count: Number(match[3]),
      bytes: Number(match[4])
    });
  }
  return buckets;
}

export function parseProtocolHierarchy(raw) {
  const text = typeof raw === 'string' ? raw : JSON.stringify(raw ?? '');
  const seen = new Map();
  let rootFrames = 0;

  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^(\s*)([\w.-]+)\s+frames:(\d+)\s+bytes:(\d+)/i);
    if (!match) continue;
    const [, indent, name, framesStr, bytesStr] = match;
    const frames = Number(framesStr);
    const bytes = Number(bytesStr);
    const depth = Math.floor(indent.length / 2);
    if (name === 'frame' || rootFrames === 0) rootFrames = Math.max(rootFrames, frames);
    if (!['frame', 'eth', 'ip', 'data-text-lines'].includes(name.toLowerCase()) && !seen.has(name)) {
      seen.set(name, { name: name.toUpperCase(), frames, bytes, depth });
    }
  }

  const list = [...seen.values()].sort((a, b) => b.frames - a.frames);
  const total = list.reduce((acc, item) => acc + item.frames, 0) || rootFrames || 1;
  return list.map((item) => ({
    ...item,
    percentage: Number(((item.frames / total) * 100).toFixed(1))
  }));
}

export function extractPacketCount(opened) {
  const text = typeof opened === 'string' ? opened : JSON.stringify(opened ?? '');
  const match = text.match(/(?:Number of packets|packets|packets captured)\D{0,25}([\d,.]+)/i);
  return match ? Number(String(match[1]).replace(/[.,]/g, '')) : null;
}
