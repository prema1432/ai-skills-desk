# AI Skills desk

Pick Production (`ai-skills-main.vercel.app`) or Pre-prod (`ai-skills-stage.vercel.app`). The desk lists that site's pages and the tags on the selected page.

Add a tag, drop a tag, or drift one query value, then deploy. Deploy writes `config.json`, `sitemap.xml`, and `robots.txt` in the `ai-skills` repo on the selected branch and pushes it. Vercel redeploys that site. The last deployment time is read from the live build and shown in IST.

```bash
npm install
npm run dev
```

Open http://localhost:5175. The `ai-skills` checkout must sit next to this folder.
