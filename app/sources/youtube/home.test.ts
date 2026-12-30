import { describe, expect, it } from 'vitest';
import type { HttpPort } from '~/core/source';
import { parseHomeMixes } from './parsers';
import { YouTubeSource } from './YouTubeSource';

const runs = (...labels: string[]) => ({ runs: labels.map((label) => ({ text: label })) });

const playlistCard = (browseId: string, title: string, subtitle: string) => ({
    musicTwoRowItemRenderer: {
        navigationEndpoint: { browseEndpoint: { browseId } },
        title: runs(title),
        subtitle: runs(subtitle),
        thumbnailRenderer: { musicThumbnailRenderer: { thumbnail: { thumbnails: [{ url: 'https://lh3.googleusercontent.com/small', width: 60 }, { url: 'https://lh3.googleusercontent.com/big', width: 544 }] } } }
    }
});

// the shape of the FEmusic_home carousels: playlists, albums and artists mixed in shelves
const HOME = {
    contents: {
        singleColumnBrowseResultsRenderer: {
            tabs: [
                {
                    tabRenderer: {
                        content: {
                            sectionListRenderer: {
                                contents: [
                                    { musicCarouselShelfRenderer: { contents: [playlistCard('VLRDCLAK5uy_mix1', 'My Supermix', 'Playlist • YouTube Music'), { musicTwoRowItemRenderer: { navigationEndpoint: { browseEndpoint: { browseId: 'MPREb_album' } }, title: runs('An album') } }] } },
                                    { musicCarouselShelfRenderer: { contents: [playlistCard('VLRDCLAK5uy_mix1', 'My Supermix', 'again'), playlistCard('VLPLchart', 'Top 100', 'Playlist • YouTube Music')] } }
                                ]
                            }
                        }
                    }
                }
            ]
        }
    }
};

describe('parseHomeMixes', () => {
    it('keeps the playlists of the carousels once each, with the largest cover, and skips albums and artists', () => {
        const playlists = parseHomeMixes(HOME);
        expect(playlists.map((playlist) => playlist.title)).toEqual(['My Supermix', 'Top 100']);
        expect(playlists[0]).toMatchObject({ kind: 'playlist', refs: [{ source: 'youtube', id: 'RDCLAK5uy_mix1' }], artwork: { url: 'https://lh3.googleusercontent.com/big' } });
    });

    it('answers nothing for a page without carousels', () => {
        expect(parseHomeMixes({})).toEqual([]);
    });
});

describe('YouTubeSource.home', () => {
    it('browses FEmusic_home and returns the playlists as one shelf', async () => {
        const bodies: unknown[] = [];
        const port: HttpPort = {
            request: async (request) => {
                bodies.push(request.body);
                return { status: 200, headers: {}, text: async () => '', json: async <T>() => HOME as T };
            }
        };
        const shelves = await new YouTubeSource(port, { mp4Only: false }).home();
        expect(bodies[0]).toMatchObject({ browseId: 'FEmusic_home' });
        expect(shelves).toHaveLength(1);
        expect(shelves[0].items).toHaveLength(2);
    });
});
