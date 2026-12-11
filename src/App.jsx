import { useEffect, useMemo, useState } from "react";
import { ist, sites } from "./sites";

const emptyTag = { name: "", url: "" };

async function readSite(site) {
  const html = await fetch(site.url).then((response) => response.text());
  const script = html.match(/\/assets\/index-[^"]+\.js/)?.[0];
  let deployedAt = "";
  if (script) {
    const js = await fetch(site.url + script).then((response) => response.text());
    deployedAt = js.match(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d+Z/)?.[0] || "";
  }
  const config = await fetch(`${site.url}/config.json`, { cache: "no-store" }).then((response) => {
    if (!response.ok) throw new Error("config.json is not on this deploy yet");
    return response.json();
  });
  return { pages: config.pages || [], deployedAt };
}

export default function App() {
  const [siteId, setSiteId] = useState(sites[0].id);
  const [pages, setPages] = useState([]);
  const [pageSlug, setPageSlug] = useState("home");
  const [deployedAt, setDeployedAt] = useState("");
  const [draft, setDraft] = useState(emptyTag);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const site = sites.find((item) => item.id === siteId);

  async function load(next = site) {
    setBusy(true);
    setStatus("");
    try {
      const data = await readSite(next);
      setPages(data.pages);
      setDeployedAt(data.deployedAt);
      setPageSlug(data.pages[0]?.slug || "home");
    } catch (error) {
      setStatus(String(error.message || error));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { load(site); }, [siteId]);

  const page = pages.find((item) => item.slug === pageSlug) || pages[0];
  const rows = page?.tags || [];
  const tagCount = useMemo(() => pages.reduce((sum, item) => sum + item.tags.length, 0), [pages]);

  function updatePage(nextTags) {
    setPages((current) => current.map((item) => (item.slug === page.slug ? { ...item, tags: nextTags } : item)));
  }

  function addTag() {
    if (!draft.name || !draft.url) return;
    updatePage([...rows, { name: draft.name.trim(), url: draft.url.trim() }]);
    setDraft(emptyTag);
  }

  function dropTag(name) {
    updatePage(rows.filter((tag) => tag.name !== name));
  }

  function driftTag(name) {
    const tag = rows.find((item) => item.name === name);
    const url = new URL(tag.url);
    const key = url.searchParams.keys().next().value || "event";
    const next = window.prompt(`New value for ${key} on ${name}`, url.searchParams.get(key) || "");
    if (next == null || next === url.searchParams.get(key)) return;
    url.searchParams.set(key, next);
    updatePage(rows.map((item) => (item.name === name ? { ...item, url: url.toString() } : item)));
  }

  async function deploy() {
    setBusy(true);
    setStatus("Deploying…");
    try {
      const response = await fetch("/api/deploy", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ branch: site.branch, pages }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || "Deploy failed");
      setStatus(`Pushed ${site.branch}. Vercel will redeploy ${site.url}.`);
    } catch (error) {
      setStatus(String(error.message || error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app">
      <header>
        <h1>AI Skills desk</h1>
        <label>
          Site
          <select value={siteId} onChange={(event) => setSiteId(event.target.value)}>
            {sites.map((item) => (
              <option key={item.id} value={item.id}>{item.label} · {item.url.replace("https://", "")}</option>
            ))}
          </select>
        </label>
        <p>Last deployment {ist(deployedAt)}</p>
        <p>{pages.length} pages · {tagCount} tag rows</p>
      </header>
      <div className="layout">
        <ul className="pages">
          {pages.map((item) => (
            <li key={item.slug}>
              <button type="button" className={item.slug === page?.slug ? "on" : ""} onClick={() => setPageSlug(item.slug)}>
                {item.path} <span>{item.tags.length}</span>
              </button>
            </li>
          ))}
        </ul>
        <section>
          <h2>{page?.title} <code>{page?.path}</code></h2>
          <table>
            <thead>
              <tr><th>Tag</th><th>URL and variables</th><th></th></tr>
            </thead>
            <tbody>
              {rows.map((tag) => (
                <tr key={tag.name}>
                  <td>{tag.name}</td>
                  <td><code>{tag.url}</code></td>
                  <td>
                    <button type="button" onClick={() => driftTag(tag.name)}>Drift</button>
                    <button type="button" onClick={() => dropTag(tag.name)}>Drop</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="add">
            <input placeholder="Tag name" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
            <input placeholder="https://vendor.example/collect?id=1" value={draft.url} onChange={(event) => setDraft({ ...draft, url: event.target.value })} />
            <button type="button" onClick={addTag}>Add tag</button>
          </div>
          <button type="button" className="deploy" disabled={busy} onClick={deploy}>Deploy {site.label}</button>
          {status ? <p className="status">{status}</p> : null}
        </section>
      </div>
    </div>
  );
}
