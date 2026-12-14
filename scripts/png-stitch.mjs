import { PNG } from 'pngjs';

export function stitchVertical(pngs)
{
    const images = pngs.map((buffer) => PNG.sync.read(buffer));
    const width = images[0].width;
    if (images.some((image) => image.width !== width))
    {
        throw new Error('segments differ in width');
    }
    const out = new PNG({ width, height: images.reduce((sum, image) => sum + image.height, 0) });
    let top = 0;
    for (const image of images)
    {
        PNG.bitblt(image, out, 0, 0, width, image.height, 0, top);
        top += image.height;
    }
    return PNG.sync.write(out);
}
