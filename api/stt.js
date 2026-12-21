// Rozpoznawanie mowy. Klient wysyła nagranie w base64, tu idzie do ElevenLabs Scribe.
// Dzięki temu działa też na iPhonie, gdzie przeglądarka nie ma własnego rozpoznawania mowy.

export const config = { api: { bodyParser: { sizeLimit: '8mb' } } };

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ blad: 'tylko POST' });
  try {
    const key = process.env.ELEVENLABS_API_KEY;
    if (!key) return res.status(500).json({ blad: 'Brak ELEVENLABS_API_KEY' });

    const { audio, typ } = req.body || {};
    if (!audio) return res.status(400).json({ blad: 'brak nagrania' });

    const bin = Buffer.from(String(audio), 'base64');
    if (bin.length < 2000) return res.status(200).json({ tekst: '' });   // za krótkie, cisza

    const mime = String(typ || 'audio/webm').split(';')[0];
    const ext = mime.includes('mp4') ? 'mp4' : mime.includes('ogg') ? 'ogg' : 'webm';

    const fd = new FormData();
    fd.append('model_id', process.env.ELEVENLABS_STT_MODEL || 'scribe_v1');
    fd.append('language_code', 'pol');
    fd.append('file', new Blob([bin], { type: mime }), 'nagranie.' + ext);

    const r = await fetch('https://api.elevenlabs.io/v1/speech-to-text', {
      method: 'POST', headers: { 'xi-api-key': key }, body: fd
    });
    if (!r.ok) return res.status(502).json({ blad: 'STT ' + r.status + ': ' + (await r.text()).slice(0, 300) });

    const j = await r.json();
    return res.status(200).json({ tekst: String(j.text || '').trim() });
  } catch (e) {
    return res.status(500).json({ blad: String(e.message || e) });
  }
}
