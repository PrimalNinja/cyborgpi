// test/clock.js - the clock service: not set until a machine gives the time, SET (both parts,
// one part, what is refused), an RTC, --ntp with and without the system's word that a server
// set the time, --clock= holding it. No network is used: the RTC and the system's "synchronised"
// are stand-in paths (--rtc=, --ntp-synced=).    node test/clock.js
// (c) 2026 Cyborg Unicorn Pty Ltd - MIT License
'use strict';
var cp = require('child_process'), path = require('path'), fs = require('fs'), os = require('os');
var Client = require('../cosctl.js').Client;
var PI = path.join(__dirname, '..');
var TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'cosd-clock-'));
var NONE = path.join(TMP, 'nothing-here');
var intFail = 0, intRun = 0, intPort = 7430;
function check(strName_a, blnOk_a, strGot_a) { intRun++; if (blnOk_a) { console.log('ok   ' + strName_a); } else { intFail++; console.log('FAIL ' + strName_a + ': ' + strGot_a); } }
function wait(ms_a) { return new Promise(function(r_a) { setTimeout(r_a, ms_a); }); }
// a cosd with these options, a client on its clock channel: { p, c, ch }
async function start(arrOpt_a)
{
	var o = {};
	intPort++;
	o.p = cp.spawn(process.execPath, [path.join(PI, 'cosd.js'), '--link=tcp:' + intPort, '--store=' + path.join(TMP, 'store'), '--vdu=' + (intPort + 1000)].concat(arrOpt_a), { stdio: 'ignore' });
	await wait(700);
	o.c = new Client({ max: 256 });
	await o.c.connect(intPort);
	await o.c.hello('COS1 machine=next name=TEST max=256');
	o.ch = await o.c.open('clock');
	return o;
}
function stop(o_a) { o_a.c.end(); o_a.p.kill(); }
(async function()
{
	var o, r, m, d;
	// no RTC, no --ntp: not set until a machine says
	o = await start(['--rtc=' + NONE]);
	check('OPEN clock', o.ch > 0, String(o.ch));
	r = await o.c.req(o.ch, 'NOW');
	check('NOW with nothing to go by: ERR notset', /^ERR notset/.test(r.text), r.text);
	r = await o.c.req(o.ch, 'SET 25:00:00 2026-12-09');
	check('SET 25:00:00 refused', /^ERR badtime/.test(r.text), r.text);
	r = await o.c.req(o.ch, 'SET 10:00:00 2026-06-31');
	check('SET 31 June refused', /^ERR badtime/.test(r.text), r.text);
	r = await o.c.req(o.ch, 'SET tomorrow');
	check('SET of words refused', /^ERR badtime/.test(r.text), r.text);
	r = await o.c.req(o.ch, 'NOW');
	check('still not set after the refused ones', /^ERR notset/.test(r.text), r.text);
	r = await o.c.req(o.ch, 'SET 23:59:58 2026-12-31');
	check('SET 23:59:58 2026-12-31: OK ... set', r.text === 'OK 23:59:58 2026-12-31 set', r.text);
	r = await o.c.req(o.ch, 'NOW');
	check('NOW: that time, source set', /^OK 23:59:5[89] 2026-12-31 set$/.test(r.text), r.text);
	check('the answer is "OK " + 19 characters + the source (what BASIC5 reads)', r.text.length >= 22 && r.text.charAt(22) === ' ', r.text);
	await wait(2600);
	r = await o.c.req(o.ch, 'NOW');
	check('it counts on, over midnight and the year', /^OK 00:00:0[0-3] 2027-01-01 set$/.test(r.text), r.text);
	r = await o.c.req(o.ch, 'SET 08:15:00');
	check('SET of the time alone keeps the date', r.text === 'OK 08:15:00 2027-01-01 set', r.text);
	r = await o.c.req(o.ch, 'SET 2026-02-28');
	check('SET of the date alone keeps the time', /^OK 08:15:0[01] 2026-02-28 set$/.test(r.text), r.text);
	r = await o.c.req(o.ch, 'SET 2026-12-09 12:00:00');
	check('SET with the date first', r.text === 'OK 12:00:00 2026-12-09 set', r.text);
	// one clock for every channel
	var ch2 = await o.c.open('clock');
	r = await o.c.req(ch2, 'NOW');
	check('a second channel sees the same clock', /^OK 12:00:0[0-2] 2026-12-09 set$/.test(r.text), r.text);
	r = await o.c.req(o.ch, 'WHEN');
	check('an unknown request: ERR unknown', /^ERR unknown WHEN/.test(r.text), r.text);
	stop(o);
	// an RTC there: the Pi's own time, as it is
	fs.writeFileSync(path.join(TMP, 'rtc0'), '');
	o = await start(['--rtc=' + path.join(TMP, 'rtc0')]);
	r = await o.c.req(o.ch, 'NOW'); d = new Date();
	m = r.text.match(/^OK (\d\d):(\d\d):(\d\d) (\d\d\d\d)-(\d\d)-(\d\d) rtc$/);
	check('with an RTC: the Pi\'s time, source rtc', !!m && +m[4] === d.getFullYear() && +m[5] === d.getMonth() + 1 && +m[6] === d.getDate() && +m[1] === d.getHours(), r.text);
	r = await o.c.req(o.ch, 'SET 01:02:03 2001-02-03');
	r = await o.c.req(o.ch, 'NOW');
	check('SET wins over the RTC', /^OK 01:02:0[34] 2001-02-03 set$/.test(r.text), r.text);
	stop(o);
	// --ntp: only once the system says a server has set the time
	o = await start(['--rtc=' + NONE, '--ntp', '--ntp-synced=' + path.join(TMP, 'synced')]);
	r = await o.c.req(o.ch, 'NOW');
	check('--ntp with the time not yet from a server (or no network): ERR notset', /^ERR notset/.test(r.text), r.text);
	fs.writeFileSync(path.join(TMP, 'synced'), '');
	r = await o.c.req(o.ch, 'NOW');
	check('--ntp once the system has it: source ntp', /^OK \d\d:\d\d:\d\d \d\d\d\d-\d\d-\d\d ntp$/.test(r.text), r.text);
	stop(o);
	// the system has the time from a server, but --ntp was not given: not believed
	o = await start(['--rtc=' + NONE, '--ntp-synced=' + path.join(TMP, 'synced')]);
	r = await o.c.req(o.ch, 'NOW');
	check('without --ntp the system\'s time is not used: ERR notset', /^ERR notset/.test(r.text), r.text);
	stop(o);
	// --clock=: held (the tests of the clients)
	o = await start(['--rtc=' + NONE, '--clock=2026-12-07T12:34:56']);
	r = await o.c.req(o.ch, 'NOW'); await wait(1200);
	var r2 = await o.c.req(o.ch, 'NOW');
	check('--clock= holds the time', r.text === 'OK 12:34:56 2026-12-07 held' && r2.text === r.text, r.text + ' / ' + r2.text);
	stop(o);
	fs.rmSync ? fs.rmSync(TMP, { recursive: true, force: true }) : fs.rmdirSync(TMP, { recursive: true });
	console.log(intRun + ' checks, ' + intFail + ' failed');
	process.exit(intFail ? 1 : 0);
})();
