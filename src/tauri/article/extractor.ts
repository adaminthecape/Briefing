import { invoke } from '@tauri-apps/api/core';
import { ArticleFetchError } from '../../browser/article/extractor.js';
import type { ArticleExtractor, FetchedPage } from '../../core/ports.js';
import { createAbortError } from '../../core/utils/errors.js';

/**
 * Tauri ArticleExtractor that delegates HTTP fetching to the Rust `fetch_article`
 * command so desktop/mobile apps fetch directly without CORS or external proxies.
 */
export class TauriArticleExtractor implements ArticleExtractor {
	async fetchPage(url: string, signal?: AbortSignal): Promise<FetchedPage> {
		if (signal?.aborted) {
			throw createAbortError();
		}

		try {
			const invokePromise = invoke<FetchedPage>('fetch_article', { url });
			if (!signal) {
				return await invokePromise;
			}
			return await new Promise<FetchedPage>((resolve, reject) => {
				const onAbort = () => reject(createAbortError());
				signal.addEventListener('abort', onAbort, { once: true });
				invokePromise.then(
					(result) => {
						signal.removeEventListener('abort', onAbort);
						resolve(result);
					},
					(err) => {
						signal.removeEventListener('abort', onAbort);
						reject(err);
					},
				);
			});
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			const match = /HTTP (\d{3})/.exec(message);
			const status = match ? Number(match[1]) : undefined;
			throw new ArticleFetchError(message, status, status);
		}
	}
}
