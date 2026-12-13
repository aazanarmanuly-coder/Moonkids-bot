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
      if (t.warns >= 5) { t.warns = 0; try { await sock.groupParticipantsUpdate(jid, [mentioned], 'remove'); } catch(e){} reply(`${getName(mentioned)} получил 5/5 варнов — БАН!`); save();ц вы 
      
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
   if (cmd === '!пред') {
  if (!mentioned) return reply('Кого предить? Пример: !пред @кто-то');
  const t = getUser(mentioned); t.warns++; save();
  if (t.warns >= 5) { t.warns = 0; save(); await sock.groupParticipantsUpdate(jid, [mentioned], 'remove').catch(()=>{}); return reply(`${getName(mentioned)} получил 5/5 предов — БАН!`); }
  else reply(`${getName(mentioned)} получил пред ${t.warns}/5`);
}
if (cmd === '!шип') {
  if (!mentioned) return reply('Кого шипперить? Пример: !шип @кто-то');
  const proc = Math.floor(Math.random() * 101);
  return reply(`💘 ШИП\n${getName(sender)} + ${getName(mentioned)} = ${proc}%\n${proc > 80 ? 'Идеальная пара! 💍' : proc > 50 ? 'Неплохо ✨' : 'Дружба тоже хорошо 😅'}`);
}
if (cmd === '!рест') {
  if (!mentioned) return reply('Пример: !рест @кто-то 30');
  const min = parseInt(args[2]) || 30;
  db.muted[mentioned] = Date.now() + min * 60000; save();
  reply(`${getName(mentioned)} в ресте на ${min} мин. Причина: ${args.slice(3).join(' ') || 'отдохни'}`);
}
if (cmd === '!калл') {
  const phrase = args.slice(1).join(' ') || 'сбор!';
  const all = meta2.participants.map(p => p.id);
  return sock.sendMessage(jid, { text: `📢 КАЛЛ: ${phrase}\n${all.map(id => '@'+id.split('@')[0]).join(' ')}`, mentions: all });
}
 if (cmd === '!профиль') {
  const target = mentioned || sender;
  const t = getUser(target);
  return reply(`👤 Профиль ${getName(target)}\n⚠️ Варны: ${t.warns || 0}/5\n💰 Баланс: ${t.coins || 0} монет\n💬 Сообщений: ${t.msgs || 0}\n${t.vip ? '👑 VIP: да' : ''}`);
}
if (cmd === '!мут') {
  if (!mentioned) return reply('Кого мутить? Пример: !мут @кто-то');
  db.muted[mentioned] = Date.now() + 365*24*60*60000; save();
  return reply(`${getName(mentioned)} в муте. Чтобы снять: !размут @кто-то`);
}
if (cmd === '!размут') {
  if (!mentioned) return reply('Кого размутить? Пример: !размут @кто-то');
  delete db.muted[mentioned]; save();
  return reply(`${getName(mentioned)} размучен ✅`);
}
if (cmd === '!баланс') {
  const target = mentioned || sender;
  const t = getUser(target);
  return reply(`💰 Баланс ${getName(target)}: ${t.coins || 0} монет`);
}
if (cmd === '!ежедневка') {
  const t = getUser(sender);
  const today = new Date().toDateString();
  if (t.lastDaily === today) return reply('Ты уже забирал ежедневку сегодня! Приходи завтра ✨');
  t.lastDaily = today; t.coins = (t.coins || 0) + 100; save();
  return reply(`+100 монет! 💰 Твой баланс: ${t.coins} монет`);
}
if (cmd === '!магазин') {
  return reply(`🛒 МАГАЗИН:\n1. 👑 VIP — 500 монет | !купить 1\n2. 🎨 Цветной ник — 200 монет | !купить 2\n3. 🛡 Защита от варна — 300 монет | !купить 3\n\nБаланс: !баланс`);
}
if (cmd === '!купить') {
  const t = getUser(sender); t.coins = t.coins || 0;
  const n = args[1];
  if (n === '1' && t.coins >= 500) { t.coins -= 500; t.vip = true; save(); return reply('Ты купил 👑 VIP!'); }
  if (n === '2' && t.coins >= 200) { t.coins -= 200; t.color = true; save(); return reply('Ты купил 🎨 Цветной ник!'); }
  if (n === '3' && t.coins >= 300) { t.coins -= 300; t.shield = (t.shield || 0) + 1; save(); return reply('Ты купил 🛡 Защиту от варна!'); }
  return reply('Не хватает монет или нет такого товара. Смотри !магазин, баланс: !баланс');
}
if (cmd === '!топ') {
  const all = Object.entries(db.users || {}).map(([id, u]) => ({ id, msgs: u.msgs || 0 })).sort((a,b) => b.msgs - a.msgs).slice(0, 10);
  if (!all.length) return reply('Пока нет данных для топа');
  return reply(`🏆 ТОП ПО СООБЩЕНИЯМ:\n` + all.map((u,i) => `${i+1}. ${getName(u.id)} — ${u.msgs} сообщ.`).join('\n'));
}
    if (cmd === '!помощь' || cmd === '!меню') {if (cmd === '!помощь' || cmd === '!меню') {
      reply('Команды moonkids:\n!профиль, !топ, !брак @, !да / !нет, !пара, !пары, !развод\nДля админов: !варн @, !мут @ 10, !размут @, !бан @');
    }
  });
}
start();
require('http').createServer((req,res)=>{res.end('bot ok')}).listen(process.env.PORT || 10000);
