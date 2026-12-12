// JSON-safe variable-length integers. Each character carries five bits of
// the value. The upper half of the alphabet marks a continuation.
const alphabet = new TextEncoder().encode(
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_',
)
const decode = new Int8Array(128).fill(-1)
for (let i = 0; i < alphabet.length; i++) decode[alphabet[i]] = i

export type RoadArchive = { version: 1; data: string }

export class Writer {
  private bytes = new Uint8Array(65536)
  private index = 0
  private decoder = new TextDecoder()
  private parts: string[] = []
  private float = new DataView(new ArrayBuffer(8))

  put(value: number) {
    while (value >= 32) {
      this.bytes[this.index++] = alphabet[(value & 31) + 32]
      value = Math.floor(value / 32)
    }
    this.bytes[this.index++] = alphabet[value]
    // Keep space for the next integer, up to 53 bits in 11 characters.
    if (this.index >= this.bytes.length - 11) {
      this.parts.push(this.decoder.decode(this.bytes.subarray(0, this.index)))
      this.index = 0
    }
  }

  signed(value: number) {
    this.put(value < 0 ? -2 * value - 1 : 2 * value)
  }

  ratio(value: number) {
    this.float.setFloat64(0, value)
    this.put(this.float.getUint32(0))
    this.put(this.float.getUint32(4))
  }

  finish(): RoadArchive {
    this.parts.push(this.decoder.decode(this.bytes.subarray(0, this.index)))
    return { version: 1, data: this.parts.join('') }
  }
}

export class Reader {
  private data: string
  private index = 0
  private float = new DataView(new ArrayBuffer(8))

  constructor(archive: RoadArchive) {
    if (archive.version !== 1) throw new Error('Unsupported road history version.')
    this.data = archive.data
  }

  get() {
    let value = 0
    for (let unit = 1; unit <= Number.MAX_SAFE_INTEGER; unit *= 32) {
      const digit = decode[this.data.charCodeAt(this.index++)]
      if (!(digit >= 0)) break
      value += (digit & 31) * unit
      if (digit < 32) return value
    }
    throw new Error('Invalid or incomplete road history.')
  }

  signed() {
    const value = this.get()
    return value % 2 === 0 ? value / 2 : -(value + 1) / 2
  }

  ratio() {
    this.float.setUint32(0, this.get())
    this.float.setUint32(4, this.get())
    return this.float.getFloat64(0)
  }

  get remaining() {
    return this.data.length - this.index
  }
}
