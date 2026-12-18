# RadarSOC — Cloudflare Radar monitoring dashboard

A dark SOC-style dashboard for Cloudflare Radar's aggregated Layer 3 and Layer 7 attack telemetry. It includes top origin/target country pairs, protocol distribution, mitigation-product distribution, a geographic route map, provider timestamps, and automatic refresh.

## What the data means

This is **not** a packet sniffer, incident feed, or complete internet-wide attack detector. Cloudflare Radar provides aggregated observations from Cloudflare's network. The route map visualizes the country pairs returned by Radar; it does not locate individual devices or attackers. Layer 3 source-country attribution can refer to Cloudflare data-center locations because IP spoofing affects attribution.

## Requirements

- Node.js 20+
- A Cloudflare API token with read access to Radar data
- A Render account for online hosting (or any Node.js host)

## 1. Create a Cloudflare API token

1. Open the Cloudflare dashboard and go to **My Profile → API Tokens**.
2. Create a custom token for this dashboard.
3. Grant the Radar read permission required by the Radar API in your account. Cloudflare's first-request guide describes the **Account → Radar → Read** permission. Some endpoint reference pages describe **User Details Read**; if the API returns a permission error, review the endpoint's accepted permissions in the current Cloudflare API reference and adjust the token accordingly.
4. Copy the token once. Treat it as a password.

Official guide: https://developers.cloudflare.com/radar/get-started/first-request/

## 2. Run locally (optional)

```bash
npm install
cp .env.example .env
```

Edit `.env` and set:

```env
CLOUDFLARE_API_TOKEN=your_real_token_here
PORT=3000
CACHE_TTL_SECONDS=240
```

Then run:

```bash
npm start
```

Open http://localhost:3000

Never commit `.env` or paste your token into `public/app.js`.

## 3. Deploy online with Render

1. Create a new GitHub repository and upload these project files.
2. Push the repository to GitHub.
3. In Render, choose **New → Blueprint** and connect the repository containing `render.yaml`.
4. Render reads `render.yaml` and creates the Node web service.
5. In the Render service's **Environment** settings, add `CLOUDFLARE_API_TOKEN` with your real token. Do not put the token in GitHub.
6. Deploy. Render will provide a public `https://...onrender.com` URL.
7. Open the URL and check that the feed status changes to `ONLINE` or `PARTIAL`.

The `/health` endpoint should return `{"ok":true,...}`.

## API behavior

The server calls these Cloudflare Radar endpoints:

- `/radar/attacks/layer3/top/attacks?dateRange=1d&limit=10&format=json`
- `/radar/attacks/layer7/top/attacks?dateRange=1d&limit=10&format=json`
- `/radar/attacks/layer3/summary/protocol?dateRange=1d&format=json`
- `/radar/attacks/layer7/summary/mitigation_product?dateRange=1d&format=json`

The server caches the combined response for `CACHE_TTL_SECONDS` (default 240 seconds) to reduce API calls. The browser refreshes every five minutes. Some sections can show partial data if an endpoint is unavailable or your token lacks permission for it.

## Troubleshooting

- **503 / token not configured:** add `CLOUDFLARE_API_TOKEN` to the hosting provider's environment variables and redeploy/restart.
- **401:** token is invalid, expired, or copied incorrectly.
- **403 / permission error:** review the token's Radar read permissions and the current endpoint's accepted permissions.
- **Partial status:** hover over the feed status or inspect the service logs; one or more endpoints may have failed.
- **Map is blank:** check whether your browser or network blocks the CARTO tile server or Leaflet CDN.
- **Render free instance sleeps:** the first request after inactivity may take longer.

## Security

- API token is read only by `server.js` from environment variables.
- The frontend calls only this app's `/api/dashboard` route.
- Do not commit `.env`, expose the token in browser code, or share the token in screenshots.
- Rotate the token immediately if it is accidentally exposed.
