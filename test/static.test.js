import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

async function readAllReactViewSources() {
  const files = [
    '../client/src/App.tsx',
    '../client/src/components/drawers/EvidenceDrawer.tsx',
    '../client/src/components/charts/TrafficTimelineChart.tsx'
  ];
  const contents = await Promise.all(
    files.map((rel) => readFile(new URL(rel, import.meta.url), 'utf8'))
  );
  return contents.join('\n');
}

test('a interface começa sem alegações e oferece captura real e radar', async () => {
  const src = await readAllReactViewSources();
  assert.match(src, /AGUARDANDO CAPTURA/);
  assert.match(src, /Iniciar captura real/);
  assert.match(src, /Nova análise/);
  assert.doesNotMatch(src, /Possível varredura SYN/);
});

test('o cliente não faz afirmação de incidente sem qualificação', async () => {
  const src = await readAllReactViewSources();
  assert.match(src, /Candidato — requer validação/);
  assert.match(src, /nenhuma captura foi analisada/i);
});

test('a interface distingue tempo relativo de horário do relógio', async () => {
  const src = await readAllReactViewSources();
  assert.match(src, /T\+\$\{Math\.round\(value\)\}s/);
});

test('uma análise sem alertas não é confundida com ausência de análise', async () => {
  const src = await readAllReactViewSources();
  assert.match(src, /Nenhum alerta acionável nesta captura/);
  assert.match(src, /Isso não comprova que toda a rede esteja segura/);
});

test('oferece monitoramento contínuo com limitação passiva explícita', async () => {
  const src = await readAllReactViewSources();
  assert.match(src, /Dispositivos observados agora/);
  assert.match(src, /Janela móvel de 30 segundos/);
  assert.match(src, /dispositivos silenciosos.*podem não aparecer/i);
});
