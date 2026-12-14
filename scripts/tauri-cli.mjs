import { spawnSync } from 'node:child_process';
import path from 'node:path';

const args = process.argv.slice(2);
const env = { ...process.env };

if (process.platform === 'win32' && !env.CARGO_TARGET_DIR) {
	// Keep the Cargo target path short on Windows to avoid MSBuild MAX_PATH (FTK1011)
	// errors when whisper-rs-sys compiles ggml-vulkan shaders.
	const driveRoot = path.parse(process.cwd()).root;
	env.CARGO_TARGET_DIR = path.join(driveRoot, 't');
}

const tauriBin = path.resolve(
	process.cwd(),
	'node_modules',
	'.bin',
	process.platform === 'win32' ? 'tauri.cmd' : 'tauri',
);

const result = spawnSync(tauriBin, args, {
	stdio: 'inherit',
	env,
	shell: process.platform === 'win32',
});

if (result.error) {
	console.error(result.error.message);
	process.exit(1);
}

process.exit(result.status ?? 1);
