import { describe, it, expect } from 'vitest';
import { computeNextVersion, isValidSemver, parseSemver } from '../scripts/semver.mjs';

describe('SemVer 2.0.0 helpers', () => {
	it('validates normal, pre-release, and build metadata versions', () => {
		expect(isValidSemver('1.1.0')).toBe(true);
		expect(isValidSemver('0.1.0')).toBe(true);
		expect(isValidSemver('1.0.0-alpha.1')).toBe(true);
		expect(isValidSemver('1.0.0-rc.1+build.42')).toBe(true);
	});

	it('rejects leading zeroes and non-semver strings', () => {
		expect(isValidSemver('01.0.0')).toBe(false);
		expect(isValidSemver('1.02.0')).toBe(false);
		expect(isValidSemver('v1.1.0')).toBe(false);
		expect(isValidSemver('1.1')).toBe(false);
		expect(isValidSemver('1.0.0-01')).toBe(false);
	});

	it('parses SemVer components', () => {
		expect(parseSemver('2.10.3-beta.2+sha.abc')).toEqual({
			major: 2,
			minor: 10,
			patch: 3,
			prerelease: 'beta.2',
			build: 'sha.abc',
		});
	});

	it('computes patch, minor, major, and prerelease bumps', () => {
		expect(computeNextVersion('1.1.0', 'patch')).toBe('1.1.1');
		expect(computeNextVersion('1.1.0', 'minor')).toBe('1.2.0');
		expect(computeNextVersion('1.1.0', 'major')).toBe('2.0.0');
		expect(computeNextVersion('1.1.0', 'preminor', 'rc')).toBe('1.2.0-rc.0');
		expect(computeNextVersion('1.2.0-rc.0', 'prerelease')).toBe('1.2.0-rc.1');
		expect(computeNextVersion('1.2.0-rc.1', 'patch')).toBe('1.2.0');
		expect(computeNextVersion('1.1.0', '2.0.0-alpha.1')).toBe('2.0.0-alpha.1');
	});
});
