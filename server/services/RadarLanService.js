import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import net from 'node:net';
import dgram from 'node:dgram';
import path from 'node:path';
import { promisify } from 'node:util';
import { classifyMacAddress } from '../models/DeviceModel.js';
import { getLocalNetworkInfo } from '../models/InterfaceModel.js';

const execFileAsync = promisify(execFile);

const COMMON_PORTS = [
  { port: 21, name: 'FTP', probe: 'FEAT\r\n' },
  { port: 22, name: 'SSH', probe: '' },
  { port: 23, name: 'Telnet', probe: '' },
  { port: 53, name: 'DNS', probe: '' },
  { port: 80, name: 'HTTP', probe: 'GET / HTTP/1.1\r\nHost: {ip}\r\nConnection: close\r\n\r\n' },
  { port: 135, name: 'RPC', probe: '' },
  { port: 139, name: 'NetBIOS', probe: '' },
  { port: 443, name: 'HTTPS', probe: '' },
  { port: 445, name: 'SMB', probe: '' },
  { port: 3000, name: 'Grafana/Web', probe: 'GET / HTTP/1.1\r\nHost: {ip}:3000\r\nConnection: close\r\n\r\n' },
  { port: 3389, name: 'RDP', probe: '' },
  { port: 5432, name: 'PostgreSQL', probe: '' },
  { port: 7547, name: 'TR-069/CWMP', probe: 'GET / HTTP/1.1\r\nHost: {ip}:7547\r\nConnection: close\r\n\r\n' },
  { port: 7680, name: 'WUDO', probe: '' },
  { port: 8080, name: 'HTTP-Alt', probe: 'GET / HTTP/1.1\r\nHost: {ip}:8080\r\nConnection: close\r\n\r\n' }
];

export function computeChecksum(buf) {
  let data = buf;
  if (data.length % 2 === 1) {
    data = Buffer.concat([data, Buffer.from([0])]);
  }
  let sum = 0;
  for (let i = 0; i < data.length; i += 2) {
    sum += data.readUInt16BE(i);
  }
  sum = (sum >> 16) + (sum & 0xffff);
  sum += sum >> 16;
  return (~sum) & 0xffff;
}

function macToBytes(macStr) {
  const clean = String(macStr || '00:00:00:00:00:00').replace(/[^0-9A-Fa-f]/g, '');
  if (clean.length !== 12) return Buffer.alloc(6, 0);
  return Buffer.from(clean, 'hex');
}

function ipToBytes(ipStr) {
  return Buffer.from(String(ipStr).split('.').map((n) => Number(n) & 0xff));
}

export function buildPcapBuffer(frames) {
  const globalHeader = Buffer.alloc(24);
  globalHeader.writeUInt32LE(0xa1b2c3d4, 0);
  globalHeader.writeUInt16LE(2, 4);
  globalHeader.writeUInt16LE(4, 6);
  globalHeader.writeInt32LE(0, 8);
  globalHeader.writeUInt32LE(0, 12);
  globalHeader.writeUInt32LE(65535, 16);
  globalHeader.writeUInt32LE(1, 20); // Ethernet

  const chunks = [globalHeader];
  for (const frame of frames) {
    const hdr = Buffer.alloc(16);
    hdr.writeUInt32LE(frame.sec, 0);
    hdr.writeUInt32LE(frame.usec, 4);
    hdr.writeUInt32LE(frame.raw.length, 8);
    hdr.writeUInt32LE(frame.raw.length, 12);
    chunks.push(hdr, frame.raw);
  }
  return Buffer.concat(chunks);
}

function makeEthFrame(srcMac, dstMac, etherType, payload) {
  const hdr = Buffer.alloc(14);
  dstMac.copy(hdr, 0);
  srcMac.copy(hdr, 6);
  hdr.writeUInt16BE(etherType, 12);
  return Buffer.concat([hdr, payload]);
}

function makeArpFrame(op, senderMac, senderIp, targetMac, targetIp) {
  const arp = Buffer.alloc(28);
  arp.writeUInt16BE(1, 0);
  arp.writeUInt16BE(0x0800, 2);
  arp.writeUInt8(6, 4);
  arp.writeUInt8(4, 5);
  arp.writeUInt16BE(op, 6);
  senderMac.copy(arp, 8);
  ipToBytes(senderIp).copy(arp, 14);
  targetMac.copy(arp, 18);
  ipToBytes(targetIp).copy(arp, 24);
  const dst = op === 1 ? Buffer.alloc(6, 0xff) : targetMac;
  return makeEthFrame(senderMac, dst, 0x0806, arp);
}

function makeTcpFrame(srcMac, dstMac, srcIp, dstIp, sport, dport, seq, ack, flags, payload = Buffer.alloc(0)) {
  const tcpHdr = Buffer.alloc(20);
  tcpHdr.writeUInt16BE(sport, 0);
  tcpHdr.writeUInt16BE(dport, 2);
  tcpHdr.writeUInt32BE(seq >>> 0, 4);
  tcpHdr.writeUInt32BE(ack >>> 0, 8);
  tcpHdr.writeUInt8(5 << 4, 12);
  tcpHdr.writeUInt8(flags, 13);
  tcpHdr.writeUInt16BE(64240, 14);
  tcpHdr.writeUInt16BE(0, 16);
  tcpHdr.writeUInt16BE(0, 18);

  const pseudo = Buffer.alloc(12);
  ipToBytes(srcIp).copy(pseudo, 0);
  ipToBytes(dstIp).copy(pseudo, 4);
  pseudo.writeUInt8(0, 8);
  pseudo.writeUInt8(6, 9);
  pseudo.writeUInt16BE(tcpHdr.length + payload.length, 10);
  tcpHdr.writeUInt16BE(computeChecksum(Buffer.concat([pseudo, tcpHdr, payload])), 16);

  const ipHdr = Buffer.alloc(20);
  ipHdr.writeUInt8(0x45, 0);
  ipHdr.writeUInt8(0, 1);
  ipHdr.writeUInt16BE(20 + tcpHdr.length + payload.length, 2);
  ipHdr.writeUInt16BE(1, 4);
  ipHdr.writeUInt16BE(0x4000, 6);
  ipHdr.writeUInt8(64, 8);
  ipHdr.writeUInt8(6, 9);
  ipHdr.writeUInt16BE(0, 10);
  ipToBytes(srcIp).copy(ipHdr, 12);
  ipToBytes(dstIp).copy(ipHdr, 16);
  ipHdr.writeUInt16BE(computeChecksum(ipHdr), 10);

  return makeEthFrame(srcMac, dstMac, 0x0800, Buffer.concat([ipHdr, tcpHdr, payload]));
}

async function triggerSubnetArpSweep(subnetPrefix) {
  const sock = dgram.createSocket('udp4');
  const buf = Buffer.alloc(0);
  const promises = [];
  for (let i = 1; i <= 254; i += 1) {
    const ip = `${subnetPrefix}.${i}`;
    promises.push(
      new Promise((resolve) => {
        sock.send(buf, 5353, ip, () => resolve());
      })
    );
  }
  await Promise.all(promises);
  await new Promise((r) => setTimeout(r, 350));
  sock.close();
}

async function readOsArpTable(subnetPrefix, localIp, localMac) {
  const hosts = new Map();
  hosts.set(localIp, localMac);

  try {
    const { stdout } = await execFileAsync('arp', ['-a'], { timeout: 5000 });
    for (const line of stdout.split(/\r?\n/)) {
      const parts = line.trim().split(/\s+/);
      if (parts.length >= 2 && parts[0].startsWith(`${subnetPrefix}.`)) {
        const ip = parts[0];
        const mac = parts[1].toUpperCase().replace(/-/g, ':');
        if (!ip.endsWith('.255') && mac !== 'FF:FF:FF:FF:FF:FF' && /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(mac)) {
          hosts.set(ip, mac);
        }
      }
    }
  } catch {
    // Fallback to local host only
  }
  return hosts;
}

function probeTcpPort(ip, portSpec, timeoutMs = 350) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    const start = Date.now();
    let settled = false;
    let received = Buffer.alloc(0);

    const done = (result) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(result);
    };

    socket.setTimeout(timeoutMs);
    socket.on('connect', () => {
      const rttMs = Date.now() - start;
      if (portSpec.probe) {
        const payload = portSpec.probe.replace(/\{ip\}/g, ip);
        socket.write(payload);
      }
      setTimeout(() => {
        done({ open: true, port: portSpec.port, service: portSpec.name, rttMs, responseBytes: received });
      }, 120);
    });

    socket.on('data', (chunk) => {
      if (received.length < 1400) {
        received = Buffer.concat([received, chunk]).subarray(0, 1400);
      }
    });

    socket.on('timeout', () => done({ open: false, port: portSpec.port }));
    socket.on('error', () => done({ open: false, port: portSpec.port }));

    socket.connect(portSpec.port, ip);
  });
}

export async function runActiveLanRadar({ captureDir, onProgress = () => {} }) {
  const { primary } = getLocalNetworkInfo();
  const { subnetPrefix, ip: localIp, mac: localMac, gateway } = primary;

  onProgress(4, `Disparando varredura ARP Camada 2 em ${subnetPrefix}.0/24`);
  await triggerSubnetArpSweep(subnetPrefix);

  onProgress(6, 'Lendo tabela ARP e classificando fabricantes OUI / MACs randomizados');
  const arpMap = await readOsArpTable(subnetPrefix, localIp, localMac);

  const frames = [];
  let cursorTime = Date.now() / 1000 - 2;
  const pushFrame = (raw, dt = 0.002) => {
    cursorTime += dt;
    const sec = Math.floor(cursorTime);
    const usec = Math.floor((cursorTime - sec) * 1_000_000);
    frames.push({ sec, usec, raw });
  };

  const myMacBytes = macToBytes(localMac);
  for (const [ip, mac] of arpMap.entries()) {
    if (ip === localIp) continue;
    const targetMacBytes = macToBytes(mac);
    pushFrame(makeArpFrame(1, myMacBytes, localIp, Buffer.alloc(6, 0), ip), 0.003);
    pushFrame(makeArpFrame(2, targetMacBytes, ip, myMacBytes, localIp), 0.001);
  }

  onProgress(8, `Sondando portas TCP e banners em ${arpMap.size} ativos descobertos`);
  const discoveredHosts = [];
  let sportCounter = 52100;

  for (const [ip, mac] of arpMap.entries()) {
    const macInfo = classifyMacAddress(mac);
    const openPorts = [];
    const targetMacBytes = macToBytes(mac);

    const probes = await Promise.all(COMMON_PORTS.map((spec) => probeTcpPort(ip, spec)));
    for (const res of probes) {
      if (!res.open) continue;
      const bannerPreview = res.responseBytes.toString('utf8').split(/\r?\n/)[0]?.slice(0, 90) || '';
      openPorts.push({
        port: res.port,
        service: res.service,
        rttMs: res.rttMs,
        banner: bannerPreview
      });

      sportCounter += 1;
      const sport = sportCounter;
      pushFrame(makeTcpFrame(myMacBytes, targetMacBytes, localIp, ip, sport, res.port, 1000, 0, 0x02), 0.001);
      pushFrame(makeTcpFrame(targetMacBytes, myMacBytes, ip, localIp, res.port, sport, 5000, 1001, 0x12), 0.001);
      pushFrame(makeTcpFrame(myMacBytes, targetMacBytes, localIp, ip, sport, res.port, 1001, 5001, 0x10), 0.0005);

      const spec = COMMON_PORTS.find((p) => p.port === res.port);
      let reqLen = 0;
      if (spec?.probe) {
        const reqBuf = Buffer.from(spec.probe.replace(/\{ip\}/g, ip));
        reqLen = reqBuf.length;
        pushFrame(makeTcpFrame(myMacBytes, targetMacBytes, localIp, ip, sport, res.port, 1001, 5001, 0x18, reqBuf), 0.001);
      }
      if (res.responseBytes?.length) {
        pushFrame(makeTcpFrame(targetMacBytes, myMacBytes, ip, localIp, res.port, sport, 5001, 1001 + reqLen, 0x18, res.responseBytes), 0.002);
      }
    }

    const portNums = openPorts.map((p) => p.port);
    let risk = 'low';
    if (portNums.includes(23) || portNums.includes(21) || portNums.includes(7547)) risk = 'critical';
    else if (portNums.includes(3000) || portNums.includes(5432)) risk = 'high';
    else if (portNums.includes(445) || portNums.includes(3389) || portNums.includes(8080)) risk = 'medium';

    let category = macInfo.category;
    if (ip === gateway || portNums.includes(7547) || (portNums.includes(23) && portNums.includes(80))) {
      category = 'router';
    } else if (openPorts.length > 0 && category === 'mobile') {
      category = 'pc';
    }

    let roleLabel = `${macInfo.vendor}`;
    if (ip === localIp) roleLabel = `Sua Máquina (${primary.interfaceName} • ${macInfo.vendor})`;
    else if (ip === gateway) roleLabel = `Gateway Padrão / Roteador (${macInfo.vendor})`;
    else if (category === 'router') roleLabel = `Roteador / CPE (${macInfo.vendor})`;
    else if (category === 'mobile') roleLabel = `Smartphone / Mobile (${macInfo.vendor})`;
    else if (portNums.includes(3000) || portNums.includes(80)) roleLabel = `Servidor Web / Aplicações (${macInfo.vendor})`;
    else roleLabel = `Estação / Computador (${macInfo.vendor})`;

    discoveredHosts.push({
      ip,
      mac: macInfo.mac,
      vendor: macInfo.vendor,
      isRandomizedMac: macInfo.isRandomized,
      isLocalHost: ip === localIp,
      isGateway: ip === gateway,
      category,
      risk,
      role: roleLabel,
      openPorts,
      displayFilter: `ip.addr == ${ip}`
    });
  }

  discoveredHosts.sort((a, b) => {
    const lastA = Number(a.ip.split('.')[3]) || 0;
    const lastB = Number(b.ip.split('.')[3]) || 0;
    return lastA - lastB;
  });

  const filename = `radar-lan-${new Date().toISOString().replace(/[:.]/g, '-')}.pcap`;
  const pcapPath = path.join(captureDir, filename);
  await writeFile(pcapPath, buildPcapBuffer(frames));

  return {
    filename,
    pcapPath,
    subnet: `${subnetPrefix}.0/24`,
    localNetwork: primary,
    hosts: discoveredHosts,
    packetCount: frames.length
  };
}
