import { createI18n } from './i18n.mjs';

// Rows are ordered English, Czech, German, French.
export const messages = {
  language: ['Language', 'Jazyk', 'Sprache', 'Langue'],
  title: ['CINELIST · Local import', 'CINELIST · Lokální import', 'CINELIST · Lokaler Import', 'CINELIST · Import local'],
  admin: ['/ ADMIN', '/ SPRÁVA', '/ VERWALTUNG', '/ GESTION'],
  localOnly: ['LOCAL ONLY', 'POUZE LOKÁLNĚ', 'NUR LOKAL', 'EN LOCAL UNIQUEMENT'],
  lightTheme: ['Switch to light mode', 'Přepnout na světlý režim', 'Zum hellen Modus wechseln', 'Passer au mode clair'],
  darkTheme: ['Switch to dark mode', 'Přepnout na tmavý režim', 'Zum dunklen Modus wechseln', 'Passer au mode sombre'],
  manageLibrary: ['MANAGE YOUR PRIVATE LIBRARY', 'SPRÁVA SOUKROMÉ KNIHOVNY', 'PRIVATE BIBLIOTHEK VERWALTEN', 'GÉRER TA BIBLIOTHÈQUE PRIVÉE'],
  headline: ['Expand your', 'Rozšiř svou', 'Erweitere deine', 'Agrandis ta'],
  headlineEmphasis: ['library.', 'knihovnu.', 'Bibliothek.', 'bibliothèque.'],
  lead: [
    'All you need are ČSFD URLs. The importer tries to fetch titles, years, genres, runtimes, and available ratings, then saves them securely on this computer.',
    'Stačí URL adresy ČSFD. Název, rok, žánry, délku a dostupná hodnocení se pokusíme načíst automaticky a bezpečně uložit na tento počítač.',
    'Du brauchst nur ČSFD-URLs. Der Importer versucht, Titel, Jahre, Genres, Laufzeiten und verfügbare Bewertungen abzurufen, und speichert sie sicher auf diesem Computer.',
    'Il suffit de fournir des URL ČSFD. L’outil tente de récupérer les titres, années, genres, durées et notes disponibles, puis les enregistre en toute sécurité sur cet ordinateur.'
  ],
  importLinks: ['Import links', 'Importovat odkazy', 'Links importieren', 'Importer des liens'],
  chooseFormat: [
    'Choose one of the two supported formats.',
    'Vyber jeden ze dvou podporovaných formátů.',
    'Wähle eines der beiden unterstützten Formate.',
    'Choisis l’un des deux formats pris en charge.'
  ],
  format: ['Import format', 'Formát importu', 'Importformat', 'Format d’import'],
  plainText: ['Plain text (URLs)', 'Prostý text (URL)', 'Klartext (URLs)', 'Texte brut (URL)'],
  csvFile: ['CSV file', 'CSV soubor', 'CSV-Datei', 'Fichier CSV'],
  pasteUrls: ['Enter one URL per line', 'Vlož URL, každou na nový řádek', 'Gib eine URL pro Zeile ein', 'Saisis une URL par ligne'],
  urlsPlaceholder: [
    'For example: https://www.csfd.cz/film/123456/prehled/',
    'Například: https://www.csfd.cz/film/123456/prehled/',
    'Zum Beispiel: https://www.csfd.cz/film/123456/prehled/',
    'Par exemple : https://www.csfd.cz/film/123456/prehled/'
  ],
  supportedLinks: [
    'Only links to movies and TV series on csfd.cz are accepted.',
    'Přijímáme pouze odkazy na filmy a seriály na csfd.cz.',
    'Es werden nur Links zu Filmen und Serien auf csfd.cz akzeptiert.',
    'Seuls les liens vers des films et des séries sur csfd.cz sont acceptés.'
  ],
  selectCsv: ['Select a CSV file', 'Vyber CSV soubor', 'CSV-Datei auswählen', 'Sélectionne un fichier CSV'],
  clickCsv: ['Click to select a CSV file', 'Klikni pro výběr CSV', 'Klicke, um eine CSV-Datei auszuwählen', 'Clique pour choisir un fichier CSV'],
  dropCsv: ['or drop the file here', 'nebo soubor přetáhni sem', 'oder ziehe die Datei hierher', 'ou dépose le fichier ici'],
  csvHint: [
    'Older CSV files are supported. The importer reads the ČSFD links and ignores other columns.',
    'Můžeš použít i starší CSV tabulku. Z ní přečteme pouze ČSFD odkazy, ostatní sloupce ignorujeme.',
    'Ältere CSV-Dateien werden unterstützt. Der Importer liest die ČSFD-Links und überspringt andere Spalten.',
    'Les anciens fichiers CSV sont acceptés. Seuls les liens ČSFD sont lus, les autres colonnes sont ignorées.'
  ],
  refreshTitles: ['Refresh previously imported titles', 'Aktualizovat i již importované tituly', 'Bereits importierte Titel aktualisieren', 'Actualiser les titres déjà importés'],
  startImport: ['Start import', 'Spustit import', 'Import starten', 'Lancer l’import'],
  validUrls: ['Valid URLs / lines: {valid} / {total}', 'Platné adresy URL / řádky: {valid} / {total}', 'Gültige URLs / Zeilen: {valid} / {total}', 'URL valides / lignes : {valid} / {total}'],
  noFile: ['No file selected', 'Není vybraný soubor', 'Keine Datei ausgewählt', 'Aucun fichier sélectionné'],
  importProgress: ['Import progress', 'Průběh importu', 'Importfortschritt', 'Progression de l’import'],
  saveImmediately: [
    'Each successfully imported title is saved immediately.',
    'Každý úspěšný titul se uloží hned.',
    'Jeder erfolgreich importierte Titel wird sofort gespeichert.',
    'Chaque titre importé avec succès est enregistré immédiatement.'
  ],
  idle: ['Ready to import', 'Připraveno k importu', 'Bereit zum Importieren', 'Prêt à importer'],
  running: ['Fetching and saving metadata…', 'Stahuji a ukládám metadata…', 'Metadaten werden geladen und gespeichert…', 'Récupération et enregistrement des métadonnées…'],
  finished: ['Import complete', 'Import dokončen', 'Import abgeschlossen', 'Import terminé'],
  error: ['Import interrupted', 'Import přerušen', 'Import unterbrochen', 'Import interrompu'],
  progressCount: ['{current} / {total}', '{current} / {total}', '{current} / {total}', '{current} / {total}'],
  noEvents: ['The import log is empty.', 'Zatím žádné záznamy.', 'Das Importprotokoll ist leer.', 'Le journal d’import est vide.'],
  publish: ['Publishing changes', 'Publikování změn', 'Änderungen veröffentlichen', 'Publier les modifications'],
  readOnly: ['The public site remains read-only.', 'Veřejný web zůstává pouze pro čtení.', 'Die öffentliche Website bleibt schreibgeschützt.', 'Le site public reste en lecture seule.'],
  publishHint: [
    'After importing, encrypt the data locally and upload the updated file to GitHub. The encryption command prompts for the password in the terminal.',
    'Po importu data lokálně zašifruj a nahraj aktualizovaný soubor na GitHub. Příkaz pro šifrování zobrazí výzvu k zadání hesla přímo v terminálu.',
    'Verschlüssle die Daten nach dem Import lokal und lade die aktualisierte Datei auf GitHub hoch. Der Verschlüsselungsbefehl fragt im Terminal nach dem Passwort.',
    'Après l’import, chiffre les données localement et envoie le fichier mis à jour sur GitHub. La commande de chiffrement demande le mot de passe dans le terminal.'
  ],
  copyCommands: ['Copy commands', 'Zkopírovat příkazy', 'Befehle kopieren', 'Copier les commandes'],
  commitMessage: ['Update media library', 'Aktualizovat filmovou knihovnu', 'Filmbibliothek aktualisieren', 'Mettre à jour la bibliothèque'],
  copied: ['Copied ✓', 'Zkopírováno ✓', 'Kopiert ✓', 'Copié ✓'],
  copyFailed: ['Copying is unavailable', 'Kopírování není dostupné', 'Kopieren ist nicht verfügbar', 'La copie est indisponible'],
  dataSecurity: ['Data security', 'Bezpečnost dat', 'Datensicherheit', 'Sécurité des données'],
  dataNotice: [
    'The import runs locally on your Linux computer. Unencrypted records are saved to {path} and are never sent to GitHub. If ČSFD blocks an automated request, the error appears in the import log.',
    'Import běží výhradně na tvém Linuxu. Nezašifrované záznamy se ukládají do {path} a nikdy se neposílají na GitHub. ČSFD může automatické požadavky zablokovat, v tom případě bude chyba uvedena ve výpisu.',
    'Der Import läuft lokal auf deinem Linux-Rechner. Unverschlüsselte Daten werden in {path} gespeichert und nie an GitHub gesendet. Wenn ČSFD eine automatisierte Anfrage blockiert, erscheint der Fehler im Importprotokoll.',
    'L’import s’exécute localement sur ton ordinateur Linux. Les données non chiffrées sont enregistrées dans {path} et ne sont jamais envoyées à GitHub. Si ČSFD bloque une requête automatisée, l’erreur apparaît dans le journal d’import.'
  ],
  footer: [
    'CINELIST v1.1 · Local import for the owner only · No backend on GitHub Pages',
    'CINELIST v1.1 · Lokální import pouze pro vlastníka · Žádný backend na GitHub Pages',
    'CINELIST v1.1 · Lokaler Import nur für den Eigentümer · Kein Backend auf GitHub Pages',
    'CINELIST v1.1 · Import local réservé au propriétaire · Aucun serveur applicatif sur GitHub Pages'
  ],
  csvOnly: ['Only .csv files are allowed.', 'Povoleny jsou pouze .csv soubory.', 'Nur .csv-Dateien sind zulässig.', 'Seuls les fichiers .csv sont autorisés.'],
  fileTooLarge: ['The file is too large.', 'Soubor je příliš velký.', 'Die Datei ist zu groß.', 'Le fichier est trop volumineux.'],
  urlsRequired: ['Enter at least one ČSFD URL first.', 'Nejdřív vlož alespoň jednu URL ČSFD.', 'Gib zuerst mindestens eine ČSFD-URL ein.', 'Saisis d’abord au moins une URL ČSFD.'],
  csvRequired: ['Select a CSV file first.', 'Nejdřív vyber CSV soubor.', 'Wähle zuerst eine CSV-Datei aus.', 'Sélectionne d’abord un fichier CSV.'],
  operationFailed: ['The import request failed.', 'Požadavek na import se nezdařil.', 'Die Importanfrage ist fehlgeschlagen.', 'La demande d’import a échoué.'],
  connectionFailed: [
    'Could not connect to the local importer.',
    'Nelze se spojit s lokálním importérem.',
    'Verbindung zum lokalen Importer fehlgeschlagen.',
    'Impossible de se connecter à l’outil d’import local.'
  ],
  invalidImport: [
    'Submit a CSV file or plain text containing ČSFD URLs.',
    'Povoleno je pouze CSV nebo prostý text s ČSFD URL.',
    'Übermittle eine CSV-Datei oder Klartext mit ČSFD-URLs.',
    'Envoie un fichier CSV ou du texte brut contenant des URL ČSFD.'
  ],
  noUrls: [
    'No valid ČSFD movie or TV series URLs were found.',
    'Ve vstupu nebyla nalezena platná URL filmu nebo seriálu na ČSFD.',
    'Keine gültigen ČSFD-URLs für Filme oder Serien gefunden.',
    'Aucune URL ČSFD de film ou de série valide trouvée.'
  ],
  importBusy: ['An import is already running.', 'Předchozí import stále běží.', 'Es läuft bereits ein Import.', 'Un import est déjà en cours.'],
  importStarted: ['Import started.', 'Import spuštěn.', 'Import gestartet.', 'Import lancé.'],
  invalidHost: ['Host address not allowed.', 'Nepovolená adresa.', 'Host-Adresse nicht zulässig.', 'Adresse d’hôte non autorisée.'],
  unauthorized: ['Access denied.', 'Nepovolený přístup.', 'Zugriff verweigert.', 'Accès refusé.'],
  notFound: ['Page not found.', 'Stránka nenalezena.', 'Seite nicht gefunden.', 'Page introuvable.'],
  jsonRequired: ['JSON input is required.', 'Očekávám vstup ve formátu JSON.', 'Eingabe im JSON-Format erwartet.', 'Une entrée au format JSON est attendue.'],
  invalidInput: ['Invalid input.', 'Neplatný vstup.', 'Ungültige Eingabe.', 'Entrée invalide.'],
  eventSkipped: [
    '[{index}/{total}] Skipped {url} (already imported)',
    '[{index}/{total}] Přeskočeno {url} (již importováno)',
    '[{index}/{total}] {url} übersprungen (bereits importiert)',
    '[{index}/{total}] {url} ignoré (déjà importé)'
  ],
  eventLoading: ['[{index}/{total}] Fetching {url}', '[{index}/{total}] Stahuji {url}', '[{index}/{total}] Lade {url}', '[{index}/{total}] Récupération de {url}'],
  eventSaved: ['✓ {title} · {year} · {genres}', '✓ {title} · {year} · {genres}', '✓ {title} · {year} · {genres}', '✓ {title} · {year} · {genres}'],
  noGenres: ['No genres', 'Bez žánrů', 'Keine Genres', 'Aucun genre'],
  eventFailed: [
    '✗ {url} could not be imported. {reason}',
    '✗ Nepodařilo se importovat {url}. {reason}',
    '✗ {url} konnte nicht importiert werden. {reason}',
    '✗ Impossible d’importer {url}. {reason}'
  ],
  eventInterrupted: ['Import interrupted. {reason}', 'Import přerušen. {reason}', 'Import unterbrochen. {reason}', 'Import interrompu. {reason}'],
  eventDone: [
    'Added: {added} · Updated: {updated} · Skipped: {skipped} · Failed: {failed}',
    'Přidáno: {added} · Aktualizováno: {updated} · Přeskočeno: {skipped} · Chyby: {failed}',
    'Hinzugefügt: {added} · Aktualisiert: {updated} · Übersprungen: {skipped} · Fehler: {failed}',
    'Ajoutés : {added} · Actualisés : {updated} · Ignorés : {skipped} · Échecs : {failed}'
  ],
  eventPaths: [
    'Report: {report}. Unencrypted library: {library}.',
    'Report: {report}. Nezašifrovaná knihovna: {library}.',
    'Bericht: {report}. Unverschlüsselte Bibliothek: {library}.',
    'Rapport : {report}. Bibliothèque non chiffrée : {library}.'
  ],
  reportHint: [
    'The list of failed links is in private/last-import.json.',
    'Neúspěšné odkazy najdeš v private/last-import.json.',
    'Fehlgeschlagene Links stehen in private/last-import.json.',
    'La liste des liens en échec se trouve dans private/last-import.json.'
  ],
  csfdBotBlock: [
    'ČSFD blocked the automated request.',
    'ČSFD požadavek zablokovalo ochranou proti botům.',
    'ČSFD hat die automatisierte Anfrage blockiert.',
    'ČSFD a bloqué la requête automatisée.'
  ],
  csfdUnknownPage: [
    'ČSFD did not return a recognizable title page.',
    'ČSFD nevrátilo rozpoznatelnou stránku titulu.',
    'ČSFD hat keine erkennbare Titelseite zurückgegeben.',
    'ČSFD n’a renvoyé aucune fiche identifiable.'
  ],
  csfdHttpError: [
    'ČSFD refused the request (HTTP {status}).',
    'ČSFD odmítlo požadavek (HTTP {status}).',
    'ČSFD hat die Anfrage abgelehnt (HTTP {status}).',
    'ČSFD a refusé la requête (HTTP {status}).'
  ],
  csfdInvalidHtml: ['ČSFD did not return an HTML page.', 'ČSFD neposlalo HTML stránku.', 'ČSFD hat keine HTML-Seite zurückgegeben.', 'ČSFD n’a renvoyé aucune page HTML.'],
  csfdPageTooLarge: ['The ČSFD page was too large.', 'Stránka ČSFD je příliš velká.', 'Die ČSFD-Seite war zu groß.', 'La page ČSFD était trop volumineuse.'],
  privateFormat: [
    'The private/movies.json file has an unexpected format.',
    'Soubor private/movies.json nemá očekávaný formát.',
    'Die Datei private/movies.json hat ein unerwartetes Format.',
    'Le fichier private/movies.json est dans un format inattendu.'
  ],
  privatePath: [
    'Store plaintext data and reports under private/ when saving inside the project.',
    'Nezašifrovaná data a report ukládej v rámci projektu pouze do private/.',
    'Speichere unverschlüsselte Daten und Berichte innerhalb des Projekts unter private/.',
    'Dans le projet, enregistre les données non chiffrées et les rapports dans private/.'
  ],
  networkError: ['Could not connect to ČSFD.', 'Nepodařilo se spojit s ČSFD.', 'Verbindung zu ČSFD fehlgeschlagen.', 'Impossible de se connecter à ČSFD.'],
  unexpectedError: ['Unexpected error ({type}).', 'Neočekávaná chyba ({type}).', 'Unerwarteter Fehler ({type}).', 'Erreur inattendue ({type}).']
};

export const ui = createI18n(messages);
export const t = ui.t;
