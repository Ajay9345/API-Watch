import type { MetadataRoute } from "next";
import fs from "node:fs";
import path from "node:path";
import { DOCS } from "@/lib/content";
import { site } from "@/lib/site";

export const dynamic = "force-static";

const ROOT = path.join(process.cwd(), "..");
const modified = (file: string) => fs.statSync(path.join(ROOT, file)).mtime;

export default function sitemap(): MetadataRoute.Sitemap {
  const build = new Date();
  const pages: MetadataRoute.Sitemap = [
    { url: site.url, lastModified: build, changeFrequency: "weekly", priority: 1 },
    { url: `${site.url}/features`, lastModified: build, changeFrequency: "monthly", priority: 0.9 },
    { url: `${site.url}/install`, lastModified: build, changeFrequency: "monthly", priority: 0.9 },
    { url: `${site.url}/faq`, lastModified: build, changeFrequency: "monthly", priority: 0.8 },
    { url: `${site.url}/docs`, lastModified: build, changeFrequency: "monthly", priority: 0.8 },
    { url: `${site.url}/changelog`, lastModified: modified("CHANGELOG.md"), changeFrequency: "weekly", priority: 0.6 },
    { url: `${site.url}/github`, lastModified: build, changeFrequency: "monthly", priority: 0.5 },
  ];
  return [
    ...pages,
    ...DOCS.map((d) => ({ url: `${site.url}/docs/${d.slug}`, lastModified: modified(d.file), changeFrequency: "monthly" as const, priority: 0.7 })),
  ];
}
