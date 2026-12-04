// store.js - STORE: tagged data kept on the Pi between boots - a CPC's (or a Next's) own small
// file system there. A tag: up to 64 characters of A-Z a-z 0-9 _ - . / (a / a folder); each machine
// (its HELLO name=) has its own. Requests (a REQ's text, a 0, then its data):
//   PUT tag + data       kept (replacing): OK size          APPEND tag + data   added on: OK size
//   GET tag [from [n]]   OK size, the data (parts: RSP + MORE; in the CPLink2's ROM when big)
//   DEL tag              OK                                  SIZE tag            OK size date
//   LIST [prefix]        OK n, a line each: tag size yyyy-mm-dd hh:mm
//   LIST folder/ fmt=cpc OK n, then n 16-byte records, one folder deep (a CAT): 11 characters the	// <--- NEW
//                        name (8 + 3, upper case, space filled, no dot), 4 bytes the size (low byte	// <--- NEW
//                        first), a flag byte (#10: a folder). "/" alone: the root. Parts hold whole	// <--- NEW
//                        records (cyborgpi's ROM and NTC's PISHELL read it)				// <--- NEW
// (c) 2026 Cyborg Unicorn Pty Ltd - MIT License
'use strict';
var fs = require('fs'), path = require('path'), P = require('../proto.js');	// <--- CHANGED (P: the fmt=cpc listing sends its own parts)

module.exports = function(service, cfg)
{
	function file(ch, strTag)
	{
		if (!/^[A-Za-z0-9_.\/-]{1,64}$/.test(strTag) || /(^|\/)\.\.?(\/|$)/.test(strTag)) { throw new Error('bad tag ' + strTag); }
		var strDir = path.join(cfg.STORE, ch.s.machine);
		return path.join(strDir, strTag);
	}
	function when(d) { function p(n) { return (n < 10 ? '0' : '') + n; } return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); }
	function walk(strDir, strPre, arrOut)
	{
		if (!fs.existsSync(strDir)) { return arrOut; }
		fs.readdirSync(strDir).sort().forEach(function(n)
		{
			var p = path.join(strDir, n), st = fs.statSync(p);
			if (st.isDirectory()) { walk(p, strPre + n + '/', arrOut); } else { arrOut.push(strPre + n + ' ' + st.size + ' ' + when(st.mtime)); }
		});
		return arrOut;
	}
	// a name as a CPC shows it: 8 + 3, upper case, space filled, no dot (a longer name is cut)	// <--- NEW (to the end of cpcList)
	function name83(strName_a)
	{
		var intDot = strName_a.lastIndexOf('.'), strBase = intDot > 0 ? strName_a.slice(0, intDot) : strName_a, strExt = intDot > 0 ? strName_a.slice(intDot + 1) : '';
		return (strBase.toUpperCase() + '        ').slice(0, 8) + (strExt.toUpperCase() + '   ').slice(0, 3);
	}
	// LIST folder/ fmt=cpc: the folder's own entries (not what is under its folders) as 16-byte
	// records, the folders after the files; sent in parts that hold whole records, each part the
	// answer's text and a 0 first (always the 0, with no records too: the ROM reads to it)
	function cpcList(ch, id, strFolder_a)
	{
		var strF = String(strFolder_a || '').replace(/^\/+|\/+$/g, ''), strDir, arrFiles = [], arrDirs = [], arrRec = [], bufT, intRoom, i;
		if (strF !== '' && (!/^[A-Za-z0-9_.\/-]{1,64}$/.test(strF) || /(^|\/)\.\.?(\/|$)/.test(strF))) { throw new Error('bad tag ' + strF); }
		strDir = path.join(cfg.STORE, ch.s.machine, strF);
		if (fs.existsSync(strDir) && fs.statSync(strDir).isDirectory())
		{
			fs.readdirSync(strDir).sort().forEach(function(n)
			{
				var st = fs.statSync(path.join(strDir, n)), buf = Buffer.alloc(16);
				buf.write(name83(n), 0, 11, 'latin1');
				buf.writeUInt32LE(st.isDirectory() ? 0 : Math.min(st.size, 0xFFFFFFFF), 11);
				buf[15] = st.isDirectory() ? 0x10 : 0;
				(st.isDirectory() ? arrDirs : arrFiles).push(buf);
			});
		}
		arrRec = arrFiles.concat(arrDirs);
		bufT = Buffer.from('OK ' + arrRec.length + '\0', 'latin1');
		intRoom = Math.max(1, Math.floor((ch.s.max - bufT.length) / 16));		// records a part
		if (arrRec.length === 0) { ch.s.send(ch.n, P.T.RSP, id, bufT); return; }
		for (i = 0; i < arrRec.length; i += intRoom)
		{
			ch.s.send(ch.n, P.T.RSP | (i + intRoom < arrRec.length ? P.T.MORE : 0), id, Buffer.concat([bufT].concat(arrRec.slice(i, i + intRoom))));
		}
	}
	service('store', 'tagged data kept on the Pi between boots (PUT / GET / DEL / LIST)', function(ch)
	{
		return {
			req: function(ch, id, text, body)
			{
				var w = text.trim().split(/\s+/), c = (w[0] || '').toUpperCase(), f, buf, st;
				if (c === 'PUT' || c === 'APPEND')
				{
					f = file(ch, w[1] || '');
					fs.mkdirSync(path.dirname(f), { recursive: true });
					if (c === 'PUT') { fs.writeFileSync(f, body || Buffer.alloc(0)); } else { fs.appendFileSync(f, body || Buffer.alloc(0)); }
					ch.s.rsp(ch.n, id, 'OK ' + fs.statSync(f).size);
				}
				else if (c === 'GET')
				{
					f = file(ch, w[1] || '');
					if (!fs.existsSync(f)) { ch.s.rsp(ch.n, id, 'ERR notag ' + w[1]); return; }
					buf = fs.readFileSync(f);
					var intFrom = parseInt(w[2] || '0', 10), intN = w[3] ? parseInt(w[3], 10) : buf.length;
					buf = buf.slice(intFrom, intFrom + intN);
					ch.s.rsp(ch.n, id, 'OK ' + buf.length, buf);
				}
				else if (c === 'DEL')
				{
					f = file(ch, w[1] || '');
					if (!fs.existsSync(f)) { ch.s.rsp(ch.n, id, 'ERR notag ' + w[1]); return; }
					fs.unlinkSync(f);
					ch.s.rsp(ch.n, id, 'OK');
				}
				else if (c === 'SIZE')
				{
					f = file(ch, w[1] || '');
					if (!fs.existsSync(f)) { ch.s.rsp(ch.n, id, 'ERR notag ' + w[1]); return; }
					st = fs.statSync(f);
					ch.s.rsp(ch.n, id, 'OK ' + st.size + ' ' + when(st.mtime));
				}
				else if (c === 'LIST' && w.indexOf('fmt=cpc') > 0) { cpcList(ch, id, w[1] === 'fmt=cpc' ? '' : w[1]); }	// <--- NEW
				else if (c === 'LIST')
				{
					var arr = walk(path.join(cfg.STORE, ch.s.machine), '', []);
					if (w[1]) { arr = arr.filter(function(l) { return l.indexOf(w[1]) === 0; }); }
					ch.s.rsp(ch.n, id, 'OK ' + arr.length, Buffer.from(arr.join('\r\n'), 'latin1'));
				}
				else { ch.s.rsp(ch.n, id, 'ERR unknown ' + c); }
			}
		};
	});
};
