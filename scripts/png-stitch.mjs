import zlib from 'node:zlib';

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const CHANNELS = { 0: 1, 2: 3, 4: 2, 6: 4 };

const CRC_TABLE = Array.from({ length: 256 }, (_, n) =>
{
    let c = n;
    for (let k = 0; k < 8; k++)
    {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    return c >>> 0;
});

function crc32(buffer)
{
    let c = 0xffffffff;
    for (const byte of buffer)
    {
        c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
}

function decode(png)
{
    if (!png.subarray(0, 8).equals(SIGNATURE))
    {
        throw new Error('not a PNG');
    }
    let offset = 8;
    let header = null;
    const data = [];
    while (offset < png.length)
    {
        const length = png.readUInt32BE(offset);
        const type = png.toString('latin1', offset + 4, offset + 8);
        const body = png.subarray(offset + 8, offset + 8 + length);
        if (type === 'IHDR')
        {
            header = {
                width: body.readUInt32BE(0),
                height: body.readUInt32BE(4),
                depth: body[8],
                colorType: body[9],
                interlace: body[12],
            };
        }
        else if (type === 'IDAT')
        {
            data.push(body);
        }
        offset += 12 + length;
    }
    if (!header || header.depth !== 8 || header.interlace !== 0 || !CHANNELS[header.colorType])
    {
        throw new Error('unsupported PNG layout');
    }
    const bpp = CHANNELS[header.colorType];
    const stride = header.width * bpp;
    const raw = zlib.inflateSync(Buffer.concat(data));
    const pixels = Buffer.alloc(stride * header.height);
    for (let y = 0; y < header.height; y++)
    {
        const filter = raw[y * (stride + 1)];
        const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
        const out = pixels.subarray(y * stride, (y + 1) * stride);
        const prev = y > 0 ? pixels.subarray((y - 1) * stride, y * stride) : null;
        for (let x = 0; x < stride; x++)
        {
            const left = x >= bpp ? out[x - bpp] : 0;
            const up = prev ? prev[x] : 0;
            const corner = prev && x >= bpp ? prev[x - bpp] : 0;
            let value = line[x];
            if (filter === 1)
            {
                value += left;
            }
            else if (filter === 2)
            {
                value += up;
            }
            else if (filter === 3)
            {
                value += (left + up) >> 1;
            }
            else if (filter === 4)
            {
                const p = left + up - corner;
                const pa = Math.abs(p - left);
                const pb = Math.abs(p - up);
                const pc = Math.abs(p - corner);
                value += pa <= pb && pa <= pc ? left : pb <= pc ? up : corner;
            }
            out[x] = value & 0xff;
        }
    }
    return { ...header, bpp, stride, pixels };
}

function chunk(type, body)
{
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length, 0);
    head.write(type, 4, 'latin1');
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
    return Buffer.concat([head, body, tail]);
}

export function stitchVertical(pngs)
{
    const images = pngs.map(decode);
    const { width, colorType, stride } = images[0];
    if (images.some((image) => image.width !== width || image.colorType !== colorType))
    {
        throw new Error('segments differ in width or colour type');
    }
    const height = images.reduce((sum, image) => sum + image.height, 0);
    const raw = Buffer.alloc((stride + 1) * height);
    let row = 0;
    for (const image of images)
    {
        for (let y = 0; y < image.height; y++, row++)
        {
            image.pixels.copy(raw, row * (stride + 1) + 1, y * stride, (y + 1) * stride);
        }
    }
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    header[8] = 8;
    header[9] = colorType;
    return Buffer.concat([
        SIGNATURE,
        chunk('IHDR', header),
        chunk('IDAT', zlib.deflateSync(raw)),
        chunk('IEND', Buffer.alloc(0)),
    ]);
}
