# Librerie in locale

Copie esatte delle librerie che i moduli caricavano da cdn.jsdelivr.net e cdnjs.cloudflare.com.
Così il sito funziona anche se la rete della scuola blocca quei siti: servono solo github.io e supabase.co.

| Cartella | Libreria | Da dove | Licenza |
|---|---|---|---|
| three-0.160.0 | three.js r160: il modulo principale e 3 addon (OrbitControls, RoomEnvironment, RoundedBoxGeometry) | npm `three@0.160.0` | MIT |
| supabase-js-2.45.4 | supabase-js, versione UMD | npm `@supabase/supabase-js@2.45.4`, `dist/umd` | MIT |
| qrcodejs-1.0.0 | qrcode.min.js | cdnjs `qrcodejs/1.0.0` | MIT |

Il modulo 3 prova prima queste copie e, se mancano, torna ai CDN.
Aperto da file (doppio clic sul file HTML), il 3D usa il CDN: il browser non carica moduli JavaScript da file locali.
Per aggiornare una libreria si crea una cartella nuova con la nuova versione, senza sovrascrivere questa.
