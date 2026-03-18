#!/bin/bash

#===============================================================================
#  HyperLiquid Analyzer - Script de mise à jour
#===============================================================================

set -e

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

APP_NAME="hyperliquid"
APP_DIR="/opt/hyperliquid"

if [ "$EUID" -ne 0 ]; then
    echo -e "${RED}❌ Ce script doit être exécuté en tant que root (sudo)${NC}"
    exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [ ! -f "$SCRIPT_DIR/server.js" ]; then
    echo -e "${RED}❌ Fichiers source non trouvés dans $SCRIPT_DIR${NC}"
    exit 1
fi

echo -e "${YELLOW}🔄 Mise à jour de HyperLiquid Analyzer...${NC}"

# Arrêter le service
echo -e "${YELLOW}⏹️  Arrêt du service...${NC}"
systemctl stop $APP_NAME 2>/dev/null || true

# Sauvegarder la configuration
if [ -f "$APP_DIR/config.json" ]; then
    cp "$APP_DIR/config.json" /tmp/hyperliquid-config-temp.json
fi

# Copier les nouveaux fichiers
echo -e "${YELLOW}📋 Mise à jour des fichiers...${NC}"
cp "$SCRIPT_DIR/server.js" $APP_DIR/
cp "$SCRIPT_DIR/package.json" $APP_DIR/
cp -r "$SCRIPT_DIR/public" $APP_DIR/

# Restaurer la configuration
if [ -f /tmp/hyperliquid-config-temp.json ]; then
    cp /tmp/hyperliquid-config-temp.json "$APP_DIR/config.json"
    rm /tmp/hyperliquid-config-temp.json
fi

# Mettre à jour les dépendances
echo -e "${YELLOW}📦 Mise à jour des dépendances...${NC}"
cd $APP_DIR
npm install --production

# Restaurer les permissions
chown -R hyperliquid:hyperliquid $APP_DIR

# Redémarrer le service
echo -e "${YELLOW}🚀 Redémarrage du service...${NC}"
systemctl start $APP_NAME

sleep 2
if systemctl is-active --quiet $APP_NAME; then
    echo -e "${GREEN}✅ Mise à jour terminée avec succès !${NC}"
else
    echo -e "${RED}❌ Échec du redémarrage${NC}"
    echo "Vérifiez les logs: journalctl -u $APP_NAME -f"
fi
