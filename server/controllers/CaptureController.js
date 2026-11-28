import { readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { captureProgress, mapAnalysisProgress } from '../models/CaptureJobModel.js';
import { analyzeCapture } from '../services/AnalysisService.js';
import { errorMessage } from './HealthController.js';

export class CaptureController {
  constructor({ mcp, jobStore, captureDir, analyzer = analyzeCapture }) {
    this.mcp = mcp;
    this.jobStore = jobStore;
    this.captureDir = captureDir;
    this.analyzer = analyzer;
  }

  async finishAnalysis(job, pcapFile, radarContext = null) {
    const result = await this.analyzer(
      this.mcp,
      pcapFile,
      (progress, stage) => {
        this.jobStore.update(job.id, {
          progress: mapAnalysisProgress(progress, job.origin),
          stage
        });
      },
      radarContext
    );
    this.jobStore.update(job.id, {
      status: 'complete',
      progress: 100,
      stage: 'Análise concluída',
      completedAt: new Date().toISOString(),
      result: {
        ...result,
        captureFilename: path.basename(pcapFile)
      }
    });
  }

  listCaptures = async (_request, response) => {
    try {
      const entries = await readdir(this.captureDir);
      const files = [];
      for (const name of entries) {
        if (!/\.(pcap|pcapng|cap)$/i.test(name)) continue;
        const fullPath = path.join(this.captureDir, name);
        const info = await stat(fullPath);
        files.push({
          filename: name,
          bytes: info.size,
          updatedAt: info.mtime.toISOString()
        });
      }
      files.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      response.json({ captures: files });
    } catch (error) {
      response.status(500).json({ error: error.message });
    }
  };

  createCaptureAnalysis = async (request, response) => {
    let targetPath = null;
    let displayName = null;
    let byteSize = null;

    if (request.file) {
      targetPath = request.file.path;
      displayName = request.file.originalname;
      byteSize = request.file.size;
    } else if (typeof request.body?.filename === 'string') {
      const safeName = path.basename(request.body.filename);
      const candidate = path.join(this.captureDir, safeName);
      if (existsSync(candidate)) {
        const info = await stat(candidate);
        targetPath = candidate;
        displayName = safeName;
        byteSize = info.size;
      }
    }

    if (!targetPath) {
      return response.status(400).json({ error: 'Envie um arquivo .pcap, .pcapng ou .cap válido.' });
    }

    const job = this.jobStore.create({ name: displayName, bytes: byteSize, origin: 'upload' });
    response.status(202).json(job);

    queueMicrotask(async () => {
      try {
        this.jobStore.update(job.id, { status: 'running', progress: 2, stage: 'Iniciando Wireshark MCP' });
        await this.finishAnalysis(job, targetPath);
      } catch (error) {
        this.jobStore.update(job.id, {
          status: 'failed',
          progress: 100,
          stage: 'Falha na análise',
          error: error.message
        });
      }
    });
  };

  startLiveCapture = async (request, response) => {
    const { interface: captureInterface, durationSeconds = 30, captureFilter = '', consent } = request.body ?? {};
    const duration = Number(durationSeconds);

    if (consent !== true) {
      return response.status(400).json({ error: 'Confirme que você tem autorização para capturar esta rede.' });
    }
    if (typeof captureInterface !== 'string' || !captureInterface.trim() || captureInterface.length > 300) {
      return response.status(400).json({ error: 'Selecione uma interface de rede válida.' });
    }
    if (!Number.isInteger(duration) || duration < 5 || duration > 300) {
      return response.status(400).json({ error: 'A duração deve estar entre 5 e 300 segundos.' });
    }
    if (typeof captureFilter !== 'string' || captureFilter.length > 512) {
      return response.status(400).json({ error: 'O filtro BPF deve ter no máximo 512 caracteres.' });
    }
    if (this.jobStore.hasActiveLiveCapture()) {
      return response.status(409).json({ error: 'Já existe uma captura ao vivo em andamento.' });
    }

    try {
      await this.mcp.connect();
      if (!this.mcp.hasTool('wireshark_capture')) {
        return response.status(503).json({ error: 'O Wireshark MCP precisa ser iniciado com o perfil full.' });
      }
    } catch (error) {
      return response.status(503).json({ error: `Wireshark MCP indisponível: ${error.message}` });
    }

    const filename = `live-${new Date().toISOString().replace(/[:.]/g, '-')}.pcapng`;
    const outputFile = path.join(this.captureDir, filename);
    const job = this.jobStore.create({
      name: filename,
      origin: 'live',
      capture: { interface: captureInterface, durationSeconds: duration, captureFilter: captureFilter.trim() }
    });
    response.status(202).json(job);

    queueMicrotask(async () => {
      try {
        const captureStartedAt = Date.now();
        this.jobStore.update(job.id, {
          status: 'running',
          progress: 3,
          stage: `Capturando tráfego · ${duration}s restantes`
        });
        const captureTimer = setInterval(() => {
          const elapsedMs = Date.now() - captureStartedAt;
          const remaining = Math.max(0, Math.ceil(duration - elapsedMs / 1000));
          this.jobStore.update(job.id, {
            progress: captureProgress(elapsedMs, duration),
            stage: `Capturando tráfego · ${remaining}s restantes`
          });
        }, 1000);

        let captureResult;
        try {
          captureResult = await this.mcp.call(
            'wireshark_capture',
            {
              interface: captureInterface.trim(),
              output_file: outputFile,
              duration_seconds: duration,
              packet_count: 0,
              capture_filter: captureFilter.trim(),
              ring_buffer: ''
            },
            (duration + 20) * 1000
          );
        } finally {
          clearInterval(captureTimer);
        }

        if (captureResult?.success === false) {
          throw new Error(errorMessage(captureResult, 'Falha desconhecida na captura.'));
        }
        this.jobStore.update(job.id, { progress: 10, stage: 'Captura concluída; iniciando análise' });
        await this.finishAnalysis(job, outputFile);
      } catch (error) {
        this.jobStore.update(job.id, {
          status: 'failed',
          progress: 100,
          stage: 'Falha na captura ou análise',
          error: error.message
        });
      }
    });
  };
}
