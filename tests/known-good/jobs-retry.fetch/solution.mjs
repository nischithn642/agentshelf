export async function getJson(url) {
  for (let i = 0; ; i++) {
    let error;
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (r.ok) return await r.json();
      error = new Error(`HTTP ${r.status}`); if (r.status !== 429 && r.status < 500) error.final = true;
    } catch (e) { error = e; }
    if (error.final || i === 3) throw error;
    await new Promise((ok) => setTimeout(ok, 200 * 2 ** i));
  }
}
