"""内存 PCM/WAV 与 FLAC 编解码，包括 STREAMINFO、Rice、CRC 和回读。"""
import hashlib
import io
import struct
import wave

import numpy as np

SR = 48000
BITS = 16
BLOCK_SIZE = 4096

# ---------------------------------------------------------------------------
# WAV（16-bit PCM，内存）——"由 WAV 转换而来"的中间格式
# ---------------------------------------------------------------------------
def _quantize_channel(samples):
    x = np.asarray(samples, dtype=np.float64)
    return np.clip(np.round(x * 32767.0), -32768, 32767).astype(np.int16)


def to_wav_bytes(channels):
    """channels = [L, R]（np 数组）→ 16-bit 立体声内存 WAV。"""
    quantized = [_quantize_channel(ch) for ch in channels]
    count = len(quantized[0])
    interleaved = np.empty(count * len(quantized), dtype=np.int16)
    for index, channel in enumerate(quantized):
        interleaved[index::len(quantized)] = channel
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as w:
        w.setnchannels(len(quantized))
        w.setsampwidth(BITS // 8)
        w.setframerate(SR)
        w.writeframes(interleaved.tobytes())
    return buf.getvalue()


def wav_to_pcm(wav_bytes):
    """读回 WAV，返回交错 PCM（L,R,L,R...）整型列表。"""
    with wave.open(io.BytesIO(wav_bytes), 'rb') as w:
        if w.getsampwidth() != 2 or w.getframerate() != SR or w.getnchannels() not in (1, 2):
            raise ValueError('unexpected WAV format')
        raw = w.readframes(w.getnframes())
    return list(struct.unpack('<%dh' % (len(raw) // 2), raw))


# ---------------------------------------------------------------------------
# 极简 FLAC 编码器（STREAMINFO + FIXED 子帧 + Rice 编码，独立声道 16-bit）
# ---------------------------------------------------------------------------
class BitWriter:
    __slots__ = ('_acc', '_nbits', '_out')

    def __init__(self):
        self._acc = 0
        self._nbits = 0
        self._out = bytearray()

    def write(self, value, bits):
        if bits <= 0:
            return
        if not (0 <= value < (1 << bits)):
            raise ValueError('bit field overflow: %r/%d' % (value, bits))
        self._acc = (self._acc << bits) | value
        self._nbits += bits
        while self._nbits >= 8:
            self._nbits -= 8
            self._out.append((self._acc >> self._nbits) & 0xFF)
        self._acc &= (1 << self._nbits) - 1

    def write_unary(self, quotient):
        while quotient >= 32:
            self.write(0, 32)
            quotient -= 32
        self.write(0, quotient)
        self.write(1, 1)

    def align(self):
        if self._nbits:
            self.write(0, 8 - self._nbits)

    def to_bytes(self):
        self.align()
        return bytes(self._out)


class BitReader:
    __slots__ = ('_data', '_bitpos')

    def __init__(self, data, byte_offset):
        self._data = data
        self._bitpos = byte_offset * 8

    def read(self, bits):
        value = 0
        for _ in range(bits):
            byte = self._data[self._bitpos >> 3]
            value = (value << 1) | ((byte >> (7 - (self._bitpos & 7))) & 1)
            self._bitpos += 1
        return value

    def read_signed(self, bits):
        value = self.read(bits)
        return value - (1 << bits) if value >= (1 << (bits - 1)) else value

    def read_unary(self):
        count = 0
        while self.read(1) == 0:
            count += 1
        return count

    def align(self):
        while self._bitpos & 7:
            if self.read(1) != 0:
                raise ValueError('non-zero frame padding')
        return self._bitpos >> 3


def crc8(data):
    crc = 0
    for byte in data:
        crc ^= byte
        for _ in range(8):
            crc = ((crc << 1) ^ 0x07) if (crc & 0x80) else (crc << 1)
            crc &= 0xFF
    return crc


def crc16(data):
    crc = 0
    for byte in data:
        crc ^= byte << 8
        for _ in range(8):
            crc = ((crc << 1) ^ 0x8005) if (crc & 0x8000) else (crc << 1)
            crc &= 0xFFFF
    return crc


def _utf8_uint(value):
    """FLAC 帧号/样本号的 UTF-8 风格编码（1–6 字节）。"""
    if value < 0:
        raise ValueError('negative coded number')
    if value < 0x80:
        return bytes([value])
    for n in range(2, 7):
        if value < (1 << (5 * n + 1)):
            break
    out = [0] * n
    rem = value
    for k in range(n - 1, 0, -1):
        out[k] = 0x80 | (rem & 0x3F)
        rem >>= 6
    out[0] = ((0xFF << (8 - n)) & 0xFF) | rem
    return bytes(out)


def _fixed_residual(samples, order):
    if order == 0:
        return list(samples)
    out = []
    for i in range(order, len(samples)):
        if order == 1:
            r = samples[i] - samples[i - 1]
        elif order == 2:
            r = samples[i] - 2 * samples[i - 1] + samples[i - 2]
        elif order == 3:
            r = samples[i] - 3 * samples[i - 1] + 3 * samples[i - 2] - samples[i - 3]
        else:
            r = (samples[i] - 4 * samples[i - 1] + 6 * samples[i - 2]
                 - 4 * samples[i - 3] + samples[i - 4])
        out.append(r)
    return out


def _fold(residual):
    return [2 * r if r >= 0 else -2 * r - 1 for r in residual]


def _best_rice_k(folded):
    best_k, best_cost = 0, None
    for k in range(15):
        cost = sum((u >> k) + 1 + k for u in folded)
        if best_cost is None or cost < best_cost:
            best_k, best_cost = k, cost
    return best_k, best_cost


def _choose_subframe(samples):
    """在 constant / verbatim / FIXED 0–4 中选估算位数最小者。"""
    if len(samples) > 4 and all(v == samples[0] for v in samples):
        return ('constant', samples[0], None, None)
    best = ('verbatim', None, None, len(samples) * BITS)
    for order in range(5):
        if len(samples) <= order:
            continue
        folded = _fold(_fixed_residual(samples, order))
        k, cost = _best_rice_k(folded)
        bits = 8 + order * BITS + 10 + cost
        if bits < best[3]:
            best = ('fixed', order, k, bits)
    return best


def _write_subframe(bw, samples):
    kind, order, k, _ = _choose_subframe(samples)
    bw.write(0, 1)  # zero padding bit
    if kind == 'constant':
        bw.write(0b000000, 6)
        bw.write(0, 1)  # wasted bits
        bw.write(samples[0] & 0xFFFF, BITS)
        return
    if kind == 'verbatim':
        bw.write(0b000001, 6)
        bw.write(0, 1)
        for sample in samples:
            bw.write(sample & 0xFFFF, BITS)
        return
    bw.write(0b001000 | order, 6)
    bw.write(0, 1)
    for warmup in samples[:order]:
        bw.write(warmup & 0xFFFF, BITS)
    bw.write(0b00, 2)  # Rice 4-bit 参数
    bw.write(0, 4)     # partition order 0
    bw.write(k, 4)
    for u in _fold(_fixed_residual(samples, order)):
        bw.write_unary(u >> k)
        if k:
            bw.write(u & ((1 << k) - 1), k)


def encode_frame(channels, frame_index):
    count = len(channels)
    block = len(channels[0])
    header = bytearray()
    header += b'\xff\xf8'                 # sync + reserved 0 + fixed blocking
    header.append(0x7A)                    # block size code 0111, sample rate 1010 (48k)
    header.append((count - 1) << 4 | 0b100 << 1)   # 声道分配 + 16-bit + reserved
    header += _utf8_uint(frame_index)
    header += (block - 1).to_bytes(2, 'big')
    header.append(crc8(header))
    bw = BitWriter()
    for byte in header:
        bw.write(byte, 8)
    for channel in channels:
        _write_subframe(bw, channel)
    frame = bw.to_bytes()
    return frame + crc16(frame).to_bytes(2, 'big')


def encode_flac(channels):
    """channels = [L, R]（等长整型样本）→ 立体声原生 FLAC 字节流。"""
    count = len(channels)
    total = len(channels[0])
    if any(len(ch) != total for ch in channels):
        raise AssertionError('channel length mismatch')
    frames = []
    for start in range(0, total, BLOCK_SIZE):
        frames.append(encode_frame(
            [ch[start:start + BLOCK_SIZE] for ch in channels], len(frames)))
    sizes = [len(frame) for frame in frames]
    min_block = min(BLOCK_SIZE, total)
    max_block = BLOCK_SIZE if total >= BLOCK_SIZE else total
    info = BitWriter()
    info.write(min_block, 16)
    info.write(max_block, 16)
    info.write(min(sizes), 24)
    info.write(max(sizes), 24)
    info.write(SR, 20)
    info.write(count - 1, 3)     # channels - 1
    info.write(BITS - 1, 5)
    info.write(total, 36)
    interleaved = [value for i in range(total)
                   for value in (channels[ch][i] for ch in range(count))]
    md5 = hashlib.md5(struct.pack('<%dh' % len(interleaved), *interleaved)).digest()
    streaminfo = info.to_bytes() + md5
    if len(streaminfo) != 34:
        raise AssertionError('STREAMINFO must be 34 bytes')
    meta = bytes([0x80]) + len(streaminfo).to_bytes(3, 'big') + streaminfo
    return b'fLaC' + meta + b''.join(frames)

# ---------------------------------------------------------------------------
# FLAC 解码自检（仅覆盖本脚本生成的子帧类型）
# ---------------------------------------------------------------------------
def _decode_subframe(br, block_size):
    if br.read(1) != 0:
        raise AssertionError('bad subframe padding bit')
    sub_type = br.read(6)
    if br.read(1) != 0:
        raise AssertionError('unexpected wasted bits')
    if sub_type == 0b000000:
        return [br.read_signed(BITS)] * block_size
    if sub_type == 0b000001:
        return [br.read_signed(BITS) for _ in range(block_size)]
    if not (0b001000 <= sub_type <= 0b001100):
        raise AssertionError('unsupported subframe type %d' % sub_type)
    order = sub_type & 0x07
    warmup = [br.read_signed(BITS) for _ in range(order)]
    if br.read(2) != 0:
        raise AssertionError('unexpected residual coding method')
    if br.read(4) != 0:
        raise AssertionError('unexpected partition order')
    k = br.read(4)
    folded = []
    for _ in range(block_size - order):
        q = br.read_unary()
        rem = br.read(k) if k else 0
        u = (q << k) | rem
        folded.append((u >> 1) ^ -(u & 1))
    samples = list(warmup)
    for r in folded:
        i = len(samples)
        if order == 0:
            samples.append(r)
        elif order == 1:
            samples.append(r + samples[i - 1])
        elif order == 2:
            samples.append(r + 2 * samples[i - 1] - samples[i - 2])
        elif order == 3:
            samples.append(r + 3 * samples[i - 1] - 3 * samples[i - 2] + samples[i - 3])
        else:
            samples.append(r + 4 * samples[i - 1] - 6 * samples[i - 2]
                           + 4 * samples[i - 3] - samples[i - 4])
    return samples


def _decode_frame(data, pos):
    start = pos
    if data[pos] != 0xFF or (data[pos + 1] & 0xFC) != 0xF8:
        raise AssertionError('bad frame sync at %d' % pos)
    if data[pos + 1] & 0x03:
        raise AssertionError('unexpected reserved/blocking bits')
    if data[pos + 3] & 0x01:
        raise AssertionError('unexpected reserved bit in channel/size byte')
    assignment = data[pos + 3] >> 4
    if assignment == 0:
        nch = 1
    elif assignment == 1:
        nch = 2
    else:
        raise AssertionError('unsupported channel assignment %d' % assignment)
    code = data[pos + 2] >> 4
    if (data[pos + 2] & 0x0F) != 0b1010:
        raise AssertionError('unexpected sample rate code')
    pos += 4
    first = data[pos]
    if first < 0x80:
        nbytes = 1
    else:
        nbytes = 0
        mask = 0x80
        while first & mask:
            nbytes += 1
            mask >>= 1
        if nbytes < 2:
            raise AssertionError('bad coded number')
    pos += nbytes
    if code == 0b0111:
        block_size = int.from_bytes(data[pos:pos + 2], 'big') + 1
        pos += 2
    else:
        raise AssertionError('unexpected block size code')
    if crc8(data[start:pos]) != data[pos]:
        raise AssertionError('header CRC-8 mismatch')
    pos += 1
    br = BitReader(data, pos)
    channel_samples = [_decode_subframe(br, block_size) for _ in range(nch)]
    footer = br.align()
    expected = int.from_bytes(data[footer:footer + 2], 'big')
    if crc16(data[start:footer]) != expected:
        raise AssertionError('frame CRC-16 mismatch')
    samples = []
    for i in range(block_size):
        for ch in range(nch):
            samples.append(channel_samples[ch][i])
    return samples, footer + 2


def decode_flac(data):
    if data[:4] != b'fLaC':
        raise AssertionError('missing fLaC marker')
    pos = 4
    streaminfo = None
    while True:
        head = data[pos]
        pos += 1
        length = int.from_bytes(data[pos:pos + 3], 'big')
        pos += 3
        payload = data[pos:pos + length]
        pos += length
        if (head & 0x7F) == 0:
            streaminfo = payload
        if head & 0x80:
            break
    if streaminfo is None or len(streaminfo) != 34:
        raise AssertionError('missing STREAMINFO')
    br = BitReader(streaminfo, 0)
    min_block = br.read(16)
    max_block = br.read(16)
    min_frame = br.read(24)
    max_frame = br.read(24)
    rate = br.read(20)
    channels = br.read(3) + 1
    bits = br.read(5) + 1
    total = br.read(36)
    md5 = streaminfo[18:34]
    samples = []
    frame_sizes = []
    while pos < len(data):
        frame_start = pos
        block, pos = _decode_frame(data, pos)
        samples.extend(block)
        frame_sizes.append(pos - frame_start)
    meta = {
        'rate': rate, 'channels': channels, 'bits': bits, 'total': total,
        'min_block': min_block, 'max_block': max_block,
        'min_frame': min_frame, 'max_frame': max_frame, 'md5': md5,
    }
    return meta, samples, frame_sizes
