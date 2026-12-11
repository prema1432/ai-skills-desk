import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { Buffer } from "node:buffer";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const site = resolve(root, "../ai-skills");

function readBody(req) {
  return new Promise((resolveBody, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      try { resolveBody(JSON.parse(Buffer.concat(chunks).toString() || "{}")); }
      catch (error) { reject(error); }
    });
  });
}

function run(command, args) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(command, args, { cwd: site });
    let out = "";
    child.stdout.on("data", (chunk) => { out += chunk; });
    child.stderr.on("data", (chunk) => { out += chunk; });
    child.on("close", (code) => (code === 0 ? resolveRun(out) : reject(new Error(out || `exit ${code}`))));
  });
}

function sitemap(origin, pages) {
  const urls = pages.map((page) => `  <url><loc>${origin}${page.path === "/" ? "/" : page.path}</loc></url>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

function robots(origin, pages) {
  const allows = pages.map((page) => `Allow: ${page.path}`).join("\n");
  return `User-agent: *\n${allows}\n\nSitemap: ${origin}/sitemap.xml\n`;
}

async function configText(ref) {
  const encoded = (await run("gh", ["api", `repos/prema1432/ai-skills/contents/public/config.json?ref=${ref}`, "--jq", ".content"])).replace(/\s/g, "");
  return Buffer.from(encoded, "base64").toString("utf8");
}

function deskPlugin() {
  return {
    name: "desk-deploy",
    configureServer(server) {
      server.middlewares.use("/api/status", async (req, res) => {
        try {
          const main = (await run("gh", ["api", "repos/prema1432/ai-skills/commits/main", "--jq", ".sha"])).trim().slice(0, 7);
          const stage = (await run("gh", ["api", "repos/prema1432/ai-skills/commits/stage", "--jq", ".sha"])).trim().slice(0, 7);
          const tagsMatch = (await configText("main")) === (await configText("stage"));
          res.setHeader("content-type", "application/json");
          res.setHeader("cache-control", "no-store");
          res.end(JSON.stringify({ main, stage, tagsMatch }));
        } catch (error) {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: String(error.message || error) }));
        }
      });
      server.middlewares.use("/api/promote", async (req, res) => {
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end("POST only");
          return;
        }
        try {
          const data = JSON.parse(await configText("stage"));
          const origin = "https://ai-skills-main.vercel.app";
          await run("git", ["fetch", "origin"]);
          await run("git", ["checkout", "main"]);
          await run("git", ["pull", "--ff-only", "origin", "main"]);
          writeFileSync(resolve(site, "public/config.json"), JSON.stringify({ pages: data.pages }, null, 2));
          writeFileSync(resolve(site, "public/sitemap.xml"), sitemap(origin, data.pages));
          writeFileSync(resolve(site, "public/robots.txt"), robots(origin, data.pages));
          await run("git", ["add", "public/config.json", "public/sitemap.xml", "public/robots.txt"]);
          await run("git", ["-c", "user.name=prema1432", "-c", "user.email=prema1432@users.noreply.github.com", "commit", "-m", "Deploy stage tags to production."]);
          const token = (await run("gh", ["auth", "token", "--user", "prema1432"])).trim();
          await run("git", ["push", `https://x-access-token:${token}@github.com/prema1432/ai-skills.git`, "HEAD:main"]);
          const commit = (await run("git", ["rev-parse", "--short", "HEAD"])).trim();
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ ok: true, commit }));
        } catch (error) {
          res.statusCode = 500;
          res.setHeader("content-type", "application/json");
          const message = String(error.message || error).replace(/x-access-token:[^@\s]+/g, "x-access-token:***");
          res.end(JSON.stringify({ ok: false, error: message }));
        }
      });
      server.middlewares.use("/api/deploy", async (req, res) => {
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end("POST only");
          return;
        }
        try {
          const body = await readBody(req);
          const branch = body.branch === "stage" ? "stage" : "main";
          const origin = branch === "stage" ? "https://ai-skills-stage.vercel.app" : "https://ai-skills-main.vercel.app";
          if (!Array.isArray(body.pages) || !body.pages.length) throw new Error("pages required");
          await run("git", ["fetch", "origin"]);
          await run("git", ["checkout", branch]);
          await run("git", ["pull", "--ff-only", "origin", branch]);
          writeFileSync(resolve(site, "public/config.json"), JSON.stringify({ pages: body.pages }, null, 2));
          writeFileSync(resolve(site, "public/sitemap.xml"), sitemap(origin, body.pages));
          writeFileSync(resolve(site, "public/robots.txt"), robots(origin, body.pages));
          await run("git", ["add", "public/config.json", "public/sitemap.xml", "public/robots.txt"]);
          await run("git", ["-c", "user.name=prema1432", "-c", "user.email=prema1432@users.noreply.github.com", "commit", "-m", "Update tags from the desk."]);
          const token = (await run("gh", ["auth", "token", "--user", "prema1432"])).trim();
          await run("git", ["push", `https://x-access-token:${token}@github.com/prema1432/ai-skills.git`, `HEAD:${branch}`]);
          const commit = (await run("git", ["rev-parse", "HEAD"])).trim();
          await run("git", ["checkout", "main"]);
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ ok: true, branch, commit }));
        } catch (error) {
          res.statusCode = 500;
          res.setHeader("content-type", "application/json");
          const message = String(error.message || error).replace(/x-access-token:[^@\s]+/g, "x-access-token:***");
          res.end(JSON.stringify({ ok: false, error: message }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), deskPlugin()],
  server: { port: 5175 },
});
