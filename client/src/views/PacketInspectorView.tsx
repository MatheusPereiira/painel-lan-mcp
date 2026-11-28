import React, { useEffect, useState } from 'react';
import { PacketRow } from '../types/models';

interface Props {
  captureFilename: string | null;
  initialFilter?: string;
  initialFrame?: number | null;
  onToast: (msg: string) => void;
}

const QUICK_FILTERS = [
  { label: 'Todos', filter: '' },
  { label: 'ARP Replies (L2)', filter: 'arp.opcode == 2' },
  { label: 'Telnet (:23)', filter: 'telnet' },
  { label: 'FTP (:21)', filter: 'ftp' },
  { label: 'HTTP', filter: 'http' },
  { label: 'Portas Abertas (SYN-ACK)', filter: 'tcp.flags.syn == 1 && tcp.flags.ack == 1' }
];

export const PacketInspectorView: React.FC<Props> = ({
  captureFilename,
  initialFilter = '',
  initialFrame = null,
  onToast
}) => {
  const [filterInput, setFilterInput] = useState(initialFilter);
  const [appliedFilter, setAppliedFilter] = useState(initialFilter);
  const [packets, setPackets] = useState<PacketRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedFrame, setSelectedFrame] = useState<number | null>(initialFrame);
  const [frameDetails, setFrameDetails] = useState<any>(null);
  const [streamContent, setStreamContent] = useState<string | null>(null);

  useEffect(() => {
    if (initialFilter !== undefined) {
      setFilterInput(initialFilter);
      setAppliedFilter(initialFilter);
    }
    if (initialFrame) {
      setSelectedFrame(initialFrame);
    }
  }, [initialFilter, initialFrame]);

  useEffect(() => {
    if (!captureFilename) return;
    let active = true;
    setLoading(true);
    fetch(
      `/api/captures/${encodeURIComponent(captureFilename)}/packets?filter=${encodeURIComponent(
        appliedFilter
      )}&limit=100`
    )
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        const list = data.packets ?? [];
        setPackets(list);
        if (list.length > 0 && !selectedFrame) {
          setSelectedFrame(list[0].number);
        }
      })
      .catch((err) => onToast(err.message))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [captureFilename, appliedFilter]);

  useEffect(() => {
    if (!captureFilename || !selectedFrame) return;
    fetch(`/api/captures/${encodeURIComponent(captureFilename)}/packets/${selectedFrame}`)
      .then((r) => r.json())
      .then((data) => setFrameDetails(data))
      .catch(() => setFrameDetails(null));
  }, [captureFilename, selectedFrame]);

  const handleFollowStream = async () => {
    if (!captureFilename || !frameDetails?.layers?.tcp) return;
    const streamIdx = frameDetails.layers.tcp['tcp.stream'] ?? 0;
    try {
      const res = await fetch(
        `/api/captures/${encodeURIComponent(captureFilename)}/streams/tcp/${streamIdx}`
      );
      const data = await res.json();
      setStreamContent(data.content || 'Sem payload ASCII neste stream.');
    } catch (err: any) {
      onToast(err.message);
    }
  };

  if (!captureFilename) {
    return (
      <div className="rounded-xl border border-[var(--line)] bg-[#0b1727] p-6 text-center text-xs text-[#8ba1ba]">
        Nenhuma captura carregada no Inspetor de Pacotes. Execute o Radar da Rede Local ou envie um arquivo PCAP.
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-[var(--line)] bg-[#0b1727] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[10px] font-extrabold tracking-widest text-[#28d7d7] uppercase">
            INSPETOR FORENSE 3 PAINÉIS (TSHARK / WIRESHARK MCP)
          </p>
          <h2 className="text-base font-bold text-[#eef6ff]">
            Pacotes Dissecados — <span className="font-mono text-[#28d7d7]">{captureFilename}</span>
          </h2>
        </div>
        <div className="flex flex-wrap gap-1">
          {QUICK_FILTERS.map((qf) => (
            <button
              key={qf.label}
              type="button"
              onClick={() => {
                setFilterInput(qf.filter);
                setAppliedFilter(qf.filter);
              }}
              className={`px-2 py-1 rounded text-[11px] font-mono cursor-pointer transition ${
                appliedFilter === qf.filter
                  ? 'bg-[#2e8cff] text-white'
                  : 'bg-[#081523] text-[#8ba1ba] border border-[var(--line)] hover:text-white'
              }`}
            >
              {qf.label}
            </button>
          ))}
        </div>
      </div>

      {/* Wireshark Display Filter Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setAppliedFilter(filterInput.trim());
        }}
        className="flex items-center gap-2"
      >
        <div className="flex-1 flex items-center bg-[#050b14] border border-[#4bd49b]/40 rounded-lg px-3 py-1.5">
          <span className="text-xs font-mono text-[#4bd49b] mr-2">Filtro Wireshark:</span>
          <input
            type="text"
            value={filterInput}
            onChange={(e) => setFilterInput(e.target.value)}
            placeholder='ex.: telnet || ftp || http.response || ip.addr == 192.168.101.5'
            className="w-full bg-transparent text-xs font-mono text-[#eef6ff] focus:outline-none"
          />
        </div>
        <button
          type="submit"
          className="px-3.5 py-1.5 rounded-lg bg-[#2e8cff] hover:bg-[#247cf5] text-white text-xs font-semibold cursor-pointer"
        >
          Aplicar Filtro
        </button>
      </form>

      {/* Split Panes: Packet Table (Top/Left) & Dissected Frame Details (Bottom/Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* Pane 1: Packet List */}
        <div className="lg:col-span-7 rounded-lg border border-[var(--line)] bg-[#050b14] overflow-hidden">
          <div className="max-h-72 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs font-mono">
              <thead className="bg-[#0b1727] text-[#8ba1ba] sticky top-0">
                <tr>
                  <th className="py-1.5 px-2.5">No.</th>
                  <th className="py-1.5 px-2.5">Time</th>
                  <th className="py-1.5 px-2.5">Source</th>
                  <th className="py-1.5 px-2.5">Destination</th>
                  <th className="py-1.5 px-2.5">Proto</th>
                  <th className="py-1.5 px-2.5">Info</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[#8ba1ba]">
                      Consultando pacotes via Wireshark MCP…
                    </td>
                  </tr>
                ) : packets.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[#8ba1ba]">
                      Nenhum pacote corresponde ao filtro atual.
                    </td>
                  </tr>
                ) : (
                  packets.map((pkt) => {
                    const isSel = selectedFrame === pkt.number;
                    const isDanger = ['TELNET', 'FTP'].includes(pkt.protocol.toUpperCase());
                    return (
                      <tr
                        key={pkt.number}
                        onClick={() => {
                          setSelectedFrame(pkt.number);
                          setStreamContent(null);
                        }}
                        className={`cursor-pointer transition ${
                          isSel
                            ? 'bg-[#2e8cff]/25 text-white'
                            : isDanger
                            ? 'bg-[#ff5f6d]/10 text-[#ffadb5] hover:bg-[#ff5f6d]/20'
                            : 'hover:bg-white/5 text-[#cfe2f3]'
                        }`}
                      >
                        <td className="py-1 px-2.5 text-[#8ba1ba]">{pkt.number}</td>
                        <td className="py-1 px-2.5">{pkt.time}</td>
                        <td className="py-1 px-2.5">{pkt.source}</td>
                        <td className="py-1 px-2.5">{pkt.destination}</td>
                        <td className="py-1 px-2.5 font-bold">{pkt.protocol}</td>
                        <td className="py-1 px-2.5 truncate max-w-[240px]">{pkt.info}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Pane 2 & 3: Protocol Tree & Stream Follow */}
        <div className="lg:col-span-5 rounded-lg border border-[var(--line)] bg-[#050b14] p-3 flex flex-col justify-between max-h-72 overflow-y-auto">
          {frameDetails ? (
            <div className="space-y-2 text-xs font-mono">
              <div className="flex items-center justify-between border-b border-[var(--line)] pb-1.5">
                <strong className="text-[#28d7d7]">
                  Frame #{frameDetails.frameNumber} — Camadas Dissecadas
                </strong>
                {frameDetails?.layers?.tcp && (
                  <button
                    type="button"
                    onClick={handleFollowStream}
                    className="px-2 py-0.5 rounded bg-[#8a6cff]/20 text-[#c5baff] border border-[#8a6cff]/40 text-[11px] cursor-pointer hover:bg-[#8a6cff]/30"
                  >
                    Follow TCP Stream #{frameDetails.layers.tcp['tcp.stream'] ?? 0}
                  </button>
                )}
              </div>

              {streamContent ? (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-[#ffb54a]">
                    <span>Reconstrução ASCII do Fluxo TCP:</span>
                    <button
                      type="button"
                      onClick={() => setStreamContent(null)}
                      className="underline cursor-pointer"
                    >
                      Voltar para Camadas
                    </button>
                  </div>
                  <pre className="p-2 rounded bg-[#07111f] border border-[var(--line)] text-[11px] text-[#4bd49b] whitespace-pre-wrap overflow-x-auto">
                    {streamContent}
                  </pre>
                </div>
              ) : (
                <pre className="text-[11px] text-[#cfe2f3] whitespace-pre-wrap overflow-x-auto leading-relaxed">
                  {JSON.stringify(frameDetails.layers, null, 2)}
                </pre>
              )}
            </div>
          ) : (
            <div className="py-10 text-center text-xs text-[#8ba1ba]">
              Selecione um pacote na tabela ao lado para inspecionar suas camadas L2/L3/L4/L7.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
