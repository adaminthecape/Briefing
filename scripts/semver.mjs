/**
 * Official SemVer 2.0.0 ECMA-compatible regular expression (see semver.org).
 * Capture groups: 1=major, 2=minor, 3=patch, 4=prerelease, 5=buildmetadata.
 */
export const SEMVER_RE =
	/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

/**
 * Validate whether a string conforms to Semantic Versioning 2.0.0.
 * @param {string} version
 * @returns {boolean}
 */
export function isValidSemver(version) {
	return SEMVER_RE.test(version);
}

/**
 * Parse a valid SemVer 2.0.0 string into its components.
 * @param {string} version
 * @returns {{ major: number, minor: number, patch: number, prerelease: string | null, build: string | null }}
 */
export function parseSemver(version) {
	const match = SEMVER_RE.exec(version);
	if (!match) {
		throw new Error(`Invalid SemVer 2.0.0 version: "${version}"`);
	}
	return {
		major: Number(match[1]),
		minor: Number(match[2]),
		patch: Number(match[3]),
		prerelease: match[4] ?? null,
		build: match[5] ?? null,
	};
}

/**
 * Increment a pre-release identifier list (e.g. "alpha.1" -> "alpha.2", "alpha" -> "alpha.0").
 * @param {string | null} currentPrerelease
 * @param {string} preId
 * @returns {string}
 */
function incrementPrerelease(currentPrerelease, preId) {
	if (!currentPrerelease) {
		return `${preId}.0`;
	}
	const parts = currentPrerelease.split('.');
	const last = parts[parts.length - 1];
	if (/^(0|[1-9]\d*)$/.test(last)) {
		parts[parts.length - 1] = String(Number(last) + 1);
		return parts.join('.');
	}
	return `${currentPrerelease}.0`;
}

/**
 * Compute the next SemVer 2.0.0 version string given the current version and bump kind.
 * Supports: patch, minor, major, prepatch, preminor, premajor, prerelease, or an explicit SemVer string.
 * @param {string} current
 * @param {string} bumpArg
 * @param {string} [preId='rc']
 * @returns {string}
 */
export function computeNextVersion(current, bumpArg, preId = 'rc') {
	const parsed = parseSemver(current);
	const { major, minor, patch, prerelease } = parsed;

	switch (bumpArg) {
		case 'patch':
			return prerelease ? `${major}.${minor}.${patch}` : `${major}.${minor}.${patch + 1}`;
		case 'minor':
			return `${major}.${minor + 1}.0`;
		case 'major':
			return `${major + 1}.0.0`;
		case 'prepatch':
			return `${major}.${minor}.${patch + 1}-${preId}.0`;
		case 'preminor':
			return `${major}.${minor + 1}.0-${preId}.0`;
		case 'premajor':
			return `${major + 1}.0.0-${preId}.0`;
		case 'prerelease': {
			if (prerelease) {
				return `${major}.${minor}.${patch}-${incrementPrerelease(prerelease, preId)}`;
			}
			return `${major}.${minor}.${patch + 1}-${preId}.0`;
		}
		default:
			if (isValidSemver(bumpArg)) {
				return bumpArg;
			}
			throw new Error(
				`Invalid version argument "${bumpArg}". Use "patch", "minor", "major", "prepatch", "preminor", "premajor", "prerelease", or a valid SemVer 2.0.0 string.`,
			);
	}
}
