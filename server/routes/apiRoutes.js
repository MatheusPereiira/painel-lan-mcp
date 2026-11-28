import express from 'express';
import multer from 'multer';
import crypto from 'node:crypto';

export function createApiRouter({
  healthController,
  captureController,
  radarController,
  jobController,
  packetController,
  captureDir,
  maxCaptureMb = 500
}) {
  const router = express.Router();

  const storage = multer.diskStorage({
    destination: captureDir,
    filename: (_request, file, callback) => {
      const clean = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
      callback(null, `${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${clean}`);
    }
  });

  const upload = multer({
    storage,
    limits: { fileSize: maxCaptureMb * 1024 * 1024 },
    fileFilter: (_request, file, callback) => {
      callback(null, /\.(pcap|pcapng|cap)$/i.test(file.originalname));
    }
  });

  router.get('/health', healthController.getHealth);
  router.get('/interfaces', healthController.getInterfaces);

  router.get('/captures', captureController.listCaptures);
  router.post('/captures', upload.single('capture'), captureController.createCaptureAnalysis);
  router.post('/live-captures', captureController.startLiveCapture);

  router.post('/live-monitor/snapshots', radarController.createSnapshot);
  router.post('/radar/scan', radarController.startActiveRadar);

  router.get('/jobs/:id', jobController.getJob);
  router.get('/jobs/:id/events', jobController.streamJobEvents);

  router.get('/captures/:filename/packets', packetController.getPacketList);
  router.get('/captures/:filename/packets/:frameNumber', packetController.getFrameDetails);
  router.get('/captures/:filename/streams/:protocol/:streamIndex', packetController.getStream);

  return router;
}
