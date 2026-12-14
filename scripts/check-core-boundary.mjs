// Fails if src/core reaches for a host platform API. Core must stay portable (for example to Android).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../src/core', import.meta.url));

const forbidden = [
	{ name: 'node: import', pattern: /from\s+['"]node:|import\(\s*['"]node:/ },
	{ name: 'dotenv', pattern: /['"]dotenv/ },
	{ name: 'process global', pattern: /\bprocess\./ },
	{ name: 'import.meta', pattern: /\bimport\.meta\b/ },
	{ name: 'NodeJS type', pattern: /\bNodeJS\./ },
	{ name: 'Buffer global', pattern: /\bBuffer\b/ },
	{ name: 'settings file name', pattern: /settings\.json/ },
	// JSON text is parsed in one place, so core never depends on how a file is read.
	{
		name: 'raw JSON.parse (use utils/json)',
		pattern: /\bJSON\.parse\(/,
		allowedFile: 'utils/json.ts',
	},
];

function* sourceFiles(dir) {
	for (const entry of readdirSync(dir)) {
		const path = join(dir, entry);
		if (statSync(path).isDirectory()) {
			yield* sourceFiles(path);
		} else if (path.endsWith('.ts') || path.endsWith('.tsx')) {
			yield path;
		}
	}
}

const violations = [];
for (const file of sourceFiles(root)) {
	const lines = readFileSync(file, 'utf8').split('\n');
	lines.forEach((line, index) => {
		for (const rule of forbidden) {
			if (rule.allowedFile && relative(root, file).replaceAll('\\', '/') === rule.allowedFile)
				continue;
			if (rule.pattern.test(line)) {
				violations.push(`${relative(root, file)}:${index + 1} uses ${rule.name}: ${line.trim()}`);
			}
		}
	});
}

if (violations.length > 0) {
	console.error('Platform-specific code found in src/core:');
	for (const violation of violations) console.error(`  ${violation}`);
	process.exit(1);
}
console.log('src/core boundary check passed.');
