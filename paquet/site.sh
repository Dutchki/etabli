#!/usr/bin/env bash
# ------------------------------------------------------------------
#  Fabrique le site d'Établi, publié par GitHub Pages :
#    bash paquet/site.sh site
#  -> site/index.html      la page d'accueil, avec la ligne à copier
#     site/install         le script de cette ligne : wget -qO- …/install | bash
#     site/serveur         le script qui prépare un serveur à recevoir les sauvegardes
#     site/etabli.deb      le paquet seul, pour l'installer à la main
#     site/version.json    la version publiée (l'application la compare à la sienne)
#     site/apt/            le paquet et les listes signées que lit apt
#     site/etabli.sources  à copier dans /etc/apt/sources.list.d/
#                          (l'adresse du dépôt et la clé qui vérifie la signature)
#
#  La clé privée qui signe vient de ETABLI_GPG_KEY (sur GitHub : le secret
#  du même nom). Sans elle, pas de dépôt apt : seul le .deb est publié.
#  ETABLI_SITE_URL : l'adresse du site (par défaut https://etabli.aslak.fr).
# ------------------------------------------------------------------
set -euo pipefail
SITE=$(mkdir -p "${1:?Usage : bash paquet/site.sh dossier_du_site}" && cd "$1" && pwd)
URL="${ETABLI_SITE_URL:-https://etabli.aslak.fr}"
ICI=$(cd "$(dirname "$0")" && pwd)
A="$SITE/apt"
rm -rf "${SITE:?}"/*; mkdir -p "$A"

bash "$ICI/deb.sh" "$A"
DEB=$(basename "$A"/etabli_*_amd64.deb)
VERSION=${DEB#etabli_}; VERSION=${VERSION%_amd64.deb}
cp "$A/$DEB" "$SITE/etabli.deb"

# La page et le script d'installation ; pour la page, le système ASALAS, l'icône et un aperçu
cp -r "$ICI/../interface/asalas" "$SITE/asalas"
cp "$ICI/../interface/icone/256.png" "$SITE/icone.png"
cp "$ICI/../docs/apercu.png" "$SITE/apercu.png"

sed -e "s|__URL__|$URL|g" -e "s|__VERSION__|$VERSION|g" "$ICI/page.html" > "$SITE/index.html"
for f in install serveur; do sed "s|__URL__|$URL|g" "$ICI/$f" > "$SITE/$f"; done
# L'application et le script d'installation y lisent la version publiée, et si le dépôt apt l'est aussi.
publier() { printf '{"version": "%s", "apt": %s}\n' "$VERSION" "$1" > "$SITE/version.json"; }

if [ -z "${ETABLI_GPG_KEY:-}" ]; then
  rm -rf "$A"
  publier false
  echo "::warning::Pas de secret ETABLI_GPG_KEY : le dépôt apt n'est pas publié, seul le .deb l'est. Voir le README, « Publier »."
  exit 0
fi

# Un dépôt « plat » : tout dans apt/, lu avec « Suites: ./ »
cd "$A"
apt-ftparchive packages . > Packages
gzip -9nk Packages
apt-ftparchive -o APT::FTPArchive::Release::Origin=etabli -o APT::FTPArchive::Release::Label=etabli -o APT::FTPArchive::Release::Suite=stable \
  -o "APT::FTPArchive::Release::Description=Établi, vos outils et vos documents au même endroit" release . > "$SITE/Release.tmp"
mv "$SITE/Release.tmp" Release

# La signature, dans un trousseau temporaire
export GNUPGHOME; GNUPGHOME=$(mktemp -d)
trap 'gpgconf --kill gpg-agent 2>/dev/null || true; rm -rf "$GNUPGHOME"' EXIT
printf '%s\n' "$ETABLI_GPG_KEY" | gpg --batch --quiet --import
FPR=$(gpg --batch --with-colons --list-secret-keys | awk -F: '$1 == "fpr" { print $10; exit }')
[ -n "$FPR" ] || { echo "::error::ETABLI_GPG_KEY ne contient pas de clé privée GPG."; exit 1; }
gpg --batch --yes --local-user "$FPR" --clearsign -o InRelease Release
gpg --batch --yes --local-user "$FPR" --armor --detach-sign -o Release.gpg Release
gpg --batch --armor --export --export-options export-minimal "$FPR" > "$SITE/etabli.asc"

{ echo "# Dépôt apt d'Établi (https://github.com/Dutchki/etabli) : sudo apt install etabli"
  echo "Types: deb"
  echo "URIs: $URL/apt/"
  echo "Suites: ./"
  echo "Architectures: amd64"
  echo "Signed-By:"
  sed 's/^$/./; s/^/ /' "$SITE/etabli.asc"
} > "$SITE/etabli.sources"
publier true
echo "OK -> dépôt apt signé par la clé $FPR, version $VERSION"
