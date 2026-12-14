import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { configDotenv } from 'dotenv';
import { computeNextVersion } from './semver.mjs';

configDotenv({ path: ['.env.local', '.env'], quiet: true });

/**
 * Promote `## [Unreleased]` in CHANGELOG.md to `## [<nextVersion>] - YYYY-MM-DD`,
 * keeping a fresh `## [Unreleased]` section above it.
 * @param {string} rootDir
 * @param {string} nextVersion
 * @param {boolean} dryRun
 * @returns {boolean} True if CHANGELOG.md was updated (or would be in dry-run).
 */
function promoteChangelog(rootDir, nextVersion, dryRun) {
	const changelogPath = path.join(rootDir, 'CHANGELOG.md');
	if (!fs.existsSync(changelogPath)) {
		return false;
	}

	const raw = fs.readFileSync(changelogPath, 'utf8');
	const escaped = nextVersion.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	if (new RegExp(`^##\\s+\\[${escaped}\\]`, 'm').test(raw)) {
		return false;
	}

	const unreleasedRe = /^(##\s+\[Unreleased\][^\r\n]*\r?\n)/m;
	if (!unreleasedRe.test(raw)) {
		return false;
	}

	const today = new Date().toISOString().slice(0, 10);
	const eol = raw.includes('\r\n') ? '\r\n' : '\n';
	const updated = raw.replace(
		unreleasedRe,
		`$1${eol}---${eol}${eol}## [${nextVersion}] - ${today}${eol}`,
	);

	console.log(`Updated CHANGELOG.md -> [${nextVersion}] - ${today}${dryRun ? ' (dry-run)' : ''}`);
	if (!dryRun) {
		fs.writeFileSync(changelogPath, updated, 'utf8');
	}
	return true;
}

/**
 * Run a shell command synchronously and abort if it fails.
 * @param {string} command
 * @param {string[]} args
 * @param {boolean} dryRun
 */
function runCommand(command, args, dryRun) {
	console.log(`\n> ${command} ${args.join(' ')}`);
	if (dryRun) {
		return;
	}

	const result = spawnSync(command, args, {
		stdio: 'inherit',
		shell: process.platform === 'win32',
	});

	if (result.error) {
		throw result.error;
	}
	if (result.status !== 0) {
		throw new Error(`Command failed with exit code ${result.status ?? 1}: ${command} ${args.join(' ')}`);
	}
}

/**
 * Read a required environment variable and throw if it is missing or empty.
 * @param {string} name
 * @returns {string}
 */
function requireEnv(name) {
	const value = process.env[name]?.trim();
	if (!value) {
		throw new Error(`Missing required environment variable: ${name}`);
	}
	return value;
}

/**
 * Update a version field in a file using a regex with 3 capture groups:
 * (prefix)(currentVersion)(suffix).
 * @param {string} filePath
 * @param {RegExp} pattern
 * @param {string} nextVersion
 * @param {boolean} dryRun
 */
function updateVersionFile(filePath, pattern, nextVersion, dryRun) {
	const raw = fs.readFileSync(filePath, 'utf8');
	const updated = raw.replace(pattern, `$1${nextVersion}$3`);
	if (updated === raw) {
		const match = pattern.exec(raw);
		if (match && match[2] === nextVersion) {
			return;
		}
		throw new Error(`Failed to update version field in ${filePath}.`);
	}
	console.log(`Updated ${path.relative(process.cwd(), filePath)} -> ${nextVersion}${dryRun ? ' (dry-run)' : ''}`);
	if (!dryRun) {
		fs.writeFileSync(filePath, updated, 'utf8');
	}
}

/**
 * Resolve the MSI path from RELEASE_MSI_PATH or RELEASE_MSI_DIR + tauri.conf.json.
 * @param {string} rootDir
 * @param {string} version
 * @returns {string}
 */
function resolveMsiPath(rootDir, version) {
	const explicitPath = process.env.RELEASE_MSI_PATH?.trim();
	if (explicitPath) {
		return explicitPath;
	}

	const msiDir = process.env.RELEASE_MSI_DIR?.trim();
	if (!msiDir) {
		throw new Error('Missing required environment variable: RELEASE_MSI_PATH (or RELEASE_MSI_DIR)');
	}

	const tauriConfPath = path.join(rootDir, 'src-tauri', 'tauri.conf.json');
	const tauriConf = JSON.parse(fs.readFileSync(tauriConfPath, 'utf8'));
	if (!tauriConf.productName || !version) {
		throw new Error('src-tauri/tauri.conf.json must define "productName" and a valid version.');
	}
	const msiName = `${tauriConf.productName}_${version}_x64_en-US.msi`;
	return path.join(msiDir, msiName);
}

/**
 * Resolve an artifact file path. If targetPath is a directory, find the matching
 * file by extension (picking the most recently modified if multiple exist).
 * @param {string} targetPath
 * @param {string} extension
 * @returns {string}
 */
function resolveArtifactFile(targetPath, extension) {
	if (!fs.existsSync(targetPath)) {
		throw new Error(`Build artifact not found: ${targetPath}`);
	}

	const stat = fs.statSync(targetPath);
	if (stat.isFile()) {
		return targetPath;
	}
	if (!stat.isDirectory()) {
		throw new Error(`Build artifact path is neither a file nor a directory: ${targetPath}`);
	}

	const matches = fs
		.readdirSync(targetPath, { withFileTypes: true })
		.filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(extension.toLowerCase()))
		.map((entry) => {
			const fullPath = path.join(targetPath, entry.name);
			return { fullPath, mtimeMs: fs.statSync(fullPath).mtimeMs };
		})
		.sort((a, b) => b.mtimeMs - a.mtimeMs);

	if (matches.length === 0) {
		throw new Error(`No ${extension} file found in directory: ${targetPath}`);
	}

	return matches[0].fullPath;
}

function main() {
	const rawArgs = process.argv.slice(2);
	const dryRun = rawArgs.includes('--dry-run');
	const skipBuild = rawArgs.includes('--skip-build');
	const skipChangelog = rawArgs.includes('--no-changelog');
	const createTag = rawArgs.includes('--tag');
	const preIdArg = rawArgs.find((arg) => arg.startsWith('--preid='));
	const preId = preIdArg ? preIdArg.slice('--preid='.length) : 'rc';
	const positionalArgs = rawArgs.filter((arg) => !arg.startsWith('--'));
	const bumpArg = positionalArgs[0] ?? 'patch';

	const rootDir = process.cwd();
	const destBaseDir = requireEnv('RELEASE_DEST_DIR');
	const apkSrc = requireEnv('RELEASE_APK_PATH');

	const pkgPath = path.join(rootDir, 'package.json');
	const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));

	const currentVersion = pkg.version;
	const nextVersion = computeNextVersion(currentVersion, bumpArg, preId);
	const msiSrc = resolveMsiPath(rootDir, nextVersion);

	console.log(`Bumping version: ${currentVersion} -> ${nextVersion}${dryRun ? ' (dry-run)' : ''}`);

	const versionTargets = [
		{ filePath: pkgPath, pattern: /("version"\s*:\s*")([^"]+)(")/ },
		{ filePath: path.join(rootDir, 'frontend', 'package.json'), pattern: /("version"\s*:\s*")([^"]+)(")/ },
		{ filePath: path.join(rootDir, 'src-tauri', 'tauri.conf.json'), pattern: /("version"\s*:\s*")([^"]+)(")/ },
		{ filePath: path.join(rootDir, 'src-tauri', 'Cargo.toml'), pattern: /(\[package\][\s\S]*?^version\s*=\s*")([^"]+)(")/m },
	];

	for (const { filePath, pattern } of versionTargets) {
		updateVersionFile(filePath, pattern, nextVersion, dryRun);
	}

	if (!skipChangelog) {
		promoteChangelog(rootDir, nextVersion, dryRun);
	}

	runCommand('npm', ['install'], dryRun);
	if (skipBuild) {
		console.log('\nSkipping builds (--skip-build).');
	} else {
		runCommand('npm', ['run', 'gui:build'], dryRun);
		runCommand('npm', ['run', 'android:build:debug'], dryRun);
	}

	const destDir = path.join(destBaseDir, nextVersion);

	console.log(`\nCreating release folder: ${destDir}`);
	if (!dryRun) {
		fs.mkdirSync(destDir, { recursive: true });
	}

	const artifacts = [
		{ target: apkSrc, ext: '.apk' },
		{ target: msiSrc, ext: '.msi' },
	];

	for (const { target, ext } of artifacts) {
		if (dryRun) {
			let previewSrc = target;
			try {
				if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
					previewSrc = resolveArtifactFile(target, ext);
				}
			} catch {
				// Keep raw target in dry-run if directory is inaccessible or not yet built
			}
			const dest = path.join(destDir, path.basename(previewSrc));
			console.log(`Copying ${previewSrc} -> ${dest}`);
			continue;
		}

		const src = resolveArtifactFile(target, ext);
		const dest = path.join(destDir, path.basename(src));
		console.log(`Copying ${src} -> ${dest}`);
		fs.copyFileSync(src, dest);
		if (!fs.existsSync(dest)) {
			throw new Error(`Copy completed but destination file was not found: ${dest}`);
		}
	}

	if (createTag) {
		const filesToStage = [
			'package.json',
			'package-lock.json',
			'frontend/package.json',
			'src-tauri/tauri.conf.json',
			'src-tauri/Cargo.toml',
			'CHANGELOG.md',
		].filter((rel) => fs.existsSync(path.join(rootDir, rel)));

		runCommand('git', ['add', ...filesToStage], dryRun);
		runCommand('git', ['commit', '-m', `"Release ${nextVersion}"`], dryRun);
		runCommand('git', ['tag', '-a', `v${nextVersion}`, '-m', `"Release version ${nextVersion}"`], dryRun);
	}

	console.log(`\nRelease ${nextVersion} complete.`);
}

try {
	main();
} catch (err) {
	console.error(`\nError: ${err instanceof Error ? err.message : String(err)}`);
	process.exit(1);
}
