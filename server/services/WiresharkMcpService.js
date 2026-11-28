import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { existsSync } from 'node:fs';
import path from 'node:path';

const DEFAULT_ARGS = ['serve', '--profile', 'full'];

function splitArgs(value) {
  if (!value) return DEFAULT_ARGS;
  return value.match(/(?:[^\s"]+|"[^"]*")+/g)?.map((item) => item.replace(/^"|"$/g, '')) ?? DEFAULT_ARGS;
}

function parseTextResult(result) {
  if (result?.structuredContent && typeof result.structuredContent === 'object') {
    return result.structuredContent;
  }

  const text = (result?.content ?? [])
    .filter((item) => item.type === 'text')
    .map((item) => item.text)
    .join('\n');

  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { success: !result?.isError, data: text };
  }
}

export function configureWindowsWiresharkEnv(captureDir) {
  if (captureDir) {
    process.env.WIRESHARK_MCP_ALLOWED_DIRS ||= captureDir;
  }
  if (process.platform === 'win32') {
    const suiteDir = path.join(process.env.ProgramFiles || process.env.PROGRAMFILES || 'C:\\Program Files', 'Wireshark');
    const suiteTools = {
      WIRESHARK_MCP_TSHARK_PATH: 'tshark.exe',
      WIRESHARK_MCP_DUMPCAP_PATH: 'dumpcap.exe',
      WIRESHARK_MCP_CAPINFOS_PATH: 'capinfos.exe',
      WIRESHARK_MCP_MERGECAP_PATH: 'mergecap.exe',
      WIRESHARK_MCP_EDITCAP_PATH: 'editcap.exe',
      WIRESHARK_MCP_TEXT2PCAP_PATH: 'text2pcap.exe'
    };
    for (const [variable, executable] of Object.entries(suiteTools)) {
      const executablePath = path.join(suiteDir, executable);
      if (!process.env[variable] && existsSync(executablePath)) {
        process.env[variable] = executablePath;
      }
    }
    if (existsSync(suiteDir) && !(process.env.PATH || '').includes(suiteDir)) {
      process.env.PATH = `${suiteDir};${process.env.PATH || ''}`;
    }
  }
}

export class WiresharkMcpService {
  #client;
  #transport;
  #connecting;
  #tools = [];

  get connected() {
    return Boolean(this.#client && this.#transport);
  }

  get toolCount() {
    return this.#tools.length;
  }

  async connect() {
    if (this.connected) return;
    if (this.#connecting) return this.#connecting;

    this.#connecting = (async () => {
      const command = process.env.WIRESHARK_MCP_COMMAND || 'wireshark-mcp';
      const args = splitArgs(process.env.WIRESHARK_MCP_ARGS);
      const client = new Client({ name: 'painel-lan-mcp', version: '1.0.0' });
      const transport = new StdioClientTransport({
        command,
        args,
        env: {
          ...process.env,
          WIRESHARK_MCP_ALLOWED_DIRS: process.env.WIRESHARK_MCP_ALLOWED_DIRS
        }
      });

      try {
        await client.connect(transport);
        const response = await client.listTools();
        this.#client = client;
        this.#transport = transport;
        this.#tools = response.tools ?? [];
      } catch (error) {
        await transport.close().catch(() => {});
        throw error;
      } finally {
        this.#connecting = null;
      }
    })();

    return this.#connecting;
  }

  hasTool(name) {
    return this.#tools.some((tool) => tool.name === name);
  }

  async call(name, args, timeoutMs = 90_000) {
    await this.connect();
    if (!this.hasTool(name)) {
      return { success: false, skipped: true, error: `Ferramenta ${name} não disponível neste perfil.` };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const result = await this.#client.callTool(
        { name, arguments: args },
        { signal: controller.signal }
      );
      return parseTextResult(result);
    } finally {
      clearTimeout(timer);
    }
  }

  async close() {
    await this.#client?.close().catch(() => {});
    this.#client = undefined;
    this.#transport = undefined;
    this.#tools = [];
  }
}
