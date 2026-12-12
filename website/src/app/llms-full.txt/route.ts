// llms-full.txt: the complete documentation as one plain-text Markdown file for AI assistants.
import fs from "node:fs";
import path from "node:path";
import { DOCS } from "@/lib/content";
import { site } from "@/lib/site";

export const dynamic = "force-static";

export function GET() {
  const root = path.join(process.cwd(), "..");
  const docs = DOCS.map((d) => `\n\n---\n\nSource: ${site.url}/docs/${d.slug}\n\n${fs.readFileSync(path.join(root, d.file), "utf8")}`);
  const body = `# ${site.name}: complete documentation\n\n> ${site.definition}\n\nWebsite: ${site.url}\nSource code: ${site.repo}\nLicense: AGPL-3.0\n${docs.join("")}\n\n---\n\n${fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf8")}`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
