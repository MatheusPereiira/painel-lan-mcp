import { dataOf, parseIoGraph, parseProtocolHierarchy, parseRows } from '../models/TrafficMetricModel.js';
import { DETECTORS, collectFindings, detectCleartextServiceFindings } from '../models/FindingModel.js';

export async function analyzeCapture(mcp, pcapFile, onProgress = () => {}, radarContext = null) {
  const call = async (name, args = {}) => mcp.call(name, { pcap_file: pcapFile, ...args });

  onProgress(5, 'Validando a captura no Wireshark MCP');
  const opened = await call('wireshark_open_file');

  onProgress(15, 'Criando panorama da rede e estatísticas');
  const [overview, protocolsRaw, endpointsRaw, conversationsRaw, trafficRaw, cleartextPackets] = await Promise.all([
    call('wireshark_quick_analysis'),
    call('wireshark_stats_protocol_hierarchy'),
    call('wireshark_aggregate', { group_by: 'ip.addr', top_k: 50 }),
    call('wireshark_aggregate', { group_by: 'ip.src,ip.dst', top_k: 50 }),
    call('wireshark_stats_io_graph', { interval: 1 }),
    call('wireshark_get_packet_list', { display_filter: 'telnet || ftp || http', limit: 30 })
  ]);

  let endpoints = parseRows(endpointsRaw);
  if (!endpoints.length) {
    const epFallback = await call('wireshark_stats_endpoints', { type: 'ip' });
    endpoints = parseRows(epFallback);
  }

  let conversations = parseRows(conversationsRaw);
  if (!conversations.length) {
    const convFallback = await call('wireshark_stats_conversations', { type: 'tcp' });
    conversations = parseRows(convFallback);
  }

  const detectorResults = [];
  for (let index = 0; index < DETECTORS.length; index += 1) {
    const [tool, label] = DETECTORS[index];
    onProgress(40 + Math.round((index / DETECTORS.length) * 50), `Verificando ${label.toLowerCase()}`);
    try {
      const extraArgs = tool === 'wireshark_detect_port_scan' ? { threshold: 5 } : {};
      detectorResults.push({ tool, label, result: await call(tool, extraArgs) });
    } catch (error) {
      detectorResults.push({ tool, label, result: { success: false, error: error.message } });
    }
  }

  const detectorFindings = detectorResults.flatMap(({ label, result }) => collectFindings(result, label));
  const cleartextFindings = detectCleartextServiceFindings(dataOf(cleartextPackets), pcapFile);
  const findings = [...cleartextFindings, ...detectorFindings];

  onProgress(96, 'Organizando evidências e topologia');

  return {
    generatedAt: new Date().toISOString(),
    source: 'wireshark-mcp',
    pcapFile,
    opened: dataOf(opened),
    overview: dataOf(overview),
    protocols: dataOf(protocolsRaw),
    protocolHierarchy: parseProtocolHierarchy(dataOf(protocolsRaw)),
    endpoints,
    conversations,
    traffic: parseIoGraph(trafficRaw),
    findings,
    radarHosts: radarContext?.hosts ?? null,
    coverage: detectorResults.map(({ tool, label, result }) => ({
      tool,
      label,
      ok: result?.success !== false,
      skipped: Boolean(result?.skipped),
      scope: dataOf(result)?.scope ?? result?.scope ?? null,
      coverage: dataOf(result)?.coverage ?? result?.coverage ?? null,
      error: result?.error ?? null
    }))
  };
}

export async function queryPacketList(mcp, pcapFile, { displayFilter = '', limit = 60, offset = 0 } = {}) {
  const res = await mcp.call('wireshark_get_packet_list', {
    pcap_file: pcapFile,
    display_filter: displayFilter,
    limit: Number(limit) || 60,
    offset: Number(offset) || 0
  });
  const raw = String(dataOf(res) ?? '');
  const lines = raw.split(/\r?\n/).filter(Boolean);
  if (lines.length <= 1) return [];

  return lines.slice(1).map((line) => {
    const cols = line.split('\t').map((c) => c.replace(/^"|"$/g, ''));
    return {
      number: Number(cols[0]) || 0,
      time: cols[1] || '0.000',
      source: cols[2] || '—',
      destination: cols[3] || '—',
      protocol: cols[4] || 'RAW',
      length: Number(cols[5]) || 0,
      info: cols[6] || ''
    };
  });
}

export async function queryPacketDetails(mcp, pcapFile, frameNumber) {
  const [detailsRes, bytesRes] = await Promise.all([
    mcp.call('wireshark_get_packet_details', {
      pcap_file: pcapFile,
      frame_number: Number(frameNumber)
    }),
    mcp.call('wireshark_get_packet_bytes', {
      pcap_file: pcapFile,
      frame_number: Number(frameNumber)
    }).catch(() => ({ data: '' }))
  ]);

  let parsedTree = null;
  const rawDetails = dataOf(detailsRes);
  if (typeof rawDetails === 'string') {
    try {
      const arr = JSON.parse(rawDetails);
      parsedTree = arr?.[0]?._source?.layers ?? arr;
    } catch {
      parsedTree = rawDetails;
    }
  } else {
    parsedTree = rawDetails;
  }

  return {
    frameNumber: Number(frameNumber),
    layers: parsedTree,
    hexDump: dataOf(bytesRes)
  };
}

export async function queryFollowStream(mcp, pcapFile, { protocol = 'tcp', streamIndex = 0 } = {}) {
  const res = await mcp.call('wireshark_follow_stream', {
    pcap_file: pcapFile,
    protocol,
    stream_index: Number(streamIndex) || 0
  });
  return {
    protocol,
    streamIndex: Number(streamIndex) || 0,
    content: String(dataOf(res) ?? '')
  };
}
