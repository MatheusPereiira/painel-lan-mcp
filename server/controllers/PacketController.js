import { existsSync } from 'node:fs';
import path from 'node:path';
import { queryFollowStream, queryPacketDetails, queryPacketList } from '../services/AnalysisService.js';

export class PacketController {
  constructor({ mcp, captureDir }) {
    this.mcp = mcp;
    this.captureDir = captureDir;
  }

  resolveSafeCapturePath(filename) {
    const safeName = path.basename(String(filename || ''));
    const resolved = path.resolve(this.captureDir, safeName);
    const allowedRoot = path.resolve(this.captureDir);
    if (!resolved.startsWith(allowedRoot) || !existsSync(resolved)) {
      return null;
    }
    return resolved;
  }

  getPacketList = async (request, response) => {
    const pcapFile = this.resolveSafeCapturePath(request.params.filename);
    if (!pcapFile) {
      return response.status(404).json({ error: 'Arquivo de captura não encontrado em data/captures.' });
    }
    try {
      const packets = await queryPacketList(this.mcp, pcapFile, {
        displayFilter: String(request.query.filter || ''),
        limit: Number(request.query.limit) || 80,
        offset: Number(request.query.offset) || 0
      });
      response.json({ packets, filter: String(request.query.filter || '') });
    } catch (error) {
      response.status(500).json({ error: error.message });
    }
  };

  getFrameDetails = async (request, response) => {
    const pcapFile = this.resolveSafeCapturePath(request.params.filename);
    if (!pcapFile) {
      return response.status(404).json({ error: 'Arquivo de captura não encontrado em data/captures.' });
    }
    try {
      const details = await queryPacketDetails(this.mcp, pcapFile, Number(request.params.frameNumber));
      response.json(details);
    } catch (error) {
      response.status(500).json({ error: error.message });
    }
  };

  getStream = async (request, response) => {
    const pcapFile = this.resolveSafeCapturePath(request.params.filename);
    if (!pcapFile) {
      return response.status(404).json({ error: 'Arquivo de captura não encontrado em data/captures.' });
    }
    try {
      const stream = await queryFollowStream(this.mcp, pcapFile, {
        protocol: request.params.protocol || 'tcp',
        streamIndex: Number(request.params.streamIndex) || 0
      });
      response.json(stream);
    } catch (error) {
      response.status(500).json({ error: error.message });
    }
  };
}
