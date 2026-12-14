import { join } from 'node:path'; import { writeFileSync } from 'node:fs';
const SDK=process.env.MCP_SDK_DIR;
const { Client } = await import(join(SDK,'dist/esm/client/index.js'));
const { StdioClientTransport } = await import(join(SDK,'dist/esm/client/stdio.js'));
const c=new Client({name:'list',version:'1'}); await c.connect(new StdioClientTransport({command:process.execPath,args:[process.argv[2]],stderr:'ignore'}));
writeFileSync(process.argv[3], JSON.stringify(await c.listTools(),null,1)); await c.close();
