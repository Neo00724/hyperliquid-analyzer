# 🚀 HyperLiquid Analyzer

Dashboard de suivi et d'analyse des performances de trading sur [HyperLiquid](https://hyperliquid.xyz) DEX.

![Node.js](https://img.shields.io/badge/Node.js-20+-green)
![License](https://img.shields.io/badge/License-MIT-blue)

## ✨ Fonctionnalités

- 📊 **Dashboard temps réel** - Visualisation du PnL cumulatif et par période
- 📈 **Graphiques interactifs** - PnL journalier, hebdomadaire, mensuel ou annuel
- 📋 **Historique des trades** - Liste complète avec filtres et pagination
- 📱 **Notifications Telegram** - Alertes à chaque ouverture/fermeture de trade
- ⚙️ **Configuration web** - Interface pour gérer les paramètres
- 🔄 **API HyperLiquid** - Données en temps réel via l'API officielle

## 📸 Aperçu

### Dashboard
- Résumé du portefeuille (dépôts, PnL, valeur)
- Graphique PnL cumulatif
- Graphique PnL par période (configurable)
- Tableau de performance (7j, 14j, 30j, 60j, 90j, total)

### Liste des Trades
- Statistiques globales (total trades, win rate, volume)
- Filtres par coin, type, PnL
- Pagination

### Notifications Telegram
- Alerte à l'ouverture d'un trade
- Alerte à la fermeture avec PnL et emoji dynamique selon le pourcentage

## 🛠️ Installation

### Prérequis

- Node.js 20+
- npm

### Installation locale

```bash
# Cloner le repo
git clone https://github.com/votre-username/hyperliquid-analyzer.git
cd hyperliquid-analyzer

# Installer les dépendances
npm install

# Lancer le serveur
npm start
```

Accéder à http://localhost:3000

### Installation sur serveur (Odroid/Raspberry Pi)

```bash
# Copier les fichiers sur le serveur
scp -r . root@<IP_SERVEUR>:~/hyperliquid-install

# Se connecter et installer
ssh root@<IP_SERVEUR>
cd ~/hyperliquid-install
./install.sh
```

Le script d'installation :
- Installe Node.js 20
- Crée un utilisateur système dédié
- Configure un service systemd
- Démarre automatiquement au boot

## ⚙️ Configuration

### Via l'interface web

Accéder à `/settings.html` pour configurer :

1. **Adresse du wallet** - Adresse principale HyperLiquid
2. **Sous-compte** - Sélection automatique des sous-comptes
3. **Notifications Telegram** :
   - Bot Token (créer via [@BotFather](https://t.me/BotFather))
   - Chat ID (obtenir via [@userinfobot](https://t.me/userinfobot))

### Fichier de configuration

Le fichier `config.json` est généré automatiquement :

```json
{
  "masterAddress": "0x...",
  "subAccountAddress": "0x...",
  "subAccountName": "Passivbot",
  "apiUrl": "https://api.hyperliquid.xyz/info",
  "telegram": {
    "enabled": true,
    "botToken": "123456:ABC...",
    "chatId": "123456789",
    "notifyOpen": true,
    "notifyClose": true
  }
}
```

## 🔧 Commandes utiles

### Service systemd (serveur)

```bash
# Statut
sudo systemctl status hyperliquid

# Logs en temps réel
sudo journalctl -u hyperliquid -f

# Redémarrer
sudo systemctl restart hyperliquid

# Arrêter
sudo systemctl stop hyperliquid
```

### Scripts disponibles

| Script | Description |
|--------|-------------|
| `install.sh` | Installation complète sur serveur |
| `update.sh` | Mise à jour sans perdre la config |
| `uninstall.sh` | Désinstallation propre |

## 📁 Structure du projet

```
hyperliquid-analyzer/
├── server.js           # Serveur Express + logique métier
├── package.json        # Dépendances npm
├── config.json         # Configuration (généré)
├── notified_trades.json # Cache des trades notifiés
├── public/
│   ├── index.html      # Dashboard principal
│   ├── trades.html     # Liste des trades
│   └── settings.html   # Page de configuration
├── install.sh          # Script d'installation
├── update.sh           # Script de mise à jour
└── uninstall.sh        # Script de désinstallation
```

## 🔌 API Endpoints

| Endpoint | Méthode | Description |
|----------|---------|-------------|
| `/api/data` | GET | Données du dashboard |
| `/api/trades` | GET | Liste complète des trades |
| `/api/config` | GET | Configuration actuelle |
| `/api/config` | POST | Mettre à jour la config |
| `/api/telegram/test` | POST | Tester les notifications |
| `/api/telegram/status` | GET | Statut du monitoring |
| `/api/subaccounts/:address` | GET | Liste des sous-comptes |

## 📱 Notifications Telegram

Les emojis varient selon le pourcentage de gain :

| PnL % | Emoji |
|-------|-------|
| ≥ 50% | 🚀 |
| ≥ 20% | 🔥 |
| ≥ 10% | 💎 |
| ≥ 5% | 🎯 |
| ≥ 2% | ✅ |
| ≥ 0% | 👍 |
| ≥ -2% | 😐 |
| ≥ -5% | 😕 |
| ≥ -10% | 😓 |
| ≥ -20% | 💔 |
| < -20% | ☠️ |

## 🤝 Contribution

Les contributions sont les bienvenues ! N'hésitez pas à ouvrir une issue ou une pull request.

## 📄 License

MIT License - voir [LICENSE](LICENSE) pour plus de détails.

## ⚠️ Disclaimer

Ce projet est fourni à titre éducatif uniquement. Le trading de cryptomonnaies comporte des risques. Utilisez ce logiciel à vos propres risques.

---

Made with ❤️ for the HyperLiquid community
