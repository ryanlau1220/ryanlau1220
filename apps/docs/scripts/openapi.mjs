import { mkdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { OpenAPIGenerator } from "@orpc/openapi";
import { ZodToJsonSchemaConverter } from "@orpc/zod/zod4";
import { agentPublicContract } from "@workspace/api/agent";
import { diaryPublicContract } from "@workspace/api/diary";
import { docsPublicContract } from "@workspace/api/docs";
import { portfolioPublicContract } from "@workspace/api/portfolio";

const apis = [
  { name: "Diary", hostname: "diary.ryanlau1220.dev", contract: diaryPublicContract },
  { name: "Portfolio", hostname: "ryanlau1220.dev", contract: portfolioPublicContract },
  { name: "Agent", hostname: "agent.ryanlau1220.dev", contract: agentPublicContract },
  { name: "Documentation", hostname: "docs.ryanlau1220.dev", contract: docsPublicContract },
];
const generator = new OpenAPIGenerator({ schemaConverters: [new ZodToJsonSchemaConverter()] });

export async function generateOpenApi() {
  const info = { title: "Personal Digital Ecosystem", version: "1.0.0" };
  const document = await generator.generate(
    Object.assign({}, ...apis.map(({ contract }) => contract)),
    {
      info,
      servers: apis.map(({ hostname, name }) => ({
        url: `https://${hostname}`,
        description: name,
      })),
    },
  );
  const servers = Object.fromEntries(
    apis.map(({ name, hostname }) => [name, `https://${hostname}`]),
  );
  for (const path of Object.values(document.paths)) {
    for (const operation of Object.values(path)) {
      const url = servers[operation.tags?.[0]];
      if (!url) throw new Error(`No API owner for ${operation.operationId}`);
      operation.servers = [{ url }];
    }
  }
  const count = Object.values(document.paths).reduce(
    (sum, path) => sum + Object.keys(path).length,
    0,
  );
  if (count !== apis.reduce((sum, { contract }) => sum + Object.keys(contract).length, 0)) {
    throw new Error("Generated API routes overlap or are missing");
  }
  return document;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const directory = new URL("../public/", import.meta.url);
  await mkdir(directory, { recursive: true });
  await writeFile(
    new URL("openapi.json", directory),
    `${JSON.stringify(await generateOpenApi(), null, 2)}\n`,
  );
}
