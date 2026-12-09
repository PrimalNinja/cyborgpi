// clock.js - CLOCK: the time and date kept on the Pi, for a machine with no clock of its own (or
// to check its own against). One clock for every machine on the Pi's links.
//   NOW                       OK hh:mm:ss yyyy-mm-dd source     (24 hours)
//                             ERR notset the clock is not set   (until SET, with no RTC)
//   SET hh:mm:ss yyyy-mm-dd   OK hh:mm:ss yyyy-mm-dd set        (either part alone: the other kept)
// Where the time comes from (the source word of NOW's answer), in this order:
//   set      a machine gave it with SET (a clock card, a Next's RTC, the person at the keyboard):
//            NOW counts on from it. It is this service's clock only - the Pi's own clock is not
//            touched (no root) - and it is kept while cosd runs.
//   rtc      the Pi has a clock chip (/sys/class/rtc/rtc0: a Pi 5's own, or an RTC board on a Pi
//            Zero), so its own time is one somebody set: used as it is.
//   ntp      only with cosd --ntp: the Pi's own time, once the Pi's system says a time server has
//            set it (systemd-timesyncd's /run/systemd/timesync/synchronized, or timedatectl's
//            NTPSynchronized=yes). cosd asks no server itself: the Pi's system does, when the
//            person has given the Pi a network. Until it has, this source is not there.
//   held     cosd --clock=yyyy-mm-ddThh:mm:ss: the clock stays at that time (tests: every run the same).
// The network is off unless the person turns it on (README.md, "The network"): by default
// nothing here looks at a time server's work. A Pi Zero has no clock chip: with no network its
// own time is whatever it woke up with, so it is not believed - NOW answers ERR notset until a
// machine has given the time. Nothing fails with no network: --ntp with none is "not set" too.
// (c) 2026 Cyborg Unicorn Pty Ltd - MIT License
'use strict';
var fs = require('fs'), cp = require('child_process');

module.exports = function(service, cfg)
{
	var intOffset = 0;			// milliseconds added to the Pi's clock (SET)
	var blnSet = false;
	var dteHeld = null;			// --clock=<time>: the time held
	var intNtpAt = 0, blnNtpWas = false;	// timedatectl's answer, kept a minute
	var blnRtc = false;
	if (cfg.CLOCK) { dteHeld = new Date(String(cfg.CLOCK)); if (isNaN(dteHeld.getTime())) { dteHeld = null; } }
	try { blnRtc = fs.existsSync(cfg.RTC || '/sys/class/rtc/rtc0'); } catch (e) { blnRtc = false; }

	function two(n_a) { return (n_a < 10 ? '0' : '') + n_a; }
	function base() { return dteHeld ? dteHeld.getTime() : Date.now(); }
	function now() { return new Date(base() + intOffset); }
	// --ntp: has the Pi's system had its time from a server? (its own word for it: no network is used here)
	function synced()
	{
		var strOut = '';
		if (!cfg.NTP) { return false; }
		try { if (fs.existsSync(cfg.NTPSYNCED || '/run/systemd/timesync/synchronized')) { return true; } } catch (e) { /* not there */ }
		if (cfg.NTPSYNCED) { return false; }
		if (Date.now() - intNtpAt < 60000 && intNtpAt) { return blnNtpWas; }
		try { strOut = cp.execFileSync('timedatectl', ['show', '-p', 'NTPSynchronized', '--value'], { timeout: 2000, stdio: ['ignore', 'pipe', 'ignore'] }).toString(); } catch (e2) { strOut = ''; }
		intNtpAt = Date.now(); blnNtpWas = /^yes/i.test(strOut.trim());
		return blnNtpWas;
	}
	function source() { return blnSet ? 'set' : dteHeld ? 'held' : blnRtc ? 'rtc' : synced() ? 'ntp' : ''; }
	function text(d_a)
	{
		var strY = String(d_a.getFullYear());
		while (strY.length < 4) { strY = '0' + strY; }
		return two(d_a.getHours()) + ':' + two(d_a.getMinutes()) + ':' + two(d_a.getSeconds()) + ' ' + strY + '-' + two(d_a.getMonth() + 1) + '-' + two(d_a.getDate());
	}
	// the words after SET: a time, a date, or both (either order): the new time, or null
	function parse(arrW_a)
	{
		// (a part left out is kept from the clock as it is; with the clock not set that is the Pi's own, so give both the first time)
		var d = now(), intH = d.getHours(), intMi = d.getMinutes(), intS = d.getSeconds(), intY = d.getFullYear(), intMo = d.getMonth() + 1, intD = d.getDate();
		var blnT = false, blnD = false, i = 0, m = null, dteNew = null;
		if (!arrW_a.length || arrW_a.length > 2) { return null; }
		for (i = 0; i < arrW_a.length; i++)
		{
			if ((m = arrW_a[i].match(/^(\d\d):(\d\d):(\d\d)$/)) && !blnT) { blnT = true; intH = +m[1]; intMi = +m[2]; intS = +m[3]; }
			else if ((m = arrW_a[i].match(/^(\d\d\d\d)-(\d\d)-(\d\d)$/)) && !blnD) { blnD = true; intY = +m[1]; intMo = +m[2]; intD = +m[3]; }
			else { return null; }
		}
		if (intH > 23 || intMi > 59 || intS > 59 || intMo < 1 || intMo > 12 || intD < 1) { return null; }
		dteNew = new Date(intY, intMo - 1, intD, intH, intMi, intS, 0);
		if (intY < 100) { dteNew.setFullYear(intY); }
		if (dteNew.getMonth() !== intMo - 1 || dteNew.getDate() !== intD || dteNew.getHours() !== intH) { return null; }		// (31 June; an hour a clock change skips)
		return dteNew;
	}

	service('clock', 'the time and date (NOW; SET hh:mm:ss yyyy-mm-dd from a machine that knows it) - never from the network', function()
	{
		return {
			req: function(ch_a, intId_a, strText_a)
			{
				var w = strText_a.trim().split(/\s+/), c = (w[0] || '').toUpperCase(), strR = '', dteNew = null;
				if (c === 'NOW') { strR = source() ? ('OK ' + text(now()) + ' ' + source()) : 'ERR notset the clock is not set'; }
				else if (c === 'SET')
				{
					dteNew = parse(w.slice(1));
					if (!dteNew) { strR = 'ERR badtime SET hh:mm:ss yyyy-mm-dd'; }
					else { intOffset = dteNew.getTime() - base(); blnSet = true; strR = 'OK ' + text(now()) + ' set'; }
				}
				else { strR = 'ERR unknown ' + c; }
				ch_a.s.rsp(ch_a.n, intId_a, strR);
			}
		};
	});
};
