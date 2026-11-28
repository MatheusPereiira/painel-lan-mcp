# PAINEL-LAN-MCP

Plataforma web local-first em arquitetura MVC (Node.js + React) para monitoramento de sub-rede local (Camadas 2, 3, 4 e 7), dissecação forense de pacotes e triagem de anomalias de segurança defensiva (Blue Team) integrada ao servidor Wireshark MCP (`tshark`).

---

## 1. Visão Geral e Propósito Técnico

O **PAINEL-LAN-MCP** foi projetado para laboratórios de redes, centros de operações de segurança (SOC) e ambientes acadêmicos que exigem rastreabilidade forense sobre o tráfego de rede local. Diferente de dashboards puramente estatísticos, o sistema opera sob três princípios fundamentais de engenharia de segurança:

1. **Rigor Baseado em Evidências (Zero Alucinação):** A interface inicia sem alegações pré-fabricadas (*Aguardando Captura*). Todo alerta ou métrica exibida deriva diretamente de pacotes reais processados pelo `tshark` / `capinfos` através do protocolo Model Context Protocol (MCP).
2. **Separação Epistêmica entre Observação e Hipótese:** Detecções automatizadas não são tratadas automaticamente como incidentes confirmados. O sistema classifica cada achado em três estados de confiança:
   - `confirmed` (*Confirmado nos pacotes*)
   - `candidate` (*Candidato — requer validação*)
   - `unresolved` (*Não resolvido — falta contexto*)
3. **Verificabilidade e Reprodutibilidade Técnica:** Cada descoberta ou vulnerabilidade identificada apresenta obrigatoriamente:
   - Os números dos quadros (*frames*), endereços IP/MAC, portas e protocolos envolvidos;
   - O **Filtro de Exibição do Wireshark** exato para validação visual na ferramenta gráfica;
   - O **Comando `tshark` equivalente** para auditoria em linha de comando;
   - O mapeamento **MITRE ATT&CK**, análise de impacto operacional e diretrizes de mitigação.

---

## 2. Demonstração Visual da Interface

### 2.1. Estado Inicial e Monitor de Presença Local
A aplicação inicia em estado limpo, identificando automaticamente a interface de rede ativa do sistema operacional, endereço IPv4, máscara de sub-rede e gateway padrão, aguardando o início de uma captura passiva, varredura ativa do Radar LAN ou carregamento de um arquivo `.pcap`.

![Visao Geral e Estado Inicial](docs/assets/01-visao-geral.png)

### 2.2. Radar Topológico 360 Graus, Métricas de Tráfego e Triagem Blue Team
Após a execução do Radar da Rede Local ou análise de uma captura, o painel renderiza o radar polar em `<canvas>` a 60 FPS (distribuindo gateways no anel interno, servidores e estações no anel intermediário e dispositivos móveis Wi-Fi com MAC randomizado no anel externo), acompanhado do gráfico temporal de pacotes por segundo (`T+Ns`), hierarquia proporcional de protocolos e lista de achados classificados por severidade.

![Radar Topologico e Triagem Blue Team](docs/assets/02-radar-topologia.png)

### 2.3. Gaveta Forense de Evidências (Evidence Drawer) e Reprodutibilidade
Ao selecionar qualquer achado, o painel lateral apresenta a hipótese atual, metadados dos quadros observados, botão de salto direto para o Inspetor de Pacotes em 3 painéis, filtro de exibição do Wireshark, comando `tshark` pronto para execução e lista de controles de mitigação.

![Gaveta Forense de Evidencias](docs/assets/03-evidencia-forense.png)

---

## 3. Arquitetura do Sistema (Padrão MVC)

O sistema é estruturado no padrão **Model-View-Controller (MVC)** com isolamento estrito em `localhost` (`127.0.0.1`). O navegador nunca manipula binários de captura diretamente; toda interação ocorre via API REST e streaming **Server-Sent Events (SSE)** através do gateway Node.js, que gerencia uma sessão `StdioClientTransport` com o servidor `wireshark-mcp`.

```text
+-----------------------------------------------------------------------------------+
| VIEW (client/ - React 19 + TypeScript + Vite + Tailwind CSS)                      |
| - NetworkRadarCanvas (60 FPS Canvas 2D)  - TrafficTimelineChart & ProtocolDonut   |
| - TopologyGraph (Grafo ip.src <-> ip.dst) - PacketInspectorView (3-Pane Wireshark)|
| - EvidenceDrawer (Veredito, Filtro, CLI)                                          |
+-----------------------------------------+-----------------------------------------+
                                          | HTTP REST + Server-Sent Events (SSE)
                                          v
+-----------------------------------------------------------------------------------+
| CONTROLLER & ROUTES (server/controllers/ & server/routes/ - Express 5)            |
| - HealthController    - CaptureController   - RadarController                     |
| - JobController (SSE) - PacketController    - apiRoutes (Multer Upload Guard)     |
+-----------------------------------------+-----------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
| MODEL & SERVICES (server/models/ & server/services/)                              |
| - Models: CaptureJobModel | DeviceModel | FindingModel | InterfaceModel | Traffic |
| - Services: WiresharkMcpService | AnalysisService | RadarLanService               |
+--------------------+-----------------------------------------+--------------------+
                     | JSON-RPC over stdio                     | Leitura / Escrita
                     v                                         v
+-----------------------------------------+   +-------------------------------------+
| WIRESHARK MCP 4.0 + WIRESHARK CLI SUITE |   | CONFINAMENTO DE CAPTURAS            |
| tshark | dumpcap | capinfos | text2pcap |   | data/captures/ (*.pcap / *.pcapng)  |
+-----------------------------------------+   +-------------------------------------+
```

### Motor Híbrido de Monitoramento: Passivo (`dumpcap`) e Ativo (Radar LAN L2/L3/L4)
Em redes comutadas por switches (que isolam tráfego unicast entre outras portas) ou em estações Windows onde o driver de kernel **Npcap (`wpcap.dll`)** não está instalado, a escuta puramente passiva pode não enxergar dispositivos silenciosos. Para resolver essa limitação arquitetural, o sistema implementa dois motores complementares:

1. **Monitor Passivo (`POST /api/live-monitor/snapshots` e `POST /api/live-captures`):** Utiliza `wireshark_capture` (`dumpcap`) e `wireshark_aggregate` para contabilizar endereços privados (`RFC 1918` e IPv6 local) observados em uma janela móvel de 30 segundos.
2. **Radar Ativo da Sub-rede Local (`POST /api/radar/scan`):**
   - Executa descoberta de Camada 2 populando e lendo a tabela ARP do sistema operacional (`arp -a`);
   - Identifica fabricantes via prefixo OUI IEEE e detecta smartphones/dispositivos móveis que utilizam **MAC Privado/Randomizado** através da inspeção do bit **U/L (*Locally Administered*, `byte[0] & 0x02`)**;
   - Realiza sondagem de portas TCP críticas (`21, 22, 23, 53, 80, 135, 139, 443, 445, 3000, 3389, 5432, 7547, 7680, 8080`) com coleta *read-only* de cabeçalhos e banners públicos;
   - Serializa os quadros Ethernet, ARP, IPv4 e TCP (com cálculo de checksums RFC 1071) e payloads reais coletados em um arquivo `.pcap` padrão libpcap dentro de `data/captures/`, submetendo-o imediatamente ao pipeline completo do `wireshark-mcp`.

---

## 4. Estrutura de Diretórios

```text
painel-lan-mcp/
├── client/                                # [VIEW] Frontend React 19 + TypeScript + Vite
│   ├── index.html
│   ├── tsconfig.json
│   ├── vite.config.ts
│   └── src/
│       ├── main.tsx
│       ├── App.tsx
│       ├── styles.css
│       ├── types/
│       │   └── models.ts
│       ├── views/
│       │   └── PacketInspectorView.tsx    # Inspetor de pacotes em 3 painéis estilo Wireshark
│       └── components/
│           ├── radar/
│           │   ├── NetworkRadarCanvas.tsx # Radar polar 360 graus animado em Canvas
│           │   └── TopologyGraph.tsx      # Grafo direcionado de conversações IP
│           ├── charts/
│           │   ├── TrafficTimelineChart.tsx
│           │   └── ProtocolDonutChart.tsx
│           └── drawers/
│               └── EvidenceDrawer.tsx     # Painel lateral de evidências, filtros e mitigação
├── server/                                # [MODEL & CONTROLLER] Backend Node.js / Express 5
│   ├── index.js                           # Entrypoint HTTP (127.0.0.1:4173) e gerenciamento de ciclo de vida
│   ├── app.js                             # Fábrica Express com injeção de dependência para testes
│   ├── models/
│   │   ├── CaptureJobModel.js             # Máquina de estados de jobs e cálculo monotônico de progresso
│   │   ├── DeviceModel.js                 # Classificação RFC 1918, OUI e bit U/L de MAC randomizado
│   │   ├── FindingModel.js                # Normalização de achados Blue Team e detectores MCP
│   │   ├── InterfaceModel.js              # Parser de interfaces dumpcap e interfaces do SO
│   │   └── TrafficMetricModel.js          # Parsers de série temporal I/O e hierarquia de protocolos
│   ├── controllers/
│   │   ├── HealthController.js
│   │   ├── CaptureController.js
│   │   ├── RadarController.js
│   │   ├── JobController.js
│   │   └── PacketController.js
│   ├── routes/
│   │   └── apiRoutes.js
│   └── services/
│       ├── WiresharkMcpService.js         # Cliente MCP via StdioClientTransport + auto-descoberta Windows
│       ├── AnalysisService.js             # Orquestração de estatísticas e 7 detectores de segurança
│       └── RadarLanService.js             # Motor de descoberta L2/L3/L4 e serializador libpcap
├── docs/                                  # Documentação de engenharia e especificações do sistema
│   ├── requirements.md                    # Levantamento de requisitos funcionais, não-funcionais e regras
│   ├── arquiteture.md                     # Especificação detalhada da arquitetura MVC e diagramas
│   ├── ui-ux.md                           # Design System, tokens visuais e especificação de componentes
│   ├── harness.md                         # Estratégia de testes automatizados e invariantes pedagógicos
│   ├── roadmap.md                         # Fases de implementação e entregáveis
│   └── assets/                            # Capturas de tela do sistema em execução
├── data/
│   └── captures/                          # Diretório confinado (WIRESHARK_MCP_ALLOWED_DIRS), ignorado no Git
├── test/                                  # Suíte de testes automatizados (node:test)
│   ├── analysis.test.js
│   ├── api.integration.test.js
│   ├── devices.test.js
│   ├── interfaces.test.js
│   ├── progress.test.js
│   └── static.test.js
├── .env.example
├── .gitignore
└── package.json
```

---

## 5. Requisitos e Pré-requisitos de Ambiente

- **Node.js:** versão `20.0.0` ou superior.
- **Python:** versão `3.10` ou superior.
- **Wireshark CLI (`tshark`, `capinfos`, `dumpcap`):** instalado no sistema operacional.
  - No Windows, o backend detecta automaticamente os binários no diretório padrão `C:\Program Files\Wireshark` mesmo que não estejam previamente no `PATH` do usuário.
  - Para captura passiva ao vivo na placa de rede no Windows (`dumpcap`), é necessário o driver **Npcap** instalado. O Radar Ativo LAN e a análise de arquivos `.pcap` funcionam integralmente mesmo sem o Npcap.
- **Servidor Wireshark MCP:** versão `4.0` ou superior instalada no ambiente Python:

```powershell
pip install "wireshark-mcp[index]"
wireshark-mcp doctor
```

---

## 6. Instalação, Execução e Build

### 6.1. Instalação das Dependências e Build do Frontend

```powershell
npm install
npm run build
```

### 6.2. Inicialização do Servidor Local

```powershell
npm start
```

O servidor iniciará exclusivamente na interface de loopback em `http://127.0.0.1:4173`.

### 6.3. Modo de Desenvolvimento

```powershell
# Inicia o backend Node.js com recarga automática (--watch)
npm run dev

# Opcional: iniciar o servidor Vite de desenvolvimento do frontend com proxy para :4173
npm run dev:client
```

---

## 7. Configuração e Variáveis de Ambiente

Copie o arquivo `.env.example` para `.env` caso deseje sobrescrever os valores padrão:

| Variável | Valor Padrão | Descrição Técnica |
| :--- | :--- | :--- |
| `PORT` | `4173` | Porta TCP local onde o servidor Express fará bind (`127.0.0.1`). |
| `WIRESHARK_MCP_COMMAND` | `wireshark-mcp` | Comando ou caminho absoluto do executável do servidor Wireshark MCP. |
| `WIRESHARK_MCP_ARGS` | `serve --profile full` | Argumentos passados ao processo MCP (`full` habilita todas as 54 ferramentas). |
| `WIRESHARK_MCP_TSHARK_PATH` | *(Auto-detectado)* | Caminho explícito para o binário `tshark` (`C:\Program Files\Wireshark\tshark.exe` no Windows). |
| `MAX_CAPTURE_MB` | `500` | Tamanho máximo permitido para upload de arquivos `.pcap` / `.pcapng` em MiB. |

O gateway define automaticamente `WIRESHARK_MCP_ALLOWED_DIRS` para o diretório local `data/captures/`, atendendo ao requisito de confinamento de diretórios do Wireshark MCP 3.0+.

---

## 8. Pipeline de Análise e Detectores Forenses

Ao processar uma captura (seja proveniente de upload, captura passiva ou Radar Ativo LAN), o `AnalysisService` executa sequencialmente e em paralelo as seguintes ferramentas do `wireshark-mcp`:

1. **Validação e Metadados (`wireshark_open_file`):** Extrai hashes `SHA256`/`SHA1`, tipo de encapsulamento, duração, taxa de bits/pacotes e lista de protocolos presentes.
2. **Estatísticas Estruturais (Execução Paralela):**
   - `wireshark_quick_analysis`: Panorama executivo da captura.
   - `wireshark_stats_protocol_hierarchy`: Árvore completa de distribuição de protocolos por quadros e bytes.
   - `wireshark_aggregate(group_by="ip.addr")` e `wireshark_stats_endpoints`: Contabilização de volume por endpoint L2/L3.
   - `wireshark_aggregate(group_by="ip.src,ip.dst")` e `wireshark_stats_conversations`: Matriz de conversações para construção do grafo topológico.
   - `wireshark_stats_io_graph(interval=1)`: Série temporal em buckets de 1 segundo para o gráfico de fluxo.
   - `wireshark_get_packet_list`: Inspeção de serviços legados trafegando sem criptografia (`telnet`, `ftp`, `http`).
3. **Triagem Automatizada de Segurança (7 Detectores):**
   - `wireshark_extract_credentials`: Busca por credenciais em texto claro (HTTP Basic Auth, FTP `USER`/`PASS`, Telnet).
   - `wireshark_detect_port_scan`: Detecção de varreduras de portas TCP (`SYN`, `FIN`, `NULL`, `Xmas`) — MITRE ATT&CK `T1046`.
   - `wireshark_detect_dns_tunnel`: Identificação de subdomínios com alta entropia, queries excessivamente longas ou abuso de registros `TXT`.
   - `wireshark_detect_arp_spoofing`: Verificação de conflitos de mapeamento IP-MAC e anomalias de *Gratuitous ARP*.
   - `wireshark_detect_protocol_anomalies`: Identificação de serviços HTTP/TLS operando em portas não-padrão — MITRE ATT&CK `T1571`.
   - `wireshark_detect_beaconing`: Análise de intervalos periódicos e *jitter* compatíveis com canais de Comando e Controle (C2).
   - `wireshark_detect_exfiltration`: Detecção de fluxos de saída volumosos ou transferências anômalas.

---

## 9. Especificação da API REST e Server-Sent Events (SSE)

| Método | Endpoint | Controller Responsável | Descrição |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | `HealthController` | Verifica conectividade stdio com o `wireshark-mcp`, quantidade de ferramentas, disponibilidade de captura (`canCapture`) e metadados da sub-rede local ativa. |
| `GET` | `/api/interfaces` | `HealthController` | Lista interfaces retornadas por `wireshark_list_interfaces` e interfaces IPv4 do sistema operacional. |
| `GET` | `/api/captures` | `CaptureController` | Lista arquivos `.pcap`, `.pcapng` e `.cap` armazenados em `data/captures/`. |
| `POST` | `/api/captures` | `CaptureController` | Recebe upload `multipart/form-data` ou `{ "filename": "..." }` e inicia um Job assíncrono de análise (`HTTP 202`). |
| `POST` | `/api/live-captures` | `CaptureController` | Inicia captura passiva via `wireshark_capture` (exige `consent: true`, duração de `5` a `300` segundos e filtro BPF opcional). |
| `POST` | `/api/live-monitor/snapshots` | `RadarController` | Executa micro-captura passiva de `3` a `10` segundos para atualizar a janela móvel de dispositivos ativos, removendo o arquivo temporário ao final. |
| `POST` | `/api/radar/scan` | `RadarController` | Executa o Radar Ativo L2/L3/L4 na sub-rede local (exige `consent: true`), grava o arquivo `.pcap` correspondente e dispara a análise completa via `wireshark-mcp`. |
| `GET` | `/api/jobs/:id` | `JobController` | Retorna o estado atual do Job (`queued`, `running`, `complete`, `failed`), progresso (`0..100`) e resultado consolidado. |
| `GET` | `/api/jobs/:id/events` | `JobController` | Stream **Server-Sent Events (`text/event-stream`)** com atualizações em tempo real do progresso e resultado do Job. |
| `GET` | `/api/captures/:filename/packets` | `PacketController` | Consulta paginada de pacotes via `wireshark_get_packet_list` com suporte a *Display Filter* (`?filter=...`). |
| `GET` | `/api/captures/:filename/packets/:frameNumber` | `PacketController` | Retorna a árvore de camadas dissecada (`wireshark_get_packet_details`) e os bytes do frame (`wireshark_get_packet_bytes`). |
| `GET` | `/api/captures/:filename/streams/:protocol/:streamIndex` | `PacketController` | Reconstrói o fluxo completo de uma sessão TCP/UDP/HTTP via `wireshark_follow_stream`. |

---

## 10. Modelo de Segurança, Privacidade e Rigor Analítico

- **Execução Estritamente Local (`127.0.0.1`):** O servidor Express não expõe portas para interfaces externas da rede e não envia telemetria ou dados de pacotes para serviços em nuvem.
- **Não-Versionamento de Dados Sensíveis:** O arquivo `.gitignore` bloqueia o envio de qualquer captura de tráfego (`*.pcap`, `*.pcapng`, `*.cap`, `data/captures/*`), arquivos `.env` e instaladores binários (`*.exe`), garantindo que dados reais da rede local nunca sejam publicados no repositório Git.
- **Proteção contra Path Traversal e Command Injection:** O `PacketController` e o `CaptureController` normalizam nomes de arquivos com `path.basename` e validam o prefixo absoluto contra `data/captures/`. Nenhuma entrada do usuário é interpolada em comandos de shell; toda comunicação com o `tshark` ocorre via argumentos estruturados JSON-RPC do cliente MCP.
- **Consentimento Explícito Obrigatório:** As rotas `/api/live-captures`, `/api/live-monitor/snapshots` e `/api/radar/scan` rejeitam requisições com `HTTP 400 Bad Request` caso o atributo booleano `consent: true` não seja fornecido.

---

## 11. Suíte de Testes e Verificação Automatizada

O projeto utiliza o executor nativo `node:test` para validar os Models, Controllers, contratos de API e invariantes pedagógicos da View React. Para executar a verificação completa (checagem sintática do servidor, build de produção TypeScript/Vite e suíte de 16 testes automatizados):

```powershell
npm run check
```

Para executar apenas a suíte de testes:

```powershell
npm test
```

### Cobertura da Suíte (`test/*.test.js`)
- `test/analysis.test.js`: Valida a conversão de tabelas temporais do `tshark` (`parseIoGraph`) e o cálculo percentual dinâmico da árvore de protocolos (`parseProtocolHierarchy`).
- `test/devices.test.js`: Valida a identificação de faixas privadas IPv4/IPv6 (`isPrivateAddress`), agregação de pacotes por host (`extractObservedDevices`), resolução de fabricantes OUI e detecção do bit U/L em endereços MAC randomizados (`classifyMacAddress`).
- `test/interfaces.test.js`: Valida o parser de interfaces retornadas pelo `dumpcap` (`parseInterfaceList`).
- `test/progress.test.js`: Garante a monotonicidade da barra de progresso durante capturas ao vivo e análises de upload.
- `test/api.integration.test.js`: Testa as rotas HTTP do servidor Express (`/api/health`, `/api/live-captures`, `/api/radar/scan`) com injeção de dependência de cliente MCP e validação de bloqueio sem consentimento (`HTTP 400`).
- `test/static.test.js`: Garante os invariantes de interface (estado inicial sem falsas alegações, distinção entre tempo relativo `T+Ns` e horário do relógio, qualificação de candidatos a incidente e aviso explícito sobre limitações de captura passiva).

---

## 12. Documentação de Engenharia Complementar

Toda a especificação técnica elaborada durante o levantamento de requisitos encontra-se na pasta `docs/`:

- [docs/requirements.md](docs/requirements.md) — Requisitos funcionais (`RF-01` a `RF-18`), não-funcionais (`RNF-01` a `RNF-07`) e regras de negócio forenses (`RN-01` a `RN-06`).
- [docs/arquiteture.md](docs/arquiteture.md) — Detalhamento da arquitetura MVC, diagramas de sequência e fluxos de dados.
- [docs/ui-ux.md](docs/ui-ux.md) — Especificação do Design System, paleta de cores e animações do Radar 360 graus.
- [docs/harness.md](docs/harness.md) — Estratégia de testes, mocks determinísticos e critérios de aceite.
- [docs/roadmap.md](docs/roadmap.md) — Fases de evolução do projeto.

---

Desenvolvido na disciplina de Redes . 4º período de Engenharia de Software da FANS Faculdade de Nova Serrana.

