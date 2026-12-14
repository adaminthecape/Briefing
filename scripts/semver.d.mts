export const SEMVER_RE: RegExp;

export interface ParsedSemver {
	major: number;
	minor: number;
	patch: number;
	prerelease: string | null;
	build: string | null;
}

export function isValidSemver(version: string): boolean;
export function parseSemver(version: string): ParsedSemver;
export function computeNextVersion(current: string, bumpArg: string, preId?: string): string;
