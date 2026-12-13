require('http').createServer((req,res)=>{res.end('Moonkids bot online')}).listen(process.env.PORT || 3000);const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const pino = require('pino');
const fs = require('fs');

let db = { users: {}, marriages: {}, warns: {}, muted: {}, pending: {} };
if (fs.existsSync('db.json')) db = JSON.parse(fs.readFileSync('db.json'));
const save = () => fs.writeFileSync('db.json', JSON.stringify(db));
const getUser = (id) => {
  if (!db.users[id]) db.users[id] = { msgs: 0, warns: 0 };
  return db.users[id];
};
const getName = (id) => '@' + id.split('@')[0];
const isAdmin = async (sock, jid, sender) => {
  try {
    const meta = await sock.groupMetadata(jid);
    return meta.participants.find(p => p.id === sender)?.admin;
  } catch { return false; }
};

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState('auth');
  const sock = makeWASocket({ auth: state, logger: pino({ level: 'silent' }), printQRInTerminal: true });
  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (u) => {
    if (u.connection === 'open') console.log('BOT ONLINE');
    if (u.connection === 'close' && u.lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut) start();
  });

  sock.ev.on('messages.upsert', async ({ messages }) => {
    const m = messages[0];
    if (!m.message || m.key.fromMe) return;
    const jid = m.key.remoteJid;
    if (!jid.endsWith('@g.us')) return;
    const meta2 = await sock.groupMetadata(jid).catch(() => null);
if (!meta2 || meta2.subject !== "☆ moonkids | flood! ☆") return;
    const sender = m.key.participant || m.key.remoteJid;
    const text = m.message.conversation || m.message.extendedTextMessage?.text || '';
    if (!text) return;

    // Мут - удалять сообщения
    if (db.muted[sender] && Date.now() < db.muted[sender]) {
      try { await sock.sendMessage(jid, { delete: m.key }); } catch {}
      return;
    }
    if (db.muted[sender]) delete db.muted[sender];

    const u = getUser(sender); u.msgs++; save();
    if (!text.startsWith('!')) return;
    const args = text.trim().split(/\s+/);
    const cmd = args[0].toLowerCase();
    const mentioned = m.message.extendedTextMessage?.contextInfo?.mentionedJid?.[0] || null;
    const reply = (t) => sock.sendMessage(jid, { text: t }, { quoted: m });
    const admin = await isAdmin(sock, jid, sender);

    if (cmd === '!профиль' || cmd === '!проф') {
      const rank = u.msgs > 500 ? 'Легенда moonkids' : u.msgs > 200 ? 'Актив' : u.msgs > 50 ? 'Свой' : 'Новичок';
      const partner = db.marriages[sender] ? '💍 в браке с ' + getName(db.marriages[sender]) : '💔 нет пары';
      reply(`👤 Твой профиль\nСообщений: ${u.msgs}\nРанг: ${rank}\nВарны: ${u.warns}/3\n${partner}`);
    }
    if (cmd === '!топ') {
      const top = Object.entries(db.users).sort((a,b) => b[1].msgs - a[1].msgs).slice(0,10);
      reply('🏆 ТОП moonkids:\n' + top.map(([id, d], i) => `${i+1}. ${getName(id)} — ${d.msgs} сообщ.`).join('\n'));
    }
    if (cmd === '!брак') {
      if (!mentioned) return reply('Кого? Пример: !брак @ник');
      if (mentioned === sender) return reply('Сам с собой нельзя 😅');
      if (db.marriages[sender]) return reply('Ты уже в браке!');
      if (db.marriages[mentioned]) return reply('Этот человек уже в браке!');
      db.pending[mentioned] = sender; save();
      reply(`${getName(mentioned)}, тебе предложение от ${getName(sender)}! Напиши !да или !нет`);
    }
    if (cmd === '!да') {
      const from = db.pending[sender];
      if (!from) return reply('Тебе никто не предлагал');
      delete db.pending[sender];
      db.marriages[sender] = from; db.marriages[from] = sender; save();
      reply(`💍 ${getName(from)} + ${getName(sender)} — теперь пара! Поздравляем!`);
    }
    if (cmd === '!нет') {
      if (!db.pending[sender]) return;
      delete db.pending[sender]; save();
      reply('Отказ. Бывает 💔');
    }
    if (cmd === '!пара') {
      reply(db.marriages[sender] ? `Твоя пара: ${getName(db.marriages[sender])} 💍` : 'У тебя нет пары. Напиши !брак @ник');
    }
    if (cmd === '!пары') {
      const seen = new Set(); let list = [];
      for (let a in db.marriages) { const b = db.marriages[a]; if (!seen.has(a) && !seen.has(b)) { seen.add(a); seen.add(b); list.push(`${getName(a)} 💍 ${getName(b)}`); } }
      reply(list.length ? '💍 Пары moonkids:\n' + list.join('\n') : 'Пар пока нет');
    }
    if (cmd === '!развод') {
      if (!db.marriages[sender]) return reply('Ты не в браке');
      const p = db.marriages[sender];
      delete db.marriages[sender]; delete db.marriages[p]; save();
      reply(`💔 ${getName(sender)} и ${getName(p)} развелись...`);
    }
    if (!admin) return;
    if (cmd === '!варн') {
      if (!mentioned) return reply('Кого варнить? !варн @ник');
      const t = getUser(mentioned); t.warns++; save();
      if (t.warns >= 3) { t.warns = 0; db.muted[mentioned] = Date.now() + 3600000; save(); reply(`${getName(mentioned)} получил 3/3 варна → мут на 1 час`); }
      else reply(`${getName(mentioned)} получил варн: ${t.warns}/3`);
    }
    if (cmd === '!мут') {
      if (!mentioned) return reply('Кого мутить?');
      const min = parseInt(args[2]) || 10;
      db.muted[mentioned] = Date.now() + min * 60000; save();
      reply(`${getName(mentioned)} в муте на ${min} мин 🔇`);
    }
    if (cmd === '!размут') {
      if (!mentioned) return;
      delete db.muted[mentioned]; save();
      reply(`${getName(mentioned)} размучен`);
    }
    if (cmd === '!бан') {
      if (!mentioned) return reply('Кого банить?');
      try { await sock.groupParticipantsUpdate(jid, [mentioned], 'remove'); reply(`${getName(mentioned)} забанен`); } catch { reply('Не могу кикнуть, дай боту админку'); }
    }
    if (cmd === '!помощь' || cmd === '!меню') {
      reply('Команды moonkids:\n!профиль, !топ, !брак @, !да / !нет, !пара, !пары, !развод\nДля админов: !варн @, !мут @ 10, !размут @, !бан @');
    }
  });
}
start();
