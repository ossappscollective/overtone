import type { HomeCard, HomeModel, HomeSection } from '~/core/home/buildHome';
import type { Album, Artist, BrowseMode, SourceId } from '~/core/model/types';

function only<T>(section: HomeSection<T[]>, keep: (item: T) => boolean): HomeSection<T[]> {
    if (section.state !== 'ready') {
        return section;
    }
    const data = section.data.filter(keep);
    return data.length ? { ...section, data } : { state: 'empty' };
}

const hasSource = (source: SourceId) => (entity: { refs: { source: SourceId }[] }) => entity.refs.some((ref) => ref.source === source);
// a card of the library (Liked songs, Daily Discovery) belongs to no source: every scope shows it
const cardOf = (source: SourceId) => (card: HomeCard) => !card.source || card.source === source;

/** The Home feed seen through the scope control: a single source keeps what exists there, All keeps everything. */
export function scopeHome(model: HomeModel, mode: BrowseMode): HomeModel {
    if (mode === 'unified') {
        return model;
    }
    return {
        tiles: only(model.tiles, cardOf(mode)),
        jumpBackIn: only<Album>(model.jumpBackIn, hasSource(mode)),
        madeForYou: only(model.madeForYou, cardOf(mode)),
        because: only(
            model.because.state === 'ready' ? { ...model.because, data: model.because.data.map((group) => ({ ...group, artists: group.artists.filter((artist: Artist) => hasSource(mode)(artist)) })) } : model.because,
            (group) => group.artists.length > 0
        ),
        fromDevice: mode === 'local' ? model.fromDevice : model.fromDevice.state === 'ready' ? { state: 'empty' } : model.fromDevice
    };
}
