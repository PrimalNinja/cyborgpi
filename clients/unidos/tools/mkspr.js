// tools/mkspr.js - a .SPR sprite file (the Pi VDP's form) from a PNG sprite sheet: the frames side
// by side, left to right then top to bottom, each w x h pixels.
// (c) 2026 Cyborg Unicorn Pty Ltd - MIT License
//
//   node tools/mkspr.js sheet.png W H out.spr [--frames=N] [--bpp=32|8|4|1] [--seq=1,2,3,-1]
//        [--delay=N] [--hb=x,y,w,h]
//
//   --bpp=32 (the default): RGBA, alpha 0 see-through. 8, 4, 1: the PNG must be palette-indexed;
//            its indexes are written as they are (colour 0 see-through; the VDP's PALETTE colours them)
//   --frames  how many (default: all the sheet holds)
//   --seq     the sequence: frame numbers (1 up), 0 stop, -n go to step n (default: 1..N looping)
//   --delay   ticks a step for an autonomous sprite (default 1)
//   --hb      the hit box within the frame (default: none - the whole frame)
//
// The file (little-endian): "SPR" 1, w8 h8 frames8 bpp8, hx8 hy8 hw8 hh8, delay8, steps8, the
// steps as words, then the frames (w x h x bpp / 8 bytes each). The Pi's vdp.js reads it (readSpr).
'use strict';
var fs = require('fs'), zlib = require('zlib');

function readPng(strFile_a)
{
	var buf = fs.readFileSync(strFile_a), intAt = 8, intW = 0, intH = 0, intDepth = 0, intType = 0, arrIdat = [], arrPal = [], arrTrns = [];
	var strT = '', intLen = 0, raw = null, intBpp = 0, intStride = 0, out = null, intY = 0, intX = 0, intF = 0, prev = null, line = null, intA = 0, intB = 0, intC = 0, intP = 0;
	if (buf.toString('latin1', 1, 4) !== 'PNG') { throw new Error(strFile_a + ': not a PNG'); }
	while (intAt < buf.length)
	{
		intLen = buf.readUInt32BE(intAt); strT = buf.toString('latin1', intAt + 4, intAt + 8);
		var d = buf.slice(intAt + 8, intAt + 8 + intLen);
		if (strT === 'IHDR') { intW = d.readUInt32BE(0); intH = d.readUInt32BE(4); intDepth = d[8]; intType = d[9]; if (d[12]) { throw new Error('interlaced PNGs are not read'); } }
		else if (strT === 'PLTE') { arrPal = Array.prototype.slice.call(d); }
		else if (strT === 'tRNS') { arrTrns = Array.prototype.slice.call(d); }
		else if (strT === 'IDAT') { arrIdat.push(d); }
		intAt += 12 + intLen;
	}
	if (intDepth !== 8 && intType !== 3) { throw new Error('only 8-bit channels (or palette) PNGs are read'); }
	var intCh = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[intType];
	intBpp = Math.max(1, (intCh * intDepth) >> 3);
	intStride = (intW * intCh * intDepth + 7) >> 3;
	raw = zlib.inflateSync(Buffer.concat(arrIdat));
	out = { w: intW, h: intH, indexed: intType === 3, idx: new Uint8Array(intW * intH), rgba: Buffer.alloc(intW * intH * 4) };
	prev = Buffer.alloc(intStride);
	for (intY = 0; intY < intH; intY++)
	{
		intF = raw[intY * (intStride + 1)];
		line = Buffer.from(raw.slice(intY * (intStride + 1) + 1, (intY + 1) * (intStride + 1)));
		for (intX = 0; intX < intStride; intX++)
		{
			intA = intX >= intBpp ? line[intX - intBpp] : 0; intB = prev[intX]; intC = intX >= intBpp ? prev[intX - intBpp] : 0;
			if (intF === 1) { line[intX] = (line[intX] + intA) & 255; }
			else if (intF === 2) { line[intX] = (line[intX] + intB) & 255; }
			else if (intF === 3) { line[intX] = (line[intX] + ((intA + intB) >> 1)) & 255; }
			else if (intF === 4) { intP = intA + intB - intC; var pa = Math.abs(intP - intA), pb = Math.abs(intP - intB), pc = Math.abs(intP - intC); line[intX] = (line[intX] + ((pa <= pb && pa <= pc) ? intA : (pb <= pc ? intB : intC))) & 255; }
		}
		for (intX = 0; intX < intW; intX++)
		{
			var o = (intY * intW + intX) * 4, v = 0;
			if (intType === 3)
			{
				v = (line[(intX * intDepth) >> 3] >> (8 - intDepth - ((intX * intDepth) & 7))) & ((1 << intDepth) - 1);
				out.idx[intY * intW + intX] = v;
				out.rgba[o] = arrPal[v * 3] || 0; out.rgba[o + 1] = arrPal[v * 3 + 1] || 0; out.rgba[o + 2] = arrPal[v * 3 + 2] || 0; out.rgba[o + 3] = v < arrTrns.length ? arrTrns[v] : 255;
			}
			else if (intType === 6) { line.copy(out.rgba, o, intX * 4, intX * 4 + 4); }
			else if (intType === 2) { out.rgba[o] = line[intX * 3]; out.rgba[o + 1] = line[intX * 3 + 1]; out.rgba[o + 2] = line[intX * 3 + 2]; out.rgba[o + 3] = 255; }
			else if (intType === 4) { out.rgba[o] = out.rgba[o + 1] = out.rgba[o + 2] = line[intX * 2]; out.rgba[o + 3] = line[intX * 2 + 1]; }
			else { out.rgba[o] = out.rgba[o + 1] = out.rgba[o + 2] = line[intX]; out.rgba[o + 3] = 255; }
		}
		prev = line;
	}
	return out;
}

var a = process.argv.slice(2), opt = {}, arrPos = [];
a.forEach(function(x_a) { var m = x_a.match(/^--(\w+)=(.*)$/); if (m) { opt[m[1]] = m[2]; } else { arrPos.push(x_a); } });
if (arrPos.length < 4) { console.log('node tools/mkspr.js sheet.png W H out.spr [--frames=N] [--bpp=32|8|4|1] [--seq=1,2,-1] [--delay=N] [--hb=x,y,w,h]'); process.exit(1); }
var png = readPng(arrPos[0]), intW = parseInt(arrPos[1], 10), intH = parseInt(arrPos[2], 10), intBpp = parseInt(opt.bpp || '32', 10);
var intAcross = Math.floor(png.w / intW), intMax = intAcross * Math.floor(png.h / intH), intN = Math.min(intMax, parseInt(opt.frames || String(intMax), 10));
var arrSeq = opt.seq ? opt.seq.split(',').map(function(s_a) { return parseInt(s_a, 10); }) : [];
var arrHb = opt.hb ? opt.hb.split(',').map(function(s_a) { return parseInt(s_a, 10); }) : [0, 0, 0, 0];
if (!intW || !intH || intW > 255 || intH > 255 || !intN || intN > 255) { console.log('a frame is 1-255 pixels each way, 1-255 frames'); process.exit(1); }
if ([32, 8, 4, 1].indexOf(intBpp) < 0) { console.log('--bpp is 32, 8, 4 or 1'); process.exit(1); }
if (intBpp !== 32 && !png.indexed) { console.log('--bpp=' + intBpp + ' needs a palette-indexed PNG'); process.exit(1); }
var arrOut = [0x53, 0x50, 0x52, 1, intW, intH, intN, intBpp].concat(arrHb.slice(0, 4)).concat([parseInt(opt.delay || '1', 10) & 255, arrSeq.length]);
arrSeq.forEach(function(v_a) { arrOut.push(v_a & 255, (v_a >> 8) & 255); });
var arrFrames = [], intF = 0, intX = 0, intY = 0, intFx = 0, intFy = 0, bufF = null, intBit = 0;
for (intF = 0; intF < intN; intF++)
{
	intFx = (intF % intAcross) * intW; intFy = Math.floor(intF / intAcross) * intH;
	bufF = Buffer.alloc((intW * intH * intBpp + 7) >> 3);
	for (intY = 0; intY < intH; intY++)
	{
		for (intX = 0; intX < intW; intX++)
		{
			var intS = (intFy + intY) * png.w + intFx + intX, intD = intY * intW + intX;
			if (intBpp === 32) { png.rgba.copy(bufF, intD * 4, intS * 4, intS * 4 + 4); }
			else if (intBpp === 8) { bufF[intD] = png.idx[intS]; }
			else if (intBpp === 4) { bufF[intD >> 1] |= (png.idx[intS] & 15) << ((intD & 1) ? 0 : 4); }
			else { intBit = png.idx[intS] ? 1 : 0; bufF[intD >> 3] |= intBit << (7 - (intD & 7)); }
		}
	}
	arrFrames.push(bufF);
}
fs.writeFileSync(arrPos[3], Buffer.concat([Buffer.from(arrOut)].concat(arrFrames)));
console.log(arrPos[3] + ': ' + intN + ' frames of ' + intW + 'x' + intH + ' at ' + intBpp + ' bits, ' + (arrSeq.length ? 'sequence ' + arrSeq.join(',') : 'frames in order, looping'));
