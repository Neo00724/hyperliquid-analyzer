# 🚀 Installation sur Odroid C2 / Raspbian

## Prérequis

- Odroid C2 avec Raspbian installé
- Connexion internet
- Accès SSH ou terminal

## Installation rapide

### 1. Copier les fichiers sur l'Odroid

Depuis votre Mac, utilisez `scp` pour transférer les fichiers :

```bash
# Remplacez <IP_ODROID> par l'adresse IP de votre Odroid
scp -r "/Users/nico/Desktop/HyperLiquid Prediction" pi@<IP_ODROID>:~/hyperliquid
```

### 2. Se connecter à l'Odroid

```bash
ssh pi@<IP_ODROID>
```

### 3. Lancer l'installation

```bash
cd ~/hyperliquid
sudo ./install.sh
```

## 📋 Commandes utiles

| Action | Commande |
|--------|----------|
| Voir le statut | `sudo systemctl status hyperliquid-analyzer` |
| Voir les logs en direct | `sudo journalctl -u hyperliquid-analyzer -f` |
| Redémarrer | `sudo systemctl restart hyperliquid-analyzer` |
| Arrêter | `sudo systemctl stop hyperliquid-analyzer` |
| Démarrer | `sudo systemctl start hyperliquid-analyzer` |

## 🔄 Mise à jour

1. Copiez les nouveaux fichiers sur l'Odroid
2. Lancez le script de mise à jour :

```bash
cd ~/hyperliquid
sudo ./update.sh
```

## 🗑️ Désinstallation

```bash
sudo ./uninstall.sh
```

## 🌐 Accès

Une fois installé, accédez à l'application via :
- **Dashboard** : `http://<IP_ODROID>:3000`
- **Paramètres** : `http://<IP_ODROID>:3000/settings.html`

## 🔧 Configuration avancée

### Changer le port

Modifiez le fichier de service :

```bash
sudo nano /etc/systemd/system/hyperliquid-analyzer.service
```

Changez la ligne `Environment=PORT=3000` puis :

```bash
sudo systemctl daemon-reload
sudo systemctl restart hyperliquid-analyzer
```

### Accès depuis l'extérieur (via Nginx)

```bash
sudo apt install nginx

sudo nano /etc/nginx/sites-available/hyperliquid
```

Ajoutez :

```nginx
server {
    listen 80;
    server_name _;
    
    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
```

Puis :

```bash
sudo ln -s /etc/nginx/sites-available/hyperliquid /etc/nginx/sites-enabled/
sudo rm /etc/nginx/sites-enabled/default
sudo systemctl restart nginx
```

## 📝 Notes

- Le service démarre automatiquement au boot
- Les logs sont accessibles via `journalctl`
- La configuration (`config.json`) est préservée lors des mises à jour
- Le service tourne sous l'utilisateur `hyperliquid` (sans privilèges root)
