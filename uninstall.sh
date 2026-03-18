#!/bin/bash

#===============================================================================
#  HyperLiquid Analyzer - Script de désinstallation
#===============================================================================

set -e

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

APP_NAME="hyperliquid"
APP_DIR="/opt/hyperliquid"
APP_USER="hyperliquid"

if [ "$EUID" -ne 0 ]; then
    echo -e "${RED}❌ Ce script doit être exécuté en tant que root (sudo)${NC}"
    exit 1
fi

echo -e "${YELLOW}🗑️  Désinstallation de HyperLiquid Analyzer...${NC}"

# Arrêter et désactiver le service
if systemctl is-active --quiet $APP_NAME 2>/dev/null; then
    echo -e "${YELLOW}⏹️  Arrêt du service...${NC}"
    systemctl stop $APP_NAME
fi

if systemctl is-enabled --quiet $APP_NAME 2>/dev/null; then
    echo -e "${YELLOW}🔓 Désactivation du service...${NC}"
    systemctl disable $APP_NAME
fi

# Supprimer le fichier de service
if [ -f /etc/systemd/system/$APP_NAME.service ]; then
    echo -e "${YELLOW}📄 Suppression du service systemd...${NC}"
    rm /etc/systemd/system/$APP_NAME.service
    systemctl daemon-reload
fi

# Sauvegarder la configuration avant suppression
if [ -f "$APP_DIR/config.json" ]; then
    echo -e "${YELLOW}💾 Sauvegarde de config.json dans /tmp/...${NC}"
    cp "$APP_DIR/config.json" /tmp/hyperliquid-config-backup.json
fi

# Supprimer le répertoire de l'application
if [ -d "$APP_DIR" ]; then
    echo -e "${YELLOW}📁 Suppression du répertoire...${NC}"
    rm -rf $APP_DIR
fi

# Supprimer l'utilisateur système
if id "$APP_USER" &>/dev/null; then
    echo -e "${YELLOW}👤 Suppression de l'utilisateur...${NC}"
    userdel $APP_USER
fi

echo ""
echo -e "${GREEN}✅ Désinstallation terminée !${NC}"
echo -e "${YELLOW}💡 Configuration sauvegardée: /tmp/hyperliquid-config-backup.json${NC}"
