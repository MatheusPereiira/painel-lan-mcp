import express from 'express';
import multer from 'multer';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { JobStore } from './models/CaptureJobModel.js';
import { HealthController } from './controllers/HealthController.js';
import { CaptureController } from './controllers/CaptureController.js';
import { RadarController } from './controllers/RadarController.js';
import { JobController } from './controllers/JobController.js';
import { PacketController } from './controllers/PacketController.js';
import { createApiRouter } from './routes/apiRoutes.js';

export function createApp({
  mcp,
  captureDir,
  distDir,
  maxCaptureMb = Number(process.env.MAX_CAPTURE_MB || 500),
  analyzer,
  radarRunner
}) {
  const app = express();
  const jobStore = new JobStore();

  const healthController = new HealthController({ mcp });
  const captureController = new CaptureController({ mcp, jobStore, captureDir, analyzer });
  const radarController = new RadarController({
    mcp,
    jobStore,
    captureDir,
    captureController,
    radarRunner
  });
  const jobController = new JobController({ jobStore });
  const packetController = new PacketController({ mcp, captureDir });

  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.use(
    '/api',
    createApiRouter({
      healthController,
      captureController,
      radarController,
      jobController,
      packetController,
      captureDir,
      maxCaptureMb
    })
  );

  if (distDir && existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get("/{*splat}", (request, response, next) => {
      if (request.path.startsWith('/api')) return next();
      response.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use((error, _request, response, _next) => {
    if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
      return response.status(413).json({ error: `A captura ultrapassa o limite de ${maxCaptureMb} MiB.` });
    }
    console.error(error);
    response.status(500).json({ error: 'Não foi possível processar a solicitação.' });
  });

  return { app, jobStore };
}
