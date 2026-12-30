import { describe, expect, it } from 'vitest';
import { HlsError, assertAssemblable, attributeList, codecName, highestBandwidthVariant, looksLikeMp4, parsePlaylist, resolveUrl } from './hls';

const MASTER = `#EXTM3U
#EXT-X-VERSION:6
#EXT-X-STREAM-INF:BANDWIDTH=1411200,CODECS="flac",RESOLUTION=0x0
flac/media.m3u8?token=abc
#EXT-X-STREAM-INF:BANDWIDTH=320000,CODECS="mp4a.40.2"
https://other.example/aac.m3u8
`;

const MEDIA = `#EXTM3U
#EXT-X-TARGETDURATION:4
#EXT-X-MAP:URI="init.mp4?t=1",BYTERANGE="0@0"
#EXTINF:4.0,
seg-0.mp4?t=1
#EXTINF:3.2,
../seg-1.mp4
#EXT-X-ENDLIST
`;

describe('parsePlaylist', () => {
    it('reads a master playlist and resolves relative uris against the playlist url', () => {
        const playlist = parsePlaylist(MASTER, 'https://cdn.example/a/b/master.m3u8?x=1');
        expect(playlist).toEqual({
            kind: 'master',
            variants: [
                { bandwidth: 1411200, codecs: 'flac', url: 'https://cdn.example/a/b/flac/media.m3u8?token=abc' },
                { bandwidth: 320000, codecs: 'mp4a.40.2', url: 'https://other.example/aac.m3u8' }
            ]
        });
    });

    it('picks the highest bandwidth, whatever the order', () => {
        const playlist = parsePlaylist(MASTER, 'https://cdn.example/m.m3u8');
        if (playlist.kind !== 'master') {
            throw new Error('expected a master playlist');
        }
        expect(highestBandwidthVariant([...playlist.variants].reverse()).bandwidth).toBe(1411200);
        expect(() => highestBandwidthVariant([])).toThrowError(HlsError);
    });

    it('reads the init segment and the media segments in order', () => {
        const playlist = parsePlaylist(MEDIA, 'https://cdn.example/a/b/media.m3u8');
        expect(playlist).toEqual({
            kind: 'media',
            media: { initUrl: 'https://cdn.example/a/b/init.mp4?t=1', segmentUrls: ['https://cdn.example/a/b/seg-0.mp4?t=1', 'https://cdn.example/a/seg-1.mp4'] }
        });
    });

    it('refuses what cannot be assembled into a playable file', () => {
        expect(() => parsePlaylist('not a playlist', 'https://x/')).toThrowError(expect.objectContaining({ reason: 'malformed' }));
        expect(() => parsePlaylist('#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="k"\n#EXTINF:1,\ns.mp4', 'https://x/')).toThrowError(expect.objectContaining({ reason: 'encrypted' }));
        const noInit = parsePlaylist('#EXTM3U\n#EXTINF:1,\ns.mp4', 'https://x/');
        if (noInit.kind !== 'media') {
            throw new Error('expected a media playlist');
        }
        expect(() => assertAssemblable(noInit.media)).toThrowError(expect.objectContaining({ reason: 'missingInit' }));
    });
});

describe('helpers', () => {
    it('resolves urls', () => {
        expect(resolveUrl('/abs.mp4', 'https://h.example/a/b.m3u8')).toBe('https://h.example/abs.mp4');
        expect(resolveUrl('//cdn.example/x.mp4', 'https://h.example/a/b.m3u8')).toBe('https://cdn.example/x.mp4');
        expect(resolveUrl('./x.mp4', 'https://h.example/a/b.m3u8')).toBe('https://h.example/a/x.mp4');
    });

    it('keeps a quoted comma inside its value', () => {
        expect(attributeList('#EXT-X-STREAM-INF:BANDWIDTH=5,CODECS="a,b",x=1')).toEqual({ BANDWIDTH: '5', CODECS: 'a,b', X: '1' });
    });

    it('maps codecs and recognises an mp4 head', () => {
        expect(codecName('mp4a.40.2,avc1')).toBe('aac');
        expect(codecName('flac')).toBe('flac');
        const head = Uint8Array.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70]);
        expect(looksLikeMp4(head, 100_000)).toBe(true);
        expect(looksLikeMp4(head, 100)).toBe(false);
        expect(looksLikeMp4(Uint8Array.from([0x3c, 0x68, 0x74, 0x6d, 0x6c, 0x3e, 0, 0]), 100_000)).toBe(false);
    });
});
