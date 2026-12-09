// net.js - NET: files carried over the Pi's network for a machine that has none of its own. A
// file in the machine's store is sent to another machine, or one is received into the store; a
// ZOSCII MQ queue is published to or fetched from. The Pi does the whole transfer; the machine
// starts it, asks how it is going, and can stop it.
//
// OFF unless cosd is started with --net (README.md, "The network": a security risk). Without it
// every request is answered  ERR The Pi's network is off  and nothing is opened.
// --net=a.b.c.d names the Pi's own address: calls are made from it and a receive listens on it
// (a Pi with more than one address; the tests' two Pis on one computer). Plain --net: any.
//
// What goes over the wire is what BASIC5's DATA READ / DATA WRITE and KEY SWAP / KEY WRITE / KEY
// READ send through an M4 board (BASIC5's docs/ZOSCII.md), byte for byte, so a machine on a Pi and
// a machine on an M4 talk to each other:
//   straight to the other machine (TCP, port 6128 unless the address names one): the sender calls,
//     the receiver waits and takes a call only from the address it named. Chunks - a length byte
//     (1 to 248) and that many bytes - then a 0 and the count of all the bytes (3, low first). The
//     first byte is the kind: D data, K a key, S a swap's public values. A file received is
//     answered with a one-byte message 'A'.
//   a queue (ZOSCII MQ, HTTP/1.0 to a.b.c.d[:port][/path]): POST multipart/form-data
//     action=publish, q, r=0007, msg; POST form-urlencoded action=fetch&q=...&after=pointer.
//
// Requests (a line each, no data: the files are tags in the machine's store). One job at a time
// for a machine; the job belongs to the machine, not to the channel (a channel may close and
// another open while it runs):
//   SEND kind address tag           the file called to the address and sent; done when the other
//                                   end has said it has all of it
//   RECV kind address tag           waits for the address to call; what it sends into tag
//   SWAP address mine peer          both ends give this: each waits 2 to 4.5 seconds for the
//                                   other's call, then calls, turn about, until they meet; mine
//                                   sent, the other's into peer (kind S both ways)
//   PUT address queue tag           the file published to the queue
//   GET address queue tag [after]   the next message after the pointer into tag
//   Each answers OK (the job has started) or ERR why (ERR busy: one is running; ERR tag not
//   found). A queue's name goes to its server as it is given: the server says if it won't do.
//   STATE                           OK busy | OK done [the new pointer, after a GET] | ERR why
//   STOP                            OK (the job dropped, its sockets closed)
// A job that is waiting (for a call, or to get through) and is not asked its STATE for 15 seconds
// is dropped: the machine has gone.
// The errors' words are BASIC5's own: Network failed, Connection lost, Not what was expected, Bad
// address, The queue refused it, Nothing new in the queue.
// Addresses are numbers (a.b.c.d): no name is looked up.
// (c) 2026 Cyborg Unicorn Pty Ltd - MIT License
'use strict';
var net = require('net'), fs = require('fs'), path = require('path');

module.exports = function(service, cfg)
{
	var PORT = 6128, BOUNDARY = '----ZosciiB5cpc6128x';
	var MINE = (typeof cfg.NET === 'string' && cfg.NET) ? cfg.NET : '';		// --net=ADDR: the Pi's own address to call from and listen on (none: any)
	var objJobs = {};			// a machine's job: by its name

	function file(ch_a, strTag_a)
	{
		var t = String(strTag_a || '').replace(/^PI:/i, '');
		if (!/^[A-Za-z0-9_.\/-]{1,64}$/.test(t) || t.indexOf('..') >= 0 || t.charAt(0) === '/') { return null; }
		return path.join(cfg.STORE, ch_a.s.machine, t);
	}
	// "a.b.c.d[:port][/path]": { host, port, path } or null
	function address(str_a, intPort_a)
	{
		var m = String(str_a || '').match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?::(\d{1,5}))?(\/\S*)?$/), i = 0;
		if (!m) { return null; }
		for (i = 1; i <= 4; i++) { if (+m[i] > 255) { return null; } }
		if (m[5] !== undefined && (+m[5] < 1 || +m[5] > 65535)) { return null; }
		return { host: [+m[1], +m[2], +m[3], +m[4]].join('.'), port: m[5] !== undefined ? +m[5] : intPort_a, path: m[6] || '/' };
	}
	// what is sent: the chunks of a message (its first byte the kind), the end and the count
	function chunks(buf_a)
	{
		var arr = [], i = 0, n = 0;
		for (i = 0; i < buf_a.length; i += 248) { n = Math.min(248, buf_a.length - i); arr.push(Buffer.from([n]), buf_a.slice(i, i + n)); }
		arr.push(Buffer.from([0, buf_a.length & 255, (buf_a.length >> 8) & 255, (buf_a.length >> 16) & 255]));
		return Buffer.concat(arr);
	}
	// a reader of chunks: feed(buffer) -> null (more wanted), or { msg, rest } once a whole message is in, or { bad: true }
	function Reader() { this.buf = Buffer.alloc(0); }
	Reader.prototype.feed = function(b_a)
	{
		var b = this.buf = Buffer.concat([this.buf, b_a]), p = 0, arr = [], n = 0, intTot = 0;
		for (;;)
		{
			if (p >= b.length) { return null; }
			n = b[p];
			if (n === 0)
			{
				if (p + 4 > b.length) { return null; }
				if ((b[p + 1] | (b[p + 2] << 8) | (b[p + 3] << 16)) !== intTot) { return { bad: true }; }
				this.buf = Buffer.alloc(0);
				return { msg: Buffer.concat(arr), rest: b.slice(p + 4) };
			}
			if (p + 1 + n > b.length) { return null; }
			arr.push(b.slice(p + 1, p + 1 + n)); intTot += n; p += 1 + n;
		}
	};

	function Job(strKey_a) { this.key = strKey_a; this.state = 'busy'; this.text = ''; this.socks = []; this.srv = null; this.tmrs = []; this.asked = Date.now(); this.waiting = true; }
	Job.prototype.later = function(fn_a, ms_a) { var j = this, t = setTimeout(function() { if (j.state === 'busy') { fn_a(); } }, ms_a); j.tmrs.push(t); return t; };
	Job.prototype.shut = function()
	{
		this.tmrs.forEach(function(t_a) { clearTimeout(t_a); }); this.tmrs = [];
		this.socks.forEach(function(s_a) { try { s_a.destroy(); } catch (e) { /* gone */ } }); this.socks = [];
		if (this.srv) { try { this.srv.close(); } catch (e2) { /* closed */ } this.srv = null; }
		if (this.watch) { clearInterval(this.watch); this.watch = null; }
	};
	Job.prototype.done = function(strText_a) { if (this.state !== 'busy') { return; } this.state = 'done'; this.text = strText_a || ''; this.shut(); };
	Job.prototype.fail = function(strWhy_a) { if (this.state !== 'busy') { return; } this.state = 'err'; this.text = strWhy_a; this.shut(); };
	// one call: fnOk(socket) when it is through, fnNo() when it is not
	Job.prototype.call = function(objA_a, fnOk_a, fnNo_a)
	{
		var j = this, blnEnd = false, s = net.connect(MINE ? { port: objA_a.port, host: objA_a.host, localAddress: MINE } : { port: objA_a.port, host: objA_a.host });
		j.socks.push(s);
		function no() { if (blnEnd) { return; } blnEnd = true; try { s.destroy(); } catch (e) { /* gone */ } j.socks = j.socks.filter(function(x_a) { return x_a !== s; }); if (j.state === 'busy') { fnNo_a(); } }
		s.once('connect', function() { if (blnEnd) { return; } blnEnd = true; s.removeListener('error', no); if (j.state === 'busy') { fnOk_a(s); } else { s.destroy(); } });
		s.once('error', no);
		s.setTimeout(4000, function() { no(); });
	};
	// calls until it is through, twice a second
	Job.prototype.dial = function(objA_a, fnOk_a)
	{
		var j = this;
		j.call(objA_a, function(s_a) { s_a.setTimeout(0); fnOk_a(s_a); }, function() { j.later(function() { j.dial(objA_a, fnOk_a); }, 500); });
	};
	// waits for a call from that address (any other caller is hung up on): fnOk(socket); after ms_a (0: no limit) fnNo()
	Job.prototype.answer = function(objA_a, ms_a, fnOk_a, fnNo_a)
	{
		var j = this, blnEnd = false, tmr = null;
		var srv = net.createServer(function(s_a)
		{
			var strFrom = String(s_a.remoteAddress || '').replace(/^::ffff:/, '');
			if (blnEnd || strFrom !== objA_a.host) { s_a.destroy(); return; }
			blnEnd = true; if (tmr) { clearTimeout(tmr); }
			j.socks.push(s_a);
			srv.close(); j.srv = null;
			fnOk_a(s_a);
		});
		j.srv = srv;
		srv.on('error', function() { if (!blnEnd) { blnEnd = true; j.fail('Network failed'); } });
		srv.listen(objA_a.port, MINE || '0.0.0.0');		// (only here, and only with --net: the other machine has to reach it)
		if (ms_a) { tmr = j.later(function() { if (blnEnd) { return; } blnEnd = true; try { srv.close(); } catch (e) { /* closed */ } j.srv = null; fnNo_a(); }, ms_a); }
	};
	// a socket's messages: fnMsg(buffer) for each whole one; the other end gone or a bad count: Connection lost
	Job.prototype.reads = function(s_a, fnMsg_a)
	{
		var j = this, r = new Reader();
		function take(b_a) { var o = r.feed(b_a); if (!o) { return; } if (o.bad) { j.fail('Connection lost'); return; } fnMsg_a(o.msg); if (o.rest.length && j.state === 'busy') { take(o.rest); } }
		s_a.on('data', take);
		s_a.on('error', function() { j.fail('Connection lost'); });
		s_a.on('close', function() { if (!s_a.b5done) { j.fail('Connection lost'); } });
	};

	function sendFile(j_a, objA_a, strKind_a, strFile_a)
	{
		var buf = Buffer.concat([Buffer.from(strKind_a, 'latin1'), fs.readFileSync(strFile_a)]);
		j_a.dial(objA_a, function(s_a)
		{
			j_a.waiting = false;
			j_a.reads(s_a, function(m_a) { if (m_a.length === 1 && m_a[0] === 0x41) { s_a.b5done = true; j_a.done(); } else { j_a.fail('Connection lost'); } });
			s_a.write(chunks(buf));
		});
	}
	function recvFile(j_a, objA_a, strKind_a, strFile_a)
	{
		j_a.answer(objA_a, 0, function(s_a)
		{
			j_a.waiting = false;
			j_a.reads(s_a, function(m_a)
			{
				if (!m_a.length || String.fromCharCode(m_a[0]) !== strKind_a) { j_a.fail('Not what was expected'); return; }
				try { fs.mkdirSync(path.dirname(strFile_a), { recursive: true }); fs.writeFileSync(strFile_a, m_a.slice(1)); }
				catch (e) { j_a.fail('Network failed'); return; }
				s_a.b5done = true;
				s_a.write(chunks(Buffer.from('A')), function()
				{
					// the other end closes first (2 seconds are given for it), then ours
					var t = setTimeout(function() { j_a.done(); }, 2000);
					s_a.on('close', function() { clearTimeout(t); j_a.done(); });
				});
			});
		}, null);
	}
	function swap(j_a, objA_a, strMine_a, strPeer_a)
	{
		var buf = Buffer.concat([Buffer.from('S'), fs.readFileSync(strMine_a)]);
		function linked(s_a)
		{
			j_a.waiting = false;
			s_a.setTimeout(0);
			j_a.reads(s_a, function(m_a)
			{
				if (!m_a.length || m_a[0] !== 0x53) { j_a.fail('Not what was expected'); return; }
				try { fs.mkdirSync(path.dirname(strPeer_a), { recursive: true }); fs.writeFileSync(strPeer_a, m_a.slice(1)); }
				catch (e) { j_a.fail('Network failed'); return; }
				s_a.b5done = true;
				setTimeout(function() { j_a.done(); }, 200);
			});
			s_a.write(chunks(buf));
		}
		(function turn()
		{
			j_a.answer(objA_a, 2000 + Math.floor(Math.random() * 2500), linked, function()
			{
				j_a.call(objA_a, linked, function() { turn(); });
			});
		})();
	}
	// one HTTP/1.0 POST as BASIC5 writes it: fnGot(the status line, the headers' text, the body)
	function post(j_a, objA_a, bufHead_a, bufBody_a, fnGot_a)
	{
		j_a.call(objA_a, function(s_a)
		{
			var arr = [];
			j_a.waiting = false;
			s_a.setTimeout(0);
			s_a.b5done = true;
			s_a.on('data', function(b_a) { arr.push(b_a); });
			s_a.on('error', function() { j_a.fail('Connection lost'); });
			s_a.on('close', function()
			{
				var b = Buffer.concat(arr), k = b.indexOf('\r\n\r\n'), strH = '';
				if (j_a.state !== 'busy') { return; }
				if (k < 0) { j_a.fail('Connection lost'); return; }
				strH = b.slice(0, k).toString('latin1');
				if (!/^HTTP\/1\.\d 2/.test(strH)) { j_a.fail('The queue refused it'); return; }
				fnGot_a(strH, b.slice(k + 4));
			});
			s_a.write(Buffer.concat([bufHead_a, bufBody_a]));
		}, function() { j_a.fail('Network failed'); });
	}
	function head(objA_a, strRaw_a, strType_a, intLen_a)
	{
		var strHost = String(strRaw_a).split('/')[0];
		return Buffer.from('POST ' + objA_a.path + ' HTTP/1.0\r\nHost: ' + strHost + '\r\nContent-Type: ' + strType_a + '\r\nContent-Length: ' + intLen_a + '\r\n\r\n', 'latin1');
	}
	function mqPut(j_a, objA_a, strRaw_a, strQ_a, strFile_a)
	{
		function part(strName_a, strExtra_a) { return '--' + BOUNDARY + '\r\nContent-Disposition: form-data; name="' + strName_a + '"' + (strExtra_a || '') + '\r\n\r\n'; }
		var body = Buffer.concat([
			Buffer.from(part('action') + 'publish\r\n' + part('q') + strQ_a + '\r\n' + part('r') + '0007\r\n' + part('msg', '; filename="msg.bin"\r\nContent-Type: application/octet-stream'), 'latin1'),
			fs.readFileSync(strFile_a),
			Buffer.from('\r\n--' + BOUNDARY + '--\r\n', 'latin1')]);
		post(j_a, objA_a, head(objA_a, strRaw_a, 'multipart/form-data; boundary=' + BOUNDARY, body.length), body, function(strH_a, bufB_a)
		{
			var m = bufB_a.toString('latin1').match(/"error"\s*:\s*"([^"]*)"/);
			if (!m) { j_a.fail('The queue refused it'); }
			else if (m[1]) { j_a.fail(m[1].slice(0, 39)); }
			else { j_a.done(); }
		});
	}
	function mqGet(j_a, objA_a, strRaw_a, strQ_a, strFile_a, strAfter_a)
	{
		var body = Buffer.from('action=fetch&q=' + strQ_a + '&after=' + (strAfter_a || ''), 'latin1');
		post(j_a, objA_a, head(objA_a, strRaw_a, 'application/x-www-form-urlencoded', body.length), body, function(strH_a, bufB_a)
		{
			var m = strH_a.match(/^content-disposition:.*filename="([^"]*)"/im);
			if (!m || !m[1]) { j_a.fail('Nothing new in the queue'); return; }
			try { fs.mkdirSync(path.dirname(strFile_a), { recursive: true }); fs.writeFileSync(strFile_a, bufB_a); }
			catch (e) { j_a.fail('Network failed'); return; }
			j_a.done(m[1]);
		});
	}

	service('net', 'files carried over the Pi\'s network: to another machine, or a ZOSCII MQ queue (SEND, RECV, SWAP, PUT, GET; STATE, STOP) - off unless cosd --net', function(ch)
	{
		return {
			req: function(ch_a, intId_a, strText_a)
			{
				var w = strText_a.trim().split(/\s+/), c = (w[0] || '').toUpperCase(), strR = 'OK', strKey = ch_a.s.machine, j = objJobs[strKey], a = null, f = null, f2 = null;
				function rsp(str_a) { ch_a.s.rsp(ch_a.n, intId_a, str_a); }
				if (!cfg.NET) { rsp('ERR The Pi\'s network is off'); return; }
				if (c === 'STATE')
				{
					if (!j) { rsp('OK done'); return; }
					j.asked = Date.now();
					rsp(j.state === 'busy' ? 'OK busy' : j.state === 'done' ? ('OK done' + (j.text ? ' ' + j.text : '')) : ('ERR ' + j.text));
					return;
				}
				if (c === 'STOP') { if (j) { j.state = 'done'; j.text = ''; j.shut(); delete objJobs[strKey]; } rsp('OK'); return; }
				if (['SEND', 'RECV', 'SWAP', 'PUT', 'GET'].indexOf(c) < 0) { rsp('ERR unknown ' + c); return; }
				if (j && j.state === 'busy') { rsp('ERR busy'); return; }
				try
				{
					if (c === 'SEND' || c === 'RECV')
					{
						a = address(w[2], PORT); f = file(ch_a, w[3]);
						if (!/^[DKS]$/.test(w[1] || '') || !a || !f || w.length !== 4) { rsp('ERR Bad address'); return; }
						if (c === 'SEND' && !fs.existsSync(f)) { rsp('ERR ' + w[3] + ' not found'); return; }
					}
					else if (c === 'SWAP')
					{
						a = address(w[1], PORT); f = file(ch_a, w[2]); f2 = file(ch_a, w[3]);
						if (!a || !f || !f2 || w.length !== 4) { rsp('ERR Bad address'); return; }
						if (!fs.existsSync(f)) { rsp('ERR ' + w[2] + ' not found'); return; }
					}
					else
					{
						a = address(w[1], 80); f = file(ch_a, w[3]);
						if (!a || !f || !/^[\x21-\x7e]{1,64}$/.test(w[2] || '') || w.length < 4 || w.length > 5 || (w[4] && !/^[\x21-\x7e]{1,64}$/.test(w[4]))) { rsp('ERR Bad address'); return; }
						if (c === 'PUT' && !fs.existsSync(f)) { rsp('ERR ' + w[3] + ' not found'); return; }
					}
					if (j) { j.shut(); }
					j = objJobs[strKey] = new Job(strKey);
					// a job that waits and is no longer asked about: the machine has gone
					j.watch = setInterval(function() { if (j.state !== 'busy') { clearInterval(j.watch); j.watch = null; } else if (j.waiting && Date.now() - j.asked > 15000) { j.fail('Connection lost'); } }, 1000);
					if (c === 'SEND') { sendFile(j, a, w[1], f); }
					else if (c === 'RECV') { recvFile(j, a, w[1], f); }
					else if (c === 'SWAP') { swap(j, a, f, f2); }
					else if (c === 'PUT') { mqPut(j, a, w[1], w[2], f); }
					else { mqGet(j, a, w[1], w[2], f, w[4]); }
				}
				catch (e) { if (j) { j.fail('Network failed'); } strR = 'ERR Network failed'; }
				rsp(strR);
			}
		};
	});
};
