import { describe, expect, it } from 'vitest';
import { downloadHls } from './hlsDownload';
import { FakeTransfer, MemoryFiles, box, m4aFile, playlistHttp, text } from './testkit';

const BASE = 'https://cdn.example/';
const MEDIA = '#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\n#EXTINF:4,\ns0.mp4\n#EXTINF:4,\ns1.mp4\n#EXTINF:4,\ns2.mp4';

function fixture() {
    const files = new MemoryFiles();
    const transfer = new FakeTransfer(files);
    const whole = m4aFile();
    const init = whole.slice(0, whole.length - (8 + 5 + 600));
    const segments = [0, 1, 2].map((index) => Uint8Array.from([...box('moof', text(`S${index}`)), ...box('mdat', new Array(300).fill(index))]));
    transfer.bodies.set(`${BASE}init.mp4`, init);
    segments.forEach((segment, index) => transfer.bodies.set(`${BASE}s${index}.mp4`, segment));
    const options = { manifestUrl: `${BASE}media.m3u8`, http: playlistHttp({ [`${BASE}media.m3u8`]: MEDIA }), transfer, files, tempPath: '/temp/t.part', onProgress: () => undefined, onResume: () => undefined };
    return { files, transfer, init, segments, options };
}

describe('downloadHls', () => {
    it('concatenates the init segment and the segments in order', async () => {
        const { files, init, segments, options } = fixture();
        const result = await downloadHls(options);
        expect(Array.from(files.files.get('/temp/t.part') ?? [])).toEqual([...init, ...segments.flatMap((segment) => [...segment])]);
        expect(result.bytes).toBe(init.length + segments.reduce((total, segment) => total + segment.length, 0));
    });

    it('goes on after the segments already on disk when the resume state matches the file', async () => {
        const { files, transfer, init, segments, options } = fixture();
        files.files.set('/temp/t.part', Uint8Array.from([...init, ...segments[0]]));
        await downloadHls({ ...options, resume: { totalSegments: 3, segmentsDone: 1, bytes: init.length + segments[0].length } });
        expect(transfer.requested).toEqual([`${BASE}s1.mp4`, `${BASE}s2.mp4`]);
        expect(files.files.get('/temp/t.part')?.length).toBe(init.length + segments.reduce((total, segment) => total + segment.length, 0));
    });

    it('starts over when the file does not match the resume state', async () => {
        const { files, transfer, init, segments, options } = fixture();
        files.files.set('/temp/t.part', Uint8Array.from([...init, 9, 9]));
        await downloadHls({ ...options, resume: { totalSegments: 3, segmentsDone: 1, bytes: init.length + segments[0].length } });
        expect(transfer.requested).toEqual([`${BASE}init.mp4`, `${BASE}s0.mp4`, `${BASE}s1.mp4`, `${BASE}s2.mp4`]);
    });

    it('retries one segment before giving up, and refuses bytes that are not an mp4', async () => {
        const { files, transfer, options } = fixture();
        let failures = 1;
        transfer.beforeRequest = (url) => {
            if (url.endsWith('s1.mp4') && failures-- > 0) {
                throw new Error('reset');
            }
        };
        await downloadHls(options);
        expect(transfer.requested.filter((url) => url.endsWith('s1.mp4'))).toHaveLength(2);

        transfer.bodies.set(`${BASE}init.mp4`, Uint8Array.from(text('<html>'.padEnd(700, 'x'))));
        files.files.clear();
        await expect(downloadHls(options)).rejects.toMatchObject({ reason: 'notPlayable' });
        expect(files.files.size).toBe(0);
    });
});
