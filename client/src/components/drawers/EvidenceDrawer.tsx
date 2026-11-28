import React from 'react';
import { Finding } from '../../types/models';

interface Props {
  finding: Finding | null;
  onClose: () => void;
  onInspectFrame?: (frameNum: number, filter?: string) => void;
  onCopy: (text: string, label: string) => void;
}

const SEVERITY_META: Record<string, { label: string; color: string }> = {
  critical: { label: 'CRÍTICO', color: '#ff4c64' },
  high: { label: 'ALTO', color: '#ff6f61' },
  medium: { label: 'MÉDIO', color: '#ffb54a' },
  low: { label: 'BAIXO', color: '#46b9e8' },
  informational: { label: 'INFO', color: '#7f93a8' }
};

export const EvidenceDrawer: React.FC<Props> = ({
  finding,
  onClose,
  onInspectFrame,
  onCopy
}) => {
  if (!finding) return null;

  const meta = SEVERITY_META[finding.severity] ?? SEVERITY_META.informational;
  const verdictLabel =
    finding.confidence === 'confirmed'
      ? 'Confirmado nos pacotes'
      : finding.confidence === 'unresolved'
      ? 'Não resolvido — falta contexto'
      : 'Candidato — requer validação';

  const firstEvidence = Array.isArray(finding.evidence) ? finding.evidence[0] : null;
  const frameVal =
    firstEvidence?.frame_numbers?.join(', ') ??
    firstEvidence?.frame_number ??
    firstEvidence?.frame ??
    firstEvidence?.frames ??
    'Ver captura';
  const firstFrameNum = Number(String(frameVal).split(',')[0].trim());

  return (
    <>
      <div
        onClick={onClose}
        className="fixed inset-0 z-40 bg-[#03080f]/60 backdrop-blur-[2px]"
      />
      <aside
        aria-label="Detalhes da evidência"
        className="fixed z-50 top-0 right-0 bottom-0 w-[min(540px,94vw)] overflow-y-auto p-7 border-l border-[var(--line-strong)] bg-gradient-to-br from-[#102137] to-[#071321] shadow-2xl space-y-5"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar painel"
          className="absolute top-5 right-5 w-8 h-8 rounded-lg border border-[var(--line)] bg-white/5 text-[#8ba1ba] hover:text-white cursor-pointer"
        >
          ×
        </button>

        <div>
          <p className="text-[11px] font-extrabold tracking-widest uppercase" style={{ color: meta.color }}>
            {finding.label || finding.category} · {meta.label}
          </p>
          <h2 className="text-xl font-bold text-[#eef6ff] mt-1 pr-8">{finding.title}</h2>
          {finding.mitreAttack?.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-2">
              {finding.mitreAttack.map((tech) => (
                <span
                  key={tech}
                  className="px-2 py-0.5 rounded text-[11px] font-mono bg-[#8a6cff]/15 text-[#c5baff] border border-[#8a6cff]/30"
                >
                  MITRE ATT&CK: {tech}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Verdict / Hypothesis Box */}
        <div className="flex flex-col p-3.5 rounded-lg border border-[#ffb54a]/25 bg-[#ffb54a]/10">
          <span className="text-[10px] font-extrabold tracking-widest text-[#ffb54a] uppercase">
            HIPÓTESE ATUAL (RIGOR BLUE TEAM)
          </span>
          <strong className="text-sm text-[#eef6ff] my-1">{verdictLabel}</strong>
          <small className="text-xs text-[#8ba1ba]">
            O detector aponta um padrão técnico nos pacotes; o contexto operacional define a intenção.
          </small>
        </div>

        {/* Observed Evidence Grid */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#8ba1ba]">
              1. Evidência Observada nos Pacotes
            </h3>
            {Number.isFinite(firstFrameNum) && firstFrameNum > 0 && onInspectFrame && (
              <button
                type="button"
                onClick={() => {
                  onInspectFrame(firstFrameNum, finding.displayFilter);
                  onClose();
                }}
                className="px-2.5 py-1 rounded bg-[#2e8cff]/20 hover:bg-[#2e8cff]/30 text-[#28d7d7] border border-[#28d7d7]/30 text-xs font-medium cursor-pointer"
              >
                🔍 Abrir Frame #{firstFrameNum} no Inspetor
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="p-2.5 rounded-lg border border-[var(--line)] bg-white/[0.02]">
              <small className="text-[10px] text-[#8ba1ba] uppercase block">FRAMES</small>
              <strong className="font-mono text-[#eef6ff]">{String(frameVal)}</strong>
            </div>
            <div className="p-2.5 rounded-lg border border-[var(--line)] bg-white/[0.02]">
              <small className="text-[10px] text-[#8ba1ba] uppercase block">PROTOCOLO / CATEGORIA</small>
              <strong className="font-mono text-[#eef6ff]">
                {firstEvidence?.protocol || finding.category}
              </strong>
            </div>
            <div className="col-span-2 p-2.5 rounded-lg border border-[var(--line)] bg-white/[0.02]">
              <small className="text-[10px] text-[#8ba1ba] uppercase block">DESCRIÇÃO DA EVIDÊNCIA</small>
              <strong className="font-mono text-xs text-[#cfe2f3]">
                {firstEvidence?.description || firstEvidence?.value || finding.title}
              </strong>
            </div>
          </div>
        </section>

        {/* Wireshark Display Filter */}
        <section className="space-y-1.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#8ba1ba]">
            2. Filtro de Exibição do Wireshark
          </h3>
          <div className="relative p-3 pr-20 rounded-lg border border-[var(--line)] bg-[#050d17] overflow-x-auto">
            <code className="text-xs font-mono text-[#96ddff]">
              {finding.displayFilter || 'frame'}
            </code>
            <button
              type="button"
              onClick={() => onCopy(finding.displayFilter || 'frame', 'Filtro Wireshark copiado!')}
              className="absolute top-2 right-2 px-2.5 py-1 rounded border border-[var(--line)] bg-[#0d1b2c] text-xs text-[#8ba1ba] hover:text-white cursor-pointer"
            >
              Copiar
            </button>
          </div>
        </section>

        {/* TShark CLI Command */}
        <section className="space-y-1.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#8ba1ba]">
            3. Comando tshark Equivalente
          </h3>
          <div className="relative p-3 pr-20 rounded-lg border border-[var(--line)] bg-[#050d17] overflow-x-auto">
            <code className="text-xs font-mono text-[#4bd49b] whitespace-pre-wrap break-all">
              {finding.reproduce || `tshark -r captura.pcap -Y "${finding.displayFilter || 'frame'}"`}
            </code>
            <button
              type="button"
              onClick={() =>
                onCopy(
                  finding.reproduce || `tshark -r captura.pcap -Y "${finding.displayFilter || 'frame'}"`,
                  'Comando tshark copiado!'
                )
              }
              className="absolute top-2 right-2 px-2.5 py-1 rounded border border-[var(--line)] bg-[#0d1b2c] text-xs text-[#8ba1ba] hover:text-white cursor-pointer"
            >
              Copiar
            </button>
          </div>
        </section>

        {/* Impact & Mitigation */}
        <section className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#8ba1ba]">
            4. Impacto e Mitigação na Infraestrutura
          </h3>
          <p className="text-xs text-[#cfe2f3] leading-relaxed">
            {finding.impact ||
              'Avalie o impacto operacional no contexto da sub-rede local antes de aplicar bloqueios.'}
          </p>
          <ul className="list-disc pl-5 space-y-1 text-xs text-[#8ba1ba]">
            {(finding.mitigation || [
              'Valide os pacotes indicados no Wireshark.',
              'Restrinja portas administrativas via Firewall/ACL.'
            ]).map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </section>
      </aside>
    </>
  );
};
