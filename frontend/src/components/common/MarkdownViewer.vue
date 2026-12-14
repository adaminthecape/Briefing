<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import DOMPurify from 'dompurify';
import { marked } from 'marked';

const props = withDefaults(
	defineProps<{
		content: string;
		emptyText?: string;
	}>(),
	{
		emptyText: 'No content.',
	},
);

const viewerRef = ref<HTMLElement | null>(null);
const hasContent = computed(() => props.content.trim().length > 0);

const sanitizedHtml = computed(() => {
	if (!hasContent.value) {
		return '';
	}
	const rawHtml = marked.parse(props.content, { async: false, gfm: true }) as string;
	return DOMPurify.sanitize(rawHtml);
});

function attachCodeCopyButtons(): void {
	const root = viewerRef.value;
	if (!root) {
		return;
	}
	const blocks = root.querySelectorAll('pre');
	for (const pre of blocks) {
		if (pre.querySelector('.code-copy-btn')) {
			continue;
		}
		const codeEl = pre.querySelector('code');
		if (!codeEl) {
			continue;
		}
		const btn = document.createElement('button');
		btn.type = 'button';
		btn.className = 'code-copy-btn';
		btn.textContent = 'Copy';
		btn.setAttribute('aria-label', 'Copy code block');
		btn.addEventListener('click', () => {
			const text = codeEl.textContent ?? '';
			void navigator.clipboard?.writeText(text).then(() => {
				btn.textContent = 'Copied';
				window.setTimeout(() => {
					btn.textContent = 'Copy';
				}, 1500);
			});
		});
		pre.appendChild(btn);
	}
}

onMounted(() => {
	void nextTick(attachCodeCopyButtons);
});

watch(sanitizedHtml, () => {
	void nextTick(attachCodeCopyButtons);
});
</script>

<template>
	<div v-if="!hasContent" class="markdown-empty">
		{{ emptyText }}
	</div>
	<div v-else ref="viewerRef" class="markdown-viewer" v-html="sanitizedHtml" />
</template>

<style scoped>
.markdown-empty {
	margin: 0;
	font-size: 0.9rem;
	opacity: 0.8;
}

.markdown-viewer {
	color: var(--text);
	font-family: var(--sans);
	font-size: 0.95rem;
	line-height: 1.6;
	word-break: break-word;
	text-align: left;
}

.markdown-viewer :deep(h1),
.markdown-viewer :deep(h2),
.markdown-viewer :deep(h3),
.markdown-viewer :deep(h4),
.markdown-viewer :deep(h5),
.markdown-viewer :deep(h6) {
	font-family: var(--heading);
	color: var(--text-h);
	font-weight: 600;
	line-height: 1.3;
	margin: 1.25em 0 0.5em;
	letter-spacing: -0.01em;
}

.markdown-viewer :deep(> :first-child) {
	margin-top: 0;
}

.markdown-viewer :deep(> :last-child) {
	margin-bottom: 0;
}

.markdown-viewer :deep(h1) {
	font-size: 1.45rem;
	padding-bottom: 0.3rem;
	border-bottom: 1px solid var(--border);
}

.markdown-viewer :deep(h2) {
	font-size: 1.2rem;
}

.markdown-viewer :deep(h3) {
	font-size: 1.05rem;
}

.markdown-viewer :deep(p) {
	margin: 0 0 0.75rem;
}

.markdown-viewer :deep(ul),
.markdown-viewer :deep(ol) {
	margin: 0 0 0.75rem;
	padding-left: 1.5rem;
}

.markdown-viewer :deep(li) {
	margin: 0.25rem 0;
}

.markdown-viewer :deep(li > input[type='checkbox']) {
	margin-right: 0.45rem;
	accent-color: var(--accent);
	vertical-align: middle;
}

.markdown-viewer :deep(a) {
	color: var(--accent);
	text-decoration: underline;
	text-underline-offset: 2px;
}

.markdown-viewer :deep(blockquote) {
	margin: 0.75rem 0;
	padding: 0.4rem 0.9rem;
	border-left: 3px solid var(--accent-border);
	background: var(--accent-bg);
	border-radius: 0 var(--radius-md) var(--radius-md) 0;
}

.markdown-viewer :deep(blockquote p:last-child) {
	margin-bottom: 0;
}

.markdown-viewer :deep(code) {
	font-family: var(--mono);
	font-size: 0.85em;
	padding: 0.15rem 0.35rem;
	border-radius: var(--radius-sm);
	background: var(--code-bg);
	color: var(--text-h);
}

.markdown-viewer :deep(pre) {
	position: relative;
	margin: 0.75rem 0;
	padding: 0.85rem 1rem;
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--code-bg);
	overflow-x: auto;
}

.markdown-viewer :deep(.code-copy-btn) {
	position: absolute;
	top: 0.4rem;
	right: 0.4rem;
	padding: 0.15rem 0.45rem;
	border: 1px solid var(--border);
	border-radius: var(--radius-sm);
	background: var(--bg);
	color: var(--text);
	font-family: var(--sans);
	font-size: 0.72rem;
	cursor: pointer;
	opacity: 0;
	transition: opacity 0.15s ease, border-color 0.15s ease;
}

.markdown-viewer :deep(pre:hover .code-copy-btn),
.markdown-viewer :deep(.code-copy-btn:focus-visible) {
	opacity: 1;
}

.markdown-viewer :deep(.code-copy-btn:hover) {
	border-color: var(--accent);
	color: var(--text-h);
}

.markdown-viewer :deep(pre code) {
	display: block;
	padding: 0;
	background: transparent;
	font-size: 0.85rem;
	line-height: 1.5;
}

.markdown-viewer :deep(hr) {
	border: none;
	border-top: 1px solid var(--border);
	margin: 1rem 0;
}

.markdown-viewer :deep(table) {
	width: 100%;
	border-collapse: collapse;
	margin: 0.75rem 0;
	font-size: 0.9rem;
}

.markdown-viewer :deep(th),
.markdown-viewer :deep(td) {
	padding: 0.45rem 0.65rem;
	border: 1px solid var(--border);
	text-align: left;
}

.markdown-viewer :deep(th) {
	background: var(--code-bg);
	color: var(--text-h);
	font-weight: 600;
}
</style>
