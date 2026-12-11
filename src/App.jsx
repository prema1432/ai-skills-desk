import { useEffect, useState } from "react";
import { Navigate, Route, Routes, useNavigate, useParams } from "react-router-dom";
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
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/main/home" replace />} />
      <Route path="/:siteId/:pageSlug" element={<Desk />} />
      <Route path="*" element={<Navigate to="/main/home" replace />} />
    </Routes>
  );
}

function Desk() {
  const params = useParams();
  const navigate = useNavigate();
  const siteId = sites.some((item) => item.id === params.siteId) ? params.siteId : "main";
  const [commits, setCommits] = useState({ main: "", stage: "", tagsMatch: true });
  const [pages, setPages] = useState([]);
  const pageSlug = params.pageSlug || "home";
  const [deployedAt, setDeployedAt] = useState("");
  const [tagName, setTagName] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [lastCommit, setLastCommit] = useState("");
  const site = sites.find((item) => item.id === siteId);
  const page = pages.find((item) => item.slug === pageSlug);
  const rows = page?.tags || [];
  const choices = tagCatalog.filter((tag) => !rows.some((row) => row.name === tag.name));
  const query = tagName.trim().toLowerCase();
  const matches = choices.filter((tag) => tag.name.includes(query));
  const selected = choices.find((tag) => tag.name === query)?.name || "";

  useEffect(() => {
    let stop = false;
    async function refresh() {
      try {
        const data = await fetch("/api/status", { cache: "no-store" }).then((response) => response.json());
        if (!stop && data.main && data.stage) setCommits(data);
      } catch { /* keep the last ids */ }
    }
    refresh();
    const timer = setInterval(refresh, 15000);
    return () => { stop = true; clearInterval(timer); };
  }, [lastCommit]);

  useEffect(() => {
    let stop = false;
    setBusy(true);
    setStatus("");
    readSite(site).then((data) => {
      if (stop) return;
      setPages(data.pages);
      setDeployedAt(data.deployedAt);
      const slug = data.pages.some((item) => item.slug === pageSlug) ? pageSlug : (data.pages[0]?.slug || "home");
      if (slug !== pageSlug) navigate(`/${siteId}/${slug}`, { replace: true });
    }).catch((error) => {
      if (!stop) setStatus(String(error.message || error));
    }).finally(() => {
      if (!stop) setBusy(false);
    });
    return () => { stop = true; };
  }, [siteId]);

  function updatePage(nextTags) {
    setPages((current) => current.map((item) => (item.slug === page.slug ? { ...item, tags: nextTags } : item)));
  }

  function addTag() {
    const picked = tagCatalog.find((tag) => tag.name === selected);
    if (!picked || rows.some((row) => row.name === picked.name)) return;
    updatePage([...rows, { name: picked.name, url: picked.url }]);
    setTagName("");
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

  async function promote() {
    setBusy(true);
    setStatus("Deploying stage tags to production…");
    try {
      const response = await fetch("/api/promote", { method: "POST" });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || "Deploy failed");
      setLastCommit(data.commit);
      setCommits((current) => ({ ...current, tagsMatch: true, main: data.commit }));
      setStatus(`Production is up to date at ${data.commit}.`);
    } catch (error) {
      setStatus(String(error.message || error));
    } finally {
      setBusy(false);
    }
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
    <div className="shell">
      <aside className="pages-side">
        <p className="side-label">{site ? `${site.label} pages` : "Pages"}</p>
        {pages.map((item) => (
          <button key={item.slug} type="button" className={item.slug === pageSlug ? "side on" : "side"} onClick={() => navigate(`/${siteId}/${item.slug}`)}>
            <strong>{item.title}</strong>
            <span>{item.path} · {item.tags.length} tags</span>
          </button>
        ))}
        {!pages.length && <p className="side-label">Select a site</p>}
      </aside>
      <div className="app">
      <header className="top">
        <div>
          <p className="eyebrow">Tag desk</p>
          <h1>AI Skills</h1>
        </div>
        <div className="sites">
          {sites.map((item) => (
            <button key={item.id} type="button" className={item.id === siteId ? "side on" : "side"} onClick={() => navigate(`/${item.id}/home`)}>
              <strong>{item.label}</strong>
              <span>{commits[item.branch] || "…"}</span>
            </button>
          ))}
        </div>
      </header>
      {site && (
        <p className="meta">
          {site.label} only · commit {commits[site.branch] || "…"} · last deployment {ist(deployedAt)}
          {lastCommit ? ` · deployed ${lastCommit.slice(0, 7)}` : ""}
        </p>
      )}
      {pageSlug === "home" && (
        <section className="sync">
          <h2>Stage to production</h2>
          <p>{commits.tagsMatch ? "Up to date. Production has the same tags as stage." : `Not up to date. Production ${commits.main || "…"} and stage ${commits.stage || "…"} differ.`}</p>
          <button type="button" className="deploy" disabled={busy || commits.tagsMatch} onClick={promote}>
            {commits.tagsMatch ? "Up to date" : "Deploy stage to production"}
          </button>
        </section>
      )}
      {!page && <section className="empty">Select a site, then a page.</section>}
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
            <button type="button" className="deploy" disabled={busy || !site} onClick={() => deploy(site.branch)}>Deploy {site.label}</button>
          </div>
        </section>
      )}
      {status ? <p className="status">{status}</p> : null}
      </div>
      <aside className="add-side">
        <p className="side-label">Add tag</p>
        {page ? (
          <>
            <div className="picker">
              <input className="search" placeholder="Search a tag" value={tagName} onChange={(event) => setTagName(event.target.value)} />
              <ul className="menu">
                {matches.map((tag) => (
                  <li key={tag.name}>
                    <button type="button" className={tag.name === selected ? "hit on" : "hit"} onClick={() => setTagName(tag.name)}>
                      <strong>{tag.name}</strong>
                      <span>{tag.url}</span>
                    </button>
                  </li>
                ))}
                {!matches.length && <li className="none">{choices.length ? "No matching tag" : "Nothing left to add"}</li>}
              </ul>
            </div>
            <button type="button" className="primary" onClick={addTag} disabled={!selected}>Add tag</button>
          </>
        ) : <p className="side-url">Select a page first.</p>}
      </aside>
    </div>
  );
}
