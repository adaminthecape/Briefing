import { z } from 'zod';
import type { FileSystemInterface } from '../../ports.js';
import { AppError, formatZodIssues } from '../../utils/errors.js';
import type { ToolDefinition } from '../openai.js';

export interface ToolContext {
	fs: FileSystemInterface;
}

export interface Tool<C extends ToolContext = ToolContext> {
	name: string;
	definition: ToolDefinition;
	/** Validates raw model arguments, then runs the tool. Throws AppError on invalid input. */
	invoke(rawArgs: unknown, ctx: C): Promise<unknown>;
}

export type ToolRegistry<C extends ToolContext = ToolContext> = Readonly<Record<string, Tool<C>>>;

export function defineTool<S extends z.ZodType, C extends ToolContext = ToolContext>(options: {
	name: string;
	description: string;
	schema: S;
	run: (args: z.output<S>, ctx: C) => Promise<unknown>;
}): Tool<C> {
	const parameters = { ...z.toJSONSchema(options.schema) };
	delete parameters.$schema;
	return {
		name: options.name,
		definition: { name: options.name, description: options.description, parameters },
		async invoke(rawArgs, ctx) {
			const parsed = options.schema.safeParse(rawArgs);
			if (!parsed.success) {
				throw new AppError(`Invalid arguments: ${formatZodIssues(parsed.error)}`, 'invalid');
			}
			return options.run(parsed.data, ctx);
		},
	};
}

export function createRegistry<C extends ToolContext = ToolContext>(
	tools: Tool<C>[],
): ToolRegistry<C> {
	return Object.fromEntries(tools.map((tool) => [tool.name, tool]));
}

/** Default empty tool registry. Register app-specific tools here or pass custom registries per chat. */
export const TOOL_REGISTRY: ToolRegistry = createRegistry([]);

export {
	createArticleToolRegistry,
	listArticleSectionsTool,
	readArticleSectionTool,
	searchArticleTool,
	type BriefingToolContext,
} from './article.js';
