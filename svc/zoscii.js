// zoscii.js - ZOSCII: the Pi runs a scheme over a file, holds the keys, and does the Diffie-Hellman
// powers. It never sends anything anywhere: the files stay in the machine's own store (PI: on a
// CPC), and the machine's own network carries what it chooses to send.
//
// A scheme is a string of letters, one a step, applied left to right (RESTORE undoes right to left):
//   H rolling hash (4 bytes in front)     Z ZOSCII           z microZOSCII
//   U UNSIGNAL      u microUNSIGNAL       B BRICS            b microBRICS
//   T BRICS2        t microBRICS2
// Every letter but H takes the next key named; with fewer keys than letters the last is used again.
// A key's name with no / is in the store's KEYS/ folder; in and out are store tags as given.
//
// Requests (a line each, no data: the files are in the store):
//   CHAIN scheme in out key [key ...]     OK size                the encoded file written to out
//   RESTORE scheme in out key [key ...]   OK size                the original written to out
//   KEYS                                  OK n, a line each: name size
//   WIPE key                              OK                     overwritten, then removed
//   SIZE tag                              OK size                a file's length
//   PEER SET address key                  OK                     key noted as that address's swap key
//   PEER GET address                      OK key
//   PEER SEAL address key tag             OK size                KEYS/key encoded (microBRICS2) under
//                                                                the address's swap key, into tag
//   PEER OPEN address tag key             OK size                tag restored under it, into KEYS/key
//   DH NEW n tag                          OK n                   n private values kept here (never
//                                                                sent), their public values (256
//                                                                bytes each, big end first) in tag
//   DH DONE key tag                       OK first16hex last16hex   tag: the other end's public
//                                                                values; the n shared secrets XORed
//                                                                into KEYS/key (256 bytes)
// The group is RFC 3526's 2048-bit MODP group 14, g = 2, private values 256 bits (as jsconnect).
// The codecs are svc/lib/zoscii.js (jsconnect's; microBRICS2 is spec version 4.0: a 16-bit block offset); Z, z, U and u are added here, written
// to the specifications with the same ROM rules.
// (c) 2026 Cyborg Unicorn Pty Ltd - UNINTELLIGENCE SOFTWARE LICENSE
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');

// jsconnect's zoscii.js is a browser script: run it in a context of its own, with the Pi's
// random bytes as its window.crypto
var Z = (function()
{
	var ctx = { window: { crypto: { getRandomValues: function(a) { var b = crypto.randomBytes(a.length), i; for (i = 0; i < a.length; i++) { a[i] = b[i]; } return a; } } }, Uint8Array: Uint8Array, Math: Math, Array: Array };
	ctx.window.atob = function(s) { return Buffer.from(s, 'base64').toString('latin1'); };
	ctx.window.btoa = function(s) { return Buffer.from(s, 'latin1').toString('base64'); };
	vm.createContext(ctx);
	vm.runInContext(fs.readFileSync(path.join(__dirname, 'lib', 'zoscii.js'), 'utf8'), ctx, { filename: 'zoscii.js' });
	return ctx;
})();

var MODP14 = BigInt('0x' +
	'FFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD129024E088A67CC74020BBEA63B139B22514A08798E3404DD' +
	'EF9519B3CD3A431B302B0A6DF25F14374FE1356D6D51C245E485B576625E7EC6F44C42E9A637ED6B0BFF5CB6F406B7ED' +
	'EE386BFB5A899FA5AE9F24117C4B1FE649286651ECE45B3DC2007CB8A163BF0598DA48361C55D39A69163FA8FD24CF5F' +
	'83655D23DCA3AD961C62F356208552BB9ED529077096966D670C354E4ABC9804F1746C08CA18217C32905E462E36CE3B' +
	'E39E772C180E86039B2783A2EC07A28FB5C55DF06F4C52C9DE2BCBF6955817183995497CEA956AE515D2261898FA0510' +
	'15728E5A8AACAA68FFFFFFFFFFFFFFFF');

function modpow(b, e, m)
{
	var r = 1n;
	b = b % m;
	while (e > 0n) { if (e & 1n) { r = (r * b) % m; } e >>= 1n; b = (b * b) % m; }
	return r;
}
function big256(v) { var h = v.toString(16); while (h.length < 512) { h = '0' + h; } return Buffer.from(h, 'hex'); }

// ---- the four steps jsconnect's file has not: Z, z, U, u (arrays of bytes in and out; null: can't) ----
function zEncode(rom, a)
{
	var out = [], i, ad;
	for (i = 0; i < a.length; i++) { ad = Z.zbricsGlobalAddress(rom, a[i]); if (ad < 0) { return null; } out.push(ad & 255, ad >> 8); }
	return out;
}
function zDecode(rom, a)
{
	var out = [], i, ad, lim = Math.min(rom.size, 65536);
	if (a.length & 1) { return null; }
	for (i = 0; i < a.length; i += 2) { ad = a[i] | (a[i + 1] << 8); if (ad >= lim) { return null; } out.push(rom.data[ad]); }
	return out;
}
function mzEncode(m, a)
{
	var out = [], i, lo, hi;
	for (i = 0; i < a.length; i++)
	{
		lo = Z.zmicroGlobalAddress(m, a[i] & 15); hi = Z.zmicroGlobalAddress(m, a[i] >> 4);
		if (lo < 0 || hi < 0) { return null; }
		out.push(lo, hi);
	}
	return out;
}
function mzDecode(m, a)
{
	var out = [], i, lo, hi;
	if (a.length & 1) { return null; }
	for (i = 0; i < a.length; i += 2) { lo = Z.zmicroDeref(m, a[i]); hi = Z.zmicroDeref(m, a[i + 1]); if (lo < 0 || hi < 0) { return null; } out.push((hi << 4) | lo); }
	return out;
}
function bytes(n) { var out = [], i, b = crypto.randomBytes(n); for (i = 0; i < n; i++) { out.push(b[i]); } return out; }
// UNSIGNAL: [H1][H2][H3][H4][prefix][addresses][suffix]: H1, H2 the offset's low and high byte, H3
// and H4 the prefix's and suffix's lengths (10 to 255), each an address read at the ROM's start
function uEncode(rom, a)
{
	var eff = Z.zbricsEffectiveSize(rom.size), off = Z.zbricsFoldOffset(Z.zrngPick(65536), rom.size);
	var pre = 10 + Z.zrngPick(246), suf = 10 + Z.zrngPick(246), out = [], i, ad;
	var h = [off & 255, off >> 8, pre, suf].map(function(v) { return Z.zbricsGlobalAddress(rom, v); });
	for (i = 0; i < 4; i++) { if (h[i] < 0) { return null; } out.push(h[i] & 255, h[i] >> 8); }
	out = out.concat(bytes(pre));
	for (i = 0; i < a.length; i++) { ad = Z.zbricsWindowAddress(rom, off, eff, a[i]); if (ad < 0) { return null; } out.push(ad & 255, ad >> 8); }
	return out.concat(bytes(suf));
}
function uDecode(rom, a)
{
	var eff = Z.zbricsEffectiveSize(rom.size), h = [], i, off, pre, suf, out = [], ad, at, lim = Math.min(rom.size, 65536), end;
	if (a.length < 8) { return null; }
	for (i = 0; i < 4; i++) { h.push(a[i * 2] | (a[i * 2 + 1] << 8)); if (h[i] >= lim) { return null; } }
	off = Z.zbricsFoldOffset(rom.data[h[0]] | (rom.data[h[1]] << 8), rom.size); pre = rom.data[h[2]]; suf = rom.data[h[3]];
	end = a.length - suf;
	if (8 + pre > end || ((end - 8 - pre) & 1)) { return null; }
	for (i = 8 + pre; i < end; i += 2)
	{
		ad = a[i] | (a[i + 1] << 8); at = off + (ad % eff);
		if (at >= rom.size) { return null; }
		out.push(rom.data[at]);
	}
	return out;
}
// microUNSIGNAL: the same with 1-byte addresses of nibbles (a byte: its low nibble, then its high)
function muEncode(m, a)
{
	var x = m.length, eff = Z.zmicroEffectiveSize(x), raw = Z.zrngPick(256), off = Z.zmicroFoldOffset(raw, x);
	var pre = 10 + Z.zrngPick(6), suf = 10 + Z.zrngPick(6), out = [], i, lo, hi;
	var h = [raw & 15, raw >> 4, pre, suf].map(function(v) { return Z.zmicroGlobalAddress(m, v); });
	for (i = 0; i < 4; i++) { if (h[i] < 0) { return null; } out.push(h[i]); }
	out = out.concat(bytes(pre));
	for (i = 0; i < a.length; i++)
	{
		lo = Z.zmicroWindowAddress(m, off, eff, a[i] & 15); hi = Z.zmicroWindowAddress(m, off, eff, a[i] >> 4);
		if (lo < 0 || hi < 0) { return null; }
		out.push(lo, hi);
	}
	return out.concat(bytes(suf));
}
function muDecode(m, a)
{
	var x = m.length, eff = Z.zmicroEffectiveSize(x), v = [], i, off, pre, suf, end, out = [], lo, hi;
	if (a.length < 4) { return null; }
	for (i = 0; i < 4; i++) { v.push(Z.zmicroDeref(m, a[i])); if (v[i] < 0) { return null; } }
	off = Z.zmicroFoldOffset((v[1] << 4) | v[0], x); pre = v[2]; suf = v[3];
	end = a.length - suf;
	if (4 + pre > end || ((end - 4 - pre) & 1)) { return null; }
	for (i = 4 + pre; i < end; i += 2)
	{
		lo = Z.zmicroDerefWindow(m, off, eff, a[i]); hi = Z.zmicroDerefWindow(m, off, eff, a[i + 1]);
		if (lo < 0 || hi < 0) { return null; }
		out.push((hi << 4) | lo);
	}
	return out;
}

var STEP =
{
	Z: { name: 'ZOSCII', enc: function(k, a) { return zEncode(Z.zromLoad(k), a); }, dec: function(k, a) { return zDecode(Z.zromLoad(k), a); } },
	z: { name: 'microZOSCII', enc: function(k, a) { return mzEncode(Z.zmicroRomLoad(k, 512), a); }, dec: function(k, a) { return mzDecode(Z.zmicroRomLoad(k, 512), a); } },
	U: { name: 'UNSIGNAL', enc: function(k, a) { return uEncode(Z.zromLoad(k), a); }, dec: function(k, a) { return uDecode(Z.zromLoad(k), a); } },
	u: { name: 'microUNSIGNAL', enc: function(k, a) { return muEncode(Z.zmicroRomLoad(k, 512), a); }, dec: function(k, a) { return muDecode(Z.zmicroRomLoad(k, 512), a); } },
	B: { name: 'BRICS', enc: function(k, a) { return Z.zbricsEncode(Z.zromLoad(k), a); }, dec: function(k, a) { return Z.zbricsDecode(Z.zromLoad(k), a); } },
	b: { name: 'microBRICS', enc: function(k, a) { return Z.zmbricsEncode(Z.zmicroRomLoad(k, 512), a); }, dec: function(k, a) { return Z.zmbricsDecode(Z.zmicroRomLoad(k, 512), a); } },
	T: { name: 'BRICS2', enc: function(k, a) { return Z.zbrics2Encode({ file: k, base: k }, a, 10, 90); }, dec: function(k, a) { return Z.zbrics2Decode({ file: k, base: k }, a); } },
	t: { name: 'microBRICS2', enc: function(k, a) { return Z.zmbrics2Encode({ file: k, base: k }, a, 10, 90); }, dec: function(k, a) { return Z.zmbrics2Decode({ file: k, base: k }, a); } }
};

// a scheme over bytes: arrKeys the keys' bytes in the order the letters take them
function run(strScheme, arrData, arrKeys, blnEncode)
{
	var arrSteps = [], k = 0, i, c, a = Array.prototype.slice.call(arrData), r;
	if (!/^[HZzUuBbTt]+$/.test(strScheme)) { throw new Error('scheme: letters H Z z U u B b T t'); }
	for (i = 0; i < strScheme.length; i++)
	{
		c = strScheme[i];
		if (c === 'H') { arrSteps.push({ c: c }); continue; }
		if (arrKeys.length === 0) { throw new Error('no key for ' + c); }
		arrSteps.push({ c: c, key: arrKeys[Math.min(k, arrKeys.length - 1)] }); k++;
	}
	if (!blnEncode) { arrSteps.reverse(); }
	for (i = 0; i < arrSteps.length; i++)
	{
		c = arrSteps[i].c;
		if (c === 'H')
		{
			if (blnEncode) { if (a.length === 0) { throw new Error('nothing to hash'); } a = Array.prototype.slice.call(Z.zhashBytes(a)).concat(a); }
			else
			{
				if (a.length < 5 || !Z.zhashVerify(a.slice(4), a.slice(0, 4))) { throw new Error('rolling hash does not match'); }
				a = a.slice(4);
			}
			continue;
		}
		r = blnEncode ? STEP[c].enc(arrSteps[i].key, a) : STEP[c].dec(arrSteps[i].key, a);
		if (r === null || r === undefined) { throw new Error(blnEncode ? STEP[c].name + ': the key lacks a value the data needs' : 'not ' + STEP[c].name + ' under that key'); }
		a = Array.prototype.slice.call(r);
	}
	return Buffer.from(a);
}

module.exports = function(service, cfg)
{
	function tag(ch, strTag)
	{
		if (!/^[A-Za-z0-9_.\/-]{1,64}$/.test(strTag) || /(^|\/)\.\.?(\/|$)/.test(strTag)) { throw new Error('bad name ' + strTag); }
		return path.join(cfg.STORE, ch.s.machine, strTag);
	}
	function key(ch, strName) { return tag(ch, strName.indexOf('/') < 0 ? 'KEYS/' + strName : strName); }
	function read(strFile, strWhat) { if (!fs.existsSync(strFile) || !fs.statSync(strFile).isFile()) { throw new Error('no ' + strWhat); } return fs.readFileSync(strFile); }
	function write(strFile, buf) { fs.mkdirSync(path.dirname(strFile), { recursive: true }); fs.writeFileSync(strFile, buf); }
	service('zoscii', 'ZOSCII: a scheme over a file, the keys, Diffie-Hellman (CHAIN / RESTORE / KEYS / WIPE / SIZE / DH / PEER)', function(ch)
	{
		// the DH private values: never sent. They belong to the machine's link, not to this channel, so
		// they are still there when the channel has been closed and opened again between DH NEW and DH DONE
		// (BASIC5 with the Pi carrying the swap opens the net service in between); gone at DH DONE, when
		// the link closes, and when cosd stops
		return {
			req: function(c2, id, text)
			{
				var arrPrivate = ch.s.zosciiDh || [];
				var w = text.trim().split(/\s+/), c = (w[0] || '').toUpperCase(), buf, arrKeys, strDir, arrN, f, n, i, arrPub, v, secret, bufPeer;
				try
				{
					if (c === 'CHAIN' || c === 'RESTORE')
					{
						if (w.length < 4) { throw new Error(c + ' scheme in out key ...'); }
						arrKeys = w.slice(4).map(function(k) { return read(key(ch, k), 'key ' + k); });
						buf = run(w[1], read(tag(ch, w[2]), 'file ' + w[2]), arrKeys, c === 'CHAIN');
						write(tag(ch, w[3]), buf);
						ch.s.rsp(ch.n, id, 'OK ' + buf.length);
					}
					else if (c === 'KEYS')
					{
						strDir = tag(ch, 'KEYS');
						arrN = fs.existsSync(strDir) ? fs.readdirSync(strDir).sort().filter(function(x) { return fs.statSync(path.join(strDir, x)).isFile(); }) : [];
						ch.s.rsp(ch.n, id, 'OK ' + arrN.length + arrN.map(function(x) { return '\n' + x + ' ' + fs.statSync(path.join(strDir, x)).size; }).join(''));
					}
					else if (c === 'SIZE')
					{
						if (w.length < 2) { throw new Error('SIZE tag'); }
						ch.s.rsp(ch.n, id, 'OK ' + read(tag(ch, w[1]), 'file ' + w[1]).length);
					}
					else if (c === 'WIPE')
					{
						if (w.length < 2) { throw new Error('WIPE key'); }
						f = key(ch, w[1]); n = read(f, 'key ' + w[1]).length;
						fs.writeFileSync(f, crypto.randomBytes(n)); fs.writeFileSync(f, Buffer.alloc(n)); fs.unlinkSync(f);
						ch.s.rsp(ch.n, id, 'OK');
					}
					else if (c === 'DH' && (w[1] || '').toUpperCase() === 'NEW')
					{
						n = parseInt(w[2], 10);
						if (!(n >= 1 && n <= 8) || !w[3]) { throw new Error('DH NEW n tag (n 1 to 8)'); }
						arrPrivate = ch.s.zosciiDh = []; arrPub = [];
						for (i = 0; i < n; i++) { v = BigInt('0x' + crypto.randomBytes(32).toString('hex')) | 1n; arrPrivate.push(v); arrPub.push(big256(modpow(2n, v, MODP14))); }
						write(tag(ch, w[3]), Buffer.concat(arrPub));
						ch.s.rsp(ch.n, id, 'OK ' + n);
					}
					else if (c === 'DH' && (w[1] || '').toUpperCase() === 'DONE')
					{
						if (!w[2] || !w[3]) { throw new Error('DH DONE key tag'); }
						if (arrPrivate.length === 0) { throw new Error('DH NEW first'); }
						bufPeer = read(tag(ch, w[3]), 'file ' + w[3]);
						if (bufPeer.length !== arrPrivate.length * 256) { throw new Error('the other end sent ' + (bufPeer.length / 256) + ' values, not ' + arrPrivate.length); }
						secret = Buffer.alloc(256);
						for (i = 0; i < arrPrivate.length; i++)
						{
							v = BigInt('0x' + bufPeer.slice(i * 256, i * 256 + 256).toString('hex'));
							if (v <= 1n || v >= MODP14 - 1n) { throw new Error('a public value is not in the group'); }
							buf = big256(modpow(v, arrPrivate[i], MODP14));
							for (n = 0; n < 256; n++) { secret[n] ^= buf[n]; }
						}
						arrPrivate = ch.s.zosciiDh = [];
						write(key(ch, w[2]), secret);
						ch.s.rsp(ch.n, id, 'OK ' + secret.slice(0, 16).toString('hex').toUpperCase() + ' ' + secret.slice(240).toString('hex').toUpperCase());
					}
					else if (c === 'PEER')
					{
						// an address's swap key: the key the last DH with that address made (noted in PEERS/address)
						c = (w[1] || '').toUpperCase();
						if (!w[2] || !/^[A-Za-z0-9_.:-]{1,64}$/.test(w[2])) { throw new Error('bad address ' + (w[2] || '')); }
						f = tag(ch, 'PEERS/' + w[2].replace(/:/g, '_'));
						if (c === 'SET')
						{
							if (!w[3]) { throw new Error('PEER SET address key'); }
							read(key(ch, w[3]), 'key ' + w[3]);
							write(f, Buffer.from(w[3]));
							ch.s.rsp(ch.n, id, 'OK');
						}
						else
						{
							if (!fs.existsSync(f)) { throw new Error('no swap key for ' + w[2]); }
							v = fs.readFileSync(f).toString();
							if (c === 'GET') { ch.s.rsp(ch.n, id, 'OK ' + v); }
							else if (c === 'SEAL' || c === 'OPEN')
							{
								// SEAL address key tag: KEYS/key encoded (microBRICS2) under the swap key, into tag
								// OPEN address tag key: tag restored under the swap key, into KEYS/key
								if (!w[3] || !w[4]) { throw new Error('PEER ' + c + (c === 'SEAL' ? ' address key tag' : ' address tag key')); }
								arrKeys = [read(key(ch, v), 'key ' + v)];
								if (c === 'SEAL') { buf = run('t', read(key(ch, w[3]), 'key ' + w[3]), arrKeys, true); write(tag(ch, w[4]), buf); }
								else { buf = run('t', read(tag(ch, w[3]), 'file ' + w[3]), arrKeys, false); write(key(ch, w[4]), buf); }
								ch.s.rsp(ch.n, id, 'OK ' + buf.length);
							}
							else { throw new Error('PEER SET / GET / SEAL / OPEN'); }
						}
					}
					else { ch.s.rsp(ch.n, id, 'ERR unknown ' + c); }
				}
				catch (e) { ch.s.rsp(ch.n, id, 'ERR ' + e.message); }
			}
		};
	});
};
module.exports.run = run;
