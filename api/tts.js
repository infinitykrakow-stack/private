// Zamienia tekst na mowę i zwraca czasówki znaków, z których idzie lip-sync.

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ blad: 'tylko POST' });
  try {
    const key = process.env.ELEVENLABS_API_KEY;
    if (!key) return res.status(500).json({ blad: 'Brak ELEVENLABS_API_KEY' });

    const { tekst, glos } = req.body || {};
    const t = String(tekst || '').slice(0, 1500);
    if (!t) return res.status(400).json({ blad: 'pusty tekst' });

    const voiceId = String(glos || process.env.ELEVENLABS_VOICE_ID || '').trim();
    if (!voiceId) return res.status(500).json({ blad: 'Brak ELEVENLABS_VOICE_ID' });

    const model = process.env.ELEVENLABS_MODEL || 'eleven_turbo_v2_5';

    const r = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps`,
      {
        method: 'POST',
        headers: { 'xi-api-key': key, 'content-type': 'application/json' },
        body: JSON.stringify({
          text: t,
          model_id: model,
          voice_settings: { stability: 0.45, similarity_boost: 0.75 }
        })
      }
    );
    if (!r.ok) return res.status(502).json({ blad: 'TTS ' + r.status + ': ' + (await r.text()).slice(0, 300) });

    const j = await r.json();
    const a = j.normalized_alignment || j.alignment || null;
    return res.status(200).json({
      audio: j.audio_base64 || null,
      znaki: a ? a.characters : null,
      start: a ? a.character_start_times_seconds : null,
      koniec: a ? a.character_end_times_seconds : null
    });
  } catch (e) {
    return res.status(500).json({ blad: String(e.message || e) });
  }
}
