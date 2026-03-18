#!/bin/bash

#===============================================================================
#  HyperLiquid Analyzer - Script d'installation pour Odroid C2 / Raspbian
#===============================================================================

set -e

# Couleurs
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
APP_NAME="hyperliquid"
APP_DIR="/opt/hyperliquid"
APP_USER="hyperliquid"
NODE_VERSION="20"
PORT=3000

echo -e "${BLUE}"
echo "╔════════════════════════════════════════════════════════════╗"
echo "║     🚀 Installation HyperLiquid Analyzer                   ║"
echo "║     Pour Odroid C2 / Raspbian                              ║"
echo "╚════════════════════════════════════════════════════════════╝"
echo -e "${NC}"

# Vérifier si root
if [ "$EUID" -ne 0 ]; then
    echo -e "${RED}❌ Ce script doit être exécuté en tant que root (sudo)${NC}"
    exit 1
fi

echo -e "${YELLOW}📦 Mise à jour du système...${NC}"
apt-get update
apt-get upgrade -y

echo -e "${YELLOW}📦 Installation des dépendances système...${NC}"
apt-get install -y curl wget git build-essential

# Installer Node.js
echo -e "${YELLOW}📦 Installation de Node.js ${NODE_VERSION}...${NC}"
if ! command -v node &> /dev/null || [[ $(node -v | cut -d'.' -f1 | tr -d 'v') -lt $NODE_VERSION ]]; then
    curl -fsSL https://deb.nodesource.com/setup_${NODE_VERSION}.x | bash -
    apt-get install -y nodejs
else
    echo -e "${GREEN}✓ Node.js déjà installé: $(node -v)${NC}"
fi

echo -e "${GREEN}✓ Node.js: $(node -v)${NC}"
echo -e "${GREEN}✓ npm: $(npm -v)${NC}"

# Créer l'utilisateur système
echo -e "${YELLOW}👤 Création de l'utilisateur système...${NC}"
if ! id "$APP_USER" &>/dev/null; then
    useradd -r -s /bin/false $APP_USER
    echo -e "${GREEN}✓ Utilisateur $APP_USER créé${NC}"
else
    echo -e "${GREEN}✓ Utilisateur $APP_USER existe déjà${NC}"
fi

# Créer le répertoire de l'application
echo -e "${YELLOW}📁 Création du répertoire de l'application...${NC}"
mkdir -p $APP_DIR
cd $APP_DIR

# Copier les fichiers (si le script est exécuté depuis le dossier source)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [ -f "$SCRIPT_DIR/server.js" ]; then
    echo -e "${YELLOW}📋 Copie des fichiers depuis $SCRIPT_DIR...${NC}"
    cp -r "$SCRIPT_DIR/server.js" $APP_DIR/
    cp -r "$SCRIPT_DIR/package.json" $APP_DIR/
    cp -r "$SCRIPT_DIR/public" $APP_DIR/
    [ -f "$SCRIPT_DIR/config.json" ] && cp "$SCRIPT_DIR/config.json" $APP_DIR/
else
    echo -e "${YELLOW}📝 Création des fichiers de base...${NC}"
    echo "Les fichiers source n'ont pas été trouvés."
    echo "Veuillez copier manuellement les fichiers dans $APP_DIR"
fi

# Installer les dépendances npm
echo -e "${YELLOW}📦 Installation des dépendances Node.js...${NC}"
cd $APP_DIR
npm install --production

# Définir les permissions
echo -e "${YELLOW}🔒 Configuration des permissions...${NC}"
chown -R $APP_USER:$APP_USER $APP_DIR
chmod -R 755 $APP_DIR

# Créer le service systemd
echo -e "${YELLOW}⚙️  Création du service systemd...${NC}"
cat > /etc/systemd/system/$APP_NAME.service << EOF
[Unit]
Description=HyperLiquid Analyzer - Trading Dashboard
After=network.target

[Service]
Type=simple
User=$APP_USER
WorkingDirectory=$APP_DIR
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=10
StandardOutput=syslog
StandardError=syslog
SyslogIdentifier=$APP_NAME
Environment=NODE_ENV=production
Environment=PORT=$PORT

[Install]
WantedBy=multi-user.target
EOF

# Recharger systemd
systemctl daemon-reload

# Activer le service au démarrage
systemctl enable $APP_NAME

# Démarrer le service
echo -e "${YELLOW}🚀 Démarrage du service...${NC}"
systemctl start $APP_NAME

# Vérifier le statut
sleep 2
if systemctl is-active --quiet $APP_NAME; then
    echo -e "${GREEN}✓ Service démarré avec succès${NC}"
else
    echo -e "${RED}❌ Échec du démarrage du service${NC}"
    echo "Vérifiez les logs avec: journalctl -u $APP_NAME -f"
fi

# Obtenir l'adresse IP
IP_ADDRESS=$(hostname -I | awk '{print $1}')

echo ""
echo -e "${GREEN}"
echo "╔════════════════════════════════════════════════════════════╗"
echo "║     ✅ Installation terminée !                             ║"
echo "╠════════════════════════════════════════════════════════════╣"
echo "║                                                            ║"
echo "║   📂 Répertoire: $APP_DIR                    ║"
echo "║   🌐 URL: http://$IP_ADDRESS:$PORT                         ║"
echo "║   ⚙️  Paramètres: http://$IP_ADDRESS:$PORT/settings.html   ║"
echo "║                                                            ║"
echo "╠════════════════════════════════════════════════════════════╣"
echo "║   Commandes utiles:                                        ║"
echo "║   • Statut:    sudo systemctl status $APP_NAME    ║"
echo "║   • Logs:      sudo journalctl -u $APP_NAME -f    ║"
echo "║   • Restart:   sudo systemctl restart $APP_NAME   ║"
echo "║   • Stop:      sudo systemctl stop $APP_NAME      ║"
echo "║                                                            ║"
echo "╚════════════════════════════════════════════════════════════╝"
echo -e "${NC}"
