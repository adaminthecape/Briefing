/**
 * Triggers a browser file download for a text string.
 */
export function downloadTextFile(
	filename: string,
	content: string,
	mimeType = 'text/plain;charset=utf-8',
): void {
	const blob = new Blob([content], { type: mimeType });
	const url = URL.createObjectURL(blob);
	const link = document.createElement('a');
	link.href = url;
	link.download = filename;
	document.body.appendChild(link);
	link.click();
	document.body.removeChild(link);
	URL.revokeObjectURL(url);
}

/**
 * Triggers a browser file download for a JSON string.
 */
export function downloadJsonFile(filename: string, jsonText: string): void {
	downloadTextFile(filename, jsonText, 'application/json');
}

/**
 * Opens a native file picker for a `.json` file and returns its text content, or `null` if cancelled.
 */
export function pickJsonFile(): Promise<string | null> {
	return new Promise((resolve, reject) => {
		const input = document.createElement('input');
		input.type = 'file';
		input.accept = '.json,application/json';
		input.onchange = async () => {
			const file = input.files?.[0];
			if (!file) {
				resolve(null);
				return;
			}
			try {
				resolve(await file.text());
			} catch (err) {
				reject(err);
			}
		};
		input.oncancel = () => resolve(null);
		input.click();
	});
}
