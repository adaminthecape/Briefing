import fs from 'node:fs';
import path from 'node:path';
import { isValidSemver } from './semver.mjs';

/**
 * Read the `[package]` version from a Cargo.toml file.
 * @param {string} filePath
 * @returns {string}
 */
function readCargoVersion(filePath) {
	const raw = fs.readFileSync(filePath, 'utf8');
	const match = /\[package\][\s\S]*?^version\s*=\s*"([^"]+)"/m.exec(raw);
	if (!match) {
		throw new Error(`Could not find [package] version in ${filePath}`);
	}
	return match[1];
}

/**
 * Read the JSON `version` field from a JSON manifest file.
 * @param {string} filePath
 * @returns {string}
 */
function readJsonVersion(filePath) {
	const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
	if (typeof data.version !== 'string') {
		throw new Error(`Missing string "version" field in ${filePath}`);
	}
	return data.version;
}

function main() {
	const skipChangelog = process.argv.includes('--skip-changelog');
	const rootDir = process.cwd();

	const manifests = [
		{ label: 'package.json', version: readJsonVersion(path.join(rootDir, 'package.json')) },
		{ label: 'frontend/package.json', version: readJsonVersion(path.join(rootDir, 'frontend', 'package.json')) },
		{ label: 'src-tauri/tauri.conf.json', version: readJsonVersion(path.join(rootDir, 'src-tauri', 'tauri.conf.json')) },
		{ label: 'src-tauri/Cargo.toml', version: readCargoVersion(path.join(rootDir, 'src-tauri', 'Cargo.toml')) },
	];

	for (const { label, version } of manifests) {
		if (!isValidSemver(version)) {
			throw new Error(`${label} has invalid SemVer 2.0.0 version: "${version}"`);
		}
	}

	const expected = manifests[0].version;
	const mismatched = manifests.filter((m) => m.version !== expected);
	if (mismatched.length > 0) {
		const details = manifests.map((m) => `  - ${m.label}: ${m.version}`).join('\n');
		throw new Error(`Version mismatch across manifests:\n${details}`);
	}

	if (!skipChangelog) {
		const changelogPath = path.join(rootDir, 'CHANGELOG.md');
		const changelog = fs.readFileSync(changelogPath, 'utf8');
		const escaped = expected.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		const headingRe = new RegExp(`^##\\s+\\[${escaped}\\]`, 'm');
		if (!headingRe.test(changelog)) {
			throw new Error(`CHANGELOG.md does not contain a "## [${expected}]" release heading.`);
		}
	}

	console.log(`All manifests and CHANGELOG.md are valid SemVer 2.0.0 (${expected}).`);
}

try {
	main();
} catch (err) {
	console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
	process.exit(1);
}
