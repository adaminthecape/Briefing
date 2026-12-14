<script setup lang="ts">
import AiChatWorkspace from '@/components/chat/AiChatWorkspace.vue';
</script>

<template>
	<main class="chat-view">
		<AiChatWorkspace />
	</main>
</template>

<style scoped>
.chat-view {
	display: flex;
	flex-direction: column;
	padding: 0 var(--space-lg) var(--space-lg);
	max-width: 76rem;
	width: 100%;
	flex: 1 1 auto;
	margin: 0 auto;
	min-height: 0;
	overflow: hidden;
	box-sizing: border-box;
}

@media (max-width: 640px) {
	.chat-view {
		padding: 0 var(--space-sm) var(--space-sm);
	}
}
</style>
