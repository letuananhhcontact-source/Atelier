import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
const server=new McpServer({name:'Atelier QA',version:'1.0.0'});
server.registerTool('echo',{description:'Local echo fixture',inputSchema:{text:z.string()}},async({text})=>({content:[{type:'text',text:'MCP_OK: '+text}]}));
await server.connect(new StdioServerTransport());
