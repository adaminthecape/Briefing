import { chmod, mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');
const outDir = resolve(repoRoot, 'dist', 'cloud-server-portable');

await mkdir(outDir, { recursive: true });

await build({
	entryPoints: [resolve(repoRoot, 'src', 'cloud-server', 'server.ts')],
	bundle: true,
	platform: 'node',
	target: 'node20',
	format: 'esm',
	minify: true,
	outfile: resolve(outDir, 'server.mjs'),
	banner: {
		js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
	},
});

const envExample = `# Bind to localhost when using Tailscale Serve, or 0.0.0.0 for direct LAN access.
CLOUD_SERVER_HOST=127.0.0.1
CLOUD_SERVER_PORT=3200

# Directory where encrypted sync blobs and workspace data are stored.
CLOUD_ROOT=./data

# Shared secrets (at least 16 characters). Run ./setup.sh to auto-generate these.
CLOUD_SERVER_KEY=replace-with-random-secret-at-least-16-chars
CLOUD_JWT_SECRET=replace-with-another-random-secret-16-chars

# Optional JWT lifetime in seconds (default: 604800 = 7 days)
# CLOUD_JWT_TTL_SECONDS=604800
`;

const setupSh = `#!/usr/bin/env sh
set -eu

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js 20+ is required. Install Node.js and re-run ./setup.sh."
  exit 1
fi

NODE_MAJOR=$(node -p "process.versions.node.split('.')[0]")
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "Warning: Node.js 20+ is recommended (found $(node -v))."
fi

mkdir -p ./data

if [ ! -f .env ]; then
  SERVER_KEY=$(node -e "console.log(require('crypto').randomBytes(24).toString('hex'))")
  JWT_SECRET=$(node -e "console.log(require('crypto').randomBytes(24).toString('hex'))")
  cat > .env <<EOF
CLOUD_SERVER_HOST=127.0.0.1
CLOUD_SERVER_PORT=3200
CLOUD_ROOT=./data
CLOUD_SERVER_KEY=$SERVER_KEY
CLOUD_JWT_SECRET=$JWT_SECRET
EOF
  chmod 600 .env
  echo "Created .env with generated secrets."
  echo "Your CLOUD_SERVER_KEY (paste this into Prepbench Sync Settings): $SERVER_KEY"
else
  echo ".env already exists; leaving it untouched."
fi

echo ""
echo "Next steps:"
echo "  1. Start the server:       node server.mjs"
echo "  2. (Optional) Tailscale:   tailscale serve --bg http://127.0.0.1:3200"
`;

const readmeMd = `# Prepbench Portable Cloud Sync Server

Self-contained zero-knowledge sync server (\`server.mjs\`). No \`npm install\` or repo checkout required — only **Node.js 20+**.

## Quick Start (Raspberry Pi / Linux / macOS / Windows)

1. **Initialize config & secrets** (Linux/macOS):
   \`\`\`sh
   chmod +x setup.sh
   ./setup.sh
   \`\`\`
   *(On Windows, copy \`.env.example\` to \`.env\` and fill in two 16+ char secrets.)*

2. **Start the server:**
   \`\`\`sh
   node server.mjs
   \`\`\`

3. **Expose privately with Tailscale (recommended):**
   \`\`\`sh
   tailscale serve --bg http://127.0.0.1:3200
   \`\`\`
   Then copy the generated \`CLOUD_SERVER_KEY\` from \`.env\` and your Tailscale URL (\`https://<machine>.<tailnet>.ts.net\`) into **Workspace Settings → Zero-Knowledge Sync** in Prepbench.

## Optional: Auto-start on boot with systemd (Raspberry Pi / Linux)

Create \`/etc/systemd/system/prepbench-cloud.service\`:

\`\`\`ini
[Unit]
Description=Prepbench Cloud Sync Server
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=pi
WorkingDirectory=/home/pi/prepbench-cloud
ExecStart=/usr/bin/node /home/pi/prepbench-cloud/server.mjs
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
\`\`\`

Then enable and start it:
\`\`\`sh
sudo systemctl daemon-reload
sudo systemctl enable --now prepbench-cloud
\`\`\`
`;

await writeFile(resolve(outDir, '.env.example'), envExample, 'utf8');
await writeFile(resolve(outDir, 'setup.sh'), setupSh, 'utf8');
await chmod(resolve(outDir, 'setup.sh'), 0o755).catch(() => {});
await writeFile(resolve(outDir, 'README.md'), readmeMd, 'utf8');

console.log(`Bundled portable cloud-server to ${outDir}`);
