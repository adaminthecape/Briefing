import { describe, expect, it } from 'vitest';
import {
	createNavigationHistoryStore,
	createNavigationKey,
	MAX_NAVIGATION_HISTORY,
} from '../frontend/src/state/navigationHistory.js';
import type { ActiveView } from '../frontend/src/state/navigationState.js';

function makeLocation(view: ActiveView, label: string) {
	return {
		description: label,
		icon: 'file' as const,
		snapshot: {
			key: createNavigationKey({ view }),
			view,
		},
	};
}

describe('navigationHistory', () => {
	it('records previous pages with descriptions and avoids pushing the initial page', () => {
		const store = createNavigationHistoryStore();
		store.recordLocation(makeLocation('home', 'Home'));
		expect(store.entries.value).toHaveLength(0);

		store.recordLocation(makeLocation('chat', 'AI Chat'));
		expect(store.entries.value).toHaveLength(1);
		expect(store.entries.value[0]?.description).toBe('Home');

		store.recordLocation(makeLocation('settings', 'Settings'));
		expect(store.entries.value).toHaveLength(2);
		expect(store.entries.value.map((e) => e.description)).toEqual(['AI Chat', 'Home']);
	});

	it('updates the current location description in-place without duplicating history', () => {
		const store = createNavigationHistoryStore();
		store.recordLocation(makeLocation('home', 'Home'));
		store.recordLocation(makeLocation('chat', 'Chat 1'));
		store.recordLocation(makeLocation('chat', 'Chat 2'));

		expect(store.entries.value).toHaveLength(1);
		expect(store.entries.value[0]?.description).toBe('Home');
	});

	it('pops back and jumps to arbitrary history indices', () => {
		const store = createNavigationHistoryStore();
		store.recordLocation(makeLocation('home', 'Home'));
		store.recordLocation(makeLocation('chat', 'AI Chat'));
		store.recordLocation(makeLocation('settings', 'Settings'));

		const back = store.popBack();
		expect(back?.snapshot.view).toBe('chat');
		expect(store.entries.value).toHaveLength(1);

		const jumped = store.jumpToHistoryIndex(0);
		expect(jumped?.snapshot.view).toBe('home');
		expect(store.entries.value).toHaveLength(0);
	});

	it('caps history entries at MAX_NAVIGATION_HISTORY', () => {
		const store = createNavigationHistoryStore(2);
		store.recordLocation(makeLocation('home', 'Home'));
		store.recordLocation(makeLocation('chat', 'AI Chat'));
		store.recordLocation(makeLocation('voice-test', 'Voice Test'));
		store.recordLocation(makeLocation('settings', 'Settings'));

		expect(store.entries.value).toHaveLength(2);
		expect(MAX_NAVIGATION_HISTORY).toBe(10);
	});
});
