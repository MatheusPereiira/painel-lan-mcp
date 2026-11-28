# Harness de Engenharia, Testes e Qualidade — Sentinela NetRadar (Node.js + React)

## 1. Objetivo do Harness

Este documento define o **Harness de Testes, Validação Contínua e Orquestração de Desenvolvimento** do projeto. Ele evolui a suíte original do repositório `sgalbiero/PAINEL_WSHARK` (`test/*.test.js` com `node:test`) para cobrir tanto o **Gateway Node.js** e a integração com o **Wireshark MCP** quanto a **Aplicação React** e seus invariantes pedagógicos (*Blue Team / Zero Alucinação*).

---

## 2. Arquitetura de Testabilidade e Injeção de Dependência

Para que os testes automatizados rodem em milissegundos, sem exigir privilégios de administrador ou placa de rede em modo promíscuo durante o CI, o backend Node.js deve ser construído sobre **Injeção de Dependência Explícita**:

```text
server/app.js  -->  export function createApp({ mcp, radarService, captureDir })
```

1. **Em Produção (`server/index.js`):**
   - Instancia `new WiresharkMcpClient()` real conectado ao processo `wireshark-mcp serve --profile full` via `stdio` e o `RadarLanService` real.
2. **No Harness de Testes (`test/*.test.js`):**
   - Injeta um `FakeWiresharkMcpClient` (ou usa o arquivo real `radar_rede_local.pcap` com o `tshark` instalado) para testar determinísticamente cada rota REST, stream SSE, parser de saída do `tshark` e tratador de erros.

---

## 3. Camadas da Suíte de Testes Automatizados (`node:test`)

### 3.1. Testes Unitários de Parsers e Domínio (`test/unit/`)
Preservam e expandem os testes originais do `PAINEL_WSHARK`:

1. **`test/interfaces.test.js`:**
   - Converte a saída textual do `dumpcap` (`1. \Device\NPF_{ABC} (Wi-Fi)\n2. eth0 (Ethernet)`) em objetos `{ id, label }`.
   - Aceita listas já estruturadas e mescla metadados IPv4/MAC das interfaces locais do sistema operacional.
2. **`test/devices.test.js`:**
   - Valida `isPrivateAddress()` para IPv4 (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`) e IPv6 (`fc00::/7`, `fe80::/10`), rejeitando IPs públicos (`8.8.8.8`, `1.1.1.1`).
   - Valida `extractObservedDevices()` somando pacotes por IP privado.
   - **Novo:** Valida `classifyMacAddress(mac)`:
     - Detecta corretamente o bit IEEE 802.3 **U/L (*Locally Administered*, `byte[0] & 0x02`)** para classificar smartphones com MAC randomizado (ex.: `BA:CB:2D:AB:9F:29`, `D6:A1:2D:74:63:21`, `66:2D:C2:14:57:67`).
     - Resolve fabricantes OUI conhecidos (`80:85:44` $\rightarrow$ Intelbras, `F4:F2:6D` $\rightarrow$ TP-Link, `00:E0:4C` $\rightarrow$ Realtek, `64:1C:67` $\rightarrow$ Digibras, `98:83:89` $\rightarrow$ Samsung, `6C:71:D9` $\rightarrow$ AzureWave).
3. **`test/progress.test.js`:**
   - Garante que `captureProgress(elapsedMs, durationSeconds)` avança monotonicamente de `3%` a `9%` durante a captura.
   - Garante que `mapAnalysisProgress(progress, origin)` nunca regride abaixo de `10%` em capturas `live` ou `radar`, e mantém escala `0..100%` para `upload`.
4. **`test/analysis.test.js`:**
   - Valida `parseIoGraph()` convertendo tabelas ASCII do `tshark` (`| 0 <> 1 | 42 | 33484 |` e `| 4 <> Dur | 29 | 7120 |`) em buckets numéricos `{ key: { time_bucket_start, time_bucket_end }, count, bytes }`.
   - **Novo:** Valida `parseProtocolHierarchy()` extraindo percentuais e contagens de frames/bytes da árvore do `tshark` para alimentar o gráfico Donut dinâmico.
   - **Novo:** Valida `collectFindings()` garantindo que todos os achados tenham `id`, `title`, `category`, `severity`, `confidence`, `evidence`, `displayFilter`, `reproduce` (`tshark`) e `mitreAttack`.
5. **`test/radar-lan.test.js`:**
   - Valida a geração de arquivos `.pcap` padrão libpcap (magic header `0xa1b2c3d4`, cabeçalhos Ethernet + ARP/IPv4/ICMP/TCP com checksums RFC 1071 corretos) a partir dos resultados da sondagem ativa da LAN.

---

### 3.2. Testes de Invariantes Pedagógicos e de UI (`test/static.test.js` / `test/invariants.test.js`)
Inspirados diretamente no `test/static.test.js` do `PAINEL_WSHARK`, estes testes inspecionam os componentes React e o bundle compilado para garantir que nenhuma regressão viole as regras didáticas da skill `engenheiro-redes-seguranca`:

1. **Invariante 1 — Estado Inicial Honesto (Zero Alucinação):**
   - A interface inicial deve conter o marcador `AGUARDANDO CAPTURA` e opções para `Iniciar captura real`, `Radar Ativo LAN` e `Enviar PCAP`, sem exibir alertas fictícios pré-carregados como se fossem da rede do usuário.
2. **Invariante 2 — Qualificação Epistêmica de Incidentes:**
   - O código da UI deve preservar os três estados de veredito: `Confirmado nos pacotes`, `Candidato — requer validação` e `Não resolvido — falta contexto`.
3. **Invariante 3 — Tempo Relativo no Gráfico de Tráfego:**
   - Os rótulos do eixo X da linha do tempo devem sempre usar o formato relativo `T+${...}s`.
4. **Invariante 4 — Captura Limpa $\neq$ Rede Garantidamente Segura:**
   - Quando uma captura analisada retorna `0` alertas, a interface deve exibir: *"Nenhum alerta acionável nesta captura"* acompanhado da ressalva *"Isso não comprova que toda a rede esteja segura"*.
5. **Invariante 5 — Transparência sobre Limitação Passiva vs. Ativa:**
   - O bloco de presença ao vivo deve explicitar a *"Janela móvel de 30 segundos"* e explicar a diferença entre observação passiva (sujeita a isolamento por switch) e sondagem ativa (Radar LAN).

---

### 3.3. Testes de Integração da API e Wireshark MCP (`test/api.integration.test.js`)
Testam o servidor Express completo (`createApp`) via `fetch` em uma porta efêmera (`127.0.0.1:0`):

1. `GET /api/health`: Verifica retorno do modo `mcp`, contagem de ferramentas (`toolCount`), status do `canCapture` e detecção da sub-rede local (`localNetwork`).
2. `POST /api/live-captures` & `POST /api/radar/scan`:
   - Rejeita com `HTTP 400` se `consent !== true`.
   - Rejeita com `HTTP 409` se já houver uma captura ativa em andamento.
3. **Teste End-to-End Real com `radar_rede_local.pcap` e `tshark`:**
   - Executa `analyzeCapture()` contra uma captura real no diretório `data/captures/` usando o `WiresharkMcpClient` conectado ao `wireshark-mcp` instalado na máquina e valida que:
     - `opened` contém o resumo do `capinfos` e o hash `SHA256`;
     - `protocols` contém a árvore `frame -> eth -> arp / ip -> tcp`;
     - `findings` detecta as anomalias e portas do arquivo com filtros Wireshark e comandos `tshark` válidos;
     - Os endpoints `/api/captures/:filename/packets` e `/api/captures/:filename/streams/tcp/3` retornam os pacotes e o banner FTP `220 TP-LINK FTP version 1.0`.

---

## 4. Comandos de Verificação e Gate de Qualidade (`package.json`)

O projeto exporá scripts padronizados para que tanto desenvolvedores humanos quanto agentes autônomos possam validar toda a pilha em um único comando:

```json
{
  "scripts": {
    "dev": "concurrently \"npm run dev:server\" \"npm run dev:client\"",
    "dev:server": "node --watch server/index.js",
    "dev:client": "vite --config client/vite.config.ts",
    "build": "vite build --config client/vite.config.ts",
    "start": "node server/index.js",
    "check": "node --check server/index.js && npm run build && node --test test/*.test.js"
  }
}
```

---

## 5. Checklist de Definition of Done (DoD) para Cada Incremento

Antes de considerar qualquer etapa de código concluída, o agente deve executar o harness de verificação:

- [ ] `node --check server/index.js` passa sem erros de sintaxe;
- [ ] `npm run build` compila o frontend React + TypeScript para `dist/` com zero erros de tipo ou bundle;
- [ ] `node --test` executa todos os testes unitários, de invariantes pedagógicos e de integração com 100% de aprovação (`0 fail`);
- [ ] O servidor sobe em `http://127.0.0.1:4173`, serve o build do React e responde `HTTP 200` em `/api/health`, `/api/captures` e `/api/radar/scan`.
