// Product images come from Open Food Facts, whose origin answers in 4 to 15 seconds per image, so a
// grid of 31 products looks empty while it waits. Fetch once here and let the edge keep the answer
// for a month, so visitors get the picture from our own origin and the grid fills immediately.
const ALLOWED = /^https:\/\/images\.openfoodfacts\.org\/images\/products\/[A-Za-z0-9._\/-]+$/;

type ImgRequest = { url?: string };
type ImgResponse = {
  status: (code: number) => ImgResponse;
  setHeader: (name: string, value: string) => void;
  send: (body: Buffer) => void;
  json: (body: unknown) => void;
  end: () => void;
};

async function handler(req: ImgRequest, res: ImgResponse): Promise<void> {
  let url = '';
  try {
    url = new URL(req.url || '', 'https://local').searchParams.get('u') || '';
  } catch (e) {
    url = '';
  }
  if (!ALLOWED.test(url)) {
    res.status(400).json({ error: 'bad image url' });
    return;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(function () { ctrl.abort(); }, 12000);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!r.ok) {
      res.setHeader('Location', url);
      res.status(302).end();
      return;
    }
    const buf = Buffer.from(await r.arrayBuffer());
    res.setHeader('Content-Type', r.headers.get('content-type') || 'image/jpeg');
    res.setHeader('Cache-Control', 'public, s-maxage=2592000, stale-while-revalidate=604800');
    res.status(200).send(buf);
  } catch (e) {
    clearTimeout(timer);
    res.setHeader('Location', url);
    res.status(302).end();
  }
}

export = handler;
