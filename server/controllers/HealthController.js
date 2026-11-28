import { getLocalNetworkInfo, parseInterfaceList } from '../models/InterfaceModel.js';

export function errorMessage(value, fallback = 'Operação não concluída.') {
  if (typeof value === 'string') return value;
  const nested = value?.message ?? value?.error?.message ?? value?.data?.error?.message;
  if (nested) return String(nested);
  try {
    const serialized = JSON.stringify(value);
    return serialized && serialized !== '{}' ? serialized : fallback;
  } catch {
    return fallback;
  }
}

export class HealthController {
  constructor({ mcp }) {
    this.mcp = mcp;
  }

  getHealth = async (_request, response) => {
    const localNet = getLocalNetworkInfo();
    try {
      await this.mcp.connect();
      const captureAdvertised = this.mcp.hasTool('wireshark_capture');
      let canCapture = false;
      let captureError = null;
      if (captureAdvertised) {
        const probe = await this.mcp.call('wireshark_list_interfaces', {}, 15_000);
        const interfaces = probe?.success === false ? [] : parseInterfaceList(probe);
        canCapture = interfaces.length > 0;
        if (!canCapture) {
          captureError = errorMessage(probe, 'Nenhuma interface de captura foi encontrada (verifique o driver Npcap).');
        }
      }
      response.json({
        ok: true,
        mode: 'mcp',
        toolCount: this.mcp.toolCount,
        canCapture,
        captureAdvertised,
        captureError,
        activeRadarAvailable: true,
        localNetwork: localNet.primary
      });
    } catch (error) {
      response.json({
        ok: true,
        mode: 'demo',
        toolCount: 0,
        canCapture: false,
        activeRadarAvailable: true,
        localNetwork: localNet.primary,
        detail: error.message
      });
    }
  };

  getInterfaces = async (_request, response) => {
    const localNet = getLocalNetworkInfo();
    try {
      const result = await this.mcp.call('wireshark_list_interfaces', {}, 30_000);
      if (result?.success === false) {
        return response.status(503).json({
          error: errorMessage(result, 'Não foi possível listar interfaces de captura.'),
          osInterfaces: localNet.allInterfaces
        });
      }
      const interfaces = parseInterfaceList(result);
      response.json({ interfaces, osInterfaces: localNet.allInterfaces, raw: result?.data ?? result });
    } catch (error) {
      response.status(503).json({
        error: `Wireshark MCP indisponível: ${error.message}`,
        osInterfaces: localNet.allInterfaces
      });
    }
  };
}
