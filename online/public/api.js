// Where the mine lives. The page only uses these calls, so the preview can
// swap in preview-api.js, which keeps the mine in the browser.
async function call(path, body) {
  const res = await fetch(`/api/${path}`, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({ error: 'The server did not answer properly' }));
  if (!res.ok) throw Object.assign(new Error(data.error), { status: res.status });
  return data;
}
export const api = {
  preview: false,
  look: () => call('mine'),
  signup: (name, password) => call('signup', { name, password }),
  login: (name, password) => call('login', { name, password }),
  logout: () => call('logout', {}),
  act: (action, args) => call('act', { action, args }),
  scores: () => call('scores'),
  skip: null,
};
