// test/net.js - the network is off unless asked for. cosd is started with its default options,
// every service that is ready is opened and asked something, and then the kernel's own tables
// (/proc/net/tcp, tcp6, udp, udp6, matched to cosd's and its children's sockets by /proc/PID/fd)
// are read:
//   - nothing listens on an address that is not the loopback (127.x.x.x, ::1);
//   - no socket is connected, or sends, to an address that is not the loopback.
// Then --net (the net service on: nothing open until a job, then its listener), the same cosd with --lan, to show the test sees a listener that is not on the loopback
// (so a pass above means something), and a tcp-connect: link to another host with and without
// --lan. Linux only (it reads /proc): a Pi, or a PC.    node test/net.js
// (c) 2026 Cyborg Unicorn Pty Ltd - MIT License
'use strict';
var cp = require('child_process'), path = require('path'), fs = require('fs'), os = require('os');
var Client = require('../cosctl.js').Client;
var PI = path.join(__dirname, '..');
var TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'cosd-net-'));
var intFail = 0, intRun = 0;
function check(strName_a, blnOk_a, strGot_a) { intRun++; if (blnOk_a) { console.log('ok   ' + strName_a); } else { intFail++; console.log('FAIL ' + strName_a + ': ' + strGot_a); } }
function wait(ms_a) { return new Promise(function(r_a) { setTimeout(r_a, ms_a); }); }

// a process and every process under it
function family(intPid_a)
{
	var arr = [intPid_a], i = 0;
	for (i = 0; i < arr.length; i++)
	{
		try
		{
			fs.readdirSync('/proc/' + arr[i] + '/task').forEach(function(t_a)
			{
				var s = '';
				try { s = fs.readFileSync('/proc/' + arr[i] + '/task/' + t_a + '/children', 'latin1'); } catch (e) { s = ''; }
				s.split(/\s+/).forEach(function(k_a) { if (k_a && arr.indexOf(+k_a) < 0) { arr.push(+k_a); } });
			});
		}
		catch (e2) { /* gone */ }
	}
	return arr;
}
// the socket inodes a process holds
function inodes(intPid_a)
{
	var obj = {};
	try
	{
		fs.readdirSync('/proc/' + intPid_a + '/fd').forEach(function(f_a)
		{
			var m = null;
			try { m = fs.readlinkSync('/proc/' + intPid_a + '/fd/' + f_a).match(/^socket:\[(\d+)\]$/); } catch (e) { m = null; }
			if (m) { obj[m[1]] = intPid_a; }
		});
	}
	catch (e2) { /* gone */ }
	return obj;
}
// an address of /proc/net/*: 8 hex digits (IPv4, the bytes in the machine's order) or 32 (IPv6, four words the same way)
function addr(strHex_a)
{
	var b = [], i = 0, w = '';
	if (strHex_a.length === 8) { for (i = 6; i >= 0; i -= 2) { b.push(parseInt(strHex_a.substr(i, 2), 16)); } return b.join('.'); }
	for (i = 0; i < 32; i += 8) { w = strHex_a.substr(i, 8); b.push(w.substr(6, 2) + w.substr(4, 2), w.substr(2, 2) + w.substr(0, 2)); }
	return b.join(':').toLowerCase();
}
function isLoop(strA_a) { return /^127\./.test(strA_a) || strA_a === '0000:0000:0000:0000:0000:0000:0000:0001' || /^0000:0000:0000:0000:0000:ffff:7f/.test(strA_a); }
function isNone(strA_a) { return strA_a === '0.0.0.0' || /^(0000:){7}0000$/.test(strA_a); }
// every socket of the family: { proto, local, lport, remote, rport, listen, pid }
function sockets(intPid_a)
{
	var objI = {}, arr = [];
	family(intPid_a).forEach(function(p_a) { var o = inodes(p_a); Object.keys(o).forEach(function(k_a) { objI[k_a] = o[k_a]; }); });
	['tcp', 'tcp6', 'udp', 'udp6'].forEach(function(strT_a)
	{
		var s = '';
		try { s = fs.readFileSync('/proc/net/' + strT_a, 'latin1'); } catch (e) { s = ''; }
		s.split('\n').slice(1).forEach(function(l_a)
		{
			var w = l_a.trim().split(/\s+/), a = null, r = null;
			if (w.length < 10 || !objI[w[9]]) { return; }
			a = w[1].split(':'); r = w[2].split(':');
			arr.push({ proto: strT_a, local: addr(a[0]), lport: parseInt(a[1], 16), remote: addr(r[0]), rport: parseInt(r[1], 16), listen: (strT_a.charAt(0) === 't' && w[3] === '0A'), pid: objI[w[9]] });
		});
	});
	return arr;
}
function show(arr_a) { return arr_a.map(function(s_a) { return s_a.proto + ' ' + s_a.local + ':' + s_a.lport + (s_a.listen ? ' LISTEN' : ' -> ' + s_a.remote + ':' + s_a.rport); }).join(', '); }
// the listeners (and the udp sockets bound, which take packets) not on the loopback; the sockets with a far end not on it
function open(arr_a) { return arr_a.filter(function(s_a) { return (s_a.listen || (s_a.proto.charAt(0) === 'u' && isNone(s_a.remote))) && !isLoop(s_a.local); }); }
function out(arr_a) { return arr_a.filter(function(s_a) { return !s_a.listen && !isNone(s_a.remote) && !isLoop(s_a.remote); }); }

(async function()
{
	if (!fs.existsSync('/proc/net/tcp')) { console.log('skip: no /proc/net/tcp here (this test is for Linux)'); process.exit(0); }
	var strStore = path.join(TMP, 'store'), strVols = path.join(TMP, 'vols'), strLog = '';
	function start(arrOpt_a)
	{
		var p = cp.spawn(process.execPath, [path.join(PI, 'cosd.js'), '--store=' + strStore, '--volumes=' + strVols, '--vdu=8471'].concat(arrOpt_a), { stdio: ['ignore', 'pipe', 'pipe'] });
		strLog = '';
		p.stdout.on('data', function(b_a) { strLog += b_a; }); p.stderr.on('data', function(b_a) { strLog += b_a; });
		return p;
	}
	// 1 the default options
	var p = start(['--link=tcp:7471']);
	await wait(900);
	var arrS = sockets(p.pid);
	check('the test sees cosd\'s sockets (the link and the display\'s page are listening)', arrS.filter(function(s_a) { return s_a.listen; }).length >= 2, show(arrS));
	check('default options, just started: nothing listens off the loopback', open(arrS).length === 0, show(open(arrS)));
	check('default options, just started: no connection to another machine', out(arrS).length === 0, show(out(arrS)));
	var c = new Client({ max: 256 });
	await c.connect(7471);
	var strHello = await c.hello('COS1 machine=next name=NETTEST max=256');
	var arrSvc = ((strHello.match(/services=(\S+)/) || [])[1] || '').split(',').filter(function(s_a) { return s_a; });
	check('the Pi lists its services (clock among them)', arrSvc.indexOf('clock') >= 0 && arrSvc.length >= 10, strHello);
	// every service opened and asked something of its own, so anything it would start has started
	var objAsk = { store: 'LIST', run: 'RUN echo hi', math: 'EVAL 1+1', audio: 'STATUS', clock: 'NOW', net: 'RECV D 192.0.2.1 X.BIN', zoscii: 'KEYS', mind: 'MODELS', disk: 'FIND *.*', float: 'OP 0', votrax: 'SAY hello', vdu: '', vdp: '', term: '' };
	var i = 0, intCh = 0, strOpened = '';
	for (i = 0; i < arrSvc.length; i++)
	{
		try
		{
			intCh = await c.open(arrSvc[i], arrSvc[i] === 'term' ? 'cmd=true' : '');
			strOpened += arrSvc[i] + ' ';
			if (objAsk[arrSvc[i]] === undefined || objAsk[arrSvc[i]]) { await Promise.race([c.req(intCh, objAsk[arrSvc[i]] || 'STATUS'), wait(1500)]); }
		}
		catch (e) { strOpened += '(' + arrSvc[i] + ': ' + String(e.message || e).slice(0, 30) + ') '; }
	}
	await wait(1200);
	arrS = sockets(p.pid);
	check('every service opened and asked (' + strOpened.trim() + '): nothing listens off the loopback', open(arrS).length === 0, show(open(arrS)));
	check('every service opened and asked: no connection to another machine', out(arrS).length === 0, show(out(arrS)));
	c.end(); p.kill(); await wait(400);
	// 2 --ntp alone opens nothing (the Pi's system asks the server, not cosd)
	p = start(['--link=tcp:7471', '--ntp']);
	await wait(900);
	arrS = sockets(p.pid);
	check('--ntp: cosd itself still has nothing off the loopback', open(arrS).length === 0 && out(arrS).length === 0, show(open(arrS).concat(out(arrS))));
	p.kill(); await wait(400);
	// 2b --net alone: on, but nothing is open until a machine gives it a job; then a receive listens
	p = start(['--link=tcp:7471', '--net']);
	await wait(900);
	arrS = sockets(p.pid);
	check('--net, no job given: nothing off the loopback yet', open(arrS).length === 0 && out(arrS).length === 0, show(open(arrS).concat(out(arrS))));
	c = new Client({ max: 256 });
	await c.connect(7471);
	await c.hello('COS1 machine=next name=NETTEST max=256');
	intCh = await c.open('net');
	await c.req(intCh, 'RECV D 192.0.2.1:6477 X.BIN');
	await wait(500);
	arrS = sockets(p.pid);
	check('--net with a receive waiting: its port is listening (the check sees the service when it is on)', open(arrS).filter(function(s_a) { return s_a.lport === 6477; }).length === 1, show(arrS));
	await c.req(intCh, 'STOP');
	c.end(); p.kill(); await wait(400);
	// 3 --lan: the listeners are on every address (the check above can tell)
	p = start(['--link=tcp:7471', '--lan']);
	await wait(900);
	arrS = sockets(p.pid);
	check('--lan: the link and the display\'s page listen on every address', open(arrS).filter(function(s_a) { return s_a.lport === 7471 || s_a.lport === 8471; }).length === 2, show(arrS));
	p.kill(); await wait(400);
	// 4 a link to another host: refused without --lan (192.0.2.1 is an address kept for documents: nothing is there)
	p = start(['--link=tcp-connect:192.0.2.1:4001']);
	await wait(900);
	arrS = sockets(p.pid);
	check('tcp-connect: to another host without --lan: not opened, and cosd says why', out(arrS).length === 0 && /not opened/.test(strLog), show(out(arrS)) + ' / ' + strLog.slice(0, 120));
	p.kill(); await wait(400);
	p = start(['--link=tcp-connect:127.0.0.1:7499']);
	await wait(600);
	check('tcp-connect: to 127.0.0.1 is allowed (1984\'s USIfAC, a bridge)', !/not opened/.test(strLog), strLog.slice(0, 120));
	p.kill();
	if (fs.rmSync) { fs.rmSync(TMP, { recursive: true, force: true }); } else { fs.rmdirSync(TMP, { recursive: true }); }
	console.log(intRun + ' checks, ' + intFail + ' failed');
	process.exit(intFail ? 1 : 0);
})();
