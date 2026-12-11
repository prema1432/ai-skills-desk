import { useEffect, useState } from "react";
import { tagCatalog } from "./catalog";
import { ist, sites } from "./sites";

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
  const [siteId, setSiteId] = useState("");
  const [commits, setCommits] = useState({ main: "", stage: "" });
  const [pages, setPages] = useState([]);
  const [pageSlug, setPageSlug] = useState("");
  const [deployedAt, setDeployedAt] = useState("");
  const [tagName, setTagName] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [lastCommit, setLastCommit] = useState("");
  const site = sites.find((item) => item.id === siteId);
  const page = pages.find((item) => item.slug === pageSlug);
  const rows = page?.tags || [];
  const choices = tagCatalog.filter((tag) => !rows.some((row) => row.name === tag.name));
  const selected = choices.some((tag) => tag.name === tagName) ? tagName : (choices[0]?.name || "");

  useEffect(() => {
    fetch("/api/status").then((response) => response.json()).then(setCommits).catch(() => {});
  }, [lastCommit]);

  async function openSite(next) {
    setSiteId(next.id);
    setPageSlug("");
    setPages([]);
    setBusy(true);
    setStatus("");
    try {
      const data = await readSite(next);
      setPages(data.pages);
      setDeployedAt(data.deployedAt);
    } catch (error) {
      setStatus(String(error.message || error));
    } finally {
      setBusy(false);
    }
  }

  function updatePage(nextTags) {
    setPages((current) => current.map((item) => (item.slug === page.slug ? { ...item, tags: nextTags } : item)));
  }

  function addTag() {
    const picked = tagCatalog.find((tag) => tag.name === selected);
    if (!picked || rows.some((row) => row.name === picked.name)) return;
    updatePage([...rows, { name: picked.name, url: picked.url }]);
    const rest = choices.filter((tag) => tag.name !== picked.name);
    setTagName(rest[0]?.name || "");
  }

  function driftTag(name) {
    const current = rows.find((tag) => tag.name === name);
    if (!current) return;
    const url = new URL(current.url);
    const key = [...url.searchParams.keys()][0] || "event";
    const now = url.searchParams.get(key);
    url.searchParams.set(key, now === "viewPage" ? "purchase" : "viewPage");
    updatePage(rows.map((tag) => (tag.name === name ? { ...tag, url: url.toString() } : tag)));
  }

  async function deploy(branch) {
    setBusy(true);
    setStatus(`Deploying ${branch}…`);
    try {
      const response = await fetch("/api/deploy", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ branch, pages }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || "Deploy failed");
      setLastCommit(data.commit);
      setStatus(`Deployed ${branch} at ${data.commit.slice(0, 7)}.`);
    } catch (error) {
      setStatus(String(error.message || error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app">
      <header className="top">
        <div>
          <p className="eyebrow">Tag desk</p>
          <h1>AI Skills</h1>
        </div>
        <div className="commits">
          <span>main <code>{commits.main || "…"}</code></span>
          <span>stage <code>{commits.stage || "…"}</code></span>
        </div>
      </header>
      <div className="cards">
        {sites.map((item) => (
          <button key={item.id} type="button" className={item.id === siteId ? "card on" : "card"} onClick={() => openSite(item)}>
            <span className="eyebrow">{item.id}</span>
            <strong>{item.label}</strong>
            <span className="host">{item.url.replace("https://", "")}</span>
            <span className="sha">{commits[item.branch] || "…"}</span>
          </button>
        ))}
      </div>
      {site && (
        <p className="meta">
          {site.label} · last deployment {ist(deployedAt)}
          {lastCommit ? ` · desk commit ${lastCommit.slice(0, 7)}` : ""}
        </p>
      )}
      {site && (
        <div className="cards pages">
          {pages.map((item) => (
            <button key={item.slug} type="button" className={item.slug === pageSlug ? "card on" : "card"} onClick={() => setPageSlug(item.slug)}>
              <strong>{item.title}</strong>
              <span className="host">{item.path}</span>
              <span className="sha">{item.tags.length} tags</span>
            </button>
          ))}
        </div>
      )}
      {page && (
        <section>
          <h2>{page.title}</h2>
          <table>
            <thead>
              <tr><th>Tag</th><th>URL and variables</th><th></th></tr>
            </thead>
            <tbody>
              {rows.map((tag) => (
                <tr key={tag.name}>
                  <td>{tag.name}</td>
                  <td><code>{tag.url}</code></td>
                  <td className="actions">
                    <button type="button" className="ghost" onClick={() => driftTag(tag.name)}>Drift</button>
                    <button type="button" className="danger" onClick={() => updatePage(rows.filter((row) => row.name !== tag.name))}>Drop</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="add">
            <select value={selected} onChange={(event) => setTagName(event.target.value)}>
              {choices.map((tag) => <option key={tag.name} value={tag.name}>{tag.name}</option>)}
            </select>
            <button type="button" className="primary" onClick={addTag} disabled={!selected}>Add tag</button>
          </div>
          <div className="add">
            <button type="button" className="deploy" disabled={busy} onClick={() => deploy("main")}>Deploy main</button>
            <button type="button" className="deploy" disabled={busy} onClick={() => deploy("stage")}>Deploy stage</button>
          </div>
        </section>
      )}
      {status ? <p className="status">{status}</p> : null}
    </div>
  );
}
