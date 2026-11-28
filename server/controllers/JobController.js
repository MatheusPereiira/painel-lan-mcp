export class JobController {
  constructor({ jobStore }) {
    this.jobStore = jobStore;
  }

  getJob = (request, response) => {
    const job = this.jobStore.get(request.params.id);
    if (!job) {
      return response.status(404).json({ error: 'Análise não encontrada.' });
    }
    response.json(job);
  };

  streamJobEvents = (request, response) => {
    const job = this.jobStore.get(request.params.id);
    if (!job) {
      return response.status(404).json({ error: 'Análise não encontrada.' });
    }

    response.setHeader('Content-Type', 'text/event-stream');
    response.setHeader('Cache-Control', 'no-cache');
    response.setHeader('Connection', 'keep-alive');

    const send = (payload) => {
      response.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    send(job);
    if (['complete', 'failed'].includes(job.status)) {
      return response.end();
    }

    const listener = (updated) => {
      send(updated);
      if (['complete', 'failed'].includes(updated.status)) {
        this.jobStore.off(`job:${job.id}`, listener);
        response.end();
      }
    };

    this.jobStore.on(`job:${job.id}`, listener);
    request.on('close', () => {
      this.jobStore.off(`job:${job.id}`, listener);
    });
  };
}
