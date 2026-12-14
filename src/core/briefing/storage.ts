import type { FileSystemInterface } from '../ports.js';
import { AppError, formatZodIssues } from '../utils/errors.js';
import { parseJson } from '../utils/json.js';
import {
	BriefingRecordSchema,
	type BriefingListItem,
	type BriefingRecord,
} from './schema.js';

const BRIEFINGS_DIR = 'briefings';
const VALID_ID = /^[a-zA-Z0-9_-]+$/;

function assertValidId(id: string): void {
	if (!VALID_ID.test(id)) {
		throw new AppError(`Invalid briefing id "${id}".`, 'invalid');
	}
}

function recordKey(id: string): string {
	assertValidId(id);
	return `${BRIEFINGS_DIR}/${id}.json`;
}

function toListItem(record: BriefingRecord): BriefingListItem {
	return {
		id: record.id,
		title: record.title,
		...(record.siteName ? { siteName: record.siteName } : {}),
		...(record.sourceUrl ? { sourceUrl: record.sourceUrl } : {}),
		wordCount: record.wordCount,
		estimatedListenSeconds: record.summary.estimatedListenSeconds,
		summarySource: record.summary.source,
		updatedAt: record.updatedAt,
		...(record.isSample ? { isSample: true } : {}),
	};
}

/**
 * Host-agnostic persistence for saved briefings backed by `FileSystemInterface`.
 */
export class BriefingStore {
	private readonly fs: FileSystemInterface;

	constructor(fs: FileSystemInterface) {
		this.fs = fs;
	}

	async list(): Promise<BriefingListItem[]> {
		const entries = await this.fs.listDirectory(BRIEFINGS_DIR);
		const items: BriefingListItem[] = [];

		for (const entry of entries) {
			if (!entry.isFile || !entry.name.endsWith('.json')) continue;
			const id = entry.name.slice(0, -'.json'.length);
			if (!VALID_ID.test(id)) continue;

			const record = await this.getIfExists(id);
			if (record) {
				items.push(toListItem(record));
			}
		}

		items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
		return items;
	}

	async getIfExists(id: string): Promise<BriefingRecord | null> {
		const raw = await this.fs.readTextIfExists(recordKey(id));
		if (raw === null) return null;

		const parsedJson = parseJson(raw, `briefing ${id}`);
		const validated = BriefingRecordSchema.safeParse(parsedJson);
		if (!validated.success) {
			throw new AppError(
				`Corrupted briefing "${id}": ${formatZodIssues(validated.error)}`,
				'invalid',
			);
		}
		return validated.data;
	}

	async get(id: string): Promise<BriefingRecord> {
		const record = await this.getIfExists(id);
		if (!record) {
			throw new AppError(`Briefing "${id}" was not found.`, 'not_found');
		}
		return record;
	}

	async save(record: BriefingRecord): Promise<BriefingRecord> {
		const validated = BriefingRecordSchema.safeParse(record);
		if (!validated.success) {
			throw new AppError(
				`Invalid briefing record: ${formatZodIssues(validated.error)}`,
				'invalid',
			);
		}
		await this.fs.ensureDirectory(BRIEFINGS_DIR);
		await this.fs.writeText(recordKey(validated.data.id), JSON.stringify(validated.data, null, 2));
		return validated.data;
	}

	async remove(id: string): Promise<void> {
		await this.fs.removePath(recordKey(id));
	}

	async seedIfEmpty(samples: BriefingRecord[]): Promise<boolean> {
		const entries = await this.fs.listDirectory(BRIEFINGS_DIR);
		const hasRecords = entries.some((entry) => entry.isFile && entry.name.endsWith('.json'));
		if (hasRecords) return false;

		for (const sample of samples) {
			await this.save(sample);
		}
		return true;
	}
}
