// Build-time loader for the repository's Markdown documentation, so the website
// always shows the same docs that ship with the code.
import fs from "node:fs";
import path from "node:path";
import { marked } from "marked";
import { site } from "./site";

const ROOT = path.join(process.cwd(), "..");

export const DOCS: { slug: string; title: string; file: string; group: string }[] = [
  { slug: "installation", title: "Installation", file: "docs/installation.md", group: "Getting started" },
  { slug: "configuration", title: "Configuration & environment", file: "docs/configuration.md", group: "Getting started" },
  { slug: "deployment", title: "Production & HTTPS", file: "docs/deployment.md", group: "Getting started" },
  { slug: "monitoring", title: "Monitoring guide", file: "docs/monitoring.md", group: "Using APIWatch" },
  { slug: "notifications", title: "Notifications", file: "docs/notifications.md", group: "Using APIWatch" },
  { slug: "security", title: "Security", file: "docs/security.md", group: "Operations" },
  { slug: "backup-restore", title: "Backup & restore", file: "docs/backup-restore.md", group: "Operations" },
  { slug: "upgrading", title: "Upgrading", file: "docs/upgrading.md", group: "Operations" },
  { slug: "troubleshooting", title: "Troubleshooting", file: "docs/troubleshooting.md", group: "Operations" },
  { slug: "architecture", title: "Architecture", file: "docs/architecture.md", group: "Project" },
  { slug: "development", title: "Development", file: "docs/development.md", group: "Project" },
  { slug: "third-party-licenses", title: "Third-party licenses", file: "docs/third-party-licenses.md", group: "Project" },
];

function rewriteLinks(md: string): string {
  return md.replace(/\]\(([^)\s]+)\)/g, (m, href: string) => {
    if (/^(https?:|#|mailto:)/.test(href)) return m;
    const [file, hash] = href.split("#");
    const base = path.basename(file, ".md");
    if (file.endsWith("CHANGELOG.md")) return `](/changelog${hash ? `#${hash}` : ""})`;
    if (DOCS.some((d) => d.slug === base)) return `](/docs/${base}${hash ? `#${hash}` : ""})`;
    return `](${site.repo}/blob/main/${file.replace(/^\.\.\//, "")}${hash ? `#${hash}` : ""})`;
  });
}

function slugify(text: string) {
  return text.toLowerCase().replace(/<[^>]+>/g, "").replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-");
}

export function renderMarkdown(md: string): { html: string; title: string; headings: { id: string; text: string }[] } {
  const headings: { id: string; text: string }[] = [];
  let title = "";
  const renderer = new marked.Renderer();
  renderer.heading = ({ tokens, depth }) => {
    const text = renderer.parser.parseInline(tokens);
    const id = slugify(text);
    if (depth === 1 && !title) {
      title = text;
      return "";
    }
    if (depth === 2) headings.push({ id, text: text.replace(/<[^>]+>/g, "") });
    return `<h${depth} id="${id}"><a href="#${id}">${text}</a></h${depth}>`;
  };
  const html = marked.parse(rewriteLinks(md), { renderer, async: false }) as string;
  return { html, title, headings };
}

/** First prose paragraph as plain text, for meta descriptions (max ~160 characters). */
export function describe(md: string): string {
  const para = md
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .find((b) => b && !/^(#|\||```|>|-|\*|\d+\.|<)/.test(b));
  const text = (para ?? "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[`*_]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > 160 ? `${text.slice(0, 157).replace(/\s+\S*$/, "")}…` : text;
}

export function loadDoc(slug: string) {
  const doc = DOCS.find((d) => d.slug === slug);
  if (!doc) return null;
  const md = fs.readFileSync(path.join(ROOT, doc.file), "utf8");
  return { ...doc, ...renderMarkdown(md), description: describe(md), modified: fs.statSync(path.join(ROOT, doc.file)).mtime };
}

export function loadChangelog() {
  return renderMarkdown(fs.readFileSync(path.join(ROOT, "CHANGELOG.md"), "utf8"));
}
