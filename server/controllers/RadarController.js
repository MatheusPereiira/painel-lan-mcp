import crypto from 'node:crypto';
import { unlink } from 'node:fs/promises';
import path from 'node:path';
import { extractObservedDevices } from '../models/DeviceModel.js';
import { runActiveLanRadar } from '../services/RadarLanService.js';
import { errorMessage } from './HealthController.js';

export class RadarController {
  constructor({ mcp, jobStore, captureDir, captureController, radarRunner = runActiveLanRadar }) {
    this.mcp = mcp;
    this.jobStore = jobStore;
    this.captureDir = captureDir;
    this.captureController = captureController;
    this.radarRunner = radarRunner;
  }

  createSnapshot = async (request, response) => {
    const { interface: captureInterface, durationSeconds = 5, consent } = request.body ?? {};
    const duration = Number(durationSeconds);
    if (consent !== true) {
      return response.status(400).json({ error: 'Confirme a autorização para monitorar esta interface.' });
    }
    if (typeof captureInterface !== 'string' || !captureInterface.trim() || captureInterface.length > 300) {
      return response.status(400).json({ error: 'Selecione uma interface de rede válida.' });
    }
    if (!Number.isInteger(duration) || duration < 3 || duration > 10) {
      return response.status(400).json({ error: 'A janela ao vivo deve ter entre 3 e 10 segundos.' });
    }
    if (this.jobStore.hasActiveLiveCapture()) {
      return response.status(409).json({ error: 'Já existe uma captura em andamento.' });
    }

    try {
      await this.mcp.connect();
      if (!this.mcp.hasTool('wireshark_capture')) {
        return response.status(503).json({ error: 'Captura ao vivo indisponível.' });
      }
    } catch (error) {
      return response.status(503).json({ error: `Wireshark MCP indisponível: ${error.message}` });
    }

    const filename = `monitor-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.pcapng`;
    const outputFile = path.join(this.captureDir, filename);
    const job = this.jobStore.create({
      name: filename,
      origin: 'monitor',
      capture: { interface: captureInterface, durationSeconds: duration }
    });
    response.status(202).json(job);

    queueMicrotask(async () => {
      try {
        this.jobStore.update(job.id, {
          status: 'running',
          progress: 5,
          stage: `Observando dispositivos por ${duration}s`
        });
        const captureResult = await this.mcp.call(
          'wireshark_capture',
          {
            interface: captureInterface.trim(),
            output_file: outputFile,
            duration_seconds: duration,
            packet_count: 0,
            capture_filter: '',
            ring_buffer: ''
          },
          (duration + 20) * 1000
        );
        if (captureResult?.success === false) {
          throw new Error(errorMessage(captureResult, 'Falha na captura do monitor.'));
        }
        this.jobStore.update(job.id, { progress: 70, stage: 'Contabilizando dispositivos observados' });
        const aggregate = await this.mcp.call(
          'wireshark_aggregate',
          { pcap_file: outputFile, group_by: 'ip.addr', top_k: 200 },
          45_000
        );
        if (aggregate?.success === false) {
          throw new Error(errorMessage(aggregate, 'Falha ao contabilizar dispositivos.'));
        }
        this.jobStore.update(job.id, {
          status: 'complete',
          progress: 100,
          stage: 'Snapshot concluído',
          completedAt: new Date().toISOString(),
          result: {
            observedAt: new Date().toISOString(),
            windowSeconds: duration,
            devices: extractObservedDevices(aggregate)
          }
        });
      } catch (error) {
        this.jobStore.update(job.id, {
          status: 'failed',
          progress: 100,
          stage: 'Falha no monitor ao vivo',
          error: error.message
        });
      } finally {
        await unlink(outputFile).catch(() => {});
      }
    });
  };

  startActiveRadar = async (request, response) => {
    const { consent } = request.body ?? {};
    if (consent !== true) {
      return response.status(400).json({ error: 'Confirme que você tem autorização para executar o Radar na rede local.' });
    }
    if (this.jobStore.hasActiveLiveCapture()) {
      return response.status(409).json({ error: 'Já existe uma captura ou varredura em andamento.' });
    }

    const job = this.jobStore.create({
      name: 'Radar Ativo da Rede Local (L2/L3/L4)',
      origin: 'radar'
    });
    response.status(202).json(job);

    queueMicrotask(async () => {
      try {
        this.jobStore.update(job.id, {
          status: 'running',
          progress: 3,
          stage: 'Iniciando Radar Ativo da Sub-rede Local'
        });

        const radarData = await this.radarRunner({
          captureDir: this.captureDir,
          onProgress: (progress, stage) => {
            this.jobStore.update(job.id, { progress, stage });
          }
        });

        this.jobStore.update(job.id, {
          name: radarData.filename,
          progress: 10,
          stage: `Radar encontrou ${radarData.hosts.length} ativos; analisando pacotes no Wireshark MCP`
        });

        await this.captureController.finishAnalysis(job, radarData.pcapPath, radarData);
      } catch (error) {
        this.jobStore.update(job.id, {
          status: 'failed',
          progress: 100,
          stage: 'Falha no Radar da Rede Local',
          error: error.message
        });
      }
    });
  };
}
