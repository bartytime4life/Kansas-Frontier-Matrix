/** Bounded BZh streams used inside NOAA Archive II records. No randomized blocks.
 * Format reference: https://github.com/google/wuffs/blob/main/std/bzip2/README.md
 * One reusable workspace per file, no retained history across records.
 */
const crc = Uint32Array.from({ length: 256 }, (_, n) => {
  let x = n << 24;
  for (let i = 0; i < 8; i++) x = (x << 1) ^ (x < 0 ? 0x04c11db7 : 0);
  return x;
});
function check(ok: boolean) {
  if (!ok) throw Error("Invalid or unsupported radar compression block.");
}

export function radarInflater() {
  const last = new Uint8Array(900000), next = new Uint32Array(900000);
  return (input: Uint8Array, out: Uint8Array) => {
    let pos = 0, reservoir = 0, bits = 0, written = 0, combined = 0;
    function read(n: number) {
      while (bits < n) {
        check(pos < input.length);
        reservoir = (reservoir << 8) | input[pos++];
        bits += 8;
      }
      bits -= n;
      return (reservoir >>> bits) & ((1 << n) - 1);
    }
    const word = () => (read(16) << 16) | read(16);
    check(read(24) === 0x425a68);
    const max = (read(8) - 48) * 100000;
    check(max >= 100000 && max <= last.length);
    for (let block = 0; block <= 64; block++) {
      const magic = read(24) * 16777216 + read(24);
      if (magic === 0x177245385090) {
        check(word() === combined && pos === input.length && read(bits) === 0 && written > 0);
        return written;
      }
      check(magic === 0x314159265359);
      const expected = word();
      check(!read(1));
      const origin = read(24), groups = read(16);
      const symbols: number[] = [];
      for (let i = 0; i < 16; i++) if (groups & (32768 >> i)) {
        for (let j = 0; j < 16; j++) if (read(1)) symbols.push(16 * i + j);
      }
      const tables = read(3), segments = read(15);
      check(symbols.length > 0 && tables >= 2 && tables <= 6 && segments > 0 && segments <= 18002);
      const order = Array.from({ length: tables }, (_, i) => i);
      const selectors = new Uint8Array(segments);
      for (let i = 0; i < segments; i++) {
        let k = 0;
        while (read(1)) check(++k < tables);
        order.unshift(order.splice(k, 1)[0]);
        selectors[i] = order[0];
      }
      // Canonical Huffman ranges by code length. A selector covers 50 symbols.
      const codes = Array.from({ length: tables }, () => {
        let width = read(5), code = 0;
        const lists = Array.from({ length: 21 }, (): number[] => []);
        const first = new Int32Array(21);
        for (let i = 0; i < symbols.length + 2; i++) {
          while (read(1)) {
            width += read(1) ? -1 : 1;
            check(width >= 1 && width <= 20);
          }
          check(width >= 1 && width <= 20);
          lists[width].push(i);
        }
        for (let i = 1; i <= 20; i++) {
          first[i] = code;
          code += lists[i].length;
          check(code <= (1 << i));
          code *= 2;
        }
        return { first, lists };
      });
      let length = 0, weight = 1;
      for (let i = 0; ; i++) {
        const table = codes[selectors[Math.floor(i / 50)]];
        check(Boolean(table));
        let code = 0, symbol = -1;
        for (let j = 1; j <= 20; j++) {
          code = code * 2 + read(1);
          const index = code - table.first[j];
          if (index >= 0 && index < table.lists[j].length) { symbol = table.lists[j][index]; break; }
        }
        check(symbol >= 0);
        if (symbol === symbols.length + 1) break;
        if (symbol < 2) {
          const end = length + weight * (symbol + 1);
          check(end <= max);
          last.fill(symbols[0], length, end);
          length = end;
          weight *= 2;
        } else {
          check(length < max);
          symbols.unshift(symbols.splice(symbol - 1, 1)[0]);
          last[length++] = symbols[0];
          weight = 1;
        }
      }
      // Inverse Burrows-Wheeler permutation, then expand four-byte runs.
      check(origin < length);
      const offsets = new Uint32Array(257);
      for (let i = 0; i < length; i++) offsets[last[i] + 1]++;
      for (let i = 1; i < 257; i++) offsets[i] += offsets[i - 1];
      for (let i = 0; i < length; i++) next[offsets[last[i]]++] = i;
      let row = origin, previous = -1, repeat = 0, sum = -1;
      for (let i = 0; i < length; i++) {
        row = next[row];
        const b = last[row], extra = repeat === 4;
        const value = extra ? previous : b, copies = extra ? b : 1;
        check(written + copies <= out.length);
        for (let k = 0; k < copies; k++) {
          out[written++] = value;
          sum = (sum << 8) ^ crc[(sum >>> 24) ^ value];
        }
        repeat = extra ? 0 : b === previous ? repeat + 1 : 1;
        previous = extra ? -1 : b;
      }
      check(repeat !== 4 && ~sum === expected);
      combined = ((combined << 1) | (combined >>> 31)) ^ expected;
    }
    throw Error("Too many radar compression blocks.");
  };
}
