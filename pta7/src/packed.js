// Binary assets (.glb models, .hdr panoramas) ship as base64 strings inside .json files: the artifact host serves JSON
// to every viewer like the page's own data, while raw binary types are only offered as downloads (not on public links).
export async function fetchBinary(path) {
  const r = await fetch(path + '.json');
  if (!r.ok) throw new Error('missing ' + path);
  const bin = atob(await r.json());
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u.buffer;
}
