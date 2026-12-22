import { nodeFs } from "./cep";

export interface SilenceRange {
  start: number;
  end: number;
  duration: number;
}

export interface WaveformData {
  dbBins: number[];
  binMs: number;
  durationSec: number;
}

/**
 * Streaming WAV reader -> blended peak/RMS dBFS bins (no full-file RAM load).
 */
export function parseWavWaveform(wavPath: string, binMs = 20): WaveformData {
  if (!nodeFs || !nodeFs.existsSync(wavPath)) {
    throw new Error("WAV file not found");
  }
  const fd = nodeFs.openSync(wavPath, "r");
  try {
    const stat = nodeFs.fstatSync(fd);
    const fileSize: number = stat.size;
    if (fileSize < 44) throw new Error("Invalid WAV header");

    const hdr = Buffer.alloc(Math.min(fileSize, 65536));
    nodeFs.readSync(fd, hdr, 0, hdr.length, 0);
    if (hdr.toString("ascii", 0, 4) !== "RIFF") throw new Error("Not a RIFF WAV file");

    let pos = 12;
    let channels = 1;
    let sampleRate = 48000;
    let bitsPerSample = 16;
    let audioFormat = 1;
    let dataOffset = -1;
    let dataSize = 0;

    while (pos + 8 <= hdr.length) {
      const id = hdr.toString("ascii", pos, pos + 4);
      const size = hdr.readUInt32LE(pos + 4);
      if (id === "fmt ") {
        audioFormat = hdr.readUInt16LE(pos + 8);
        channels = hdr.readUInt16LE(pos + 10);
        sampleRate = hdr.readUInt32LE(pos + 12);
        bitsPerSample = hdr.readUInt16LE(pos + 22);
      } else if (id === "data") {
        dataOffset = pos + 8;
        dataSize = Math.min(size, fileSize - dataOffset);
        break;
      }
      pos += 8 + size + (size % 2);
    }

    if (dataOffset < 0 || dataSize <= 0) throw new Error("WAV data chunk missing");

    const bytesPerSample = Math.max(1, bitsPerSample / 8);
    const frameSize = bytesPerSample * channels;
    const totalFrames = Math.floor(dataSize / frameSize);
    const framesPerBin = Math.max(1, Math.floor((sampleRate * binMs) / 1000));
    const durationSec = totalFrames / sampleRate;

    const dbBins: number[] = [];
    const chunkFrames = Math.max(framesPerBin, 16384);
    const buf = Buffer.alloc(chunkFrames * frameSize);

    let readBytes = 0;
    let binPeak = 0;
    let binSumSq = 0;
    let binCount = 0;

    while (readBytes < dataSize) {
      const toRead = Math.min(buf.length, dataSize - readBytes);
      const got = nodeFs.readSync(fd, buf, 0, toRead, dataOffset + readBytes);
      if (got <= 0) break;
      const frames = Math.floor(got / frameSize);

      for (let i = 0; i < frames; i++) {
        const off = i * frameSize;
        let sample = 0;
        if (audioFormat === 3 && bitsPerSample === 32) {
          sample = Math.abs(buf.readFloatLE(off));
        } else if (bitsPerSample === 16) {
          sample = Math.abs(buf.readInt16LE(off)) / 32768;
        } else if (bitsPerSample === 24) {
          const b0 = buf[off];
          const b1 = buf[off + 1];
          const b2 = buf[off + 2];
          let v = b0 | (b1 << 8) | (b2 << 16);
          if (v & 0x800000) v |= ~0xffffff;
          sample = Math.abs(v) / 8388608;
        } else {
          sample = Math.abs(buf[off] - 128) / 128;
        }
        if (sample > binPeak) binPeak = sample;
        binSumSq += sample * sample;
        binCount++;

        if (binCount >= framesPerBin) {
          const rms = Math.sqrt(binSumSq / binCount);
          const blended = binPeak * 0.85 + rms * 0.15;
          const db = blended > 1e-6 ? 20 * Math.log10(blended) : -70;
          dbBins.push(Math.max(-70, Math.min(0, Math.round(db * 10) / 10)));
          binPeak = 0;
          binSumSq = 0;
          binCount = 0;
        }
      }
      readBytes += got;
    }

    return { dbBins, binMs, durationSec };
  } finally {
    nodeFs.closeSync(fd);
  }
}

export function computeSilences(
  waveform: WaveformData,
  thresholdDb: number,
  minSilenceMs: number,
  padBeforeMs: number,
  padAfterMs: number,
  offsetSec = 0
): SilenceRange[] {
  const { dbBins, binMs, durationSec } = waveform;
  if (!dbBins.length) return [];

  const minBins = Math.max(1, Math.round(minSilenceMs / binMs));
  const raw: SilenceRange[] = [];
  let runStart = -1;

  for (let i = 0; i < dbBins.length; i++) {
    const isSilent = dbBins[i] <= thresholdDb;
    if (isSilent && runStart < 0) {
      runStart = i;
    } else if (!isSilent && runStart >= 0) {
      if (i - runStart >= minBins) {
        const s = (runStart * binMs) / 1000 + padAfterMs / 1000;
        const e = (i * binMs) / 1000 - padBeforeMs / 1000;
        if (e - s > 0.08) {
          raw.push({
            start: Math.round((offsetSec + s) * 1000) / 1000,
            end: Math.round((offsetSec + e) * 1000) / 1000,
            duration: Math.round((e - s) * 1000) / 1000,
          });
        }
      }
      runStart = -1;
    }
  }

  if (runStart >= 0 && dbBins.length - runStart >= minBins) {
    const s = (runStart * binMs) / 1000 + padAfterMs / 1000;
    const e = durationSec - padBeforeMs / 1000;
    if (e - s > 0.08) {
      raw.push({
        start: Math.round((offsetSec + s) * 1000) / 1000,
        end: Math.round((offsetSec + e) * 1000) / 1000,
        duration: Math.round((e - s) * 1000) / 1000,
      });
    }
  }

  return raw;
}

export function autoThresholdDb(waveform: WaveformData): number {
  const { dbBins } = waveform;
  if (!dbBins.length) return -35;
  const sorted = [...dbBins].sort((a, b) => a - b);
  const p20 = sorted[Math.floor(sorted.length * 0.2)];
  const p75 = sorted[Math.floor(sorted.length * 0.75)];
  const mid = p20 + (p75 - p20) * 0.3;
  return Math.round(Math.max(-55, Math.min(-18, mid)));
}
