# Especificação de UI/UX, Design System e Animações — Sentinela NetRadar (React)

## 1. Filosofia Visual e Diretrizes de Experiência do Usuário

O design do sistema combina a estética **Cyber-SOC Observatório Noturno** do repositório `sgalbiero/PAINEL_WSHARK` (*Sentinela MCP*) com animações interativas de alta precisão para sala de aula e operações Blue Team:

1. **Clareza Didática Acima de "Ruído Visual":**
   - Cada animação tem função semântica: o feixe do radar indica varredura ativa; a cor de um nó reflete a maior severidade comprovada naquele IP; partículas viajando nas arestas representam pacotes reais trocados entre origem e destino.
2. **Honestidade Epistêmica na Interface (Zero Alucinação):**
   - Estados vazios claros antes da primeira captura (*"AGUARDANDO CAPTURA"*).
   - Badges visuais distintos para **Confirmado nos pacotes** (verde/ciano), **Candidato — requer validação** (âmbar) e **Não resolvido — falta contexto** (cinza/violeta).
3. **Fluxo Investigativo em 1 Clique ("Do Alerta ao Pacote Real"):**
   - Clicar em um nó no Radar 360° $\rightarrow$ filtra seus alertas e portas abertas $\rightarrow$ clicar em um Achado abre o **Evidence Drawer** com o filtro Wireshark e comando `tshark` $\rightarrow$ clicar no **Frame #N** abre diretamente a árvore de camadas e o **Follow Stream** daquele pacote na aba *Inspetor de Pacotes*.

---

## 2. Design System & Tokens Visuais (Tailwind CSS + CSS Variables)

Preservamos a paleta profunda e de alto contraste do `PAINEL_WSHARK`, expandida para os componentes React:

| Token Semântico | Hexadecimal | Uso na Interface |
| :--- | :--- | :--- |
| `--bg-deep` | `#050b14` | Fundo de caixas de código, terminal `tshark` e núcleo do Radar `<canvas>` |
| `--bg` | `#07111f` | Background principal da aplicação |
| `--surface` | `#0b1727` | Cards principais, Sidebar e painéis de gráficos |
| `--surface-2` | `#101f32` | Hover de linhas de tabela, cabeçalhos de painel e modais |
| `--surface-3` | `#13263d` | Abas ativas, pílulas selecionadas e tooltips |
| `--line` | `rgba(146, 175, 211, 0.14)` | Bordas sutis de cards, divisores de tabela e anéis do radar |
| `--line-strong` | `rgba(146, 175, 211, 0.28)` | Bordas de elementos focados, modais e drawers |
| `--text` | `#eef6ff` | Tipografia primária e valores métricos |
| `--muted` | `#8ba1ba` | Rótulos secundários, timestamps e notas explicativas |
| `--blue` | `#2e8cff` | Cor de destaque primária, linhas de tráfego total e botões de ação |
| `--cyan` | `#28d7d7` | Feixe do radar, host local (`.129`), badges MCP e protocolo UDP/ARP |
| `--violet` | `#8a6cff` | Faixa didática (*Aprenda Enquanto Investiga*), TLS e hosts externos |
| `--amber` | `#ffb54a` | Severidade **Média / Alta**, alertas candidatos e exposição SMB/RDP |
| `--red` | `#ff5f6d` | Severidade **Crítica**, serviços em texto claro (Telnet/FTP) e anomalias |
| `--green` | `#4bd49b` | Status online do Wireshark MCP, portas seguras e confirmação de cópia |

### Tipografia
- **Interface & Leitura Didática:** `Inter`, `system-ui`, `-apple-system`, sans-serif.
- **Dados Técnicos (IPs, MACs, Portas, Filtros Wireshark, Comandos `tshark`, Hex Dump):** `"Cascadia Code"`, `"JetBrains Mono"`, `Consolas`, monospace (com `font-variant-numeric: tabular-nums`).

---

## 3. Arquitetura de Layout e Navegação (App Shell)

```text
+--------------------+-----------------------------------------------------------------------+
| SIDEBAR (240px)    | TOPBAR STICKY (68px): Breadcrumb | Captura Atual | [Radar LAN] [+Nova]|
|                    +-----------------------------------------------------------------------+
| [Logo] SENTINELA   | HERO & BARRA DE PRESENÇA AO VIVO (Dispositivos observados + Controles)|
|        MCP · LAB   +-----------------------------------------------------------------------+
|                    | GRID DE 4 KPI CARDS (Pacotes | Hosts Ativos | Achados | Protocolos)   |
| (•) Visão Geral    +-------------------------------------------+---------------------------+
| (•) Radar & Mapa   | PAINEL PRINCIPAL ESQUERDO (7 cols)        | PAINEL DIREITO (5 cols)   |
| (•) Protocolos     | - Radar Topológico 360° Animado (Canvas)  | - Triagem Blue Team       |
| (•) Achados [5]    | - Grafo "Quem conversou com quem?"        |   (Lista de Achados)      |
| (•) Inspetor PCAP  | - Tabela de Inventário L2/L3/L4 Filtrável | - Hierarquia de Protocolos|
|                    +-------------------------------------------+   (Donut SVG Dinâmico)    |
| AMBIENTE           | FLUXO TEMPORAL (I/O Graph SVG Interativo) + SAÚDE TCP                 |
| [•] Lab REDES      +-----------------------------------------------------------------------+
|                    | INSPETOR DE PACOTES 3 PAINÉIS (Display Filter | Packet List | Details)|
| WIRESHARK MCP      +-----------------------------------------------------------------------+
| [●] 54 ferramentas | FAIXA DIDÁTICA: Do alerta à evidência em 4 passos (1.Observe..4.Mitig)|
+--------------------+-----------------------------------------------------------------------+
```

---

## 4. Especificação dos Componentes React e Animações Visuais

### 4.1. `<NetworkRadarCanvas />` — Radar Topológico 360° Animado
- **Renderização HTML5 `<canvas>` a 60 FPS:**
  - **Centro do Radar (`r = 0`):** Representa a estação local (`192.168.101.129` — ciano pulsante).
  - **Anel Interno (`r = 0.30..0.40`):** Gateways e equipamentos de infraestrutura de rede (ex.: Roteador Intelbras `.1` e Roteador TP-Link `.5`).
  - **Anel Intermediário (`r = 0.50..0.78`):** Servidores e Estações de Trabalho (ex.: Servidor Linux Ubuntu `.133`, Servidor `.83`, Estações Windows `.2`, `.6`, `.7`, `.9`, `.127`, `.131`, `.191`, `.192`).
  - **Anel Externo (`r = 0.85..0.92`):** Dispositivos móveis Wi-Fi e smartphones com MAC randomizado (`.19`, `.42`, `.54`, `.135`).
- **Camadas de Animação no Canvas:**
  1. **Feixe de Varredura Rotativo (*Radar Sweep Cone*):** Gradiente angular ciano (`rgba(40, 215, 215, 0.35)` $\rightarrow$ `transparent`) girando suavemente; quando o feixe cruza a coordenada angular de um nó ativo, o halo do nó emite um brilho momentâneo (*blip highlight*).
  2. **Ondas de Sonar (*Ping/ARP Sweep Rings*):** Ao iniciar um Radar Ativo ou clicar em *"Ping Sweep"*, anéis concêntricos expandem do centro até a borda externa.
  3. **Partículas de Pacotes em Trânsito (*Live Packet Particles*):** Pequenas esferas luminosas viajam ao longo das arestas entre os IPs que possuem conversações ativas no `.pcap` (`ip.src <-> ip.dst`), coloridas de acordo com o protocolo/risco (`ciano` = ARP/ICMP, `azul` = TCP normal, `âmbar` = HTTP sem TLS/SMB/RDP, `vermelho` = Telnet/FTP/Port Scan).
  4. **Interatividade Direta (Hover & Click):**
     - Passar o mouse sobre qualquer nó exibe um *HUD Tooltip* flutuante com IP, MAC, Fabricante OUI, latência ICMP e portas abertas.
     - Clicar no nó fixa a seleção no **Inspetor de Ativo** lateral e destaca todas as conexões daquele host.

### 4.2. `<TopologyConversationGraph />` — Mapa "Quem Conversou com Quem?"
- Corrige a limitação do `PAINEL_WSHARK` (que exibia apenas cards isolados) oferecendo três modos no seletor segmentado (`Topologia Grafo` | `Radar 360°` | `Tabela de Inventário`):
  - No modo **Topologia Grafo**, desenha os nós e as **arestas reais de conversação** extraídas de `wireshark_aggregate(group_by="ip.src,ip.dst")` e `wireshark_stats_conversations`.
  - A espessura de cada linha é proporcional ao logaritmo do número de pacotes trocados, e arestas que contêm achados de segurança recebem tracejado animado em vermelho (`stroke-dasharray` animado).

### 4.3. `<TrafficTimelineChart />` & `<ProtocolDonutChart />`
- **Gráfico Temporal (I/O Graph SVG):**
  - Curva suave/área preenchida com gradiente azul (`#2e8cff`) para pacotes/segundo e linha secundária opcional para bytes/segundo.
  - Eixo X sempre em **tempo relativo** (`T+0s`, `T+10s`, ...) conforme a Regra de Negócio `RN-02`.
  - Marcadores verticais vermelhos nos segundos onde ocorreram alertas críticos.
- **Donut Dinâmico de Protocolos (`<ProtocolDonutChart />`):**
  - Substitui o `conic-gradient` estático do repositório original por arcos SVG `<circle stroke-dasharray="...">` calculados dinamicamente a partir da contagem real de frames de `wireshark_stats_protocol_hierarchy` (`TCP`, `ARP`, `ICMP`, `HTTP`, `TELNET`, `FTP`, `UDP`, `TLS`).
  - Clicar em uma fatia do protocolo aplica automaticamente o filtro daquele protocolo no Inspetor de Pacotes!

### 4.4. `<EvidenceDrawer />` — Painel Forense Lateral Deslizante
Abre da direita para a esquerda ao clicar em qualquer achado na lista **Triagem Blue Team**:
1. **Cabeçalho & Severidade:** Categoria, badge de severidade (`CRÍTICO`, `ALTO`, `MÉDIO`, `BAIXO`) e tags **MITRE ATT&CK** (ex.: `T1046 Network Service Discovery`, `T1571 Non-Standard Port`).
2. **Caixa de Veredito / Hipótese Atual:**
   - Exibe o nível de confiança (`Confirmado nos pacotes` vs. `Candidato — requer validação`) e permite ao analista/aluno alternar o veredito local durante a aula (*Confirmar Incidente*, *Marcar como Falso Positivo / Atividade Autorizada*, *Em Investigação*).
3. **Grid de Evidência Observada:**
   - Cards com **Frames** (clicáveis para abrir o frame no Inspetor de Pacotes!), **IP de Origem**, **IP de Destino**, **Porta/Serviço** e **Banner/Payload capturado**.
4. **Caixas Copiáveis de Verificação Prática:**
   - **Filtro de Exibição do Wireshark** (ex.: `ip.addr == 192.168.101.5 && (ftp || telnet)`) com botão `Copiar`.
   - **Comando `tshark` Equivalente** pronto para terminal PowerShell/Bash com botão `Copiar`.
5. **Impacto e Checklist de Mitigação:** Explicação didática do risco e lista de ações corretivas para a infraestrutura.

### 4.5. `<PacketInspector3Pane />` — O Wireshark Interativo Dentro do Navegador
Uma seção dedicada (acessível pelo menu lateral **Evidências / Inspetor PCAP** ou clicando em qualquer número de Frame) dividida nos 3 painéis clássicos do Wireshark:
1. **Barra de Display Filter:** Input com validação visual (`verde` quando filtro aplicado), sugestões rápidas de filtros didáticos (`arp.opcode == 2`, `telnet`, `ftp`, `http.response`, `tcp.flags.syn == 1 && tcp.flags.ack == 1`) e botão **Aplicar Filtro**.
2. **Painel 1 — Lista de Pacotes (Packet List Table):** Colunas `No.`, `Time (Rel)`, `Source`, `Destination`, `Protocol`, `Length`, `Info`, coloridas seguindo o perfil de cores clássico do Wireshark (TCP SYN/ACK, HTTP verde, ARP amarelo claro, Telnet/FTP/RST vermelho escuro).
3. **Painel 2 — Árvore de Detalhes do Pacote (Protocol Dissection Tree):** Acordeões expansíveis para `Frame`, `Ethernet II`, `Internet Protocol Version 4`, `Transmission Control Protocol` / `ARP` / `ICMP`, e camada de aplicação (`Telnet`, `FTP`, `Hypertext Transfer Protocol`) alimentados por `wireshark_get_packet_details`.
4. **Painel 3 — Hex Dump & Botão "Follow TCP/HTTP Stream":** Exibe os bytes brutos lado a lado (Hexadecimal + ASCII) e botão para abrir o modal **Follow Stream** (`wireshark_follow_stream`) mostrando a conversa completa (ex.: o banner `220 TP-LINK FTP version 1.0` ou o HTML do Apache Ubuntu).

---

## 5. Acessibilidade, Responsividade e Estados da Interface

- **Estados Vazios e de Erro Guiados:**
  - Caso o driver **Npcap** não esteja instalado no Windows, o modal de **Nova Análise** exibe automaticamente um banner educativo explicando a diferença entre:
    - **Capturar via Radar Ativo LAN (Disponível Imediatamente sem Npcap)**;
    - **Enviar ou Selecionar um Arquivo `.pcap` Existente (Disponível Imediatamente via `tshark`)**;
    - **Ativar Captura Passiva Promíscua (`dumpcap`)** executando o instalador `npcap-1.90.exe`.
- **Suporte a `prefers-reduced-motion`:**
  - Quando o sistema operacional solicita redução de movimento, o giro contínuo do radar e as partículas móveis são substituídos por indicadores estáticos de alto contraste.
- **Atalhos de Teclado:**
  - `Esc`: Fecha modais e o Evidence Drawer.
  - `/`: Foca na barra de Display Filter do Inspetor de Pacotes.
