# Powiernik — rozmowa głosem z animowaną postacią

Działa w przeglądarce na telefonie i na komputerze. Postać to model VRM renderowany na żywo,
usta prowadzone czasówkami z syntezy mowy, mimika sterowana znacznikiem z modelu.
Prompt i klucze siedzą po stronie serwera, przeglądarka ich nie widzi.

## Co musisz zrobić, po kolei

### 1. Postać

Kod przyjmuje dwa rodzaje plików. Wrzuć swój do folderu `public` i nazwij `avatar.glb` albo `avatar.vrm`
(domyślnie w `app.js` wpisany jest `/avatar.glb` — jeśli masz VRM, zmień tam rozszerzenie).

**Ze zdjęcia, wygląd realistyczny** — to jest najszybsza droga.

- Avaturn, https://avaturn.me — selfie zamienia w postać 3D z rigiem i wizemami, eksport do GLB.
- Avatar SDK / MetaPerson, https://avatarsdk.com — selfie, pierwsza postać za darmo, eksport GLB, glTF albo FBX.

Do testu użyj własnego zdjęcia. Do działającego serwisu potrzebujesz postaci, które nie są
podobizną żadnej prawdziwej osoby, bo persony są zmyślone.

**Zbudowana od zera, wygląd anime** — https://vroid.com/en/studio, darmowe, eksport VRM.
Przy eksporcie zostaw wszystkie wyrazy twarzy (BlendShape), bo bez nich nie ma ani ust, ani mimiki.

Kod sam sprawdza, jakie kształty twarzy ma twój model, i dobiera do nich lip-sync.
Jeśli model nie ma wizemów, zostaje samo otwieranie szczęki — gorzej, ale widać, że mówi.

### 2. Klucze

- **ANTHROPIC_API_KEY** — z Claude Console. Sprawdź tam też, ile masz kredytów z planu Max.
- **ELEVENLABS_API_KEY** — z elevenlabs.io.
- **ELEVENLABS_VOICE_ID** — identyfikator głosu z biblioteki ElevenLabs. Wybierz polski głos i skopiuj jego ID.

### 3. Wrzucenie na Vercela

```bash
npm i -g vercel
cd powiernik-app
vercel            # pierwszy raz: zakłada projekt
vercel env add ANTHROPIC_API_KEY
vercel env add ELEVENLABS_API_KEY
vercel env add ELEVENLABS_VOICE_ID
vercel --prod
```

Dostaniesz adres. Otwórz go na telefonie — mikrofon zadziała normalnie, bo to już zwykła strona.

## Co jest w środku

| Plik | Co robi |
| --- | --- |
| `api/ai.js` | rdzeń promptu, sześć faz, klasyfikator kryzysowy, sędzia przejścia fazy |
| `api/tts.js` | synteza mowy z czasówkami znaków |
| `api/stt.js` | rozpoznawanie mowy z nagrania |
| `public/avatar.js` | ładowanie VRM, mruganie, oddech, mimika, lip-sync |
| `public/app.js` | rama połączenia, nagrywanie, obieg rozmowy |
| `public/index.html` | wygląd |

## Koszty

Model AI: około 3 grosze za wymianę. Synteza mowy: około 22 grosze za minutę rozmowy.
Rozpoznawanie mowy i hosting na darmowym planie Vercela: grosze albo zero.

## Czego tu jeszcze nie ma

Kont, płatności, limitu minut, zapisywania rozmów, weryfikacji wieku i regulaminu.
To jest prototyp do sprawdzenia, czy rozmowa działa, a nie serwis dla ludzi z zewnątrz.
Zanim wpuścisz kogokolwiek spoza kręgu testerów, potrzebujesz regulaminu i polityki prywatności —
to jedyne miejsce, w którym nie ma darmowej wersji.

## Gdyby coś nie działało

**Postać się nie pokazuje.** Sprawdź konsolę przeglądarki. Najczęstsza przyczyna to brak pliku
`public/avatar.vrm` albo zmiana wersji bibliotek — numery wersji three.js i three-vrm są wpisane
w `index.html` w sekcji `importmap` i czasem trzeba je podnieść.

**Usta się nie ruszają, ale głos leci.** Model nie ma wyrazów `aa`, `ih`, `ou`, `ee`, `oh`.
Wyeksportuj go z VRoid jeszcze raz, z pełnym zestawem BlendShape.

**Nie rozpoznaje mowy na iPhonie.** Safari nagrywa w `audio/mp4` — to jest obsłużone.
Jeśli dalej nie działa, sprawdź w konsoli odpowiedź z `/api/stt`.
