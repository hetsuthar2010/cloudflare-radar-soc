import express from "express";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

dotenv.config();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 3000);
const API_BASE = "https://api.cloudflare.com/client/v4";
const CACHE_TTL = Math.max(30, Number(process.env.CACHE_TTL_SECONDS || 240)) * 1000;

app.disable("x-powered-by");
app.use(express.static(path.join(__dirname, "public"), { maxAge: "1h" }));

let cached = null;
let cachedAt = 0;
let inFlight = null;

async function radar(pathname) {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!token) {
    const error = new Error("Cloudflare API token is not configured on the server.");
    error.status = 503;
    throw error;
  }
  const url = new URL(API_BASE + pathname);
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    signal: AbortSignal.timeout(15000)
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.success === false) {
    const message = body?.errors?.map(e => e.message).filter(Boolean).join("; ")
      || body?.error || `Cloudflare API returned HTTP ${response.status}`;
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  return body.result || {};
}

function firstArray(result) {
  if (!result || typeof result !== "object") return [];
  const key = Object.keys(result).find(k => /^top_\d+$/.test(k) && Array.isArray(result[k]));
  return key ? result[key] : [];
}
function firstSummary(result) {
  if (!result || typeof result !== "object") return {};
  const key = Object.keys(result).find(k => /^summary_\d+$/.test(k) && result[k] && typeof result[k] === "object");
  return key ? result[key] : {};
}
function cleanAttack(row, index) {
  return {
    rank: Number(row.rank || index + 1),
    origin: row.originCountryName || row.originCountryAlpha2 || "Unknown",
    originCode: row.originCountryAlpha2 || "",
    target: row.targetCountryName || row.targetCountryAlpha2 || "Unknown",
    targetCode: row.targetCountryAlpha2 || "",
    value: Number(row.value || 0)
  };
}
function metaInfo(results) {
  const metas = results.map(x => x?.meta).filter(Boolean);
  return {
    lastUpdated: metas.map(m => m.lastUpdated).filter(Boolean).sort().at(-1) || null,
    dateRange: metas.find(m => m.dateRange)?.dateRange || null
  };
}

async function loadDashboard() {
  const jobs = [
    ["layer3", "/radar/attacks/layer3/top/attacks?dateRange=1d&limit=10&format=json"],
    ["layer7", "/radar/attacks/layer7/top/attacks?dateRange=1d&limit=10&format=json"],
    ["protocols", "/radar/attacks/layer3/summary/protocol?dateRange=1d&format=json"],
    ["mitigations", "/radar/attacks/layer7/summary/mitigation_product?dateRange=1d&format=json"]
  ];
  const settled = await Promise.allSettled(jobs.map(([, p]) => radar(p)));
  const results = {};
  const errors = {};
  settled.forEach((item, i) => {
    const key = jobs[i][0];
    if (item.status === "fulfilled") results[key] = item.value;
    else errors[key] = item.reason?.message || "Request failed";
  });

  const l3 = results.layer3 || {};
  const l7 = results.layer7 || {};
  const protocols = firstSummary(results.protocols);
  const mitigations = firstSummary(results.mitigations);
  const l3Rows = firstArray(l3).map(cleanAttack);
  const l7Rows = firstArray(l7).map(cleanAttack);

  return {
    generatedAt: new Date().toISOString(),
    source: "Cloudflare Radar",
    window: "Rolling 24 hours",
    refreshSeconds: Math.round(CACHE_TTL / 1000),
    status: Object.keys(results).length === 4 ? "healthy" : Object.keys(results).length ? "partial" : "error",
    lastUpdated: metaInfo([l3, l7, results.protocols, results.mitigations]).lastUpdated,
    attacks: { layer3: l3Rows, layer7: l7Rows },
    protocols: Object.entries(protocols).map(([name, value]) => ({ name, value: Number(value) })).sort((a,b) => b.value-a.value),
    mitigations: Object.entries(mitigations).map(([name, value]) => ({ name, value: Number(value) })).sort((a,b) => b.value-a.value),
    errors
  };
}

app.get("/health", (_req, res) => res.json({ ok: true, service: "cloudflare-radar-soc" }));

app.get("/api/dashboard", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  if (cached && Date.now() - cachedAt < CACHE_TTL) {
    return res.json({ ...cached, cached: true, cacheAgeSeconds: Math.floor((Date.now() - cachedAt) / 1000) });
  }
  try {
    if (!inFlight) inFlight = loadDashboard();
    const data = await inFlight;
    cached = data;
    cachedAt = Date.now();
    inFlight = null;
    res.json({ ...data, cached: false, cacheAgeSeconds: 0 });
  } catch (error) {
    inFlight = null;
    res.status(error.status || 502).json({
      status: "error",
      message: error.message,
      hint: "Check the server's CLOUDFLARE_API_TOKEN and its Radar read permissions."
    });
  }
});

app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.listen(PORT, () => console.log(`SOC dashboard listening on port ${PORT}`));
