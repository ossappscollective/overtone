import type { Entity } from '~/core/model/types';

/** Same entity in two sections of one list must not share a key, or recycling mixes the two rows up. */
export const rowKey = (section: string, entity: Entity) => `${section}:${entity.kind}:${entity.key ?? entity.refs.map((ref) => `${ref.source}/${ref.id}`).join('|')}`;

const ids = new Map<string, number>();

/** CollectionView item ids are numbers: hand out a stable one per key. */
export function stableId(key: string) {
    let id = ids.get(key);
    if (id === undefined) {
        id = ids.size + 1;
        ids.set(key, id);
    }
    return id;
}
