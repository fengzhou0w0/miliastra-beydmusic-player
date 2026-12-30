(() => {
  'use strict';

  // Pure-JS Wwise RIFF Vorbis (0xFFFF, 66-byte fmt, external aoTuV 6.03 codebooks, mod_packets)
  // to standard Ogg Vorbis remuxer with exact revorb granule positions. Zero dependencies.

  let cachedCodebooks = null;

  // Standard Ogg CRC-32 table (polynomial 0x04c11db7, MSB-first, non-reflected)
  const OGG_CRC_TABLE = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let r = (i << 24) >>> 0;
    for (let j = 0; j < 8; j++) {
      r = (r & 0x80000000) ? (((r << 1) ^ 0x04c11db7) >>> 0) : ((r << 1) >>> 0);
    }
    OGG_CRC_TABLE[i] = r >>> 0;
  }

  function oggCrc(bytes, len) {
    let crc = 0;
    for (let i = 0; i < len; i++) {
      crc = ((crc << 8) ^ OGG_CRC_TABLE[((crc >>> 24) ^ bytes[i]) & 0xff]) >>> 0;
    }
    return crc >>> 0;
  }

  function ilog(v) {
    let ret = 0;
    while (v > 0) {
      ret++;
      v >>>= 1;
    }
    return ret;
  }

  function mapType1Quantvals(entries, dimensions) {
    if (!Number.isInteger(entries) || entries <= 0 || !Number.isInteger(dimensions) || dimensions <= 0) {
      throw new Error('Invalid codebook lookup1 entries/dimensions');
    }
    let vals = Math.floor(Math.pow(entries, 1.0 / dimensions));
    if (vals < 1) vals = 1;
    for (let iter = 0; iter < 64; iter++) {
      let acc = 1;
      let acc1 = 1;
      for (let i = 0; i < dimensions; i++) {
        acc *= vals;
        acc1 *= vals + 1;
      }
      if (acc <= entries && acc1 > entries) return vals;
      if (acc > entries) vals--;
      else vals++;
      if (vals < 1) return 1;
    }
    throw new Error('Failed to compute lookup1 quantvals');
  }

  function getCodebooks() {
    if (cachedCodebooks) return cachedCodebooks;
    const b64 = window.WW2OGG_CODEBOOKS_B64;
    if (!b64) throw new Error('Missing WW2OGG_CODEBOOKS_B64');
    let raw;
    if (typeof atob === 'function') {
      const binStr = atob(b64);
      raw = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) raw[i] = binStr.charCodeAt(i);
    } else {
      raw = new Uint8Array(Buffer.from(b64, 'base64'));
    }
    const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    const offsetOffset = dv.getUint32(raw.byteLength - 4, true);
    const count = Math.floor((raw.byteLength - offsetOffset) / 4);
    const offsets = new Uint32Array(count);
    for (let i = 0; i < count; i++) {
      offsets[i] = dv.getUint32(offsetOffset + i * 4, true);
    }
    cachedCodebooks = { data: raw, offsets, offsetOffset, count };
    return cachedCodebooks;
  }

  class BitReader {
    constructor(bytes, startByte = 0) {
      this.bytes = bytes;
      this.bytePos = startByte;
      this.bitPos = 0;
      this.totalBits = 0;
    }
    read(n) {
      if (n <= 0) return 0;
      let val = 0;
      for (let i = 0; i < n; i++) {
        if (this.bytePos >= this.bytes.length) {
          throw new Error('Unexpected EOF in WEM bitstream');
        }
        const bit = (this.bytes[this.bytePos] >>> this.bitPos) & 1;
        val |= (bit << i);
        this.bitPos++;
        this.totalBits++;
        if (this.bitPos === 8) {
          this.bitPos = 0;
          this.bytePos++;
        }
      }
      return val >>> 0;
    }
  }

  class BitWriter {
    constructor(cap = 1024) {
      this.buf = new Uint8Array(cap);
      this.bytePos = 0;
      this.bitPos = 0;
    }
    ensure(extraBytes) {
      const need = this.bytePos + extraBytes;
      if (need <= this.buf.length) return;
      let ncap = this.buf.length * 2;
      while (ncap < need) ncap *= 2;
      const nb = new Uint8Array(ncap);
      nb.set(this.buf);
      this.buf = nb;
    }
    write(val, n) {
      let v = val >>> 0;
      for (let i = 0; i < n; i++) {
        this.ensure(2);
        if (v & 1) {
          this.buf[this.bytePos] |= (1 << this.bitPos);
        }
        v >>>= 1;
        this.bitPos++;
        if (this.bitPos === 8) {
          this.bitPos = 0;
          this.bytePos++;
        }
      }
    }
    writeBytes(arr, offset = 0, len = arr.length - offset) {
      if (this.bitPos === 0 && typeof arr.subarray === 'function') {
        this.ensure(len);
        this.buf.set(arr.subarray(offset, offset + len), this.bytePos);
        this.bytePos += len;
        return;
      }
      for (let i = 0; i < len; i++) {
        this.write(arr[offset + i], 8);
      }
    }
    finish() {
      const len = this.bytePos + (this.bitPos > 0 ? 1 : 0);
      return this.buf.subarray(0, len);
    }
  }

  class OggWriter {
    constructor(serial = 1) {
      this.serial = serial >>> 0;
      this.seq = 0;
      this.pages = [];
      this.totalBytes = 0;
      this.pktChunks = [];
      this.segTable = [];
      this.bufferedBytes = 0;
    }
    addPacket(bytes, granule, bos = false, eos = false, forceFlush = false) {
      const len = bytes.length;
      const copy = new Uint8Array(len);
      copy.set(bytes);
      this.pktChunks.push(copy);
      this.bufferedBytes += len;

      let rem = len;
      while (rem >= 255) {
        this.segTable.push(255);
        rem -= 255;
      }
      this.segTable.push(rem);

      if (forceFlush || eos || this.segTable.length >= 200 || this.bufferedBytes >= 4096) {
        this.flushPage(granule, bos, eos);
      }
    }
    flushPage(granule, bos = false, eos = false) {
      if (this.segTable.length === 0) return;
      // Split if segTable exceeds 255 segments (rare for single huge packet)
      let segIdx = 0;
      let chunkIdx = 0;
      let chunkOff = 0;
      let isFirst = true;

      while (segIdx < this.segTable.length) {
        const segCount = Math.min(255, this.segTable.length - segIdx);
        let bodyLen = 0;
        for (let i = 0; i < segCount; i++) bodyLen += this.segTable[segIdx + i];
        const isLast = (segIdx + segCount >= this.segTable.length);

        const page = new Uint8Array(27 + segCount + bodyLen);
        const dv = new DataView(page.buffer);
        // Capture pattern 'OggS'
        page[0] = 0x4f; page[1] = 0x67; page[2] = 0x67; page[3] = 0x53;
        page[4] = 0; // version
        let hdrType = 0;
        if (!isFirst) hdrType |= 0x01; // continued
        if (isFirst && bos) hdrType |= 0x02;
        if (isLast && eos) hdrType |= 0x04;
        page[5] = hdrType;

        const g = isLast ? granule : -1;
        if (g < 0) {
          dv.setUint32(6, 0xffffffff, true);
          dv.setUint32(10, 0xffffffff, true);
        } else {
          const lo = g >>> 0;
          const hi = Math.floor(g / 4294967296) >>> 0;
          dv.setUint32(6, lo, true);
          dv.setUint32(10, hi, true);
        }
        dv.setUint32(14, this.serial, true);
        dv.setUint32(18, this.seq++, true);
        dv.setUint32(22, 0, true); // CRC placeholder
        page[26] = segCount;
        for (let i = 0; i < segCount; i++) page[27 + i] = this.segTable[segIdx + i];

        let wp = 27 + segCount;
        let left = bodyLen;
        while (left > 0 && chunkIdx < this.pktChunks.length) {
          const c = this.pktChunks[chunkIdx];
          const avail = c.length - chunkOff;
          const take = Math.min(avail, left);
          page.set(c.subarray(chunkOff, chunkOff + take), wp);
          wp += take;
          left -= take;
          chunkOff += take;
          if (chunkOff >= c.length) {
            chunkIdx++;
            chunkOff = 0;
          }
        }

        const crc = oggCrc(page, page.length);
        dv.setUint32(22, crc, true);
        this.pages.push(page);
        this.totalBytes += page.length;
        segIdx += segCount;
        isFirst = false;
      }

      this.pktChunks = [];
      this.segTable = [];
      this.bufferedBytes = 0;
    }
    toUint8Array() {
      const out = new Uint8Array(this.totalBytes);
      let pos = 0;
      for (const p of this.pages) {
        out.set(p, pos);
        pos += p.length;
      }
      return out;
    }
  }

  function rebuildCodebook(cbId, bw) {
    const cbl = getCodebooks();
    if (cbId < 0 || cbId >= cbl.count) throw new Error('Invalid codebook id: ' + cbId);
    const start = cbl.offsets[cbId];
    const br = new BitReader(cbl.data, start);

    const dimensions = br.read(4);
    const entries = br.read(14);
    bw.write(0x564342, 24);
    bw.write(dimensions, 16);
    bw.write(entries, 24);

    const ordered = br.read(1);
    bw.write(ordered, 1);
    if (ordered) {
      const initialLen = br.read(5);
      bw.write(initialLen, 5);
      let curEntry = 0;
      while (curEntry < entries) {
        const bits = ilog(entries - curEntry);
        const num = br.read(bits);
        bw.write(num, bits);
        curEntry += num;
      }
      if (curEntry > entries) throw new Error('Codebook ordered entry overflow');
    } else {
      const cwLenBits = br.read(3);
      const sparse = br.read(1);
      if (cwLenBits === 0 || cwLenBits > 5) throw new Error('Invalid codeword length bits: ' + cwLenBits);
      bw.write(sparse, 1);
      for (let i = 0; i < entries; i++) {
        let present = 1;
        if (sparse) {
          present = br.read(1);
          bw.write(present, 1);
        }
        if (present) {
          const cwLen = br.read(cwLenBits);
          bw.write(cwLen, 5);
        }
      }
    }

    const lookupType = br.read(1);
    bw.write(lookupType, 4);
    if (lookupType === 1) {
      bw.write(br.read(32), 32); // min
      bw.write(br.read(32), 32); // max
      const valLen = br.read(4);
      bw.write(valLen, 4);
      bw.write(br.read(1), 1); // seq flag
      const qvals = mapType1Quantvals(entries, dimensions);
      for (let i = 0; i < qvals; i++) {
        bw.write(br.read(valLen + 1), valLen + 1);
      }
    } else if (lookupType !== 0) {
      throw new Error('Unexpected lookup type: ' + lookupType);
    }
  }

  function readAscii(bytes, off, len) {
    let s = '';
    for (let i = 0; i < len; i++) s += String.fromCharCode(bytes[off + i]);
    return s;
  }

  function convertWemToOgg(arrayBuffer) {
    const bytes = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes.length < 44 || readAscii(bytes, 0, 4) !== 'RIFF' || readAscii(bytes, 8, 4) !== 'WAVE') {
      throw new Error('Not a valid RIFF/WAVE file');
    }

    const riffSize = Math.min(bytes.length, dv.getUint32(4, true) + 8);
    let fmtOff = -1, fmtSize = 0, vorbOff = -1, vorbSize = -1, dataOff = -1, dataSize = 0;
    let pos = 12;
    while (pos + 8 <= riffSize) {
      const cid = readAscii(bytes, pos, 4);
      const csz = dv.getUint32(pos + 4, true);
      if (cid === 'fmt ') { fmtOff = pos + 8; fmtSize = csz; }
      else if (cid === 'vorb') { vorbOff = pos + 8; vorbSize = csz; }
      else if (cid === 'data') { dataOff = pos + 8; dataSize = csz; }
      pos += 8 + csz + (csz & 1);
    }

    if (fmtOff < 0 || dataOff < 0) throw new Error('Missing fmt or data chunk');
    if (fmtSize < 12 || fmtOff + 12 > bytes.length || dataOff + dataSize > bytes.length) {
      throw new Error('Truncated fmt or data chunk');
    }
    const codec = dv.getUint16(fmtOff, true);
    if (codec !== 0xffff) throw new Error('Not Wwise Vorbis (0xFFFF): 0x' + codec.toString(16));
    const channels = dv.getUint16(fmtOff + 2, true);
    const sampleRate = dv.getUint32(fmtOff + 4, true);
    const avgBps = dv.getUint32(fmtOff + 8, true);
    if (channels < 1 || channels > 8 || sampleRate < 1000 || sampleRate > 192000) {
      throw new Error('Invalid Wwise Vorbis audio parameters');
    }

    if (vorbOff < 0 && fmtSize === 0x42) {
      vorbOff = fmtOff + 0x18;
    } else if (vorbOff < 0) {
      throw new Error('Unsupported Wwise Vorbis fmt size: ' + fmtSize);
    }

    const noGranule = (vorbSize === -1 || vorbSize === 0x2a);
    const minVorbLen = noGranule ? 0x2a : 0x2c;
    if (vorbOff + minVorbLen > bytes.length) {
      throw new Error('Truncated vorb chunk');
    }
    const sampleCount = dv.getUint32(vorbOff, true);
    let modPackets = false;
    let setupPktOff = 0, firstAudioOff = 0, bs0 = 0, bs1 = 0;

    if (noGranule) {
      const modSignal = dv.getUint32(vorbOff + 4, true);
      if (modSignal !== 0x4a && modSignal !== 0x4b && modSignal !== 0x69 && modSignal !== 0x70) {
        modPackets = true;
      }
      setupPktOff = dv.getUint32(vorbOff + 0x10, true);
      firstAudioOff = dv.getUint32(vorbOff + 0x14, true);
      bs0 = bytes[vorbOff + 0x28];
      bs1 = bytes[vorbOff + 0x29];
    } else {
      setupPktOff = dv.getUint32(vorbOff + 0x18, true);
      firstAudioOff = dv.getUint32(vorbOff + 0x1c, true);
      const uidPos = (vorbSize === 0x32 || vorbSize === 0x34) ? (vorbOff + 0x2c) : (vorbOff + 0x24);
      if (uidPos + 6 > bytes.length) {
        throw new Error('Truncated vorb blocksize header');
      }
      bs0 = bytes[uidPos + 4];
      bs1 = bytes[uidPos + 5];
    }
    if (dataOff + setupPktOff + (noGranule ? 2 : 6) > bytes.length || dataOff + firstAudioOff > bytes.length) {
      throw new Error('Invalid WEM packet offsets');
    }

    const ogg = new OggWriter(1);

    // 1. Identification header (Page 0, BOS)
    {
      const bw = new BitWriter(64);
      bw.write(1, 8);
      bw.writeBytes([0x76, 0x6f, 0x72, 0x62, 0x69, 0x73], 0, 6); // 'vorbis'
      bw.write(0, 32); // version
      bw.write(channels, 8);
      bw.write(sampleRate, 32);
      bw.write(0, 32); // max bitrate
      bw.write(avgBps * 8, 32); // nominal bitrate
      bw.write(0, 32); // min bitrate
      bw.write(bs0, 4);
      bw.write(bs1, 4);
      bw.write(1, 1); // framing
      ogg.addPacket(bw.finish(), 0, true, false, true);
    }

    // 2. Comment header (Page 1)
    {
      const vendor = 'ww2ogg-js';
      const bw = new BitWriter(64);
      bw.write(3, 8);
      bw.writeBytes([0x76, 0x6f, 0x72, 0x62, 0x69, 0x73], 0, 6);
      bw.write(vendor.length, 32);
      for (let i = 0; i < vendor.length; i++) bw.write(vendor.charCodeAt(i), 8);
      bw.write(0, 32); // user comment count
      bw.write(1, 1); // framing
      ogg.addPacket(bw.finish(), 0, false, false, true);
    }

    // 3. Setup header (Page 2)
    const modeBlockflag = [];
    let modeBits = 0;
    {
      const bw = new BitWriter(4096);
      bw.write(5, 8);
      bw.writeBytes([0x76, 0x6f, 0x72, 0x62, 0x69, 0x73], 0, 6);

      const pktHdrSize = noGranule ? 2 : 6;
      const setupPos = dataOff + setupPktOff;
      const setupSize = dv.getUint16(setupPos, true);
      const ss = new BitReader(bytes, setupPos + pktHdrSize);

      const codebookCountLess1 = ss.read(8);
      const codebookCount = codebookCountLess1 + 1;
      bw.write(codebookCountLess1, 8);
      for (let i = 0; i < codebookCount; i++) {
        rebuildCodebook(ss.read(10), bw);
      }

      // Time domain transforms placeholder
      bw.write(0, 6);
      bw.write(0, 16);

      // Floors
      const floorCountLess1 = ss.read(6);
      const floorCount = floorCountLess1 + 1;
      bw.write(floorCountLess1, 6);
      for (let i = 0; i < floorCount; i++) {
        bw.write(1, 16); // floor type 1
        const partitions = ss.read(5);
        bw.write(partitions, 5);
        const partClass = new Uint32Array(partitions);
        let maxClass = 0;
        for (let j = 0; j < partitions; j++) {
          const c = ss.read(4);
          bw.write(c, 4);
          partClass[j] = c;
          if (c > maxClass) maxClass = c;
        }
        const classDims = new Uint32Array(maxClass + 1);
        for (let j = 0; j <= maxClass; j++) {
          const dimLess1 = ss.read(3);
          bw.write(dimLess1, 3);
          classDims[j] = dimLess1 + 1;
          const subclasses = ss.read(2);
          bw.write(subclasses, 2);
          if (subclasses !== 0) {
            bw.write(ss.read(8), 8); // masterbook
          }
          const scCount = 1 << subclasses;
          for (let k = 0; k < scCount; k++) {
            bw.write(ss.read(8), 8); // subclass book + 1
          }
        }
        bw.write(ss.read(2), 2); // multiplier - 1
        const rangebits = ss.read(4);
        bw.write(rangebits, 4);
        for (let j = 0; j < partitions; j++) {
          const dims = classDims[partClass[j]];
          for (let k = 0; k < dims; k++) {
            bw.write(ss.read(rangebits), rangebits);
          }
        }
      }

      // Residues
      const resCountLess1 = ss.read(6);
      const resCount = resCountLess1 + 1;
      bw.write(resCountLess1, 6);
      for (let i = 0; i < resCount; i++) {
        const resType = ss.read(2);
        bw.write(resType, 16);
        bw.write(ss.read(24), 24); // begin
        bw.write(ss.read(24), 24); // end
        bw.write(ss.read(24), 24); // partition size - 1
        const classLess1 = ss.read(6);
        const classCount = classLess1 + 1;
        bw.write(classLess1, 6);
        bw.write(ss.read(8), 8); // classbook
        const cascade = new Uint32Array(classCount);
        for (let j = 0; j < classCount; j++) {
          const low = ss.read(3);
          bw.write(low, 3);
          const bitflag = ss.read(1);
          bw.write(bitflag, 1);
          let high = 0;
          if (bitflag) {
            high = ss.read(5);
            bw.write(high, 5);
          }
          cascade[j] = high * 8 + low;
        }
        for (let j = 0; j < classCount; j++) {
          for (let k = 0; k < 8; k++) {
            if (cascade[j] & (1 << k)) {
              bw.write(ss.read(8), 8);
            }
          }
        }
      }

      // Mappings
      const mapCountLess1 = ss.read(6);
      const mapCount = mapCountLess1 + 1;
      bw.write(mapCountLess1, 6);
      for (let i = 0; i < mapCount; i++) {
        bw.write(0, 16); // mapping type 0
        const submapsFlag = ss.read(1);
        bw.write(submapsFlag, 1);
        let submaps = 1;
        if (submapsFlag) {
          const subLess1 = ss.read(4);
          bw.write(subLess1, 4);
          submaps = subLess1 + 1;
        }
        const polarFlag = ss.read(1);
        bw.write(polarFlag, 1);
        if (polarFlag) {
          const stepsLess1 = ss.read(8);
          bw.write(stepsLess1, 8);
          const chBits = ilog(channels - 1);
          for (let j = 0; j <= stepsLess1; j++) {
            bw.write(ss.read(chBits), chBits);
            bw.write(ss.read(chBits), chBits);
          }
        }
        bw.write(ss.read(2), 2); // reserved
        if (submaps > 1) {
          for (let j = 0; j < channels; j++) bw.write(ss.read(4), 4);
        }
        for (let j = 0; j < submaps; j++) {
          bw.write(ss.read(8), 8); // time config
          bw.write(ss.read(8), 8); // floor number
          bw.write(ss.read(8), 8); // residue number
        }
      }

      // Modes
      const modeCountLess1 = ss.read(6);
      const modeCount = modeCountLess1 + 1;
      bw.write(modeCountLess1, 6);
      modeBits = ilog(modeCount - 1);
      for (let i = 0; i < modeCount; i++) {
        const bf = ss.read(1);
        bw.write(bf, 1);
        modeBlockflag.push(bf !== 0);
        bw.write(0, 16); // windowtype
        bw.write(0, 16); // transformtype
        bw.write(ss.read(8), 8); // mapping
      }
      bw.write(1, 1); // framing

      ogg.addPacket(bw.finish(), 0, false, false, true);
      if (Math.ceil(ss.totalBits / 8) !== setupSize) {
        throw new Error('Setup packet size mismatch');
      }
    }

    // 4. Audio packets with running revorb granule positions
    const pktHdrSize = noGranule ? 2 : 6;
    const dataEnd = Math.min(bytes.length, dataOff + dataSize);
    const shortBs = 1 << bs0;
    const longBs = 1 << bs1;
    let offset = dataOff + firstAudioOff;
    let prevBlockflag = false;
    let prevBs = 0;
    let granule = 0;
    let pktIdx = 0;

    while (offset + pktHdrSize <= dataEnd) {
      const pSize = dv.getUint16(offset, true);
      const pOff = offset + pktHdrSize;
      const nextOff = pOff + pSize;
      if (nextOff > dataEnd) break;
      const isEos = (nextOff + pktHdrSize > dataEnd);

      let pktOut;
      let curMode = 0;
      if (modPackets && pSize > 0) {
        const ss = new BitReader(bytes, pOff);
        curMode = ss.read(modeBits);
        const rem = ss.read(8 - modeBits);
        const curLong = Boolean(modeBlockflag[curMode]);

        let nextLong = false;
        if (curLong && nextOff + pktHdrSize <= dataEnd) {
          const nextSize = dv.getUint16(nextOff, true);
          if (nextSize > 0 && nextOff + pktHdrSize + 1 <= dataEnd) {
            const ns = new BitReader(bytes, nextOff + pktHdrSize);
            nextLong = Boolean(modeBlockflag[ns.read(modeBits)]);
          }
        }

        const bw = new BitWriter(pSize + 2);
        bw.write(0, 1); // audio packet type
        bw.write(curMode, modeBits);
        if (curLong) {
          bw.write(prevBlockflag ? 1 : 0, 1);
          bw.write(nextLong ? 1 : 0, 1);
        }
        bw.write(rem, 8 - modeBits);
        if (pSize > 1) bw.writeBytes(bytes, pOff + 1, pSize - 1);
        pktOut = bw.finish();
        prevBlockflag = curLong;
      } else {
        pktOut = bytes.subarray(pOff, pOff + pSize);
        if (pSize > 0 && modeBits > 0) {
          curMode = (pktOut[0] >>> 1) & ((1 << modeBits) - 1);
        }
      }

      const curBs = modeBlockflag[curMode] ? longBs : shortBs;
      if (pktIdx > 0) granule += (prevBs + curBs) >>> 2;
      prevBs = curBs;
      pktIdx++;

      const emitGranule = (isEos && sampleCount > 0 && granule > sampleCount) ? sampleCount : granule;
      ogg.addPacket(pktOut, emitGranule, false, isEos, false);
      offset = nextOff;
    }

    return ogg.toUint8Array();
  }

  window.Ww2Ogg = { convertWemToOgg };
})();
