# Levantamento de Requisitos — Sistema Web Local-First de Monitoramento e Forense de Redes (Node.js + React + Wireshark MCP)

## 1. Visão Geral do Produto e Análise do Repositório de Referência (`PAINEL_WSHARK`)

O repositório [sgalbiero/PAINEL_WSHARK](https://github.com/sgalbiero/PAINEL_WSHARK) (*Sentinela MCP — Observatório de Rede*) estabelece uma base conceitual sólida para um painel didático de **Blue Team e Forense de Redes** apoiado no servidor [Wireshark MCP](https://github.com/bx33661/Wireshark-MCP).

### 1.1. Pontos Fortes Extraídos do `PAINEL_WSHARK` (O que preservar e evoluir)
1. **Rigor Forense e Pedagógico ("Zero Alucinação"):**
   - A interface jamais inventa ataques fictícios quando nenhuma captura foi analisada; o estado inicial informa claramente *"AGUARDANDO CAPTURA"*.
   - Separação estrita entre **Observação (Fato nos pacotes)** e **Hipótese (Interpretação)**, classificando achados em três níveis de confiança:
     - `confirmed` (*Confirmado nos pacotes*)
     - `candidate` (*Candidato — requer validação*)
     - `unresolved` (*Não resolvido — falta contexto*)
   - Diferenciação clara entre ** captura analisada sem alertas** (*"Nenhum alerta acionável nesta captura — isso não comprova que toda a rede esteja segura"*) e **ausência de análise**.
2. **Tríade de Verificabilidade em Sala de Aula:**
   - Todo achado apresenta: **(1) Evidência** (frames, IPs, protocolo), **(2) Filtro de exibição do Wireshark** copiável, **(3) Comando `tshark` equivalente** copiável e **(4) Impacto, Mitigação e técnica MITRE ATT&CK**.
3. **Gateway Node.js Local-First (`127.0.0.1`):**
   - Comunicação com o processo `wireshark-mcp serve --profile full` via `@modelcontextprotocol/client` (`StdioClientTransport`).
   - Auto-detecção dos binários do Wireshark no Windows (`C:\Program Files\Wireshark\{tshark,dumpcap,capinfos,mergecap,editcap,text2pcap}.exe`).
   - Confinamento de arquivos gerados via `WIRESHARK_MCP_ALLOWED_DIRS` apontando para `data/captures/`.
4. **Consentimento Explícito para Captura ao Vivo:**
   - Checkbox obrigatório confirmando autorização antes de invocar `wireshark_capture` ou o monitor ao vivo.

---

### 1.2. Limitações e Gaps Identificados no `PAINEL_WSHARK` (O que o novo sistema Node.js + React resolverá)

| Área / Módulo | Como funciona hoje no `PAINEL_WSHARK` | Como funcionará no nosso sistema (Node.js + React) |
| :--- | :--- | :--- |
| **Stack de Frontend** | HTML estático + `public/app.js` monolítico (401 linhas) com manipulação manual de DOM. | **React 19 + Vite + TypeScript + Tailwind CSS**, componentizado, tipado, com estado reativo e animações fluidas. |
| **Visualização de Radar & Topologia** | `renderTopology()` ignora o array `conversations` retornado pelo backend e renderiza apenas um grid estático de cards de IP (`.host-grid`). | **Radar Animado 360° em `<canvas>` + Grafo de Topologia Interativo (`ip.src <-> ip.dst` e `eth.src <-> eth.dst`)** com partículas de tráfego em tempo real, zoom, filtro por camada e clique para inspecionar nós e arestas. |
| **Descoberta de Ativos na LAN (Passiva vs. Ativa)** | Apenas snapshot passivo via `dumpcap` (5s). Se o driver **Npcap** não estiver instalado no Windows ou se o switch isolar tráfego unicast, mostra `0` dispositivos. | **Motor de Radar Híbrido (Passivo + Ativo):**<br>1. **Modo Passivo (`dumpcap`):** snapshots contínuos na interface.<br>2. **Modo Radar Ativo LAN (ARP + ICMP + TCP Banner + Sockets Locais):** descobre todos os hosts da sub-rede (`/24`), resolve fabricantes OUI e MACs randomizados (bit U/L), audita portas abertas e gera um `.pcap` real auditável pelo `wireshark-mcp` mesmo sem Npcap. |
| **Gráfico de Protocolos (Donut)** | A lista textual mostra os 4 primeiros protocolos, mas o gráfico `.donut` possui um `conic-gradient` fixo no CSS (`67.4%`, `85.6%`) que não reflete os dados reais. | **Donut SVG/Canvas 100% dinâmico e interativo** calculando proporções reais de frames e bytes de toda a árvore `wireshark_stats_protocol_hierarchy`. |
| **Inspeção Profunda de Pacotes (Wireshark no Browser)** | Não possui visualização de pacotes individuais nem reconstrução de streams; botões *"Ver todos"* e *"Topologia/Lista"* apenas exibem toasts ou não têm ação. | **Inspetor Forense de 3 Painéis no React:**<br>1. Lista paginada de pacotes com barra de **Display Filter** (`wireshark_get_packet_list`).<br>2. Árvore detalhada das camadas do frame selecionado (`wireshark_get_packet_details`).<br>3. Visualizador **Follow Stream** ASCII/Hex (`wireshark_follow_stream` + `wireshark_get_packet_bytes`). |
| **Comunicação de Progresso** | Polling HTTP repetitivo (`setInterval`/`setTimeout` a cada 750ms–900ms em `/api/jobs/:id`). | **Server-Sent Events (SSE)** em `/api/jobs/:id/events` e `/api/radar/stream` para atualização instantânea de progresso, pacotes e radar, mantendo `GET /api/jobs/:id` como fallback compatível. |
| **Recursos Avançados do Wireshark MCP 4.0** | Listados apenas como *"Próximos incrementos"* no README (`wireshark_index`, `wireshark_case`, exportação de relatório). | Suporte integrado a **Indexação DuckDB (`wireshark_index`)**, **Gestão de Casos Forenses (`wireshark_case`)**, **Saúde TCP (`wireshark_analyze_tcp_health`)** e **Exportação de Relatório Didático (Markdown / JSON / Print-PDF)**. |

---

## 2. Personas e Perfis de Uso

1. **Professor de Redes e Cibersegurança:**
   - Precisa demonstrar ao vivo em sala de aula como protocolos funcionam nas camadas L2 (ARP), L3 (IP/ICMP), L4 (TCP/UDP) e L7 (HTTP, DNS, FTP, Telnet, TLS), exibindo visualmente o radar da sala e traduzindo cada alerta em filtros práticos do Wireshark gráfico e comandos `tshark`.
2. **Aluno / Analista Júnior de SOC (Blue Team):**
   - Precisa seguir o método investigativo em 4 etapas (**1. Observar -> 2. Filtrar -> 3. Reproduzir -> 4. Mitigar**), diferenciando falsos positivos (ex.: o próprio scan da estação) de vulnerabilidades reais (ex.: Telnet/FTP abertos em roteadores ou login HTTP sem TLS).
3. **Administrador de Rede Local / Laboratório:**
   - Precisa mapear rapidamente quantos ativos estão na sub-rede (ex.: `192.168.101.0/24`), distinguir estações cabeadas, servidores, roteadores e smartphones (MAC privado/randomizado), e identificar serviços expostos indevidamente (`0.0.0.0:5432` PostgreSQL, `:3000` Grafana, `:445` SMB, `:3389` RDP, `:7547` TR-069).

---

## 3. Requisitos Funcionais (RF)

### Módulo 1 — Saúde do Ambiente, Interfaces e Consentimento
- **RF-01 (Health Check & Diagnóstico MCP):** O backend deve verificar a conexão stdio com o `wireshark-mcp`, listar a quantidade de ferramentas ativas (54 no perfil `full`), testar a disponibilidade do binário `tshark`/`dumpcap` e informar se o driver de captura ao vivo (**Npcap** no Windows) está operacional ou se o sistema operará em modo **Análise de PCAP + Radar Ativo L2/L4**.
- **RF-02 (Listagem de Interfaces de Rede):** O sistema deve listar todas as interfaces retornadas por `wireshark_list_interfaces` (quando Npcap estiver presente) E todas as interfaces de rede do sistema operacional (`os.networkInterfaces()` / `ipconfig`), destacando a interface principal com gateway ativo (ex.: `Ethernet 3 — 192.168.101.129/24`).
- **RF-03 (Trava de Consentimento Ético):** Nenhuma captura ao vivo (`wireshark_capture`), monitoramento passivo ou varredura ativa de radar na LAN pode ser iniciada sem que o parâmetro `consent: true` seja enviado explicitamente pelo usuário na interface.

### Módulo 2 — Ingestão de Capturas e Radar de Rede Local
- **RF-04 (Upload de Arquivos PCAP/PCAPNG/CAP):** Suportar upload via *drag-and-drop* ou seletor de arquivos para extensões `.pcap`, `.pcapng` e `.cap` até `MAX_CAPTURE_MB` (padrão `500 MiB`), bem como seleção rápida de capturas já existentes em `data/captures/` (ex.: `radar_rede_local.pcap`).
- **RF-05 (Captura Passiva ao Vivo via `wireshark_capture`):** Permitir capturar tráfego real de uma interface selecionada com duração configurável (`5` a `300` segundos) e filtro BPF opcional (até `512` caracteres), reportando contagem regressiva em tempo real.
- **RF-06 (Monitor Passivo de Presença em Janela Móvel de 30s):** Executar micro-capturas passivas de `3` a `10` segundos e agregar IPs privados (`RFC 1918` / `RFC 4193` / Link-Local) via `wireshark_aggregate(group_by="ip.addr")`, mantendo uma janela móvel de 30 segundos e removendo o arquivo temporário após cada leitura.
- **RF-07 (Radar Ativo da Sub-rede Local L2/L3/L4 + Geração de PCAP Real):**
  - Permitir disparar um **Radar Ativo de Sub-rede** na rede local da interface ativa (ex.: `192.168.101.0/24`):
    1. Descoberta L2 via tabela ARP (`arp -a` / sondagem UDP/ARP na sub-rede);
    2. Descoberta L3 via ICMP Echo (identificando hosts que respondem ping vs. hosts que filtram ICMP mas respondem em L2/L4);
    3. Auditoria L4/L7 de portas TCP comuns (`21, 22, 23, 53, 80, 135, 139, 443, 445, 3000, 3389, 5432, 7547, 7680, 8000, 8080, 8443`) com coleta segura (*read-only*) de banners públicos;
    4. Classificação automática do ativo: **Roteador/Gateway**, **Servidor/Máquina Desktop**, **Smartphone/Mobile** (detecção do bit IEEE 802.3 *U/L Locally Administered* para MACs randomizados e OUI de fabricantes);
    5. Auditoria de portas locais em escuta na própria máquina (`0.0.0.0` / `::`) correlacionadas com o nome do processo e PID;
    6. Serialização opcional dos quadros e payloads reais coletados em um arquivo `.pcap` válido em `data/captures/` e execução imediata do pipeline `wireshark-mcp` sobre ele.

### Módulo 3 — Pipeline Automatizado de Análise Forense (`wireshark-mcp`)
- **RF-08 (Panorama e Estatísticas de Tráfego):** Ao analisar qualquer captura, o backend deve orquestrar:
  - `wireshark_open_file` (metadados `capinfos`, hashes SHA256/SHA1, duração, taxa de pacotes/bytes, protocolos detectados);
  - `wireshark_quick_analysis` (resumo executivo);
  - `wireshark_stats_protocol_hierarchy` (árvore completa de protocolos com frames e bytes);
  - `wireshark_aggregate` / `wireshark_stats_endpoints` (endpoints Ethernet L2 e IPv4/IPv6 L3);
  - `wireshark_aggregate` / `wireshark_stats_conversations` (matriz de conversações `ip.src <-> ip.dst` e `tcp`);
  - `wireshark_stats_io_graph` (série temporal de pacotes e bytes por segundo);
  - `wireshark_analyze_tcp_health` (retransmissões, `RST`, `Dup ACK`, `Zero Window`).
- **RF-09 (Triagem pelos 7 Detectores de Segurança):** Executar os 7 detectores do `wireshark-mcp` com registro individual de cobertura (`coverage`) e escopo (`scope`):
  1. `wireshark_extract_credentials` (credenciais em texto claro em HTTP, FTP, Telnet);
  2. `wireshark_detect_port_scan` (varreduras SYN, FIN, NULL, Xmas — com threshold configurável);
  3. `wireshark_detect_dns_tunnel` (entropia DNS, queries longas, abuso de TXT);
  4. `wireshark_detect_arp_spoofing` (conflitos IP-MAC, tempestades de ARP Reply / Gratuitous ARP);
  5. `wireshark_detect_protocol_anomalies` (protocolos HTTP/TLS em portas não-padrão — ATT&CK `T1571`);
  6. `wireshark_detect_beaconing` (comunicação periódica de C2 e análise de jitter);
  7. `wireshark_detect_exfiltration` (transferências anômalas de saída e túneis).
- **RF-10 (Enriquecimento Pedagógico de Achados):** Cada achado retornado pelos detectores (ou pela auditoria de protocolos inseguros como `Telnet :23`, `FTP :21`, `TR-069 :7547`, `HTTP Login sem TLS`) deve conter título claro, categoria, severidade (`critical`, `high`, `medium`, `low`, `informational`), nível de confiança (`confirmed`, `candidate`, `unresolved`), frames de evidência, filtro Wireshark, comando `tshark`, explicação didática de impacto e passos práticos de mitigação.

### Módulo 4 — Inspeção Interativa de Pacotes, Streams e Casos
- **RF-11 (Lista de Pacotes com Display Filter do Wireshark):** Permitir consultar os pacotes da captura ativa via `wireshark_get_packet_list` com paginação (`offset`, `limit`) e suporte a qualquer filtro de exibição válido do Wireshark (ex.: `telnet || ftp || http.response`).
- **RF-12 (Inspetor de Detalhes do Frame e Bytes Hex/ASCII):** Ao clicar em um pacote na tabela ou em um frame citado em uma evidência, exibir a árvore de camadas dissecada por `wireshark_get_packet_details` e o dump hexadecimal/ASCII via `wireshark_get_packet_bytes`.
- **RF-13 (Reconstrução de Fluxo — Follow Stream):** Permitir reconstruir e visualizar o diálogo completo de uma sessão (`tcp.stream eq N`, `udp`, `http`) via `wireshark_follow_stream` nos modos ASCII ou Hex, com busca interna de strings.
- **RF-14 (Indexação DuckDB para Capturas Grandes):** Disponibilizar ação para indexar a captura via `wireshark_index`, acelerando agregações e permitindo linha do tempo de primeira aparição (*first-seen timeline*) de cada host.
- **RF-15 (Exportação de Relatório Didático):** Permitir exportar o diagnóstico completo da sessão (Resumo Executivo, Inventário do Radar LAN, Hierarquia de Protocolos, Alertas Classificados e Guia de Filtros Wireshark) em **Markdown (`.md`)** e **JSON**, além de layout otimizado para impressão/PDF.

### Módulo 5 — Visualizações Animadas no Frontend React
- **RF-16 (Radar Animado 360° em Tempo Real):** Componente React `<NetworkRadarCanvas />` com varredura angular contínua, ondas de pulso (*sonar sweep*), partículas animadas representando pacotes trafegando entre os nós conforme a taxa de bytes/pacotes real, anéis concêntricos por zona/risco, zoom/pan e seleção interativa de ativos.
- **RF-17 (Mapa de Topologia e Matriz de Conversações):** Alternância fluida entre **Visão Radar 360°**, **Grafo de Topologia (`Quem conversou com quem?`)** com arestas direcionadas e espessura proporcional ao volume de pacotes, e **Tabela de Inventário Filtrável**.
- **RF-18 (Drawer Forense e Guia "Aprenda Enquanto Investiga"):** Painel lateral deslizante com detalhes da evidência, botões de cópia rápida (Filtro Wireshark e Comando `tshark`), botão *"Inspecionar Frame #N"* que abre o pacote real no visualizador de pacotes, e modal interativo explicando o método de 4 passos do Blue Team.

---

## 4. Requisitos Não-Funcionais (RNF)

- **RNF-01 (Segurança Local-First):** O servidor Node.js deve fazer bind estrito em `127.0.0.1` por padrão. Nenhum dado de pacote ou captura pode ser enviado para APIs externas.
- **RNF-02 (Confinamento de Arquivos e Sanitização):** Todos os arquivos `.pcap`/`.pcapng` enviados ou capturados devem residir dentro de `data/captures/` (configurado em `WIRESHARK_MCP_ALLOWED_DIRS`), com nomes sanitizados contra *Path Traversal*.
- **RNF-03 (Prevenção de Injeção de Comandos):** Nenhum endpoint do backend pode concatenar strings do usuário em chamadas de shell (`child_process.exec`). Todas as análises passam pela API tipada do `@modelcontextprotocol/client` (`callTool`) ou por `execFile`/`spawn` com array de argumentos validados.
- **RNF-04 (Performance Visual 60 FPS):** As animações do Radar `<canvas>` e do grafo de topologia devem rodar a 60 FPS usando `requestAnimationFrame`, pausando automaticamente quando a aba estiver oculta e respeitando a preferência de acessibilidade `prefers-reduced-motion: reduce`.
- **RNF-05 (Resiliência e Degradação Elegante):**
  - Se o `Npcap` não estiver instalado, o sistema **não deve travar**: deve desabilitar apenas o botão de captura promíscua via `dumpcap`, exibir um aviso instrutivo com link para o instalador local `npcap-1.90.exe`, e manter 100% funcionais o **Radar Ativo de Sub-rede Local** e a **Análise de Arquivos PCAP via Wireshark MCP (`tshark`)**.
- **RNF-06 (Compatibilidade Multiplataforma com Foco em Windows):** Auto-descoberta nativa de `C:\Program Files\Wireshark` no Windows sem exigir reinicialização do sistema após instalar o Wireshark.
- **RNF-07 (Testabilidade e Harness Determinístico):** O backend deve permitir injeção de dependência do cliente MCP (`createApp({ mcp, radarService })`) para que toda a suíte de testes rode de forma determinística e rápida sem depender de tráfego de rede externo.

---

## 5. Regras de Negócio Forenses e Pedagógicas (RN)

- **RN-01 (Detecção $\neq$ Incidente):** Nenhum alerta automático de detector pode ser rotulado na interface como "Ataque Confirmado" sem permitir validação humana dos frames. O vocabulário obrigatório da interface deve preservar os estados: **Confirmado nos pacotes**, **Candidato — requer validação** e **Não resolvido — falta contexto**.
- **RN-02 (Diferenciação de Tempo Relativo vs. Relógio):** O eixo X do gráfico de fluxo temporal (I/O Graph) deve sempre exibir tempo relativo ao início da captura (`T+0s`, `T+5s`, ...) para não induzir o aluno a confundir o instante do pacote com o horário atual do relógio.
- **RN-03 (Distinção entre Ausência de Análise e Captura Limpa):**
  - Antes de analisar um PCAP: exibir *"Nenhuma captura analisada — ainda não existe uma conclusão sobre a rede"*.
  - Após analisar um PCAP sem alertas: exibir *"Nenhum alerta acionável nesta captura — isso não comprova que toda a rede esteja segura"*.
- **RN-04 (Exclusão de Concorrência em Capturas ao Vivo):** O gateway deve retornar `HTTP 409 Conflict` caso uma nova captura ao vivo seja solicitada enquanto outra captura ao vivo ou snapshot do monitor estiver em estado `queued` ou `running`.
- **RN-05 (Mascaramento de Segredos):** Caso `wireshark_extract_credentials` encontre credenciais em texto claro, a interface deve alertar a presença, o frame e o protocolo, permitindo mascarar o valor sensível ao exportar relatórios públicos.
- **RN-06 (Transparência Passiva vs. Ativa):** A interface deve rotular explicitamente quando um dispositivo foi descoberto por **Escuta Passiva (`dumpcap`)** versus **Sondagem Ativa do Radar LAN (`ARP/ICMP/TCP`)**.
