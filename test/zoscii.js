// test/zoscii.js - the ZOSCII service end to end: two cosd.js (two machines, fred and barney, a
// store each), asked through cosctl.js's Client as a CPC would: a Diffie-Hellman exchange (the
// public values carried between the stores by this test, standing in for the machines' own
// network), a key sent under the exchanged file, a message through every scheme letter, the keys
// listed and wiped, and what must be refused.
//   node test/zoscii.js
// (c) 2026 Cyborg Unicorn Pty Ltd - MIT License
'use strict';
var cp = require('child_process'), path = require('path'), fs = require('fs'), os = require('os'), crypto = require('crypto');
var Client = require('../cosctl.js').Client;
var PI = path.join(__dirname, '..');
var intFail = 0, intRun = 0;
function check(n, ok, got) { intRun++; if (ok) { console.log('ok   ' + n); } else { intFail++; console.log('FAIL ' + n + ': ' + got); } }
function wait(ms) { return new Promise(function(r) { setTimeout(r, ms); }); }
function start(port, store) { var p = cp.spawn(process.execPath, [path.join(PI, 'cosd.js'), '--link=tcp:' + port, '--store=' + store, '--vdu=' + (port + 1000)], { stdio: ['ignore', 'pipe', 'pipe'] }); p.stderr.on('data', function(b) { process.stderr.write('[cosd] ' + b); }); return p; }
async function machine(port, name)
{
	var store = fs.mkdtempSync(path.join(os.tmpdir(), 'cosd-z-')), d = start(port, store), c = new Client({ max: 256 });
	await wait(700);
	await c.connect(port, '127.0.0.1');
	await c.hello('COS1 machine=cpc name=' + name + ' max=256 cols=80 rows=24');
	return { d: d, c: c, store: store, dir: path.join(store, name), st: await c.open('store'), z: await c.open('zoscii') };
}
async function main()
{
	var F = await machine(7351, 'fred'), B = await machine(7352, 'barney'), r, r2, k, msg, enc, s, i;
	function put(m, tag, buf) { fs.mkdirSync(path.dirname(path.join(m.dir, tag)), { recursive: true }); fs.writeFileSync(path.join(m.dir, tag), buf); }
	function get(m, tag) { return fs.readFileSync(path.join(m.dir, tag)); }

	// Diffie-Hellman: each end's public values go to the other (here: copied between the stores)
	r = await F.c.req(F.z, 'DH NEW 4 DH/MINE'); r2 = await B.c.req(B.z, 'DH NEW 4 DH/MINE');
	check('DH NEW: 4 public values each', r.text === 'OK 4' && r2.text === 'OK 4' && get(F, 'DH/MINE').length === 1024 && !get(F, 'DH/MINE').equals(get(B, 'DH/MINE')), r.text + ' ' + r2.text);
	put(F, 'DH/THEIRS', get(B, 'DH/MINE')); put(B, 'DH/THEIRS', get(F, 'DH/MINE'));
	r = await F.c.req(F.z, 'DH DONE FRED.DH DH/THEIRS'); r2 = await B.c.req(B.z, 'DH DONE BARNEY.DH DH/THEIRS');
	check('DH DONE: both ends hold the same 256 bytes', /^OK [0-9A-F]{32} [0-9A-F]{32}$/.test(r.text) && r.text === r2.text && get(F, 'KEYS/FRED.DH').length === 256 && get(F, 'KEYS/FRED.DH').equals(get(B, 'KEYS/BARNEY.DH')), r.text + ' / ' + r2.text);
	r = await F.c.req(F.z, 'DH DONE AGAIN.DH DH/THEIRS');
	check('DH DONE twice: refused (the private values are gone)', /^ERR DH NEW first/.test(r.text), r.text);
	r = await B.c.req(B.z, 'DH NEW 2 DH/MINE'); put(B, 'DH/BAD', Buffer.alloc(512, 0));
	r = await B.c.req(B.z, 'DH DONE X.DH DH/BAD');
	check('DH DONE: a public value outside the group refused', /^ERR a public value/.test(r.text), r.text);

	// a full key sent under the exchanged file: fred encodes, barney restores
	k = crypto.randomBytes(70000); put(F, 'KEYS/BIG.KEY', k);
	r = await F.c.req(F.z, 'CHAIN Ht KEYS/BIG.KEY OUT/BIG.ZSC FRED.DH');
	put(B, 'IN/BIG.ZSC', get(F, 'OUT/BIG.ZSC'));
	r2 = await B.c.req(B.z, 'RESTORE Ht IN/BIG.ZSC KEYS/BIG.KEY BARNEY.DH');
	check('a 70000-byte key through "Ht" under the DH file', /^OK \d+$/.test(r.text) && r2.text === 'OK 70000' && get(B, 'KEYS/BIG.KEY').equals(k), r.text + ' / ' + r2.text);

	// a message through every letter and some chains, fred to barney
	msg = Buffer.from('Meet at noon by the old bridge.\r\n'.repeat(12)); put(F, 'MSG.TXT', msg);
	s = ['H', 'Z', 'z', 'U', 'u', 'B', 'b', 'T', 't', 'HtT', 'HuU', 'HbB', 'HzZ', 'HtTBUZ'];
	for (i = 0; i < s.length; i++)
	{
		// the keys in the order the letters take them: a small letter the exchanged file, a capital the full key
		k = s[i].replace(/H/g, '').split('').map(function(c) { return c === c.toLowerCase() ? '.DH' : 'BIG.KEY'; });
		r = await F.c.req(F.z, 'CHAIN ' + s[i] + ' MSG.TXT MSG.ZSC ' + k.join(' ').replace(/\.DH/g, 'FRED.DH'));
		enc = get(F, 'MSG.ZSC'); put(B, 'IN.ZSC', enc);
		r2 = await B.c.req(B.z, 'RESTORE ' + s[i] + ' IN.ZSC IN.TXT ' + k.join(' ').replace(/\.DH/g, 'BARNEY.DH'));
		check('scheme "' + s[i] + '": ' + msg.length + ' -> ' + enc.length + ' -> back', /^OK/.test(r.text) && r2.text === 'OK ' + msg.length && get(B, 'IN.TXT').equals(msg) && (s[i] === 'H' || enc.indexOf('Meet') < 0), r.text + ' / ' + r2.text);
	}
	r = await F.c.req(F.z, 'CHAIN HtT MSG.TXT A.ZSC FRED.DH BIG.KEY'); r2 = await F.c.req(F.z, 'CHAIN HtT MSG.TXT B.ZSC FRED.DH BIG.KEY');
	check('the same message twice: not the same bytes', !get(F, 'A.ZSC').equals(get(F, 'B.ZSC')), '');
	enc = get(F, 'A.ZSC'); enc[enc.length >> 1] ^= 1; put(B, 'IN.ZSC', enc);
	r = await B.c.req(B.z, 'RESTORE HtT IN.ZSC IN.TXT BARNEY.DH BIG.KEY');
	check('a changed byte: refused', /^ERR/.test(r.text), r.text);
	put(B, 'KEYS/WRONG.KEY', crypto.randomBytes(70000)); put(B, 'IN.ZSC', get(F, 'A.ZSC'));
	r = await B.c.req(B.z, 'RESTORE HtT IN.ZSC IN.TXT BARNEY.DH WRONG.KEY');
	check('the wrong key: refused', /^ERR/.test(r.text), r.text);
	r = await F.c.req(F.z, 'CHAIN HxT MSG.TXT A.ZSC FRED.DH');
	check('a letter that is no step: refused', /^ERR scheme/.test(r.text), r.text);
	r = await F.c.req(F.z, 'CHAIN T MSG.TXT A.ZSC NOKEY');
	check('a key that is not there: refused', /^ERR no key NOKEY/.test(r.text), r.text);
	r = await F.c.req(F.z, 'CHAIN T ../x A.ZSC BIG.KEY');
	check('a name outside the store: refused', /^ERR bad name/.test(r.text), r.text);
	put(F, 'KEYS/THIN.KEY', Buffer.alloc(300, 65));
	r = await F.c.req(F.z, 'CHAIN Z MSG.TXT A.ZSC THIN.KEY');
	check('a key without the values the message needs: refused', /^ERR ZOSCII: the key lacks/.test(r.text), r.text);

	// the keys: listed, wiped
	r = await F.c.req(F.z, 'KEYS');
	check('KEYS: the names and sizes', /^OK 3\nBIG\.KEY 70000\nFRED\.DH 256\nTHIN\.KEY 300$/.test(r.text), JSON.stringify(r.text));
	r = await F.c.req(F.z, 'WIPE THIN.KEY'); r2 = await F.c.req(F.z, 'KEYS');
	check('WIPE: gone', r.text === 'OK' && !fs.existsSync(path.join(F.dir, 'KEYS/THIN.KEY')) && /^OK 2\n/.test(r2.text), r.text + ' ' + r2.text);
	r = await F.c.req(F.z, 'WIPE THIN.KEY');
	check('WIPE a key that is not there: refused', /^ERR no key/.test(r.text), r.text);

	// an address's swap key, a key sent under it, a file's size
	r = await F.c.req(F.z, 'PEER GET 10.0.0.2');
	check('PEER GET with no swap key noted: refused', /^ERR no swap key for 10\.0\.0\.2/.test(r.text), r.text);
	r = await F.c.req(F.z, 'PEER SET 10.0.0.2 FRED.DH'); r2 = await F.c.req(F.z, 'PEER GET 10.0.0.2');
	check('PEER SET, PEER GET: the address\'s swap key', r.text === 'OK' && r2.text === 'OK FRED.DH', r.text + ' / ' + r2.text);
	r = await F.c.req(F.z, 'PEER SET 10.0.0.3 NOKEY');
	check('PEER SET with a key that is not there: refused', /^ERR no key NOKEY/.test(r.text), r.text);
	await B.c.req(B.z, 'PEER SET 10.0.0.1 BARNEY.DH');
	r = await F.c.req(F.z, 'PEER SEAL 10.0.0.2 BIG.KEY TMP/KEY.OUT');
	put(B, 'TMP/KEY.IN', get(F, 'TMP/KEY.OUT'));
	r2 = await B.c.req(B.z, 'PEER OPEN 10.0.0.1 TMP/KEY.IN GOT.KEY');
	check('PEER SEAL at one end, PEER OPEN at the other: the key, the same', /^OK \d+$/.test(r.text) && r2.text === 'OK 70000' && get(B, 'KEYS/GOT.KEY').equals(get(F, 'KEYS/BIG.KEY')) && get(F, 'TMP/KEY.OUT').length > 70000, r.text + ' / ' + r2.text);
	r = await F.c.req(F.z, 'SIZE KEYS/BIG.KEY'); r2 = await F.c.req(F.z, 'SIZE NONE.BIN');
	check('SIZE: a file\'s length; refused for one that is not there', r.text === 'OK 70000' && /^ERR no file/.test(r2.text), r.text + ' / ' + r2.text);

	// microBRICS2 (spec version 4.0): the position header is two 1-byte addresses into the key's first 256 nibbles (low
	// nibble, then high) giving a position from 10 to 90; a key of 256 bytes up to 200K, a message of one block and of
	// many; and a decode never refuses: the wrong key gives other bytes, not an error
	(function()
	{
		var Zs = require('../svc/zoscii.js'), crypto = require('crypto'), blnOk = true, blnWrong = true, k, e, d, i, pos, small = Buffer.from('a message for the micro step'), big = crypto.randomBytes(5000);
		function nib(key, n) { return (n % 2 === 0) ? (key[n >> 1] >> 4) : (key[n >> 1] & 15); }
		[256, 3000, 65536, 200000].forEach(function(size)
		{
			for (i = 0; i < 12; i++)
			{
				k = crypto.randomBytes(size);
				[small, big].forEach(function(msg)
				{
					e = Zs.run('t', msg, [k], true); pos = nib(k, e[0]) | (nib(k, e[1]) << 4);
					if (!(pos >= 10 && pos <= 90 && e.length >= 2 + 8 + 10 + 6 + msg.length * 2 + 10 && Buffer.from(Zs.run('t', e, [k], false)).equals(msg))) { blnOk = false; }
					d = Zs.run('t', e, [crypto.randomBytes(size)], false);
					if (d === null || Buffer.from(d).equals(msg)) { blnWrong = false; }
				});
			}
		});
		check('microBRICS2 (version 4.0): a 2-address position header, keys of 256 bytes to 200K, one block and many: it restores', blnOk, '');
		check('microBRICS2: the wrong key decodes to other bytes, never an error', blnWrong, '');
	})();

	F.c.end(); B.c.end(); F.d.kill(); B.d.kill();
	await wait(200);
	fs.rmSync(F.store, { recursive: true, force: true }); fs.rmSync(B.store, { recursive: true, force: true });
	console.log(intRun + ' tests, ' + intFail + ' failed');
	process.exit(intFail ? 1 : 0);
}
main().catch(function(e) { console.log('test: ' + e.stack); process.exit(1); });
