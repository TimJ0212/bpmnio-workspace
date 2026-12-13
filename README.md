# BPMN Lokal

Ein kleiner lokaler Workspace für BPMN-Dateien mit dem originalen [bpmn-js-Editor](https://bpmn.io/toolkit/bpmn-js/). Keine Anmeldung, kein Upload, kein Backend. Nach der Installation funktioniert die App offline.

## Starten

Voraussetzung: Node.js ab Version 22.12 und Chrome oder Edge.

Unter Windows einfach **start.cmd** doppelklicken. Beim ersten Start werden die Abhängigkeiten installiert. Das Terminal geöffnet lassen; zum Beenden dort Strg+C drücken.

Alternativ im Projektordner:

```sh
npm install
npm start
```

Die im Terminal angezeigte Adresse öffnen (normalerweise http://127.0.0.1:5173). Bei gesperrten PowerShell-Skripten `npm.cmd` statt `npm` verwenden.

## Benutzen

- **Ordner öffnen** und dem Browser Lese-/Schreibzugriff auf deinen BPMN-Ordner erlauben. Der Zugriff gilt für diesen ausgewählten Ordner.
- Links stehen `.bpmn`- und `.bpmn20.xml`-Dateien, einschließlich Unterordnern. Versteckte Ordner und `node_modules` werden übersprungen.
- Ordner anklicken, um sie aufzuklappen und als Ziel für **+ BPMN-Datei** oder **+ Ordner** auszuwählen. Die oberste Zeile wählt den Hauptordner.
- Datei anklicken, grafisch bearbeiten und mit **Strg+S** direkt speichern. Beschriftungen per Doppelklick ändern. Die BPMN-Werkzeuge befinden sich links auf der Zeichenfläche.
- Rückgängig mit Strg+Z, Wiederholen mit Strg+Umschalt+Z. **Einpassen**, Zoom und die Export-Schaltflächen befinden sich oben.
- **↻** liest den Dateibaum nach externen Änderungen neu ein. Eine bereits geöffnete Datei wird dabei nicht neu geladen. Zum Neuladen eine andere Datei wählen und zurückwechseln, alternativ die Seite neu laden und den Ordner erneut öffnen.

Änderungen werden nach einer kurzen Eingabepause automatisch gespeichert, ebenso beim Wechsel zu einer anderen Datei, beim Anlegen einer BPMN-Datei oder beim Wechsel des Workspace-Ordners. Der Wechsel erfolgt erst nach erfolgreichem Speichern. **Strg+S** bleibt verfügbar. Ungültiges XML und Schreibfehler lassen deine Änderungen im Editor erhalten. Bei externen Änderungen stoppt das automatische Speichern; **Strg+S** oder ein Dateiwechsel fragt vor dem Überschreiben nach. Löschen und Verschieben bleiben im Explorer.

Beim Ausblenden oder Schließen des Fensters startet der Editor sofort einen ausstehenden Speichervorgang. Browser können beim Schließen nicht auf Dateizugriffe warten: Solange Änderungen noch nicht gespeichert sind, bleibt deshalb die Browser-Warnung aktiv. In diesem Fall das Schließen abbrechen, auf „Gespeichert“ warten bzw. den angezeigten Fehler beheben und danach erneut schließen.

## Diagramme exportieren

- **SVG**, **PNG** oder **PDF** oben lädt das offene Diagramm mit dem aktuellen Editorinhalt herunter. Der Export selbst speichert keine BPMN-Änderungen. PNG hat einen weißen Hintergrund; PDF bettet das Diagramm als Bild ein und passt es auf eine A4-Seite im Hoch- oder Querformat ein.
- Im Kontextmenü des Hauptordners oder eines Unterordners erstellt **Ordner als PNG exportieren (ZIP)** bzw. **Ordner als PDF exportieren (ZIP)** eine Datei je BPMN-Datei aus dem gespeicherten Stand. Das ZIP enthält die Unterordnerstruktur relativ zum gewählten Ordner, unabhängig vom Dateifilter. Versteckte Ordner und `node_modules` werden übersprungen.
- Nicht darstellbare Dateien werden mit Pfad und Fehler gemeldet. Die übrigen Dateien werden trotzdem exportiert. Es wird nichts hochgeladen und keine Quelldatei überschrieben.

## Dateien per Drag-and-drop importieren

Ziehe eine oder mehrere `.bpmn`- oder `.bpmn20.xml`-Dateien aus dem Explorer in die App. Sie werden in den links ausgewählten Ordner kopiert. Du kannst Dateien auch direkt auf eine Ordnerzeile in der Sidebar ziehen, um diesen Ordner als Ziel zu verwenden. Die Einblendung zeigt das aktuelle Ziel. Wenn noch kein Workspace geöffnet ist, wählst du nach dem Ablegen den Zielordner aus.

Die Originale bleiben erhalten. Bei Namenskonflikten wird automatisch ein freier Name wie `Prozess (2).bpmn` gewählt. Vor dem Anlegen wird das XML auf darstellbares BPMN einschließlich Referenzen geprüft. Andere Dateiformate, komplette Ordner und fehlerhafte BPMN-Dateien werden nicht importiert; die Gründe erscheinen unter dem Editor. Gültige Dateien aus derselben Auswahl werden trotzdem importiert.

Eine einzelne importierte Datei wird automatisch geöffnet, sofern keine ungespeicherten Änderungen offen sind. Sonst bleibt dein aktuelles Dokument erhalten und du findest die importierten Dateien in der aktualisierten Sidebar. Der Dateifilter wird nach einem erfolgreichen Import geleert.

## XML direkt bearbeiten

Mit **</> XML** öffnest du den BPMN-Quelltext im schlichten Texteditor mit Zeilennummern und Cursorposition. **Diagramm** übernimmt die Änderungen zurück in den grafischen Editor. **Strg+S** funktioniert in beiden Ansichten. Im XML-Editor nutzt du die normalen Text-Tastenkürzel wie Strg+Z und Strg+A.

Beim Speichern und beim Übernehmen wird geändertes XML mit dem BPMN-Parser geprüft. Bei Fehlern bleibt deine Eingabe im Editor und die Datei auf der Festplatte unverändert. Auch nicht auflösbare Referenzen oder unbekannte Elemente werden zur Prüfung angezeigt, damit sie beim Import nicht unbemerkt verloren gehen. Ein BPMNDiagram mit BPMNPlane muss vorhanden sein. Beim Übernehmen von XML beginnt die grafische Rückgängig-Historie neu.

Eine defekte Datei kannst du über das Kontextmenü direkt als XML öffnen und reparieren.

## Sidebar-Kontextmenü

Rechtsklick auf eine Datei oder einen Ordner öffnet das passende Menü. Alternativ den Eintrag per Tab fokussieren und **Umschalt+F10** drücken; mit Pfeiltasten navigieren, mit Enter auswählen und mit Esc schließen.

- Dateien: als Diagramm oder XML öffnen, umbenennen (auch mit **F2** auf dem fokussierten Dateieintrag), vom Datenträger neu laden, unter neuem Namen duplizieren, relativen Pfad kopieren.
- Ordner: BPMN-Datei oder Unterordner direkt darin erstellen, als PNG- oder PDF-ZIP exportieren, auf-/zuklappen, relativen Pfad kopieren.
- Beide Menüs erlauben das Aktualisieren der Dateiliste. Die oberste Ordnerzeile hat ebenfalls ein Kontextmenü.

Beim Umbenennen oder Duplizieren der geöffneten Datei werden offene Änderungen zuerst gespeichert. Falls das Speichern scheitert, bleibt die Aktion aus. Vorhandene Namen werden nicht überschrieben. Die geöffnete Datei bleibt nach dem Umbenennen mit ihrer Editoransicht und Rückgängig-Historie erhalten. Für eine Änderung nur der Groß-/Kleinschreibung zuerst einen Zwischennamen verwenden. Beim Umbenennen wird eine Kopie geprüft, bevor der alte Name entfernt wird; bei Fehlern bleibt das Original erhalten und die Fehlermeldung nennt die zu prüfende Kopie. Neu laden fragt vor dem Verwerfen ungespeicherter Änderungen nach.

Über **Aktuelle Datei** springst du zur geöffneten Datei in der Sidebar; der Filter wird geleert und ihre übergeordneten Ordner werden aufgeklappt. **⊞** klappt alle Ordner auf, **⊟** klappt sie zu und leert den Filter. Im Dateifilter öffnet **Enter** den ersten Treffer, **Pfeil nach unten** fokussiert ihn und **Esc** leert die Suche.

Der zuletzt geöffnete Ordner wird in diesem Browser gemerkt. Nach einem Neustart lässt er sich über **Zuletzt: …** in der Sidebar erneut öffnen; falls nötig fragt der Browser erneut nach Zugriff. Wenn Browserspeicher deaktiviert ist, bleibt **Ordner öffnen** verfügbar. Firefox und Safari unterstützen den hier benötigten direkten Ordnerzugriff nicht.

## Mehr Platz und schnelle Navigation

- **Dateien** und **Header** in der Ansichtsleiste klappen Sidebar und Kopfbereich unabhängig ein oder aus. Die Schalter bleiben immer erreichbar. Deine Auswahl bleibt bei einem Neustart erhalten.
- **Fokus** blendet beide Bereiche aus. **Fokus beenden** stellt die vorherige Ansicht wieder her.
- **Vollbild** nutzt den gesamten Bildschirm; Esc beendet es.
- **Strg+P** öffnet die Sidebar und fokussiert den Dateifilter.
- **Strg+Alt+B** schaltet die Sidebar um, **Strg+Alt+H** den Header, **Strg+Alt+M** den Fokusmodus.
- **?** zeigt die Tastenkürzel und Hinweise. Auf dem Mac gilt ⌘ statt Strg.

Auch bei eingeklapptem Header zeigt die Ansichtsleiste den Dateinamen und markiert ungespeicherte Änderungen mit einem Punkt. Fokusmodus und Vollbild verändern nur die Ansicht, nicht deine Dateien.

## Projekt

Vanilla JavaScript, Vite und bpmn-js. Der Entwicklungsserver lauscht nur auf `127.0.0.1`. Diagramme werden über die File System Access API gelesen und geschrieben, nicht an einen Server gesendet. Die bpmn.io-Markierung des Editors bleibt erhalten.

```sh
npm test
npm run build
```

`npm run preview` startet den gebauten Stand aus `dist` lokal.
