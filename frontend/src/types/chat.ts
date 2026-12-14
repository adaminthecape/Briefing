export interface ChatToolCall {
	name: string;
	ok: boolean;
	detail: string;
}

export interface ChatTurn {
	role: 'user' | 'assistant';
	text: string;
	tools?: readonly ChatToolCall[];
	created_at?: string;
}
