// test/netsvc.js - the net service: off without --net; with it, two Pis on this computer
// (127.0.0.2 and 127.0.0.3, --net=ADDR each) send and receive a file both ways round (the sender
// first, the receiver first), a kind that is not the one waited for, a swap, a caller that is not
// the one named, STOP, a job nobody asks about, and a stand-in ZOSCII MQ server (a small one here) published to and
// fetched from. Nothing leaves the computer: every address is a loopback one.    node test/netsvc.js
// (c) 2026 Cyborg Unicorn Pty Ltd - MIT License
'use strict';
var cp = require('child_process'), path = require('path'), fs = require('fs'), os = require('os'), http = require('http'), net = require('net');
var Client = require('../cosctl.js').Client;
var PI = path.join(__dirname, '..');
var TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'cosd-netsvc-'));
var intFail = 0, intRun = 0;
function check(strName_a, blnOk_a, strGot_a) { intRun++; if (blnOk_a) { console.log('ok   ' + strName_a); } else { intFail++; console.log('FAIL ' + strName_a + ': ' + strGot_a); } }
function wait(ms_a) { return new Promise(function(r_a) { setTimeout(r_a, ms_a); }); }
async function pi(strName_a, intPort_a, arrOpt_a)
{
	var o = { store: path.join(TMP, strName_a) };
	o.p = cp.spawn(process.execPath, [path.join(PI, 'cosd.js'), '--link=tcp:' + intPort_a, '--store=' + o.store, '--vdu=' + (intPort_a + 1000)].concat(arrOpt_a), { stdio: 'ignore' });
	await wait(700);
	o.c = new Client({ max: 256 });
	await o.c.connect(intPort_a);
	await o.c.hello('COS1 machine=cpc name=' + strName_a + ' max=256');
	o.ch = await o.c.open('net');
	o.dir = path.join(o.store, strName_a);
	fs.mkdirSync(o.dir, { recursive: true });
	o.ask = async function(str_a) { return (await o.c.req(o.ch, str_a)).text; };
	// asks STATE until it is not busy (10 seconds at most)
	o.end = async function() { var i = 0, t = ''; for (i = 0; i < 50; i++) { t = await o.ask('STATE'); if (t !== 'OK busy') { return t; } await wait(200); } return t; };
	return o;
}
(async function()
{
	var r = '', r2 = '', bufBig = Buffer.alloc(70000), i = 0;
	for (i = 0; i < bufBig.length; i++) { bufBig[i] = (i * 7 + (i >> 8)) & 255; }
	// off without --net
	var x = await pi('OFF', 7481, []);
	fs.writeFileSync(path.join(x.dir, 'A.BIN'), 'hello');
	r = await x.ask('SEND D 127.0.0.3 A.BIN');
	check('without --net: SEND refused', r === 'ERR The Pi\'s network is off', r);
	r = await x.ask('STATE');
	check('without --net: STATE refused too', r === 'ERR The Pi\'s network is off', r);
	x.c.end(); x.p.kill();
	// two Pis
	var a = await pi('ALPHA', 7482, ['--net=127.0.0.2']), b = await pi('BETA', 7484, ['--net=127.0.0.3']);
	fs.writeFileSync(path.join(a.dir, 'BIG.BIN'), bufBig);
	fs.writeFileSync(path.join(a.dir, 'ONE.BIN'), Buffer.from([65]));
	fs.writeFileSync(path.join(a.dir, 'NONE.BIN'), Buffer.alloc(0));
	// the sender first
	r = await a.ask('SEND D 127.0.0.3:6201 BIG.BIN');
	check('SEND started', r === 'OK', r);
	await wait(1300);
	r = await a.ask('STATE');
	check('the sender calls until the other end is there: busy', r === 'OK busy', r);
	r = await b.ask('RECV D 127.0.0.2:6201 IN/BIG.BIN');
	r = await a.end(); r2 = await b.end();
	check('sender first: both done', r === 'OK done' && r2 === 'OK done', r + ' / ' + r2);
	check('70000 bytes arrive as they were (into a folder made for them)', fs.existsSync(path.join(b.dir, 'IN', 'BIG.BIN')) && fs.readFileSync(path.join(b.dir, 'IN', 'BIG.BIN')).equals(bufBig), 'differs');
	// the receiver first; one byte; no bytes
	r = await b.ask('RECV K 127.0.0.2:6201 ONE.BIN'); await wait(400);
	r = await a.ask('SEND K 127.0.0.3:6201 ONE.BIN');
	r = await a.end(); r2 = await b.end();
	check('receiver first, a one-byte key: done, the byte there', r === 'OK done' && r2 === 'OK done' && fs.readFileSync(path.join(b.dir, 'ONE.BIN')).length === 1, r + ' / ' + r2);
	r = await b.ask('RECV D 127.0.0.2:6201 NONE.BIN');
	r = await a.ask('SEND D 127.0.0.3:6201 NONE.BIN');
	r = await a.end(); r2 = await b.end();
	check('an empty file: done, empty there', r === 'OK done' && r2 === 'OK done' && fs.readFileSync(path.join(b.dir, 'NONE.BIN')).length === 0, r + ' / ' + r2);
	// the wrong kind
	r = await b.ask('RECV K 127.0.0.2:6201 X.BIN');
	r = await a.ask('SEND D 127.0.0.3:6201 ONE.BIN');
	r2 = await b.end(); r = await a.end();
	check('a D sent to a RECV K: Not what was expected there, Connection lost here; no file', r2 === 'ERR Not what was expected' && r === 'ERR Connection lost' && !fs.existsSync(path.join(b.dir, 'X.BIN')), r + ' / ' + r2);
	// a caller that is not the one named: hung up on, the receiver still waits
	r = await b.ask('RECV D 127.0.0.9:6201 Y.BIN');
	r = await a.ask('SEND D 127.0.0.3:6201 ONE.BIN'); await wait(1500);
	r = await a.ask('STATE'); r2 = await b.ask('STATE');
	check('a call from another address is hung up on (the caller: Connection lost); the receiver still waits', r === 'ERR Connection lost' && r2 === 'OK busy', r + ' / ' + r2);
	r = await a.ask('STOP'); r2 = await b.ask('STOP');
	r = await a.ask('STATE');
	check('STOP: OK, and no job is left', r2 === 'OK' && r === 'OK done', r + ' / ' + r2);
	r = await b.ask('RECV D 127.0.0.2:6201 Z.BIN');
	r2 = await b.ask('RECV D 127.0.0.2:6201 Z2.BIN');
	check('one job at a time: ERR busy', r === 'OK' && r2 === 'ERR busy', r + ' / ' + r2);
	await b.ask('STOP');
	// a swap
	fs.writeFileSync(path.join(a.dir, 'MINE.BIN'), Buffer.alloc(1024, 0xA1));
	fs.writeFileSync(path.join(b.dir, 'MINE.BIN'), Buffer.alloc(1024, 0xB2));
	r = await a.ask('SWAP 127.0.0.3:6202 MINE.BIN PEER.BIN'); await wait(300);
	r2 = await b.ask('SWAP 127.0.0.2:6202 MINE.BIN PEER.BIN');
	for (i = 0; i < 100; i++) { r = await a.ask('STATE'); r2 = await b.ask('STATE'); if (r !== 'OK busy' && r2 !== 'OK busy') { break; } await wait(200); }
	check('SWAP: both done, each has the other\'s', r === 'OK done' && r2 === 'OK done' && fs.readFileSync(path.join(a.dir, 'PEER.BIN')).equals(Buffer.alloc(1024, 0xB2)) && fs.readFileSync(path.join(b.dir, 'PEER.BIN')).equals(Buffer.alloc(1024, 0xA1)), r + ' / ' + r2);
	// what is refused before anything is opened
	r = await a.ask('SEND D 127.0.0.3 NOSUCH.BIN');
	check('SEND of a file that is not there: said at once', r === 'ERR NOSUCH.BIN not found', r);
	r = await a.ask('SEND D example.com ONE.BIN');
	check('a name for an address: ERR Bad address (no name is looked up)', r === 'ERR Bad address', r);
	r = await a.ask('SEND D 127.0.0.3 ../ONE.BIN');
	check('a tag that leaves the store: ERR Bad address', r === 'ERR Bad address', r);
	// a queue: a small stand-in server (the two calls, as tools/mqstub.js of BASIC5 answers them)
	var arrQ = [], strSeen = '';
	var srv = http.createServer(function(req, res)
	{
		var arr = [];
		req.on('data', function(d_a) { arr.push(d_a); });
		req.on('end', function()
		{
			var body = Buffer.concat(arr), k = 0, e = 0, m = null, n = 0;
			strSeen = req.method + ' ' + req.url + ' ' + req.httpVersion + ' len=' + (parseInt(req.headers['content-length'], 10) === body.length);
			if (/multipart/.test(req.headers['content-type'] || ''))
			{
				if (req.url === '/mq/refuse.php') { res.writeHead(200); res.end('{"error":"queue is full","result":""}'); return; }
				k = body.indexOf('name="msg"'); k = body.indexOf('\r\n\r\n', k) + 4; e = body.lastIndexOf('\r\n------ZosciiB5cpc6128x--');
				arrQ.push(body.slice(k, e));
				res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"error":"","result":"m' + arrQ.length + '.bin"}');
			}
			else
			{
				m = body.toString('latin1').match(/after=m?(\d*)/); n = m && m[1] ? +m[1] : 0;
				if (n >= arrQ.length) { res.writeHead(200); res.end(''); return; }
				res.writeHead(200, { 'Content-Disposition': 'attachment; filename="m' + (n + 1) + '.bin"' }); res.end(arrQ[n]);
			}
		});
	});
	await new Promise(function(ok_a) { srv.listen(6203, '127.0.0.3', ok_a); });
	r = await a.ask('PUT 127.0.0.3:6203/mq/index.php TESTQ BIG.BIN');
	r = await a.end();
	check('PUT: done; the server got the file\'s bytes, HTTP/1.0, the length right', r === 'OK done' && arrQ.length === 1 && arrQ[0].equals(bufBig) && /^POST \/mq\/index.php 1.0 len=true$/.test(strSeen), r + ' ' + strSeen);
	r = await a.ask('PUT 127.0.0.3:6203/mq/index.php TESTQ ONE.BIN'); r = await a.end();
	r = await b.ask('GET 127.0.0.3:6203/mq/index.php TESTQ Q/GOT.BIN'); r = await b.end();
	check('GET with no pointer: the first message, its name the new pointer', r === 'OK done m1.bin' && fs.readFileSync(path.join(b.dir, 'Q', 'GOT.BIN')).equals(bufBig), r);
	r = await b.ask('GET 127.0.0.3:6203/mq/index.php TESTQ Q/GOT.BIN m1.bin'); r = await b.end();
	check('GET after m1.bin: the second', r === 'OK done m2.bin' && fs.readFileSync(path.join(b.dir, 'Q', 'GOT.BIN')).length === 1, r);
	r = await b.ask('GET 127.0.0.3:6203/mq/index.php TESTQ Q/GOT.BIN m2.bin'); r = await b.end();
	check('GET after the last: ERR Nothing new in the queue, the file left alone', r === 'ERR Nothing new in the queue' && fs.readFileSync(path.join(b.dir, 'Q', 'GOT.BIN')).length === 1, r);
	r = await a.ask('PUT 127.0.0.3:6203/mq/refuse.php TESTQ ONE.BIN'); r = await a.end();
	check('PUT the server refuses: its own words', r === 'ERR queue is full', r);
	r = await a.ask('PUT 127.0.0.3:6299/x TESTQ ONE.BIN'); r = await a.end();
	check('PUT to a port nothing listens on: ERR Network failed', r === 'ERR Network failed', r);
	srv.close();
	// a job that waits and is no longer asked about is dropped
	r = await b.ask('RECV D 127.0.0.2:6201 W.BIN');
	await wait(17000);
	var blnOpen = await new Promise(function(ok_a) { var s = net.connect({ port: 6201, host: '127.0.0.3', localAddress: '127.0.0.2' }); s.on('connect', function() { s.destroy(); ok_a(true); }); s.on('error', function() { ok_a(false); }); });
	r = await b.ask('STATE');
	check('a waiting job not asked about for 15 seconds is dropped, its listener closed', !blnOpen && r === 'ERR Connection lost', r + ' open=' + blnOpen);
	a.c.end(); b.c.end(); a.p.kill(); b.p.kill();
	if (fs.rmSync) { fs.rmSync(TMP, { recursive: true, force: true }); } else { fs.rmdirSync(TMP, { recursive: true }); }
	console.log(intRun + ' checks, ' + intFail + ' failed');
	process.exit(intFail ? 1 : 0);
})();
