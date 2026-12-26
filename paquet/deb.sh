#!/usr/bin/env bash
# ------------------------------------------------------------------
#  Fabrique le paquet Debian d'Établi : etabli_<version>_amd64.deb
#    bash paquet/deb.sh [dossier_de_sortie]   (par défaut : sortie/)
#
#  Le paquet contient Electron et l'application, dans /usr/lib/etabli.
#  Rien n'est téléchargé à l'installation, ni compilé.
#  Version = date du dernier commit (UTC) : elle augmente à chaque
#  modification, c'est ce qui fait voir les mises à jour à apt.
#  Pour un essai rapide : ETABLI_COMPRESSION=gzip (plus gros, bien plus vite fait).
# ------------------------------------------------------------------
set -euo pipefail
OUT=$(mkdir -p "${1:-sortie}" && cd "${1:-sortie}" && pwd)
cd "$(dirname "$0")/.."

E=node_modules/electron/dist
command -v zip >/dev/null || { echo "Il manque zip : sudo apt install zip" >&2; exit 1; }
[ -x "$E/electron" ] || { echo "Electron manque : npm ci && npx --no install-electron" >&2; exit 1; }
VERSION="${ETABLI_VERSION:-$(TZ=UTC git log -1 --format=%cd --date=format-local:%Y.%m.%d.%H%M 2>/dev/null || true)}"
[ -n "$VERSION" ] || VERSION=$(date -u +%Y.%m.%d.%H%M)

R=$(mktemp -d); trap 'rm -rf "$R"' EXIT
L="$R/usr/lib/etabli"; A="$L/resources/app"
install -d "$R/DEBIAN" "$R/usr/bin" "$L" "$R/usr/share/applications" "$R/usr/share/doc/etabli"

# Electron, sans son application d'exemple ni les langues inutiles
cp -a "$E/." "$L/"
mv "$L/electron" "$L/etabli"
rm -f "$L/resources/default_app.asar"
find "$L/locales" -type f ! -name 'fr.pak' ! -name 'en-US.pak' -delete

# Établi : le code, l'interface, et sa version
install -d "$A"
cp -r principal pont interface dictionnaires connecteur "$A/"
# Ce que le coffre demande pour chiffrer : ces bibliothèques, leurs licences, et rien d'autre de node_modules
npm ls --omit=dev --all --parseable | tail -n +2 | while read -r d; do
  r="${d#"$PWD/"}"; mkdir -p "$A/$r"
  (cd "$d" && find . -path ./node_modules -prune -o -path ./src -prune -o -type f \( -name '*.js' -o -name package.json -o -name 'LICENSE*' \) -print | tar cf - -T -) | tar xf - -C "$A/$r"
done
ETABLI_VERSION="$VERSION" node -e '
  const p = JSON.parse(require("fs").readFileSync("package.json", "utf8"))
  const garder = Object.fromEntries(["name", "productName", "description", "homepage", "author", "license", "type", "main", "desktopName"].map((k) => [k, p[k]]))
  process.stdout.write(JSON.stringify({ ...garder, version: process.env.ETABLI_VERSION.split(".").slice(0, 3).map(Number).join("."), etabli: { version: process.env.ETABLI_VERSION } }, null, 1) + "\n")
' > "$A/package.json"

# Le connecteur de Claude : la commande, et l'extension que l'application Claude installe
cp paquet/etabli-connecteur "$R/usr/bin/etabli-connecteur"
X="$R/extension"; mkdir "$X"
ETABLI_VERSION="$VERSION" node paquet/extension.mjs "$X"
(cd "$X" && zip -qX9 "$L/resources/etabli.mcpb" manifest.json icon.png etabli-connecteur)
rm -rf "$X"

# Les sauvegardes : la commande, et la minuterie que chacun met en route pour son compte
cp paquet/etabli-sauvegarde "$R/usr/bin/etabli-sauvegarde"
install -D -m 644 -t "$R/usr/lib/systemd/user" paquet/systemd/etabli-sauvegarde.service paquet/systemd/etabli-sauvegarde.timer

# La commande, le lanceur, les icônes
ln -s ../lib/etabli/etabli "$R/usr/bin/etabli"
cp paquet/etabli.desktop "$R/usr/share/applications/etabli.desktop"
for t in 16 24 32 48 64 128 256 512; do
  install -D "interface/icone/$t.png" "$R/usr/share/icons/hicolor/${t}x${t}/apps/etabli.png"
done
cat > "$R/usr/share/doc/etabli/copyright" <<FIN
Établi : vos outils et vos documents au même endroit
Source : https://github.com/Dutchki/etabli
Copyright 2026 Dutchki. Le nom et le logotype ASALAS sont réservés.

Electron : licence MIT, /usr/lib/etabli/LICENSE
Chromium : /usr/lib/etabli/LICENSES.chromium.html
Polices  : licence SIL OFL 1.1, /usr/lib/etabli/resources/app/interface/polices/LICENCES.txt
           et /usr/lib/etabli/resources/app/interface/asalas/polices/LICENCES.txt
Correcteur orthographique : /usr/lib/etabli/resources/app/dictionnaires/LICENCES.txt
Coffre   : age-encryption (typage), licence BSD ; noble et scure, licence MIT ; la liste
           de mots est celle de BIP-39, licence MIT. /usr/lib/etabli/resources/app/node_modules/*/LICENSE
PDF.js   : licence Apache 2.0 ; pdf-lib : licence MIT,
           /usr/lib/etabli/resources/app/interface/moteur-pdf/LICENCES.txt
FIN

find "$R" -type d -exec chmod 755 {} +
find "$R" -type f -exec chmod 644 {} +
chmod 755 "$L/etabli" "$L/chrome_crashpad_handler" "$R/usr/bin/etabli-connecteur" "$R/usr/bin/etabli-sauvegarde"
# Le bac à sable de Chromium : ce droit lui suffit là où le noyau refuse les espaces de noms aux comptes ordinaires.
chmod 4755 "$L/chrome-sandbox"

cat > "$R/DEBIAN/control" <<FIN
Package: etabli
Version: $VERSION
Architecture: amd64
Maintainer: Dutchki <Dutchki@users.noreply.github.com>
Installed-Size: $(du -sk --exclude=DEBIAN "$R" | cut -f1)
Depends: libc6, libasound2t64 | libasound2, libatk-bridge2.0-0t64 | libatk-bridge2.0-0, libatspi2.0-0t64 | libatspi2.0-0, libcairo2, libcups2t64 | libcups2, libdbus-1-3, libdrm2, libexpat1, libgbm1, libglib2.0-0t64 | libglib2.0-0, libgtk-3-0t64 | libgtk-3-0, libnspr4, libnss3, libpango-1.0-0, libx11-6, libxcb1, libxcomposite1, libxdamage1, libxext6, libxfixes3, libxkbcommon0, libxrandr2, openssh-client, restic, xdg-utils
Recommends: cups-client, fido2-tools, fonts-liberation, libnotify4, libsecret-1-0, sane-utils
Section: editors
Priority: optional
Homepage: https://github.com/Dutchki/etabli
Description: vos outils et vos documents au même endroit
 Établi réunit un éditeur de texte, un rédacteur de courriers au format
 français, un atelier de CV, un atelier PDF (numériser, réunir, remplir, signer),
 un coffre chiffré pour les papiers, les contacts et les mots de passe, un suivi
 de candidatures, et des sauvegardes chiffrées sur un disque, un serveur à la
 maison et Proton Drive.
 Il accueille aussi n'importe quelle page HTML, qui garde ses données et range
 ce qu'elle produit.
 .
 Chaque document est un fichier ordinaire dans ~/Documents/Etabli, avec son
 PDF à côté. Un connecteur permet à l'application Claude d'y chercher et d'y
 écrire, si on le lui ajoute.
FIN

F="$OUT/etabli_${VERSION}_amd64.deb"
rm -f "$OUT"/etabli_*_amd64.deb
dpkg-deb --root-owner-group -Z"${ETABLI_COMPRESSION:-xz}" --build "$R" "$F" >/dev/null
echo "OK -> $F ($(du -h "$F" | cut -f1))"
