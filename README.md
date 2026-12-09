# Lukas Craft – Welt-Server

Dieser Server lässt mehrere Spieler gemeinsam in einer Welt spielen.

## So funktioniert es
- Der Owner erstellt im Spiel eine Mehrspieler-Welt und bekommt einen Einladungslink.
- Freunde öffnen den Link und geben ihren Namen ein.
- Die Welt läuft, solange mindestens ein Spieler drin ist. Auch wenn der Owner offline ist.
- Ist die Welt 60 Sekunden leer, wird sie gespeichert und angehalten.
- Alle Änderungen (Blöcke, Welt-Daten) werden in `DATA_DIR/<WELT-ID>.json` gespeichert.

## Lokal testen
```bash
cd lukas-craft-server
npm start            # oder: node server.js
# Server läuft dann auf http://localhost:3000
```
Im Browser `http://localhost:3000` aufrufen. Dort sollte "Lukas Craft Server läuft." stehen.

## Kostenlos hosten (Beispiel: Render)
1. Ordner `lukas-craft-server` in ein GitHub-Repository hochladen.
2. Auf render.com ein neues **Web Service** anlegen und das Repository auswählen.
3. Einstellungen:
   - **Build Command:** (leer lassen)
   - **Start Command:** `node server.js`
   - **Environment:** `DATA_DIR` = `/data` (nur wenn ein Disk-Speicher eingerichtet ist)
4. Die URL, die Render anzeigt (z. B. `https://lukas-craft.onrender.com`), kommt in das Spiel unter "Mehrspieler → Server-Adresse".

## Wichtige Einschränkungen bei kostenlosen Hostern
- **Schlafmodus:** Viele kostenlose Dienste schalten den Server nach einigen Minuten ohne Besucher ab. Die erste Verbindung danach dauert dann etwa eine halbe Minute.
- **Speicher geht verloren:** Auf kostenlosen Plänen werden Dateien oft beim Neustart gelöscht. Für dauerhafte Welten braucht man einen Speicher, der bleibt (zum Beispiel eine Disk im Bezahlplan oder eine Datenbank). Der Code ist dafür vorbereitet: Man setzt nur `DATA_DIR` auf den Pfad der Disk.
- **Nur eine Instanz:** Der Server speichert im Arbeitsspeicher und in Dateien. Er sollte deshalb nur einmal laufen.

## Umgebungsvariablen
| Name | Standard | Bedeutung |
|------|----------|-----------|
| `PORT` | `3000` | Port, den der Server nutzt (Hoster setzen ihn meist selbst) |
| `DATA_DIR` | `./data` | Ordner für die gespeicherten Welten |

## Technik (kurz)
- Nur Node.js ab Version 18, keine externen Pakete.
- Spieler empfangen Ereignisse per Server-Sent Events (`GET /events`).
- Spieler senden Aktionen per `POST /act` (Position, Blockänderung, Chat).
- Neue Welt: `POST /create`.
