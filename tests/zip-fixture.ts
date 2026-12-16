// A ZIP built by hand for tests, so a test can break one field of it, or hold the parts an Office
// file would. Without entries, it holds one text file.
import { crc32, deflateRawSync } from "node:zlib";

export function zipOf(
  options: {
    entries?: { name: string; text: string }[];
    method?: number;
    flags?: number;
    zip64?: boolean;
    crc?: number;
  } = {},
): { zip: Buffer; text: string } {
  const entries = options.entries ?? [{ name: "a.txt", text: "hello hello hello hello" }];
  const method = options.method ?? 8;
  const flags = options.flags ?? 0;
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const data = new TextEncoder().encode(entry.text);
    const body = method === 8 ? deflateRawSync(data) : data;
    const name = new TextEncoder().encode(entry.name);
    const crc = options.crc ?? crc32(data);

    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.set(name, 30);

    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(options.zip64 ? 0xffffffff : body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    central.set(name, 46);

    locals.push(local, body);
    centrals.push(central);
    offset += local.length + body.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return { zip: Buffer.concat([...locals, directory, end]), text: entries[0]?.text ?? "" };
}
