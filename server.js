const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = 3000;

// Fichier de configuration
const CONFIG_FILE = path.join(__dirname, 'config.json');

// Configuration par défaut
const DEFAULT_CONFIG = {
    masterAddress: '0x14A1fEbacff08D785DA4f95ac2Cbb87B8E695918',
    subAccountAddress: '0x89159e5e35c9ec43fa8c061813a4fb0f74a0c3d8',
    subAccountName: 'Passivbot',
    apiUrl: 'https://api.hyperliquid.xyz/info',
    telegram: {
        enabled: false,
        botToken: '',
        chatId: '',
        notifyOpen: true,
        notifyClose: true
    }
};

// Charger la configuration
function loadConfig() {
    try {
        if (fs.existsSync(CONFIG_FILE)) {
            const data = fs.readFileSync(CONFIG_FILE, 'utf8');
            return { ...DEFAULT_CONFIG, ...JSON.parse(data) };
        }
    } catch (error) {
        console.error('Erreur lecture config:', error);
    }
    return DEFAULT_CONFIG;
}

// Sauvegarder la configuration
function saveConfig(config) {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
}

// Configuration active
let CONFIG = loadConfig();

// === TELEGRAM NOTIFICATIONS ===

// Envoyer une notification Telegram
async function sendTelegramNotification(message) {
    if (!CONFIG.telegram?.enabled || !CONFIG.telegram?.botToken || !CONFIG.telegram?.chatId) {
        return false;
    }
    
    try {
        const url = `https://api.telegram.org/bot${CONFIG.telegram.botToken}/sendMessage`;
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chat_id: CONFIG.telegram.chatId,
                text: message,
                parse_mode: 'HTML'
            })
        });
        
        const result = await response.json();
        if (!result.ok) {
            console.error('Erreur Telegram:', result.description);
        }
        return result.ok;
    } catch (error) {
        console.error('Erreur envoi Telegram:', error);
        return false;
    }
}

// Surveiller les trades
const NOTIFIED_FILE = path.join(__dirname, 'notified_trades.json');
let lastKnownFills = new Set();
let lastKnownPositions = new Map();
let tradeMonitorInterval = null;
let isFirstCheck = true;

// Charger les trades déjà notifiés depuis le fichier
function loadNotifiedTrades() {
    try {
        if (fs.existsSync(NOTIFIED_FILE)) {
            const data = JSON.parse(fs.readFileSync(NOTIFIED_FILE, 'utf8'));
            lastKnownFills = new Set(data.fills || []);
            console.log(`📋 ${lastKnownFills.size} trades déjà notifiés chargés`);
        }
    } catch (error) {
        console.error('Erreur chargement trades notifiés:', error);
        lastKnownFills = new Set();
    }
}

// Sauvegarder les trades notifiés
function saveNotifiedTrades() {
    try {
        const fills = Array.from(lastKnownFills).slice(-500); // Garder les 500 derniers
        fs.writeFileSync(NOTIFIED_FILE, JSON.stringify({ fills }, null, 2));
    } catch (error) {
        console.error('Erreur sauvegarde trades notifiés:', error);
    }
}

async function checkNewTrades() {
    if (!CONFIG.telegram?.enabled) return;
    
    try {
        // Récupérer les derniers trades (5 dernières minutes pour ne rien manquer)
        const fills = await hyperliquidAPI({
            type: 'userFillsByTime',
            user: CONFIG.subAccountAddress,
            startTime: Date.now() - 300000, // 5 dernières minutes
            endTime: Date.now()
        });
        
        let newTradesCount = 0;
        
        if (fills && fills.length > 0) {
            for (const fill of fills) {
                const fillId = `${fill.time}-${fill.oid}`;
                
                if (!lastKnownFills.has(fillId)) {
                    lastKnownFills.add(fillId);
                    newTradesCount++;
                    
                    // Ne pas notifier au premier check (initialisation)
                    if (!isFirstCheck) {
                        await notifyTrade(fill);
                    }
                }
            }
            
            // Sauvegarder si nouveaux trades
            if (newTradesCount > 0) {
                saveNotifiedTrades();
                if (isFirstCheck) {
                    console.log(`📋 ${newTradesCount} trades existants ignorés (premier check)`);
                }
            }
        }
        
        // Marquer la fin du premier check
        if (isFirstCheck) {
            isFirstCheck = false;
            console.log('✅ Monitoring des trades initialisé');
        }
        
    } catch (error) {
        console.error('Erreur surveillance trades:', error);
    }
}

async function checkPositionChanges() {
    try {
        const state = await hyperliquidAPI({
            type: 'clearinghouseState',
            user: CONFIG.subAccountAddress
        });
        
        const currentPositions = new Map();
        
        if (state.assetPositions) {
            for (const pos of state.assetPositions) {
                const coin = pos.position.coin;
                const size = parseFloat(pos.position.szi);
                currentPositions.set(coin, {
                    size,
                    entryPx: parseFloat(pos.position.entryPx),
                    unrealizedPnl: parseFloat(pos.position.unrealizedPnl),
                    leverage: pos.position.leverage?.value || 1
                });
            }
        }
        
        // Ne notifier que si ce n'est pas le premier check (initialisation)
        if (!isFirstCheck) {
            // Détecter les nouvelles positions (ouvertures)
            for (const [coin, pos] of currentPositions) {
                if (!lastKnownPositions.has(coin) && CONFIG.telegram?.notifyOpen) {
                    const direction = pos.size > 0 ? '🟢 LONG' : '🔴 SHORT';
                    const message = `
<b>${direction} OUVERT</b>
━━━━━━━━━━━━━━━
📊 <b>${coin}</b>
💰 Taille: <code>${Math.abs(pos.size).toFixed(4)}</code>
📈 Prix d'entrée: <code>$${pos.entryPx.toFixed(4)}</code>
⚡ Levier: <code>${pos.leverage}x</code>
👤 Compte: ${CONFIG.subAccountName}
━━━━━━━━━━━━━━━`;
                    await sendTelegramNotification(message);
                }
            }
            
            // Détecter les positions fermées
            for (const [coin, oldPos] of lastKnownPositions) {
                if (!currentPositions.has(coin) && CONFIG.telegram?.notifyClose) {
                    const direction = oldPos.size > 0 ? '🟢 LONG' : '🔴 SHORT';
                    const message = `
<b>${direction} FERMÉ</b>
━━━━━━━━━━━━━━━
📊 <b>${coin}</b>
💰 Taille: <code>${Math.abs(oldPos.size).toFixed(4)}</code>
📈 Prix d'entrée: <code>$${oldPos.entryPx.toFixed(4)}</code>
👤 Compte: ${CONFIG.subAccountName}
━━━━━━━━━━━━━━━`;
                    await sendTelegramNotification(message);
                }
            }
        }
        
        // Toujours mettre à jour les positions connues
        lastKnownPositions = currentPositions;
        
    } catch (error) {
        console.error('Erreur vérification positions:', error);
    }
}

function startTradeMonitor() {
    if (tradeMonitorInterval) {
        clearInterval(tradeMonitorInterval);
    }
    
    if (CONFIG.telegram?.enabled) {
        console.log('🔔 Monitoring des trades activé (Telegram)');
        
        // Réinitialiser le flag pour le premier check
        isFirstCheck = true;
        
        // Charger les trades déjà notifiés depuis le fichier
        loadNotifiedTrades();
        
        // Premier check immédiat (initialisation sans notifications)
        checkNewTrades();
        
        // Vérifier toutes les 5 secondes
        tradeMonitorInterval = setInterval(checkNewTrades, 5000);
    }
}

function stopTradeMonitor() {
    if (tradeMonitorInterval) {
        clearInterval(tradeMonitorInterval);
        tradeMonitorInterval = null;
        console.log('🔕 Monitoring des trades désactivé');
    }
}

// Obtenir l'emoji selon le pourcentage de gain
function getPnlEmoji(pnlPercent) {
    if (pnlPercent >= 50) return '🚀';      // Exceptionnel
    if (pnlPercent >= 20) return '🔥';      // Excellent
    if (pnlPercent >= 10) return '💎';      // Très bien
    if (pnlPercent >= 5) return '🎯';       // Bien
    if (pnlPercent >= 2) return '✅';       // Correct
    if (pnlPercent >= 0) return '👍';       // Petit gain
    if (pnlPercent >= -2) return '😐';      // Petite perte
    if (pnlPercent >= -5) return '😕';      // Perte modérée
    if (pnlPercent >= -10) return '😓';     // Perte importante
    if (pnlPercent >= -20) return '💔';     // Grosse perte
    return '☠️';                            // Perte catastrophique
}

// Notifier un trade
async function notifyTrade(fill) {
    const isClose = parseFloat(fill.closedPnl) !== 0;
    
    if (isClose && !CONFIG.telegram?.notifyClose) return;
    if (!isClose && !CONFIG.telegram?.notifyOpen) return;
    
    const coin = fill.coin.startsWith('@') ? fill.coin.slice(1) : fill.coin;
    const side = fill.side === 'B' ? '🟢 ACHAT' : '🔴 VENTE';
    const size = parseFloat(fill.sz);
    const price = parseFloat(fill.px);
    const value = size * price;
    const fee = parseFloat(fill.fee);
    const closedPnl = parseFloat(fill.closedPnl);
    
    let message;
    
    if (isClose) {
        // Calculer le pourcentage de gain par rapport à la valeur du trade
        const pnlPercent = value > 0 ? (closedPnl / value) * 100 : 0;
        const pnlEmoji = getPnlEmoji(pnlPercent);
        const pnlSign = closedPnl >= 0 ? '+' : '';
        const statusText = closedPnl >= 0 ? 'PROFIT' : 'PERTE';
        
        message = `
<b>${pnlEmoji} ${statusText}</b>
━━━━━━━━━━━━━━━
📊 <b>${coin}</b> ${side}
💰 Taille: <code>${size.toFixed(4)}</code>
💵 Prix: <code>$${price.toFixed(4)}</code>
📦 Valeur: <code>$${value.toFixed(2)}</code>
${pnlEmoji} PnL: <code>${pnlSign}$${closedPnl.toFixed(2)}</code> (${pnlSign}${pnlPercent.toFixed(2)}%)
💸 Frais: <code>$${fee.toFixed(4)}</code>
👤 Compte: ${CONFIG.subAccountName}
━━━━━━━━━━━━━━━`;
    } else {
        message = `
<b>📈 NOUVEAU TRADE</b>
━━━━━━━━━━━━━━━
📊 <b>${coin}</b> ${side}
💰 Taille: <code>${size.toFixed(4)}</code>
💵 Prix: <code>$${price.toFixed(4)}</code>
📦 Valeur: <code>$${value.toFixed(2)}</code>
💸 Frais: <code>$${fee.toFixed(4)}</code>
👤 Compte: ${CONFIG.subAccountName}
━━━━━━━━━━━━━━━`;
    }
    
    await sendTelegramNotification(message);
}

app.use(express.static('public'));
app.use(express.json());

// Fonction pour appeler l'API HyperLiquid
async function hyperliquidAPI(requestBody) {
    const response = await fetch(CONFIG.apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody)
    });
    return response.json();
}

// Récupérer tous les trades avec pagination
async function fetchAllFills(userAddress) {
    let allFills = [];
    let startTime = 0;
    let hasMore = true;
    
    while (hasMore) {
        const fills = await hyperliquidAPI({
            type: 'userFillsByTime',
            user: userAddress,
            startTime: startTime,
            endTime: Date.now()
        });
        
        if (fills.length === 0) {
            hasMore = false;
        } else {
            allFills = allFills.concat(fills);
            startTime = fills[fills.length - 1].time + 1;
            if (fills.length < 2000) {
                hasMore = false;
            }
        }
    }
    
    return allFills;
}

// Récupérer les transferts/dépôts
async function fetchLedgerUpdates(userAddress) {
    let allUpdates = [];
    let startTime = 0;
    let hasMore = true;
    
    while (hasMore) {
        const updates = await hyperliquidAPI({
            type: 'userNonFundingLedgerUpdates',
            user: userAddress,
            startTime: startTime
        });
        
        if (updates.length === 0) {
            hasMore = false;
        } else {
            allUpdates = allUpdates.concat(updates);
            startTime = updates[updates.length - 1].time + 1;
            if (updates.length < 500) {
                hasMore = false;
            }
        }
    }
    
    return allUpdates;
}

// Récupérer l'état actuel du compte
async function fetchAccountState(userAddress) {
    return await hyperliquidAPI({
        type: 'clearinghouseState',
        user: userAddress
    });
}

// Transformer les données de l'API
function processTradesData(fills) {
    return fills.map(fill => ({
        time: new Date(fill.time),
        coin: fill.coin.startsWith('@') ? 'SPOT' : fill.coin,
        dir: fill.dir,
        px: parseFloat(fill.px),
        sz: parseFloat(fill.sz),
        ntl: parseFloat(fill.px) * parseFloat(fill.sz),
        fee: parseFloat(fill.fee) || 0,
        closedPnl: parseFloat(fill.closedPnl) || 0,
        side: fill.side
    })).sort((a, b) => a.time - b.time);
}

// Extraire les transferts entrants vers le sous-compte (depuis le master)
function extractTransfersToSubAccount(masterLedger, subAccountAddress) {
    const transfers = [];
    
    masterLedger.forEach(update => {
        const delta = update.delta;
        
        // Transferts de type subAccountTransfer
        if (delta.type === 'subAccountTransfer' && 
            delta.destination?.toLowerCase() === subAccountAddress.toLowerCase()) {
            transfers.push({
                time: new Date(update.time),
                amount: parseFloat(delta.usdc),
                type: 'transfer_in'
            });
        }
        
        // Transferts de type send (USDC envoyé vers le sous-compte)
        if (delta.type === 'send' && 
            delta.destination?.toLowerCase() === subAccountAddress.toLowerCase() &&
            delta.token === 'USDC') {
            transfers.push({
                time: new Date(update.time),
                amount: parseFloat(delta.amount),
                type: 'send_in'
            });
        }
    });
    
    return transfers;
}

// Extraire les transferts entrants reçus par le sous-compte
function extractSubAccountIncomingTransfers(subAccountLedger, subAccountAddress) {
    const transfers = [];
    
    subAccountLedger.forEach(update => {
        const delta = update.delta;
        
        // Transferts reçus par le sous-compte (usdc positif = entrant)
        if (delta.type === 'subAccountTransfer' && parseFloat(delta.usdc) > 0) {
            transfers.push({
                time: new Date(update.time),
                amount: parseFloat(delta.usdc),
                type: 'transfer_in'
            });
        }
        
        // Transferts de type send reçus (destination = sous-compte)
        if (delta.type === 'send' && 
            delta.destination?.toLowerCase() === subAccountAddress.toLowerCase() &&
            delta.token === 'USDC') {
            transfers.push({
                time: new Date(update.time),
                amount: parseFloat(delta.amount),
                type: 'send_in'
            });
        }
    });
    
    return transfers;
}

// Calculer le PnL quotidien
function calculateDailyPnL(trades, deposits) {
    const totalDeposits = deposits.reduce((sum, d) => sum + d.amount, 0);
    
    const dailyMap = new Map();
    
    trades.forEach(trade => {
        const dateKey = trade.time.toISOString().split('T')[0];
        if (!dailyMap.has(dateKey)) {
            dailyMap.set(dateKey, { date: dateKey, pnl: 0, trades: 0, fees: 0 });
        }
        const day = dailyMap.get(dateKey);
        day.pnl += trade.closedPnl;
        day.fees += trade.fee;
        day.trades++;
    });
    
    const dailyPnL = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));
    
    let cumulative = 0;
    dailyPnL.forEach(day => {
        cumulative += day.pnl;
        day.cumulativePnl = cumulative;
        day.portfolioValue = totalDeposits + cumulative;
        day.pnlPercent = (cumulative / totalDeposits) * 100;
    });
    
    return { dailyPnL, totalDeposits };
}

// Calculer les métriques de performance
function calculatePerformance(dailyPnL, totalDeposits) {
    const periods = [
        { name: '7 jours', days: 7 },
        { name: '14 jours', days: 14 },
        { name: '30 jours', days: 30 },
        { name: '60 jours', days: 60 },
        { name: '90 jours', days: 90 },
        { name: 'Total', days: null }
    ];
    
    const results = [];
    if (dailyPnL.length === 0) return results;
    
    const lastDate = new Date(dailyPnL[dailyPnL.length - 1].date);
    
    periods.forEach(period => {
        let data = dailyPnL;
        if (period.days) {
            const startDate = new Date(lastDate);
            startDate.setDate(startDate.getDate() - period.days);
            data = dailyPnL.filter(d => new Date(d.date) >= startDate);
        }
        
        if (data.length > 0) {
            const pnlValue = data.reduce((sum, d) => sum + d.pnl, 0);
            const pnlPercent = (pnlValue / totalDeposits) * 100;
            const avgDaily = pnlValue / data.length;
            const bestDay = Math.max(...data.map(d => d.pnl));
            const worstDay = Math.min(...data.map(d => d.pnl));
            const winDays = data.filter(d => d.pnl > 0).length;
            const winRate = (winDays / data.length) * 100;
            const totalFees = data.reduce((sum, d) => sum + d.fees, 0);
            
            results.push({
                period: period.name,
                pnlValue: pnlValue.toFixed(2),
                pnlPercent: pnlPercent.toFixed(2),
                avgDaily: avgDaily.toFixed(2),
                bestDay: bestDay.toFixed(2),
                worstDay: worstDay.toFixed(2),
                winRate: winRate.toFixed(1),
                days: data.length,
                totalFees: totalFees.toFixed(2)
            });
        }
    });
    
    return results;
}

// Faire des prédictions
function makePredictions(dailyPnL, totalDeposits, monthlyDCA = 0) {
    if (dailyPnL.length < 2) return [];
    
    const n = dailyPnL.length;
    const currentPnl = dailyPnL[n - 1].cumulativePnl;
    
    let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0;
    dailyPnL.forEach((d, i) => {
        sumX += i;
        sumY += d.cumulativePnl;
        sumXY += i * d.cumulativePnl;
        sumX2 += i * i;
    });
    
    const slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
    const intercept = (sumY - slope * sumX) / n;
    
    const recent14 = dailyPnL.slice(-14);
    const avgDaily = recent14.reduce((sum, d) => sum + d.pnl, 0) / recent14.length;
    
    const recent30 = dailyPnL.slice(-30);
    const avgDaily30 = recent30.reduce((sum, d) => sum + d.pnl, 0) / recent30.length;
    
    const horizons = [
        { name: '1 semaine', days: 7 },
        { name: '1 mois', days: 30 },
        { name: '3 mois', days: 90 },
        { name: '6 mois', days: 180 },
        { name: '1 an', days: 365 },
        { name: '2 ans', days: 730 },
        { name: '3 ans', days: 1095 },
        { name: '5 ans', days: 1825 }
    ];
    
    const predictions = horizons.map(h => {
        const futureDay = n + h.days;
        const months = h.days / 30;
        const totalDCA = monthlyDCA * months;
        
        const linearPnl = slope * futureDay + intercept + totalDCA;
        const avgPnl = currentPnl + avgDaily * h.days + totalDCA;
        const conservativePnl = currentPnl + avgDaily30 * h.days + totalDCA;
        
        const dailyReturn = avgDaily / totalDeposits;
        const monthlyReturn = Math.pow(1 + dailyReturn, 30) - 1;
        let compoundPnl;
        if (monthlyReturn > 0) {
            const compoundGrowth = totalDeposits * (Math.pow(1 + dailyReturn, h.days) - 1);
            const dcaGrowth = monthlyDCA * ((Math.pow(1 + monthlyReturn, months) - 1) / monthlyReturn);
            compoundPnl = compoundGrowth + dcaGrowth;
        } else {
            compoundPnl = currentPnl + avgDaily * h.days + totalDCA;
        }
        
        const totalCapitalWithDCA = totalDeposits + totalDCA;
        
        return {
            horizon: h.name,
            days: h.days,
            months: Math.round(months),
            totalDCA: totalDCA.toFixed(2),
            linear: {
                pnl: linearPnl.toFixed(2),
                percent: ((linearPnl / totalCapitalWithDCA) * 100).toFixed(2),
                gain: (linearPnl - currentPnl).toFixed(2),
                total: (totalCapitalWithDCA + linearPnl).toFixed(2)
            },
            optimistic: {
                pnl: avgPnl.toFixed(2),
                percent: ((avgPnl / totalCapitalWithDCA) * 100).toFixed(2),
                gain: (avgPnl - currentPnl).toFixed(2),
                total: (totalCapitalWithDCA + avgPnl).toFixed(2)
            },
            conservative: {
                pnl: conservativePnl.toFixed(2),
                percent: ((conservativePnl / totalCapitalWithDCA) * 100).toFixed(2),
                gain: (conservativePnl - currentPnl).toFixed(2),
                total: (totalCapitalWithDCA + conservativePnl).toFixed(2)
            },
            compound: {
                pnl: compoundPnl.toFixed(2),
                percent: ((compoundPnl / totalCapitalWithDCA) * 100).toFixed(2),
                gain: (compoundPnl - currentPnl).toFixed(2),
                total: (totalCapitalWithDCA + compoundPnl).toFixed(2)
            }
        };
    });
    
    return predictions;
}

// Cache pour éviter de surcharger l'API
let cachedData = null;
let cacheTime = 0;
const CACHE_DURATION = 60000; // 1 minute

// API endpoint principal
app.get('/api/data', async (req, res) => {
    try {
        const monthlyDCA = parseFloat(req.query.dca) || 0;
        const forceRefresh = req.query.refresh === 'true';
        
        if (!forceRefresh && cachedData && (Date.now() - cacheTime < CACHE_DURATION)) {
            const predictions = makePredictions(cachedData.dailyPnL, cachedData.totalDeposits, monthlyDCA);
            return res.json({
                ...cachedData.response,
                predictions,
                cached: true,
                cacheAge: Math.round((Date.now() - cacheTime) / 1000)
            });
        }
        
        console.log('🔄 Récupération des données depuis HyperLiquid...');
        
        const [fills, subAccountLedger, masterLedger, accountState] = await Promise.all([
            fetchAllFills(CONFIG.subAccountAddress),
            fetchLedgerUpdates(CONFIG.subAccountAddress),
            fetchLedgerUpdates(CONFIG.masterAddress),
            fetchAccountState(CONFIG.subAccountAddress)
        ]);
        
        console.log(`📊 ${fills.length} trades récupérés`);
        
        const trades = processTradesData(fills);
        
        // Récupérer uniquement les transferts entrants vers le sous-compte
        const transfersFromMaster = extractTransfersToSubAccount(masterLedger, CONFIG.subAccountAddress);
        const transfersFromSubLedger = extractSubAccountIncomingTransfers(subAccountLedger, CONFIG.subAccountAddress);
        
        // Dédupliquer (les transferts apparaissent des deux côtés)
        const uniqueTransfers = new Map();
        [...transfersFromMaster, ...transfersFromSubLedger].forEach(t => {
            const key = `${t.time.getTime()}-${t.amount}`;
            if (!uniqueTransfers.has(key)) {
                uniqueTransfers.set(key, t);
            }
        });
        const deposits = Array.from(uniqueTransfers.values()).sort((a, b) => a.time - b.time);
        
        console.log(`💰 ${deposits.length} transferts entrants trouvés`);
        
        const { dailyPnL, totalDeposits } = calculateDailyPnL(trades, deposits);
        const performance = calculatePerformance(dailyPnL, totalDeposits);
        const predictions = makePredictions(dailyPnL, totalDeposits, monthlyDCA);
        
        const currentPnl = dailyPnL.length > 0 ? dailyPnL[dailyPnL.length - 1].cumulativePnl : 0;
        const portfolioValue = totalDeposits + currentPnl;
        const liveAccountValue = parseFloat(accountState.marginSummary?.accountValue || 0);
        
        const response = {
            config: {
                masterAddress: CONFIG.masterAddress,
                subAccountAddress: CONFIG.subAccountAddress,
                subAccountName: CONFIG.subAccountName
            },
            summary: {
                totalDeposits: totalDeposits.toFixed(2),
                currentPnl: currentPnl.toFixed(2),
                currentPnlPercent: totalDeposits > 0 ? ((currentPnl / totalDeposits) * 100).toFixed(2) : '0',
                portfolioValue: portfolioValue.toFixed(2),
                liveAccountValue: liveAccountValue.toFixed(2),
                totalTrades: trades.length,
                tradingDays: dailyPnL.length,
                startDate: dailyPnL.length > 0 ? dailyPnL[0].date : null,
                endDate: dailyPnL.length > 0 ? dailyPnL[dailyPnL.length - 1].date : null
            },
            deposits: deposits.map(d => ({
                date: d.time.toISOString().split('T')[0],
                amount: d.amount.toFixed(2),
                type: d.type
            })),
            dailyPnL,
            performance,
            predictions,
            cached: false,
            lastUpdate: new Date().toISOString()
        };
        
        cachedData = { response, dailyPnL, totalDeposits };
        cacheTime = Date.now();
        
        res.json(response);
        
    } catch (error) {
        console.error('Erreur:', error);
        res.status(500).json({ error: error.message });
    }
});

// Endpoint pour forcer le rafraîchissement
app.post('/api/refresh', async (req, res) => {
    cachedData = null;
    cacheTime = 0;
    res.json({ success: true, message: 'Cache vidé' });
});

// Endpoint pour récupérer tous les trades
app.get('/api/trades', async (req, res) => {
    try {
        const fills = await fetchAllFills(CONFIG.subAccountAddress);
        // Tri par date décroissante
        fills.sort((a, b) => b.time - a.time);
        res.json({ trades: fills });
    } catch (error) {
        console.error('Erreur récupération trades:', error);
        res.status(500).json({ error: error.message });
    }
});

// Endpoint de configuration - GET
app.get('/api/config', (req, res) => {
    // Masquer le token Telegram dans la réponse
    const safeConfig = { ...CONFIG };
    if (safeConfig.telegram?.botToken) {
        safeConfig.telegram = { 
            ...safeConfig.telegram, 
            botToken: safeConfig.telegram.botToken ? '***configuré***' : ''
        };
    }
    res.json(safeConfig);
});

// Endpoint de configuration - POST (mise à jour)
app.post('/api/config', (req, res) => {
    try {
        const { masterAddress, subAccountAddress, subAccountName } = req.body;
        
        if (!masterAddress || !subAccountAddress) {
            return res.status(400).json({ error: 'masterAddress et subAccountAddress sont requis' });
        }
        
        CONFIG.masterAddress = masterAddress;
        CONFIG.subAccountAddress = subAccountAddress;
        CONFIG.subAccountName = subAccountName || 'Sous-compte';
        
        // Sauvegarder et vider le cache
        saveConfig(CONFIG);
        cachedData = null;
        cacheTime = 0;
        
        // Redémarrer le monitoring si Telegram est activé
        if (CONFIG.telegram?.enabled) {
            startTradeMonitor();
        }
        
        res.json({ success: true, config: CONFIG });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Endpoint de configuration Telegram - POST
app.post('/api/telegram/config', (req, res) => {
    try {
        const { enabled, botToken, chatId, notifyOpen, notifyClose } = req.body;
        
        CONFIG.telegram = {
            enabled: enabled || false,
            botToken: botToken || CONFIG.telegram?.botToken || '',
            chatId: chatId || '',
            notifyOpen: notifyOpen !== false,
            notifyClose: notifyClose !== false
        };
        
        saveConfig(CONFIG);
        
        // Démarrer/arrêter le monitoring
        if (CONFIG.telegram.enabled) {
            startTradeMonitor();
        } else {
            stopTradeMonitor();
        }
        
        res.json({ success: true, message: 'Configuration Telegram mise à jour' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Endpoint pour tester Telegram
app.post('/api/telegram/test', async (req, res) => {
    try {
        const { botToken, chatId } = req.body;
        
        if (!botToken || !chatId) {
            return res.status(400).json({ error: 'botToken et chatId sont requis' });
        }
        
        // Sauvegarder temporairement
        const oldConfig = { ...CONFIG.telegram };
        CONFIG.telegram = { ...CONFIG.telegram, botToken, chatId, enabled: true };
        
        const message = `
<b>✅ Test de notification</b>
━━━━━━━━━━━━━━━
🤖 Bot configuré avec succès !
👤 Compte: ${CONFIG.subAccountName}
📊 Adresse: <code>${CONFIG.subAccountAddress.slice(0, 10)}...${CONFIG.subAccountAddress.slice(-6)}</code>
🕐 ${new Date().toLocaleString('fr-FR')}
━━━━━━━━━━━━━━━`;
        
        const success = await sendTelegramNotification(message);
        
        if (!success) {
            CONFIG.telegram = oldConfig;
            return res.status(400).json({ error: 'Échec de l\'envoi. Vérifiez le token et le chat ID.' });
        }
        
        res.json({ success: true, message: 'Notification de test envoyée !' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Endpoint pour obtenir le statut du monitoring
app.get('/api/telegram/status', (req, res) => {
    res.json({
        enabled: CONFIG.telegram?.enabled || false,
        monitoring: tradeMonitorInterval !== null,
        notifyOpen: CONFIG.telegram?.notifyOpen !== false,
        notifyClose: CONFIG.telegram?.notifyClose !== false
    });
});

// Endpoint pour lister les sous-comptes d'une adresse
app.get('/api/subaccounts/:address', async (req, res) => {
    try {
        const { address } = req.params;
        
        // Récupérer les infos du compte
        const subAccounts = await hyperliquidAPI({
            type: 'subAccounts',
            user: address
        });
        
        res.json(subAccounts || []);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.listen(PORT, () => {
    console.log(`
╔════════════════════════════════════════════════════════════╗
║     🚀 HyperLiquid Analyzer - Live API Version             ║
╠════════════════════════════════════════════════════════════╣
║                                                            ║
║   📊 Sous-compte: ${CONFIG.subAccountName.padEnd(36)}  ║
║   🔗 Adresse: ${CONFIG.subAccountAddress.slice(0, 10)}...${CONFIG.subAccountAddress.slice(-8)}                      ║
║                                                            ║
║   Ouvrez votre navigateur sur: http://localhost:${PORT}       ║
║                                                            ║
╚════════════════════════════════════════════════════════════╝
    `);
    
    // Démarrer le monitoring si Telegram est configuré
    if (CONFIG.telegram?.enabled) {
        startTradeMonitor();
    }
});
