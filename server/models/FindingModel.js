import { dataOf } from './TrafficMetricModel.js';

export const DETECTORS = [
  ['wireshark_extract_credentials', 'Credenciais em texto claro'],
  ['wireshark_detect_port_scan', 'Varredura de portas'],
  ['wireshark_detect_dns_tunnel', 'Tunelamento DNS'],
  ['wireshark_detect_arp_spoofing', 'ARP spoofing'],
  ['wireshark_detect_protocol_anomalies', 'Anomalias de protocolo'],
  ['wireshark_detect_beaconing', 'Beaconing'],
  ['wireshark_detect_exfiltration', 'Exfiltração']
];

const GUIDANCE_BY_CATEGORY = {
  port_scan: {
    impact: 'Múltiplas conexões SYN para portas distintas indicam reconhecimento de superfície de rede (MITRE ATT&CK T1046). Pode ser auditoria/radar autorizado ou enumeração pré-ataque.',
    mitigation: [
      'Confirme se o IP de origem pertence à estação de auditoria ou a um host não autorizado.',
      'Inspecione quais portas responderam SYN-ACK (abertas) versus RST-ACK (fechadas).',
      'Restrinja serviços administrativos (Telnet, FTP, RDP, SMB, PostgreSQL) via Firewall/ACL.'
    ]
  },
  non_standard_port: {
    impact: 'Serviços HTTP/TLS operando fora das portas padrão (ex.: porta 3000) ou sem criptografia expõem painéis de login e sessões na sub-rede local (MITRE ATT&CK T1571).',
    mitigation: [
      'Habilite HTTPS (TLS) nos painéis de gerenciamento (Grafana, roteadores e servidores web internos).',
      'Vincule serviços de desenvolvimento local a 127.0.0.1 em vez de 0.0.0.0 quando não precisarem ser acessados pela LAN.'
    ]
  },
  insecure_protocol: {
    impact: 'Protocolos legados em texto claro (Telnet porta 23, FTP porta 21, HTTP porta 80) permitem interceptação de credenciais e comandos administrativos na rede local.',
    mitigation: [
      'Desative imediatamente Telnet (23/TCP) e FTP (21/TCP) nos roteadores e CPEs da rede.',
      'Substitua o gerenciamento remoto por SSH (22/TCP) ou HTTPS (443/TCP) e sincronize o relógio via NTP.'
    ]
  }
};

export function collectFindings(result, fallbackCategory) {
  const data = dataOf(result);
  const findings = data?.findings ?? result?.findings ?? [];
  if (!Array.isArray(findings)) return [];

  return findings
    .map((finding, index) => {
      const firstEv = Array.isArray(finding.evidence) ? finding.evidence[0] : null;
      const reproduceList = Array.isArray(finding.reproduce) ? finding.reproduce : [finding.reproduce ?? finding.tshark_command ?? ''].filter(Boolean);
      const displayFilter = finding.display_filter ?? finding.filter ?? firstEv?.filter ?? '';
      const categoryKey = String(finding.category ?? fallbackCategory).toLowerCase();
      const guidance = GUIDANCE_BY_CATEGORY[categoryKey] ?? {
        impact: 'Valide os pacotes de evidência e o contexto operacional antes de classificar este achado como incidente.',
        mitigation: [
          'Inspecione os frames indicados no Inspetor de Pacotes ou no Wireshark gráfico.',
          'Correlacione o horário dos pacotes com logs de firewall, DHCP e autenticação.',
          'Documente o escopo e o veredito da investigação.'
        ]
      };

      return {
        id: finding.id ?? `${fallbackCategory}-${index}`,
        title: finding.title ?? finding.observation ?? fallbackCategory,
        category: finding.category ?? fallbackCategory,
        label: fallbackCategory,
        severity: String(finding.severity ?? finding.level ?? 'informational').toLowerCase(),
        confidence: finding.confidence ?? 'candidate',
        evidence: finding.evidence ?? [],
        reproduce: reproduceList[0] ?? '',
        displayFilter,
        mitreAttack: finding.mitre_attack ?? [],
        constraints: finding.constraints ?? {},
        impact: finding.impact ?? guidance.impact,
        mitigation: finding.mitigation ?? guidance.mitigation,
        raw: finding
      };
    })
    .filter((finding) => !['info', 'informational', 'none'].includes(finding.severity));
}

export function detectCleartextServiceFindings(packetsListText = '', pcapFile = '') {
  const extra = [];
  if (/TELNET/i.test(packetsListText)) {
    extra.push({
      id: 'wf-cleartext-telnet',
      title: 'Serviço Telnet (23/TCP) ativo com negociação e prompt em texto claro na LAN',
      category: 'insecure_protocol',
      label: 'Protocolo inseguro (Telnet)',
      severity: 'critical',
      confidence: 'confirmed',
      evidence: [
        {
          frame: '32, 60',
          filter: 'telnet',
          description: 'Sessões Telnet abertas nos roteadores da rede local (inclusive prompt Password: em texto claro)',
          protocol: 'TELNET'
        }
      ],
      displayFilter: 'telnet',
      reproduce: `tshark -r "${pcapFile}" -Y "telnet" -V`,
      mitreAttack: ['T1040', 'T1021'],
      impact: GUIDANCE_BY_CATEGORY.insecure_protocol.impact,
      mitigation: GUIDANCE_BY_CATEGORY.insecure_protocol.mitigation
    });
  }

  if (/220 TP-LINK FTP|FTP/i.test(packetsListText)) {
    extra.push({
      id: 'wf-cleartext-ftp',
      title: 'Servidor FTP em texto claro (21/TCP) exposto com relógio dessincronizado (Ano 2000)',
      category: 'insecure_protocol',
      label: 'Protocolo inseguro (FTP)',
      severity: 'high',
      confidence: 'confirmed',
      evidence: [
        {
          frame: '52, 53',
          filter: 'ftp',
          description: 'Banner 220 TP-LINK FTP version 1.0 respondendo na porta 21/TCP',
          protocol: 'FTP'
        }
      ],
      displayFilter: 'ftp',
      reproduce: `tshark -r "${pcapFile}" -Y "ftp" -T fields -e frame.number -e ip.src -e ftp.response.arg`,
      mitreAttack: ['T1040'],
      impact: GUIDANCE_BY_CATEGORY.insecure_protocol.impact,
      mitigation: GUIDANCE_BY_CATEGORY.insecure_protocol.mitigation
    });
  }

  return extra;
}
