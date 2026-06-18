// ============================================
// RAILWAY GATEWAY - FINAL FIXED
// WebSocket Support + TLS/NTLS Conditional
// ============================================

const WebSocket = require('ws');
const net = require('net');
const dgram = require('dgram');
const fetch = require('node-fetch');
const http = require('http');
const https = require('https');
const url = require('url');

const horse = Buffer.from("dHJvamFu", 'base64').toString();
const flash = Buffer.from("dm1lc3M=", 'base64').toString();

const KV_PRX_URL = "https://raw.githubusercontent.com/backup-heavenly-demons/gateway/refs/heads/main/kvProxyList.json";
const DNS_SERVER_ADDRESS = "8.8.8.8";
const DNS_SERVER_PORT = 53;
const WS_READY_STATE_OPEN = 1;
const WS_READY_STATE_CLOSING = 2;
const CORS_HEADER_OPTIONS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,HEAD,POST,OPTIONS",
  "Access-Control-Max-Age": "86400",
};

const REGION_MAP = {
  ASIA: ["ID", "SG", "MY", "PH", "TH", "VN", "JP", "KR", "CN", "HK", "TW"],
  SOUTHASIA: ["IN", "BD", "PK", "LK", "NP"],
  MIDDLEEAST: ["AE", "SA", "IR", "IQ", "IL", "YE", "SY", "OM", "KW", "QA", "BH"],
  EUROPE: ["FR", "DE", "NL", "BE", "AT", "CH", "IE", "IT", "ES", "PT", "GR", "PL", "CZ", "SE", "NO", "DK", "FI"],
  AFRICA: ["ZA", "NG", "EG", "MA", "KE"],
  NORTHAMERICA: ["US", "CA", "MX"],
  SOUTHAMERICA: ["BR", "AR", "CL", "CO", "PE"],
  OCEANIA: ["AU", "NZ"],
  AMERICA: ["US", "CA", "MX", "BR", "AR", "CL"],
  LATAM: ["MX", "BR", "AR", "CL", "CO", "PE"],
  GLOBAL: []
};

class GatewayServer {
  constructor() {
    this.prxIP = "";
    this.cachedPrxList = [];
    this.wss = null;
    this.httpServer = null;
    this.activeUDPConnections = new Map();
    this.CORS_HEADER_OPTIONS = CORS_HEADER_OPTIONS;
  }

  // ==================== HEALTH CHECK ====================
  handleHealthCheck(req, res) {
    res.writeHead(200, {
      'Content-Type': 'application/json',
      ...this.CORS_HEADER_OPTIONS
    });
    res.end(JSON.stringify({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      service: 'railway-gateway',
      uptime: process.uptime(),
      features: { websocket: true, tcp: true, udp: true, protocols: ['trojan', 'vmess', 'ss'] }
    }));
  }

  handleCorsPreflight(req, res) {
    res.writeHead(200, this.CORS_HEADER_OPTIONS);
    res.end();
  }

  // ==================== API ====================
  async handleApiRequest(req, res, parsedUrl) {
    if (parsedUrl.pathname === '/api/proxies') {
      const proxies = await this.getPrxList(process.env.PRX_BANK_URL);
      const format = parsedUrl.query.format || 'json';
      if (format === 'text') {
        res.writeHead(200, { 'Content-Type': 'text/plain', ...this.CORS_HEADER_OPTIONS });
        res.end(proxies.map(p => `${p.country} - ${p.prxIP}:${p.prxPort}`).join('\n'));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json', ...this.CORS_HEADER_OPTIONS });
      res.end(JSON.stringify(proxies, null, 2));
    }
  }

  // ==================== MAIN HANDLER ====================
  async handleHttpRequest(req, res) {
    const parsedUrl = url.parse(req.url, true);
    
    if (req.method === 'OPTIONS') { this.handleCorsPreflight(req, res); return; }
    if (parsedUrl.pathname === '/health') { this.handleHealthCheck(req, res); return; }
    if (parsedUrl.pathname.startsWith('/api/')) { await this.handleApiRequest(req, res, parsedUrl); return; }
    
    if (parsedUrl.pathname === '/') {
      const currentHost = req.headers.host || 'localhost:3000';
      const protocolWs = req.headers['x-forwarded-proto'] === 'https' ? 'wss' : 'ws';
      const protocolHttp = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
      const uptime = Math.floor(process.uptime());
      const ramUsed = Math.round(process.memoryUsage().heapUsed / 1024 / 1024);
      const nodeVersion = process.version;
      
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>RAILWAY GATEWAY // DASHBOARD</title>
  <script src="https://cdn.tailwindcss.com"><\/script>
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
  <style>
    @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@300;400;500;700&display=swap');
    body { font-family: 'JetBrains Mono', monospace; background-color: #0a0b10; }
    .cyber-glow { box-shadow: 0 0 15px rgba(59, 130, 246, 0.2); }
    .cyber-glow-green { box-shadow: 0 0 15px rgba(16, 185, 129, 0.4); }
    .neon-border { border: 1px solid rgba(59, 130, 246, 0.3); }
    .neon-border:hover { border-color: rgba(59, 130, 246, 0.8); }
    ::-webkit-scrollbar { width: 6px; height: 6px; }
    ::-webkit-scrollbar-track { background: #0f111a; }
    ::-webkit-scrollbar-thumb { background: #1e293b; border-radius: 3px; }
    ::-webkit-scrollbar-thumb:hover { background: #3b82f6; }
  </style>
</head>
<body class="text-slate-300 min-h-screen flex flex-col justify-between selection:bg-blue-600 selection:text-white">

  <header class="border-b border-slate-900 bg-[#0d0e16]/80 backdrop-blur-md sticky top-0 z-50 px-6 py-4">
    <div class="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
      <div class="flex items-center gap-3">
        <div class="h-10 w-10 rounded-lg bg-blue-600/10 border border-blue-500/30 flex items-center justify-center text-blue-400 cyber-glow animate-pulse">
          <i class="fa-solid fa-terminal text-lg"></i>
        </div>
        <div>
          <h1 class="text-xl font-bold tracking-wider text-white">RAILWAY_GATEWAY<span class="text-blue-500">.sys</span></h1>
          <p class="text-xs text-slate-500">CORE NODE ACTIVE & SECURED</p>
        </div>
      </div>
      <div class="flex items-center gap-4">
        <div class="flex items-center gap-2 bg-[#121420] neon-border px-4 py-2 rounded-lg">
          <span class="h-2.5 w-2.5 rounded-full bg-emerald-500 cyber-glow-green animate-ping"></span>
          <span class="text-xs font-semibold text-emerald-400 tracking-wider">SYSTEM ONLINE</span>
        </div>
      </div>
    </div>
  </header>

  <main class="max-w-7xl w-full mx-auto p-6 space-y-8 flex-grow">
    
    <!-- STATS -->
    <div class="grid grid-cols-1 md:grid-cols-4 gap-4">
      <div class="bg-[#0d0e16] neon-border p-5 rounded-xl flex items-center justify-between">
        <div><p class="text-xs text-slate-500 font-medium mb-1">SYSTEM UPTIME</p><p id="uptime-val" class="text-lg font-bold text-white">${uptime}s</p></div>
        <i class="fa-solid fa-clock text-slate-700 text-2xl"></i>
      </div>
      <div class="bg-[#0d0e16] neon-border p-5 rounded-xl flex items-center justify-between">
        <div><p class="text-xs text-slate-500 font-medium mb-1">RAM ALLOCATION</p><p class="text-lg font-bold text-white">${ramUsed} MB</p></div>
        <i class="fa-solid fa-microchip text-slate-700 text-2xl"></i>
      </div>
      <div class="bg-[#0d0e16] neon-border p-5 rounded-xl flex items-center justify-between">
        <div><p class="text-xs text-slate-500 font-medium mb-1">WS TUNNELING</p><p class="text-lg font-bold text-emerald-400">ENABLED</p></div>
        <i class="fa-solid fa-bolt text-emerald-900/50 text-2xl"></i>
      </div>
      <div class="bg-[#0d0e16] neon-border p-5 rounded-xl flex items-center justify-between">
        <div><p class="text-xs text-slate-500 font-medium mb-1">NODE VERSION</p><p class="text-lg font-bold text-blue-400">${nodeVersion}</p></div>
        <i class="fa-brands fa-node-js text-blue-900/50 text-2xl"></i>
      </div>
    </div>

    <!-- WEBSOCKET + REST -->
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
      
      <div class="bg-[#0d0e16] border border-slate-900 rounded-xl p-6 space-y-4">
        <div class="flex items-center gap-2 border-b border-slate-900 pb-3">
          <i class="fa-solid fa-network-wired text-blue-400"></i>
          <h2 class="text-md font-bold tracking-wide text-white">WEBSOCKET ROUTING ENDPOINTS</h2>
        </div>
        <div class="space-y-3 max-h-[420px] overflow-y-auto pr-1">
          <div class="bg-[#10121d] border border-slate-900/60 p-4 rounded-lg flex flex-col md:flex-row justify-between items-start md:items-center gap-3 hover:bg-[#121524] transition">
            <div><span class="text-xs bg-blue-500/10 text-blue-400 px-2 py-0.5 rounded font-bold border border-blue-500/20">TARGET COUNTRY</span><p class="text-sm font-semibold text-slate-200 mt-2">${protocolWs}://${currentHost}/ID</p></div>
            <button onclick="copyText('${protocolWs}://${currentHost}/ID')" class="text-xs bg-[#171a29] border border-slate-800 text-slate-400 hover:text-white hover:border-blue-500 px-3 py-1.5 rounded transition flex items-center gap-1.5 active:scale-95"><i class="fa-regular fa-copy"></i> COPY</button>
          </div>
          <div class="bg-[#10121d] border border-slate-900/60 p-4 rounded-lg flex flex-col md:flex-row justify-between items-start md:items-center gap-3 hover:bg-[#121524] transition">
            <div><span class="text-xs bg-purple-500/10 text-purple-400 px-2 py-0.5 rounded font-bold border border-purple-500/20">MULTI-COUNTRY</span><p class="text-sm font-semibold text-slate-200 mt-2">${protocolWs}://${currentHost}/PROXYLIST/ID,SG,JP</p></div>
            <button onclick="copyText('${protocolWs}://${currentHost}/PROXYLIST/ID,SG,JP')" class="text-xs bg-[#171a29] border border-slate-800 text-slate-400 hover:text-white hover:border-blue-500 px-3 py-1.5 rounded transition flex items-center gap-1.5 active:scale-95"><i class="fa-regular fa-copy"></i> COPY</button>
          </div>
          <div class="bg-[#10121d] border border-slate-900/60 p-4 rounded-lg flex flex-col md:flex-row justify-between items-start md:items-center gap-3 hover:bg-[#121524] transition">
            <div><span class="text-xs bg-amber-500/10 text-amber-400 px-2 py-0.5 rounded font-bold border border-amber-500/20">REGION</span><p class="text-sm font-semibold text-slate-200 mt-2">${protocolWs}://${currentHost}/ASIA</p></div>
            <button onclick="copyText('${protocolWs}://${currentHost}/ASIA')" class="text-xs bg-[#171a29] border border-slate-800 text-slate-400 hover:text-white hover:border-blue-500 px-3 py-1.5 rounded transition flex items-center gap-1.5 active:scale-95"><i class="fa-regular fa-copy"></i> COPY</button>
          </div>
          <div class="bg-[#10121d] border border-slate-900/60 p-4 rounded-lg flex flex-col md:flex-row justify-between items-start md:items-center gap-3 hover:bg-[#121524] transition">
            <div><span class="text-xs bg-pink-500/10 text-pink-400 px-2 py-0.5 rounded font-bold border border-pink-500/20">GLOBAL</span><p class="text-sm font-semibold text-slate-200 mt-2">${protocolWs}://${currentHost}/ALL</p></div>
            <button onclick="copyText('${protocolWs}://${currentHost}/ALL')" class="text-xs bg-[#171a29] border border-slate-800 text-slate-400 hover:text-white hover:border-blue-500 px-3 py-1.5 rounded transition flex items-center gap-1.5 active:scale-95"><i class="fa-regular fa-copy"></i> COPY</button>
          </div>
        </div>
      </div>

      <div class="bg-[#0d0e16] border border-slate-900 rounded-xl p-6 space-y-4">
        <div class="flex items-center gap-2 border-b border-slate-900 pb-3">
          <i class="fa-solid fa-gears text-emerald-400"></i>
          <h2 class="text-md font-bold tracking-wide text-white">REST API ENDPOINTS</h2>
        </div>
        <div class="space-y-3">
          <div class="bg-[#10121d] border border-slate-900/60 p-4 rounded-lg flex items-center justify-between hover:bg-[#121524] transition">
            <div><span class="text-[10px] bg-emerald-500/10 text-emerald-400 px-2 py-0.5 rounded font-bold border border-emerald-500/20 mr-2">GET</span><span class="text-xs text-slate-500 font-medium">JSON LIST</span><p class="text-sm font-semibold text-slate-200 mt-2">/api/proxies</p></div>
            <a href="${protocolHttp}://${currentHost}/api/proxies" target="_blank" class="text-xs bg-blue-600/10 border border-blue-500/20 text-blue-400 hover:bg-blue-600 hover:text-white px-3 py-1.5 rounded transition"><i class="fa-solid fa-arrow-up-right-from-square"></i></a>
          </div>
          <div class="bg-[#10121d] border border-slate-900/60 p-4 rounded-lg flex items-center justify-between hover:bg-[#121524] transition">
            <div><span class="text-[10px] bg-emerald-500/10 text-emerald-400 px-2 py-0.5 rounded font-bold border border-emerald-500/20 mr-2">GET</span><span class="text-xs text-slate-500 font-medium">HEALTH</span><p class="text-sm font-semibold text-slate-200 mt-2">/health</p></div>
            <a href="${protocolHttp}://${currentHost}/health" target="_blank" class="text-xs bg-blue-600/10 border border-blue-500/20 text-blue-400 hover:bg-blue-600 hover:text-white px-3 py-1.5 rounded transition"><i class="fa-solid fa-arrow-up-right-from-square"></i></a>
          </div>
        </div>
      </div>

    </div>

    <!-- CURL EXAMPLES -->
    <div class="bg-[#0d0e16] border border-slate-900 rounded-xl p-6 space-y-4">
      <div class="flex items-center gap-2 border-b border-slate-900 pb-3">
        <i class="fa-solid fa-terminal text-purple-400"></i>
        <h2 class="text-md font-bold tracking-wide text-white">CLI EXAMPLES</h2>
      </div>
      <div class="bg-[#07080e] rounded-lg p-5 border border-slate-950 font-mono text-xs sm:text-sm text-slate-400 space-y-4 overflow-x-auto">
        <div>
          <p class="text-slate-600 mb-1">// Query proxy list</p>
          <div class="flex items-center justify-between bg-[#0a0b12] p-3 rounded border border-slate-900">
            <span class="text-blue-400">curl ${protocolHttp}://${currentHost}/api/proxies</span>
            <button onclick="copyText('curl ${protocolHttp}://${currentHost}/api/proxies')" class="text-slate-600 hover:text-blue-400 transition"><i class="fa-regular fa-copy"></i></button>
          </div>
        </div>
        <div>
          <p class="text-slate-600 mb-1">// WebSocket tunnel</p>
          <div class="flex items-center justify-between bg-[#0a0b12] p-3 rounded border border-slate-900">
            <span class="text-purple-400">wscat -c ${protocolWs}://${currentHost}/ID</span>
            <button onclick="copyText('wscat -c ${protocolWs}://${currentHost}/ID')" class="text-slate-600 hover:text-purple-400 transition"><i class="fa-regular fa-copy"></i></button>
          </div>
        </div>
      </div>
    </div>

    <!-- ==================== VLESS & TROJAN GENERATOR (FULL WS SUPPORT) ==================== -->
    <div class="bg-[#0d0e16] border border-slate-900 rounded-xl p-6 space-y-5">
      <div class="flex items-center gap-2 border-b border-slate-900 pb-3">
        <i class="fa-solid fa-key text-yellow-400"></i>
        <h2 class="text-md font-bold tracking-wide text-white">VLESS / TROJAN WS GENERATOR</h2>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
        
        <!-- INPUT SECTION -->
        <div class="space-y-4">
          
          <!-- MODE: TLS / NTLS -->
          <div>
            <label class="text-xs text-slate-400 font-medium mb-1.5 block">Connection Mode</label>
            <div class="flex gap-2">
              <button id="modeTLS" onclick="setMode('tls')" class="flex-1 bg-emerald-600 text-white font-bold py-2 px-3 rounded-lg text-xs transition active:scale-95 border-2 border-emerald-400">
                🔒 TLS (Port 443)
              </button>
              <button id="modeNTLS" onclick="setMode('ntls')" class="flex-1 bg-[#10121d] border border-slate-700 text-slate-400 font-bold py-2 px-3 rounded-lg text-xs transition active:scale-95 hover:border-slate-500">
                🔓 NTLS (Port 80)
              </button>
            </div>
            <input type="hidden" id="connectionMode" value="tls">
          </div>

          <div>
            <label class="text-xs text-slate-400 font-medium mb-1.5 block">UUID / Password</label>
            <div class="flex gap-2">
              <input id="uuidInput" type="text" value="853b8456-0c0b-4bfa-b3b4-b2619248a9bc" class="w-full bg-[#10121d] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white font-mono focus:border-blue-500 focus:outline-none transition">
              <button id="randomUuidBtn" class="bg-blue-600/20 border border-blue-500/30 text-blue-400 hover:bg-blue-600 hover:text-white px-3 py-2 rounded-lg text-xs transition flex items-center gap-1 whitespace-nowrap">
                <i class="fa-solid fa-shuffle"></i> RANDOM
              </button>
            </div>
          </div>

          <div>
            <label class="text-xs text-slate-400 font-medium mb-1.5 block">Host / Domain</label>
            <input id="hostInput" type="text" value="${currentHost}" class="w-full bg-[#10121d] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white font-mono focus:border-blue-500 focus:outline-none transition">
          </div>

          <div>
            <label class="text-xs text-slate-400 font-medium mb-1.5 block">Port</label>
            <input id="portInput" type="text" value="443" class="w-full bg-[#10121d] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white font-mono focus:border-blue-500 focus:outline-none transition">
          </div>

          <div>
            <label class="text-xs text-slate-400 font-medium mb-1.5 block">Path (WebSocket)</label>
            <div class="flex gap-2">
              <select id="pathSelect" class="bg-[#10121d] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white font-mono focus:border-blue-500 focus:outline-none transition">
                <option value="/ALL">🌍 /ALL (Global)</option>
                <option value="/ID">🇮🇩 /ID (Indonesia)</option>
                <option value="/SG">🇸🇬 /SG (Singapore)</option>
                <option value="/JP">🇯🇵 /JP (Japan)</option>
                <option value="/US">🇺🇸 /US (USA)</option>
                <option value="/ASIA">🌏 /ASIA</option>
                <option value="/EUROPE">🇪🇺 /EUROPE</option>
                <option value="/PROXYLIST/ID,SG,JP">🔀 /PROXYLIST (Multi)</option>
              </select>
              <input id="pathInput" type="text" value="/ALL" class="w-full bg-[#10121d] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white font-mono focus:border-blue-500 focus:outline-none transition">
            </div>
            <p class="text-[10px] text-slate-600 mt-1">WebSocket path untuk routing proxy</p>
          </div>

          <!-- SNI -->
          <div>
            <label class="text-xs text-slate-400 font-medium mb-1.5 block"><i class="fa-solid fa-fingerprint text-purple-400 mr-1"></i> SNI (Server Name Indication)</label>
            <select id="sniSelect" class="w-full bg-[#10121d] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white font-mono focus:border-purple-500 focus:outline-none transition mb-2">
              <option value="business.whatsapp.com">📱 business.whatsapp.com</option>
              <option value="media-sin6-3.cdn.whatsapp.net">📡 media-sin6-3.cdn.whatsapp.net</option>
              <option value="c.whatsapp.com">💬 c.whatsapp.com</option>
              <option value="web.whatsapp.com">🌐 web.whatsapp.com</option>
              <option value="v.whatsapp.net">📞 v.whatsapp.net</option>
              <option value="custom">✏️ CUSTOM SNI...</option>
            </select>
            <input id="sniInput" type="text" value="business.whatsapp.com" class="w-full bg-[#10121d] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white font-mono focus:border-purple-500 focus:outline-none transition" placeholder="Ketik manual SNI custom...">
            <p class="text-[10px] text-slate-600 mt-1.5">SNI untuk TLS handshake (hanya berlaku untuk mode TLS)</p>
          </div>

          <div>
            <label class="text-xs text-slate-400 font-medium mb-1.5 block">Nama / Remark</label>
            <input id="remarkInput" type="text" value="KOPI KAPAL ⚡" class="w-full bg-[#10121d] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white font-mono focus:border-blue-500 focus:outline-none transition">
          </div>

          <button id="generateBtn" class="w-full bg-gradient-to-r from-yellow-500 to-orange-600 hover:from-yellow-400 hover:to-orange-500 text-black font-bold py-2.5 px-4 rounded-lg transition text-sm flex items-center justify-center gap-2 active:scale-95">
            <i class="fa-solid fa-bolt"></i> GENERATE ACCOUNTS
          </button>
        </div>

        <!-- OUTPUT SECTION -->
        <div class="space-y-3">
          <label class="text-xs text-slate-400 font-medium block">📋 Hasil Generate</label>
          
          <div class="space-y-2">
            <!-- VLESS Output -->
            <div class="bg-[#07080e] rounded-lg p-4 border border-slate-950">
              <div class="flex items-center justify-between mb-2">
                <span class="text-[10px] bg-purple-500/10 text-purple-400 px-2 py-0.5 rounded font-bold border border-purple-500/20">VLESS WS</span>
                <button onclick="copyText(document.getElementById('vlessOutput').textContent)" class="text-xs bg-[#171a29] border border-slate-800 text-slate-400 hover:text-purple-400 px-2 py-1 rounded transition flex items-center gap-1">
                  <i class="fa-regular fa-copy"></i> COPY
                </button>
              </div>
              <p id="vlessOutput" class="text-xs text-purple-300 font-mono break-all leading-relaxed bg-[#0a0b12] p-2 rounded border border-slate-900">Loading...</p>
            </div>

            <!-- TROJAN Output -->
            <div class="bg-[#07080e] rounded-lg p-4 border border-slate-950">
              <div class="flex items-center justify-between mb-2">
                <span class="text-[10px] bg-orange-500/10 text-orange-400 px-2 py-0.5 rounded font-bold border border-orange-500/20">TROJAN WS</span>
                <button onclick="copyText(document.getElementById('trojanOutput').textContent)" class="text-xs bg-[#171a29] border border-slate-800 text-slate-400 hover:text-orange-400 px-2 py-1 rounded transition flex items-center gap-1">
                  <i class="fa-regular fa-copy"></i> COPY
                </button>
              </div>
              <p id="trojanOutput" class="text-xs text-orange-300 font-mono break-all leading-relaxed bg-[#0a0b12] p-2 rounded border border-slate-900">Loading...</p>
            </div>
          </div>

          <!-- CLASH Output -->
          <div class="bg-[#10121d] border border-slate-800 rounded-lg p-3">
            <p class="text-[10px] text-slate-500 mb-1">🔗 FORMAT CLASH META</p>
            <pre id="clashOutput" class="text-[11px] text-slate-400 font-mono break-all leading-relaxed whitespace-pre-wrap bg-[#0a0b12] p-2 rounded border border-slate-900 max-h-48 overflow-y-auto">Loading...</pre>
          </div>
        </div>

      </div>
    </div>

  </main>

  <footer class="border-t border-slate-950 bg-[#07080d] px-6 py-4 text-center text-xs text-slate-600">
    <div class="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
      <p>&copy; 2025 RAILWAY GATEWAY</p>
      <p><i class="fa-solid fa-shield text-blue-500/40"></i> SECURED KERNEL TUNNEL</p>
    </div>
  </footer>

  <div id="toast" class="fixed bottom-6 right-6 bg-blue-600 text-white font-semibold px-4 py-2.5 rounded-lg shadow-lg opacity-0 pointer-events-none transition-all duration-300 transform translate-y-2 text-xs z-50 flex items-center gap-2">
    <i class="fa-solid fa-circle-check"></i> COPIED!
  </div>

  <script>
    function copyText(text) {
      navigator.clipboard.writeText(text).then(() => {
        const t = document.getElementById('toast');
        t.classList.remove('opacity-0', 'pointer-events-none', 'translate-y-2');
        t.classList.add('opacity-100', 'translate-y-0');
        setTimeout(() => { t.classList.remove('opacity-100', 'translate-y-0'); t.classList.add('opacity-0', 'pointer-events-none', 'translate-y-2'); }, 2500);
      });
    }

    let up = ${uptime};
    setInterval(() => { up++; document.getElementById('uptime-val').innerText = up + 's'; }, 1000);

    // ==================== MODE SWITCH ====================
    let currentMode = 'tls';
    function setMode(mode) {
      currentMode = mode;
      const btnTLS = document.getElementById('modeTLS');
      const btnNTLS = document.getElementById('modeNTLS');
      const portInput = document.getElementById('portInput');
      const sniInput = document.getElementById('sniInput');
      
      if (mode === 'tls') {
        btnTLS.className = 'flex-1 bg-emerald-600 text-white font-bold py-2 px-3 rounded-lg text-xs transition active:scale-95 border-2 border-emerald-400';
        btnNTLS.className = 'flex-1 bg-[#10121d] border border-slate-700 text-slate-400 font-bold py-2 px-3 rounded-lg text-xs transition active:scale-95 hover:border-slate-500';
        portInput.value = '443';
        sniInput.disabled = false;
        sniInput.classList.remove('opacity-50');
      } else {
        btnNTLS.className = 'flex-1 bg-orange-600 text-white font-bold py-2 px-3 rounded-lg text-xs transition active:scale-95 border-2 border-orange-400';
        btnTLS.className = 'flex-1 bg-[#10121d] border border-slate-700 text-slate-400 font-bold py-2 px-3 rounded-lg text-xs transition active:scale-95 hover:border-slate-500';
        portInput.value = '80';
        sniInput.disabled = true;
        sniInput.classList.add('opacity-50');
      }
      document.getElementById('connectionMode').value = mode;
      generateAccounts();
    }

    // ==================== GENERATOR ====================
    function generateUUID() {
      const u = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random()*16|0; return (c==='x'?r:(r&0x3|0x8)).toString(16); });
      document.getElementById('uuidInput').value = u;
      generateAccounts();
    }

    function generateTrojanPass() {
      const ch = 'abcdefghijklmnopqrstuvwxyz0123456789';
      let p = '';
      for(let i=0;i<36;i++) { if(i===8||i===13||i===18||i===23)p+='-'; else p+=ch.charAt(Math.floor(Math.random()*ch.length)); }
      return p;
    }

    function generateAccounts() {
      try {
        const uuid = document.getElementById('uuidInput').value.trim() || '853b8456-0c0b-4bfa-b3b4-b2619248a9bc';
        const host = document.getElementById('hostInput').value.trim() || '${currentHost}';
        const port = document.getElementById('portInput').value.trim() || '443';
        const path = document.getElementById('pathInput').value.trim() || '/ALL';
        const sni = document.getElementById('sniInput').value.trim() || 'business.whatsapp.com';
        const remark = document.getElementById('remarkInput').value.trim() || 'KOPI KAPAL';
        const mode = currentMode;
        
        const encodedPath = encodeURIComponent(path);
        const encodedRemark = encodeURIComponent(remark);
        
        let security, sniParam;
        if (mode === 'tls') {
          security = 'tls';
          sniParam = '&sni=' + sni;
        } else {
          security = 'none';
          sniParam = '';
        }

        // VLESS WS
        const vlessUrl = 'vless://' + uuid + '@' + host + ':' + port +
                         '?encryption=none&security=' + security +
                         sniParam +
                         '&fp=randomized&type=ws&host=' + host +
                         '&path=' + encodedPath + '#' + encodedRemark;

        // TROJAN WS
        const trojanPass = generateTrojanPass();
        const trojanUrl = 'trojan://' + trojanPass + '@' + host + ':' + port +
                          '?security=' + security +
                          sniParam +
                          '&type=ws&host=' + host +
                          '&path=' + encodedPath + '#' + encodedRemark;

        document.getElementById('vlessOutput').textContent = vlessUrl;
        document.getElementById('trojanOutput').textContent = trojanUrl;

        // CLASH META
        document.getElementById('clashOutput').textContent = 
          '- name: "' + remark + ' VLESS WS"\n' +
          '  type: vless\n' +
          '  server: ' + host + '\n' +
          '  port: ' + port + '\n' +
          '  uuid: ' + uuid + '\n' +
          '  network: ws\n' +
          '  tls: ' + (mode === 'tls') + '\n' +
          '  udp: true\n' +
          (mode === 'tls' ? '  sni: "' + sni + '"\n' : '') +
          '  client-fingerprint: randomized\n' +
          '  ws-opts:\n' +
          '    path: "' + path + '"\n' +
          '    headers:\n' +
          '      host: "' + host + '"\n\n' +
          '- name: "' + remark + ' TROJAN WS"\n' +
          '  type: trojan\n' +
          '  server: ' + host + '\n' +
          '  port: ' + port + '\n' +
          '  password: ' + trojanPass + '\n' +
          '  network: ws\n' +
          '  tls: ' + (mode === 'tls') + '\n' +
          '  udp: true\n' +
          (mode === 'tls' ? '  sni: "' + sni + '"\n' : '') +
          '  ws-opts:\n' +
          '    path: "' + path + '"\n' +
          '    headers:\n' +
          '      host: "' + host + '"';
      } catch(err) { console.error('Generator Error:', err); }
    }

    // Init
    setTimeout(generateAccounts, 300);
    setTimeout(() => {
      ['uuidInput','hostInput','portInput','pathInput','sniInput','remarkInput'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('input', generateAccounts);
      });
      const pathSelect = document.getElementById('pathSelect');
      if (pathSelect) pathSelect.addEventListener('change', function() {
        document.getElementById('pathInput').value = this.value;
        generateAccounts();
      });
      const sniSelect = document.getElementById('sniSelect');
      if (sniSelect) sniSelect.addEventListener('change', function() {
        const sniInput = document.getElementById('sniInput');
        if (this.value === 'custom') { sniInput.value = ''; sniInput.focus(); }
        else { sniInput.value = this.value; generateAccounts(); }
      });
      const genBtn = document.getElementById('generateBtn');
      if (genBtn) genBtn.addEventListener('click', function(e) { e.preventDefault(); generateAccounts(); });
      const randBtn = document.getElementById('randomUuidBtn');
      if (randBtn) randBtn.addEventListener('click', function(e) { e.preventDefault(); generateUUID(); });
    }, 600);
  </script>
</body>
</html>`);
      return;
    }
    
    const targetReversePrx = process.env.REVERSE_PRX_TARGET;
    if (targetReversePrx) {
      await this.reverseWeb(req, res, targetReversePrx);
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not Found');
    }
  }

  // ==================== PROXY LIST ====================
  async getKVPrxList(kvPrxUrl = KV_PRX_URL) {
    if (!kvPrxUrl) throw new Error("No URL");
    try {
      const r = await fetch(kvPrxUrl);
      if (r.status == 200) return await r.json();
      return {};
    } catch(e) { return {}; }
  }

  async getPrxList(prxBankUrl) {
    if (!prxBankUrl) return [];
    try {
      const r = await fetch(prxBankUrl);
      if (r.status === 200) {
        const data = await r.json();
        return data.map(p => {
          const ip = p.prxIP || p.ip || p.server;
          const port = p.prxPort || p.port;
          const country = p.country || p.cc || 'XX';
          if (!ip || !port) return null;
          return { prxIP: ip, prxPort: port, country: country.toUpperCase() };
        }).filter(Boolean);
      }
      return [];
    } catch(e) { return []; }
  }

  // ==================== REVERSE PROXY ====================
  async reverseWeb(request, response, target, targetPath) {
    try {
      const targetUrl = new URL(request.url);
      const tc = target.split(":");
      targetUrl.hostname = tc[0];
      targetUrl.port = tc[1] || "443";
      targetUrl.pathname = targetPath || targetUrl.pathname;

      const opts = {
        hostname: targetUrl.hostname, port: targetUrl.port,
        path: targetUrl.pathname + targetUrl.search,
        method: request.method,
        headers: { ...request.headers }
      };
      opts.headers['host'] = targetUrl.hostname;

      const preq = (targetUrl.protocol === 'https:' ? https : http).request(opts, (pres) => {
        response.writeHead(pres.statusCode, {
          ...Object.fromEntries(Object.entries(this.CORS_HEADER_OPTIONS)),
          ...Object.fromEntries(Object.entries(pres.headers)),
          'x-proxied-by': 'Railway Gateway'
        });
        pres.pipe(response);
      });

      preq.on('error', (e) => { response.writeHead(500); response.end('Proxy error'); });

      if (request.method !== 'GET' && request.method !== 'HEAD') {
        let body = [];
        request.on('data', (c) => body.push(c)).on('end', () => { preq.write(Buffer.concat(body)); preq.end(); });
      } else { preq.end(); }
    } catch(e) { response.writeHead(500); response.end('Internal error'); }
  }

  // ==================== WEBSOCKET ====================
  async handleWebSocketConnection(ws, request) {
    try {
      const parsedUrl = url.parse(request.url, true);
      const path = parsedUrl.pathname;
      console.log(`WS: ${path}`);

      const proxyListMatch = path.match(/^\/PROXYLIST\/([A-Z]{2}(,[A-Z]{2})*)$/i);
      const allMatch = path.match(/^\/ALL(\d+)?$/i);
      const putarMatch = path.match(/^\/PUTAR(\d+)?$/i);
      const regionMatch = path.match(/^\/([A-Z]+)(\d+)?$/i);
      const ipPortMatch = path.match(/^\/(.+[:=-]\d+)$/);

      if (proxyListMatch) {
        const ccs = proxyListMatch[1].toUpperCase().split(",");
        const proxies = await this.getPrxList(process.env.PRX_BANK_URL);
        if (proxies.length === 0) {
          const kv = await this.getKVPrxList();
          const avail = ccs.filter(c => kv[c]?.length > 0);
          if (avail.length === 0) { ws.close(1000, "No proxies"); return; }
          const k = avail[Math.floor(Math.random() * avail.length)];
          this.prxIP = kv[k][Math.floor(Math.random() * kv[k].length)];
        } else {
          const fp = proxies.filter(p => ccs.includes(p.country));
          if (fp.length === 0) { ws.close(1000, "No proxies"); return; }
          const rp = fp[Math.floor(Math.random() * fp.length)];
          this.prxIP = rp.prxIP + ':' + rp.prxPort;
        }
        console.log('Proxy:', this.prxIP);
        await this.websocketHandler(ws);
        return;
      }

      if (allMatch) {
        const proxies = await this.getPrxList(process.env.PRX_BANK_URL);
        const idx = allMatch[1] ? parseInt(allMatch[1]) - 1 : null;
        if (proxies.length === 0) {
          const kv = await this.getKVPrxList();
          const all = Object.values(kv).flat();
          if (all.length === 0) { ws.close(1000, "No proxies"); return; }
          this.prxIP = idx !== null ? (all[idx] || all[0]) : all[Math.floor(Math.random() * all.length)];
        } else {
          let sel;
          if (idx === null) { sel = proxies[Math.floor(Math.random() * proxies.length)]; }
          else {
            const grp = proxies.reduce((a,p) => { if(!a[p.country])a[p.country]=[]; a[p.country].push(p); return a; }, {});
            const byIdx = [];
            for(const c in grp) { if(idx < grp[c].length) byIdx.push(grp[c][idx]); }
            if(byIdx.length === 0) { ws.close(1000, "No proxy at index"); return; }
            sel = byIdx[Math.floor(Math.random() * byIdx.length)];
          }
          this.prxIP = sel.prxIP + ':' + sel.prxPort;
        }
        console.log('Proxy:', this.prxIP);
        await this.websocketHandler(ws);
        return;
      }

      if (regionMatch && REGION_MAP[regionMatch[1].toUpperCase()]) {
        const rk = regionMatch[1].toUpperCase();
        const idx = regionMatch[2] ? parseInt(regionMatch[2]) - 1 : null;
        const countries = rk === "GLOBAL" ? [] : REGION_MAP[rk];
        const proxies = await this.getPrxList(process.env.PRX_BANK_URL);
        if (proxies.length === 0) {
          const kv = await this.getKVPrxList();
          let avail = [];
          if (rk === "GLOBAL") avail = Object.values(kv).flat();
          else for(const c of countries) { if(kv[c]) avail.push(...kv[c]); }
          if (avail.length === 0) { ws.close(1000, "No proxies for region"); return; }
          this.prxIP = idx !== null ? (avail[idx] || avail[0]) : avail[Math.floor(Math.random() * avail.length)];
        } else {
          const fp = rk === "GLOBAL" ? proxies : proxies.filter(p => countries.includes(p.country));
          if (fp.length === 0) { ws.close(1000, "No proxies for region"); return; }
          const sel = idx !== null ? (fp[idx] || fp[0]) : fp[Math.floor(Math.random() * fp.length)];
          this.prxIP = sel.prxIP + ':' + sel.prxPort;
        }
        console.log('Proxy:', this.prxIP);
        await this.websocketHandler(ws);
        return;
      }

      if (ipPortMatch) {
        this.prxIP = ipPortMatch[1].replace(/[=:-]/, ":");
        console.log('Direct:', this.prxIP);
        await this.websocketHandler(ws);
        return;
      }

      // Legacy
      if (path.length === 4 || path.includes(',')) {
        const keys = path.replace("/", "").toUpperCase().split(",");
        const k = keys[Math.floor(Math.random() * keys.length)];
        const kv = await this.getKVPrxList();
        if (kv[k]?.length > 0) {
          this.prxIP = kv[k][Math.floor(Math.random() * kv[k].length)];
          await this.websocketHandler(ws);
          return;
        }
        ws.close(1000, "No proxies");
        return;
      }

      ws.close(1000, "Invalid path");
    } catch(e) { console.error('WS error:', e); ws.close(1011, 'Error'); }
  }

  async websocketHandler(ws) {
    let al = "", pl = "";
    const log = (i, e) => console.log('[' + al + ':' + pl + '] ' + i, e || "");
    let rsw = { value: null };

    ws.on('message', async (msg) => {
      try {
        const chunk = Buffer.from(msg);
        if (rsw.value) { rsw.value.write(chunk); return; }

        const proto = await this.protocolSniffer(chunk);
        let ph;
        if (proto === horse) ph = this.readHorseHeader(chunk);
        else if (proto === flash) ph = this.readFlashHeader(chunk);
        else ph = this.readSsHeader(chunk);

        al = ph.addressRemote;
        pl = ph.portRemote + ' -> ' + (ph.isUDP ? "UDP" : "TCP");
        if (ph.hasError) throw new Error(ph.message);

        if (ph.isUDP) {
          return await this.handleUDPOutbound(ph.addressRemote, ph.portRemote, chunk.slice(ph.rawDataIndex), ws, ph.version, log);
        }

        this.handleTCPOutBound(rsw, ph.addressRemote, ph.portRemote, ph.rawClientData, ws, ph.version, log);
      } catch(e) { console.error('WS msg error:', e); ws.close(1011, e.message); }
    });

    ws.on('close', () => { if (rsw.value) rsw.value.end(); this.cleanupUDPConnections(ws); });
    ws.on('error', (e) => { console.error('WS error:', e); this.cleanupUDPConnections(ws); });
  }

  async protocolSniffer(buf) {
    if (buf.length >= 62) {
      const d = buf.slice(56, 60);
      if (d[0] === 0x0d && d[1] === 0x0a && [0x01,0x03,0x7f].includes(d[2]) && [0x01,0x03,0x04].includes(d[3])) return horse;
    }
    const h = buf.slice(1, 17).toString('hex');
    if (h.match(/^[0-9a-f]{8}[0-9a-f]{4}4[0-9a-f]{3}[89ab][0-9a-f]{3}[0-9a-f]{12}$/i)) return flash;
    return "ss";
  }

  handleTCPOutBound(rs, ar, pr, raw, ws, rh, log) {
    const cw = (a, p) => new Promise((res, rej) => {
      const s = net.createConnection({ host: a, port: p }, () => { log('connected'); s.write(raw); res(s); });
      s.on('error', rej);
    });
    const retry = async () => {
      try {
        const s = await cw(this.prxIP.split(/[:=-]/)[0] || ar, this.prxIP.split(/[:=-]/)[1] || pr);
        rs.value = s;
        s.on('close', () => ws.close());
        s.on('error', () => ws.close());
        this.remoteSocketToWS(s, ws, rh, null, log);
      } catch(e) { ws.close(); }
    };
    cw(ar, pr).then(s => {
      rs.value = s;
      s.on('close', () => ws.close());
      s.on('error', () => ws.close());
      this.remoteSocketToWS(s, ws, rh, retry, log);
    }).catch(() => retry());
  }

  async handleUDPOutbound(ta, tp, data, ws, rh, log) {
    return new Promise((resolve) => {
      try {
        let h = rh;
        const key = ta + ':' + tp + ':' + Date.now();
        const sock = dgram.createSocket('udp4');
        this.activeUDPConnections.set(key, { socket: sock, webSocket: ws });
        sock.on('error', () => { try{sock.close()}catch(_){} this.activeUDPConnections.delete(key); });
        sock.send(data, tp, ta, (e) => { if(e){ try{sock.close()}catch(_){} this.activeUDPConnections.delete(key); } });
        sock.on('message', (msg) => {
          if (ws.readyState === WebSocket.OPEN) {
            if (h) { ws.send(Buffer.concat([Buffer.from(h), msg])); h = null; }
            else ws.send(msg);
          }
        });
        sock.on('close', () => this.activeUDPConnections.delete(key));
        let t = setTimeout(() => { try{sock.close()}catch(_){} this.activeUDPConnections.delete(key); }, 30000);
        sock.on('message', () => { clearTimeout(t); t = setTimeout(() => { try{sock.close()}catch(_){} this.activeUDPConnections.delete(key); }, 30000); });
      } catch(e) { console.error('UDP error:', e.message); }
    });
  }

  cleanupUDPConnections(ws) {
    for (const [k, c] of this.activeUDPConnections) {
      if (c.webSocket === ws) { try { c.socket.close(); } catch(_) {} this.activeUDPConnections.delete(k); }
    }
  }

  readSsHeader(buf) {
    const at = buf[0]; let al = 0, avi = 1, av = "";
    if (at === 1) { al = 4; av = Array.from(buf.slice(avi, avi+al)).join("."); }
    else if (at === 3) { al = buf[avi]; avi += 1; av = buf.slice(avi, avi+al).toString(); }
    else if (at === 4) { al = 16; const ip = []; for(let i=0;i<8;i++) ip.push(buf.readUInt16BE(avi+i*2).toString(16)); av = ip.join(":"); }
    else return { hasError: true, message: 'Invalid addr type: ' + at };
    if (!av) return { hasError: true, message: 'Address empty' };
    const pi = avi + al; const pr = buf.readUInt16BE(pi);
    return { hasError: false, addressRemote: av, portRemote: pr, rawDataIndex: pi+2, rawClientData: buf.slice(pi+2), version: null, isUDP: pr == 53 };
  }

  readFlashHeader(buf) {
    const v = buf[0]; let udp = false;
    const ol = buf[17]; const cmd = buf[18+ol];
    if (cmd === 2) udp = true; else if (cmd !== 1) return { hasError: true, message: 'Cmd ' + cmd + ' unsupported' };
    const pi = 18+ol+1; const pr = buf.readUInt16BE(pi);
    let ai = pi+2; const at = buf[ai]; let al = 0, avi = ai+1, av = "";
    if (at === 1) { al = 4; av = Array.from(buf.slice(avi, avi+al)).join("."); }
    else if (at === 2) { al = buf[avi]; avi += 1; av = buf.slice(avi, avi+al).toString(); }
    else if (at === 3) { al = 16; const ip = []; for(let i=0;i<8;i++) ip.push(buf.readUInt16BE(avi+i*2).toString(16)); av = ip.join(":"); }
    else return { hasError: true, message: 'Invalid addr type: ' + at };
    if (!av) return { hasError: true, message: 'Address empty' };
    return { hasError: false, addressRemote: av, portRemote: pr, rawDataIndex: avi+al, rawClientData: buf.slice(avi+al), version: Buffer.from([v,0]), isUDP: udp };
  }

  readHorseHeader(buf) {
    const db = buf.slice(58);
    if (db.length < 6) return { hasError: true, message: 'Invalid data' };
    let udp = false;
    if (db[0] == 3) udp = true; else if (db[0] != 1) throw new Error('Unsupported cmd');
    let at = db[1]; let al = 0, avi = 2, av = "";
    if (at === 1) { al = 4; av = Array.from(db.slice(avi, avi+al)).join("."); }
    else if (at === 3) { al = db[avi]; avi += 1; av = db.slice(avi, avi+al).toString(); }
    else if (at === 4) { al = 16; const ip = []; for(let i=0;i<8;i++) ip.push(db.readUInt16BE(avi+i*2).toString(16)); av = ip.join(":"); }
    else return { hasError: true, message: 'Invalid addr type: ' + at };
    if (!av) return { hasError: true, message: 'Address empty' };
    const pi = avi + al; const pr = db.readUInt16BE(pi);
    return { hasError: false, addressRemote: av, portRemote: pr, rawDataIndex: pi+4, rawClientData: db.slice(pi+4), version: null, isUDP: udp };
  }

  remoteSocketToWS(rs, ws, rh, retry, log) {
    let h = rh, hasData = false;
    rs.on('data', (chunk) => {
      hasData = true;
      if (ws.readyState !== WebSocket.OPEN) { rs.destroy(); return; }
      if (h) { ws.send(Buffer.concat([Buffer.from(h), chunk])); h = null; }
      else ws.send(chunk);
    });
    rs.on('close', () => { if (!hasData && retry) retry(); });
    rs.on('error', (e) => console.error('Socket error:', e));
  }

  start(port = process.env.PORT || 3000) {
    const server = http.createServer((req, res) => {
      this.handleHttpRequest(req, res).catch(e => { console.error('HTTP error:', e); res.writeHead(500); res.end('Error'); });
    });

    this.wss = new WebSocket.Server({ server, perMessageDeflate: false });
    this.wss.on('connection', (ws, req) => this.handleWebSocketConnection(ws, req));

    const shutdown = () => {
      console.log('Shutting down...');
      if (this.wss) { this.wss.clients.forEach(c => { if (c.readyState === WebSocket.OPEN) c.close(); }); this.wss.close(); }
      for (const [k, c] of this.activeUDPConnections) { try { c.socket.close(); } catch(_) {} }
      this.activeUDPConnections.clear();
      if (this.httpServer) this.httpServer.close(() => { console.log('Closed'); process.exit(0); });
      setTimeout(() => process.exit(1), 10000);
    };

    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);

    server.listen(port, '0.0.0.0', () => {
      console.log('✅ Railway Gateway running on port ' + port);
      console.log('🌐 http://localhost:' + port);
      console.log('🔌 ws://localhost:' + port);
    });

    this.httpServer = server;
    server.on('error', (e) => { if (e.code === 'EADDRINUSE') { console.error('Port ' + port + ' in use'); process.exit(1); } });
  }
}

if (require.main === module) {
  const server = new GatewayServer();
  try { require('dotenv').config(); } catch(e) {}
  server.start(process.env.PORT || 3000);
}

module.exports = GatewayServer;