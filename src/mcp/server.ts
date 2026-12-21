import { McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import {
  SERVER_INSTRUCTIONS,
  TOOLS,
  type ToolContext,
  type ToolDefinition,
} from "@/core/tools/definitions";
import { executeTool } from "@/core/tools/run";

export const SERVER_INFO = { name: "twiggy", version: "1.0.0" } as const;

/**
 * One McpServer per request, bound to the user the bearer token belongs to. The
 * tools themselves live in core; this file only translates results into MCP's
 * shape: data as structuredContent plus the same JSON as text, errors as
 * isError results the model can read and recover from.
 */
export function createTwiggyServer(ctx: ToolContext): McpServer {
  const server = new McpServer(SERVER_INFO, { instructions: SERVER_INSTRUCTIONS });

  const tools: readonly ToolDefinition[] = TOOLS;
  for (const tool of tools) {
    const callback = async (args: unknown): Promise<CallToolResult> => {
      const result = await executeTool(tool, args, ctx);
      if (result.ok) {
        const data = result.data as Record<string, unknown>;
        return { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data };
      }
      return {
        isError: true,
        content: [{ type: "text", text: JSON.stringify({ error: result.error }) }],
      };
    };
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: tool.input,
        outputSchema: tool.output,
        annotations: { title: tool.title, ...tool.annotations },
      },
      callback,
    );
  }

  return server;
}
